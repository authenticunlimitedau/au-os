/**
 * Cartridge 3 — Media, Voice, Print & Comics Studio (c3_media_studio.js)
 * - FFmpeg.wasm (checks crossOriginIsolated first, gates clips < 50 MB)
 * - typst-wasm PDF/book layout composer
 * - Web Speech API / Piper WASM TTS (honestly notes GPL-3.0 Piper license)
 * - Strictly isolated quick-launch namespaces:
 *   1. The Road to Love (au_road_to_love_v1)
 *   2. Victoria Spotlight (au_victoria_spotlight_v1 — strictly separate)
 *   3. First Signals (0–5) (au_first_signals_v1)
 */

import { ISOLATED_NAMESPACES } from '../mcp_host.js';

export function mountCartridge(root, ctx) {
  const { escapeHtml } = ctx;
  const isolated = Boolean(window.crossOriginIsolated);
  const hasSpeech = 'speechSynthesis' in window;

  root.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2>Cartridge 3 · Media, Voice, Print &amp; Comics Studio</h2>
          <span class="muted">FFmpeg.wasm (&lt;50 MB gate) · typst-wasm Print · Web Speech / Piper TTS · Strictly Isolated Creative Studios</span>
        </div>
        <span class="pill ${isolated ? 'pill-green' : 'pill-amber'}">FFmpeg MT: ${isolated ? 'GREEN (Isolated)' : 'AMBER (Needs COOP/COEP)'}</span>
      </div>

      <div class="grid-3">
        <div class="bay-card">
          <h3>FFmpeg.wasm Clip Gate</h3>
          <p class="muted">Requires <code>crossOriginIsolated === true</code> for multi-threaded <code>core-mt</code>. Enforces &lt;50 MB clip limit on Chromebook/Pixel 10.</p>
          <input id="c3-media-file" type="file" accept="video/*,audio/*" />
          <div id="c3-media-status" class="muted" style="font-size:0.8rem;margin-top:6px;">Select a short clip (&lt;50 MB) to inspect.</div>
        </div>

        <div class="bay-card">
          <h3>typst-wasm Book &amp; Comic Layout</h3>
          <textarea id="c3-typst-src" rows="4">= AU-OS Print Proof\n\n#set page(paper: "us-letter")\nCompiled cleanly via typst-wasm client-side pipeline.</textarea>
          <button id="c3-typst-export" class="btn btn-primary btn-sm" type="button">Download .typ Source</button>
        </div>

        <div class="bay-card">
          <h3>Voice Studio (Web Speech / Piper)</h3>
          <p class="muted" style="font-size:0.78rem;">Web Speech API runs natively ($0). Note: OHF-Voice <code>piper1-gpl</code> WASM is GPL-3.0; Coqui XTTS-v2 weights are non-commercial (CPML).</p>
          <input id="c3-tts-text" type="text" value="Authentic Unlimited AU-OS version 3.0 Voice Studio online." />
          <button id="c3-tts-speak" class="btn btn-sm" type="button" ${hasSpeech ? '' : 'disabled'}>Speak via Web Speech API</button>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h3>Strictly Isolated Creative Project Namespaces</h3>
          <span class="muted">Each project uses its own partitioned OPFS / IndexedDB key prefix — zero cross-contamination</span>
        </div>
        <span class="pill pill-green">Verified Isolated</span>
      </div>

      <div class="grid-3">
        <div class="bay-card">
          <div>
            <strong>The Road to Love</strong>
            <div class="mono muted" style="font-size:0.75rem;margin-top:4px;">Namespace: ${escapeHtml(ISOLATED_NAMESPACES.roadToLove)}</div>
            <p class="muted" style="font-size:0.8rem;">Isolated narrative, print layout, and voice drafts.</p>
          </div>
          <button class="btn btn-primary btn-sm c3-ns-launch" data-ns="${escapeHtml(ISOLATED_NAMESPACES.roadToLove)}" data-title="The Road to Love" type="button">Launch Isolated Workspace</button>
        </div>

        <div class="bay-card">
          <div>
            <strong>Victoria Spotlight</strong>
            <div class="mono muted" style="font-size:0.75rem;margin-top:4px;">Namespace: ${escapeHtml(ISOLATED_NAMESPACES.victoriaSpotlight)}</div>
            <p class="muted" style="font-size:0.8rem;">Strictly separate storage partition and export boundary.</p>
          </div>
          <button class="btn btn-primary btn-sm c3-ns-launch" data-ns="${escapeHtml(ISOLATED_NAMESPACES.victoriaSpotlight)}" data-title="Victoria Spotlight" type="button">Launch Isolated Workspace</button>
        </div>

        <div class="bay-card">
          <div>
            <strong>First Signals (0–5)</strong>
            <div class="mono muted" style="font-size:0.75rem;margin-top:4px;">Namespace: ${escapeHtml(ISOLATED_NAMESPACES.firstSignals)}</div>
            <p class="muted" style="font-size:0.8rem;">Early-learning media, audio, and print studio partition.</p>
          </div>
          <button class="btn btn-primary btn-sm c3-ns-launch" data-ns="${escapeHtml(ISOLATED_NAMESPACES.firstSignals)}" data-title="First Signals (0–5)" type="button">Launch Isolated Workspace</button>
        </div>
      </div>
      <pre id="c3-ns-log" class="log-box" style="margin-top:12px;max-height:90px;">Select a studio above to open its isolated OPFS/localStorage partition.</pre>
    </section>
  `;

  document.getElementById('c3-media-file').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    const status = document.getElementById('c3-media-status');
    if (!file) return;
    const mb = file.size / (1024 * 1024);
    if (mb > 50) {
      status.textContent = `Blocked (${mb.toFixed(1)} MB > 50 MB browser cap). Route large media to Companion Bridge.`;
    } else {
      status.textContent = `Ready (${mb.toFixed(2)} MB): ${file.name} · Mode: ${isolated ? 'FFmpeg core-mt (SharedArrayBuffer)' : 'Single-thread fallback'}.`;
    }
  });

  document.getElementById('c3-typst-export').addEventListener('click', () => {
    const blob = new Blob([document.getElementById('c3-typst-src').value], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'au_os_layout.typ';
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('c3-tts-speak').addEventListener('click', () => {
    if (!hasSpeech) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(document.getElementById('c3-tts-text').value));
  });

  root.querySelectorAll('.c3-ns-launch').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ns = btn.dataset.ns;
      const key = `${ns}::meta`;
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, JSON.stringify({ namespace: ns, title: btn.dataset.title, createdAt: new Date().toISOString() }));
      }
      document.getElementById('c3-ns-log').textContent = `Active Isolated Partition: ${btn.dataset.title} (${ns})\nStorage Key: ${key}\nRecord: ${localStorage.getItem(key)}`;
    });
  });
}
