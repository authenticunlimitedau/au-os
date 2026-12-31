/**
 * Cartridge 1 — Dream Studio & Full-Lifecycle Code Builder (c1_dream_studio.js)
 * - Combinatorial primitive pairing from Layer 2 Auto Parts Store -> 5-Bay Garage
 * - Optional WebGPU small-model offline lane (WebLLM / Transformers.js v4)
 * - Optional BYOK Interactions API (gemini-helium / gemini-3.5-flash-lite -> OpenRouter :free / Groq -> deterministic offline fallback)
 * - Ruffle / WebGL legacy game preview sandbox
 * - Clean handoff prompts for native host builds (Xcode / Android / Docker)
 */

import { BrainRouter } from '../mcp_host.js';

export function mountCartridge(root, ctx) {
  const { state, escapeHtml } = ctx;
  const primitives = Array.from(state.store.hotItems.values());
  const hasWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator;

  root.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2>Cartridge 1 · Dream Studio &amp; Full-Lifecycle Code Builder</h2>
          <span class="muted">Combinatorial DreamCoder Primitive Pairing · WebGPU Sub-4B Lane · Ruffle/WebGL · Native Host Handoff</span>
        </div>
        <span class="pill ${hasWebGPU ? 'pill-green' : 'pill-amber'}">WebGPU: ${hasWebGPU ? 'GREEN' : 'AMBER (WASM Fallback)'}</span>
      </div>

      <div class="grid-2">
        <div class="bay-card">
          <h3>1. Combinatorial Primitive Pairing &rarr; 5-Bay Garage</h3>
          <p class="muted">Select two compatible primitives from the Auto Parts Store to compose a new build pipeline and stage it in the 5-Bay Garage.</p>
          <div class="stack">
            <select id="c1-prim-a">
              ${primitives.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${escapeHtml(p.inputType)} → ${escapeHtml(p.outputType)})</option>`).join('')}
            </select>
            <select id="c1-prim-b">
              ${primitives.map((p, i) => `<option value="${escapeHtml(p.id)}" ${i === 1 ? 'selected' : ''}>${escapeHtml(p.name)} (${escapeHtml(p.inputType)} → ${escapeHtml(p.outputType)})</option>`).join('')}
            </select>
            <input id="c1-build-name" type="text" placeholder="Composed build name (e.g., Telemetry-to-Typst Pipeline)" />
            <button id="c1-compose-btn" class="btn btn-primary" type="button">Compose &amp; Stage in 5-Bay Garage</button>
            <pre id="c1-compose-out" class="log-box" style="margin:0;max-height:110px;">Select two primitives to generate a composable ES module pipeline.</pre>
          </div>
        </div>

        <div class="bay-card">
          <h3>2. WebGPU Local AI &amp; BYOK Interactions API</h3>
          <p class="muted">Offline WebLLM / Transformers.js v4 (sub-4B quantized) or BYOK <code>gemini-helium</code> / <code>gemini-3.5-flash-lite</code> &rarr; OpenRouter <code>:free</code> &rarr; Groq &rarr; Offline Matcher.</p>
          <div class="stack">
            <div class="row">
              <select id="c1-model" style="width:auto;">
                <option value="offline">Offline Capability Matcher ($0)</option>
                <option value="gemini-helium">BYOK Gemini (gemini-helium)</option>
                <option value="gemini-3.5-flash-lite">BYOK Gemini (gemini-3.5-flash-lite)</option>
                <option value="openrouter">BYOK OpenRouter (:free)</option>
                <option value="groq">BYOK Groq</option>
              </select>
              <input id="c1-apikey" type="password" placeholder="Optional BYOK key (memory-only)" style="flex:1;" />
            </div>
            <textarea id="c1-prompt" rows="2" placeholder="Describe the component or module to scaffold…"></textarea>
            <button id="c1-gen-btn" class="btn btn-primary btn-sm" type="button">Generate Blueprint</button>
            <pre id="c1-gen-out" class="log-box" style="margin:0;max-height:105px;">Ready.</pre>
          </div>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="grid-2">
        <div class="bay-card">
          <h3>3. Ruffle / WebGL Legacy Preview Sandbox</h3>
          <p class="muted">Verify WebGL2 context and stage SWF/HTML5 legacy assets using Ruffle (MIT/Apache-2.0) directly in ChromeOS.</p>
          <canvas id="c1-webgl-canvas" width="320" height="90" style="width:100%;border-radius:8px;border:1px solid var(--border);background:#050508;"></canvas>
          <div class="row" style="margin-top:8px;">
            <button id="c1-webgl-test" class="btn btn-sm" type="button">Verify WebGL2 Context</button>
            <span id="c1-webgl-status" class="pill pill-gold">Idle</span>
          </div>
        </div>

        <div class="bay-card">
          <h3>4. Native Host Build Handoff (Lane C)</h3>
          <p class="muted">Browser tabs cannot compile native Xcode, Android Gradle, or Docker images directly. Generate clean, reproducible handoff specs:</p>
          <div class="row">
            <button class="btn btn-sm c1-handoff-btn" data-target="android" type="button">Android Gradle Spec</button>
            <button class="btn btn-sm c1-handoff-btn" data-target="xcode" type="button">Xcode / Swift Spec</button>
            <button class="btn btn-sm c1-handoff-btn" data-target="docker" type="button">Docker Multi-Stage Spec</button>
          </div>
          <pre id="c1-handoff-out" class="log-box" style="margin-top:8px;max-height:110px;">Select a target to generate a ready-to-run host handoff prompt.</pre>
        </div>
      </div>
    </section>
  `;

  document.getElementById('c1-compose-btn').addEventListener('click', () => {
    const a = state.store.hotItems.get(document.getElementById('c1-prim-a').value);
    const b = state.store.hotItems.get(document.getElementById('c1-prim-b').value);
    if (!a || !b) return;
    const name = document.getElementById('c1-build-name').value.trim() || `${a.name} + ${b.name}`;
    const composedCode = `// Composed Pipeline: ${name}\n// Stage A (${a.id}): ${a.transform}\n// Stage B (${b.id}): ${b.transform}\nexport const pipeline = async (input, fnA, fnB) => fnB(await fnA(input));`;
    try {
      const bay = state.garage.assignBuild({
        name,
        cartridge: 'c1_dream_studio',
        slotType: b.outputType,
        primitives: [a.id, b.id],
        code: composedCode
      });
      document.getElementById('c1-compose-out').textContent = `Staged in ${bay.id} (${state.garage.activeCount()}/5 active).\n\n${composedCode}`;
    } catch (err) {
      document.getElementById('c1-compose-out').textContent = err.message;
    }
  });

  document.getElementById('c1-gen-btn').addEventListener('click', async () => {
    const sel = document.getElementById('c1-model').value;
    const apiKey = document.getElementById('c1-apikey').value.trim();
    const goal = document.getElementById('c1-prompt').value.trim() || 'Build a static offline PWA widget';
    const provider = sel.startsWith('gemini') ? 'gemini' : sel;
    const res = await BrainRouter.runGoal({ goal, provider, model: sel, apiKey, autoPartsStore: state.store });
    document.getElementById('c1-gen-out').textContent = JSON.stringify(res, null, 2);
  });

  document.getElementById('c1-webgl-test').addEventListener('click', () => {
    const canvas = document.getElementById('c1-webgl-canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const pill = document.getElementById('c1-webgl-status');
    if (gl) {
      gl.clearColor(0.08, 0.07, 0.03, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      pill.textContent = `WebGL Ready (${gl instanceof WebGL2RenderingContext ? 'WebGL2' : 'WebGL1'})`;
      pill.className = 'pill pill-green';
    } else {
      pill.textContent = 'WebGL Unavailable';
      pill.className = 'pill pill-amber';
    }
  });

  const HANDOFFS = {
    android: `# Native Android Host Handoff (Kotlin + Compose, minSdk 29, targetSdk 35)\n./gradlew compileDebugKotlin testDebugUnitTest assembleDebug`,
    xcode: `# Native macOS/Xcode Host Handoff\nxcodebuild -scheme AUOSApp -destination 'generic/platform=iOS' clean build`,
    docker: `# Docker Host Build Handoff\ndocker build --platform linux/amd64,linux/arm64 -t au-os-companion:v3 .`
  };
  root.querySelectorAll('.c1-handoff-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('c1-handoff-out').textContent = HANDOFFS[btn.dataset.target];
    });
  });
}
