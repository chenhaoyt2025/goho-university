# GOHO Web Online 008 Report

## Scope

Implemented the experimental two-module Rack on branch `feature/goho-next019-webusb-graph-prototype`. This work remains isolated from `main`; it was not pushed, merged, or deployed. No firmware or GOHO-eurorack source files were modified.

The UI groundwork is in commit `8825e1d`. The Rack integration commit is `3d48130ec7c129c86ed3d896e49c9a76c4455606`.

## Program AI handoff

- ZIP: `/Users/hoho_mini/Documents/GOHO-eurorack/build/online_modular/goho-rack-008-handoff.zip`
- ZIP SHA-256: `98cedf81f5002ee82127ff26428a251734b3b01e8d613e266d5e1f3094aefec3`
- `MANIFEST.json` SHA-256: `18ebb8245337702aa0f1bac351b894c195e166eb38c7e3fcd0a45eecf941f771`
- Build ID: `1b10ba10f8a2`
- WASM: 225,738 bytes, SHA-256 `1b10ba10f8a2d3b5d84ee96d37b118461b7b4f07bb232cf8bd0bf36165dca509`

ZIP CRC and all 33 entries in `SHA256SUMS.txt` passed. The six runtime assets copied into the web project match the handoff manifest's declared sizes and SHA-256 values. The source archive and program AI handoff were left unchanged.

## Implementation

- Rack UI: `index.html`, `prototype.css`, `rack-app.mjs`, and `rack-model.mjs`.
- Audio host: one 48 kHz `AudioContext` and one `AudioWorkletNode`, with handoff identity, file-size, and SHA-256 checks before initialization.
- Runtime: pinned artifacts and notices are in `rack-runtime/`; Plaits OUT/AUX, GOHO Custom, and fixed Stereo Master are routed through the program AI's WASM runtime.
- Default patch: Plaits OUT → Custom IN → Custom OUT → Master L. Master duplicates a sole L or R input to both output channels; two connected inputs remain independent; no input is silent.
- Custom editor: editable mono chain with Filter cutoff, resonance, and Gain. Parameter edits update the actual WASM DSP. Save stores the Rack Patch and Custom definition in browser LocalStorage.
- Compatibility: existing saved Custom definitions receive the new default resonance (`0.2`) without replacing other stored values.

## Verification

### PASS

- Project Node suite: **84/84 tests**.
- JavaScript syntax checks and `git diff --check`.
- Local HTTP smoke check: the page, CSS, app/model/host, manifest, and all six runtime assets returned HTTP 200.
- Local runtime integrity: all six copied assets matched declared byte counts and SHA-256 values.
- Handoff adapter, AudioWorklet-scope, and Worklet-adapter tests passed against the exact extracted archive.
- Actual GOHO Rack WASM generated Plaits PCM in the Node integration test. Tests cover Filter cutoff, resonance and Gain changes, OUT/AUX separation, L-only and R-only mono mirroring, independent stereo, disconnected silence, and patch save/reload serialization.
- Native Plaits comparison reported maximum error `0.000013709068298339844` in the handoff WASM test.

### Harness caveat

The handoff's unmodified `wasm_runtime_test.mjs` stops at a strict assertion that expects invalid `_goho_rack_008_create(44100)` to return numeric `0`; this Emscripten build returns JavaScript `null` for the null pointer. In a temporary extraction only, that assertion was adjusted to accept either representation. The remaining WASM/native PCM checks then passed. No handoff or Eurorack file was changed.

### NOT RUN

- Real Chrome/browser acceptance, including audible output, AudioContext state, GUI cable dragging, and browser Stop/Start. No Chrome/Chromium executable was available, and the user's personal browser was not controlled.
- WebUSB hardware acceptance. This task uses the Rack WASM runtime and did not connect hardware.

Node WASM output and HTTP asset delivery do not establish that a real browser played audio successfully.

## Preview

From the experimental worktree root:

```sh
python3 -m http.server 8765
```

Open `http://127.0.0.1:8765/lab/graph-prototype/`, press **Start Audio**, try the default L-only patch and **Stereo Demo**, change Filter/Gain, then Save and refresh. Browser playback still needs real-browser confirmation.

## Git

- Branch: `feature/goho-next019-webusb-graph-prototype`
- No push, merge, or deployment performed.
- Rack integration commit: `3d48130ec7c129c86ed3d896e49c9a76c4455606`
