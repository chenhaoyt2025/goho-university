# GOHO Pluto source provenance

The DSP engine under `upstream/plaits/dsp/` and generated DSP tables in
`upstream/plaits/resources.cc` and `resources.h` are copied from the local
read-only Mutable Instruments checkout:

- Repository: `/Users/hoho_mini/Desktop/MI/eurorack-master`
- Checkout HEAD at integration: `08460a69a7e1f7a81c5a2abcc7189c9a6b7208d4`
- `plaits/dsp/voice.h` source commit: `0232b4083f228fb12e0e59b657413b17a7e011ff`
- `plaits/resources.cc` source commit: `ebe6bbf6b08e3965558d662dbfda6c201c310db7`
- License: MIT, retained in the upstream source-file headers.
- Imported set: 113 files under `upstream/plaits/`, consisting of the Plaits
  DSP implementation and its generated resources. A byte-for-byte comparison
  against the read-only checkout found no content differences. The sorted
  path/content SHA-256 is
  `beeb0c6d62eab26c5a2fe525ff25ca46449c2d77f44183b2a501b5a2fac3a444`.

The local read-only Plaits Plus reference at
`/Users/hoho_mini/Desktop/MI/eurorack-master_HOHO/plaits+/` was inspected for
its 48 kHz H743 runtime, 24-engine initialization, 48 KiB shared engine
workspace, control mapping, and Main/AUX use. Its product drivers and hardware
configuration are not copied into GOHO Pluto. The GOHO `UserData` adapter
returns no user override, selecting the upstream compiled defaults; GOHO
persistent model-patch storage is not implemented in this slice.

The panel/CV mapping follows the reference `src/platform/beads_plaits_mapping.h`
and `src/platform/plaits_plus.cc`: direct Pitch/Density/Size/Shape/Time pots,
Assign/Density/Pitch/Time/Size/Shape CV channels, and Pitch/Size/Shape amount
pots for FM/Timbre/Morph depth. GOHO selects the model with the otherwise
unused Feedback pot because Freeze/Seed are shared with USB on this board.

The shared H743 application linker script does not retain C++ `.init_array`
constructors. GOHO constructs `VoiceRenderer` explicitly during application
initialization so its upstream engine vtables are initialized before `Voice::Init`.

The binary `waves.bin`, original F37x application entry point, drivers,
bootloader, and hardware design files are not included. Compiled table data is
provided by the upstream-generated `resources.cc`.
