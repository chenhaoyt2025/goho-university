# GOHO Online Web DSP source provenance

This document distinguishes translation units compiled by CMake from object
members actually retained in the WebAssembly. The exact source/build commit,
linked files and hashes, linker map, runtime archive members, toolchain lock
hash, WASM size and WASM hash are recorded in
`GOHO_ONLINE_WASM_PROVENANCE.json` and repeated in the handoff manifest.
The JSON also hashes every Emscripten/LLVM header found in dependency files for
the retained translation units; toolchain paths are relative to the locked
Emscripten distribution.

## GOHO object members in the WebAssembly link map

The ONLINE-002 artifact is built from the committed GOHO source tree at
`6f6acd6b9031b501d19abf0c6afe27b877c8d180`. The map retains these GOHO
translation units:

- `tools/web_dsp/src/c_api.cc` — C ABI v1 and four-context runtime.
- `goho_modules/graph_prototype/graph_audio_engine.cc` — graph execution and
  the Bennu-derived reverb call path.
- `goho_modules/graph_prototype/graph_config.cc` — Graph v1 parsing and
  validation.
- `goho_modules/graph_prototype/json_fixed.cc` — fixed-buffer JSON parser.
- `goho_dsp/src/math/math.cc` — scalar math helpers.
- `goho_dsp/src/oscillator/sine_oscillator.cc` — sine oscillator.
- `goho_dsp/src/filter/biquad.cc` and `biquad_design.cc` — filter and design.
- `goho_dsp/src/resampler/streaming_linear_resampler.cc` — host-rate adapter.

`goho_modules/graph_prototype/parameter_mapping.cc` is compiled into a static
archive during the build but is not present as a retained object member in the
WASM linker map. It is therefore not claimed as code included in the artifact.
Other unreferenced `goho_dsp` archive members are likewise excluded by the
linker.

## Inline source/header dependencies

The graph/reverb translation units include the following MIT-noticed source
headers from GOHO's in-repository Bennu-derived implementation and stmlib:

- `goho_modules/bennu/dsp/frame.h`
- `goho_modules/bennu/dsp/fx/fx_engine.h`
- `goho_modules/bennu/dsp/fx/reverb.h`
- `third_party/mutable_instruments/stmlib/dsp/cosine_oscillator.h`
- `third_party/mutable_instruments/stmlib/dsp/dsp.h`
- `third_party/mutable_instruments/stmlib/dsp/parameter_interpolator.h`
- `third_party/mutable_instruments/stmlib/stmlib.h`

The dependency hashes and all linked archive members are recorded in the JSON
provenance file. No Mutable product application, `waves.bin`, HAL, CMSIS, USB
middleware, bootloader, GPL uploader, or external Desktop/reference checkout
is compiled into this Web DSP artifact.

## Emscripten runtime inputs

The linker map identifies Emscripten's `libc-debug.a` (musl),
`libclang_rt.builtins.a` (LLVM compiler-rt), `libemcc.a`, and
`libdlmalloc-debug.a`. The compiled translation units also include libc++
headers; the linker map contains no libc++ archive members. Their licenses and
actual map member names are documented in
`GOHO_ONLINE_THIRD_PARTY_NOTICES.md` and the release matrix. The exact
unchanged license/attribution files are included in the handoff under
`notices/` and covered by both the manifest hashes and `SHA256SUMS.txt`.

## Module admission and release boundary

The four runnable Catalog modules are the only DSP implementations accepted
by this runtime. The original/GOHO product pairs in `planned_module_families`
are identity/provenance records only. Bennu `waves.bin` remains blocked and
is not included. GOHO-authored source has no public binary license grant
recorded; the artifact and ZIP are for internal localhost engineering use,
not a public release or an authorization to redistribute. See
`GOHO_ONLINE_BINARY_RELEASE_MATRIX.md`.
