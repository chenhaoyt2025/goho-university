# GOHO Web synth: firmware-to-web handoff

## Scope

The target is a software instrument that runs in the browser and reproduces the useful musical behavior of a GOHO module. Hardware connection, BLE/USB synchronization, flashing, and remote control are out of scope for this phase.

Two implementation routes are valid and should be assessed per module:

1. **Emulate the firmware source.** Compile as much of the actual firmware and its framework as possible for host/WebAssembly, then replace the board, controls, codec, storage, and other hardware APIs with a software shim. This can preserve firmware state/control behavior. The Alchemy Lab emulator is a concrete example. It needs the actual source tree, pinned dependencies, and a replaceable hardware boundary; it does not load an MCU `.bin` directly.
2. **Port the audio engine.** Isolate the portable DSP core and host it in a browser audio engine, while implementing the front panel and module behavior in web code. This can be smaller and easier to optimize, but the web side must recreate the firmware's parameter mapping, modulation, state, and trigger behavior. It may be an approximation unless checked against the actual core.

The firmware-side AI should identify which route the selected module supports. Do not assume the whole GOHO project is portable before checking its hardware dependencies and licenses.

## Shared source of truth

`GOHO-firmware` is the shared catalog for released `.bin`/`.hex` artifacts. The firmware source repository remains authoritative for source code. For each firmware artifact, the catalog should point to the exact source repository and immutable revision that produced it. A private URL does not grant access: every AI/runtime that must inspect it needs its own authorized GitHub access. Never store credentials or access tokens in a public manifest.

Recommended per-image metadata (names can be adapted to the existing manifest schema):

```json
{
  "sourceRepository": "https://github.com/OWNER/PRIVATE-SOURCE",
  "sourceCommit": "full-40-character-commit-sha",
  "sourcePath": "path/to/module",
  "sourceTreeClean": true,
  "license": "SPDX identifier or UNVERIFIED",
  "thirdPartyNotices": "path/to/notices",
  "dspEntryPoint": "path/to/portable/engine",
  "webPortStatus": "not-started",
  "webContract": "path/to/WEB_SYNTH.md",
  "webArtifact": null
}
```

The firmware catalog currently has image/build/revision metadata but no source-repository URL field. Add metadata only after confirming the source repository, commit, and license. Keep the source private if desired; publish only the pointer and the non-sensitive build/interface facts.

## Firmware-side AI deliverables

For each module being ported, provide a `WEB_SYNTH.md` next to the source or in the firmware project, containing:

1. Product/module name, source repository, exact clean commit, build command, target MCU, and license/third-party notices.
2. The exact DSP/audio engine entry point and dependencies, separated from STM32/Daisy hardware drivers, USB, MIDI, display, controls, and storage.
3. A parameter table: stable ID, display name, range/units, default, UI control type, smoothing rule, and any parameter interactions.
4. Audio behavior: sample rate assumptions, input/output channels, expected block sizes, latency, random/noise seeding, state/preset format, and any sample/table assets.
5. A portable host interface proposal, for example:
   - `create(sampleRate, seed)`
   - `setParameter(id, value)`
   - `process(input, output, frameCount)`
   - `reset()` and optional `saveState()` / `loadState()`
6. A native test harness or reference render and tolerances, so the browser port can be compared with the firmware DSP. State what is exact, what changes due to platform/sample-rate differences, and what has not been tested.
7. If practical, a build target that produces a browser-loadable WebAssembly module plus a small versioned API/ABI description. Keep DSP changes in the owning firmware/source project; do not edit shared libraries without explicit authorization.

The interface above is a proposal, not a claim that every existing engine already supports it. Avoid allocation, blocking I/O, and UI work in the audio processing callback. The browser side can host the portable core in an `AudioWorklet` and translate the front-panel controls into parameter messages.

## Web-side AI deliverables

1. Load the identified module/core at a pinned version and call its documented interface from the browser audio engine.
2. Recreate the module panel and controls from the parameter table; preserve ranges, defaults, response curves, and interactions.
3. Keep visual patch cables decorative unless this phase explicitly implements an audio/CV routing graph.
4. Report browser compatibility, latency, CPU/memory use, audio start requirements, and comparison results against the provided reference render.
5. Do not claim firmware equivalence if only the control layout is reproduced or the DSP has been approximated.

## Work status vocabulary

- `not-started`: source and scope identified, no browser port.
- `source-audit`: DSP path, dependencies, and license are being checked.
- `portable-core`: audio engine runs in a host-native test harness without board I/O.
- `wasm-prototype`: browser build exists, but behavior/performance is not yet verified.
- `browser-verified`: parameter/audio comparisons and target-browser checks are recorded.
- `approximation`: browser instrument imitates the behavior; it is not the same DSP implementation.

One row in `GOHO-firmware/firmware-manifest.json` should point to the source commit and this handoff document (or its source-project copy). Both AIs then work from the same immutable revision and report status using the same vocabulary.
