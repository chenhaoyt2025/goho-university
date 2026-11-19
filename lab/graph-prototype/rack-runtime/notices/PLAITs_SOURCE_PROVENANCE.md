# Plaits Rack Source Provenance

## Source used

The Rack uses the original `plaits::Voice` implementation and DSP engine files
already vendored in `goho_modules/pluto/upstream/plaits/`. The source is not
modified by this Rack integration. CMake compiles the Plaits DSP translation
units and original generated `resources.cc`, together with the existing
stmlib `utils/random.cc` and `dsp/units.cc`. The Rack wrapper allocates the
upstream Voice workspace, calls `Voice::Init`, then calls `Voice::Render` for
each block, splitting host blocks to the upstream 24-frame limit.

The local provenance record `goho_modules/pluto/SOURCE.md` identifies the
read-only source checkout as `pichenettes/eurorack` at
`08460a69a7e1f7a81c5a2abcc7189c9a6b7208d4`, with recorded source commits for
`voice.h` and generated resources. Its recorded sorted content digest is
`beeb0c6d62eab26c5a2fe525ff25ca46449c2d77f44183b2a501b5a2fac3a444`.
The Rack build uses the vendored GOHO copy, not an external path. The handoff
source manifest lists SHA-256 values of every Plaits source-tree file and the
local stmlib files reached by the build's include graph.

The fixed upstream checkout's root README is preserved verbatim at
`tools/rack_008/provenance/UPSTREAM_EURORACK_README.md` and included in the
handoff as `licenses/eurorack-upstream-README.md`. Its SHA-256 is
`70c7ac88001f3c342d155d1c98e64f33c0e28ee57bb8ca68d83398f6725db97b`. The
README distinguishes STM32F code (MIT) from AVR project code (GPL-3.0). This
Rack builds the Plaits STM32 DSP source set; it does not include AVR project
code. The original statement is retained as source evidence, not expanded to
cover files outside its stated scope.

## License notices

`goho_modules/pluto/SOURCE.md` records the Plaits upstream license as MIT and
retains original source headers. The stmlib copy includes its unmodified
`third_party/mutable_instruments/stmlib/LICENSE`; that file states the MIT
grant and also contains separate notices for unrelated STM guidance-only and
GPL serial-programming code. This Rack links only the listed stmlib DSP/support
sources; it does not link STM firmware guidance code or the GPL serial
uploader. The handoff preserves the complete stmlib license text and identifies
the exact linked source paths. This is source attribution, not a separate
distribution authorization or legal review.

## Build reference

The NOODLERACK DSP build repository was consulted as a build-wrapper reference;
its implementation is not included. Its README describes compiling upstream
Mutable DSP with Emscripten. The Rack retains the GOHO project's own
`goho_modules/pluto` source/build dependency and adds only a separate Rack
wrapper. No prebuilt or JavaScript-synthesized Plaits audio is used.
