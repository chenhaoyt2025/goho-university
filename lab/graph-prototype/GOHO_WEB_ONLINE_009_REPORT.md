# GOHO WEB ONLINE 009 Report

## Scope and implementation

- Branch: feature/goho-next019-webusb-graph-prototype
- Implementation commit: 3f92e18
- This change stays in the experiment worktree. It was not pushed, merged, or deployed.
- No program-AI ONLINE-009 handoff was read. No firmware, third-party library, SDK, or hardware code was changed.

Cable View and Designer View render the same Custom Graph stored in the Rack Patch. Cable View is the freeform patching surface with visible cables and inline controls. Designer View restores the original Online Modular layout: a selectable Rack OSC source at the top, then Chain A and Chain B effect columns, a merge row, and post-merge effects. Adding the first Chain B effect creates a real mixer route in the shared graph; later effects extend their selected lane. Both views use `customDraft` and share parameters, connections, save/load, and Undo/Redo.

The graph model supports shared outputs, multiple branches, 2–8-input average Mixer nodes, and cycle / port / occupied-input validation. The legacy A/B Designer draft is converted to a graph with explicit branch connections and Mixer convergence. Existing LocalStorage entries are retained; migration creates pre-online009 copies and imports the converted patch into the versioned Custom library. Unsupported legacy content produces a notice and leaves its source data intact.

Custom Save updates the active Rack Custom definition. Save As creates a separately identified copy. Load restores a saved definition into the same editor. The older WebUSB Hardware Lab remains reachable through the Rack's separate Hardware Setup card. Its historical A/B editor still uses a separate legacy draft; it is not the Custom module's Designer view. The Custom inspector can map registered physical controls to numeric Custom parameters and applies received knob values to the browser Custom Patch. This mapping does not upload the arbitrary Custom graph to the device. Successful legacy data migration no longer shows a persistent banner; only migration failures are reported.

## Runtime and audio status

The current pinned Rack Runtime is RACK-008 build 1b10ba10f8a2. Its verified adapter still accepts only a linear Audio IN → Filter/Gain → Audio OUT Custom graph. The editor allows other valid graphs to be authored and saved, but the current runtime rejects unsupported topologies without replacing the last playable graph.

The unified ONLINE-009 multi-branch Runtime, actual three-branch DSP mixing, and browser confirmation are pending the user's final frozen program-AI handoff. Its ABI was not guessed. No claim is made that the new Mixer, OSC, Reverb, or branched paths currently produce sound.

Existing Node/WASM tests for the RACK-008 Plaits, serial Custom DSP, and stereo Master passed.

## Verification

- Full graph-prototype Node test suite: PASS, 89/89.
- New tests cover three branches, Mixer convergence and port validation, duplicate input rejection, feedback-cycle rejection, current Runtime preflight refusal, legacy local/Web Patch migration, and non-mutating auto-layout.
- JavaScript syntax checks: PASS.
- Git whitespace check: PASS.
- HTML IDs: PASS, 110 unique IDs.
- Follow-up UI wiring: Designer view uses the two-lane blocks and source selector; parameter controls and WebUSB control mapping remain in the right inspector. Actual visual browser acceptance is still NOT RUN.
- Hardware knob state synchronization: event wiring is implemented in page code; physical device interaction and parameter response are NOT RUN.
- Follow-up two-lane UI interaction and branch-building logic: NOT RUN. The earlier 89/89 Node run predates these latest UI changes.
- Real Chrome dual-view interaction: NOT RUN.
- Real Chrome multi-branch audio and ONLINE-009 Runtime acceptance: NOT RUN; frozen handoff is pending.

## Changed files

- lab/graph-prototype/index.html
- lab/graph-prototype/prototype.css
- lab/graph-prototype/rack-app.mjs
- lab/graph-prototype/rack-model.mjs
- lab/graph-prototype/custom-graph-layout.mjs
- lab/graph-prototype/custom-graph-migration.mjs
- lab/graph-prototype/tests/custom-graph-unification.test.mjs

The commit also retains the uncommitted ONLINE-008 VCV cable interaction changes that were already present in this experiment worktree before this task.
