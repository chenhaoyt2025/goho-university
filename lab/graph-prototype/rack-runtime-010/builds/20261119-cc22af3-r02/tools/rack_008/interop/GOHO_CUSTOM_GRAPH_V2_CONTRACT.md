# GOHO Custom DSP Graph v2 Contract

## Scope

Custom Definition v2 is the single internal DSP graph edited by Cable View and
Designer View. The views may store different presentation metadata, but they
share the same nodes, typed ports, parameters, and connections. Layout changes
must not alter compiled DSP nodes or edges.

The module boundary remains one mono `audio.in` and one mono `audio.out`.
Rack Patch v1, the Plaits module, Stereo Master routing, Hardware Graph v1, and
the ONLINE-008 Custom Definition v1 reader remain supported. Custom modules
cannot contain other Custom modules.

## Data and limits

- Schema: `goho.custom-definition.v2` in `GOHO_CUSTOM_DEFINITION_V2.schema.json`.
- Node registry: `GOHO_CUSTOM_NODE_REGISTRY_V2.json`.
- Nodes use stable string IDs; typed ports use registered stable IDs.
- Connections specify source node/port and destination node/port explicitly.
- Maximum 32 nodes and 64 connections per definition.
- Feedback is unsupported. Self edges and all direct or indirect cycles are
  rejected before a plan is staged.
- A typed input has at most one driver. Fan-out from an output is allowed.
- Mixer exposes four mono input ports; two to four connected inputs are summed
  as `sum(source[port] * input_gains[port])`.
- At most one GOHO Reverb node is supported in a graph. This bounds its
  double-buffered 64 KiB delay memory per Rack context.

The audio callback reads immutable source values from a fixed 32-float scratch
array. Consumers never overwrite a producer's value. Node arrays, edges,
parameters and DSP state are compiled into a bounded plan before processing.
The callback does not allocate, parse JSON, resolve IDs, or topologically sort.

## Implemented DSP nodes

| Node | Runtime implementation | Parameters |
| --- | --- | --- |
| `audio.input` | Rack-selected Plaits OUT/AUX mono sample | none |
| `filter.lowpass` | Existing GOHO Biquad low-pass | cutoff 20–20,000 Hz; resonance 0–1 mapped to Q 0.5–20 |
| `gain` | Per-sample GOHO graph gain | linear 0–4 |
| `mixer` | Sum of registered input ports with independent gains | four gains, each 0–4 |
| `oscillator.sine` | Existing GOHO `SineOscillator` | 1–20,000 Hz; amplitude 0–1 |
| `reverb` | Existing GOHO alias for the Bennu Reverb implementation | mix/time 0–1; native density/diffusion 0–0.8 |
| `audio.output` | Custom mono egress | none |

For the mono Reverb node, its input sample is sent to both channels of the
existing stereo Reverb and the processed channels are averaged into the mono
Custom output. This preserves the established algorithm and does not create a
second reverb implementation.

## Plan lifecycle and C ABI

The Rack C ABI remains version 1. The Custom graph ABI reports version 2.

1. Call `goho_rack_008_begin_patch`.
2. Set Rack/Plaits routes and clear or add all Custom nodes.
3. Add each node with `goho_rack_008_custom_add_node_v2`.
4. Add typed edges with `goho_rack_008_custom_connect_v2`.
5. Call `goho_rack_008_commit_patch`.
6. The call returns `GOHO_RACK_008_OK` only when the complete candidate plan
   validates and is staged. This means **accepted**, not yet active.
7. The next positive-frame `goho_rack_008_process` switches the plan at its
   block boundary. Read `goho_rack_008_active_revision` to confirm activation.

`GOHO_RACK_008_INVALID_GRAPH` (-3) rejects a cycle, disconnected processing
branch, invalid boundary, invalid port topology, or invalid node count. The
previous active plan remains in use. `GOHO_RACK_008_BUSY` (-4) means another
candidate is pending or a transaction cannot begin. Argument/parameter errors
return -1; capacity overflow returns -5; invalid context handles return -2.

In the current AudioWorklet, patch compilation and C ABI submission run in the
worklet message handler; DSP processing runs in `process()`. `patch-accepted`
is informational only. The Worklet sends `patch-active` after observing the
requested active revision following a positive audio block. The main thread
must wait for that acknowledgement before treating the graph as active.

## Editing, storage, migration

`web/custom_module_editor.mjs` renders the same Definition object in two ways:

- Cable View: editable stored node positions and port-to-port connections.
- Designer View: automatically layered signal flow from the same graph.

Both views edit the same in-memory graph. Save/Load stores standalone
definitions in browser local storage. Save As deep-copies the node, parameter,
edge and layout data and gives the copy a new definition ID; no source
definition is referenced or nested. Rack Patch v1 separately stores the active
definition reference.

`tools/migrate_custom_definition.mjs <legacy.json> <new-v2.json>` converts
either the supported ONLINE-008 Custom Definition v1 serial graph or the
supported fixed dual-branch Graph Configuration v1. The Graph v1 importer
maps its two branches to a half-gain Mixer, carries the complete original graph
and physical control mappings in `migration_metadata.source_graph_v1`, and
uses the legacy Reverb defaults for density/diffusion. These source mappings
are preserved as metadata and are not activated in the browser Rack. Unsupported
node types, extra parameters, multiple Reverbs, and resource-limit violations
are rejected. The tool never overwrites its input or an existing output.

## Compatibility boundary

This graph runtime is for the browser Rack only. H743 still uses its existing
fixed Hardware Graph Schema v1. Importing a legacy Graph v1 into a Custom
Definition does not convert or modify the hardware schema, and no v2 graph is
implied to be deployable to the H743. The Rack Patch v1 schema and Stereo
Master contract are unchanged.
