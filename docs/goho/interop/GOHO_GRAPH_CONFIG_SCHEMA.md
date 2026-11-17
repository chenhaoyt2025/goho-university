# GOHO Graph Configuration Schema v1

The payload is UTF-8 JSON with `schema_version: 1` and `sample_rate_hz: 48000`.
The executable topology is fixed: oscillator source splits to two chains;
chains merge by arithmetic average; the optional post-merge effects run next;
one master gain must be the final post-merge node. The mono oscillator sample
feeds both branches; the processed result is copied to stereo output.

Supported nodes:

| Type | Parameters | Range |
|---|---|---|
| `oscillator.basic` | `frequency_hz`, `waveform` | 20-2000 Hz; `sine` |
| `filter.lowpass` | `cutoff_hz`, `resonance` | 20-20000 Hz; 0-1 |
| `reverb.goho` | `mix`, `decay` | 0-1; 0-1 |
| `gain.volume` | `gain` | 0-1; required once, last |

Each branch permits up to two effects (one filter and one reverb). Post-merge
permits up to two effects plus the final gain. At most three filters and three
reverbs exist in a graph. IDs are unique, 1-23 ASCII letters/digits/period,
underscore or hyphen. Cycles, unknown types, duplicate IDs, non-finite values,
unsupported parameters and out-of-range values are rejected.

Mappings are zero or more one-to-one bindings. `control_id` must come from
`hardware_controls.json`; the target node and parameter must exist. Input range
is within 0-1. Curves are `linear` or `log`; logarithmic output bounds must be
positive. `invert` reverses the normalized input only; it does not alter board
CV polarity. The default mapping uses K3 (`pot.k3`) for oscillator frequency
with logarithmic scaling. Physical clockwise direction remains unverified in
this source checkout, so the editor must expose `invert` to the user.

**Graph Schema v1 compatibility rule:** `mappings[].target.parameter_id` is
the short implementation-local `protocol_parameter_key` such as
`frequency_hz`. It is not the globally stable Catalog `parameter_id` such as
`goho.native.oscillator.basic.frequency_hz`. A web/UI client resolves the
stable Catalog identity and emits the short key when generating this v1 field.
Do not change this field's meaning without a separately versioned Graph schema.

```json
{
  "schema_version": 1,
  "sample_rate_hz": 48000,
  "source": {
    "id": "osc1",
    "type": "oscillator.basic",
    "params": {"frequency_hz": 220, "waveform": "sine"}
  },
  "parallel": {
    "merge": "average",
    "chain_a": [{"id":"filter1","type":"filter.lowpass",
      "params":{"cutoff_hz":2000,"resonance":0.15}}],
    "chain_b": [{"id":"reverb1","type":"reverb.goho",
      "params":{"mix":0.25,"decay":0.5}}]
  },
  "post_merge": [{"id":"master1","type":"gain.volume",
    "params":{"gain":0.8}}],
  "mappings": [{"control_id":"pot.k3",
    "target":{"node_id":"osc1","parameter_id":"frequency_hz"},
    "input":{"min":0,"max":1},"output":{"min":20,"max":2000},
    "curve":"log","invert":false}]
}
```
