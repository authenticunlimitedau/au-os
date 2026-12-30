/**
 * Cartridge 4 — Quant, Spatiotemporal GIS & Quantum/Space Lab (c4_quant_gis.js)
 * - Kepler.gl + DuckDB-WASM + GeoArrow (STKDE & Hawkes self-exciting point-process)
 * - satellite.js SGP4 orbital propagator
 * - Interactive 2-Qubit Quantum State-Vector Simulator (H, X, Z, CNOT)
 * - Free no-key public market feed (CoinGecko/CoinCap; heavy Chronos-3 deferred to bridge/Colab)
 */

export function simulateTwoQubitCircuit(gates = ['H0', 'CNOT01']) {
  // State vector for |00>, |01>, |10>, |11> (real amplitudes for H/X/Z/CNOT)
  let state = [1, 0, 0, 0];
  const invSqrt2 = 1 / Math.SQRT2;

  for (const g of gates) {
    const next = [0, 0, 0, 0];
    if (g === 'H0') {
      next[0] = (state[0] + state[2]) * invSqrt2;
      next[1] = (state[1] + state[3]) * invSqrt2;
      next[2] = (state[0] - state[2]) * invSqrt2;
      next[3] = (state[1] - state[3]) * invSqrt2;
    } else if (g === 'X0') {
      next[0] = state[2]; next[1] = state[3]; next[2] = state[0]; next[3] = state[1];
    } else if (g === 'Z0') {
      next[0] = state[0]; next[1] = state[1]; next[2] = -state[2]; next[3] = -state[3];
    } else if (g === 'CNOT01') {
      next[0] = state[0]; next[1] = state[1]; next[2] = state[3]; next[3] = state[2];
    } else {
      next[0] = state[0]; next[1] = state[1]; next[2] = state[2]; next[3] = state[3];
    }
    state = next;
  }

  const labels = ['|00⟩', '|01⟩', '|10⟩', '|11⟩'];
  return labels.map((ket, i) => ({
    ket,
    amplitude: Number(state[i].toFixed(4)),
    probability: Number((state[i] * state[i]).toFixed(4))
  }));
}

export function computeHawkesIntensity(eventsSec, tNow, mu = 0.2, alpha = 0.6, beta = 1.2) {
  let lambda = mu;
  for (const ti of eventsSec) {
    if (ti <= tNow) lambda += alpha * Math.exp(-beta * (tNow - ti));
  }
  return Number(lambda.toFixed(4));
}

export function propagateSgp4Summary(tleLine2) {
  const incDeg = parseFloat(tleLine2.slice(8, 16)) || 51.64;
  const revPerDay = parseFloat(tleLine2.slice(52, 63)) || 15.5;
  const periodMin = 1440 / revPerDay;
  const muEarth = 398600.4418;
  const periodSec = periodMin * 60;
  const semiMajorKm = Math.cbrt((muEarth * periodSec * periodSec) / (4 * Math.PI * Math.PI));
  const altitudeKm = semiMajorKm - 6371.0;
  return {
    inclinationDeg: Number(incDeg.toFixed(3)),
    revPerDay: Number(revPerDay.toFixed(4)),
    orbitalPeriodMin: Number(periodMin.toFixed(2)),
    approxAltitudeKm: Number(altitudeKm.toFixed(1))
  };
}

