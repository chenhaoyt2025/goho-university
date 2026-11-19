# GOHO Rack 010 C ABI and Audio Contract

ABI version: `1`; Rack Patch: `goho.rack-patch.v2`; sample rate: 48 kHz.

## Module parameter arrays and audio ports

All audio ports are mono float buffers. The module output index is the port order below.

| Module | Packed parameter order | Inputs | Outputs |
|---|---|---|---|
| Original Plaits | `engine, pitchSemitones, harmonics, timbre, morph` | — | `out=0, aux=1` |
| Original Rings | `model, polyphony, note, structure, brightness, damping, position, internalExciter(0/1)` | `in=0` | `odd=0, even=1` |
| Original Clouds | `mode, position, size, pitch, density, texture, blend, freeze(0/1), feedback, reverb, stereoSpread` | `in.l=0, in.r=1` | `out.l=0, out.r=1` |
| Original Warps | `algorithm, timbre, carrierLevel, modulatorLevel, carrierShape, note` | `carrier.in=0, modulator.in=1` | `out=0, aux=1` |
| GOHO Custom | no module parameters; internal definition owns node parameters | `audio.in=0` | `audio.out=0` |

The fixed Stereo Master ports are `L=0` and `R=1`. A one-sided connection is mirrored to both physical output channels; two connected sides stay independent; no connections produce silence. Master gain is finite and clamped by the runtime safety limiter.

The original Mutable DSP source files are built without source edits. Clouds runs its upstream 32 kHz / 32-frame processor through a streaming rational 48 kHz adapter and retains its two original buffer regions (118,784 and 65,408 bytes). Warps accepts chunks up to 96 frames and groups its internal processing in multiples of three frames. The outer C ABI accepts 1–512 frames per call and supports variable block sizes.

## Patch lifecycle

1. Call `goho_rack_010_create(48000)`; it returns handle `1`, or `0` on failure.
2. Call `begin_patch`, then set the Master, clear/add modules, define Custom nodes and typed audio edges.
3. Call `commit_patch`. `OK` means the graph is validated and queued. It does not mean it is audible or active yet.
4. The next `process(handle, interleavedLR, frames)` call with `frames > 0` activates the queued plan at the start of that block. Only after that call reports the requested `active_revision` is the new graph confirmed active.
5. While a plan is pending, a new `begin_patch` returns `BUSY`. Do not overwrite or resend the transaction; wait for a process block and the revision acknowledgement, then retry a later change.

`process` writes interleaved float PCM (`L0,R0,L1,R1,...`). `frames=0` is a no-op and does not activate a pending plan. Calls above 512 frames fail; adapters must split longer browser render quanta into safe chunks and interleave their output.

## Return codes

| Code | Name | Meaning |
|---:|---|---|
| 0 | `GOHO_RACK_010_OK` | Operation accepted/completed; `commit_patch` still needs a positive audio block for activation. |
| -1 | `INVALID_ARGUMENT` | Invalid handle argument, port, parameter, frame count, module, or transaction operation. |
| -2 | `INVALID_HANDLE` | Context handle is not live. |
| -3 | `INVALID_GRAPH` | Graph compilation rejected the draft (including a cycle or malformed Custom graph); active plan remains in use. |
| -4 | `BUSY` | A transaction is already pending or the requested transaction phase is unavailable. |
| -5 | `CAPACITY` | Declared capacity code; current add/connect methods may report invalid argument when their fixed limits are exceeded. |
| -6 | `INIT_FAILED` | DSP processing failed to initialize/execute; output validity must not be assumed. |

`goho_rack_010_context_bytes()` reports the one statically allocated context size. It is not the browser's total WASM linear-memory use. There is one Rack context per WASM module instance in this prototype.

## Events and unsupported routes

`goho_rack_010_trigger_module(handle, instanceId)` queues a Rings or Clouds trigger event; it is not a persisted cable and is not a CV/Gate input. Patch v2 currently routes audio cables only. CV/Gate/trigger cables, arbitrary feedback, multiple Rack contexts per WASM module instance, and browser MIDI/event routing are outside this ABI.

## Required browser confirmation

The browser adapter must post a patch request, then continue calling `process`. It may report success only after receiving a Worklet acknowledgement where the observed `active_revision` equals the target revision returned by the adapter. Request acceptance or a changed JSON model alone is not evidence that a DSP block activated the patch. `blockFrames` and browser memory telemetry are UI-owned metrics, not C ABI guarantees.
