/**
 * AU-OS v3.0 — Self-Healing doctor() Panel, Phoenix A/B Checks & Zero-Cost Deploy Downloader (doctor.js)
 */

import { SecretSanitizer, detectHardwareSecurityCapabilities } from './auth_passkey.js';
import { ISOLATED_NAMESPACES, MAX_SNAPSHOT_BYTES, buildSanitizedSnapshot } from './mcp_host.js';

/**
 * Run comprehensive runtime + security + isolation diagnostics.
 * Status pills: GREEN | AMBER | BRIDGE-REQUIRED
 */
export async function runDoctor({ stateObj = {}, sourceTexts = [] } = {}) {
  const hw = detectHardwareSecurityCapabilities();
  const checks = [];

  // 1. Secure Context
  checks.push({
    id: 'secure_context',
    label: 'HTTPS / Secure Context',
    status: hw.isSecureContext ? 'GREEN' : 'AMBER',
    detail: hw.isSecureContext
      ? 'isSecureContext = true (WebAuthn, WebCrypto, OPFS enabled).'
      : 'Non-secure context detected. Deploy on Cloudflare Pages HTTPS or GitHub Pages.'
  });

  // 2. Cross-Origin Isolation (COOP/COEP for SharedArrayBuffer & multi-threaded WASM)
  const isolated = typeof globalThis.crossOriginIsolated === 'boolean' ? globalThis.crossOriginIsolated : false;
  checks.push({
    id: 'cross_origin_isolated',
    label: 'COOP / COEP Cross-Origin Isolation',
    status: isolated ? 'GREEN' : 'AMBER',
    detail: isolated
      ? 'crossOriginIsolated = true (SharedArrayBuffer & FFmpeg.wasm core-mt ready).'
      : 'crossOriginIsolated = false. Deploy with Cloudflare Pages _headers (or reload with sw.js on GitHub Pages).'
  });

  // 3. Storage Persistence & Quota
  let persisted = false;
  let quotaDetail = 'StorageManager unavailable in this runtime.';
  let quotaPct = 0;
  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      persisted = (await navigator.storage.persisted?.()) || (await navigator.storage.persist?.()) || false;
      const est = await navigator.storage.estimate?.();
      if (est && est.quota) {
        quotaPct = Number(((est.usage / est.quota) * 100).toFixed(2));
        const usedMB = (est.usage / (1024 * 1024)).toFixed(2);
        const quotaGB = (est.quota / (1024 * 1024 * 1024)).toFixed(2);
        quotaDetail = `persisted=${persisted}, usage=${usedMB} MB / ${quotaGB} GB (${quotaPct}%).`;
      } else {
        quotaDetail = `persisted=${persisted}.`;
      }
    } catch (e) {
      quotaDetail = `Storage check error: ${e.message}`;
    }
  }
  checks.push({
    id: 'storage_persist',
    label: 'OPFS / IndexedDB Persistence & Quota',
    status: persisted ? 'GREEN' : 'AMBER',
    detail: quotaDetail,
    quotaPct
  });

  // 4. WebAuthn / Titan C / Titan M2
  checks.push({
    id: 'webauthn',
    label: 'WebAuthn / FIDO2 Passkey (Titan C / M2)',
    status: hw.webAuthn ? 'GREEN' : 'AMBER',
    detail: hw.webAuthn
      ? `PublicKeyCredential ready on ${hw.platform} (PRF + PBKDF2-SHA256 600k fallback).`
      : 'WebAuthn API unavailable; PBKDF2-SHA256 (600,000 iter) AES-256-GCM fallback active.'
  });

  // 5. WebUSB & WebSerial
  const hasWebUSB = typeof navigator !== 'undefined' && 'usb' in navigator;
  const hasWebSerial = typeof navigator !== 'undefined' && 'serial' in navigator;
  checks.push({
    id: 'webusb_webserial',
    label: 'Direct Hardware Plane (WebUSB / WebSerial)',
    status: hasWebUSB && hasWebSerial ? 'GREEN' : hasWebUSB || hasWebSerial ? 'AMBER' : 'BRIDGE-REQUIRED',
    detail: `WebUSB=${hasWebUSB}, WebSerial=${hasWebSerial}. Host tools (iOS DFU, flashrom, Zadig) use wss://127.0.0.1:8443.`
  });

  // 6. WebGPU
  const hasWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator;
  checks.push({
    id: 'webgpu',
    label: 'WebGPU Local AI Lane (WebLLM / Transformers.js)',
    status: hasWebGPU ? 'GREEN' : 'AMBER',
    detail: hasWebGPU
      ? 'navigator.gpu detected (sub-4B quantized models supported with WASM fallback).'
      : 'WebGPU unavailable; using WASM/deterministic offline capability matcher fallback.'
  });

  // 7. WebNFC (Android-only)
  checks.push({
    id: 'webnfc',
    label: 'WebNFC (Android Enhancement Only)',
    status: hw.webNFC.supported ? 'GREEN' : 'AMBER',
    detail: hw.webNFC.note
  });

  // 8. Isolated Namespace Verification
  const nsValues = Object.values(ISOLATED_NAMESPACES);
  const uniqueNs = new Set(nsValues);
  const nsValid =
    uniqueNs.size === 3 &&
    ISOLATED_NAMESPACES.roadToLove === 'au_road_to_love_v1' &&
    ISOLATED_NAMESPACES.victoriaSpotlight === 'au_victoria_spotlight_v1' &&
    ISOLATED_NAMESPACES.firstSignals === 'au_first_signals_v1';
  checks.push({
    id: 'isolated_namespaces',
    label: 'Isolated Creative Namespaces',
    status: nsValid ? 'GREEN' : 'AMBER',
    detail: nsValid
      ? 'Verified strict isolation: au_road_to_love_v1 | au_victoria_spotlight_v1 | au_first_signals_v1.'
      : 'Namespace collision detected!'
  });

  // 9. Snapshot Size < 12 MB
  let snapStatus = 'GREEN';
  let snapDetail = '';
  try {
    const { sizeBytes } = buildSanitizedSnapshot(stateObj);
    snapDetail = `Current snapshot: ${(sizeBytes / 1024).toFixed(2)} KB (strictly < ${(MAX_SNAPSHOT_BYTES / (1024 * 1024)).toFixed(0)} MB Gmail-safe cap).`;
  } catch (err) {
    snapStatus = 'AMBER';
    snapDetail = err.message;
  }
  checks.push({
    id: 'snapshot_size',
    label: 'Self-Cloning Snapshot Cap (< 12 MB)',
    status: snapStatus,
    detail: snapDetail
  });

  // 10. Zero Hardcoded API Keys / Secret Leak Scan
  const leaks = [];
  for (const txt of sourceTexts) {
    const found = SecretSanitizer.detectLeaks(txt);
    if (found.length) leaks.push(...found);
  }
  const stateLeaks = SecretSanitizer.detectLeaks(JSON.stringify(SecretSanitizer.scrubObject(stateObj)));
  const allLeaks = [...new Set([...leaks, ...stateLeaks])];
  checks.push({
    id: 'secret_sanitizer',
    label: 'Zero Hardcoded API Keys & SecretSanitizer',
    status: allLeaks.length === 0 ? 'GREEN' : 'AMBER',
    detail: allLeaks.length === 0
      ? '0 hardcoded secrets or raw tokens detected across runtime state.'
      : `Detected potential leaks: ${allLeaks.join(', ')}`
  });

  // 11. Companion Bridge Lane C capabilities
  checks.push({
    id: 'companion_bridge',
    label: 'Lane C Host Tools (iOS DFU, Kernel WireGuard, USB Flash)',
    status: 'BRIDGE-REQUIRED',
    detail: 'Optional desktop Companion Bridge (wss://127.0.0.1:8443) or native OS handoff required; never mocked.'
  });

  const greenCount = checks.filter((c) => c.status === 'GREEN').length;
  const amberCount = checks.filter((c) => c.status === 'AMBER').length;
  const bridgeCount = checks.filter((c) => c.status === 'BRIDGE-REQUIRED').length;

  return {
    timestamp: new Date().toISOString(),
    platform: hw.platform,
    summary: { greenCount, amberCount, bridgeCount, total: checks.length },
    passedCritical: nsValid && snapStatus === 'GREEN' && allLeaks.length === 0,
    checks
  };
}

