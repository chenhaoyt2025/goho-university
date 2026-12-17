import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [html, app, scene, css] = await Promise.all([
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../app.js', import.meta.url), 'utf8'),
  readFile(new URL('../space-scene.js', import.meta.url), 'utf8'),
  readFile(new URL('../styles.css', import.meta.url), 'utf8'),
]);

test('mobile firmware entry, USB sections, administrator gate, XY alpha and startup mute remain explicit', () => {
  assert.match(html, /name="viewport"[^>]*viewport-fit=cover/);
  assert.match(html, /data-tab-target="usb"[^>]*title="USB">[\s\S]*?<span class="dock-tip">USB<\/span>/);
  assert.doesNotMatch(html, /firmware-entry-label/);
  const update = html.indexOf('id="virtualDisk"');
  const audio = html.indexOf('id="usb-audio"');
  const input = html.indexOf('id="audioInputSelect"');
  assert.ok(update >= 0 && update < audio && audio < input);
  for (const id of ['audioRevSlider', 'serialLog', 'lineEnding']) assert.ok(html.includes(id) || app.includes(id));
  assert.match(html, /id="serial"[^>]*hidden/);
  assert.match(html, /class="audio-command-row"/);
  assert.match(css, /\.control-system \.audio-command-row[^\{]*\{ display: none !important/);
  assert.match(app, /if \(!adminMode\) return;[\s\S]{0,100}adminDfuOverlay\.hidden = false/);
  assert.match(app, /adminDfuOverlay\.hidden = true/);
  assert.match(html, /id="dfuButton"/);
  assert.match(app, /globalCompositeOperation = 'destination-out'/);
  assert.match(app, /const boundedWidth = side;\s+const boundedHeight = side;/);
  assert.doesNotMatch(app, /overlapsLive/);
  assert.match(scene, /let liveCodingMuted = true/);
  assert.match(css, /orientation: landscape/);
  assert.match(css, /env\(safe-area-inset-left\)/);
});
