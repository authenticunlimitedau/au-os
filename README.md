> **Unified AU-OS v4.0 Master Repository:** This blueprint is now fully merged into **[authenticunlimitedau/AUOS](https://github.com/authenticunlimitedau/AUOS)** (MIT).
> - **Live AU-OS PWA:** https://auos.pages.dev
> - **Standalone Safety Tracker (Decoupled Plugin):** https://github.com/authenticunlimitedau/au-safety-tracker
> - **Master Creator's Suite:** https://github.com/authenticunlimitedau/au-master-suite
> - **Zero-Prompt Cross-OS One-Shot:** `curl -fsSL https://raw.githubusercontent.com/authenticunlimitedau/AUOS/main/scripts/auos_oneshot.sh | bash`

---

# AU-OS v3.0

**Authentic Unlimited AU-OS — Complete Chromebook & Pixel 10 Feasibility Blueprint**

> **Verified December 2026 audit** of the technologies in the AU-OS v2.0 + v3.0 specification for:
>
> - **Lane A:** zero-Termux PWA running natively in Chrome on Google Pixel 10 and Chromebook
> - **Lane B:** partial support, free proxy/header, or device-specific support
> - **Lane C:** optional Desktop Companion Bridge at `wss://127.0.0.1:8443` or native OS

## Executive synthesis

AU-OS pairs a lightweight, zero-Termux Progressive Web App microkernel with six modular Google Drive cartridges loaded on demand under the non-sensitive `drive.file` OAuth scope.

The microkernel handles passkey authentication, cross-origin isolation, Origin Private File System (OPFS) persistence, and encrypted snapshots. Heavy flashing, kernel VPNs, raw USB imaging, and high-VRAM AI workloads remain decoupled behind an optional local Companion Bridge.

## Headline metrics

| Item | Target |
| --- | --- |
| Phase 1 static stack cost | `$0` on Cloudflare Pages free tier + Google Drive `drive.file` |
| Chrome storage quota | 60% of disk per origin across OPFS and IndexedDB |
| Practical Gmail attachment ceiling | ~18 MB raw data after MIME/Base64 overhead |
| Eviction protection | `navigator.storage.persist()` |

## Three-lane feasibility matrix

| Layer | Lane A — Chrome on Pixel 10 + Chromebook | Lane B — Partial / Proxy / One Device | Lane C — Companion Bridge or Native OS |
| --- | --- | --- | --- |
| 0 · Microkernel & snapshots | OPFS, IndexedDB, storage persistence, Cloudflare Pages `_headers`, Google Drive `drive.file` PKCE OAuth | `coi-serviceworker` for GitHub Pages; Gmail 25 MB outgoing cap (~17–18 MB raw) | Trusting a self-signed TLS certificate for local bridge |
| 1 · Security & vault | WebAuthn/FIDO2 passkeys, PRF, WebCrypto AES-GCM/Ed25519, keyless Grants.gov Search2 API | WebNFC on Android only, CTAP2 constraints, SimpleFIN, Plaid sandbox/production | Raw OS keystore and hardware HSM management |
| 2 · Auto Parts Store | sqlite-vec WASM, DuckDB-WASM, static research archives, OWASP WSTG static ingest | NASA NTRS, arXiv, SpaceX APIs; CORS proxy may be required | Ghidra/PyGhidra, radare2/r2pipe, dead Reddit `.json` endpoints |
| 3 · Dream Studio & 5-Bay Garage | WebLLM, Transformers.js v4, z3-solver WASM, Ruffle | WASI sandbox polyfills; sub-4B quantized models are VRAM/memory constrained | Ollama, llama.cpp, OpenHands, PocketBase, CPU overclocking, Xcode |
| 4 · Universal Device Doctor | ya-webadb/Tango and scrcpy UHID on Android/Fire TV; WebUSB/WebSerial/ROS 2 | WebRCM on ChromeOS and Android; melonDS WASM with user firmware dumps | libwdi/Zadig, udev/fwupd, iOS DFU, Switch tools, flashrom, CFG/DFU tooling |
| 5 · Media, voice, print & animation | typst-wasm, Web Speech, WebGPU image restoration, short-clip FFmpeg.wasm | Piper WASM; OBS WebSocket requires secure mixed-content handling | WeasyPrint/ReportLab, Coqui XTTS-v2, RVC, LivePortrait, AnimateDiff |
| 6 · Quant, GIS, quantum & space | Kepler.gl, DuckDB-WASM/GeoArrow, satellite.js, small browser simulators | Chronos-Bolt CPU/ONNX experiments | Amazon Chronos 25M–1.5B models, full Qiskit/QuTiP density matrices |
| 7 · Comms, off-grid SOS & Web3 | Helia IPFS, browser Solidity/Remix prototyping | Paid cloud fax APIs | Raw SMTP/IMAP sockets, kernel WireGuard, SatelliteManager, Foundry/Hardhat |
| 8 · Bootable AU-OS & academy | NIST compliance checklists, noVNC browser UI | noVNC requires a remote VNC/WebSocket proxy | NixOS/Debian Live-Build, Wine/Proton, Waydroid, raw USB flashing |

## Layer notes

### Layers 0–1: microkernel, storage & vault

Cloudflare Pages Free Tier provides native `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` behavior through `_headers`, SharedArrayBuffer support, and static PWA hosting. Static hosts without header control can use `coi-serviceworker`, which requires a first-load reload workaround.

Chrome may grant up to 60% of total disk per origin across OPFS, IndexedDB, and Cache Storage, protected from eviction where persistent-storage permission is granted. The Google Drive `drive.file` scope remains limited to files created or opened through the app and avoids broad Workspace verification. Register a dedicated OAuth client before Google’s April 1, 2027 Workspace API usage-tier changes.

Gmail permits a 25 MB outgoing message; Base64/MIME overhead makes a conservative raw binary attachment ceiling approximately 17–18 MB.

WebAuthn PRF support in Android Chrome depends on the authenticator and browser implementation. WebNFC is Android Chromium-only and is not supported on ChromeOS. WebCrypto Ed25519 support requires current Chromium builds.

### Layers 2–3: data store & AI studio

sqlite-vec and DuckDB-WASM can run from static assets and cache state offline. z3-solver WASM and Ruffle can run directly in the browser. Static JSON snapshots are preferable to live APIs with fragile CORS or authentication behavior.

NASA NTRS, arXiv, and SpaceX endpoints may require CORS-friendly hosts or a lightweight proxy. MIT DSpace, Harvard SEAS, Stanford HAI, OWASP WSTG, and Coursera/Google Cloud exports are suitable for static ingestion where redistributable terms permit it.

Ghidra/PyGhidra, radare2/r2pipe, Ollama, llama.cpp, OpenHands, PocketBase, OS-level CPU tuning, and Xcode require native or bridge execution.

### Layers 4–5: device doctor, media, voice & print

Tango/ya-webadb and scrcpy can mirror/control Android and Amazon Fire devices over WebUSB where Chromium exposes the needed APIs. WebSerial can bridge UART/ROS 2; WebNFC remains feature-detected and Android-only.

WebRCM can support ChromeOS and unrooted Android Chrome for compatible Switch payload workflows, but not Windows without native Zadig/libwdi support. melonDS WASM requires legally obtained, user-supplied BIOS and firmware dumps.

typst-wasm can compile PDFs directly in the browser. FFmpeg.wasm should target short clips below approximately 50 MB; multi-threaded operation requires COOP/COEP and SharedArrayBuffer support. Use tiled WebGPU ONNX or lightweight WASM fallbacks for image restoration and upscale workloads.

### Layers 6–8: GIS, forecasts, communications & bootable OS

Kepler.gl, DuckDB-WASM, GeoArrow, satellite.js, Helia IPFS, and small quantum simulators are viable browser workloads. Chronos models and full density-matrix quantum simulation can exceed mobile browser practical limits.

Browser mail cannot provide raw SMTP/IMAP. Kernel VPN, Android SatelliteManager, local blockchain nodes, disk flashing, and bootable OS builders belong behind the Companion Bridge or in native OS tooling.

No major programmable fax provider offers a permanent free sending tier. noVNC is browser-only in terms of UI, but still requires a remote VNC/WebSocket proxy service or local companion endpoint.

## 2026 compatibility alerts

1. **Reddit `.json` is unavailable/dead for this architecture.** Replace it with archived datasets or user-exported JSON.
2. **Piper license.** Recent OHF-Voice Piper releases are GPL-3.0; preserve source and licensing obligations.
3. **Coqui XTTS-v2 weights.** The code fork may be open source, but pretrained XTTS-v2 weights remain under a non-commercial license.
4. **Crypto mining.** Browser RandomX/mining workloads are inefficient on mobile/Chromebook hardware and create thermal and battery wear.
5. **WebNFC.** Never rely on it for ChromeOS workflows.

## Phase 1 build order

1. **Host the microkernel on Cloudflare Pages**
   - Add native COOP/COEP `_headers`
   - Initialize `navigator.storage.persist()`
   - Add OPFS boot diagnostics
   - Keep the shell installable and offline-capable

2. **Build the vault cartridge**
   - Add WebAuthn/FIDO2 passkeys with PRF where supported
   - Encrypt private state with WebCrypto AES-GCM
   - Use Ed25519 only on authenticated, current browser builds
   - Register a Google OAuth client for `drive.file` PKCE

3. **Mount offline knowledge & data**
   - Package DuckDB-WASM and sqlite-vec WASM
   - Add keyless Grants.gov Search2 snapshots
   - Bundle redistributable static research archives
   - Remove all defunct Reddit `.json` calls

4. **Enable WebGPU studio & print**
   - Integrate Transformers.js v4 / WebLLM sub-4B models
   - Integrate z3-solver WASM and Ruffle
   - Integrate typst-wasm
   - Gate FFmpeg.wasm to clips under 50 MB

5. **Ship browser diagnostics & orbital tools**
   - Add ya-webadb/Tango and scrcpy where supported
   - Add WebSerial
   - Add satellite.js and Kepler.gl/GeoArrow
   - Feature-detect Android-only WebNFC
   - Defer all Lane C capabilities to the optional local Companion Bridge

## Architecture boundary

```text
┌──────────────────────────────────────────────┐
│ AU-OS PWA microkernel                        │
│ passkeys · crypto · OPFS · IndexedDB · OAuth │
├──────────────────────────────────────────────┤
│ Cartridges                                   │
│ Vault · Store · Dream · Doctor · Media · GIS│
├───────────────────────────────┬──────────────┤
│ Browser/Web APIs              │ Optional     │
│ Chromium/PWA capability       │ Companion    │
│                               │ WSS bridge   │
└───────────────────────────────┴──────────────┘
```

## License and contributions

Repository-specific license and contribution terms should be added before accepting external code or distributing third-party model weights.
