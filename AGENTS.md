# GOHO Web project guidance

## Agent coordination

- The root agent is the project lead. It owns product-wide decisions, shared interfaces, integration, merge review, and production releases. It assigns bounded tasks to the specialist profiles in `.codex/agents/` and integrates their results.
- Use specialists only for work in their stated scope. They must not spawn or delegate to other agents.
- `online_modular_dsp`: Online Modular, Rack, DSP module adapters, module parameters, CV, and patch behavior.
- `audio_scope`: shared browser audio routing, USB audio monitoring, oscilloscope, and Spectrum 3D.
- `hardware_connectivity`: WebUSB DFU, CDC/serial, USB MIDI, BLE MIDI, device identification, and GOHO UPDATE virtual-disk control.
- `games_community`: game frontends, community features, and their Worker/room behavior.
- `panel_interface`: the panel-layout editor and its component-specific presentation.
- `qa_reviewer`: read-only integration and regression review; it reports findings and does not change source files.
- `reference_curator`: external/local reference collection and provenance documentation only.
- The root agent owns the shared site shell, global navigation, cross-feature contracts, and Cloudflare Pages/Worker release coordination. A specialist must coordinate before changing those shared areas.

## Git and integration rules

- Before coding, inspect `AGENTS.md`, the current branch, `git status`, worktrees, and the latest `origin/main`. Preserve all existing user and agent changes.
- Coding tasks use a dedicated worktree/feature branch based on the latest agreed integration point. Do not copy a stale full file over a newer shared file.
- Keep changes inside the assigned feature. Shared files such as `index.html`, `app.js`, `styles.css`, shared audio/device services, and Worker infrastructure require explicit task scope from the root agent. If a shared change is needed, report the interface and smallest intended edit to the root agent while continuing independent work.
- Specialists may commit only their scoped changes on their own branch when the root agent requests a commit. They must not merge to `main`, push `main`, force-push, or deploy production. The root agent integrates and releases after review and user authorization.
- Feature previews may be used when requested and available; a preview does not count as a production release.
- Never claim a check passed unless it ran. Mark results `PASS`, `FAIL`, or `NOT RUN`; distinguish static checks, browser checks, audio checks, multiplayer checks, and hardware checks.

## Code and source boundaries

- Do not modify libraries, SDKs, `managed_components`, `third_party`, `vendor`, or submodules without the user's explicit authorization. Different absolute paths are different source trees and must not be mixed.
- Do not modify other GOHO projects or firmware as part of GOHO_Web work.
- For reference research, delegate to `reference_curator` when available. Keep `docs/REFERENCE_CATALOG.md` current, link primary evidence, and distinguish observed facts from inference and unknowns.
- `reference_curator` may update reference documentation and its own configuration only. The VCV reference tree at `/Users/hoho_mini/Documents/VCV` is read-only.

## Handoff format

At the end of each assigned task, report the base commit, feature commit if any, changed files, shared interfaces changed, checks and their real results, unresolved risks, and the shortest reproduction/test steps. Do not add a new repository report file unless the task requires one.
