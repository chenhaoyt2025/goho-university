import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const loadCode = app.slice(app.indexOf('async function resolveFirmwareSource('),
  app.indexOf('async function openDfuDevice('));
function fixture(source, overrides = {}) {
  const stages = [];
  const c = vm.createContext({
    AbortController, Uint8Array, setTimeout, clearTimeout,
    dfuModeReady: true, selectedBootloader: source, adminMode: true,
    setDfuStatus: message => stages.push(message),
    loadFirmwareImage: async () => ({ address: 0x08000000, data: new Uint8Array(1) }),
    ...overrides,
  });
  vm.runInContext(loadCode, c);
  return { c, stages };
}
const remote = { kind: 'remote', type: 'dfu-combo', name: 'Combo', url: 'https://example.test/test.hex', catalog: {} };
test('DFU status is visible rather than hidden in the general status bar', () => {
  assert.match(html, /<span class="card-status" id="dfuStatus" role="status">/);
  assert.ok(app.includes('setDfuStatus(`烧录失败：'));
});
test('online combo reports download, verification and reading before touching USB', async () => {
  const { c, stages } = fixture(remote, {
    fetch: async () => ({ ok:true, arrayBuffer: async () => new ArrayBuffer(1) }),
    verifyFirmwareIntegrity: async () => {},
  });
  await c.loadDfuImages();
  assert.deepEqual(stages.map(s => s.slice(2, 4)), ['下载', '校验', '读取']);
});
test('download timeout aborts with no erasure and a local HEX hint', async () => {
  let abort;
  const { c } = fixture(remote, {
    setTimeout: call => { abort = call; return 1; }, clearTimeout: () => {},
    fetch: (_url,{signal}) => new Promise((_,reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('abort'), {name:'AbortError'})))),
  });
  const task = c.loadDfuImages();
  abort();
  await assert.rejects(task, /45 秒，尚未擦除 Flash。可改选本地 HEX/);
});
test('local HEX skips downloading and is read immediately', async () => {
  const { c, stages } = fixture({ kind:'local', name:'test.hex' });
  await c.loadDfuImages();
  assert.deepEqual(stages, ['正在读取固件镜像（尚未擦除 Flash）']);
});
