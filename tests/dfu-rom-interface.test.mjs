import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { resolveRomFlashInterface } from '../dfu-rom-interface.mjs';
import { validateBennuComboDfu } from '../firmware-catalog.mjs';

const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const parse = vm.runInNewContext('(' + app.slice(app.indexOf('function parseMemoryDescriptor('), app.indexOf('function sectorStart(')).trim() + ')');
const flash = '@Internal Flash   /0x08000000/16*128Kg';
const options = '@Option Bytes   /0x5200201C/01*128 e';
const combo = { address: 0x08000000, data: new Uint8Array(481976) };
function accepts(name) {
  try {
    if (!name.startsWith('@Internal Flash')) return false;
    validateBennuComboDfu(combo, 2, parse(name));
    return true;
  } catch { return false; }
}
function fake({ name = flash, exposed = false, truncate = false } = {}) {
  const configuration = { configurationValue: 1 };
  const matches = [1, 0].map(n => ({ configuration, intf: {interfaceNumber: 0},
    alternate: {alternateSetting: n, interfaceName: exposed ? (n ? options : name) : null} }));
  const config = Buffer.from([9,2,27,0,1,1,0,0x80,50, 9,4,0,1,0,0xfe,1,2,5, 9,4,0,0,0,0xfe,1,2,4]);
  const str = s => { const u = Buffer.from(s,'utf16le'); return Buffer.concat([Buffer.from([u.length+2,3]),u]); };
  const calls = [];
  const device = {
    configurations: [configuration],
    async controlTransferIn(setup, length) {
      calls.push(setup);
      assert.equal(setup.request, 6);
      assert.equal(setup.requestType, 'standard');
      const descriptor = {512: config, 768: Buffer.from([4,3,9,4]), 772:str(name), 773:str(options)}[setup.value];
      const b = descriptor.subarray(0, truncate && setup.value === 512 && length > 9 ? 12 : length);
      return { status:'ok', data:new DataView(b.buffer,b.byteOffset,b.length) };
    },
  };
  return { device, matches, calls };
}
test('uses verified browser-exposed internal Flash instead of first alternate', async () => {
  const f = fake({ exposed:true });
  const selected = await resolveRomFlashInterface(f.device,f.matches,accepts);
  assert.equal(selected.alternate.alternateSetting,0);
  assert.equal(f.calls.length,0);
});
test('falls back to real USB iInterface, despite hidden names and reversed alternate order', async () => {
  const f = fake();
  const selected = await resolveRomFlashInterface(f.device,f.matches,accepts);
  assert.equal(selected.alternate.alternateSetting,0);
  assert.equal(selected.memoryName,flash);
  assert.ok(f.calls.length > 0);
});
test('wrong sector size or truncated descriptors never fall back to a guessed layout', async () => {
  for (const f of [fake({name:'@Internal Flash /0x08000000/16*64Kg'}), fake({truncate:true})]) {
    await assert.rejects(resolveRomFlashInterface(f.device,f.matches,accepts));
  }
});
