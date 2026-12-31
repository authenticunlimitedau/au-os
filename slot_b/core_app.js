/**
 * AU-OS v3.0 — Core Microkernel Application Controller (core_app.js)
 * Wires the 4-layer architecture (Brain, Books, Hands, Nervous System),
 * 5-Bay Garage, Layer 1 Vault, Layer 2 Auto Parts Store, Self-Cloning Snapshots,
 * Phoenix A/B Rollback, Follow-Along Guide Overlay, and dynamic Cartridges 1-6.
 */

import {
  PBKDF2_ITERATIONS,
  SecretSanitizer,
  detectHardwareSecurityCapabilities,
  deriveKekFromPassphrase,
  deriveKekFromPrfSecret,
  createWrappedVaultKey,
  validateVaultRecovery,
  unlockVaultRecovery,
  registerPasskeyWithPrf,
  authenticatePasskeyWithPrf,
  generateSigningKeyPair,
  issueRbacToken,
  verifyRbacToken,
  createDormantConnectors,
  toBase64,
  fromBase64
} from './auth_passkey.js';

import { AutoPartsStore } from './auto_parts_store.js';
import {
  McpJsonRpcHost,
  FiveBayGarage,
  QuotaWorkspace,
  BrainRouter,
  exportEncryptedSnapshot,
  importEncryptedSnapshot,
  ISOLATED_NAMESPACES,
  MAX_SNAPSHOT_BYTES
} from './mcp_host.js';
import { runDoctor, runPhoenixChecks, downloadStaticFile } from './doctor.js';

const GUIDE_STEPS = [
  { title: 'Step 1 · Boot & Persistence', desc: 'Verify navigator.storage.persist() and COOP/COEP headers in the top bar or doctor() panel.' },
  { title: 'Step 2 · Unlock Layer 1 Vault', desc: 'Register a Titan C / Titan M2 WebAuthn passkey (PRF) or unlock with PBKDF2-SHA256 (600,000 iterations).' },
  { title: 'Step 3 · Search Auto Parts Store', desc: 'Query quantized int8 embeddings and DreamCoder primitives in Layer 2, or add Cold Drive pointers.' },
  { title: 'Step 4 · Build in 5-Bay Garage', desc: 'Stage up to 5 concurrent builds from Cartridges 1–6. Rollout to deploy or Break-Down to recycle.' },
  { title: 'Step 5 · Verify & Export (<12 MB)', desc: 'Run doctor(), pass all 5 Phoenix A/B checks, and export an encrypted .au-vault.enc.json snapshot.' }
];

const CARTRIDGE_LOADERS = {
  c1_dream_studio: () => import('./cartridges/c1_dream_studio.js'),
  c2_device_doctor: () => import('./cartridges/c2_device_doctor.js'),
  c3_media_studio: () => import('./cartridges/c3_media_studio.js'),
  c4_quant_gis: () => import('./cartridges/c4_quant_gis.js'),
  c5_ein_vault: () => import('./cartridges/c5_ein_vault.js'),
  c6_academy: () => import('./cartridges/c6_academy.js')
};

const appState = {
  activeView: 'core',
  slotLive: 'slot_a (v3.0-base)',
  slotStaged: 'slot_b (pending promotion)',
  previousSlot: null,
  vaultDek: null,
  vaultRecord: null,
  signingBundle: null,
  lastRbacToken: '',
  connectors: createDormantConnectors(),
  store: new AutoPartsStore(),
  garage: new FiveBayGarage(),
  quota: new QuotaWorkspace(100),
  mcp: new McpJsonRpcHost(),
  lastDoctor: null,
  driveClientId: '',
  lastBrainOutput: null,
  guideIndex: 0,
  guidePaused: false,
  guideSeconds: 0,
  guideTts: false
};

// Register core MCP JSON-RPC 2.0 methods
appState.mcp.register('core.ping', 'ConfigBundle', () => ({ pong: true, ts: new Date().toISOString() }));
appState.mcp.register('garage.assign', 'ConfigBundle', (params) => appState.garage.assignBuild(params));
appState.mcp.register('store.search', 'Archive', ({ query }) => appState.store.searchPrimitives(query || '', 5));
appState.mcp.register('doctor.run', 'TelemetryFrame', () => runDoctor({ stateObj: getSnapshotPayload() }));

function getSnapshotPayload() {
  return {
    theme: document.documentElement.getAttribute('data-theme'),
    slotLive: appState.slotLive,
    bays: appState.garage.bays,
    connectors: appState.connectors.map((c) => ({ id: c.id, optedIn: c.optedIn, status: c.status })),
    store: appState.store.exportState(),
    quota: appState.quota.getStatus(),
    namespaces: ISOLATED_NAMESPACES
  };
}

/**
 * Human-approval hard-stop modal (never bypasses user confirmation).
 */
export function requestHumanApproval(title, bodyText) {
  return new Promise((resolve) => {
    const dlg = document.getElementById('approval-dialog');
    if (dlg.open) {
      resolve(false);
      return;
    }
    dlg.showModal();
    document.getElementById('approval-title').textContent = title;
    document.getElementById('approval-body').textContent = bodyText;
    const onConfirm = () => { cleanup(); dlg.close(); resolve(true); };
    const onCancel = () => { cleanup(); dlg.close(); resolve(false); };
    const cleanup = () => {
      document.getElementById('approval-confirm').removeEventListener('click', onConfirm);
      document.getElementById('approval-cancel').removeEventListener('click', onCancel);
      dlg.removeEventListener('cancel', onNativeCancel);
    };
    const onNativeCancel = (event) => {
      event.preventDefault();
      onCancel();
    };
    document.getElementById('approval-confirm').addEventListener('click', onConfirm);
    document.getElementById('approval-cancel').addEventListener('click', onCancel);
    dlg.addEventListener('cancel', onNativeCancel);
  });
}

