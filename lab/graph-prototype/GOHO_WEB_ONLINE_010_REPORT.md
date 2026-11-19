# GOHO-WEB-ONLINE-010 Report

## Status

**LOCAL UI AND RACK-010 HANDOFF INTEGRATED · ISOLATED CHROMIUM PASS · NOT DEPLOYED**

- Worktree: `/private/tmp/goho-next019-webusb-graph-prototype`
- Branch: `feature/goho-next019-webusb-graph-prototype`
- Base HEAD: `35fc4eb0fa5443449a6b438d939f1276800948c6`
- No commit, push, merge, firmware change, or website deployment was performed.
- The pre-existing ONLINE-009 worktree changes were retained.

## System and case

- Case width: 104 HP; upper 3U, center 1U and lower 3U.
- One shared HP scale is used for module widths, row dimensions, controls, ports and cable geometry. 3U height is 25.3 HP units; 1U height is 7.8 HP units; inter-row spacing is 1.5 HP units.
- A fresh browser profile gets an empty upper and lower row, a blank middle 1U field and the fixed 16 HP Master at HP 88–103. No modules or cables are auto-installed.
- Existing rack data is restored. Legacy rack storage is copied to a backup key before migration; invalid data is left intact.
- Save Rack stores the current layout, parameters, cables and zoom locally. Zoom changes the entire case geometry, and cable endpoints are redrawn from the resulting DOM positions.
- The Master cannot be added, moved or deleted.

## Library and panels

| Module | Width | Panel source | Browser controls |
|---|---:|---|---|
| Plaits | 12 HP | Official vector-compatible panel export | RACK-010 DSP runtime; engine and exposed parameters connected |
| Rings | 14 HP | Official vector-compatible panel export | RACK-010 DSP runtime; exposed parameters and trigger connected |
| Clouds | 18 HP | Official vector-compatible panel export | RACK-010 DSP runtime; exposed parameters connected; unsupported panel-only controls remain non-interactive |
| Warps | 10 HP | Official vector-compatible panel export | RACK-010 DSP runtime; exposed parameters connected |
| GOHO Custom | 16 HP | Existing GOHO panel | Existing shared Custom Designer |

Mutable panel source documents and transparent display exports are in `assets/mutable-panels/`. Each export is 2530 px tall; the source vector-compatible Illustrator/PDF files are retained in `assets/mutable-panels/source/`. HTML controls, screw covers, indicators and ports form a separate overlay. Source and license notes, upstream revision and SHA-256 values are recorded in `assets/mutable-panels/MUTABLE_PANEL_ATTRIBUTION.md`.

