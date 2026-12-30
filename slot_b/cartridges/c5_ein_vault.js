/**
 * Cartridge 5 — Enterprise EIN Vault, Comms & Off-Grid Templates (c5_ein_vault.js)
 * - Read-only EIN readiness dashboard & NIST SP 800-171 Rev 3 checklist
 * - Human-in-the-loop grant checklists (keyless Grants.gov Search2)
 * - WireGuard config generator (with honest native OS handoff guidance for kernel WireGuard & Android SatelliteManager 911 SOS)
 * - Safe SMTP / cloud-fax adapter stubs (honest pricing & Bridge-Required boundaries)
 */

import { SecretSanitizer } from '../auth_passkey.js';

export function generateWireGuardConfig({ address = '10.66.0.2/32', dns = '1.1.1.1', endpoint = 'vpn.example.com:51820', allowedIps = '0.0.0.0/0, ::/0' } = {}) {
  return `[Interface]
# Replace with key generated in native WireGuard app (never commit real private keys)
PrivateKey = <GENERATE_IN_NATIVE_WIREGUARD_CLIENT>
Address = ${address}
DNS = ${dns}

[Peer]
PublicKey = <SERVER_PUBLIC_KEY>
Endpoint = ${endpoint}
AllowedIPs = ${allowedIps}
PersistentKeepalive = 25`;
}

export function mountCartridge(root, ctx) {
  const { escapeHtml, requestHumanApproval } = ctx;

  root.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2>Cartridge 5 · Enterprise EIN Vault, Comms &amp; Off-Grid Templates</h2>
          <span class="muted">Read-Only Readiness · Human-in-the-Loop Grants.gov Search2 · WireGuard Template · Native OS Handoff</span>
        </div>
        <span class="pill pill-bridge">Kernel VPN / Satellite SOS: Native OS Only</span>
      </div>

      <div class="banner banner-amber" style="margin-bottom:14px;">
        <div>
          <strong>Honest Platform Boundary:</strong> Standard browser tabs <strong>cannot</strong> run raw kernel <code>WireGuard</code> tunnels, raw SMTP/IMAP sockets, or Android <code>SatelliteManager</code> 911 SOS (privileged carrier/OS permission). Use the templates below to hand off cleanly to ChromeOS WireGuard / Android Settings.
        </div>
      </div>

      <div class="grid-2">
        <div class="bay-card">
          <h3>1. Human-in-the-Loop Federal Grant Checklist</h3>
          <p class="muted">Keyless public discovery via <code>Grants.gov Search2</code>. Human approval required before any external submission.</p>
          <ul class="muted" style="padding-left:18px;font-size:0.82rem;">
            <li><input type="checkbox" checked /> SAM.gov UEI &amp; EIN verified locally (scrubbed by SecretSanitizer)</li>
            <li><input type="checkbox" /> SBA / Grants.gov Search2 opportunity shortlisted</li>
            <li><input type="checkbox" /> NIST SP 800-171 Rev 3 (97 controls) / DFARS Rev 2 review complete</li>
            <li><input type="checkbox" /> Human operator sign-off before portal upload</li>
          </ul>
          <button id="c5-grant-preview" class="btn btn-primary btn-sm" type="button">Preview Grants.gov Search2 Payload</button>
          <pre id="c5-grant-out" class="log-box" style="margin-top:8px;max-height:100px;">Ready (read-only).</pre>
        </div>

        <div class="bay-card">
          <h3>2. WireGuard Config Generator (Native Handoff)</h3>
          <div class="row">
            <input id="c5-wg-endpoint" type="text" value="vpn.authenticunlimited.example:51820" style="flex:1;" />
            <button id="c5-wg-gen" class="btn btn-primary btn-sm" type="button">Generate .conf</button>
          </div>
          <pre id="c5-wg-out" class="log-box" style="margin-top:8px;max-height:150px;">${escapeHtml(generateWireGuardConfig())}</pre>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <h3>3. Comms &amp; Cloud-Fax Adapter Stubs (Safe Draft Mode)</h3>
        <span class="pill pill-amber">No Free Programmable Fax Tier</span>
      </div>
      <p class="muted">Browser tabs cannot open raw SMTP sockets. Programmable fax APIs are paid (e.g., Telnyx ~$0.007/pg + DID, Phaxio ~$0.07/pg). Drafts are scrubbed by SecretSanitizer and require human approval before handoff.</p>
      <div class="row">
        <button id="c5-draft-export" class="btn btn-sm" type="button">Prepare Sanitized Comms Draft</button>
      </div>
      <pre id="c5-comms-out" class="log-box" style="margin-top:8px;max-height:90px;">Idle.</pre>
    </section>
  `;

  document.getElementById('c5-grant-preview').addEventListener('click', () => {
    const sample = {
      endpoint: 'https://api.grants.gov/v1/api/search2',
      method: 'POST',
      auth: 'NONE (Keyless public federal API)',
      body: { keyword: 'SBIR', oppStatuses: 'posted', rows: 10 }
    };
    document.getElementById('c5-grant-out').textContent = JSON.stringify(sample, null, 2);
  });

  document.getElementById('c5-wg-gen').addEventListener('click', () => {
    const ep = document.getElementById('c5-wg-endpoint').value.trim();
    document.getElementById('c5-wg-out').textContent = generateWireGuardConfig({ endpoint: ep || 'vpn.example.com:51820' });
  });

  document.getElementById('c5-draft-export').addEventListener('click', async () => {
    const ok = await requestHumanApproval(
      'Prepare Sanitized Comms Draft?',
      'Generates a local SecretSanitizer-scrubbed JSON draft for manual SMTP/fax handoff. Nothing is transmitted automatically.'
    );
    if (!ok) return;
    const draft = SecretSanitizer.scrubObject({
      channel: 'manual_handoff',
      createdAt: new Date().toISOString(),
      note: 'All EINs, API keys, and local paths scrubbed prior to export.'
    });
    document.getElementById('c5-comms-out').textContent = JSON.stringify(draft, null, 2);
  });
}