function pillClass(status) {
  if (status === 'GREEN') return 'pill-green';
  if (status === 'BRIDGE-REQUIRED') return 'pill-bridge';
  return 'pill-amber';
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function getCoreContext() {
  return {
    state: appState,
    requestHumanApproval,
    escapeHtml,
    pillClass,
    refreshView: () => renderView(appState.activeView),
    switchView: (view) => {
      appState.activeView = view;
      document.querySelectorAll('.nav-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.view === view);
      });
      renderView(view);
    }
  };
}

/* ============================================================================
   VIEW RENDERERS
   ============================================================================ */

function renderCoreView(root) {
  const quotaStatus = appState.quota.getStatus();
  const phoenix = runPhoenixChecks({
    stateObj: getSnapshotPayload(),
    quotaStatus,
    doctorReport: appState.lastDoctor
  });

  root.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2>4-Layer Microkernel Architecture</h2>
          <span class="muted">Brain · Books · Hands · Nervous System — $0 Zero-Termux PWA</span>
        </div>
        <span class="pill pill-green">Live: ${escapeHtml(appState.slotLive)}</span>
      </div>
      <div class="grid-2">
        <div class="bay-card">
          <div>
            <strong>Brain (BYOK &rarr; Deterministic Offline)</strong>
            <p class="muted" style="margin:6px 0;">Optional Gemini (<code>gemini-helium</code> / <code>gemini-3.5-flash-lite</code>), OpenRouter <code>:free</code>, or Groq. Zero hardcoded keys; instant offline capability matcher.</p>
          </div>
          <div class="stack">
            <div class="row">
              <select id="brain-provider" style="width:auto;">
                <option value="offline">Offline Capability Matcher ($0)</option>
                <option value="gemini">BYOK Gemini Interactions API</option>
                <option value="openrouter">BYOK OpenRouter (:free)</option>
                <option value="groq">BYOK Groq</option>
              </select>
              <input id="brain-key" type="password" placeholder="Optional transient BYOK API key (never saved)" style="flex:1;min-width:180px;" />
            </div>
            <div class="row">
              <input id="brain-goal" type="text" placeholder="Describe a goal (e.g., 'orbit satellite', 'device adb', 'typst pdf', 'grants')" style="flex:1;" />
              <button id="brain-run-btn" class="btn btn-primary" type="button">Run Goal</button>
            </div>
            <pre id="brain-output" class="log-box" style="margin:0;max-height:130px;">${escapeHtml(appState.lastBrainOutput ? JSON.stringify(appState.lastBrainOutput, null, 2) : 'Ready. Enter a goal to route via Brain -> Cartridges 1–6.')}</pre>
          </div>
        </div>

        <div class="bay-card">
          <div>
            <strong>Quota Workspace &amp; Phoenix A/B Rollback</strong>
            <p class="muted" style="margin:6px 0;">Immutable <code>core/</code>; <code>workspace/</code> cap with 80% warn, 100% write block. Stage in <code>slot_b</code> &rarr; promote to <code>slot_a</code> only on approval.</p>
          </div>
          <div class="stack">
            <div class="row">
              <label for="quota-cap-select" class="muted">Cap:</label>
              <select id="quota-cap-select" style="width:auto;">
                <option value="50" ${quotaStatus.capBytes === 50*1024*1024 ? 'selected' : ''}>50 MB</option>
                <option value="100" ${quotaStatus.capBytes === 100*1024*1024 ? 'selected' : ''}>100 MB</option>
                <option value="250" ${quotaStatus.capBytes === 250*1024*1024 ? 'selected' : ''}>250 MB</option>
                <option value="500" ${quotaStatus.capBytes === 500*1024*1024 ? 'selected' : ''}>500 MB</option>
              </select>
              <button id="clear-scratch-btn" class="btn btn-sm" type="button">Clear Temp/Scratch</button>
              <span class="muted">${quotaStatus.percent}% used</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill ${quotaStatus.blocked ? 'full' : quotaStatus.warning ? 'warn' : ''}" style="width:${Math.min(100, quotaStatus.percent)}%;"></div>
            </div>
            <div class="row" style="gap:6px;">
              ${phoenix.checks.map((c) => `<span class="pill ${c.pass ? 'pill-green' : 'pill-danger'}">${c.pass ? '✓' : '✕'} ${escapeHtml(c.name)}</span>`).join('')}
            </div>
            <div class="row">
              <button id="promote-slot-btn" class="btn btn-primary btn-sm" type="button" ${phoenix.allPassed ? '' : 'disabled'}>Approve &amp; Promote slot_b &rarr; slot_a</button>
              <button id="rollback-slot-btn" class="btn btn-danger btn-sm" type="button" ${appState.previousSlot ? '' : 'disabled'}>Roll Back</button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2>5-Bay Garage (${appState.garage.activeCount()} / 5 Active Slots)</h2>
          <span class="muted">Caps concurrent builds at 5 bays · Rollout to export or Break-Down to recycle primitives into Auto Parts Store</span>
        </div>
        <button id="quick-bay-btn" class="btn btn-sm" type="button">+ Stage Sample Build</button>
      </div>
      <div class="grid-5">
        ${appState.garage.bays.map((bay) => `
          <div class="bay-card ${bay.status === 'active' ? 'occupied' : ''}">
            <div>
              <div class="row" style="justify-content:space-between;">
                <strong class="mono">${bay.id}</strong>
                <span class="pill ${bay.status === 'active' ? 'pill-gold' : 'pill-green'}">${bay.status}</span>
              </div>
              ${bay.build ? `
                <div style="margin-top:8px;font-weight:700;">${escapeHtml(bay.build.name)}</div>
                <div class="muted" style="font-size:0.76rem;">${escapeHtml(bay.build.cartridge)} · ${escapeHtml(bay.build.slotType)}</div>
              ` : `<p class="muted" style="font-size:0.8rem;margin-top:10px;">Empty bay ready for Cartridge build.</p>`}
            </div>
            ${bay.build ? `
              <div class="row" style="gap:6px;">
                <button class="btn btn-primary btn-sm bay-rollout-btn" data-bay="${bay.id}" type="button">Rollout</button>
                <button class="btn btn-sm bay-breakdown-btn" data-bay="${bay.id}" type="button">Break-Down</button>
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    </section>
  `;

  document.getElementById('brain-run-btn').addEventListener('click', async () => {
    const provider = document.getElementById('brain-provider').value;
    const apiKey = document.getElementById('brain-key').value.trim();
    const goal = document.getElementById('brain-goal').value.trim() || 'Inspect system readiness';
    const out = await BrainRouter.runGoal({ goal, provider, apiKey, autoPartsStore: appState.store });
    appState.lastBrainOutput = out;
    document.getElementById('brain-output').textContent = JSON.stringify(out, null, 2);
  });

  document.getElementById('quota-cap-select').addEventListener('change', (e) => {
    appState.quota.setCapMB(Number(e.target.value));
    renderCoreView(root);
  });

  document.getElementById('clear-scratch-btn').addEventListener('click', () => {
    const cleared = appState.quota.clearScratch();
    alert(`Cleared ${cleared} temp/scratch file(s).`);
    renderCoreView(root);
  });

  document.getElementById('promote-slot-btn').addEventListener('click', async () => {
    const ok = await requestHumanApproval(
      'Hard-Stop: Promote slot_b → slot_a?',
      'All 5 Phoenix A/B checks passed. Confirm promotion of staged slot_b configuration into live slot_a.'
    );
    if (!ok) return;
    appState.previousSlot = appState.slotLive;
    appState.slotLive = `slot_a (promoted ${new Date().toLocaleTimeString()})`;
    renderCoreView(root);
  });

  document.getElementById('rollback-slot-btn').addEventListener('click', () => {
    if (!appState.previousSlot) return;
    appState.slotLive = appState.previousSlot;
    appState.previousSlot = null;
    renderCoreView(root);
  });

  document.getElementById('quick-bay-btn').addEventListener('click', () => {
    try {
      appState.garage.assignBuild({
        name: `Build #${Date.now().toString().slice(-4)}`,
        cartridge: 'c1_dream_studio',
        slotType: 'ConfigBundle',
        code: 'export const run = (x) => ({ ok: true, input: x });'
      });
      renderCoreView(root);
    } catch (err) {
      alert(err.message);
    }
  });

  root.querySelectorAll('.bay-rollout-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await requestHumanApproval('Rollout Build Artifact?', `Export and clear ${btn.dataset.bay}?`);
      if (!ok) return;
      const artifact = appState.garage.rollout(btn.dataset.bay);
      const blob = new Blob([JSON.stringify(artifact, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${artifact.bayId}_rollout.json`;
      a.click();
      URL.revokeObjectURL(url);
      renderCoreView(root);
    });
  });

  root.querySelectorAll('.bay-breakdown-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const recycled = appState.garage.breakDown(btn.dataset.bay, appState.store);
      alert(`Recycled "${recycled.name}" back into Layer 2 Auto Parts Store.`);
      renderCoreView(root);
    });
  });
}

const VAULT_RECOVERY_STORAGE = 'au_os_vault_recovery_v1';
let vaultBusy = false;

function readVaultRecovery() {
  const stored = localStorage.getItem(VAULT_RECOVERY_STORAGE);
  return stored === null ? null : validateVaultRecovery(JSON.parse(stored));
}

async function saveNewVault(record) {
  const recovery = validateVaultRecovery(record);
  // Serialize first-time setup across both slots and tabs on this origin.
  await navigator.locks.request(VAULT_RECOVERY_STORAGE, () => {
    if (readVaultRecovery()) throw new Error('A vault already exists. Unlock it with its original method.');
    localStorage.setItem(VAULT_RECOVERY_STORAGE, JSON.stringify(recovery));
  });
  return recovery;
}

function renderVaultView(root) {
  const hw = detectHardwareSecurityCapabilities();
  root.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2>Layer 1 · Chromebook Hardware Security &amp; Dormant Vault</h2>
          <span class="muted">${escapeHtml(hw.platform)} · WebAuthn PRF + PBKDF2-SHA256 (${PBKDF2_ITERATIONS.toLocaleString()} iter) AES-256-GCM</span>
        </div>
        <span class="pill ${appState.vaultDek ? 'pill-green' : 'pill-amber'}">${appState.vaultDek ? 'Vault Unlocked (AES-256-GCM)' : 'Vault Locked'}</span>
      </div>

      <div class="grid-2">
        <div class="bay-card">
          <h3>1. Passkey (Titan C / Titan M2) &amp; PBKDF2 Fallback</h3>
          <p class="muted">Never extracts raw FIDO2 private keys. Wraps a random AES-256-GCM DEK via WebAuthn PRF or 600,000-iteration PBKDF2-SHA256.</p>
          <div class="stack">
            <button id="reg-passkey-btn" class="btn btn-primary" type="button">Initialize / Unlock via WebAuthn PRF</button>
            <input id="vault-passphrase" type="password" placeholder="Or enter passphrase for PBKDF2-SHA256 (600k iter)" />
            <button id="unlock-pbkdf2-btn" class="btn" type="button">Initialize / Unlock via PBKDF2-SHA256</button>
            <div class="muted" style="font-size:0.78rem;"><strong>WebNFC:</strong> ${escapeHtml(hw.webNFC.note)}</div>
          </div>
        </div>

        <div class="bay-card">
          <h3>2. EIN Multi-Seat RBAC Signing (Ed25519 &rarr; ECDSA P-256)</h3>
          <p class="muted">Prefers WebCrypto <code>Ed25519</code> with automatic <code>ECDSA P-256</code> fallback.</p>
          <div class="stack">
            <div class="row">
              <button id="gen-rbac-btn" class="btn btn-primary btn-sm" type="button">Issue Signed RBAC Token</button>
              <button id="verify-rbac-btn" class="btn btn-sm" type="button">Verify Token</button>
            </div>
            <pre id="rbac-output" class="log-box" style="margin:0;max-height:110px;">${escapeHtml(appState.lastRbacToken || 'No RBAC token issued yet.')}</pre>
          </div>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <h3>3. SecretSanitizer Live Guard</h3>
        <span class="pill pill-green">Active on Logs, Drive &amp; Backups</span>
      </div>
      <div class="stack">
        <textarea id="sanitizer-input" rows="2" placeholder="Paste sample text containing an API key, Bearer header, EIN (XX-XXXXXXX), or home directory path to test scrubbing"></textarea>
        <div class="row">
          <button id="sanitizer-test-btn" class="btn btn-sm" type="button">Scrub &amp; Inspect</button>
        </div>
        <pre id="sanitizer-output" class="log-box" style="margin:0;max-height:90px;">Waiting for test input…</pre>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h3>4. Dormant Empty-Shell Connectors (Opt-In Only)</h3>
          <span class="muted">Zero sensitive data stored until explicitly opted in via Human Approval Hard-Stop</span>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Connector</th><th>Mode</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${appState.connectors.map((c) => `
              <tr>
                <td><strong>${escapeHtml(c.label)}</strong><div class="muted" style="font-size:0.76rem;">${escapeHtml(c.notes)}</div></td>
                <td>${escapeHtml(c.accessMode)}</td>
                <td><span class="pill ${c.optedIn ? 'pill-green' : 'pill-amber'}">${escapeHtml(c.status)}</span></td>
                <td><button class="btn btn-sm toggle-conn-btn" data-id="${c.id}" type="button">${c.optedIn ? 'Return to Dormant' : 'Opt-In (Approval)'}</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  const openVault = async (mode, passphrase) => {
    if (vaultBusy) return;
    vaultBusy = true;
    try {
      let recovery = readVaultRecovery();
      let dek;
      if (recovery) {
        if (recovery.mode !== mode) throw new Error('This vault already uses a different unlock method. Use its original credential.');
        dek = await unlockVaultRecovery(recovery, passphrase);
      } else {
        let params;
        let kek;
        if (mode === 'webauthn-prf') {
          const reg = await registerPasskeyWithPrf();
          const { credentialIdB64, prfSaltB64 } = reg;
          const prfFirst = reg.prfFirst ?? (reg.prfEnabled
            ? (await authenticatePasskeyWithPrf(credentialIdB64, prfSaltB64)).prfFirst
            : null);
          if (!prfFirst) throw new Error('No PRF output from this passkey. Initialize with a passphrase instead.');
          params = { credentialIdB64, prfSaltB64 };
          kek = await deriveKekFromPrfSecret(prfFirst, fromBase64(prfSaltB64));
        } else {
          if (passphrase.length < 8) throw new Error('Enter a passphrase of at least 8 characters.');
          const salt = crypto.getRandomValues(new Uint8Array(16));
          params = { pbkdf2SaltB64: toBase64(salt) };
          kek = await deriveKekFromPassphrase(passphrase, salt);
        }
        const wrapped = await createWrappedVaultKey(kek);
        recovery = await saveNewVault({ version: 1, mode, ...params, ...wrapped });
        dek = wrapped.dek;
      }
      appState.vaultRecord = recovery;
      appState.vaultDek = dek;
      if (appState.activeView === 'vault') renderVaultView(root);
    } catch (err) {
      alert(`Vault notice: ${err.message}`);
    } finally {
      vaultBusy = false;
    }
  };

  document.getElementById('reg-passkey-btn').addEventListener('click', () => openVault('webauthn-prf'));
  document.getElementById('unlock-pbkdf2-btn').addEventListener('click', () => {
    const input = document.getElementById('vault-passphrase');
    const passphrase = input.value;
    input.value = '';
    return openVault('pbkdf2', passphrase);
  });

  document.getElementById('gen-rbac-btn').addEventListener('click', async () => {
    if (!appState.signingBundle) appState.signingBundle = await generateSigningKeyPair();
    const token = await issueRbacToken(appState.signingBundle, { seat: 'chromebook-owner', role: 'admin', scopes: ['vault:read', 'slot_b:stage'] });
    appState.lastRbacToken = `Algorithm: ${appState.signingBundle.algorithm}\nSigned RBAC Payload:\n${token}`;
    document.getElementById('rbac-output').textContent = appState.lastRbacToken;
  });

  document.getElementById('verify-rbac-btn').addEventListener('click', async () => {
    if (!appState.signingBundle || !appState.lastRbacToken) {
      alert('Issue a token first.');
      return;
    }
    const raw = appState.lastRbacToken.split('Signed RBAC Payload:\n')[1]?.trim();
    const res = await verifyRbacToken(appState.signingBundle, raw);
    document.getElementById('rbac-output').textContent = JSON.stringify(res, null, 2);
  });

  document.getElementById('sanitizer-test-btn').addEventListener('click', () => {
    const raw = document.getElementById('sanitizer-input').value;
    const leaks = SecretSanitizer.detectLeaks(raw);
    const scrubbed = SecretSanitizer.scrubText(raw);
    document.getElementById('sanitizer-output').textContent = `Detected: ${leaks.length ? leaks.join(', ') : 'None'}\nScrubbed: ${scrubbed}`;
  });

  root.querySelectorAll('.toggle-conn-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const conn = appState.connectors.find((c) => c.id === btn.dataset.id);
      if (!conn) return;
      if (!conn.optedIn) {
        const ok = await requestHumanApproval(
          `Opt-In Connector: ${conn.label}`,
          `This activates the empty-shell adapter (${conn.accessMode}). No secrets are stored without encryption.`
        );
        if (!ok) return;
        conn.optedIn = true;
        conn.status = 'OPTED-IN (READY)';
      } else {
        conn.optedIn = false;
        conn.status = 'DORMANT';
      }
      renderVaultView(root);
    });
  });
}

