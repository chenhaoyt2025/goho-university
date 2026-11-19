# Mutable Instruments panel artwork attribution

These files are included only in the local GOHO Online Rack experiment.
Do not deploy or redistribute this prototype until the artwork license and
trademark presentation have received the review noted below.

## Source and author

- Upstream: [pichenettes/eurorack](https://github.com/pichenettes/eurorack)
- Upstream revision inspected: `f4cfa7697095a28d292bff758beb51deb49b5a86` (HEAD observed on 2026-11-19)
- Artwork author / copyright holder identified by upstream README: Émilie Gillet.
- Hardware artwork license stated by upstream: [Creative Commons Attribution-ShareAlike 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- Upstream README also states that Mutable Instruments is a registered trademark and gives restrictions/guidance for derivative works. This UI is an unendorsed local prototype and does not claim affiliation.

## Files

The `.ai` files below are the upstream PDF-compatible Illustrator documents.
Each `.png` is a transparent 2530-pixel-high display export made from that
vector document with macOS `sips`; it is layered with DOM controls and ports.
The original vector-compatible files are retained alongside the exports.

| Module | Upstream file at pinned revision | Local source | Display export SHA-256 |
|---|---|---|---|
| Plaits | `plaits/hardware_design/panel/plaits_v50.ai` | `source/plaits_v50.ai` | `e1d9c31943646fd56250b17c0053f4392a6dc0ac199b6f99625cb51d2e1745e1` |
| Rings | `rings/hardware_design/panel/rings.ai` | `source/rings.ai` | `ae2a708fcddc9240ac0e94b9d9f2aca5c3683cf69bd65836e320259a2eddac2f` |
| Clouds | `clouds/hardware_design/panel/clouds.ai` | `source/clouds.ai` | `043f8b6ce8fc244a7c68f78eab5963ae43f331944b97c8104ee9553065a81752` |
| Warps | `warps/hardware_design/panel/warps.ai` | `source/warps.ai` | `5ef0eafd6aeab9b31c8e2e1ab650fc350eca194fe9f635755519f00cd674f472` |

The corresponding source-document SHA-256 values are:

- Plaits: `4826c10a325f76c5c55d99bb20d3cc172622c18821565bf88a28945f1464f6e7`
- Rings: `9f6bbd5734461c8df6ab63530cf513f20fb40f2be78a057eee3c1ce44e0c739f`
- Clouds: `6210569af4196cbd236d7cffb2376903a726cda460c686d41137297b1a050b1a`
- Warps: `95b105486bd59895f9240337edc17ad6d5e828461cb9308e5d1eca54a633f43e`

## Local presentation notes

- The faceplate exports are from official hardware design files, not Noodlerack art or web screenshots.
- Red circles in the upstream panel documents mark physical component locations. The webpage overlays screw heads, knob controls, buttons, indicators and jack hit areas at matching positions; the underlying third-party art is not edited.
- CV/Gate ports and Rings/Clouds/Warps controls remain unavailable until the browser runtime handoff supports them. Disabled visuals are not connected to fake DSP.
- Before any public release, review CC BY-SA attribution/share-alike obligations, any changes to the artwork presentation, and upstream trademark guidance. The page must not imply that GOHO is an official Mutable Instruments product.