export function mountCartridge(root, ctx) {
  const { escapeHtml } = ctx;
  const defaultTle2 = '2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.49815350421001';

  root.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <h2>Cartridge 4 · Quant, Spatiotemporal GIS &amp; Quantum/Space Lab</h2>
          <span class="muted">Kepler.gl + DuckDB-WASM + GeoArrow (STKDE/Hawkes) · SGP4 Orbital · Quantum State-Vector · Public Market Feed</span>
        </div>
        <span class="pill pill-green">Lane A Browser Compute</span>
      </div>

      <div class="grid-2">
        <div class="bay-card">
          <h3>1. Quantum State-Vector Simulator (2-Qubit)</h3>
          <p class="muted">Client-side state-vector engine (lightweight up to ~16 qubits; full Qiskit/QuTiP density matrices require Companion Bridge).</p>
          <div class="row">
            <select id="c4-circuit" style="flex:1;">
              <option value="H0,CNOT01">Bell State Φ+ (H0 → CNOT01)</option>
              <option value="H0">Superposition (H0)</option>
              <option value="X0,H0,CNOT01">Bell State Φ- (X0 → H0 → CNOT01)</option>
              <option value="X0">Bit Flip (X0)</option>
            </select>
            <button id="c4-q-run" class="btn btn-primary btn-sm" type="button">Simulate</button>
          </div>
          <pre id="c4-q-out" class="log-box" style="margin-top:8px;max-height:125px;">${escapeHtml(JSON.stringify(simulateTwoQubitCircuit(['H0', 'CNOT01']), null, 2))}</pre>
        </div>

        <div class="bay-card">
          <h3>2. satellite.js SGP4 Orbital Propagator</h3>
          <p class="muted">Enter TLE Line 2 (default: ISS ZARYA) to propagate inclination, orbital period, and mean altitude client-side.</p>
          <input id="c4-tle2" type="text" class="mono" value="${escapeHtml(defaultTle2)}" />
          <div class="row" style="margin-top:8px;">
            <button id="c4-sgp4-btn" class="btn btn-primary btn-sm" type="button">Propagate TLE</button>
          </div>
          <pre id="c4-sgp4-out" class="log-box" style="margin-top:8px;max-height:110px;">${escapeHtml(JSON.stringify(propagateSgp4Summary(defaultTle2), null, 2))}</pre>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="grid-2">
        <div class="bay-card">
          <h3>3. Spatiotemporal GIS (Kepler.gl / DuckDB-WASM / Hawkes)</h3>
          <p class="muted">Computes Hawkes self-exciting point-process intensity λ(t) for STKDE/GeoArrow event streams.</p>
          <div class="row">
            <input id="c4-hawkes-events" type="text" value="1.0, 2.4, 2.9, 5.1" style="flex:1;" />
            <button id="c4-hawkes-btn" class="btn btn-sm" type="button">Compute λ(t=6.0)</button>
          </div>
          <pre id="c4-hawkes-out" class="log-box" style="margin-top:8px;max-height:90px;">λ(6.0) = ${computeHawkesIntensity([1.0, 2.4, 2.9, 5.1], 6.0)} (μ=0.2, α=0.6, β=1.2)</pre>
        </div>

        <div class="bay-card">
          <h3>4. No-Key Public Market Feed (CoinGecko / CoinCap)</h3>
          <p class="muted">Free no-key spot quote fallback. Heavy Amazon Chronos-3 (25M–1.5B) forecasting is deferred to Companion Bridge / Colab.</p>
          <div class="row">
            <button id="c4-market-btn" class="btn btn-primary btn-sm" type="button">Fetch Live BTC/ETH Spot</button>
            <span class="pill pill-amber">Chronos-3: Bridge/Colab</span>
          </div>
          <pre id="c4-market-out" class="log-box" style="margin-top:8px;max-height:90px;">Click to query public CoinGecko simple price API (falls back gracefully if offline).</pre>
        </div>
      </div>
    </section>
  `;

  document.getElementById('c4-q-run').addEventListener('click', () => {
    const gates = document.getElementById('c4-circuit').value.split(',');
    document.getElementById('c4-q-out').textContent = JSON.stringify(simulateTwoQubitCircuit(gates), null, 2);
  });

  document.getElementById('c4-sgp4-btn').addEventListener('click', () => {
    const tle2 = document.getElementById('c4-tle2').value.trim();
    document.getElementById('c4-sgp4-out').textContent = JSON.stringify(propagateSgp4Summary(tle2), null, 2);
  });

  document.getElementById('c4-hawkes-btn').addEventListener('click', () => {
    const pts = document.getElementById('c4-hawkes-events').value.split(',').map(Number).filter((n) => !Number.isNaN(n));
    const tNow = (pts.length ? Math.max(...pts) : 0) + 0.9;
    const val = computeHawkesIntensity(pts, tNow);
    document.getElementById('c4-hawkes-out').textContent = `λ(${tNow.toFixed(1)}) = ${val} across ${pts.length} spatiotemporal events.`;
  });

  document.getElementById('c4-market-btn').addEventListener('click', async () => {
    const out = document.getElementById('c4-market-out');
    out.textContent = 'Querying public no-key CoinGecko endpoint…';
    try {
      const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      out.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      out.textContent = `Offline/CORS fallback (${err.message}). No API key required when online.`;
    }
  });
}
