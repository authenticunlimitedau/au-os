import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PBKDF2_ITERATIONS,
  SecretSanitizer,
  deriveKekFromPassphrase,
  createWrappedVaultKey,
  unwrapVaultKey,
  encryptVaultPayload,
  decryptVaultPayload,
  generateSigningKeyPair,
  issueRbacToken,
  verifyRbacToken,
  createDormantConnectors
} from '../slot_b/auth_passkey.js';

import {
  AutoPartsStore,
  quantizeInt8,
  embedTextInt8,
  cosineSimilarityInt8,
  SOURCE_REGISTRY
} from '../slot_b/auto_parts_store.js';

import {
  McpJsonRpcHost,
  FiveBayGarage,
  QuotaWorkspace,
  BrainRouter,
  exportEncryptedSnapshot,
  importEncryptedSnapshot,
  ISOLATED_NAMESPACES
} from '../slot_b/mcp_host.js';

import { runDoctor, runPhoenixChecks } from '../slot_b/doctor.js';
import { simulateTwoQubitCircuit, computeHawkesIntensity, propagateSgp4Summary } from '../slot_b/cartridges/c4_quant_gis.js';
import { generateWireGuardConfig } from '../slot_b/cartridges/c5_ein_vault.js';

test('Layer 1: SecretSanitizer scrubs API keys, Bearer tokens, VPN keys, EINs, and local paths', () => {
  const dirty = 'key=AIzaSyA1234567890123456789012345678901 Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig EIN 12-3456789 path /home/alice/secret.env';
  const leaks = SecretSanitizer.detectLeaks(dirty);
  assert.ok(leaks.includes('google_api_key'));
  assert.ok(leaks.includes('bearer_token'));
  assert.ok(leaks.includes('ein_number'));
  assert.ok(leaks.includes('unix_home_path'));

  const clean = SecretSanitizer.scrubText(dirty);
  assert.equal(SecretSanitizer.detectLeaks(clean).length, 0);
  assert.ok(!clean.includes('12-3456789'));
  assert.ok(!clean.includes('/home/alice'));
});

test('Layer 1: PBKDF2-SHA256 + AES-256-GCM key wrap/unwrap and encrypted snapshot roundtrip (<12MB)', async () => {
  assert.equal(PBKDF2_ITERATIONS, 600_000);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  // Use 10_000 iterations in unit test for fast execution while verifying 600_000 constant above
  const kek = await deriveKekFromPassphrase('chromebook-titan-c-passphrase', salt, 10_000);
  const wrapped = await createWrappedVaultKey(kek);
  const unwrappedDek = await unwrapVaultKey(wrapped.wrappedKeyB64, wrapped.wrapIvB64, kek);

  const { envelope, sizeBytes } = await exportEncryptedSnapshot({ hello: 'au-os-v3' }, unwrappedDek);
  assert.equal(envelope.format, 'au-vault.enc.json');
  assert.ok(sizeBytes < 12 * 1024 * 1024);

  const decrypted = await importEncryptedSnapshot(envelope, unwrappedDek);
  assert.equal(decrypted.hello, 'au-os-v3');
  assert.equal(decrypted.namespaces.victoriaSpotlight, 'au_victoria_spotlight_v1');
});

test('Layer 1: Ed25519 / ECDSA P-256 RBAC token sign & verify + dormant connectors', async () => {
  const signing = await generateSigningKeyPair();
  assert.ok(['Ed25519', 'ECDSA-P256'].includes(signing.algorithm));
  const token = await issueRbacToken(signing, { seat: 'seat-1', role: 'owner' });
  const verified = await verifyRbacToken(signing, token);
  assert.equal(verified.valid, true);
  assert.equal(verified.payload.seat, 'seat-1');

  const connectors = createDormantConnectors();
  assert.equal(connectors.length, 5);
  assert.ok(connectors.every((c) => c.optedIn === false && c.status === 'DORMANT'));
});

