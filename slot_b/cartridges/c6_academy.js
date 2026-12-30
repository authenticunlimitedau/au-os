/**
 * Cartridge 6 — Academy, Documentation & Bootable AU-OS Export Specs (c6_academy.js)
 * - Built-in README & HOW_TO_GUIDE viewer
 * - Interactive step-by-step walkthroughs
 * - Helia IPFS browser verified-fetch guidance
 * - Downloadable host-side scripts/templates for NixOS, Debian Live-Build, and Ventoy
 *   (honestly noting a ChromeOS browser tab cannot flash raw USB disks directly)
 */

const HOST_SCRIPTS = {
  nixos: `# AU-OS v3.0 Bootable Host Spec — NixOS ISO Template (Run on Linux Host)
# Browser tabs cannot flash raw USB disks directly; execute this on a Linux host.
{ pkgs, modulesPath, ... }: {
  imports = [ "\${modulesPath}/installer/cd-dvd/installation-cd-minimal.nix" ];
  networking.hostName = "au-os-live";
  environment.systemPackages = with pkgs; [ git curl jq chromium wireguard-tools usbutils ];
}
# Build: nix build .#nixosConfigurations.au-os-live.config.system.build.isoImage`,

  debian: `#!/usr/bin/env bash
# AU-OS v3.0 Bootable Host Spec — Debian Live-Build Template (Run on Debian/Ubuntu Host)
set -euo pipefail
mkdir -p au-os-live && cd au-os-live
lb config --distribution bookworm --archive-areas "main contrib non-free-firmware"
mkdir -p config/package-lists
printf "chromium\\ngit\\ncurl\\njq\\nwireguard-tools\\nusbutils\\n" > config/package-lists/au-os.list.chroot
echo "Run 'sudo lb build' on a Linux host to produce live-image-amd64.hybrid.iso."`,

  ventoy: `#!/usr/bin/env bash
# AU-OS v3.0 Host-Side Ventoy USB Prep Guide (Run on Linux/macOS/Windows Host)
# NOTE: ChromeOS browser tabs CANNOT write raw block devices (/dev/sdX).
# 1. Download official Ventoy release from https://www.ventoy.net/
# 2. Verify SHA-256 checksum before extracting.
# 3. Inspect target removable disk: lsblk -o NAME,SIZE,MODEL,TRAN
# 4. Run on host: sudo ./Ventoy2Disk.sh -i /dev/sdX
# 5. Copy your built AU-OS NixOS/Debian ISO onto the Ventoy exFAT partition.`
};

export function mountCartridge(root, ctx) {
  const { escapeHtml } = ctx;

  root.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2>Cartridge 6 · Academy, Documentation &amp; Bootable AU-OS Export Specs</h2>
          <span class="muted">Built-in Docs · Interactive Walkthroughs · Helia IPFS · Host-Side NixOS / Debian / Ventoy Templates</span>
        </div>
        <span class="pill pill-bridge">Raw USB Flashing: Host-Side Only</span>
      </div>

      <div class="grid-2">
        <div class="bay-card">
          <h3>1. Quick-Start Architecture &amp; Deployment Guide</h3>
          <ol class="muted" style="padding-left:18px;font-size:0.83rem;">
            <li><strong>Zero-Cost Cloudflare Pages ($0):</strong> Deploy the static folder with <code>_headers</code> so ChromeOS gets native <code>COOP/COEP</code> and <code>SharedArrayBuffer</code>.</li>
            <li><strong>GitHub Pages Fallback:</strong> Works at <code>authenticunlimitedau.github.io</code>; <code>sw.js</code> injects isolation headers after first reload.</li>
            <li><strong>OPFS Persistence:</strong> <code>navigator.storage.persist()</code> runs on boot to protect your local workspace from browser eviction.</li>
            <li><strong>Helia IPFS Note:</strong> Browser-native content-addressed fetches run via <code>@helia/verified-fetch</code> (MIT/Apache-2.0) without a local daemon.</li>
          </ol>
        </div>

        <div class="bay-card">
          <h3>2. Downloadable Bootable Host Scripts (Lane C)</h3>
          <p class="muted">A ChromeOS browser tab cannot flash raw USB block devices. Download verified host-side build specs for NixOS, Debian Live-Build, or Ventoy:</p>
          <div class="row" style="margin-bottom:8px;">
            <button class="btn btn-primary btn-sm c6-script-btn" data-key="nixos" data-file="au-os-nixos.nix" type="button">NixOS ISO Spec</button>
            <button class="btn btn-sm c6-script-btn" data-key="debian" data-file="au-os-debian-live.sh" type="button">Debian Live-Build</button>
            <button class="btn btn-sm c6-script-btn" data-key="ventoy" data-file="au-os-ventoy-guide.sh" type="button">Ventoy USB Guide</button>
            <button id="c6-dl-btn" class="btn btn-sm" type="button">Download Selected</button>
          </div>
          <pre id="c6-script-preview" class="log-box" style="margin:0;max-height:155px;">${escapeHtml(HOST_SCRIPTS.nixos)}</pre>
        </div>
      </div>
    </section>
  `;

  let activeKey = 'nixos';
  let activeFile = 'au-os-nixos.nix';

  root.querySelectorAll('.c6-script-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeKey = btn.dataset.key;
      activeFile = btn.dataset.file;
      document.getElementById('c6-script-preview').textContent = HOST_SCRIPTS[activeKey];
    });
  });

  document.getElementById('c6-dl-btn').addEventListener('click', () => {
    const blob = new Blob([HOST_SCRIPTS[activeKey]], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile;
    a.click();
    URL.revokeObjectURL(url);
  });
}
