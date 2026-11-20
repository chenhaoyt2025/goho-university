import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { modulePanelControlLayout, modulePanelSvg, PANEL_DESIGNS } from "../module-panels.mjs";

const root = new URL("../", import.meta.url);
const expected = {
  "mutable.plaits": { hp: 12, knobs: 7, jacks: 10, asset: "plaits.png" },
  "mutable.rings": { hp: 14, knobs: 10, jacks: 10, asset: "rings.png" },
  "mutable.clouds": { hp: 18, knobs: 6, jacks: 12, asset: "clouds.png" },
  "mutable.warps": { hp: 10, knobs: 4, jacks: 8, asset: "warps.png" },
  "mutable.marbles": { hp: 18, knobs: 13, jacks: 9, asset: "marbles.png" },
};

test("Mutable panel registry preserves HP, original image, and port counts", () => {
  for (const [type, want] of Object.entries(expected)) {
    const design = modulePanelControlLayout(type);
    assert.equal(design.hp, want.hp);
    assert.equal(design.knobs.length, want.knobs);
    assert.equal(design.jacks.length, want.jacks);
    assert.equal(design.asset, want.asset);
    assert.ok(existsSync(fileURLToPath(new URL(`assets/mutable-panels/${want.asset}`, root))));
    const svg = modulePanelSvg(type, "test-panel");
    assert.match(svg, /<svg class="mutable-panel-art"/);
    assert.match(svg, new RegExp(`viewBox="0 0 \\d+ ${design.assetHeight ?? 2530}"`));
  }
});

test("GOHO GIFT keeps its dedicated user panel asset and extra CV jacks", () => {
  const design = modulePanelControlLayout("mutable.beads");
  assert.equal(design.asset, "GIFT.png");
  assert.equal(design.jacks.length, 14);
  assert.ok(design.jacks.filter((jack) => jack.kind === "cv").length >= 8);
});

test("Mutable panel overlays stay within the faceplate and audio ports remain distinct", () => {
  for (const design of Object.values(PANEL_DESIGNS)) {
    for (const point of [...design.screws, ...design.knobs, ...design.staticKnobs, ...design.buttons, ...design.indicators, ...design.jacks]) {
      assert.ok(point.x >= 0 && point.x <= 100, `${design.title} x=${point.x}`);
      assert.ok(point.y >= 0 && point.y <= 100, `${design.title} y=${point.y}`);
    }
    assert.equal(new Set(design.jacks.map((jack) => jack.id)).size, design.jacks.length);
    if (design.title !== "Marbles") assert.ok(design.jacks.some((jack) => jack.kind === "audio"));
    if (design.title === "Marbles") assert.ok(design.jacks.some((jack) => jack.kind === "cv") && design.jacks.some((jack) => jack.kind === "gate"));
  }
});
