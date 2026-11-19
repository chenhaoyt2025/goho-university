import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { modulePanelControlLayout, modulePanelSvg, PANEL_DESIGNS } from "../module-panels.mjs";

const root = new URL("../", import.meta.url);
const expected = {
  "mutable.plaits": { hp: 12, knobs: 4, jacks: 10, asset: "plaits.png" },
  "mutable.rings": { hp: 14, knobs: 5, jacks: 10, asset: "rings.png" },
  "mutable.clouds": { hp: 18, knobs: 6, jacks: 12, asset: "clouds.png" },
  "mutable.warps": { hp: 10, knobs: 4, jacks: 8, asset: "warps.png" },
};

test("Mutable panel registry preserves HP, original image, and port counts", () => {
  for (const [type, want] of Object.entries(expected)) {
    const design = modulePanelControlLayout(type);
    assert.equal(design.hp, want.hp);
    assert.equal(design.knobs.length, want.knobs);
    assert.equal(design.jacks.length, want.jacks);
    assert.equal(design.asset, want.asset);
    assert.ok(existsSync(fileURLToPath(new URL(`assets/mutable-panels/${want.asset}`, root))));
    assert.ok(existsSync(fileURLToPath(new URL(`assets/mutable-panels/source/${want.asset.replace(".png", type.endsWith("plaits") ? "_v50.ai" : ".ai")}`, root))));
    const svg = modulePanelSvg(type, "test-panel");
    assert.match(svg, /<svg class="mutable-panel-art"/);
    assert.match(svg, new RegExp(`assets/mutable-panels/${want.asset}\\?v=goho-web-online-010`));
    assert.match(svg, /viewBox="0 0 \d+ 2530"/);
  }
});

test("Mutable panel overlays stay within the faceplate and audio ports remain distinct", () => {
  for (const design of Object.values(PANEL_DESIGNS)) {
    for (const point of [...design.screws, ...design.knobs, ...design.staticKnobs, ...design.buttons, ...design.indicators, ...design.jacks]) {
      assert.ok(point.x >= 0 && point.x <= 100, `${design.title} x=${point.x}`);
      assert.ok(point.y >= 0 && point.y <= 100, `${design.title} y=${point.y}`);
    }
    assert.equal(new Set(design.jacks.map((jack) => jack.id)).size, design.jacks.length);
    assert.ok(design.jacks.some((jack) => jack.kind === "audio"));
  }
});
