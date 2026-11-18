# GOHO Online Binary Release Matrix

Scope: the exact Web DSP WASM, generated Emscripten glue, AudioWorklet files,
linker map, and engineering handoff ZIP. The machine-readable build/source
inventory is `GOHO_ONLINE_WASM_PROVENANCE.json`.

| Component | Present in final artifact or build inputs | License/provenance evidence | Local localhost use | Public binary redistribution |
|---|---|---|---|---|
| GOHO graph, DSP and ABI implementation | Yes | Exact linked translation units, source hashes and source/build commit are in the provenance JSON. The project owner approved this GOHO-controlled online test deployment; a general public license remains unverified. | Allowed for localhost and the approved GOHO test site | `OWNER-APPROVED TEST DEPLOYMENT ONLY`; no redistribution outside GOHO-controlled origins |
| Bennu-derived reverb and stmlib headers | Yes | Actual Bennu inline headers and stmlib dependency headers carry Emilie Gillet MIT notices; exact license text and hashes are included in `notices/`. | Allowed with notices retained | Component terms documented; complete artifact is owner-approved for the GOHO test site only |
| Emscripten generated glue/runtime (`libemcc.a`) | Yes | Emscripten distribution offers MIT or University of Illinois/NCSA terms; exact distribution license is included and hashed. | Allowed with notice retained | Component terms documented; complete artifact is owner-approved for the GOHO test site only |
| Emscripten musl C runtime (`libc-debug.a`) | Yes | `system/lib/libc/musl/COPYRIGHT`, MIT; exact text is included and hashed. | Allowed with notice retained | Component terms documented; complete artifact is owner-approved for the GOHO test site only |
| LLVM compiler-rt builtins (`libclang_rt.builtins.a`) | Yes | Apache-2.0 WITH LLVM-exception; exact Emscripten toolchain license text is included and hashed. | Allowed with notice retained | Component terms documented; complete artifact is owner-approved for the GOHO test site only |
| LLVM libc++ headers | Compile-time headers; no libc++ archive member was linked | Apache-2.0 WITH LLVM-exception; exact toolchain license text is included and hashed. | Allowed with notice retained | Component terms documented; complete artifact is owner-approved for the GOHO test site only |
| Doug Lea dlmalloc (`libdlmalloc-debug.a`) | Yes | Emscripten's `system/lib/dlmalloc.c` identifies dlmalloc 2.8.6 as public domain; actual archive members are named in the linker map. Emscripten's `sbrk` wrapper is under the Emscripten distribution license. | Allowed | Public-domain component; wrapper notice retained |
| HAL, CMSIS, USB middleware, bootloader, GPL uploader, ST guidance-only files, `waves.bin`, other product engines | No | Excluded from the WASM link map and handoff runtime. Bennu `waves.bin` remains separately blocked. | Not applicable | Not admitted |

The project owner recorded limited approval for the GOHO Online Modular test
deployment on GOHO-controlled `goho.party` and `goho-university.pages.dev` origins.
This is not a general third-party license and does not authorize redistribution
outside GOHO-controlled origins. The formal general license remains unverified;
do not publish the WASM, glue, or ZIP on other public services.
