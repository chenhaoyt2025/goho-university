# GOHO Online Web DSP source provenance

This handoff describes the exact implementation built into the current Web
DSP artifact. Its source commit is recorded in
`GOHO_ONLINE_HANDOFF_MANIFEST.json`.

## Implemented Web runtime

The WASM artifact is built from the GOHO repository's C++ sources, not from a
prebuilt external DSP binary:

- `goho_modules/graph_prototype/graph_audio_engine.cc` and its graph config,
  parser, and mapping sources provide the execution plan.
- `goho_dsp/src/oscillator/sine_oscillator.cc` supplies the sine source.
- `goho_dsp/src/filter/biquad.cc` and `biquad_design.cc` supply filtering.
- `goho_modules/bennu/dsp/fx/reverb.h` and `fx_engine.h` supply the retained
  GOHO Bennu reverb implementation used by `reverb.goho`.
- `tools/web_dsp/src/c_api.cc` adapts the shared graph runtime to ABI v1 and
  owns a fixed four-context pool with independent reverb storage.

The web build does not compile the product applications, STM32 HAL, CMSIS,
USB middleware, board drivers, or any Desktop/reference checkout. The
AudioWorklet files only load and call the C ABI; they do not synthesize a
replacement signal in JavaScript.

## Upstream components in the compiled reverb path

- The GOHO Bennu reverb files retain the upstream Copyright 2014 Emilie
  Gillet MIT notices in their source headers.
- The included stmlib subset is pinned by the Mutable Instruments gitlink
  `e3bd7c9cc00e4364166f9905c0509b6ffd0535ec`; its retained MIT license text is
  packaged as `notices/STMLIB_LICENSE.txt` (SHA-256
  `6fde7600ac71ff9e4bdc28b642063d1a65e195f28bb07fb52a9b476efb5aa791`).
- The stmlib license file also describes separate ST and GPL uploader areas.
  Those areas are not compiled into this Web DSP target and are not covered by
  the stmlib MIT statement.
- Emscripten 7.0.0 generates the JavaScript glue; its license is included as
  `notices/EMSCRIPTEN_LICENSE.txt` (SHA-256
  `620a78084fc7ca97c0b5dea9abf891f3ffcadfdbf305276f099c9c4e12fc1d86`).

## Admission boundary

The four executable catalog nodes are the only module definitions accepted by
this runtime. The original/GOHO product pairs in `planned_module_families`
are identity/provenance records only and are not compiled into this artifact.
Beads remains blocked on the unresolved `waves.bin` rights evidence.

GOHO-authored source has no license grant recorded in
`THIRD_PARTY_NOTICES.md`. The artifact and package are an internal engineering
handoff for the GOHO Web AI, not a public release or authorization to
redistribute GOHO source or binaries.
