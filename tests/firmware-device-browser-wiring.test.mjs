import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as deviceTarget from '../firmware-device-target.mjs';
import { GOHO_STANDALONE_DFU, adminDfuComboEntries } from '../firmware-catalog.mjs';

const js = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const section = (start, end) => {
  const from = js.indexOf(start), to = js.indexOf(end, from + 1);
  assert.ok(from >= 0 && to > from, 'app entry missing: ' + start);
  return js.slice(from, to);
};
const browserFunctions = [
  section('function currentFirmwareTarget()', 'function manifestFileUrl('),
  section('function updateFirmwareSourceUi()', 'function sortFirmwareEntriesNewestFirst('),
  section('function renderBootloaderVersionMenu()', 'async function flashSpotykach('),
  section('function applyFirmwareDevice(', 'async function refreshSerialDevices('),
].join('\n');
class Node {
  constructor(tag = 'span') {
    this.tag = tag;
    this.hidden = false;
    this.disabled = false;
    this.children = [];
    this.dataset = {};
    this.events = Object.create(null);
    this.classList = { toggle() {} };
  }
  setAttribute() {}
  closest() { return null; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = [...items]; }
  addEventListener(name, fn) { this.events[name] = fn; }
  get text() { return [this.textContent, ...this.children.map(c => c.text)].filter(Boolean).join(' | '); }
}

const configs = [{
  configurationValue: 1, interfaces: [{ interfaceNumber: 0, alternates: [{
    alternateSetting: 0, interfaceClass: 0xfe, interfaceSubclass: 1, interfaceProtocol: 2,
  }] }],
}];
const devices = {
  rom: { vendorId: 0x0483, productId: 0xdf11, productName: 'DFU in FS Mode', configurations: configs },
  daisy: { vendorId: 0x0483, productId: 0xdf11, manufacturerName: 'Electrosmith', productName: 'Daisy Bootloader', configurations: configs },
  goho: { vendorId: 0x0483, productId: 0x5740, productName: 'GOHO bootloader' },
};
function harness(asset = null) {
  const nodeIds = [
    'dfuTitle','gohoDfuChoices','gohoBootloaderButton','bootloaderLocalButton','bootloaderFile',
    'dfuButton','firmwareUsbScan','gohoDfuConfirmLabel','gohoDfuConfirm','bootloaderVersionMenu',
    'firmwareCascadeButton','firmwareLocalButton','firmwareFile','virtualDiskFile','firmwareCascade',
    'virtualDiskDropZone','flashButton','firmwareName','gohoRegularDiskActions',
    'spotykachXUpdateActions','dfuSpotykachActions','spotykachRomActions','spotykachRomConfirm','spotykachBootButton',
  ];
  const nodes = Object.fromEntries(nodeIds.map(id => [id, new Node()]));
  const ctx = vm.createContext({
    ...nodes, ...deviceTarget, GOHO_STANDALONE_DFU, adminDfuComboEntries,
    spotykachRomConfirmed: false, flashSpotykach() {},
    adminMode: true, virtualDiskBusy: false, virtualDiskSourceLoading: false, virtualDiskReady: false,
    virtualDiskUpdatePending: false, verifiedGohoVolume: false, flashing: false, dfuModeReady: false,
    diskFirmwareGroups: [], firmwareCatalog: { spotykachX: asset }, firmwareTarget: deviceTarget.Target.NONE,
    gohoDfuBoardConfirmed: false, spotykachBoardConfirmed: false, selectedBootloader: undefined,
    selectedUsbDevice: undefined, renderedTargetPanel: '', lastChosenBootloaderLabel: '',
    document: { createElement: tag => new Node(tag) },
    setDfuStatus() {}, updateStatusBar() {}, closeFirmwareCascadeMenu() {},
    catalogSource: entry => ({ type: entry.type, name: entry.name }),
  });
  vm.runInContext(browserFunctions, ctx);
  function connect(device) { ctx.applyFirmwareDevice(deviceTarget.selectFirmwareDevice([device])); }
  return { ctx, nodes, connect };
}

