# GOHO Online Parameter Contract v2

Catalog v2 freezes module and parameter identity while keeping the deployed
Graph Schema, WebUSB Protocol, and Web DSP C ABI at version 1. No firmware wire
field or DSP processing algorithm changes in this contract update.

## Identity and mapping

- `module_id` identifies the module type (for example, `oscillator.basic`).
- `implementation_id` distinguishes implementations of that type.
- `module_version` is the canonical implementation version; planned upstream-only
  entries may use a pinned commit identifier when no release version is known.
  `version` remains a compatibility alias and must carry exactly the same string.
- `node_id` identifies one instance in a Graph and is not a Catalog-level
  parameter property.
- `parameter_id` is a stable, globally unique DSP/UI identity.
- `protocol_parameter_key` is the implementation-local short key accepted by
  Graph Schema v1 and WebUSB Protocol v1. In the v1 graph mapping object, the
  legacy field `target.parameter_id` means this short key, not the stable ID.
- The v2 UI mapping example carries both identities and an explicit
  `hardware_graph_v1_target` translation. A client must resolve the stable ID
  through the Catalog and send only its short key to v1 firmware.

Catalog v2 keeps legacy aliases `data_type`, `range`, `curve`, and `realtime`.
`value_type` equals `data_type`; `minimum`/`maximum` equal `range.min`/`range.max`;
`runtime_mutable` equals `realtime`. Validators reject mismatches. The legacy
`curve` remains explanatory text; `mapping_curve` is the machine-readable
control mapping choice (`linear`, `log`, or `discrete`).

## Registered parameter set

| Module | Stable `parameter_id` | v1 key | Type | Default | Min..max | Unit | Mapping | Runtime mutable | Hardware control mapping | Targets |
|---|---|---|---|---:|---:|---|---|---|---|---|
| `oscillator.basic` | `goho.native.oscillator.basic.frequency_hz` | `frequency_hz` | float32 | 220 | 20..2000 | Hz | log | yes | yes | WASM, H743 Graph v1 |
| `oscillator.basic` | `goho.native.oscillator.basic.waveform` | `waveform` | enum | `sine` | n/a | enum | discrete | no | no | WASM, H743 Graph v1 |
| `filter.lowpass` | `goho.native.filter.lowpass.cutoff_hz` | `cutoff_hz` | float32 | 3000 | 20..20000 | Hz | log | yes | yes | WASM, H743 Graph v1 |
| `filter.lowpass` | `goho.native.filter.lowpass.resonance` | `resonance` | float32 | 0.2 | 0..1 | normalized | linear | yes | yes | WASM, H743 Graph v1 |
| `reverb.goho` | `goho.enhanced.reverb.goho.mix` | `mix` | float32 | 0.3 | 0..1 | normalized | linear | yes | yes | WASM, H743 Graph v1 |
| `reverb.goho` | `goho.enhanced.reverb.goho.decay` | `decay` | float32 | 0.55 | 0..1 | normalized | linear | yes | yes | WASM, H743 Graph v1 |
| `gain.volume` | `goho.native.gain.volume.gain` | `gain` | float32 | 0.75 | 0..1 | linear amplitude | linear | yes | yes | WASM, H743 Graph v1 |

The waveform selector is configuration-supported but the implementation only
accepts `sine`; C ABI v1 has a float-only setter and cannot update enum values at
runtime. It is not eligible for a physical control mapping. “Target supported”
means a graph configuration accepts the parameter; it does not assert runtime
mutability or a dedicated board control.

The defaults and bounds are copied from the executable Graph v1 implementation
and current module catalog. The mapping example maps `pot.k3` from [0,1] to
20..2000 Hz using logarithmic scaling; the direction remains unverified.

## Precision and persistence

Graph JSON values are validated as finite values against the bounds above; the
UI-to-Graph conversion must not clamp, rescale, or round silently. If a value is
not representable by the target, the client must reject deployment and explain
why. The v1 persistent configuration format is a separate 16-bit normalized
encoding: it can quantize saved float settings. Approximate half-step maximum
quantization is 0.0151 Hz for oscillator frequency, 0.1525 Hz for filter
cutoff, and 7.63e-6 for normalized parameters. This is persistence precision,
not live Graph or WebUSB transport precision. The persistent v1 format stores
the implemented sine source; it does not provide a runtime waveform selector.

## Version migration

1. Keep a stable `parameter_id` when the DSP meaning and value domain stay
   compatible; a non-breaking default change still requires a `module_version`
   increment and a documented default migration.
2. If meaning, type, unit, range interpretation, or wire key changes
   incompatibly, assign a new `parameter_id` and implementation/module version;
   publish an explicit old-ID to new-ID migration with defined loss handling.
3. Never reinterpret the Graph v1 `target.parameter_id` field. It remains the
   short `protocol_parameter_key` for protocol compatibility.
4. Preserve unknown or unsupported parameters as deployment errors; do not
   drop them or silently replace their values.
