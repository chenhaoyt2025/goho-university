# GOHO Online Modular Architecture v1

Status: implementation baseline for ONLINE-001. The web DSP runtime and the
H743 Graph Prototype share GOHO DSP and graph configuration code, but have
separate host adapters and resource budgets.

## Runtime layers

1. **DSP Core** — platform-independent GOHO DSP and the retained Bennu reverb
   implementation. It has no USB, HAL, ADC, Codec, GPIO, or browser dependency.
2. **Module Definition** — stable module and implementation identities,
   category, version, source revision, license evidence, typed ports, parameter
   metadata, and target support. The machine-readable catalog is
   `docs/goho/interop/GOHO_ONLINE_MODULE_CATALOG.json`.
3. **Graph Definition** — Web Graphs may grow to general typed nodes and edges.
   Hardware Graph v1 remains the existing fixed Source → Split → Chain A/B →
   Merge → Post-Merge graph in `GOHO_GRAPH_CONFIG_SCHEMA.md`.
4. **Web Runtime** — one Emscripten module loaded by an AudioWorklet. The C ABI
   is in `tools/web_dsp/include/goho_web_dsp.h`; DSP runs at 48 kHz and has a
   bounded pool of four contexts.
5. **Hardware Runtime** — STM32H743 graph prototype using its existing audio
   callback, SAI/DMA/Codec path, USB2 WebUSB interface, and existing Flash
   configuration path. The online DSP change does not alter normal product
   builds or USB middleware.

## Stable identity and parameters

`module_id` identifies a module type, `implementation_id` identifies the
implementation, and a graph node `id` identifies one instance. These values
are separate so original and GOHO-enhanced modules can coexist. Parameter IDs
are namespaced and stable; physical controls are separate `control_id` values.
The current hardware Graph v1 wire format keeps its established short
parameter keys, with the catalog carrying the mapping to stable IDs.

The first executable set is `oscillator.basic`, `filter.lowpass`,
`reverb.goho`, and `gain.volume`. The catalog does not claim a license grant
for GOHO-authored code. The reverb entry identifies the existing Bennu-derived
implementation and its retained notices; it is not a new algorithm.

The catalog separately lists the four original/GOHO product pairs
(Beads/Bennu, Plaits/Pluto, Rings/Rhea, and Elements/Eris) in
`planned_module_families`. These entries reserve stable identities and cite
pinned source evidence; they are metadata only, marked `not_admitted` and
`not_implemented`. They do not claim a Web DSP wrapper, parameter contract,
license grant, or inclusion in the WASM binary. Beads remains blocked by the
`waves.bin` source/license audit. Only the executable `modules` list may drive
a graph renderer.

## Web and hardware capability boundary

The browser may render any graph supported by its loaded module catalog. A
hardware deployment must first pass the device's GET_CAPABILITIES result and
the Graph v1 validator. It must satisfy the fixed topology, node and parameter
limits, control registry, and device resource budget. Unsupported graphs are
rejected with a reason; the editor must not silently remove or substitute a
node.

WebUSB control and graph configuration use only the USB2 vendor interface on
PB14/PB15. CDC remains diagnostic, while USB Audio and USB MIDI retain their
existing audio and musical-control roles. Graph traffic does not use CDC,
Web Serial, MIDI, or SysEx.

## Realtime and resource rules

- Audio processing uses caller-owned output and preallocated per-context
  scratch/reverb memory. The process ABI performs no dynamic allocation or
  file I/O.
- Graph parsing and staging happen outside the sample loop; the active plan
  changes at an audio block boundary.
- The WASM linear memory is fixed at build time and does not grow at runtime.
- AudioWorklet block lengths are variable; the adapter chunks work through a
  fixed 512-frame scratch buffer.
- Hardware deployments use measured/linked H743 budgets. Web timing numbers
  are workstation measurements and do not predict the MCU load.

## Versioning and provenance

Protocol v1 and hardware Graph schema v1 remain compatible. ABI v1 is a
separate Web runtime contract. Each handoff records the source commit that
produced its artifact, tool versions, file hashes, catalog/schema versions,
and test results in `GOHO_ONLINE_HANDOFF_MANIFEST.json`. None of the planned
product DSP families is admitted to this first runtime.
