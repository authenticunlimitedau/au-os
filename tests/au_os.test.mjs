import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PBKDF2_ITERATIONS,
  SecretSanitizer,
  deriveKekFromPassphrase,
  createWrappedVaultKey,
  unwrapVaultKey,
  unlockVaultRecovery,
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

test('Core: approval dismissal and encrypted snapshot recovery and restore', { timeout: 10_000 }, async (t) => {
  const storage = new Map();
  const alerts = [];
  let registrations = 0;
  const prf = crypto.getRandomValues(new Uint8Array(32));
  const credential = {
    rawId: Uint8Array.of(1, 2, 3).buffer,
    getClientExtensionResults: () => ({ prf: { enabled: true, results: { first: prf.buffer } } })
  };
  t.mock.method(globalThis, 'setInterval', () => {});
  t.mock.method(URL, 'createObjectURL', (blob) => {
    downloaded = blob;
    return 'blob:test';
  });
  let downloaded;
  const override = (name, value) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]);
  };
  override('window', { innerWidth: 500 });
  override('location', { hostname: 'localhost' });
  override('PublicKeyCredential', class {});
  override('navigator', {
    locks: { request: async (_name, run) => run() },
    credentials: { create: async () => { registrations++; return credential; }, get: async () => credential }
  });
  override('localStorage', { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) });
  override('alert', (message) => alerts.push(message));

  class Element {
    listeners = new Map();
    classList = { add() {}, toggle() {} };
    isConnected = true;
    open = false;
    showModal() { this.open = true; }
    close() { this.open = false; }
    click() {}
    querySelectorAll() { return []; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
    async fire(type, props = {}) {
      const event = { target: this, preventDefault() {}, ...props };
      await Promise.all(Array.from(this.listeners.get(type) ?? [], (fn) => fn(event)));
    }
  }

  let document;
  let nodes;
  let nav;
  let theme;
  function newPage() {
    nodes = new Map();
    const el = (id) => {
      if (!nodes.has(id)) nodes.set(id, new Element());
      return nodes.get(id);
    };
    nav = Object.fromEntries(['core', 'vault', 'store', 'snapshots'].map((view) => {
      const button = new Element();
      button.dataset = { view };
      return [view, button];
    }));
    let viewIds = [];
    Object.defineProperty(el('view-root'), 'innerHTML', {
      set(html) {
        for (const id of viewIds) {
          el(id).isConnected = false;
          nodes.delete(id);
        }
        viewIds = Array.from(html.matchAll(/\bid="([^"]+)"/g), (match) => match[1]);
        this.html = html;
      },
      get() { return this.html; }
    });
    el('theme-select').options = ['obsidian-gold', 'electric-cyan'].map((value) => ({ value }));
    document = {
      documentElement: { setAttribute: (_name, value) => { theme = value; }, getAttribute: () => theme },
      getElementById: el,
      querySelectorAll: () => Object.values(nav),
      createElement: () => new Element()
    };
    Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
    return el;
  }
  t.after(() => { delete globalThis.document; });

  let el = newPage();
  const { requestHumanApproval } = await import('../slot_b/core_app.js?initial');
  const dismissed = requestHumanApproval('First', 'Dismiss me');
  assert.equal(await requestHumanApproval('Overlap', 'Do not replace First'), false);
  assert.equal(el('approval-title').textContent, 'First');
  await el('approval-dialog').fire('cancel');
  const next = requestHumanApproval('Second', 'Approve me');
  await el('approval-confirm').fire('click');
  assert.deepEqual(await Promise.all([dismissed, next]), [false, true]);
  assert.equal(el('approval-confirm').listeners.get('click').size, 0);
  assert.equal(el('approval-dialog').listeners.get('cancel').size, 0);

  const passphrase = 'test vault passphrase';
  for (const mode of ['pbkdf2', 'webauthn-prf']) {
    storage.clear();
    el = newPage();
    await import(`../slot_b/core_app.js?setup-${mode}`);
    const button = mode === 'pbkdf2' ? 'unlock-pbkdf2-btn' : 'reg-passkey-btn';
    await nav.vault.fire('click');
    el('vault-passphrase').value = passphrase;
    await el(button).fire('click');
    const record = JSON.parse(storage.get('au_os_vault_recovery_v1'));
    assert.equal(record.mode, mode);
    assert.equal(Object.hasOwn(record, 'dek'), false);
    await nav.core.fire('click');
    await el('quick-bay-btn').fire('click');
    el('theme-select').value = 'electric-cyan';
    await el('theme-select').fire('change');
    await nav.snapshots.fire('click');
    await el('export-enc-btn').fire('click');
    let exported = downloaded;
    const envelope = JSON.parse(await exported.text());
    assert.deepEqual(envelope.recovery, record);
    const dek = await unlockVaultRecovery(record, passphrase);
    const saved = await importEncryptedSnapshot(envelope, dek);
    saved.connectors[0].optedIn = true;
    saved.store.primitives[0].name = 'Restored test primitive';
    const backupFile = async (payload) => {
      const { envelope } = await exportEncryptedSnapshot(payload, dek, record);
      return new Blob([JSON.stringify(envelope)]);
    };
    exported = await backupFile(saved);

    el = newPage();
    await import(`../slot_b/core_app.js?reload-${mode}`);
    await nav.vault.fire('click');
    el('vault-passphrase').value = passphrase;
    await el(mode === 'pbkdf2' ? 'reg-passkey-btn' : 'unlock-pbkdf2-btn').fire('click');
    assert.match(alerts.at(-1), /different unlock method/);
    el('vault-passphrase').value = passphrase;
    await el(button).fire('click');
    assert.match(el('view-root').innerHTML, /Vault Unlocked/);
    assert.deepEqual(JSON.parse(storage.get('au_os_vault_recovery_v1')), record);

    // Use a fresh installation and the downloaded bytes only.
    storage.clear();
    el = newPage();
    await import(`../slot_b/core_app.js?recovery-${mode}`);
    await nav.snapshots.fire('click');
    const restore = async (file, approve = true, password = passphrase) => {
      el('snapshot-passphrase').value = password;
      const outcome = el('import-enc-file').fire('change', { target: { files: [file] } });
      if (approve !== null) {
        const deadline = Date.now() + 2500;
        while (!el('approval-dialog').open && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 5));
        }
        assert.equal(el('approval-dialog').open, true, el('snapshot-log').textContent);
        assert.match(el('approval-body').textContent, /opt in to: Education/);
        await el(approve ? 'approval-confirm' : 'approval-cancel').fire('click');
      }
      await outcome;
    };
    if (mode === 'pbkdf2') {
      await restore(exported, null, 'wrong passphrase');
      assert.match(el('snapshot-log').textContent, /Import failed/);
      await restore(exported, false);
      assert.match(el('snapshot-log').textContent, /Restore cancelled/);
      assert.equal(storage.size, 0);
      await restore(await backupFile({ ...saved, bays: [] }), null);
      assert.match(el('snapshot-log').textContent, /Invalid snapshot garage/);
      assert.equal(storage.size, 0);
      assert.equal(theme, 'obsidian-gold');
    }
    await restore(exported);
    assert.match(el('snapshot-log').textContent, /Restored snapshot/);
    assert.equal(theme, 'electric-cyan');
    assert.deepEqual(JSON.parse(storage.get('au_os_vault_recovery_v1')), record);
    await nav.core.fire('click');
    assert.match(el('view-root').innerHTML, /Build #/);
    await nav.vault.fire('click');
    assert.match(el('view-root').innerHTML, /OPTED-IN/);
    await nav.snapshots.fire('click');
    await el('export-enc-btn').fire('click');
    const restored = await importEncryptedSnapshot(JSON.parse(await downloaded.text()), dek);
    assert.equal(restored.store.primitives[0].name, 'Restored test primitive');
  }
  assert.equal(registrations, 1);
});
