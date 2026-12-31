/**
 * Cartridge 2 — Universal Device Doctor (c2_device_doctor.js)
 * Dual-Plane Architecture:
 * - Plane 1 (Direct Chromebook WebUSB + WebSerial): Tango ya-webadb + scrcpy UHID (Android & Fire TV),
 *   WebRCM (Nintendo Switch), melonDS WASM (DS with user BIOS/firmware), UART/ROS 2 via WebSerial.
 * - Plane 2 (Encrypted Companion Bridge wss://127.0.0.1:8443): libimobiledevice/iOS DFU,
 *   Windows libwdi/Zadig, Linux udev/fwupd, flashrom, BlackBerry/Palm/Windows Phone.
 */

export function mountCartridge(root, ctx) {
  const { escapeHtml } = ctx;
  const hasUsb = typeof navigator !== 'undefined' && 'usb' in navigator;
  const hasSerial = typeof navigator !== 'undefined' && 'serial' in navigator;

  root.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2>Cartridge 2 · Universal Device Doctor (Dual-Plane)</h2>
          <span class="muted">Plane 1: Direct Chromebook WebUSB / WebSerial · Plane 2: Encrypted Companion Bridge (<code>wss://127.0.0.1:8443</code>)</span>
        </div>
        <a class="btn btn-primary btn-sm" href="./device_doctor.html" target="_blank" rel="noopener">Open Standalone device_doctor.html</a>
      </div>

      <div class="grid-2">
        <div class="bay-card">
          <div class="row" style="justify-content:space-between;">
            <h3>Plane 1 · Direct Browser Hardware</h3>
            <span class="pill ${hasUsb && hasSerial ? 'pill-green' : 'pill-amber'}">USB:${hasUsb ? 'ON' : 'OFF'} · Serial:${hasSerial ? 'ON' : 'OFF'}</span>
          </div>
          <p class="muted">Supported natively in Chromebook ChromeOS &amp; Android Chrome:</p>
          <ul class="muted" style="margin:4px 0 10px;padding-left:18px;font-size:0.82rem;">
            <li><strong>Android &amp; Fire TV:</strong> Tango <code>ya-webadb</code> + <code>scrcpy</code> UHID mouse/keyboard</li>
            <li><strong>Nintendo Switch:</strong> <code>WebRCM</code> payload injection (ChromeOS &amp; unrooted Android)</li>
            <li><strong>Nintendo DS:</strong> <code>melonDS</code> WASM (requires user-supplied BIOS/firmware dumps)</li>
            <li><strong>UART / ROS 2:</strong> Direct <code>WebSerial</code> telemetry console</li>
          </ul>
          <div class="row">
            <button id="c2-usb-btn" class="btn btn-primary btn-sm" type="button" ${hasUsb ? '' : 'disabled'}>Request WebUSB Device</button>
            <button id="c2-serial-btn" class="btn btn-sm" type="button" ${hasSerial ? '' : 'disabled'}>Request WebSerial Port</button>
          </div>
          <pre id="c2-plane1-log" class="log-box" style="margin-top:8px;max-height:110px;">Ready for WebUSB / WebSerial device enumeration.</pre>
        </div>

        <div class="bay-card">
          <div class="row" style="justify-content:space-between;">
            <h3>Plane 2 · Companion Bridge (Host-Only Tools)</h3>
            <span class="pill pill-bridge">BRIDGE-REQUIRED</span>
          </div>
          <p class="muted">Required for OS-privileged drivers: <code>libimobiledevice</code>/iOS DFU, Windows <code>libwdi</code>/Zadig, Linux <code>udev</code>/<code>fwupd</code>, <code>flashrom</code>, BlackBerry/Palm/Windows Phone.</p>
          <div class="row">
            <input id="c2-bridge-url" type="url" value="wss://127.0.0.1:8443" style="flex:1;" />
            <button id="c2-bridge-ping" class="btn btn-sm" type="button">Connect WSS Bridge</button>
          </div>
          <pre id="c2-bridge-log" class="log-box" style="margin-top:8px;max-height:110px;">Bridge idle. Never pretends browser tabs can run raw kernel drivers.</pre>
        </div>
      </div>
    </section>
  `;

  document.getElementById('c2-usb-btn').addEventListener('click', async () => {
    const log = document.getElementById('c2-plane1-log');
    try {
      const device = await navigator.usb.requestDevice({ filters: [] });
      log.textContent = `WebUSB Paired: ${device.productName || 'USB Device'} (VID: 0x${device.vendorId.toString(16)}, PID: 0x${device.productId.toString(16)})`;
    } catch (err) {
      log.textContent = `WebUSB request canceled or blocked: ${escapeHtml(err.message)}`;
    }
  });

  document.getElementById('c2-serial-btn').addEventListener('click', async () => {
    const log = document.getElementById('c2-plane1-log');
    try {
      const port = await navigator.serial.requestPort();
      const info = port.getInfo();
      log.textContent = `WebSerial Port Selected: VID=${info.usbVendorId ?? 'n/a'}, PID=${info.usbProductId ?? 'n/a'} (ready for 115200 baud UART / ROS 2).`;
    } catch (err) {
      log.textContent = `WebSerial canceled: ${escapeHtml(err.message)}`;
    }
  });

  document.getElementById('c2-bridge-ping').addEventListener('click', () => {
    const url = document.getElementById('c2-bridge-url').value.trim();
    const log = document.getElementById('c2-bridge-log');
    if (!url.startsWith('wss://127.0.0.1') && !url.startsWith('wss://localhost')) {
      log.textContent = 'Blocked: Companion Bridge must use encrypted local loopback wss://127.0.0.1:8443.';
      return;
    }
    log.textContent = `Dialing ${url}…`;
    try {
      const ws = new WebSocket(url);
      ws.onopen = () => {
        log.textContent = `Connected to Companion Bridge at ${url}. Sending MCP health ping…`;
        ws.send(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'bridge.capabilities' }));
      };
      ws.onmessage = (ev) => { log.textContent = `Bridge reply: ${ev.data}`; };
      ws.onerror = () => {
        log.textContent = `No local Companion Bridge listening on ${url} (expected on pure Chromebook Zero-Termux mode).`;
      };
    } catch (err) {
      log.textContent = `Bridge error: ${err.message}`;
    }
  });
}