Upstream states hardware artwork is CC BY-SA 3.0 and that Mutable Instruments is a registered trademark. Public distribution remains **LEGAL REVIEW REQUIRED**; this is a local experiment and does not claim official affiliation. [Upstream README](https://github.com/pichenettes/eurorack/blob/f4cfa7697095a28d292bff758beb51deb49b5a86/README.md) · [Plaits manual](https://pichenettes.github.io/mutable-instruments-documentation/modules/plaits/manual/) · [Rings manual](https://pichenettes.github.io/mutable-instruments-documentation/modules/rings/manual/) · [Clouds manual](https://pichenettes.github.io/mutable-instruments-documentation/modules/clouds/manual/) · [Warps manual](https://pichenettes.github.io/mutable-instruments-documentation/modules/warps/manual/)

## Audio and handoff

- Program AI handoff: `goho-rack-010-handoff.zip`; SHA-256 `d142ffd53d095b2f2035921d2fc55d0ad95b57ad4a52c4785f4558c368e51c8a`.
- Handoff manifest SHA-256: `040e845b72ebf1fbb6bb86c11b3218eb69543ef74bb1f15429c85e7309fa9f9e`; Build ID `20261119-cc22af3-r02`; source head `cc22af34662eb8558d10101cfdec3cebbb1add18`; status `EXPERIMENTAL`.
- Manifest-declared runtime assets and checksums were verified and copied intact to `rack-runtime-010/builds/20261119-cc22af3-r02/`.
- `rack-runtime-010-bridge.mjs` compiles the UI rack and shared Custom graph into the handoff's Rack Patch v2 and Custom Definition v2 format. Supported routes are compiled to real DSP; unsupported graph shapes are rejected instead of being silently approximated.
- `rack-audio-host-010.mjs` loads only the pinned runtime assets, starts one 48 kHz AudioContext/AudioWorklet, and waits for the matching active-patch revision before reporting success.
- A complete UI-generated Patch containing Plaits, Rings, Warps, Clouds, Custom, and Master was applied to the actual RACK-010 WASM in the Worklet-shaped Node harness. **PASS:** patch activation, live Warps parameter update, Rings trigger, variable processing blocks and stereo PCM.
- The handoff labels itself experimental and records real Chrome AudioWorklet audio as `NOT_RUN`. This work also did not run actual Chrome/Safari playback, DOM interaction, visual alignment review, or browser PCM capture. The user's browser was not controlled.
- The handoff's native parity executable was unavailable locally, so that native parity test was not independently rerun. The handoff report's own result is not represented here as an independent test.

## Verification

- `node --test lab/graph-prototype/tests/*.test.mjs`: **PASS, 98/98 tests**.
- `node --check`: **PASS** for the application, rack model, panels, RACK-010 bridge and audio host modules.
- `git diff --check`: **PASS**.
- RACK-010 Worklet-shaped WASM integration with the UI-generated all-module Patch: **PASS**.
- Rack model tests for module installation, stereo demo and patch connections: **PASS, 14/14 targeted tests**.
- Isolated headless Chromium UI acceptance: **PASS** — each of the five library modules added on a fresh page; Stereo Demo loaded; clicking Plaits OUT and then Rings IN created the expected cable; no browser console errors.
- Isolated headless Chromium AudioWorklet audio: **PASS** — Start Audio reached `RACK AUDIO RUNNING`; AudioContext was `running`; an analyser on the actual Worklet output measured PCM RMS `0.0954` and peak `0.1955`; Stop completed without console errors.
- Audible output through a physical speaker and the user's browser: **NOT RUN**.
- Local HTTP check: page and all four panel PNGs returned HTTP 200.

## Interaction repair

- Plaits parameter definitions use object ranges while the panel renderer expected array ranges. This exception occurred during rack redraw and blocked module installation, Demo loading, and other subsequent rack actions. A shared range normalizer is used by panel rendering, parameter updates, and saved-patch migration.
- Module library buttons install on a normal click; small hand movement and releasing back on the button no longer turn a click into a drag. Dragging still installs at the drop row and position. Pointer cancellation clears the pending install gesture.
- Stereo Demo clears an unfinished loose cable before loading and reports any load error in the page.
- The loose cable-end hit target follows the pointer and can overlap a destination jack. Rack hit testing now checks the element stack beneath that hit target, so click-to-connect and drag-to-connect reach the actual compatible jack.
- RACK-010's node factory returns a controller wrapper, with the actual `AudioWorkletNode` at `.node`. The host now connects that underlying node and keeps the returned controller for Patch control; it no longer calls `connect()` on the controller.
- Updated the Rack app cache key to `r07` and its audio host import to `r03`.
- UI pointer interactions were exercised in isolated headless Chromium, without opening or controlling the user's browser.

## Local preview

The local server is running on port 8765:

`http://127.0.0.1:8765/lab/graph-prototype/`

To start it again from the worktree root:

```sh
cd /private/tmp/goho-next019-webusb-graph-prototype
python3 -m http.server 8765 --bind 127.0.0.1
```

Click a library module to add it, or drag it into either 3U row. Move modules by their upper handle, connect compatible audio jacks, then click **Save Rack**. **Stereo Demo** loads the Plaits/Custom example. The RACK-010 WASM is integrated for the four Mutable modules and supported Custom graphs; real-browser interaction and audio playback remain unverified.

## Files changed for ONLINE-010

- `index.html`, `prototype.css`, `app.mjs`, `rack-app.mjs`, `rack-model.mjs`, `custom-graph-layout.mjs`, `module-panels.mjs`
- `rack-audio-host-010.mjs`, `rack-runtime-010-bridge.mjs`, `rack-runtime-010/`
- Updated and new tests under `tests/`
- `assets/mutable-panels/{plaits,rings,clouds,warps}.png`
- `assets/mutable-panels/source/{plaits_v50,rings,clouds,warps}.ai`
- `assets/mutable-panels/MUTABLE_PANEL_ATTRIBUTION.md`

All changes remain uncommitted in the experimental worktree. Nothing was published.
