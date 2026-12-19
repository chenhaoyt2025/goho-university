import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { SPOTYKACH_BOOT, SPOTYKACH_QSPI, spotykachDfuPlan, writeSpotykachDfu } from '../spotykach-dfu.mjs';
import { Target, spotykachEntries } from '../firmware-device-target.mjs';

const internal = { start: 0x08000000, end: 0x08200000, size: 0x20000, erasable: true };
const external = { start: 0x90040000, end: 0x90400000, size: 0x10000, erasable: true };
const stock = spotykachEntries(Target.SPOTYKACH)[0].asset;
const stockBytes = readFileSync(new URL('../assets/spotykach/spotykach_1.4.1.bin', import.meta.url));
const rom = { boot: true, memoryName: '@Internal Flash /0x08000000/16*128Kg',
  segments: [internal], transferSize: 1024, bytes: new Uint8Array(SPOTYKACH_BOOT.sizeBytes) };
new DataView(rom.bytes.buffer).setUint32(4, 0x08001a51, true);
const app = { boot: false, memoryName: SPOTYKACH_QSPI, segments: [external], transferSize: 4096, bytes: stockBytes };

test('stock is exact and can only target four external app sectors', () => {
  assert.equal(stockBytes.length, stock.sizeBytes);
  assert.equal(createHash('sha256').update(stockBytes).digest('hex'), stock.sha256);
  assert.deepEqual(spotykachDfuPlan(app).erase, [0x90040000, 0x90050000, 0x90060000, 0x90070000]);
  assert.deepEqual(spotykachDfuPlan(rom).erase, [0x08000000]);
});

test('wrong transport, malformed maps, oversized and wrong vector are rejected before erase', () => {
  for (const change of [
    { memoryName: rom.memoryName }, { boot: true }, { transferSize: 0 },
    { bytes: new Uint8Array(0x40004) }, { bytes: rom.bytes }, { segments: [] },
    { segments: [{ ...external, erasable: false }] },
    { segments: [{ ...external, size: 0x20000 }] },
  ]) assert.throws(() => spotykachDfuPlan({ ...app, ...change }));
  assert.throws(() => spotykachDfuPlan({ ...rom, bytes: stockBytes }));
  assert.throws(() => spotykachDfuPlan({ ...rom, memoryName: SPOTYKACH_QSPI }));
});

test('DfuSe sequence: bounded erases, address, consecutive blocks, manifestation', async () => {
  const plan = spotykachDfuPlan(app);
  const commands = [], chunks = [];
  await writeSpotykachDfu({ plan, bytes: app.bytes, check() {}, awaitIdle() {}, onStage() {},
    command: async (...args) => commands.push(args),
    download: async (block, chunk) => chunks.push([block, chunk.length]),
  });
  assert.deepEqual(commands, [...plan.erase.map(address => [0x41, address]), [0x21, plan.base], [0x21, plan.base]]);
  assert.deepEqual(chunks.at(0), [2, 4096]);
  assert.deepEqual(chunks.at(-1), [0, 0]);
  assert.equal(chunks.reduce((sum, [, size]) => sum + size, 0), stockBytes.length);
});

test('no subsequent command goes out after transport rejection', async () => {
  const plan = spotykachDfuPlan(app), commands = [];
  await assert.rejects(() => writeSpotykachDfu({ plan, bytes: app.bytes, check() {}, awaitIdle() {}, onStage() {},
    command: async (...args) => commands.push(args), download: async () => { throw Error('device reset'); },
  }), /device reset/);
  assert.deepEqual(commands, [...plan.erase.map(address => [0x41, address]), [0x21, plan.base]]);
});