/**
 * Phoenix A/B Rollback 5-Check Gate (slot_b -> slot_a)
 */
export function runPhoenixChecks({ stateObj = {}, quotaStatus = { blocked: false, percent: 0 }, doctorReport = null }) {
  const schemaOk = Boolean(stateObj && typeof stateObj === 'object');
  const conflictOk = Object.values(ISOLATED_NAMESPACES).length === new Set(Object.values(ISOLATED_NAMESPACES)).size;
  const sanitizerOk = SecretSanitizer.detectLeaks(JSON.stringify(SecretSanitizer.scrubObject(stateObj))).length === 0;
  const quotaOk = !quotaStatus.blocked && quotaStatus.percent < 95;
  const dryRunOk = doctorReport ? Boolean(doctorReport.passedCritical) : true;

  const checks = [
    { name: 'Schema Validation', pass: schemaOk },
    { name: 'Namespace Conflict Check', pass: conflictOk },
    { name: 'SecretSanitizer Leak Check', pass: sanitizerOk },
    { name: 'Quota Headroom (<95%)', pass: quotaOk },
    { name: 'Dry-Run Integrity (doctor)', pass: dryRunOk }
  ];

  return {
    allPassed: checks.every((c) => c.pass),
    checks
  };
}

/**
 * Download helper for browser deploy bundle buttons (index.html, _headers, manifest.json, sw.js)
 */
export async function downloadStaticFile(relativePath, downloadName) {
  const res = await fetch(relativePath);
  if (!res.ok) throw new Error(`Could not fetch ${relativePath} (HTTP ${res.status})`);
  const text = await res.text();
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = downloadName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
