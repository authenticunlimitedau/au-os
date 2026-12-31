# AU-OS v3.0 — Operator & $0 Deployment Guide (`HOW_TO_GUIDE.md`)

**Target Host:** Chromebook (ChromeOS Chrome, Titan C, WebUSB/WebSerial/WebGPU) & Google Pixel 10 (Android Chrome)  
**Out-of-Pocket Budget:** Strictly `$0` (Zero-Termux Static PWA)

## 1. Architecture Overview (4 Layers)

1. **Brain:** Optional BYOK Gemini (`gemini-helium` / `gemini-3.5-flash-lite`) / OpenRouter `:free` / Groq with instant deterministic offline capability matcher fallback. Zero hardcoded API keys.
2. **Books:** Layer 2 Auto Parts Store (`auto_parts_store.js`) — Hot Local Cache (`< 2 GB` cap, LRU eviction at 85%) with quantized `int8` vector embeddings & DreamCoder primitives, plus uncapped Cold Elastic Archive pointers (`drive://`, `rclone://`, `https://`).
3. **Hands:** 5-Bay Garage (`bay_1`..`bay_5`) with Rollout / Break-Down, Follow-Along Guide Overlay (defaults OFF on mobile `< 768px`), and native human-approval hard-stop dialogs before external writes, connector opt-ins, or `slot_b -> slot_a` promotion.
4. **Nervous System:** Browser-first PWA (`au_core.html`, `manifest.json`, `sw.js`, `_headers`), `SecretSanitizer`, and optional Companion Bridge (`wss://127.0.0.1:8443`) for host-only Lane C tools.

## 2. Local Verification & Phoenix A/B Promotion

```bash
# Run unit tests (Vault, SecretSanitizer, AutoPartsStore, MCP, Garage, Snapshots, Doctor, Cartridges)
npm test

# Run Phoenix A/B 5-check dry-run on slot_b
npm run doctor

# Start local COOP/COEP preview server (serves slot_b by default)
npm run serve

# Promote slot_b -> slot_a ONLY after human approval
npm run promote
```

## 3. $0 Static Deployment

### Option A: Cloudflare Pages (Recommended — Native COOP/COEP)
1. Connect `authenticunlimitedau/au-os` to Cloudflare Pages.
2. Set publish directory to `slot_a` (after promoting `slot_b -> slot_a`).
3. `_headers` automatically serves `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` so `SharedArrayBuffer` and multi-threaded WASM (`FFmpeg.wasm core-mt`) work immediately.

### Option B: GitHub Pages (`authenticunlimitedau.github.io`)
1. Publish `slot_a` to GitHub Pages.
2. Because GitHub Pages does not support custom HTTP response headers, `au_core.html` detects `crossOriginIsolated === false`, shows a clear amber notice, and lets `sw.js` inject isolation headers on reload while keeping single-threaded tools working immediately.
