# GOHO Web DSP Graph Apply Lifecycle

Status: `VERIFIED AGAINST C ABI v1 IMPLEMENTATION`

This document describes the program-side behavior in:

- `tools/web_dsp/include/goho_web_dsp.h`
- `tools/web_dsp/src/c_api.cc`
- `goho_modules/graph_prototype/graph_audio_engine.cc`
- `goho_modules/graph_prototype/include/graph_prototype/graph_audio_engine.h`

It does not change C ABI v1, Graph Schema v1, Catalog v2, or WebUSB Protocol v1.

## 1. State model

ABI v1 does not expose a public state enum or a graph-status query. The states
below describe implementation state and the observations available to callers.

| State | Implementation meaning | Observable ABI behavior |
|---|---|---|
| `Uninitialized` | No live context handle. `create()` has not succeeded, the pool is full, or the requested rate/init failed. | `create(rate)` returns `0`; invalid/stale handles return `-2`. |
| `Initialized / Graph Active` | A successful `create()` initializes the engine and immediately activates its default graph (220 Hz oscillator and master gain). It is not an empty graph. | A positive-frame `process()` produces default-graph output before any user graph is submitted. |
| `Graph Prepared` | JSON parsed and validated; `StageConfig()` compiled a candidate into the inactive plan slot. This is an internal transient step, not a separate API state. | Not externally queryable. |
| `Graph Pending` | Candidate plan was published for the next engine processing boundary. | `apply_graph()` returned `0`; a subsequent valid graph or parameter update returns `-4` until the pending plan is consumed. |
| `Graph Active` | `Process()` consumed the pending index, applied its runtime parameters, and selected that plan before processing samples. | No direct query exists. At 48 kHz, the first positive-frame `process()` call after acceptance executes this transition before producing its output. Output behavior can be checked in a test. |
| `Graph Rejected` | Parsing, validation, preparation, handle, range, or processing failed. | A negative error is returned. No rejected candidate is published as pending. |
| `Disposed` | `destroy()` invalidated the handle. | Further calls with that handle return `-2`; a later `create()` may reuse the pool slot. |

`reset(handle)` reinitializes the context, clears a pending plan, restores the
default graph, and resets DSP state. `destroy(handle)` disposes the context.

## 2. Apply, BUSY, and activation semantics

`goho_web_dsp_apply_graph()` performs these steps:

1. Resolve the live context; otherwise return `-2`.
2. Parse and validate the complete Graph Schema v1 document; otherwise return
   `-3`.
3. `StageConfig()` checks that the engine is initialized and that no plan is
   pending. A pending plan causes `-4` (`GOHO_WEB_DSP_ERROR_BUSY`).
4. Compile a candidate plan into the inactive plan slot. A preparation failure
   returns `-6` (`GOHO_WEB_DSP_ERROR_PROCESS`).
5. Publish the prepared plan as pending and copy its config into the context's
   latest accepted config cache.
6. Return `0` to mean **request accepted for staging**.

Therefore, `apply_graph() == 0` does **not** mean the new graph is active or
that its audio has already been rendered. `GraphAudioEngine::Process()` loads
the pending plan at the start of its next call, applies it, updates the active
plan index, clears the pending marker, and only then processes that call's
samples.

At a 48 kHz host rate, the C ABI calls the engine for every positive-frame
processing chunk. Thus, if the context is owned by one thread and a graph was
accepted before a positive-frame `goho_web_dsp_process()` call, that call
activates the plan before it produces output. A zero-frame process call returns
`0` without invoking the engine and does not advance a pending plan.

At other host rates, the C ABI uses a streaming resampler and can return output
from already-buffered native scratch data without invoking the graph engine on
every host callback. The plan becomes active at the next actual internal
`GraphAudioEngine::Process()` boundary, which may therefore be later than the
next outer host callback. ABI v1 has no pending-state query or activation
generation, so it cannot report an exact callback count for this case.

The C ABI contract assigns one owning thread to each runtime/context. The
browser adapter must serialize control messages and processing through its
AudioWorklet thread; concurrent mutation from another thread is unsupported.

## 3. Parameters and repeated submissions

- `set_parameter()` builds from the latest accepted graph config cache and
  stages another complete execution plan.
- If a graph or parameter plan is pending, another valid `apply_graph()` or
  `set_parameter()` returns `-4`. There is one pending-plan slot, not a queue.
- Graph parsing/validation happens before the pending-plan check, so malformed
  JSON can return `-3` even while another valid plan is pending; that rejected
  request does not disturb the pending plan.
- Keep the later request in the browser adapter and retry it only after the
  earlier accepted plan has crossed an engine processing boundary.
- A rejected later graph does not replace an already pending valid plan.
- An invalid graph is rejected before staging and leaves the active graph
  unchanged when no plan is pending.
- `reset()` discards pending state and returns to the default active graph.

`GraphAudioEngine::CompilePlan()` builds into a local candidate and copies it to
the inactive slot only after all nodes compile. `StageConfig()` publishes the
pending index only after compilation succeeds. Consequently, a failed compile
does not change the active plan. Under current Graph Schema v1 validation,
malformed or out-of-range graphs are rejected before compilation; the current
public schema does not provide a deterministic valid input that forces the
internal biquad preparation failure branch. That internal failure branch is
verified by code order, not by fault injection.