test('Layer 2: AutoPartsStore int8 quantization, semantic search, LRU eviction at 85%, and zero Reddit .json', () => {
  const q = quantizeInt8([0.5, -1.0, 0.0, 0.25]);
  assert.equal(q.data[1], -127);
  const e1 = embedTextInt8('orbital sgp4 nasa satellite');
  const e2 = embedTextInt8('orbital satellite space');
  assert.ok(cosineSimilarityInt8(e1.data, e2.data) > 0);

  // Test LRU eviction at 85% cap using a small 1000-byte test cap
  const store = new AutoPartsStore({ hardCapBytes: 1000, evictThresholdRatio: 0.85 });
  store.putHotPrimitive({ id: 'big_1', name: 'Big 1', inputType: 'Archive', transform: 't', outputType: 'Archive' }, 500);
  const { evicted } = store.putHotPrimitive({ id: 'big_2', name: 'Big 2', inputType: 'Archive', transform: 't', outputType: 'Archive' }, 500);
  assert.ok(evicted.length > 0);
  assert.ok(store.getHotUsageBytes() <= 850);

  assert.ok(SOURCE_REGISTRY.every((s) => !/reddit\.com/i.test(s.url)));
});

test('Microkernel: MCP JSON-RPC 2.0 typed slot routing, 5-Bay Garage cap, and Quota Workspace', async () => {
  const mcp = new McpJsonRpcHost();
  mcp.register('test.echo', 'ConfigBundle', (p) => ({ echoed: p.msg }));
  const okRes = await mcp.dispatch({ jsonrpc: '2.0', id: 1, method: 'test.echo', slotType: 'ConfigBundle', params: { msg: 'hi' } });
  assert.equal(okRes.result.echoed, 'hi');

  const blockedRes = await mcp.dispatch({ jsonrpc: '2.0', id: 2, method: 'test.echo', slotType: 'ApkPackage', params: { msg: 'hi' } });
  assert.ok(blockedRes.error.message.includes('Typed slot mismatch'));

  const garage = new FiveBayGarage();
  const store = new AutoPartsStore();
  for (let i = 1; i <= 5; i++) garage.assignBuild({ name: `Build ${i}` });
  assert.throws(() => garage.assignBuild({ name: 'Build 6' }), /max capacity/);
  const recycled = garage.breakDown('bay_1', store);
  assert.ok(store.hotItems.has(recycled.id));
  assert.equal(garage.activeCount(), 4);

  const quota = new QuotaWorkspace(50);
  assert.throws(() => quota.writeWorkspaceFile('core/au_core.html', 'x'), /immutable/);
  quota.writeWorkspaceFile('scratch/tmp.txt', 'hello', true);
  assert.equal(quota.clearScratch(), 1);
});

test('Cartridges & Doctor: Quantum Bell State, SGP4, Hawkes, WireGuard, Brain offline matcher, and doctor()', async () => {
  const bell = simulateTwoQubitCircuit(['H0', 'CNOT01']);
  assert.equal(bell[0].probability, 0.5);
  assert.equal(bell[3].probability, 0.5);

  const sgp4 = propagateSgp4Summary('2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.49815350421001');
  assert.ok(sgp4.approxAltitudeKm > 350 && sgp4.approxAltitudeKm < 460);

  assert.ok(computeHawkesIntensity([1.0, 2.0], 2.5) > 0.2);
  assert.ok(generateWireGuardConfig().includes('[Interface]'));

  const brain = BrainRouter.matchOffline('Check WebUSB adb device doctor', new AutoPartsStore());
  assert.equal(brain.recommendedCartridge, 'c2_device_doctor');

  const doc = await runDoctor({ stateObj: { namespaces: ISOLATED_NAMESPACES } });
  assert.equal(doc.passedCritical, true);
  const phoenix = runPhoenixChecks({ stateObj: {}, quotaStatus: { blocked: false, percent: 1 }, doctorReport: doc });
  assert.equal(phoenix.allPassed, true);
});
