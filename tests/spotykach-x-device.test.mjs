import test from 'node:test';
import assert from 'node:assert/strict';
import { isSpotykachXRuntime, selectSpotykachX, watchSpotykachX } from '../spotykach-x-device.mjs';
const x = { vendorId: 0x483, productId: 0x5740, manufacturerName: 'Synthux', productName: 'SpotykachX' };

test('only the exact permitted USB runtime is X; original and shared IDs are not', () => {
  assert.equal(isSpotykachXRuntime(x), true);
  for (const d of [{ ...x, productName: 'Spotykach' }, { ...x, productName: 'GOHO bootloader' },
    { ...x, manufacturerName: 'GOHO_v1' }, { ...x, productName: undefined },
    { ...x, vendorId: 0x1234 }, { ...x, productId: 0x1234 }]) {
    assert.equal(isSpotykachXRuntime(d), false);
  }
  assert.equal(selectSpotykachX([x, { ...x }]), null);
});

test('permitted scan selects the X-only panel, restores GOHO panel on unplug or error', async () => {
  const usb = new EventTarget();
  let devices = [], reject = false;
  usb.getDevices = async () => { if (reject) throw Error(); return devices; };
  const normal = { hidden: false }, panel = { hidden: true };
  let dismisses = 0;
  const stop = watchSpotykachX({usb, normal, panel, dismissMenu: () => ++dismisses});
  const tick = () => new Promise(resolve => setImmediate(resolve));
  await tick();
  assert.equal(panel.hidden, true);
  devices = [x]; usb.dispatchEvent(new Event('connect')); await tick();
  assert.deepEqual([normal.hidden, panel.hidden, dismisses], [true, false, 1]);
  reject = true; usb.dispatchEvent(new Event('disconnect')); await tick();
  assert.deepEqual([normal.hidden, panel.hidden], [false, true]);
  stop();
});

test('production takes the single guarded catalog path instead of a second X DOM watcher', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(html, /id="spotykachXUpdateActions" hidden/);
  assert.doesNotMatch(html, /<script[^>]*spotykach-x-device/);
  assert.match(app, /spotykachEntries\(Target\.SPOTYKACH, firmwareCatalog\.spotykachX, firmwareCatalog\.spotykachXUsbAudioBeta\)/);
});