test('real app menu code requires explicit board check and resets when USB object changes', () => {
  const { ctx, nodes, connect } = harness();
  connect(devices.rom);
  assert.equal(nodes.bootloaderVersionMenu.children.length, 2);
  nodes.bootloaderVersionMenu.children[1].events.click();
  assert.equal(ctx.selectedBootloader.type, 'dfu-combo');
  assert.equal(nodes.flashButton.disabled, true);
  ctx.gohoDfuBoardConfirmed = true;
  ctx.updateFirmwareSourceUi();
  assert.equal(nodes.flashButton.disabled, false);
  connect({ ...devices.rom });
  assert.equal(nodes.flashButton.disabled, true);
  assert.equal(ctx.gohoDfuBoardConfirmed, false);
  assert.equal(ctx.selectedBootloader, undefined);
});

test('GOHO bootloader menu is visible but cannot write on the MSC transport', () => {
  const { ctx, nodes, connect } = harness();
  connect(devices.goho);
  assert.equal(nodes.bootloaderVersionMenu.children.length, 2);
  nodes.bootloaderVersionMenu.children[0].events.click();
  assert.equal(ctx.selectedBootloader.type, 'bootloader');
  assert.equal(nodes.gohoDfuConfirmLabel.hidden, true);
  assert.equal(nodes.flashButton.disabled, true);
});

test('real app shows only Spotykach choices after explicitly confirming generic Daisy', () => {
  const { nodes, connect } = harness();
  connect(devices.daisy);
  assert.match(nodes.dfuSpotykachActions.text, /通用 Daisy Bootloader/);
  assert.equal(nodes.gohoRegularDiskActions.hidden, true);
  assert.equal(nodes.gohoDfuChoices.hidden, true);
  nodes.dfuSpotykachActions.children.find(item => item.tag === 'button').events.click();
  assert.match(nodes.dfuSpotykachActions.text, /Spotykach 原版 · v1.4.1/);
  assert.match(nodes.dfuSpotykachActions.text, /Spotykach X/);
  assert.deepEqual(nodes.dfuSpotykachActions.children.filter(item => item.tag === 'button').map(item => item.disabled), [false, true]);
  assert.equal(nodes.flashButton.hidden, true);
  assert.equal(nodes.bootloaderVersionMenu.children.length, 0);
});

test('vetted published X activates a distinct direct write, not the GOHO flasher', () => {
  const { nodes, connect } = harness({
    file: 'spotykach-x/SpotykachX-verified.bin', version: '2026-09-03', sizeBytes: 231732,
    sha256: 'ce840d11fc58e34caaa7c93f30ae82fe5c06d5b3f34e69160c82a103bfb18f8b',
  });
  connect(devices.daisy);
  nodes.dfuSpotykachActions.children.find(item => item.tag === 'button').events.click();
  assert.match(nodes.dfuSpotykachActions.text, /烧录 Spotykach X · 2026-09-03/);
  assert.equal(nodes.dfuSpotykachActions.children.find(item => item.tag === 'button').disabled, false);
  assert.equal(nodes.dfuSpotykachActions.children.filter(item => item.tag === 'button').length, 2);
  assert.equal(nodes.dfuSpotykachActions.children.at(-1).children[0].href, 'https://synthux.academy/firmware');
  assert.equal(nodes.flashButton.hidden, true);
  assert.equal(nodes.flashButton.disabled, true);
});

test('Spotykach V2 write requires admin, STM32 ROM and a distinct explicit confirmation', () => {
  const { ctx, nodes, connect } = harness();
  connect(devices.rom);
  assert.equal(nodes.spotykachRomActions.hidden, false);
  assert.equal(nodes.spotykachBootButton.disabled, true);
  ctx.spotykachRomConfirmed = true;
  ctx.updateFirmwareSourceUi();
  assert.equal(nodes.spotykachBootButton.disabled, false);
  ctx.gohoDfuBoardConfirmed = true;
  ctx.updateFirmwareSourceUi();
  assert.equal(nodes.spotykachBootButton.disabled, true);
  ctx.gohoDfuBoardConfirmed = false;
  ctx.adminMode = false;
  ctx.updateFirmwareSourceUi();
  assert.equal(nodes.spotykachRomActions.hidden, true);
  assert.equal(nodes.spotykachBootButton.disabled, true);
  ctx.adminMode = true;
  connect(devices.daisy);
  assert.equal(nodes.spotykachRomActions.hidden, true);
  assert.equal(nodes.spotykachRomConfirm.checked, false);
});