## 4. Error codes

| Code | ABI constant | Meaning |
|---:|---|---|
| `0` | `GOHO_WEB_DSP_OK` | Call succeeded. For `apply_graph()`, this means accepted/staged, not active. |
| `-1` | `GOHO_WEB_DSP_ERROR_ARGUMENT` | Invalid processing argument, such as null output for a positive frame count. |
| `-2` | `GOHO_WEB_DSP_ERROR_HANDLE` | Handle is zero, stale, or disposed. |
| `-3` | `GOHO_WEB_DSP_ERROR_CONFIG` | Graph JSON/schema/configuration rejected. |
| `-4` | `GOHO_WEB_DSP_ERROR_BUSY` | A prior graph/parameter plan is still pending; retain and retry the new request later. |
| `-5` | `GOHO_WEB_DSP_ERROR_RANGE` | Parameter key, node identity, finite value, or allowed range rejected. |
| `-6` | `GOHO_WEB_DSP_ERROR_PROCESS` | Initialization/preparation or resampling/process failure. |
| `-7` | `GOHO_WEB_DSP_ERROR_BUFFER` | Capability output buffer is null or too small. |

For `apply_graph()`, parse/validation errors return `-3`; a rejected plan
preparation returns `-6` unless a plan is already pending, in which case the
result is `-4`.

## 5. Required caller sequence

1. Instantiate Emscripten and confirm `goho_web_dsp_abi_version() == 1`.
2. Call `goho_web_dsp_create(hostRate)` and require a nonzero handle. The
   default graph is already active.
3. Validate the graph, then submit it with `goho_web_dsp_apply_graph()`.
4. Treat status `0` as accepted/pending only. Do not report it as active.
5. Do not submit a second plan while this request is outstanding. If a request
   returns `-4`, retain it and retry after the earlier plan has been processed.
6. Run a positive-frame audio process call. At 48 kHz, a successful call
   activates the pending plan before writing its first output sample.
7. The Worklet must send its own `graph-applied` acknowledgment to the main
   thread only after that successful process call, and only if it tracked a
   prior accepted request. This is adapter-level acknowledgment; ABI v1 does
   not emit it or provide a graph-state getter today.
8. Begin normal parameter updates after that acknowledgment. A parameter call
   made earlier may return `-4` and must be retried.

For non-48 kHz host rates, do not interpret one successful outer process call
as activation unless the adapter can establish that it crossed an internal
engine boundary. ABI v1 does not expose that fact. If exact generic-rate
acknowledgment is required, it needs an ABI extension or an adapter strategy
that can prove the internal boundary; it cannot be inferred from `apply_graph`
status alone.

Minimal 48 kHz logic:

```text
handle = create(48000)                   // nonzero; default graph is active
status = apply_graph(handle, graph_json)  // 0 means accepted, still pending
if status == -4: retain request and retry later
if status < 0: report rejection

status = process(handle, output, frames)  // frames > 0
if status == 0 and a request was pending:
    notify main thread that this request crossed the graph boundary
```

## 6. Block and memory telemetry

- `goho_web_dsp_process(handle, out, frames)` receives its frame count from its
  caller. The C ABI does not report a browser callback size.
- In the checked-in Worklet, the callback size is read from
  `outputs[0][0].length`; the adapter splits it into at most 512-frame C ABI
  calls. The current Worklet does not post `blockFrames` telemetry or a graph
  activation acknowledgment to the main thread.
- ABI v1 has context/workspace size functions, but no `wasmMemoryBytes` field.
  The Emscripten module's `HEAPU8.byteLength` is a JS runtime measurement (the
  current build is fixed at 8 MiB), not a C ABI state or proof that `process()`
  ran.
- A `null` `blockFrames` or `wasmMemoryBytes` value in browser diagnostics
  therefore does not prove that DSP processing failed or did not run. The
  supplied diagnostic fields are not populated by the current C ABI or
  checked-in Worklet message protocol. Their exact null cause must be checked
  in the Web application telemetry that created the JSON.
- `AudioContext.state == "running"`, `ready`, and `activeInstances == 1` do not
  prove that a submitted user graph is active. The initialized default graph
  can already produce sound.

## 7. Verified coverage

`tools/web_dsp/tests/native_test.cc` and
`tools/web_dsp/tests/wasm_runtime_test.mjs` exercise the actual GOHO graph and
C ABI implementation for:

- initialized default graph and first user graph acceptance;
- pending request, zero-frame non-advancement, `-4 BUSY`, and retry after a
  positive process block;
- output change after pending-to-active transition;
- consecutive graph submissions and parameter updates during pending state;
- invalid graph rejection while preserving the pending/active graph;
- independent contexts;
- one second of variable-size 48 kHz processing and parameter response;
- reset during pending state, destroy, handle rejection, and reinitialization.

The public-schema rejection path is tested. The internal compile-failure path
is not fault-injected because no schema-valid deterministic trigger was found.