function renderStoreView(root) {
  const usageKB = (appState.store.getHotUsageBytes() / 1024).toFixed(2);
  const primitives = Array.from(appState.store.hotItems.values());
  root.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2>Layer 2 · Auto Parts Store (Hot/Cold Funnel)</h2>
          <span class="muted">Hot Local Cache (&lt;2 GB cap, LRU eviction at 85%) · Quantized int8 Vectors · DreamCoder Primitives</span>
        </div>
        <span class="pill pill-green">Hot Cache: ${usageKB} KB / 2.00 GB</span>
      </div>

      <div class="row" style="margin-bottom:12px;">
        <input id="store-search-input" type="text" placeholder="Semantic search int8 primitives (e.g., 'orbital', 'obd2', 'typst', 'security')" style="flex:1;" />
        <button id="store-search-btn" class="btn btn-primary" type="button">Search int8 Vectors</button>
      </div>
      <div id="store-search-results" class="stack" style="margin-bottom:14px;"></div>

      <div class="table-wrap">
        <table>
          <thead><tr><th>Primitive</th><th>Input &rarr; Output</th><th>Transform</th><th>Tags</th></tr></thead>
          <tbody>
            ${primitives.map((p) => `
              <tr>
                <td><strong>${escapeHtml(p.name)}</strong><div class="mono muted" style="font-size:0.74rem;">${escapeHtml(p.id)}</div></td>
                <td><span class="pill pill-gold">${escapeHtml(p.inputType)} &rarr; ${escapeHtml(p.outputType)}</span></td>
                <td>${escapeHtml(p.transform)}</td>
                <td class="muted">${escapeHtml((p.tags || []).join(', '))}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h3>Uncapped Cold Elastic Archive (drive:// · rclone:// · https://)</h3>
          <span class="muted">Pointer records streamed on demand without consuming Chromebook local quota</span>
        </div>
      </div>
      <div class="row" style="margin-bottom:10px;">
        <input id="cold-title" type="text" placeholder="Dataset / Book title" style="flex:1;" />
        <input id="cold-uri" type="text" placeholder="drive://folder/file.pdf or rclone://... or https://..." style="flex:1;" />
        <button id="cold-add-btn" class="btn btn-sm" type="button">+ Add Cold Pointer</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>Pointer URI</th><th>MIME</th></tr></thead>
          <tbody>
            ${appState.store.coldPointers.map((cp) => `
              <tr>
                <td>${escapeHtml(cp.title)}</td>
                <td class="mono" style="font-size:0.78rem;">${escapeHtml(cp.uri)}</td>
                <td class="muted">${escapeHtml(cp.mimeType)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h3>Curated Source Registry (Zero Defunct Reddit .json)</h3>
          <span class="muted">Optional free Cloudflare Worker CORS proxy for arXiv / NASA NTRS / SpaceX</span>
        </div>
        <div class="row">
          <input id="cors-proxy-input" type="url" value="${escapeHtml(appState.store.corsProxyUrl)}" placeholder="https://your-worker.workers.dev" style="width:240px;" />
          <button id="save-proxy-btn" class="btn btn-sm" type="button">Save Proxy</button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Source</th><th>Lane</th><th>CORS Routing</th></tr></thead>
          <tbody>
            ${appState.store.sources.map((s) => `
              <tr>
                <td><strong>${escapeHtml(s.name)}</strong><div class="mono muted" style="font-size:0.74rem;">${escapeHtml(s.url)}</div></td>
                <td><span class="pill ${pillClass(s.lane)}">${escapeHtml(s.lane)}</span></td>
                <td class="muted">${escapeHtml(s.cors)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  document.getElementById('store-search-btn').addEventListener('click', () => {
    const q = document.getElementById('store-search-input').value;
    const hits = appState.store.searchPrimitives(q, 3);
    document.getElementById('store-search-results').innerHTML = hits.map((h) => `
      <div class="banner">
        <div><strong>${escapeHtml(h.item.name)}</strong> <span class="muted">(${escapeHtml(h.item.transform)})</span></div>
        <span class="pill pill-gold">cosine: ${h.score.toFixed(3)}</span>
      </div>
    `).join('');
  });

  document.getElementById('cold-add-btn').addEventListener('click', () => {
    try {
      appState.store.addColdPointer({
        title: document.getElementById('cold-title').value.trim(),
        uri: document.getElementById('cold-uri').value.trim()
      });
      renderStoreView(root);
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById('save-proxy-btn').addEventListener('click', () => {
    appState.store.corsProxyUrl = document.getElementById('cors-proxy-input').value.trim();
    alert('CORS proxy updated (never leaks secrets).');
  });
}

function prepareSnapshotRestore(snapshot) {
  const theme = snapshot?.theme;
  const themeSelect = document.getElementById('theme-select');
  if (snapshot?.schema !== 'au-os-snapshot-v3' || typeof snapshot.exportedAt !== 'string'
    || !Number.isFinite(Date.parse(snapshot.exportedAt))
    || !Array.from(themeSelect.options).some((option) => option.value === theme)
    || !Array.isArray(snapshot.connectors) || snapshot.connectors.length !== appState.connectors.length) {
    throw new Error('Invalid AU-OS snapshot schema.');
  }
  const connectors = appState.connectors.map((connector) => {
    const saved = snapshot.connectors.find((entry) => entry?.id === connector.id);
    if (typeof saved?.optedIn !== 'boolean') throw new Error('Invalid snapshot connector settings.');
    return { ...connector, optedIn: saved.optedIn, status: saved.optedIn ? 'OPTED-IN (READY)' : 'DORMANT' };
  });
  return {
    theme,
    connectors,
    garage: FiveBayGarage.fromSnapshot(snapshot.bays),
    store: AutoPartsStore.fromSnapshot(snapshot.store)
  };
}

function renderSnapshotsView(root) {
  root.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2>Self-Cloning Snapshot Engine (&lt; 12 MB Gmail-Safe Cap)</h2>
          <span class="muted">Encrypted <code>.au-vault.enc.json</code> snapshots ready for Google Drive (<code>drive.file</code> PKCE) or Gmail backup</span>
        </div>
        <span class="pill pill-green">SecretSanitizer Enforced</span>
      </div>

      <div class="grid-2">
        <div class="bay-card">
          <h3>Export / Import Encrypted Snapshot</h3>
          <p class="muted">Unlock your vault before exporting or restoring. In a browser with no vault, use the backup and its original passkey or passphrase to recover it. Snapshots must be smaller than 12 MB.</p>
          <div class="row">
            <button id="export-enc-btn" class="btn btn-primary" type="button">Export .au-vault.enc.json</button>
            <button id="export-plain-btn" class="btn" type="button">Export Sanitized .json</button>
          </div>
          <label class="muted" for="snapshot-passphrase">Original passphrase (for recovery in a browser with no vault)</label>
          <input id="snapshot-passphrase" type="password" autocomplete="off" />
          <label class="muted" style="margin-top:8px;">Import Encrypted Snapshot:
            <input id="import-enc-file" type="file" accept=".json" style="margin-top:4px;" />
          </label>
          <pre id="snapshot-log" class="log-box" style="margin-top:8px;max-height:110px;">Ready.</pre>
        </div>

        <div class="bay-card">
          <h3>Google Drive <code>drive.file</code> PKCE OAuth Config</h3>
          <p class="muted">Non-sensitive scope limited strictly to files created or opened by AU-OS. Register your OAuth client before Google's April 1, 2027 Workspace API changes.</p>
          <input id="drive-client-id" type="text" value="${escapeHtml(appState.driveClientId)}" placeholder="Your Google OAuth Client ID (PKCE)" />
          <div class="row" style="margin-top:8px;">
            <button id="save-drive-cid-btn" class="btn btn-sm" type="button">Save Client ID (Session)</button>
            <button id="drive-pkce-info-btn" class="btn btn-sm" type="button">Preview PKCE Auth URL</button>
          </div>
          <pre id="drive-pkce-out" class="log-box" style="margin-top:8px;max-height:95px;">Scope: https://www.googleapis.com/auth/drive.file (PKCE S256)</pre>
        </div>
      </div>
    </section>
  `;

  document.getElementById('export-enc-btn').addEventListener('click', async () => {
    if (!appState.vaultDek) {
      alert('Unlock Layer 1 Hardware Vault first so the snapshot can be encrypted with AES-256-GCM.');
      return;
    }
    const log = document.getElementById('snapshot-log');
    try {
      const { envelope, sizeBytes } = await exportEncryptedSnapshot(getSnapshotPayload(), appState.vaultDek, appState.vaultRecord);
      const blob = new Blob([JSON.stringify(envelope)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `au-os-snapshot-${Date.now()}.au-vault.enc.json`;
      a.click();
      URL.revokeObjectURL(url);
      log.textContent = `Exported encrypted snapshot: ${(sizeBytes / 1024).toFixed(2)} KB (< 12 MB cap).`;
    } catch (err) {
      log.textContent = `Export failed: ${err.message}`;
    }
  });

  document.getElementById('export-plain-btn').addEventListener('click', () => {
    const clean = SecretSanitizer.scrubObject(getSnapshotPayload());
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `au-os-sanitized-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    document.getElementById('snapshot-log').textContent = 'Exported SecretSanitizer-scrubbed JSON snapshot.';
  });

  document.getElementById('import-enc-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || vaultBusy) return;
    const passInput = document.getElementById('snapshot-passphrase');
    const passphrase = passInput.value;
    passInput.value = '';
    const log = document.getElementById('snapshot-log');
    vaultBusy = true;
    try {
      if (file.size >= MAX_SNAPSHOT_BYTES) throw new Error('Snapshot exceeds the 12 MB limit.');
      const envelope = JSON.parse(await file.text());
      let dek = appState.vaultDek;
      let recovery;
      if (!dek) {
        if (readVaultRecovery()) throw new Error('Unlock your existing vault before restoring a snapshot.');
        if (envelope?.format !== 'au-vault.enc.json' || !envelope.recovery) {
          throw new Error('This file has no vault recovery record. Unlock the original vault to restore it.');
        }
        recovery = validateVaultRecovery(envelope.recovery);
        dek = await unlockVaultRecovery(recovery, passphrase);
      }
      const snapshot = await importEncryptedSnapshot(envelope, dek);
      const { garage, store, connectors, theme } = prepareSnapshotRestore(snapshot);
      const newOptIns = connectors.filter((connector, i) => connector.optedIn && !appState.connectors[i].optedIn);
      if (!log.isConnected) return;
      const approved = await requestHumanApproval(
        'Restore Encrypted Snapshot',
        `Replace the current garage, store, connector settings, and theme?${newOptIns.length
          ? ` This will opt in to: ${newOptIns.map((connector) => connector.label).join(', ')}.` : ''}`
      );
      if (!approved || !log.isConnected) {
        log.textContent = 'Restore cancelled.';
        return;
      }
      if (recovery) {
        appState.vaultRecord = await saveNewVault(recovery);
        appState.vaultDek = dek;
      }
      applyTheme(theme);
      Object.assign(appState, { garage, store, connectors });
      log.textContent = `Restored snapshot from ${snapshot.exportedAt}.`;
    } catch (err) {
      log.textContent = `Import failed: ${err.message}`;
    } finally {
      vaultBusy = false;
    }
  });

  document.getElementById('save-drive-cid-btn').addEventListener('click', () => {
    appState.driveClientId = document.getElementById('drive-client-id').value.trim();
    document.getElementById('drive-pkce-out').textContent = 'Saved client ID in session memory.';
  });

  document.getElementById('drive-pkce-info-btn').addEventListener('click', () => {
    const cid = appState.driveClientId || '<YOUR_GOOGLE_OAUTH_CLIENT_ID>';
    const redirect = encodeURIComponent(location.origin + location.pathname);
    const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(cid)}&redirect_uri=${redirect}&response_type=code&scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file&code_challenge_method=S256`;
    document.getElementById('drive-pkce-out').textContent = url;
  });
}

async function renderDoctorView(root) {
  const report = await runDoctor({ stateObj: getSnapshotPayload() });
  appState.lastDoctor = report;

  root.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2>Self-Healing doctor() Diagnostic &amp; Verification Gate</h2>
          <span class="muted">Platform: ${escapeHtml(report.platform)} · Checked: ${escapeHtml(report.timestamp)}</span>
        </div>
        <div class="row">
          <span class="pill pill-green">${report.summary.greenCount} GREEN</span>
          <span class="pill pill-amber">${report.summary.amberCount} AMBER</span>
          <span class="pill pill-bridge">${report.summary.bridgeCount} BRIDGE-REQUIRED</span>
          <button id="rerun-doctor-btn" class="btn btn-primary btn-sm" type="button">Re-Run doctor()</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr><th>Capability Check</th><th>Status</th><th>Diagnostic Detail</th></tr></thead>
          <tbody>
            ${report.checks.map((c) => `
              <tr>
                <td><strong>${escapeHtml(c.label)}</strong></td>
                <td><span class="pill ${pillClass(c.status)}">${escapeHtml(c.status)}</span></td>
                <td class="muted">${escapeHtml(c.detail)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h3>$0 Immediate Static Deploy Pack (Cloudflare Pages / GitHub Pages)</h3>
          <span class="muted">Download core deploy files directly from the running microkernel</span>
        </div>
      </div>
      <div class="row">
        <button class="btn btn-primary dl-deploy-btn" data-src="./index.html" data-name="index.html" type="button">Download index.html</button>
        <button class="btn btn-primary dl-deploy-btn" data-src="./_headers" data-name="_headers" type="button">Download _headers (Cloudflare)</button>
        <button class="btn dl-deploy-btn" data-src="./manifest.json" data-name="manifest.json" type="button">Download manifest.json</button>
        <button class="btn dl-deploy-btn" data-src="./sw.js" data-name="sw.js" type="button">Download sw.js</button>
      </div>
    </section>
  `;

  document.getElementById('rerun-doctor-btn').addEventListener('click', () => renderDoctorView(root));
  root.querySelectorAll('.dl-deploy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await downloadStaticFile(btn.dataset.src, btn.dataset.name);
      } catch (err) {
        alert(err.message);
      }
    });
  });
}

async function renderView(view) {
  const root = document.getElementById('view-root');
  if (view === 'core') return renderCoreView(root);
  if (view === 'vault') return renderVaultView(root);
  if (view === 'store') return renderStoreView(root);
  if (view === 'snapshots') return renderSnapshotsView(root);
  if (view === 'doctor') return renderDoctorView(root);

  if (CARTRIDGE_LOADERS[view]) {
    root.innerHTML = `<section class="card"><p class="muted">Loading modular cartridge <code>${escapeHtml(view)}</code> on demand…</p></section>`;
    try {
      const mod = await CARTRIDGE_LOADERS[view]();
      mod.mountCartridge(root, getCoreContext());
    } catch (err) {
      root.innerHTML = `<section class="card"><h3>Cartridge Load Error</h3><p class="muted">${escapeHtml(err.message)}</p></section>`;
    }
  }
}

/* ============================================================================
   FOLLOW-ALONG GUIDE OVERLAY (Defaults OFF on mobile < 768px)
   ============================================================================ */
function initGuideOverlay() {
  const overlay = document.getElementById('guide-overlay');
  const isDesktop = window.innerWidth >= 768;
  if (isDesktop) {
    overlay.classList.remove('hidden');
  } else {
    overlay.classList.add('hidden'); // Default OFF on mobile (<768px)
  }

  const updateStep = () => {
    const step = GUIDE_STEPS[appState.guideIndex];
    document.getElementById('guide-step-badge').textContent = `Step ${appState.guideIndex + 1} / ${GUIDE_STEPS.length}`;
    document.getElementById('guide-step-title').textContent = step.title;
    document.getElementById('guide-step-desc').textContent = step.desc;
    if (appState.guideTts && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(`${step.title}. ${step.desc}`));
    }
  };
  updateStep();

  setInterval(() => {
    if (!appState.guidePaused && !overlay.classList.contains('hidden')) {
      appState.guideSeconds++;
      const mm = String(Math.floor(appState.guideSeconds / 60)).padStart(2, '0');
      const ss = String(appState.guideSeconds % 60).padStart(2, '0');
      document.getElementById('guide-timer').textContent = `${mm}:${ss}`;
    }
  }, 1000);

  document.getElementById('toggle-guide-btn').addEventListener('click', () => overlay.classList.toggle('hidden'));
  document.getElementById('guide-hide-btn').addEventListener('click', () => overlay.classList.add('hidden'));
  document.getElementById('guide-min-btn').addEventListener('click', () => overlay.classList.toggle('minimized'));
  document.getElementById('guide-tts-btn').addEventListener('click', (e) => {
    appState.guideTts = !appState.guideTts;
    e.target.classList.toggle('btn-primary', appState.guideTts);
  });
  document.getElementById('guide-pause-btn').addEventListener('click', (e) => {
    appState.guidePaused = !appState.guidePaused;
    e.target.textContent = appState.guidePaused ? 'Resume' : 'Pause';
  });
  document.getElementById('guide-back-btn').addEventListener('click', () => {
    appState.guideIndex = (appState.guideIndex - 1 + GUIDE_STEPS.length) % GUIDE_STEPS.length;
    updateStep();
  });
  document.getElementById('guide-next-btn').addEventListener('click', () => {
    appState.guideIndex = (appState.guideIndex + 1) % GUIDE_STEPS.length;
    updateStep();
  });
  document.getElementById('guide-skip-btn').addEventListener('click', () => {
    appState.guideIndex = Math.min(GUIDE_STEPS.length - 1, appState.guideIndex + 1);
    updateStep();
  });

  // Draggable header
  const handle = document.getElementById('guide-drag-handle');
  let dragging = false, offsetX = 0, offsetY = 0;
  handle.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    dragging = true;
    const rect = overlay.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    overlay.style.left = `${Math.max(8, Math.min(window.innerWidth - 120, e.clientX - offsetX))}px`;
    overlay.style.top = `${Math.max(8, Math.min(window.innerHeight - 60, e.clientY - offsetY))}px`;
    overlay.style.right = 'auto';
    overlay.style.bottom = 'auto';
  });
  handle.addEventListener('pointerup', () => { dragging = false; });
}

/* ============================================================================
   BOOT SEQUENCE
   ============================================================================ */
function applyTheme(theme) {
  localStorage.setItem('au_os_theme', theme);
  document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('theme-select').value = theme;
}

async function boot() {
  const themeSelect = document.getElementById('theme-select');
  const savedTheme = localStorage.getItem('au_os_theme') || 'obsidian-gold';
  document.documentElement.setAttribute('data-theme', savedTheme);
  themeSelect.value = savedTheme;
  themeSelect.addEventListener('change', (e) => applyTheme(e.target.value));

  // Register Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Call navigator.storage.persist() on boot to pin OPFS/IndexedDB against eviction
  const persistPill = document.getElementById('persist-pill');
  if (navigator.storage && navigator.storage.persist) {
    try {
      const granted = await navigator.storage.persist();
      persistPill.textContent = granted ? 'OPFS Pinned' : 'Storage Best-Effort';
      persistPill.className = `pill ${granted ? 'pill-green' : 'pill-amber'}`;
    } catch {
      persistPill.textContent = 'Storage Active';
    }
  }

  // Check COOP/COEP crossOriginIsolated
  const isoPill = document.getElementById('isolation-pill');
  const coiBanner = document.getElementById('coi-banner');
  if (window.crossOriginIsolated) {
    isoPill.textContent = 'COOP/COEP Isolated';
    isoPill.className = 'pill pill-green';
    coiBanner.hidden = true;
  } else {
    isoPill.textContent = 'Non-Isolated Fallback';
    isoPill.className = 'pill pill-amber';
    coiBanner.hidden = false;
  }
  document.getElementById('reload-coi-btn').addEventListener('click', () => location.reload());

  // Navigation wiring
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.activeView = btn.dataset.view;
      document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderView(appState.activeView);
    });
  });

  document.getElementById('quick-doctor-btn').addEventListener('click', () => {
    getCoreContext().switchView('doctor');
  });

  initGuideOverlay();
  renderView('core');
}

boot();
