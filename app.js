const dfuButton = document.querySelector('#dfuButton');
const flashButton = document.querySelector('#flashButton');
const flashProgress = document.querySelector('#flashProgress');
const dfuStatus = document.querySelector('#dfuStatus');
const firmwareFile = document.querySelector('#firmwareFile');
const firmwareName = document.querySelector('#firmwareName');
const bootloaderFile = document.querySelector('#bootloaderFile');
const bootloaderCatalogSelect = document.querySelector('#bootloaderCatalogSelect');
const firmwareCatalogSelect = document.querySelector('#firmwareCatalogSelect');
const firmwareCatalogStatus = document.querySelector('#firmwareCatalogStatus');
const serialButton = document.querySelector('#serialButton');
const serialStatus = document.querySelector('#serialStatus');
const monitorPanel = document.querySelector('#monitorPanel');
const monitorState = document.querySelector('#monitorState');
const startMonitor = document.querySelector('#startMonitor');
const stopMonitor = document.querySelector('#stopMonitor');
const receiveFormat = document.querySelector('#receiveFormat');
const serialLog = document.querySelector('#serialLog');
const clearLog = document.querySelector('#clearLog');
const sendForm = document.querySelector('#sendForm');
const sendFormat = document.querySelector('#sendFormat');
const lineEnding = document.querySelector('#lineEnding');
const sendInput = document.querySelector('#sendInput');
const baudRate = document.querySelector('#baudRate');
const virtualDiskButton = document.querySelector('#virtualDiskButton');
const virtualDiskFile = document.querySelector('#virtualDiskFile');
const virtualDiskDropZone = document.querySelector('#virtualDiskDropZone');
const virtualDiskProgress = document.querySelector('#virtualDiskProgress');
const virtualDiskFileName = document.querySelector('#virtualDiskFileName');
const virtualDiskStatus = document.querySelector('#virtualDiskStatus');
const enterVirtualDiskButton = document.querySelector('#enterVirtualDiskButton');
const audioRefreshButton = document.querySelector('#audioRefreshButton');
const audioInputSelect = document.querySelector('#audioInputSelect');
const audioOutputSelect = document.querySelector('#audioOutputSelect');
const audioChannelSummary = document.querySelector('#audioChannelSummary');
const audioMonoChannelSelect = document.querySelector('#audioMonoChannelSelect');
const audioStereoChannelSelect = document.querySelector('#audioStereoChannelSelect');
const audioMuteButton = document.querySelector('#audioMuteButton');
const audioVolume = document.querySelector('#audioVolume');
const audioVolumeValue = document.querySelector('#audioVolumeValue');
const audioModeButtons = Array.from(document.querySelectorAll('[data-audio-command]'));
const audioRevSlider = document.querySelector('#audioRevSlider');
const audioRevValue = document.querySelector('#audioRevValue');
const audioStatus = document.querySelector('#audioStatus');
const bleMidiConnectButton = document.querySelector('#bleMidiConnectButton');
const bleMidiDisconnectButton = document.querySelector('#bleMidiDisconnectButton');
const bleMidiDeviceName = document.querySelector('#bleMidiDeviceName');
const espWifiScanButton = document.querySelector('#espWifiScanButton');
const espWifiNetworkSelect = document.querySelector('#espWifiNetworkSelect');
const espWifiPassword = document.querySelector('#espWifiPassword');
const espWifiSaveButton = document.querySelector('#espWifiSaveButton');
const espWifiStatus = document.querySelector('#espWifiStatus');
const linkNetworkState = document.querySelector('#linkNetworkState');
const linkPeerCount = document.querySelector('#linkPeerCount');
const linkPlayState = document.querySelector('#linkPlayState');
const linkEnableButton = document.querySelector('#linkEnableButton');
const linkTempoValue = document.querySelector('#linkTempoValue');
const linkPlayButton = document.querySelector('#linkPlayButton');
const linkStopButton = document.querySelector('#linkStopButton');
const linkMetronomeButton = document.querySelector('#linkMetronomeButton');
const linkTempoSlider = document.querySelector('#linkTempoSlider');
const linkTempoSliderValue = document.querySelector('#linkTempoSliderValue');
const linkBeatGrid = document.querySelector('#linkBeatGrid');
const bleLinkStatus = document.querySelector('#bleLinkStatus');
const tabButtons = Array.from(document.querySelectorAll('[data-tab-target]'));
const tabPanels = Array.from(document.querySelectorAll('[data-tab-panel]'));
const worldTabs = Object.freeze({
  tools: 'update',
  eurorack: 'update',
  satellite: 'update',
  fx: 'usb',
  vst: 'usb',
  max: 'ble',
  macos: 'ble',
  neutron: 'ble',
});

function activateTab(name) {
  const target = tabButtons.some((button) => button.dataset.tabTarget === name) ? name : 'update';
  tabButtons.forEach((button) => {
    const active = button.dataset.tabTarget === target;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });
  tabPanels.forEach((panel) => {
    const active = panel.dataset.tabPanel === target;
    panel.classList.toggle('is-active', active);
    panel.hidden = !active;
  });
  document.body.dataset.activeTab = target;
}

tabButtons.forEach((button) => {
  button.addEventListener('click', () => activateTab(button.dataset.tabTarget));
});
activateTab('update');

const DFU = {
  DNLOAD: 0x01,
  GETSTATUS: 0x03,
  CLRSTATUS: 0x04,
  ABORT: 0x06,
  SET_ADDRESS: 0x21,
  ERASE_SECTOR: 0x41,
  STATE_IDLE: 2,
  STATE_DNLOAD_SYNC: 3,
  STATE_DNBUSY: 4,
  STATE_DNLOAD_IDLE: 5,
  STATE_MANIFEST: 7,
  STATE_MANIFEST_WAIT_RESET: 8,
  STATE_ERROR: 10,
};
const DEFAULT_DFU_TRANSFER_SIZE = 1024;
const STM32_FLASH_START = 0x08000000;
const STM32_H7_SECTOR_SIZE = 128 * 1024;
const VIRTUAL_DISK_VOLUME_NAME = 'GOHO UPDATE';
const VIRTUAL_DISK_COMMAND = 'XXX';
const GOHO_USB_VENDOR_ID = 0x0483;
const GOHO_USB_PRODUCT_ID = 0x4011;
const VIRTUAL_DISK_FIRMWARE_NAME = 'UPDATE.BIN';
// bootloader_no_wav: 1024 sectors - 11 FAT/root sectors - 1 README cluster.
const VIRTUAL_DISK_MAX_FIRMWARE_BYTES = (1024 - 11 - 1) * 512;
const VIRTUAL_DISK_POLL_INTERVAL_MS = 600;
const VIRTUAL_DISK_POLL_TIMEOUT_MS = 45000;
const VIRTUAL_DISK_MOUNT_TIMEOUT_MS = 20000;
const VIRTUAL_DISK_HANDLE_DB = 'goho-university-device-handles';
const VIRTUAL_DISK_HANDLE_STORE = 'handles';
const VIRTUAL_DISK_HANDLE_KEY = 'goho-update-root';
const BLE_MIDI_SERVICE_UUID = '03b80e5a-ede8-4b33-a751-6ce34ec4c700';
const BLE_MIDI_CHARACTERISTIC_UUID = '7772e5db-3868-4112-a1a9-f2669d106bf3';
const LINK_BRIDGE_SERVICE_UUID = '9c5d3f2a-0d8e-4a0f-9a5d-4f7e9b0c22a0';
const LINK_BRIDGE_CHARACTERISTIC_UUID = '9c5d3f2a-0d8e-4a0f-9a5d-4f7e9b0c22a1';
const LINK_BRIDGE_STATUS_MAGIC = 0xa1;
const LINK_TEMPO_MIN = 30;
const LINK_TEMPO_MAX = 300;
const FIRMWARE_MANIFEST_URL = 'https://raw.githubusercontent.com/chenhaoyt2025/GOHO-firmware/main/firmware-manifest.json';
const FIRMWARE_RAW_BASE_URL = 'https://raw.githubusercontent.com/chenhaoyt2025/GOHO-firmware/main/';

let usbDevices = [];
let selectedUsbDevice;
let selectedFirmware;
let selectedBootloader;
let firmwareCatalog = { bootloaders: [], firmwares: [] };
let serialPort;
let serialWriter;
let serialReader;
let monitorRunning = false;
let receivedChunks = [];
let flashing = false;
let virtualDiskHandle;
let virtualDiskBusy = false;
let virtualDiskPollToken = 0;
let virtualDiskReady = false;
let pendingVirtualDiskFile;
let audioInputDevices = [];
let audioOutputDevices = [];
let audioChannelInfo = new Map();
let audioProbeToken = 0;
let audioRevSendTimer;
let audioSourceMode = 'OFF';
let audioStream;
let audioContext;
let audioSource;
let audioSplitter;
let audioMerger;
let audioGain;
let audioMuted = false;
let audioRoutingToken = 0;
let bleMidiDevice;
let bleMidiServer;
let bleMidiCharacteristic;
let linkBridgeCharacteristic;
let linkBridgeDiscoveryError = '';
let linkTempo = 120;
let linkPlaying = false;
let linkMetronomeEnabled = false;
let linkBeatIndex = 0;
let linkBeatTimer;
let linkAudioContext;
let linkLastClockTime = 0;
let linkClockPulses = 0;
let linkClockIntervals = [];
let bleMidiClockTimer;
let bleMidiClockToken = 0;
let bleMidiClockRunning = false;
let bleMidiClockNextDue = 0;
let bleMidiClockPulseCount = 0;
let bleMidiClockWriteChain = Promise.resolve();
let linkBridgeBeatTimer;
let linkBridgeClock = { beat: 0, tempo: 120, receivedAt: 0, playing: false };
let linkTempoSendTimer;
let linkTempoSendInFlight = false;
let linkTempoSendPending = false;
let linkDeviceState = { enabled: false, wifi: false, playing: false, peers: 0, tempo: 120, phase: 0 };
let espWifiState = { configured: false, started: false, connected: false, ssid: '', ip: '' };
let espWifiNetworks = [];
let espWifiScanExpected = 0;
let linkLastDeviceBeat = -1;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function browserMessage(apiName) {
  return `${apiName} 需要在支持该 API 的 Chromium 浏览器中，并通过 HTTPS 或 localhost 打开。`;
}

function deviceName(device) {
  return device.productName || `USB ${device.vendorId.toString(16).padStart(4, '0')}:${device.productId.toString(16).padStart(4, '0')}`;
}

function portName(port) {
  const info = port.getInfo();
  const vendor = info.usbVendorId?.toString(16).padStart(4, '0');
  const product = info.usbProductId?.toString(16).padStart(4, '0');
  return vendor && product ? `CDC ${vendor}:${product}` : '系统串口';
}

function updateFlashButton() {
  flashButton.disabled = flashing || !(selectedUsbDevice && selectedFirmware);
}

function manifestFileUrl(file) {
  if (!file) return '';
  try {
    const url = new URL(file, FIRMWARE_RAW_BASE_URL);
    const githubBlob = url.hostname === 'github.com'
      ? url.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/)
      : null;
    if (githubBlob) {
      return `https://raw.githubusercontent.com/${githubBlob[1]}/${githubBlob[2]}/${githubBlob[3]}/${githubBlob[4]}`;
    }
    return url.href;
  } catch { return ''; }
}

function parseFlashAddress(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const text = String(value).trim();
  const address = /^0x/i.test(text) ? Number.parseInt(text, 16) : Number(text);
  if (!Number.isInteger(address) || address < 0) throw new Error(`无效 Flash 地址：${value}`);
  return address;
}

function catalogLabel(entry) {
  const name = entry.name || entry.id || '未命名固件';
  return entry.version ? `${name} · ${entry.version}` : name;
}

function catalogSource(entry, kind) {
  return {
    kind: 'remote',
    catalog: entry,
    type: kind === 'bootloader' ? 'bootloader' : (entry.type || 'application'),
    format: String(entry.format || '').toLowerCase() === 'hex' || /\.hex$/i.test(entry.file || '') ? 'hex' : 'bin',
    name: catalogLabel(entry),
    url: manifestFileUrl(entry.file),
    flashAddress: entry.flashAddress,
  };
}

function localSource(file, kind) {
  if (!file) return undefined;
  const lowerName = file.name.toLowerCase();
  return {
    kind: 'local',
    file,
    type: kind === 'bootloader' ? 'bootloader' : (lowerName.endsWith('.hex') ? 'application' : 'combo'),
    format: lowerName.endsWith('.hex') ? 'hex' : 'bin',
    name: file.name,
    flashAddress: kind === 'bootloader' ? STM32_FLASH_START : undefined,
  };
}

function manifestId(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const text = String(value).trim();
  return /^0x/i.test(text) ? Number.parseInt(text, 16) : Number(text);
}

function suggestFirmwareForDevice(device) {
  if (selectedFirmware || !device || !firmwareCatalog.firmwares.length) return;
  const info = `${device.manufacturerName || ''} ${device.productName || ''}`.trim().toLowerCase();
  const matches = firmwareCatalog.firmwares.filter((entry) => {
    const vendorMatches = entry.vendorId === undefined || manifestId(entry.vendorId) === device.vendorId;
    const productMatches = entry.productId === undefined || manifestId(entry.productId) === device.productId;
    const nameRule = entry.nameContains || entry.productNameContains || entry.device;
    const nameMatches = !nameRule || info.includes(String(nameRule).toLowerCase());
    return vendorMatches && productMatches && nameMatches;
  });
  if (matches.length === 1) {
    const index = firmwareCatalog.firmwares.indexOf(matches[0]);
    firmwareCatalogSelect.value = String(index);
    selectedFirmware = catalogSource(matches[0], 'firmware');
    if (selectedFirmware.type === 'combo') selectedBootloader = undefined;
    dfuStatus.textContent = `已匹配：${selectedFirmware.name}`;
    updateFirmwareSourceUi();
  } else if (matches.length > 1) {
    dfuStatus.textContent = `检测到 ${matches.length} 个匹配固件，请从列表选择`;
  }
}

function updateFirmwareSourceUi() {
  const combo = selectedFirmware?.type === 'combo';
  bootloaderCatalogSelect.disabled = combo;
  bootloaderFile.disabled = combo;
  bootloaderCatalogSelect.closest('.firmware-source-row')?.classList.toggle('is-disabled', combo);
  const bootName = selectedBootloader?.name || '未使用 Bootloader';
  const appName = selectedFirmware?.name || '未选择固件';
  firmwareName.textContent = combo
    ? `${appName} · Combo`
    : `${bootName} + ${appName}`;
  updateFlashButton();
}

function renderFirmwareCatalog() {
  bootloaderCatalogSelect.replaceChildren(new Option('不使用 Bootloader', ''));
  firmwareCatalogSelect.replaceChildren(new Option('选择在线固件…', ''));
  firmwareCatalog.bootloaders.forEach((entry, index) => {
    bootloaderCatalogSelect.append(new Option(catalogLabel(entry), String(index)));
  });
  firmwareCatalog.firmwares.forEach((entry, index) => {
    firmwareCatalogSelect.append(new Option(catalogLabel(entry), String(index)));
  });
  const defaultIndex = firmwareCatalog.bootloaders.findIndex((entry) => entry.default);
  if (defaultIndex >= 0) {
    bootloaderCatalogSelect.value = String(defaultIndex);
    selectedBootloader = catalogSource(firmwareCatalog.bootloaders[defaultIndex], 'bootloader');
  }
  firmwareCatalogStatus.textContent = `${firmwareCatalog.firmwares.length} 个在线固件`;
  updateFirmwareSourceUi();
}

async function loadFirmwareCatalog() {
  try {
    const response = await fetch(`${FIRMWARE_MANIFEST_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const manifest = await response.json();
    firmwareCatalog = {
      bootloaders: Array.isArray(manifest.bootloaders) ? manifest.bootloaders : [],
      firmwares: Array.isArray(manifest.firmwares) ? manifest.firmwares : [],
    };
    renderFirmwareCatalog();
  } catch (error) {
    firmwareCatalogStatus.textContent = '在线列表不可用';
    firmwareCatalogSelect.replaceChildren(new Option('在线列表不可用', ''));
    firmwareCatalogSelect.disabled = true;
    bootloaderCatalogSelect.replaceChildren(new Option('在线 Bootloader 不可用', ''));
    bootloaderCatalogSelect.disabled = true;
    dfuStatus.textContent = `在线固件列表：${error.message || error}；仍可使用本地文件`;
  }
}

bootloaderCatalogSelect.addEventListener('change', () => {
  const entry = firmwareCatalog.bootloaders[Number(bootloaderCatalogSelect.value)];
  selectedBootloader = entry ? catalogSource(entry, 'bootloader') : undefined;
  updateFirmwareSourceUi();
});

firmwareCatalogSelect.addEventListener('change', () => {
  const entry = firmwareCatalog.firmwares[Number(firmwareCatalogSelect.value)];
  selectedFirmware = entry ? catalogSource(entry, 'firmware') : undefined;
  if (selectedFirmware?.type === 'combo') {
    selectedBootloader = undefined;
  } else if (selectedFirmware && !selectedBootloader) {
    const defaultEntry = firmwareCatalog.bootloaders.find((bootloader) => bootloader.default) || firmwareCatalog.bootloaders[0];
    selectedBootloader = defaultEntry ? catalogSource(defaultEntry, 'bootloader') : undefined;
    if (defaultEntry) bootloaderCatalogSelect.value = String(firmwareCatalog.bootloaders.indexOf(defaultEntry));
  }
  dfuStatus.textContent = selectedFirmware ? `已选择：${selectedFirmware.name}` : '等待固件';
  updateFirmwareSourceUi();
});

function refreshLog() {
  if (!receivedChunks.length) {
    serialLog.textContent = '等待串口数据…';
    return;
  }
  serialLog.textContent = receivedChunks.map(({ time, direction, bytes, message }) => {
    if (message) return `[${time}] ${message}`;
    const rendered = receiveFormat.value === 'hex'
      ? Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ')
      : new TextDecoder().decode(bytes);
    return `[${time}] ${direction} ${rendered}`;
  }).join('\n');
  serialLog.scrollTop = serialLog.scrollHeight;
}

function addMessage(message) {
  receivedChunks.push({ time: new Date().toLocaleTimeString(), message });
  refreshLog();
}

function addBytes(direction, bytes) {
  receivedChunks.push({
    time: new Date().toLocaleTimeString(),
    direction,
    bytes: new Uint8Array(bytes),
  });
  refreshLog();
}

async function refreshUsbDevices() {
  if (!('usb' in navigator)) return;
  usbDevices = await navigator.usb.getDevices();
  if (selectedUsbDevice && !usbDevices.includes(selectedUsbDevice)) selectedUsbDevice = undefined;
  updateFlashButton();
}

async function refreshSerialDevices() {
  if (!('serial' in navigator)) return;
  await navigator.serial.getPorts();
}

firmwareFile.addEventListener('change', () => {
  const file = firmwareFile.files?.[0];
  firmwareFile.value = '';
  const lowerName = file?.name.toLowerCase() || '';
  if (file && !lowerName.endsWith('.bin') && !lowerName.endsWith('.hex')) {
    selectedFirmware = undefined;
    firmwareName.textContent = '只支持 BIN 或 HEX 文件';
    dfuStatus.textContent = '请选择 .bin 或 .hex 固件';
    updateFlashButton();
    return;
  }
  if (!file) return;
  selectedFirmware = localSource(file, 'firmware');
  if (selectedFirmware.type === 'combo') selectedBootloader = undefined;
  firmwareCatalogSelect.value = '';
  dfuStatus.textContent = `已选择：${file.name}`;
  updateFirmwareSourceUi();
});

bootloaderFile.addEventListener('change', () => {
  const file = bootloaderFile.files?.[0];
  bootloaderFile.value = '';
  const lowerName = file?.name.toLowerCase() || '';
  if (file && !lowerName.endsWith('.bin') && !lowerName.endsWith('.hex')) {
    dfuStatus.textContent = 'Bootloader 只支持 .bin 或 .hex';
    return;
  }
  if (!file) return;
  selectedBootloader = localSource(file, 'bootloader');
  bootloaderCatalogSelect.value = '';
  dfuStatus.textContent = `已选择 Bootloader：${file.name}`;
  updateFirmwareSourceUi();
});

void loadFirmwareCatalog();


dfuButton.addEventListener('click', async () => {
  if (!('usb' in navigator)) {
    dfuStatus.textContent = browserMessage('WebUSB');
    return;
  }
  try {
    selectedUsbDevice = await navigator.usb.requestDevice({ filters: [] });
    await refreshUsbDevices();
    suggestFirmwareForDevice(selectedUsbDevice);
    if (!selectedFirmware) dfuStatus.textContent = `已选择：${deviceName(selectedUsbDevice)}，请从列表或本地选择`;
    updateFlashButton();
  } catch (error) {
    if (error.name !== 'NotFoundError') dfuStatus.textContent = `连接失败：${error.message}`;
  }
});

function parseIntelHex(text) {
  const records = [];
  let upperAddress = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (!line.startsWith(':')) throw new Error('HEX 文件格式错误');
    const bytes = Uint8Array.from(line.slice(1).match(/../g) || [], (pair) => Number.parseInt(pair, 16));
    const length = bytes[0];
    const address = (bytes[1] << 8) | bytes[2];
    const type = bytes[3];
    if (bytes.length < length + 5) throw new Error('HEX 文件记录长度错误');
    if (type === 0x00) records.push({ address: upperAddress + address, data: bytes.slice(4, 4 + length) });
    if (type === 0x01) break;
    if (type === 0x04) upperAddress = ((bytes[4] << 8) | bytes[5]) << 16;
  }
  if (!records.length) throw new Error('HEX 文件没有固件数据');
  const start = Math.min(...records.map((record) => record.address));
  const end = Math.max(...records.map((record) => record.address + record.data.length));
  const image = new Uint8Array(end - start).fill(0xff);
  for (const record of records) image.set(record.data, record.address - start);
  return { data: image, address: start };
}

async function loadFirmwareImage(source) {
  const file = source?.file || source;
  const name = source?.name || file?.name || '';
  const bytes = new Uint8Array(source?.bytes || await file.arrayBuffer());
  if (String(source?.format || name).toLowerCase().endsWith('hex')) {
    return parseIntelHex(new TextDecoder().decode(bytes));
  }
  const defaultAddress = source?.type === 'application'
    ? undefined
    : STM32_FLASH_START;
  const address = parseFlashAddress(source?.flashAddress, defaultAddress);
  if (address === undefined) {
    throw new Error(`${name} 是 application BIN，但没有 flashAddress；请使用 HEX 或在固件清单中填写地址`);
  }
  return { data: bytes, address };
}

async function resolveFirmwareSource(source) {
  if (!source?.url) {
    if (source?.kind === 'remote') throw new Error(`${source.name} 没有 file 路径`);
    return source;
  }
  const response = await fetch(source.url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${source.name} 下载失败：HTTP ${response.status}`);
  return { ...source, bytes: new Uint8Array(await response.arrayBuffer()) };
}

async function loadDfuImages() {
  if (!selectedFirmware) throw new Error('请先选择固件');
  const sources = selectedFirmware.type === 'combo'
    ? [selectedFirmware]
    : [selectedBootloader, selectedFirmware].filter(Boolean);
  return Promise.all(sources.map(async (source) => ({
    source,
    ...(await loadFirmwareImage(await resolveFirmwareSource(source))),
  })));
}

function findDfuInterface(device) {
  const matches = [];
  for (const configuration of device.configurations) {
    for (const intf of configuration.interfaces) {
      for (const alternate of intf.alternates) {
        if (alternate.interfaceClass === 0xfe && alternate.interfaceSubclass === 0x01 && [0x01, 0x02].includes(alternate.interfaceProtocol)) {
          matches.push({ configuration, intf, alternate });
        }
      }
    }
  }
  const internalFlash = matches.find(({ alternate }) => (alternate.interfaceName || '').includes('0x08000000'));
  if (internalFlash) return internalFlash;
  if (matches.length) return matches[0];
  throw new Error('没有找到标准 DFU 接口；请确认设备已经进入 DFU 模式');
}

async function openDfuDevice(device) {
  const settings = findDfuInterface(device);
  await device.open();
  if (!device.configuration || device.configuration.configurationValue !== settings.configuration.configurationValue) {
    await device.selectConfiguration(settings.configuration.configurationValue);
  }
  await device.claimInterface(settings.intf.interfaceNumber);
  if (settings.alternate.alternateSetting !== 0) {
    await device.selectAlternateInterface(settings.intf.interfaceNumber, settings.alternate.alternateSetting);
  }
  return settings;
}

async function dfuOut(device, intfNumber, request, value = 0, data) {
  const setup = { requestType: 'class', recipient: 'interface', request, value, index: intfNumber };
  const result = data === undefined ? await device.controlTransferOut(setup) : await device.controlTransferOut(setup, data);
  if (result.status !== 'ok') throw new Error(`DFU OUT 失败：${result.status}`);
  return result.bytesWritten;
}

async function dfuIn(device, intfNumber, request, length, value = 0) {
  const result = await device.controlTransferIn({ requestType: 'class', recipient: 'interface', request, value, index: intfNumber }, length);
  if (result.status !== 'ok') throw new Error(`DFU IN 失败：${result.status}`);
  return result.data;
}

async function getDfuStatus(device, intfNumber) {
  const data = await dfuIn(device, intfNumber, DFU.GETSTATUS, 6);
  return {
    status: data.getUint8(0),
    pollTimeout: data.getUint8(1) | (data.getUint8(2) << 8) | (data.getUint8(3) << 16),
    state: data.getUint8(4),
  };
}

async function readDfuFunctionalDescriptor(device) {
  const getDescriptor = { requestType: 'standard', recipient: 'device', request: 0x06, value: 0x0200, index: 0 };
  const header = await device.controlTransferIn(getDescriptor, 4);
  if (header.status !== 'ok') return null;
  const totalLength = header.data.getUint16(2, true);
  const result = await device.controlTransferIn(getDescriptor, totalLength);
  if (result.status !== 'ok') return null;
  const data = new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength);
  for (let offset = 0; offset + 2 <= data.length;) {
    const length = data[offset];
    const type = data[offset + 1];
    if (!length || offset + length > data.length) break;
    if (type === 0x21 && length >= 9) {
      return {
        attributes: data[offset + 2],
        manifestationTolerant: Boolean(data[offset + 2] & 0x04),
        canDownload: Boolean(data[offset + 2] & 0x01),
        transferSize: data[offset + 5] | (data[offset + 6] << 8),
        version: data[offset + 7] | (data[offset + 8] << 8),
      };
    }
    offset += length;
  }
  return null;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pollDfu(device, intfNumber, predicate) {
  let status = await getDfuStatus(device, intfNumber);
  let guard = 0;
  while (!predicate(status.state)) {
    if (status.state === DFU.STATE_ERROR) throw new Error(`DFU 返回错误状态，status=${status.status}`);
    await sleep(Math.max(status.pollTimeout, 10));
    status = await getDfuStatus(device, intfNumber);
    if (++guard > 1200) throw new Error('DFU 等待超时');
  }
  if (status.status !== 0) throw new Error(`DFU 错误码：${status.status}`);
  return status;
}

async function ensureDfuIdle(device, intfNumber) {
  let status = await getDfuStatus(device, intfNumber);
  if (status.state === DFU.STATE_ERROR) {
    await dfuOut(device, intfNumber, DFU.CLRSTATUS);
    status = await getDfuStatus(device, intfNumber);
  }
  if (status.state !== DFU.STATE_IDLE) {
    await dfuOut(device, intfNumber, DFU.ABORT);
    status = await getDfuStatus(device, intfNumber);
  }
  if (status.state !== DFU.STATE_IDLE) throw new Error(`设备无法进入 DFU_IDLE，state=${status.state}`);
}

async function dfuseCommand(device, intfNumber, command, parameter) {
  const payload = new Uint8Array(command === DFU.SET_ADDRESS || command === DFU.ERASE_SECTOR ? 5 : 2);
  payload[0] = command;
  if (payload.length === 5) new DataView(payload.buffer).setUint32(1, parameter, true);
  else payload[1] = parameter;
  await dfuOut(device, intfNumber, DFU.DNLOAD, 0, payload);
  await pollDfu(device, intfNumber, (state) => state !== DFU.STATE_DNBUSY);
}

function parseMemoryDescriptor(descriptor) {
  if (!descriptor) return [];
  const segments = [];
  const sectionPattern = /\/\s*(0x[0-9a-f]+)\s*\/([^/]+)/gi;
  for (const match of descriptor.matchAll(sectionPattern)) {
    let address = Number.parseInt(match[1], 16);
    for (const item of match[2].split(',')) {
      const sector = item.trim().match(/(\d+)\s*\*\s*(\d+)\s*([BKMG])\s*([a-g])/i);
      if (!sector) continue;
      const multiplier = { B: 1, K: 1024, M: 1024 * 1024, G: 1024 * 1024 * 1024 }[sector[3].toUpperCase()];
      const count = Number(sector[1]);
      const size = Number(sector[2]) * multiplier;
      const properties = sector[4].toLowerCase().charCodeAt(0) - 96;
      segments.push({ start: address, end: address + count * size, size, erasable: Boolean(properties & 2) });
      address += count * size;
    }
  }
  return segments;
}

function sectorStart(address, segment) {
  return segment.start + Math.floor((address - segment.start) / segment.size) * segment.size;
}

async function eraseDfuMemory(device, intfNumber, address, length, descriptor) {
  const parsed = parseMemoryDescriptor(descriptor);
  const segments = parsed.length ? parsed : [{ start: STM32_FLASH_START, end: address + length, size: STM32_H7_SECTOR_SIZE, erasable: true }];
  const endAddress = address + length;
  let current = address;
  let erased = 0;
  while (current < endAddress) {
    const segment = segments.find((item) => item.start <= current && current < item.end);
    if (!segment) throw new Error(`固件地址 0x${current.toString(16)} 不在设备 Flash 范围内`);
    const start = sectorStart(current, segment);
    if (segment.erasable) {
      await dfuseCommand(device, intfNumber, DFU.ERASE_SECTOR, start);
    }
    current = Math.min(segment.end, start + segment.size);
    erased = Math.min(length, current - address);
    flashProgress.value = Math.round((erased / length) * 20);
    dfuStatus.textContent = `正在擦除 Flash：${Math.round((erased / length) * 100)}%`;
  }
}

async function flashDfu() {
  if (!selectedUsbDevice || !selectedFirmware || flashing) return;
  flashing = true;
  updateFlashButton();
  flashProgress.hidden = false;
  flashProgress.value = 0;
  let deviceOpened = false;
  try {
    const images = await loadDfuImages();
    const settings = await openDfuDevice(selectedUsbDevice);
    deviceOpened = true;
    const intfNumber = settings.intf.interfaceNumber;
    await ensureDfuIdle(selectedUsbDevice, intfNumber);
    const descriptor = await readDfuFunctionalDescriptor(selectedUsbDevice);
    const transferSize = descriptor?.transferSize || DEFAULT_DFU_TRANSFER_SIZE;
    if (descriptor && !descriptor.canDownload) throw new Error('DFU 设备不支持下载');
    const manifestationTolerant = descriptor?.manifestationTolerant ?? true;
    const protocol = settings.alternate.interfaceProtocol;
    if (images.length > 1 && protocol !== 0x02) {
      throw new Error('当前 DFU 接口不支持按地址写入 Bootloader + Application；请使用 HEX 或 Combo 固件');
    }
    const totalBytes = images.reduce((sum, image) => sum + image.data.length, 0);
    let completedBytes = 0;
    dfuStatus.textContent = `DFU 已连接 · ${images.map((image) => image.source.name).join(' + ')}`;
    for (const image of images) {
      if (protocol === 0x02) {
        await eraseDfuMemory(selectedUsbDevice, intfNumber, image.address, image.data.length, settings.alternate.interfaceName);
        let sent = 0;
        while (sent < image.data.length) {
          const chunk = image.data.slice(sent, sent + transferSize);
          await dfuseCommand(selectedUsbDevice, intfNumber, DFU.SET_ADDRESS, image.address + sent);
          await dfuOut(selectedUsbDevice, intfNumber, DFU.DNLOAD, 2, chunk);
          await pollDfu(selectedUsbDevice, intfNumber, (state) => state === DFU.STATE_DNLOAD_IDLE);
          sent += chunk.length;
          const overall = completedBytes + sent;
          flashProgress.value = 20 + Math.round((overall / totalBytes) * 75);
          dfuStatus.textContent = `正在写入 ${image.source.name}：${Math.round((sent / image.data.length) * 100)}%`;
        }
      } else {
        let sent = 0;
        let block = 0;
        while (sent < image.data.length) {
          const chunk = image.data.slice(sent, sent + transferSize);
          await dfuOut(selectedUsbDevice, intfNumber, DFU.DNLOAD, block++, chunk);
          await pollDfu(selectedUsbDevice, intfNumber, (state) => state === DFU.STATE_DNLOAD_IDLE);
          sent += chunk.length;
          flashProgress.value = Math.round(((completedBytes + sent) / totalBytes) * 95);
          dfuStatus.textContent = `正在写入 ${image.source.name}：${Math.round((sent / image.data.length) * 100)}%`;
        }
        await dfuOut(selectedUsbDevice, intfNumber, DFU.DNLOAD, block, new Uint8Array());
      }
      completedBytes += image.data.length;
    }
    if (protocol === 0x02) {
      const last = images[images.length - 1];
      await dfuseCommand(selectedUsbDevice, intfNumber, DFU.SET_ADDRESS, last.address);
      await dfuOut(selectedUsbDevice, intfNumber, DFU.DNLOAD, 0, new Uint8Array());
    }
    if (manifestationTolerant) {
      try {
        await pollDfu(selectedUsbDevice, intfNumber, (state) => state === DFU.STATE_MANIFEST || state === DFU.STATE_MANIFEST_WAIT_RESET || state === DFU.STATE_IDLE);
      } catch (error) {
        if (!String(error).match(/NotFound|unavailable|disconnected/i)) throw error;
      }
    }
    flashProgress.value = 100;
    dfuStatus.textContent = '烧录完成，设备正在重启';
  } catch (error) {
    dfuStatus.textContent = `烧录失败：${error.message || error}`;
    flashProgress.value = 0;
  } finally {
    if (deviceOpened) {
      try { await selectedUsbDevice.close(); } catch { /* device may reboot after manifestation */ }
    }
    flashing = false;
    updateFlashButton();
  }
}

flashButton.addEventListener('click', flashDfu);

function setVirtualDiskStatus(message) {
  virtualDiskStatus.textContent = message;
}

function setVirtualDiskBindingPrompt(visible, label = '绑定 GOHO UPDATE') {
  virtualDiskButton.hidden = !visible;
  virtualDiskButton.textContent = label;
}

function setVirtualDiskReady(ready) {
  virtualDiskReady = ready;
  virtualDiskDropZone.classList.toggle('is-ready', !virtualDiskBusy);
  virtualDiskDropZone.classList.toggle('is-mounted', ready);
  virtualDiskDropZone.setAttribute('aria-disabled', String(Boolean(virtualDiskBusy)));
}

function normalizeVolumeName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

function isReadmeName(name) {
  return String(name || '').toUpperCase().replace(/\s+/g, '') === 'README.TXT';
}

function isDiskGoneError(error) {
  return ['AbortError', 'InvalidStateError', 'NotFoundError', 'NotReadableError'].includes(error?.name)
    || /not found|not readable|invalid state|disconnected|no longer available|已移除|不可用/i.test(error?.message || '');
}

function openVirtualDiskHandleDb() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('浏览器不支持本地设备记忆'));
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(VIRTUAL_DISK_HANDLE_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(VIRTUAL_DISK_HANDLE_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('无法打开本地设备记忆'));
  });
}

async function saveRememberedVirtualDisk(handle) {
  try {
    const db = await openVirtualDiskHandleDb();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(VIRTUAL_DISK_HANDLE_STORE, 'readwrite');
      transaction.objectStore(VIRTUAL_DISK_HANDLE_STORE).put(handle, VIRTUAL_DISK_HANDLE_KEY);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('无法保存 GOHO UPDATE 记忆'));
    });
    db.close();
  } catch {
    // The app still works for the current tab if IndexedDB is unavailable.
  }
}

async function loadRememberedVirtualDisk() {
  try {
    const db = await openVirtualDiskHandleDb();
    const handle = await new Promise((resolve, reject) => {
      const transaction = db.transaction(VIRTUAL_DISK_HANDLE_STORE, 'readonly');
      const request = transaction.objectStore(VIRTUAL_DISK_HANDLE_STORE).get(VIRTUAL_DISK_HANDLE_KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('无法读取 GOHO UPDATE 记忆'));
    });
    db.close();
    return handle;
  } catch {
    return undefined;
  }
}

async function clearRememberedVirtualDisk() {
  try {
    const db = await openVirtualDiskHandleDb();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(VIRTUAL_DISK_HANDLE_STORE, 'readwrite');
      transaction.objectStore(VIRTUAL_DISK_HANDLE_STORE).delete(VIRTUAL_DISK_HANDLE_KEY);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('无法清除 GOHO UPDATE 记忆'));
    });
    db.close();
  } catch {
    // Nothing else to do; manual binding remains available.
  }
}

async function readDirectoryEntries(directoryHandle) {
  const entries = [];
  for await (const [name, handle] of directoryHandle.entries()) {
    entries.push({ name, handle });
  }
  return entries;
}

async function inspectVirtualDisk(directoryHandle) {
  const entries = await readDirectoryEntries(directoryHandle);
  const readme = entries.find(({ name, handle }) => handle.kind === 'file' && isReadmeName(name));
  let hasGohoMarker = false;
  if (readme) {
    const readmeFile = await readme.handle.getFile();
    const text = await readmeFile.slice(0, 128).text();
    hasGohoMarker = text.includes('GOHO_v1 USB UPDATE');
  }
  const hasVolumeName = normalizeVolumeName(directoryHandle.name) === VIRTUAL_DISK_VOLUME_NAME;
  if (!hasVolumeName && !hasGohoMarker) {
    throw new Error('没有找到 GOHO UPDATE 或 README.TXT，请先让设备进入虚拟磁盘模式');
  }
  return { entries, hasGohoMarker, hasVolumeName };
}

async function requestVirtualDiskPermission(directoryHandle, { request = false } = {}) {
  let permission = await directoryHandle.queryPermission({ mode: 'readwrite' });
  if (permission !== 'granted' && request) {
    permission = await directoryHandle.requestPermission({ mode: 'readwrite' });
  }
  return permission === 'granted';
}

function virtualDiskBinNames(entries) {
  return entries
    .filter(({ name, handle }) => handle.kind === 'file' && /\.bin$/i.test(name))
    .map(({ name }) => name);
}

function readUint32LE(bytes, offset) {
  return (bytes[offset]
    | (bytes[offset + 1] << 8)
    | (bytes[offset + 2] << 16)
    | (bytes[offset + 3] << 24)) >>> 0;
}

function isRamAddress(address) {
  return (address >= 0x20000000 && address <= 0x20020000)
    || (address >= 0x24000000 && address <= 0x24080000)
    || (address >= 0x30000000 && address <= 0x30040000)
    || (address >= 0x38000000 && address <= 0x38010000);
}

function validateVirtualDiskImage(bytes) {
  if (bytes.length < 8) throw new Error('应用 BIN 太小，无法读取向量表');
  const initialSp = readUint32LE(bytes, 0);
  const resetHandler = readUint32LE(bytes, 4);
  if ((initialSp & 7) !== 0 || !isRamAddress(initialSp)) {
    throw new Error('这个 BIN 不是虚拟磁盘需要的应用镜像（首地址不是有效 RAM 栈地址）');
  }
  const handler = resetHandler & ~1;
  if ((resetHandler & 1) === 0 || handler < 0x08020000 || handler >= 0x081e0000) {
    throw new Error('这个 BIN 包含 bootloader + 应用 combo；虚拟磁盘只接受 application-only BIN，请用 DFU 烧录 combo');
  }
}

function updateVirtualDiskMount(info) {
  virtualDiskReady = true;
  setVirtualDiskReady(true);
  setVirtualDiskBindingPrompt(false);
  const binNames = virtualDiskBinNames(info.entries);
  virtualDiskFileName.textContent = `${VIRTUAL_DISK_VOLUME_NAME} · ${binNames.length ? `已有 ${binNames.join(', ')}` : '可写入'}`;
  setVirtualDiskStatus(binNames.length
    ? 'GOHO UPDATE 已连接；如不是 UPDATE.BIN，请先移除旧 BIN'
    : 'GOHO UPDATE 已连接，等待固件');
  if (pendingVirtualDiskFile) {
    const file = pendingVirtualDiskFile;
    pendingVirtualDiskFile = undefined;
    void loadVirtualDiskFile(file);
  }
}

async function chooseVirtualDisk() {
  if (!('showDirectoryPicker' in window)) {
    setVirtualDiskStatus(browserMessage('File System Access API'));
    return;
  }
  try {
    const candidate = await window.showDirectoryPicker({
      id: 'goho-update-disk',
      mode: 'readwrite',
    });
    if (normalizeVolumeName(candidate.name) !== VIRTUAL_DISK_VOLUME_NAME) {
      throw new Error(`请选择名为 ${VIRTUAL_DISK_VOLUME_NAME} 的设备`);
    }
    if (!await requestVirtualDiskPermission(candidate, { request: true })) {
      throw new Error('没有获得 GOHO UPDATE 的读写权限');
    }
    const info = await inspectVirtualDisk(candidate);
    virtualDiskHandle = candidate;
    virtualDiskPollToken += 1;
    await saveRememberedVirtualDisk(candidate);
    updateVirtualDiskMount(info);
    setVirtualDiskStatus('GOHO UPDATE 已绑定；以后连接 CDC 后会自动寻找');
  } catch (error) {
    if (error.name === 'AbortError' || error.name === 'NotAllowedError') {
      setVirtualDiskStatus('未绑定 GOHO UPDATE');
      return;
    }
    setVirtualDiskStatus(`绑定失败：${error.message || error}`);
  }
}

async function restoreRememberedVirtualDisk() {
  if (!('showDirectoryPicker' in window)) {
    setVirtualDiskStatus(browserMessage('File System Access API'));
    setVirtualDiskBindingPrompt(true, '浏览器不支持自动连接');
    return;
  }
  const remembered = await loadRememberedVirtualDisk();
  if (!remembered) {
    setVirtualDiskStatus(`首次使用请绑定 ${VIRTUAL_DISK_VOLUME_NAME}（只需一次）`);
    setVirtualDiskBindingPrompt(true);
    return;
  }
  if (normalizeVolumeName(remembered.name) !== VIRTUAL_DISK_VOLUME_NAME) {
    await clearRememberedVirtualDisk();
    setVirtualDiskStatus(`已清除旧设备，请绑定 ${VIRTUAL_DISK_VOLUME_NAME}`);
    setVirtualDiskBindingPrompt(true);
    return;
  }
  virtualDiskHandle = remembered;
  setVirtualDiskBindingPrompt(false);
  setVirtualDiskReady(false);
  virtualDiskFileName.textContent = `${VIRTUAL_DISK_VOLUME_NAME} · 等待设备连接`;
  if (await requestVirtualDiskPermission(remembered)) {
    try {
      updateVirtualDiskMount(await inspectVirtualDisk(remembered));
      return;
    } catch (error) {
      if (!isDiskGoneError(error)) setVirtualDiskStatus(`等待 ${VIRTUAL_DISK_VOLUME_NAME}：${error.message || error}`);
    }
  }
  setVirtualDiskStatus(`${VIRTUAL_DISK_VOLUME_NAME} 已记忆；连接 CDC 后会自动寻找`);
}

async function waitForVirtualDiskMount() {
  if (!virtualDiskHandle) return false;
  const token = ++virtualDiskPollToken;
  const started = Date.now();
  while (token === virtualDiskPollToken && Date.now() - started < VIRTUAL_DISK_MOUNT_TIMEOUT_MS) {
    try {
      if (await requestVirtualDiskPermission(virtualDiskHandle)) {
        updateVirtualDiskMount(await inspectVirtualDisk(virtualDiskHandle));
        return true;
      }
    } catch (error) {
      if (!isDiskGoneError(error) && /没有找到 GOHO UPDATE|README/i.test(error.message || '')) {
        // The remembered directory exists, but it is not the fixed GOHO UPDATE volume.
        break;
      }
    }
    await sleep(VIRTUAL_DISK_POLL_INTERVAL_MS);
  }
  return false;
}

function queueVirtualDiskFile(file) {
  if (!file) return;
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith('.bin')) {
    setVirtualDiskStatus('虚拟磁盘模式只支持 .BIN 文件');
    return;
  }
  if (!file.size || file.size > VIRTUAL_DISK_MAX_FIRMWARE_BYTES) {
    setVirtualDiskStatus(`BIN 太大，当前虚拟磁盘可用上限约 ${formatBytes(VIRTUAL_DISK_MAX_FIRMWARE_BYTES)}`);
    return;
  }
  pendingVirtualDiskFile = file;
  virtualDiskFileName.textContent = `${file.name} · 等待 ${VIRTUAL_DISK_VOLUME_NAME}`;
  setVirtualDiskStatus(`已选择 ${file.name}，进入 ${VIRTUAL_DISK_VOLUME_NAME} 后自动写入`);
}

async function loadVirtualDiskFile(file) {
  if (!file || virtualDiskBusy) return;
  if (!virtualDiskHandle || !virtualDiskReady) {
    queueVirtualDiskFile(file);
    return;
  }
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith('.bin')) {
    setVirtualDiskStatus('虚拟磁盘模式只支持 .BIN 文件');
    return;
  }
  if (!file.size || file.size > VIRTUAL_DISK_MAX_FIRMWARE_BYTES) {
    setVirtualDiskStatus(`BIN 太大，当前虚拟磁盘可用上限约 ${formatBytes(VIRTUAL_DISK_MAX_FIRMWARE_BYTES)}`);
    return;
  }

  virtualDiskBusy = true;
  virtualDiskDropZone.classList.add('is-busy');
  virtualDiskProgress.hidden = false;
  virtualDiskProgress.value = 0;
  virtualDiskFileName.textContent = `${file.name} → ${VIRTUAL_DISK_FIRMWARE_NAME} · ${formatBytes(file.size)}`;
  setVirtualDiskStatus('正在读取并检查应用 BIN…');

  let writable;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    validateVirtualDiskImage(bytes);
    const info = await inspectVirtualDisk(virtualDiskHandle);
    const existingBins = virtualDiskBinNames(info.entries);
    const conflictingBins = existingBins.filter((name) => normalizeVolumeName(name) !== VIRTUAL_DISK_FIRMWARE_NAME);
    if (conflictingBins.length) {
      throw new Error(`磁盘内已有其他 BIN：${conflictingBins.join(', ')}；请先移除，避免 bootloader 选错文件`);
    }

    const target = await virtualDiskHandle.getFileHandle(VIRTUAL_DISK_FIRMWARE_NAME, { create: true });
    writable = await target.createWritable();
    const chunkSize = 64 * 1024;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const chunk = bytes.slice(offset, Math.min(offset + chunkSize, bytes.length));
      await writable.write(chunk);
      virtualDiskProgress.value = Math.round(((offset + chunk.length) / bytes.length) * 100);
      setVirtualDiskStatus(`正在写入 ${VIRTUAL_DISK_FIRMWARE_NAME}：${virtualDiskProgress.value}%`);
    }
    await writable.close();
    writable = undefined;
    setVirtualDiskStatus('固件已写入，等待设备自动退出虚拟磁盘…');

    const gone = await waitForVirtualDiskExit(virtualDiskHandle);
    if (gone) {
      virtualDiskReady = false;
      setVirtualDiskReady(false);
      setVirtualDiskBindingPrompt(false);
      virtualDiskFileName.textContent = '设备已退出 GOHO UPDATE';
      setVirtualDiskStatus('设备已退出，正在写入 Flash 并自动重启');
    } else {
      setVirtualDiskStatus('已写入，但暂未检测到磁盘退出；请检查设备状态');
    }
  } catch (error) {
    if (writable) {
      try { await writable.abort(); } catch { /* the disk may have disappeared */ }
    }
    if (isDiskGoneError(error)) {
      virtualDiskReady = false;
      setVirtualDiskReady(false);
      setVirtualDiskBindingPrompt(false);
      virtualDiskFileName.textContent = '设备已退出 GOHO UPDATE';
      setVirtualDiskStatus('设备已退出，未能确认本次写入结果');
    } else {
      setVirtualDiskStatus(`虚拟磁盘烧录失败：${error.message || error}`);
    }
    virtualDiskProgress.value = 0;
  } finally {
    virtualDiskBusy = false;
    virtualDiskDropZone.classList.remove('is-busy', 'is-over');
    setVirtualDiskReady(virtualDiskReady);
  }
}

async function virtualDiskIsMounted(directoryHandle) {
  try {
    const entries = await readDirectoryEntries(directoryHandle);
    const readme = entries.find(({ name, handle }) => handle.kind === 'file' && isReadmeName(name));
    if (readme) await readme.handle.getFile();
    return true;
  } catch (error) {
    if (isDiskGoneError(error)) return false;
    throw error;
  }
}

async function waitForVirtualDiskExit(directoryHandle) {
  const token = ++virtualDiskPollToken;
  const started = Date.now();
  while (token === virtualDiskPollToken && Date.now() - started < VIRTUAL_DISK_POLL_TIMEOUT_MS) {
    await sleep(VIRTUAL_DISK_POLL_INTERVAL_MS);
    if (token !== virtualDiskPollToken) return false;
    if (!await virtualDiskIsMounted(directoryHandle)) return true;
    const elapsed = Math.round((Date.now() - started) / 1000);
    setVirtualDiskStatus(`固件已写入，等待设备自动退出… ${elapsed}s`);
  }
  return false;
}

async function sendVirtualDiskCommand() {
  if (!serialWriter || !serialPort) throw new Error('CDC 串口尚未连接');
  // Ask while the button/switch click still has user activation, if the
  // remembered directory permission has not survived the previous session.
  if (virtualDiskHandle && !await requestVirtualDiskPermission(virtualDiskHandle, { request: true })) {
    throw new Error(`没有获得 ${VIRTUAL_DISK_VOLUME_NAME} 的读写权限`);
  }
  const bytes = new TextEncoder().encode(`${VIRTUAL_DISK_COMMAND}\r\n`);
  await serialWriter.write(bytes);
  addBytes('>', bytes);
  addMessage(`已发送 XXX，自动寻找 ${VIRTUAL_DISK_VOLUME_NAME}`);
  if (!virtualDiskHandle) {
    setVirtualDiskStatus(`设备正在进入 ${VIRTUAL_DISK_VOLUME_NAME}；首次使用请绑定一次设备`);
    setVirtualDiskBindingPrompt(true);
    return false;
  }
  setVirtualDiskReady(false);
  const mounted = await waitForVirtualDiskMount();
  if (!mounted) {
    setVirtualDiskStatus(`未检测到 ${VIRTUAL_DISK_VOLUME_NAME}；请确认设备已重启并连接`);
  }
  return mounted;
}

async function chooseVirtualDiskFirmwareFile() {
  if (virtualDiskBusy) return;
  if (typeof window.showOpenFilePicker === 'function') {
    try {
      const [fileHandle] = await window.showOpenFilePicker({
        id: 'goho-update-firmware',
        multiple: false,
        excludeAcceptAllOption: true,
        types: [{
          description: 'BIN 固件',
          accept: { 'application/octet-stream': ['.bin'] },
        }],
      });
      await loadVirtualDiskFile(await fileHandle.getFile());
    } catch (error) {
      if (error.name !== 'AbortError' && error.name !== 'NotAllowedError') {
        setVirtualDiskStatus(`选择 BIN 失败：${error.message || error}`);
      }
    }
    return;
  }
  virtualDiskFile.click();
}

virtualDiskButton.addEventListener('click', chooseVirtualDisk);
virtualDiskFile.addEventListener('change', () => {
  const file = virtualDiskFile.files?.[0];
  virtualDiskFile.value = '';
  void loadVirtualDiskFile(file);
});
virtualDiskDropZone.addEventListener('click', () => {
  if (!virtualDiskBusy) void chooseVirtualDiskFirmwareFile();
});
virtualDiskDropZone.addEventListener('keydown', (event) => {
  if ((event.key === 'Enter' || event.key === ' ') && !virtualDiskBusy) {
    event.preventDefault();
    void chooseVirtualDiskFirmwareFile();
  }
});
['dragenter', 'dragover'].forEach((eventName) => {
  virtualDiskDropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    if (!virtualDiskBusy) virtualDiskDropZone.classList.add('is-over');
  });
});
virtualDiskDropZone.addEventListener('dragleave', () => virtualDiskDropZone.classList.remove('is-over'));
virtualDiskDropZone.addEventListener('drop', (event) => {
  event.preventDefault();
  virtualDiskDropZone.classList.remove('is-over');
  if (virtualDiskBusy) return;
  void loadVirtualDiskFile(event.dataTransfer?.files?.[0]);
});
void restoreRememberedVirtualDisk();

function setAudioStatus(message) {
  audioStatus.textContent = message;
}

function audioChannelRange(value) {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  return Number.isFinite(value.max) ? value.max : Number.isFinite(value.min) ? value.min : 0;
}

function selectedAudioChannelInfo() {
  return audioChannelInfo.get(audioInputSelect.value);
}

function audioDeviceLabel(device, index) {
  const info = audioChannelInfo.get(device.deviceId);
  const channels = info?.availableChannels ? ` · input ${info.availableChannels}ch` : '';
  return `${device.label || `USB Audio 输入 ${index + 1}`}${channels}`;
}

function audioOutputDeviceLabel(device, index) {
  return device.label || `声音输出设备 ${index + 1}`;
}

function selectedAudioOutputLabel() {
  return audioOutputSelect.value
    ? (audioOutputSelect.selectedOptions[0]?.textContent || '其他声音设备')
    : '系统默认声音设备';
}

function renderAudioOutputDevices() {
  const previous = audioOutputSelect.value;
  audioOutputSelect.replaceChildren(new Option('系统默认声音设备', ''));
  audioOutputDevices.forEach((device, index) => {
    audioOutputSelect.append(new Option(audioOutputDeviceLabel(device, index), device.deviceId));
  });
  if (audioOutputDevices.some((device) => device.deviceId === previous)) {
    audioOutputSelect.value = previous;
  } else {
    audioOutputSelect.value = '';
  }
}

function updateAudioDeviceLabels() {
  Array.from(audioInputSelect.options).forEach((option, index) => {
    const device = audioInputDevices[index];
    if (device) option.textContent = audioDeviceLabel(device, index);
  });
}

function animateAudioWheel(select) {
  select.classList.remove('is-spinning');
  void select.offsetWidth;
  select.classList.add('is-spinning');
}

function updateAudioWheelState() {
  const hasChannels = Boolean(selectedAudioChannelInfo()?.availableChannels);
  const monoSelected = Boolean(audioMonoChannelSelect.value);
  const stereoSelected = Boolean(audioStereoChannelSelect.value);
  const baseDisabled = !hasChannels;

  if (monoSelected) {
    audioStereoChannelSelect.value = '';
  } else if (stereoSelected) {
    audioMonoChannelSelect.value = '';
  }

  audioMonoChannelSelect.disabled = baseDisabled || stereoSelected;
  audioStereoChannelSelect.disabled = baseDisabled || monoSelected;
  audioMonoChannelSelect.closest('.audio-wheel-group')?.classList.toggle('is-disabled', audioMonoChannelSelect.disabled);
  audioStereoChannelSelect.closest('.audio-wheel-group')?.classList.toggle('is-disabled', audioStereoChannelSelect.disabled);
}

function updateAudioChannelOptions() {
  const info = selectedAudioChannelInfo();
  const channelCount = info?.availableChannels || 0;
  const previousMono = audioMonoChannelSelect.value;
  const previousStereo = audioStereoChannelSelect.value;

  audioMonoChannelSelect.replaceChildren(new Option('OFF', ''));
  audioStereoChannelSelect.replaceChildren(new Option('OFF', ''));
  if (!channelCount) {
    updateAudioWheelState();
    return;
  }

  for (let channel = 1; channel <= channelCount; channel += 1) {
    audioMonoChannelSelect.append(new Option(`${channel}`, String(channel - 1)));
  }
  for (let first = 1; first + 1 <= channelCount; first += 2) {
    audioStereoChannelSelect.append(new Option(`${first}-${first + 1}`, String(first - 1)));
  }

  if (Array.from(audioMonoChannelSelect.options).some((option) => option.value === previousMono)) {
    audioMonoChannelSelect.value = previousMono;
  }
  if (Array.from(audioStereoChannelSelect.options).some((option) => option.value === previousStereo)) {
    audioStereoChannelSelect.value = previousStereo;
  }
  updateAudioWheelState();
}

function applyAudioGain() {
  if (audioGain) audioGain.gain.value = audioMuted ? 0 : Number(audioVolume.value) / 100;
}

function updateAudioMuteButton() {
  audioMuteButton.classList.toggle('is-muted', audioMuted);
  audioMuteButton.setAttribute('aria-pressed', String(audioMuted));
}

function updateAudioControls() {
  const running = Boolean(audioStream && audioContext && audioContext.state !== 'closed');
  audioRefreshButton.disabled = running;
  audioInputSelect.disabled = running || !audioInputDevices.length;
  audioOutputSelect.disabled = !audioInputDevices.length;
  updateAudioWheelState();
  updateAudioModeButtons();
  audioMuteButton.disabled = !running;
  updateAudioMuteButton();
}

function audioTrackInfo(track) {
  const settings = track.getSettings?.() || {};
  const capabilities = track.getCapabilities?.() || {};
  const actualChannels = Number(settings.channelCount) || 0;
  const maxChannels = audioChannelRange(capabilities.channelCount);
  return {
    actualChannels,
    maxChannels,
    availableChannels: Math.max(actualChannels, maxChannels, 1),
    sampleRate: Number(settings.sampleRate) || 0,
  };
}

function getAudioContextConstructor() {
  return window.AudioContext || window.webkitAudioContext;
}

async function getAudioInputStream(deviceId, channelCount = 2) {
  const base = {
    deviceId: { exact: deviceId },
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  };
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { ...base, channelCount: { exact: channelCount } },
    });
  } catch (error) {
    if (channelCount <= 2) throw error;
    return navigator.mediaDevices.getUserMedia({
      audio: { ...base, channelCount: { ideal: channelCount } },
    });
  }
}

async function enumerateAudioInputs() {
  if (!navigator.mediaDevices?.enumerateDevices) {
    setAudioStatus(browserMessage('Web Audio / MediaDevices'));
    return [];
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((device) => device.kind === 'audioinput');
}

async function enumerateAudioOutputs() {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((device) => device.kind === 'audiooutput' && device.deviceId !== 'default');
}

async function refreshAudioOutputs() {
  try {
    audioOutputDevices = await enumerateAudioOutputs();
    renderAudioOutputDevices();
    updateAudioControls();
  } catch {
    audioOutputDevices = [];
    renderAudioOutputDevices();
  }
}

async function probeAudioInput(deviceId) {
  if (!deviceId || !navigator.mediaDevices?.getUserMedia) return;
  const token = ++audioProbeToken;
  setAudioStatus('正在检测所选声卡的输入通道…');
  audioChannelSummary.textContent = `输入通道：检测中 · 输出：${selectedAudioOutputLabel()} 2ch`;
  updateAudioControls();
  let probeStream;
  try {
    // Request a wide channel layout once. The browser reports the actual and
    // maximum channel count through the track settings/capabilities.
    probeStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: deviceId },
        channelCount: { ideal: 32 },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const track = probeStream.getAudioTracks()[0];
    const info = track ? audioTrackInfo(track) : undefined;
    if (!info || token !== audioProbeToken) return;
    audioChannelInfo.set(deviceId, info);
    updateAudioDeviceLabels();
    updateAudioChannelOptions();
    const actual = info.actualChannels || info.availableChannels;
    const max = info.maxChannels && info.maxChannels !== actual ? `，浏览器上限 ${info.maxChannels}ch` : '';
    audioChannelSummary.textContent = `输入通道：${actual}ch${max} · 输出：${selectedAudioOutputLabel()} 2ch`;
    setAudioStatus(`${audioInputSelect.selectedOptions[0]?.textContent || 'USB Audio'} · ${info.availableChannels}ch · 选择 MONO 或 STEREO`);
  } catch (error) {
    if (token === audioProbeToken) {
      audioChannelInfo.delete(deviceId);
      updateAudioChannelOptions();
      audioChannelSummary.textContent = `输入通道：检测失败 · 输出：${selectedAudioOutputLabel()} 2ch`;
      setAudioStatus(`通道检测失败：${error.message || error}`);
    }
  } finally {
    probeStream?.getTracks().forEach((track) => track.stop());
    if (token === audioProbeToken) updateAudioControls();
  }
}

async function setAudioOutputDevice(deviceId = audioOutputSelect.value) {
  if (!audioContext || typeof audioContext.setSinkId !== 'function') {
    if (deviceId) throw new Error('当前浏览器不支持选择声音输出设备');
    return;
  }
  await audioContext.setSinkId(deviceId || '');
}

function updateAudioModeButtons() {
  audioModeButtons.forEach((button) => {
    const active = button.dataset.audioCommand === audioSourceMode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

async function sendUsbAudioCommand(command) {
  if (!('serial' in navigator)) throw new Error(browserMessage('Web Serial'));
  if (!serialWriter) await connectGohoSerialAutomatically();
  if (!serialWriter) throw new Error('GOHO CDC 串口尚未连接');
  const bytes = new TextEncoder().encode(`${command}\r\n`);
  await serialWriter.write(bytes);
  addBytes('>', bytes);
  if (/^(USB|LINE|SYNTH|OFF)$/.test(command)) {
    audioSourceMode = command;
    if (command === 'OFF') {
      audioRevSlider.value = '0';
      audioRevValue.textContent = '0';
    }
    updateAudioModeButtons();
  }
  setAudioStatus(`已发送 ${command} · ${serialPort ? portName(serialPort) : 'GOHO CDC'}`);
}

function queueAudioReverbCommand(immediate = false) {
  const value = Math.max(0, Math.min(100, Number(audioRevSlider.value) || 0));
  audioRevValue.textContent = String(value);
  clearTimeout(audioRevSendTimer);
  const send = () => void sendUsbAudioCommand(`REV ${value}`).catch((error) => {
    setAudioStatus(`REV 发送失败：${error.message || error}`);
  });
  if (immediate) send();
  else audioRevSendTimer = setTimeout(send, 100);
}

async function scanAudioInputs() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setAudioStatus(browserMessage('Web Audio / getUserMedia'));
    return;
  }
  audioRefreshButton.disabled = true;
  setAudioStatus('请在浏览器权限窗口中允许音频输入…');
  let permissionStream;
  try {
    permissionStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    audioInputDevices = await enumerateAudioInputs();
    audioOutputDevices = await enumerateAudioOutputs();
    audioChannelInfo.clear();
    renderAudioOutputDevices();
    audioInputSelect.replaceChildren();
    audioInputDevices.forEach((device, index) => {
      audioInputSelect.append(new Option(audioDeviceLabel(device, index), device.deviceId));
    });
    if (!audioInputDevices.length) {
      audioInputSelect.append(new Option('没有检测到音频输入', ''));
      setAudioStatus('没有检测到 USB Audio 输入，请确认模块已经被系统识别');
    } else {
      setAudioStatus(`检测到 ${audioInputDevices.length} 个音频输入 · 请选择模块后检测通道`);
      void probeAudioInput(audioInputSelect.value);
    }
  } catch (error) {
    audioInputDevices = [];
    audioChannelInfo.clear();
    audioInputSelect.replaceChildren(new Option('请先授权并扫描设备', ''));
    const reason = error.name === 'NotAllowedError'
      ? '浏览器或 macOS 没有允许音频输入权限'
      : error.name === 'NotFoundError'
        ? '没有找到音频输入设备'
        : `扫描失败：${error.message || error}`;
    setAudioStatus(reason);
  } finally {
    permissionStream?.getTracks().forEach((track) => track.stop());
    updateAudioChannelOptions();
    updateAudioControls();
  }
}

async function stopUsbAudioMonitor() {
  audioSource?.disconnect();
  audioSplitter?.disconnect();
  audioMerger?.disconnect();
  audioGain?.disconnect();
  audioSource = undefined;
  audioSplitter = undefined;
  audioMerger = undefined;
  audioGain = undefined;
  audioStream?.getTracks().forEach((track) => track.stop());
  audioStream = undefined;
  if (audioContext) {
    try { await audioContext.close(); } catch { /* already closed */ }
    audioContext = undefined;
  }
  updateAudioControls();
  setAudioStatus(`监听已停止 · 输出 ${selectedAudioOutputLabel()} 2ch`);
}

async function startUsbAudioMonitor() {
  const deviceId = audioInputSelect.value;
  const info = selectedAudioChannelInfo();
  const monoChannel = audioMonoChannelSelect.value === '' ? null : Number(audioMonoChannelSelect.value);
  const stereoChannel = audioStereoChannelSelect.value === '' ? null : Number(audioStereoChannelSelect.value);
  const mode = monoChannel !== null ? 'mono' : stereoChannel !== null ? 'stereo' : '';
  const startChannel = mode === 'mono' ? monoChannel : stereoChannel;
  const requiredChannels = mode === 'stereo' ? startChannel + 2 : startChannel + 1;
  if (!deviceId || !info || !mode || !Number.isInteger(startChannel) || requiredChannels < 1) {
    setAudioStatus('请选择 MONO 或 STEREO 通道');
    return;
  }
  const AudioContextConstructor = getAudioContextConstructor();
  if (!AudioContextConstructor) {
    setAudioStatus(browserMessage('Web Audio / AudioContext'));
    return;
  }
  setAudioStatus(`正在打开 ${mode === 'stereo' ? 'STEREO' : 'MONO'} ${mode === 'stereo' ? `${startChannel + 1}-${startChannel + 2}` : startChannel + 1}…`);
  try {
    const requestedChannels = Math.max(info.availableChannels, requiredChannels);
    audioStream = await getAudioInputStream(deviceId, requestedChannels);
    audioContext = new AudioContextConstructor({ latencyHint: 'interactive' });
    await setAudioOutputDevice(audioOutputSelect.value);
    await audioContext.resume();
    audioSource = audioContext.createMediaStreamSource(audioStream);
    const settings = audioStream.getAudioTracks()[0]?.getSettings?.() || {};
    const actualChannels = Math.max(Number(settings.channelCount) || 0, audioSource.channelCount || 0, info.actualChannels || 0, 2);
    if (actualChannels < requiredChannels) {
      throw new Error(`浏览器只提供 ${actualChannels} 个输入通道，无法打开所选的第 ${requiredChannels} 通道`);
    }
    audioSplitter = audioContext.createChannelSplitter(actualChannels);
    audioMerger = audioContext.createChannelMerger(2);
    audioMerger.channelCountMode = 'explicit';
    audioMerger.channelInterpretation = 'speakers';
    audioSource.connect(audioSplitter);
    if (mode === 'mono') {
      audioSplitter.connect(audioMerger, startChannel, 0);
      audioSplitter.connect(audioMerger, startChannel, 1);
    } else {
      audioSplitter.connect(audioMerger, startChannel, 0);
      audioSplitter.connect(audioMerger, startChannel + 1, 1);
    }
    audioGain = audioContext.createGain();
    applyAudioGain();
    audioMerger.connect(audioGain);
    audioGain.connect(audioContext.destination);
    audioStream.getAudioTracks().forEach((track) => {
      track.addEventListener('ended', () => {
        if (audioStream) void stopUsbAudioMonitor();
      }, { once: true });
    });
    const rate = settings.sampleRate ? ` · ${settings.sampleRate} Hz` : '';
    const channelText = mode === 'mono' ? `MONO ${startChannel + 1}→L/R` : `STEREO ${startChannel + 1}-${startChannel + 2}→L/R`;
    audioChannelSummary.textContent = `输入 ${actualChannels}ch · ${channelText} · 输出 ${selectedAudioOutputLabel()} 2ch`;
    setAudioStatus(`正在监听：${audioInputSelect.selectedOptions[0]?.textContent || 'USB Audio'} · ${channelText} · ${selectedAudioOutputLabel()}${rate}`);
  } catch (error) {
    await stopUsbAudioMonitor();
    setAudioStatus(`打开 USB Audio 失败：${error.message || error}`);
  } finally {
    updateAudioControls();
  }
}

async function applyAudioRouting() {
  const token = ++audioRoutingToken;
  if (!audioMonoChannelSelect.value && !audioStereoChannelSelect.value) {
    if (audioStream) await stopUsbAudioMonitor();
    setAudioStatus('选择 MONO 或 STEREO 通道后自动监听');
    return;
  }
  if (audioStream) await stopUsbAudioMonitor();
  if (token !== audioRoutingToken) return;
  await startUsbAudioMonitor();
}

audioRefreshButton.addEventListener('click', () => void scanAudioInputs());
audioMuteButton.addEventListener('click', () => {
  audioMuted = !audioMuted;
  applyAudioGain();
  updateAudioMuteButton();
});
audioInputSelect.addEventListener('change', () => {
  audioChannelInfo.delete(audioInputSelect.value);
  updateAudioChannelOptions();
  void probeAudioInput(audioInputSelect.value);
});
[audioMonoChannelSelect, audioStereoChannelSelect].forEach((select) => {
  select.addEventListener('change', () => {
    animateAudioWheel(select);
    updateAudioWheelState();
    void applyAudioRouting();
  });
});
audioOutputSelect.addEventListener('change', async () => {
  try {
    await setAudioOutputDevice(audioOutputSelect.value);
    audioChannelSummary.textContent = audioChannelSummary.textContent.replace(/输出 [^·]+/, `输出 ${selectedAudioOutputLabel()}`);
    if (audioStream) setAudioStatus(`监听输出已切换：${selectedAudioOutputLabel()}`);
  } catch (error) {
    setAudioStatus(`输出设备切换失败：${error.message || error}`);
  }
});
audioModeButtons.forEach((button) => {
  button.addEventListener('click', async () => {
    audioModeButtons.forEach((item) => { item.disabled = true; });
    try {
      await sendUsbAudioCommand(button.dataset.audioCommand);
    } catch (error) {
      setAudioStatus(`命令发送失败：${error.message || error}`);
    } finally {
      audioModeButtons.forEach((item) => { item.disabled = false; });
      updateAudioModeButtons();
    }
  });
});
audioRevSlider.addEventListener('input', () => queueAudioReverbCommand(false));
audioRevSlider.addEventListener('change', () => queueAudioReverbCommand(true));
audioVolume.addEventListener('input', () => {
  audioVolumeValue.textContent = `${audioVolume.value}%`;
  applyAudioGain();
});

if (navigator.mediaDevices) {
  navigator.mediaDevices.addEventListener('devicechange', () => {
    if (audioStream) return;
    void Promise.all([enumerateAudioInputs(), enumerateAudioOutputs()]).then(([inputs, outputs]) => {
      const previousInput = audioInputSelect.value;
      audioInputDevices = inputs;
      audioOutputDevices = outputs;
      audioInputSelect.replaceChildren();
      audioInputDevices.forEach((device, index) => {
        audioInputSelect.append(new Option(audioDeviceLabel(device, index), device.deviceId));
      });
      if (audioInputDevices.some((device) => device.deviceId === previousInput)) {
        audioInputSelect.value = previousInput;
      }
      renderAudioOutputDevices();
      updateAudioChannelOptions();
      updateAudioControls();
    }).catch(() => {});
  });
}
updateAudioChannelOptions();
renderAudioOutputDevices();
updateAudioControls();


function setBleLinkStatus(message) {
  bleLinkStatus.textContent = message;
}

function updateLinkUi() {
  const connected = Boolean(bleMidiCharacteristic);
  const bridgeReady = Boolean(linkBridgeCharacteristic);
  const linkEnabled = bridgeReady && linkDeviceState.enabled;
  const networkState = !connected
    ? 'OFFLINE'
    : !bridgeReady
      ? 'BLE MIDI'
      : linkEnabled
        ? (linkDeviceState.wifi ? 'LINK' : 'WAIT WIFI')
        : 'OFF';

  linkNetworkState.textContent = networkState;
  linkPeerCount.textContent = bridgeReady && linkEnabled ? String(linkDeviceState.peers) : '—';
  linkPlayState.textContent = linkPlaying ? 'PLAYING' : 'STOPPED';
  linkTempoValue.textContent = String(Math.round(linkTempo));
  linkTempoSliderValue.textContent = String(Math.round(linkTempo));
  linkTempoSlider.value = String(Math.round(linkTempo));
  bleMidiConnectButton.disabled = connected;
  bleMidiDisconnectButton.disabled = !connected;
  linkEnableButton.disabled = !connected;
  linkEnableButton.textContent = bridgeReady && linkDeviceState.enabled ? 'LINK ON' : 'LINK OFF';
  linkEnableButton.classList.toggle('is-active', bridgeReady && linkDeviceState.enabled);
  linkPlayButton.disabled = !connected;
  linkStopButton.disabled = !connected;
  linkMetronomeButton.textContent = linkMetronomeEnabled ? 'METRONOME ON' : 'METRONOME OFF';
  linkMetronomeButton.classList.toggle('is-active', linkMetronomeEnabled);
  linkMetronomeButton.setAttribute('aria-pressed', String(linkMetronomeEnabled));
  updateEspWifiUi();
}

function bleMidiTimestamp() {
  return Math.floor(performance.now()) & 0x1FFF;
}

function encodeBleMidiPacket(message) {
  const timestamp = bleMidiTimestamp();
  return Uint8Array.from([
    0x80 | ((timestamp >> 7) & 0x3F),
    0x80 | (timestamp & 0x7F),
    ...message,
  ]);
}

async function writeBleCharacteristic(characteristic, packet) {
  if (!characteristic) return false;
  if (characteristic.properties.writeWithoutResponse && characteristic.writeValueWithoutResponse) {
    await characteristic.writeValueWithoutResponse(packet);
  } else {
    await characteristic.writeValue(packet);
  }
  return true;
}

async function sendBleMidiMessage(message) {
  if (!bleMidiCharacteristic) {
    setBleLinkStatus('请先连接 BLE MIDI');
    return false;
  }
  return writeBleCharacteristic(bleMidiCharacteristic, encodeBleMidiPacket(message));
}

function isEsp32LinkMode() {
  return Boolean(linkBridgeCharacteristic && linkDeviceState.enabled);
}

function isBleMidiClockMode() {
  return Boolean(bleMidiCharacteristic) && !isEsp32LinkMode();
}

function bleMidiClockIntervalMs() {
  const bpm = Math.max(LINK_TEMPO_MIN, Math.min(LINK_TEMPO_MAX, Number(linkTempo) || 120));
  return 60000 / (bpm * 24);
}

function enqueueBleMidiMessage(message, shouldSend = () => true) {
  const write = bleMidiClockWriteChain
    .catch(() => false)
    .then(() => {
      if (!bleMidiCharacteristic || !shouldSend()) return false;
      return writeBleCharacteristic(bleMidiCharacteristic, encodeBleMidiPacket(message));
    });
  bleMidiClockWriteChain = write.catch(() => false);
  return write;
}

function scheduleBleMidiClock(token) {
  if (token !== bleMidiClockToken || !bleMidiClockRunning || !isBleMidiClockMode()) return;

  const delay = Math.max(0, bleMidiClockNextDue - performance.now());
  bleMidiClockTimer = window.setTimeout(() => {
    if (token !== bleMidiClockToken || !bleMidiClockRunning || !isBleMidiClockMode()) return;

    const now = performance.now();
    bleMidiClockPulseCount += 1;
    if (bleMidiClockPulseCount % 24 === 0) {
      const quarterBeat = Math.floor(bleMidiClockPulseCount / 24) - 1;
      updateLinkBeat(quarterBeat % 4);
      if (linkMetronomeEnabled) playMetronomeClick(quarterBeat % 4 === 0);
    }

    void enqueueBleMidiMessage(Uint8Array.of(0xF8), () =>
      token === bleMidiClockToken && bleMidiClockRunning && isBleMidiClockMode());

    const interval = bleMidiClockIntervalMs();
    bleMidiClockNextDue += interval;
    if (bleMidiClockNextDue <= now) {
      bleMidiClockNextDue = now + interval;
    }
    scheduleBleMidiClock(token);
  }, delay);
}

async function stopBleMidiClock(sendStop = false) {
  const wasRunning = bleMidiClockRunning;
  bleMidiClockRunning = false;
  bleMidiClockToken += 1;
  if (bleMidiClockTimer) window.clearTimeout(bleMidiClockTimer);
  bleMidiClockTimer = undefined;
  bleMidiClockNextDue = 0;
  bleMidiClockPulseCount = 0;

  if (sendStop && wasRunning && bleMidiCharacteristic) {
    await enqueueBleMidiMessage(Uint8Array.of(0xFC));
  } else {
    await bleMidiClockWriteChain.catch(() => false);
  }
}

async function startBleMidiClock() {
  if (!isBleMidiClockMode()) {
    setBleLinkStatus('请先关闭 ESP32 LINK，再使用 BLE MIDI PPQN 同步');
    return false;
  }

  await stopBleMidiClock(false);
  const started = await enqueueBleMidiMessage(Uint8Array.of(0xFA));
  if (!started) return false;

  bleMidiClockRunning = true;
  bleMidiClockPulseCount = 0;
  updateLinkBeat(0);
  bleMidiClockNextDue = performance.now() + bleMidiClockIntervalMs();
  const token = bleMidiClockToken;
  scheduleBleMidiClock(token);
  return true;
}

async function sendLinkBridgeCommand(command, payload = []) {
  if (!linkBridgeCharacteristic) return false;
  return writeBleCharacteristic(linkBridgeCharacteristic, Uint8Array.from([command, ...payload]));
}

function midiMessageLength(status) {
  if (status >= 0xF8) return 1;
  if (status === 0xF1 || status === 0xF3 || status === 0xF9 || status === 0xFD) return 2;
  if (status === 0xF2) return 3;
  const type = status & 0xF0;
  if (type === 0xC0 || type === 0xD0) return 2;
  if (type >= 0x80 && type <= 0xE0) return 3;
  return 1;
}

function decodeBleMidiPacket(value) {
  const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (bytes.length < 2 || !(bytes[0] & 0x80)) return [];
  const messages = [];
  const timestampHigh = bytes[0] & 0x3F;
  let runningStatus = 0;
  let index = 1;
  while (index < bytes.length) {
    if (!(bytes[index] & 0x80)) {
      index++;
      continue;
    }
    const timestamp = (timestampHigh << 7) | (bytes[index] & 0x7F);
    index++;
    if (index >= bytes.length) break;
    let status = bytes[index];
    if (status >= 0xF8) {
      messages.push({ timestamp, bytes: Uint8Array.of(status) });
      index++;
      continue;
    }
    if (status & 0x80) {
      runningStatus = status;
      index++;
    } else if (!runningStatus) {
      index++;
      continue;
    } else {
      status = runningStatus;
    }
    const length = midiMessageLength(status);
    const message = [status];
    while (message.length < length && index < bytes.length) {
      const byte = bytes[index];
      if (byte & 0x80) {
        if (byte >= 0xF8) {
          messages.push({ timestamp, bytes: Uint8Array.of(byte) });
          index++;
          continue;
        }
        break;
      }
      message.push(byte);
      index++;
    }
    if (message.length === length) messages.push({ timestamp, bytes: Uint8Array.from(message) });
  }
  return messages;
}

function parseUint16LE(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function parseUint32LE(bytes, offset) {
  return (bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] * 0x1000000)) >>> 0;
}

function renderLinkBridgeBeat() {
  if (!linkBridgeCharacteristic || !linkBridgeClock.receivedAt) return;

  const now = performance.now();
  const elapsedBeats = linkBridgeClock.playing
    ? ((now - linkBridgeClock.receivedAt) * linkBridgeClock.tempo) / 60000
    : 0;
  const beat = linkBridgeClock.beat + Math.max(0, elapsedBeats);
  const beatIndex = ((Math.floor(beat) % 4) + 4) % 4;

  if (!linkBridgeClock.playing) {
    linkLastDeviceBeat = -1;
    updateLinkBeat(0);
    return;
  }

  if (beatIndex !== linkLastDeviceBeat) {
    linkLastDeviceBeat = beatIndex;
    updateLinkBeat(beatIndex);
    if (linkMetronomeEnabled) playMetronomeClick(beatIndex === 0);
  }
}

function startLinkBridgeBeatTimer() {
  if (linkBridgeBeatTimer) return;
  linkBridgeBeatTimer = window.setInterval(renderLinkBridgeBeat, 20);
}

function stopLinkBridgeBeatTimer() {
  if (!linkBridgeBeatTimer) return;
  window.clearInterval(linkBridgeBeatTimer);
  linkBridgeBeatTimer = undefined;
}

function setEspWifiStatus(message) {
  espWifiStatus.textContent = message;
}

function updateEspWifiUi() {
  const bridgeReady = Boolean(linkBridgeCharacteristic);
  espWifiScanButton.disabled = !bridgeReady;
  espWifiNetworkSelect.disabled = !bridgeReady || !espWifiNetworks.length;
  espWifiPassword.disabled = !bridgeReady;
  espWifiSaveButton.disabled = !bridgeReady || !espWifiNetworkSelect.value;

  if (!bridgeReady) {
    setEspWifiStatus(linkBridgeDiscoveryError || '先连接 ESP32 的 BLE MIDI');
    return;
  }
  if (espWifiState.connected) {
    setEspWifiStatus(`已连接 ${espWifiState.ssid || 'WiFi'}${espWifiState.ip ? ` · ${espWifiState.ip}` : ''}`);
  } else if (espWifiState.started) {
    setEspWifiStatus(`正在连接 ${espWifiState.ssid || 'WiFi'}…`);
  } else if (espWifiState.ssid) {
    setEspWifiStatus(`已保存 ${espWifiState.ssid} · 未连接`);
  } else {
    setEspWifiStatus('尚未配置 WiFi');
  }
}

function renderEspWifiNetworks() {
  const previousValue = espWifiNetworkSelect.value;
  espWifiNetworkSelect.replaceChildren();
  if (!espWifiNetworks.length) {
    espWifiNetworkSelect.append(new Option('先点击扫描 WiFi', ''));
  } else {
    espWifiNetworkSelect.append(new Option('选择 WiFi 网络', ''));
    espWifiNetworks.forEach(({ ssid, rssi }) => {
      const signal = Number.isFinite(rssi) ? ` · ${rssi} dBm` : '';
      espWifiNetworkSelect.append(new Option(`${ssid}${signal}`, ssid));
    });
  }
  if (espWifiNetworks.some(({ ssid }) => ssid === previousValue)) {
    espWifiNetworkSelect.value = previousValue;
  }
  updateEspWifiUi();
}

function handleEspWifiStatus(bytes) {
  if (bytes.length < 4) return;
  const flags = bytes[1];
  const ssidLength = bytes[2];
  const ipLength = bytes[3];
  const end = 4 + ssidLength + ipLength;
  if (end > bytes.length) return;
  const decoder = new TextDecoder();
  espWifiState = {
    configured: Boolean(flags & 0x01),
    started: Boolean(flags & 0x02),
    connected: Boolean(flags & 0x04),
    ssid: decoder.decode(bytes.slice(4, 4 + ssidLength)),
    ip: decoder.decode(bytes.slice(4 + ssidLength, end)),
  };
  updateEspWifiUi();
}

function handleEspWifiScan(bytes) {
  if (bytes.length < 5) return;
  const index = bytes[1];
  const total = bytes[2];
  const rssi = bytes[3] > 127 ? bytes[3] - 256 : bytes[3];
  const ssidLength = bytes[4];
  if (5 + ssidLength > bytes.length) return;
  if (index === 0 || total !== espWifiScanExpected) espWifiNetworks = [];
  espWifiScanExpected = total;
  const ssid = new TextDecoder().decode(bytes.slice(5, 5 + ssidLength));
  if (ssid) espWifiNetworks[index] = { ssid, rssi };
  espWifiNetworks = espWifiNetworks.filter(Boolean);
  renderEspWifiNetworks();
  if (total === 0) setEspWifiStatus('没有发现 WiFi 网络');
  else if (espWifiNetworks.length >= total) setEspWifiStatus(`发现 ${total} 个 WiFi 网络`);
}

function handleEspWifiResult(bytes) {
  if (bytes.length < 2) return;
  const messages = {
    0: 'WiFi 操作已完成',
    1: 'WiFi 扫描启动失败',
    2: 'WiFi 扫描失败',
    3: 'WiFi 名称或密码格式不正确',
    4: 'WiFi 配置保存失败',
    5: 'WiFi 连接启动失败',
  };
  const message = messages[bytes[1]] || `WiFi 操作失败 (${bytes[1]})`;
  setEspWifiStatus(message);
}

function handleLinkBridgeStatus(value) {
  const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (!bytes.length) return;
  if (bytes[0] === 0xa2) {
    handleEspWifiStatus(bytes);
    return;
  }
  if (bytes[0] === 0xa3) {
    handleEspWifiScan(bytes);
    return;
  }
  if (bytes[0] === 0xa4) {
    handleEspWifiResult(bytes);
    return;
  }
  if (bytes.length < 7 || bytes[0] !== LINK_BRIDGE_STATUS_MAGIC) return;
  const flags = bytes[1];
  const phase = parseUint16LE(bytes, 5) / 1000;
  const tempo = parseUint16LE(bytes, 3) / 10;
  const beat = bytes.length >= 11 ? parseUint32LE(bytes, 7) / 1000 : phase;
  linkDeviceState = {
    enabled: Boolean(flags & 0x01),
    wifi: Boolean(flags & 0x02),
    playing: Boolean(flags & 0x04),
    peers: bytes[2],
    tempo,
    phase,
  };
  linkTempo = Math.max(LINK_TEMPO_MIN, Math.min(LINK_TEMPO_MAX, tempo || linkTempo));
  linkPlaying = linkDeviceState.playing;
  linkBridgeClock = {
    beat,
    tempo: linkTempo,
    receivedAt: performance.now(),
    playing: linkPlaying,
  };
  startLinkBridgeBeatTimer();
  renderLinkBridgeBeat();
  const state = linkDeviceState.enabled
    ? (linkDeviceState.wifi ? `LINK 已连接 · ${linkDeviceState.peers} 个设备` : 'LINK 已开启 · 等待 WiFi')
    : 'BLE MIDI 已连接 · LINK 未开启';
  setBleLinkStatus(state);
  updateLinkUi();
}

function playMetronomeClick(accent) {
  if (!linkMetronomeEnabled) return;
  const AudioContextConstructor = getAudioContextConstructor();
  if (!AudioContextConstructor) return;
  if (!linkAudioContext) linkAudioContext = new AudioContextConstructor();
  void linkAudioContext.resume();
  const oscillator = linkAudioContext.createOscillator();
  const gain = linkAudioContext.createGain();
  oscillator.frequency.value = accent ? 1320 : 880;
  gain.gain.setValueAtTime(accent ? 0.12 : 0.07, linkAudioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, linkAudioContext.currentTime + 0.045);
  oscillator.connect(gain).connect(linkAudioContext.destination);
  oscillator.start();
  oscillator.stop(linkAudioContext.currentTime + 0.05);
}

function updateLinkBeat(index) {
  linkBeatIndex = ((index % 4) + 4) % 4;
  Array.from(linkBeatGrid.children).forEach((dot, dotIndex) => {
    dot.classList.toggle('is-active', dotIndex === linkBeatIndex);
  });
}

function stopLocalLinkBeat() {
  if (linkBeatTimer) clearTimeout(linkBeatTimer);
  linkBeatTimer = undefined;
}

function scheduleLocalLinkBeat() {
  stopLocalLinkBeat();
  if (!linkPlaying || linkBridgeCharacteristic) return;
  const interval = 60000 / Math.max(LINK_TEMPO_MIN, Math.min(LINK_TEMPO_MAX, linkTempo));
  updateLinkBeat(linkBeatIndex);
  playMetronomeClick(linkBeatIndex === 0);
  linkBeatTimer = setTimeout(() => {
    linkBeatIndex = (linkBeatIndex + 1) % 4;
    scheduleLocalLinkBeat();
  }, interval);
}

function setLinkPlaying(playing, resetBeat = false) {
  linkPlaying = playing;
  if (resetBeat) updateLinkBeat(0);
  if (linkPlaying && !linkBridgeCharacteristic) scheduleLocalLinkBeat();
  else stopLocalLinkBeat();
  updateLinkUi();
}

function updateTempoFromMidiClock() {
  if (linkClockIntervals.length < 4) return;
  const average = linkClockIntervals.reduce((sum, value) => sum + value, 0) / linkClockIntervals.length;
  const bpm = 60000 / (average * 24);
  if (Number.isFinite(bpm) && bpm >= LINK_TEMPO_MIN && bpm <= LINK_TEMPO_MAX) {
    linkTempo = bpm;
    updateLinkUi();
  }
}

function handleBleMidiMessage(message) {
  const bytes = message.bytes;
  if (!bytes.length) return;
  const status = bytes[0];
  if (status === 0xF8) {
    const now = performance.now();
    if (linkLastClockTime > 0) {
      const interval = now - linkLastClockTime;
      if (interval > 5 && interval < 2000) {
        linkClockIntervals.push(interval);
        if (linkClockIntervals.length > 24) linkClockIntervals.shift();
        updateTempoFromMidiClock();
      }
    }
    linkLastClockTime = now;
    linkClockPulses++;
    updateLinkBeat(Math.floor(linkClockPulses / 24) % 4);
    return;
  }
  if (status === 0xFA || status === 0xFB) {
    linkClockPulses = status === 0xFA ? 0 : linkClockPulses;
    linkLastClockTime = 0;
    setLinkPlaying(true, status === 0xFA);
    return;
  }
  if (status === 0xFC) {
    setLinkPlaying(false);
    return;
  }
  if ((status & 0xF0) === 0xB0 && bytes[1] === 1 && bytes.length >= 3) {
    const deviceTempo = 20 + bytes[2];
    linkTempo = Math.max(LINK_TEMPO_MIN, Math.min(LINK_TEMPO_MAX, deviceTempo));
    updateLinkUi();
  }
}

function handleBleMidiNotification(event) {
  const value = event.target.value;
  const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (bytes.length && bytes[0] >= 0xA1 && bytes[0] <= 0xA4) {
    handleLinkBridgeStatus(value);
    return;
  }
  decodeBleMidiPacket(value).forEach(handleBleMidiMessage);
}

function handleLinkBridgeNotification(event) {
  handleLinkBridgeStatus(event.target.value);
}

function handleBleMidiDisconnect() {
  bleMidiCharacteristic = undefined;
  linkBridgeCharacteristic = undefined;
  linkBridgeDiscoveryError = '';
  stopLinkBridgeBeatTimer();
  linkBridgeClock = { beat: 0, tempo: 120, receivedAt: 0, playing: false };
  bleMidiServer = undefined;
  bleMidiDevice = undefined;
  linkDeviceState = { enabled: false, wifi: false, playing: false, peers: 0, tempo: 120, phase: 0 };
  espWifiState = { configured: false, started: false, connected: false, ssid: '', ip: '' };
  espWifiNetworks = [];
  espWifiScanExpected = 0;
  renderEspWifiNetworks();
  linkLastDeviceBeat = -1;
  setLinkPlaying(false);
  linkPeerCount.textContent = '—';
  bleMidiDeviceName.textContent = '未连接';
  setBleLinkStatus('BLE MIDI 已断开');
  updateLinkUi();
}

async function connectBleMidi() {
  if (!navigator.bluetooth) {
    setBleLinkStatus(browserMessage('Web Bluetooth'));
    return;
  }
  bleMidiConnectButton.disabled = true;
  setBleLinkStatus('请在浏览器设备窗口中选择 HOHO 蓝牙设备…');
  try {
    bleMidiDevice = await navigator.bluetooth.requestDevice({
      filters: [{ services: [BLE_MIDI_SERVICE_UUID] }],
      // The web bridge uses the existing BLE MIDI characteristic. Do not
      // request the old custom service: macOS/Chromium can cache that GATT
      // database across firmware updates.
      optionalServices: [BLE_MIDI_SERVICE_UUID],
    });
    bleMidiDevice.addEventListener('gattserverdisconnected', handleBleMidiDisconnect);
    bleMidiServer = await bleMidiDevice.gatt.connect();
    const service = await bleMidiServer.getPrimaryService(BLE_MIDI_SERVICE_UUID);
    bleMidiCharacteristic = await service.getCharacteristic(BLE_MIDI_CHARACTERISTIC_UUID);
    if (bleMidiCharacteristic.properties.notify) {
      await bleMidiCharacteristic.startNotifications();
      bleMidiCharacteristic.addEventListener('characteristicvaluechanged', handleBleMidiNotification);
    }

    // New firmware advertises bridge capability by returning an A1 status
    // packet from the stable BLE MIDI characteristic. Older firmware returns
    // no data, so it remains ordinary BLE MIDI only.
    linkBridgeCharacteristic = undefined;
    linkBridgeDiscoveryError = '';
    try {
      const bridgeStatus = await bleMidiCharacteristic.readValue();
      const bytes = new Uint8Array(bridgeStatus.buffer, bridgeStatus.byteOffset, bridgeStatus.byteLength);
      if (bytes[0] === LINK_BRIDGE_STATUS_MAGIC) {
        linkBridgeCharacteristic = bleMidiCharacteristic;
        handleLinkBridgeStatus(bridgeStatus);
      } else {
        linkBridgeDiscoveryError = '未找到 WiFi 桥接特征';
      }
    } catch (error) {
      linkBridgeDiscoveryError = `WiFi 桥接读取失败：${error.message || error}`;
    }

    bleMidiDeviceName.textContent = bleMidiDevice.name || 'BLE MIDI';
    setBleLinkStatus(linkBridgeCharacteristic
      ? 'BLE MIDI 已连接 · 等待 Link 状态'
      : `BLE MIDI 已连接 · ${linkBridgeDiscoveryError || '未找到 WiFi 桥接特征'}`);
    updateLinkUi();
  } catch (error) {
    bleMidiCharacteristic = undefined;
    linkBridgeCharacteristic = undefined;
    linkBridgeDiscoveryError = '';
    bleMidiServer = undefined;
    bleMidiDevice = undefined;
    if (error.name === 'NotFoundError') setBleLinkStatus('未选择 BLE MIDI 设备');
    else setBleLinkStatus(`BLE MIDI 连接失败：${error.message || error}`);
    updateLinkUi();
  }
}

async function disconnectBleMidi() {
  await stopBleMidiClock(false);
  if (bleMidiCharacteristic?.properties.notify) {
    try { await bleMidiCharacteristic.stopNotifications(); } catch { /* already disconnected */ }
    bleMidiCharacteristic.removeEventListener('characteristicvaluechanged', handleBleMidiNotification);
  }
  if (linkBridgeCharacteristic && linkBridgeCharacteristic !== bleMidiCharacteristic && linkBridgeCharacteristic.properties.notify) {
    try { await linkBridgeCharacteristic.stopNotifications(); } catch { /* already disconnected */ }
    linkBridgeCharacteristic.removeEventListener('characteristicvaluechanged', handleLinkBridgeNotification);
  }
  if (bleMidiDevice?.gatt?.connected) bleMidiDevice.gatt.disconnect();
  handleBleMidiDisconnect();
}

bleMidiConnectButton.addEventListener('click', () => void connectBleMidi());
bleMidiDisconnectButton.addEventListener('click', () => void disconnectBleMidi());
espWifiScanButton.addEventListener('click', async () => {
  if (!linkBridgeCharacteristic) return;
  espWifiNetworks = [];
  espWifiScanExpected = 0;
  renderEspWifiNetworks();
  setEspWifiStatus('正在扫描 WiFi…');
  espWifiScanButton.disabled = true;
  try {
    await sendLinkBridgeCommand(0x10);
  } catch (error) {
    setEspWifiStatus(`WiFi 扫描失败：${error.message || error}`);
    updateEspWifiUi();
  }
});
espWifiNetworkSelect.addEventListener('change', () => updateEspWifiUi());
espWifiSaveButton.addEventListener('click', async () => {
  const ssid = espWifiNetworkSelect.value;
  const password = espWifiPassword.value;
  if (!ssid || !linkBridgeCharacteristic) return;
  if (password.length > 64) {
    setEspWifiStatus('密码不能超过 64 个字符');
    return;
  }
  const ssidBytes = new TextEncoder().encode(ssid);
  const passwordBytes = new TextEncoder().encode(password);
  if (ssidBytes.length > 32 || passwordBytes.length > 64) {
    setEspWifiStatus('WiFi 名称或密码过长');
    return;
  }
  espWifiSaveButton.disabled = true;
  setEspWifiStatus(`正在保存并连接 ${ssid}…`);
  try {
    await sendLinkBridgeCommand(0x11, [ssidBytes.length, ...ssidBytes, passwordBytes.length, ...passwordBytes]);
  } catch (error) {
    setEspWifiStatus(`WiFi 配置失败：${error.message || error}`);
    updateEspWifiUi();
  }
});
linkEnableButton.addEventListener('click', async () => {
  const enabled = !(linkBridgeCharacteristic && linkDeviceState.enabled);
  try {
    if (linkBridgeCharacteristic) {
      if (enabled) {
        await stopBleMidiClock(true);
      }
      await sendLinkBridgeCommand(0x01, [enabled ? 1 : 0]);
      linkDeviceState.enabled = enabled;
      if (enabled) {
        setLinkPlaying(false);
      }
      updateLinkUi();
    } else if (await sendBleMidiMessage(Uint8Array.of(0x9F, 0x02, 0x7F))) {
      setBleLinkStatus('已发送 LINK 切换；旧固件无法回读状态');
    }
  } catch (error) {
    setBleLinkStatus(`LINK 切换失败：${error.message || error}`);
  }
});
linkPlayButton.addEventListener('click', async () => {
  try {
    if (isEsp32LinkMode()) {
      await sendLinkBridgeCommand(0x03);
      return;
    }
    if (linkBridgeCharacteristic) {
      if (await startBleMidiClock()) setLinkPlaying(true, true);
    } else if (await sendBleMidiMessage(Uint8Array.of(0xFA))) {
      setLinkPlaying(true, true);
    }
  } catch (error) {
    setBleLinkStatus(`发送 PLAY 失败：${error.message || error}`);
  }
});
linkStopButton.addEventListener('click', async () => {
  try {
    if (isEsp32LinkMode()) {
      await sendLinkBridgeCommand(0x04);
      return;
    }
    if (linkBridgeCharacteristic) {
      await stopBleMidiClock(true);
      setLinkPlaying(false);
    } else if (await sendBleMidiMessage(Uint8Array.of(0xFC))) {
      setLinkPlaying(false);
    }
  } catch (error) {
    setBleLinkStatus(`发送 STOP 失败：${error.message || error}`);
  }
});
linkMetronomeButton.addEventListener('click', () => {
  linkMetronomeEnabled = !linkMetronomeEnabled;
  updateLinkUi();
  if (linkMetronomeEnabled && linkPlaying && !linkBridgeCharacteristic) playMetronomeClick(linkBeatIndex === 0);
});
async function flushLinkTempoCommand() {
  if (linkTempoSendInFlight || !linkTempoSendPending) return;
  linkTempoSendInFlight = true;
  linkTempoSendPending = false;
  const tempo = linkTempo;
  try {
    if (isEsp32LinkMode()) {
      const tenths = Math.round(tempo * 10);
      await sendLinkBridgeCommand(0x02, [tenths & 0xFF, (tenths >> 8) & 0xFF]);
    } else if (!linkBridgeCharacteristic) {
      const deviceValue = Math.max(0, Math.min(127, Math.round(tempo - 20)));
      await sendBleMidiMessage(Uint8Array.from([0xBF, 0x01, deviceValue]));
      if (tempo > 147) setBleLinkStatus('网页 Tempo 可到 300；旧 ESP32 MIDI 控制映射上限为 147 BPM');
    }
  } catch (error) {
    setBleLinkStatus(`发送 Tempo 失败：${error.message || error}`);
  } finally {
    linkTempoSendInFlight = false;
    if (linkTempoSendPending) void flushLinkTempoCommand();
  }
}

linkTempoSlider.addEventListener('input', () => {
  linkTempo = Number(linkTempoSlider.value);
  if (bleMidiClockRunning) {
    bleMidiClockNextDue = Math.min(bleMidiClockNextDue, performance.now() + bleMidiClockIntervalMs());
  }
  updateLinkUi();
  if (!bleMidiCharacteristic) return;
  linkTempoSendPending = true;
  if (linkTempoSendTimer) window.clearTimeout(linkTempoSendTimer);
  linkTempoSendTimer = window.setTimeout(() => {
    linkTempoSendTimer = undefined;
    void flushLinkTempoCommand();
  }, 50);
});
renderEspWifiNetworks();
updateLinkUi();

async function readSerial() {
  if (!serialPort?.readable || monitorRunning) return;
  monitorRunning = true;
  monitorState.textContent = 'RUNNING';
  monitorState.style.color = 'var(--accent)';
  serialReader = serialPort.readable.getReader();
  try {
    while (monitorRunning) {
      const { value, done } = await serialReader.read();
      if (done) break;
      if (value) addBytes('<', value);
    }
  } catch (error) {
    if (monitorRunning) addMessage(`读取结束：${error.message}`);
  } finally {
    serialReader.releaseLock();
    serialReader = undefined;
    monitorRunning = false;
    monitorState.textContent = 'STOPPED';
    monitorState.style.color = 'var(--danger)';
  }
}

async function stopReading() {
  monitorRunning = false;
  if (serialReader) await serialReader.cancel();
  monitorState.textContent = 'STOPPED';
  monitorState.style.color = 'var(--danger)';
}

startMonitor.addEventListener('click', () => readSerial());
stopMonitor.addEventListener('click', () => stopReading());

function serialPortUsbId(port) {
  const info = port.getInfo();
  return info.usbVendorId && info.usbProductId
    ? `${info.usbVendorId.toString(16).padStart(4, '0')}:${info.usbProductId.toString(16).padStart(4, '0')}`
    : '';
}

async function findAuthorizedGohoSerialPort() {
  const ports = await navigator.serial.getPorts();
  let usbDevices = [];
  if ('usb' in navigator) {
    try { usbDevices = await navigator.usb.getDevices(); } catch { /* WebUSB permission is optional. */ }
  }
  const matches = ports.filter((port) => {
    const info = port.getInfo();
    const usbDevice = usbDevices.find((device) => (
      device.vendorId === info.usbVendorId && device.productId === info.usbProductId
    ));
    const usbName = `${usbDevice?.manufacturerName || ''} ${usbDevice?.productName || ''}`;
    const hasGohoName = /GOHO/i.test(usbName);
    const hasGohoId = info.usbVendorId === GOHO_USB_VENDOR_ID && info.usbProductId === GOHO_USB_PRODUCT_ID;
    return hasGohoName || hasGohoId;
  });
  return matches[0];
}

async function closeCurrentSerialPort() {
  await stopReading();
  if (serialWriter) {
    try { serialWriter.releaseLock(); } catch { /* already released */ }
    serialWriter = undefined;
  }
  if (serialPort) {
    try { await serialPort.close(); } catch { /* device may already be disconnected */ }
    serialPort = undefined;
  }
}

async function handleSerialPortDisconnect(port) {
  if (serialPort !== port) return;
  try { await stopReading(); } catch { /* the device is already gone */ }
  if (serialWriter) {
    try { serialWriter.releaseLock(); } catch { /* already released */ }
    serialWriter = undefined;
  }
  serialPort = undefined;
  serialButton.textContent = '选择 CDC 设备';
  serialStatus.textContent = 'CDC 设备已断开';
  setAudioStatus('USB Audio / CDC 设备已断开，请检查固件或 USB 连接');
}

async function connectGohoSerialAutomatically() {
  if (!('serial' in navigator)) throw new Error(browserMessage('Web Serial'));
  let port = await findAuthorizedGohoSerialPort();
  if (!port) {
    // The browser requires one user-approved chooser the first time. The
    // filter keeps the chooser limited to the GOHO CDC VID/PID.
    port = await navigator.serial.requestPort({
      filters: [{ usbVendorId: GOHO_USB_VENDOR_ID, usbProductId: GOHO_USB_PRODUCT_ID }],
    });
  }
  if (serialPort === port && serialWriter && serialPort.readable) return serialPort;
  if (serialPort) await closeCurrentSerialPort();
  serialPort = port;
  if (!serialPort.readable) await serialPort.open({ baudRate: Number(baudRate.value) });
  serialWriter = serialPort.writable.getWriter();
  monitorPanel.hidden = false;
  serialButton.textContent = '断开串口';
  const usbId = serialPortUsbId(serialPort);
  serialStatus.textContent = `已自动连接：${portName(serialPort)}${usbId ? ` · USB ${usbId}` : ''}，等待数据`;
  addMessage(`自动连接 GOHO CDC：${portName(serialPort)}${usbId ? ` · USB ${usbId}` : ''}`);
  readSerial();
  return serialPort;
}

enterVirtualDiskButton.addEventListener('click', async () => {
  enterVirtualDiskButton.disabled = true;
  setVirtualDiskStatus('正在自动寻找名称含 GOHO 的 CDC 设备…');
  try {
    if (serialPort) {
      setVirtualDiskStatus('正在断开网页 CDC…');
      await closeCurrentSerialPort();
    }
    await connectGohoSerialAutomatically();
    await sendVirtualDiskCommand();
  } catch (error) {
    const message = String(error.message || error);
    setVirtualDiskStatus(error.name === 'NotFoundError'
      ? '未找到 GOHO CDC 设备；首次使用请在浏览器授权窗口中选择它'
      : /busy|already in use|invalidstate|networkerror|access/i.test(message)
        ? 'CDC 被其他程序占用；网页不能替 VSCode 等程序强制断开'
        : `一键进入失败：${message}`);
  } finally {
    enterVirtualDiskButton.disabled = false;
  }
});

serialButton.addEventListener('click', async () => {
  if (!('serial' in navigator)) {
    serialStatus.textContent = browserMessage('Web Serial');
    return;
  }
  try {
    if (serialPort) {
      await stopReading();
      if (serialWriter) {
        serialWriter.releaseLock();
        serialWriter = undefined;
      }
      await serialPort.close();
      serialPort = undefined;
      serialButton.textContent = '选择 CDC 设备';
      serialStatus.textContent = '已断开';
      return;
    }
    // Always open the browser chooser so the user explicitly selects the device.
    // Do not silently open the first previously-authorized port from the list.
    serialPort = await navigator.serial.requestPort();
    await serialPort.open({ baudRate: Number(baudRate.value) });
    serialWriter = serialPort.writable.getWriter();
    monitorPanel.hidden = false;
    serialButton.textContent = '断开串口';
    const selectedPortInfo = serialPort.getInfo();
    const usbId = selectedPortInfo.usbVendorId && selectedPortInfo.usbProductId
      ? ` · USB ${selectedPortInfo.usbVendorId.toString(16).padStart(4, '0')}:${selectedPortInfo.usbProductId.toString(16).padStart(4, '0')}`
      : '';
    serialStatus.textContent = `已连接：${portName(serialPort)}${usbId}，等待数据`;
    addMessage(`串口已连接：${portName(serialPort)}${usbId}，波特率 ${baudRate.value}`);
    readSerial();
  } catch (error) {
    serialStatus.textContent = error.name === 'NotFoundError' ? '未选择设备' : `连接失败：${error.message}`;
    serialPort = undefined;
    serialWriter = undefined;
  }
});


function parseHex(value) {
  const tokens = value.trim().replaceAll(',', ' ').split(/\s+/).filter(Boolean);
  if (!tokens.length) return new Uint8Array();
  const bytes = tokens.map((token) => {
    const normalized = token.replace(/^0x/i, '');
    if (!/^[0-9a-f]{1,2}$/i.test(normalized)) throw new Error(`无效 HEX：${token}`);
    return Number.parseInt(normalized, 16);
  });
  return new Uint8Array(bytes);
}

function appendLineEnding(bytes) {
  if (lineEnding.value === 'lf') return new Uint8Array([...bytes, 0x0a]);
  if (lineEnding.value === 'crlf') return new Uint8Array([...bytes, 0x0d, 0x0a]);
  return bytes;
}

sendForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!serialWriter || !sendInput.value) return;
  try {
    let bytes = sendFormat.value === 'hex' ? parseHex(sendInput.value) : new TextEncoder().encode(sendInput.value);
    bytes = appendLineEnding(bytes);
    await serialWriter.write(bytes);
    addBytes('>', bytes);
    sendInput.value = '';
  } catch (error) {
    addMessage(`发送失败：${error.message}`);
  }
});

sendFormat.addEventListener('change', () => {
  sendInput.placeholder = sendFormat.value === 'hex' ? 'HEX：01 03 00 00' : 'TXT 文本';
});
receiveFormat.addEventListener('change', refreshLog);
clearLog.addEventListener('click', () => {
  receivedChunks = [];
  refreshLog();
});

if ('usb' in navigator) {
  navigator.usb.addEventListener('connect', refreshUsbDevices);
  navigator.usb.addEventListener('disconnect', refreshUsbDevices);
}
if ('serial' in navigator) {
  navigator.serial.addEventListener('connect', refreshSerialDevices);
  navigator.serial.addEventListener('disconnect', (event) => {
    void handleSerialPortDisconnect(event.target);
    void refreshSerialDevices();
  });
}

function initSpaceScene() {
  const canvas = document.querySelector('#spaceCanvas');
  const backgroundCanvas = document.querySelector('#backgroundCanvas');
  const labelLayer = document.querySelector('#worldLabels');
  if (!canvas) return;
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) {
    document.querySelector('.space-app')?.classList.add('no-webgl');
    return;
  }

  // The space is deliberately sparse: a few bodies with very different scales,
  // placed at real depths instead of a row of equally-sized decorations.
  const bodies = [
    { key: 'tools', position: [-5, -4, -56], radius: 12.5, colorA: [0.08, 0.28, 0.62], colorB: [0.15, 0.78, 0.98], glow: 1.35, spin: 0.00012, seed: 1.2 },
    { key: 'eurorack', position: [-34, 12, -124], radius: 6.6, colorA: [0.08, 0.18, 0.42], colorB: [0.20, 0.70, 0.98], glow: 0.9, spin: -0.00018, seed: 2.8 },
    { key: 'fx', position: [34, -16, -92], radius: 4.3, colorA: [0.42, 0.05, 0.20], colorB: [1.00, 0.26, 0.66], glow: 1.2, spin: 0.00024, seed: 4.4 },
    { key: 'vst', position: [18, 30, -190], radius: 8.2, colorA: [0.14, 0.06, 0.38], colorB: [0.65, 0.38, 1.00], glow: 1.15, spin: 0.00010, seed: 6.1 },
    { key: 'max', position: [-60, -24, -175], radius: 2.0, colorA: [0.12, 0.35, 0.08], colorB: [0.58, 1.00, 0.34], glow: 0.8, spin: -0.00031, seed: 7.7 },
    { key: 'macos', position: [-12, 48, -270], radius: 3.8, colorA: [0.05, 0.20, 0.42], colorB: [0.32, 0.70, 1.00], glow: 0.8, spin: 0.00014, seed: 9.2 },
    { key: 'neutron', position: [76, 24, -250], radius: 1.25, colorA: [0.34, 0.06, 0.45], colorB: [1.00, 0.26, 0.86], glow: 1.5, spin: 0.00045, seed: 11.3 },
    { key: 'satellite', parent: 'tools', orbit: 25, orbitTilt: 0.46, orbitSpeed: 0.00026, orbitPhase: 1.4, position: [0, 0, 0], radius: 1.5, colorA: [0.32, 0.18, 0.06], colorB: [1.00, 0.72, 0.26], glow: 0.7, spin: 0.00038, seed: 13.5 },
  ];

  const stars = [];
  let seed = 1837;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Far stars: distributed in a true 3D shell so turning the camera reveals new depth layers.
  for (let index = 0; index < 1900; index += 1) {
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    const radius = 220 + random() * 520;
    const tint = index % 19 === 0 ? [0.44, 0.76, 1.0] : index % 23 === 0 ? [1.0, 0.46, 0.74] : [0.64 + random() * .34, 0.70 + random() * .28, 1.0];
    stars.push(
      Math.sin(phi) * Math.cos(theta) * radius,
      Math.cos(phi) * radius,
      Math.sin(phi) * Math.sin(theta) * radius,
      1.2 + random() * 3.8,
      tint[0], tint[1], tint[2], .45 + random() * .55,
    );
  }
  // Near dust gives the camera movement visible parallax without making the scene crowded.
  for (let index = 0; index < 300; index += 1) {
    const theta = random() * Math.PI * 2;
    const radius = 65 + random() * 210;
    const z = -40 - random() * 260;
    const tint = index % 4 === 0 ? [0.30, 0.66, 1.0] : index % 7 === 0 ? [0.92, 0.35, 0.75] : [0.42, 0.48, 0.82];
    stars.push(Math.cos(theta) * radius, (random() - .5) * 130, z, 1.8 + random() * 4.8, tint[0], tint[1], tint[2], .10 + random() * .24);
  }

  const vertexShader = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    uniform mat4 uProjection;
    uniform mat4 uView;
    uniform mat4 uModel;
    varying vec3 vNormal;
    varying vec3 vWorld;
    varying vec3 vLocal;
    void main() {
      vec4 world = uModel * vec4(aPosition, 1.0);
      vNormal = normalize((uModel * vec4(aNormal, 0.0)).xyz);
      vWorld = world.xyz;
      vLocal = aPosition;
      gl_Position = uProjection * uView * world;
    }
  `;
  const fragmentShader = `
    precision mediump float;
    uniform vec3 uColorA;
    uniform vec3 uColorB;
    uniform vec3 uLight;
    uniform vec3 uEye;
    uniform float uGlow;
    uniform float uSelected;
    uniform float uPulse;
    uniform float uSeed;
    uniform float uTime;
    varying vec3 vNormal;
    varying vec3 vWorld;
    varying vec3 vLocal;

    float hash3(vec3 p) {
      p = fract(p * 0.3183099 + vec3(.11, .17, .23));
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float noise3(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash3(i), hash3(i + vec3(1.,0.,0.)), f.x), mix(hash3(i + vec3(0.,1.,0.)), hash3(i + vec3(1.,1.,0.)), f.x), f.y),
        mix(mix(hash3(i + vec3(0.,0.,1.)), hash3(i + vec3(1.,0.,1.)), f.x), mix(hash3(i + vec3(0.,1.,1.)), hash3(i + vec3(1.,1.,1.)), f.x), f.y),
        f.z);
    }
    void main() {
      vec3 N = normalize(vNormal);
      vec3 L = normalize(uLight - vWorld);
      vec3 V = normalize(uEye - vWorld);
      float light = max(dot(N, L), 0.0);
      float rim = pow(1.0 - max(dot(N, V), 0.0), 2.8);
      float macro = noise3(vLocal * 2.3 + uSeed);
      float detail = noise3(vLocal * 8.5 - uSeed * 1.7 + vec3(uTime * .018, 0., -uTime * .012));
      float bands = .5 + .5 * sin(vLocal.y * 13.0 + macro * 4.0 + uSeed);
      float terrain = macro * .62 + detail * .22 + bands * .16;
      vec3 base = mix(uColorA, uColorB, smoothstep(.25, .78, terrain));
      float specular = pow(max(dot(reflect(-L, N), V), 0.0), 28.0);
      vec3 color = base * (.035 + light * 1.08);
      color += vec3(.22, .40, .90) * rim * uGlow;
      color += vec3(1.0, .78, .52) * specular * .42;
      float pulse = uSelected * (.42 + .16 * sin(uPulse * .002));
      color += mix(vec3(.10,.35,.68), vec3(.55,.90,1.0), rim) * pulse;
      gl_FragColor = vec4(color, 1.0);
    }
  `;
  const starVertexShader = `
    attribute vec3 aPosition;
    attribute float aSize;
    attribute vec3 aColor;
    attribute float aAlpha;
    uniform mat4 uProjection;
    uniform mat4 uView;
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      vec4 viewPosition = uView * vec4(aPosition, 1.0);
      gl_Position = uProjection * viewPosition;
      gl_PointSize = clamp(aSize * (260.0 / max(10.0, -viewPosition.z)), .7, 7.0);
      vColor = aColor;
      vAlpha = aAlpha;
    }
  `;
  const starFragmentShader = `
    precision mediump float;
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      float d = distance(gl_PointCoord, vec2(.5));
      if (d > .5) discard;
      float soft = smoothstep(.5, .04, d);
      float core = smoothstep(.20, 0.0, d);
      gl_FragColor = vec4(vColor * (.58 + core * .95), soft * vAlpha);
    }
  `;

  function compileShader(source, type) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  function createProgram(vertexSource, fragmentSource) {
    const program = gl.createProgram();
    gl.attachShader(program, compileShader(vertexSource, gl.VERTEX_SHADER));
    gl.attachShader(program, compileShader(fragmentSource, gl.FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return program;
  }
  function createBuffer(data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, usage);
    return buffer;
  }
  function createSphere(rows = 34, columns = 48) {
    const positions = [], normals = [], indices = [];
    for (let row = 0; row <= rows; row += 1) {
      const v = row / rows, phi = v * Math.PI;
      for (let column = 0; column <= columns; column += 1) {
        const u = column / columns, theta = u * Math.PI * 2;
        const x = Math.sin(phi) * Math.cos(theta), y = Math.cos(phi), z = Math.sin(phi) * Math.sin(theta);
        positions.push(x, y, z); normals.push(x, y, z);
      }
    }
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const first = row * (columns + 1) + column, second = first + columns + 1;
        indices.push(first, second, first + 1, second, second + 1, first + 1);
      }
    }
    return {
      position: createBuffer(new Float32Array(positions)),
      normal: createBuffer(new Float32Array(normals)),
      index: createBuffer(new Uint16Array(indices), gl.ELEMENT_ARRAY_BUFFER),
      count: indices.length,
    };
  }

  const sphere = createSphere();
  const starPosition = createBuffer(new Float32Array(stars));
  const bodyProgram = createProgram(vertexShader, fragmentShader);
  const starProgram = createProgram(starVertexShader, starFragmentShader);
  const bodyAttributes = { position: gl.getAttribLocation(bodyProgram, 'aPosition'), normal: gl.getAttribLocation(bodyProgram, 'aNormal') };
  const bodyUniforms = {
    projection: gl.getUniformLocation(bodyProgram, 'uProjection'), view: gl.getUniformLocation(bodyProgram, 'uView'), model: gl.getUniformLocation(bodyProgram, 'uModel'),
    colorA: gl.getUniformLocation(bodyProgram, 'uColorA'), colorB: gl.getUniformLocation(bodyProgram, 'uColorB'), light: gl.getUniformLocation(bodyProgram, 'uLight'),
    eye: gl.getUniformLocation(bodyProgram, 'uEye'), glow: gl.getUniformLocation(bodyProgram, 'uGlow'), selected: gl.getUniformLocation(bodyProgram, 'uSelected'),
    pulse: gl.getUniformLocation(bodyProgram, 'uPulse'), seed: gl.getUniformLocation(bodyProgram, 'uSeed'), time: gl.getUniformLocation(bodyProgram, 'uTime'),
  };
  const starAttributes = { position: gl.getAttribLocation(starProgram, 'aPosition'), size: gl.getAttribLocation(starProgram, 'aSize'), color: gl.getAttribLocation(starProgram, 'aColor'), alpha: gl.getAttribLocation(starProgram, 'aAlpha') };
  const starUniforms = { projection: gl.getUniformLocation(starProgram, 'uProjection'), view: gl.getUniformLocation(starProgram, 'uView') };

  function identity() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
  function multiply(a, b) {
    const out = new Float32Array(16);
    for (let column = 0; column < 4; column += 1) for (let row = 0; row < 4; row += 1) {
      out[column * 4 + row] = a[row] * b[column * 4] + a[4 + row] * b[column * 4 + 1] + a[8 + row] * b[column * 4 + 2] + a[12 + row] * b[column * 4 + 3];
    }
    return out;
  }
  function perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2), range = 1 / (near - far);
    return new Float32Array([f / aspect,0,0,0, 0,f,0,0, 0,0,(near + far) * range,-1, 0,0,near * far * 2 * range,0]);
  }
  function translate(x, y, z) { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]); }
  function scale(s) { return new Float32Array([s,0,0,0, 0,s,0,0, 0,0,s,0, 0,0,0,1]); }
  function rotateX(angle) { const c = Math.cos(angle), s = Math.sin(angle); return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]); }
  function rotateY(angle) { const c = Math.cos(angle), s = Math.sin(angle); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); }
  function rotateZ(angle) { const c = Math.cos(angle), s = Math.sin(angle); return new Float32Array([c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]); }
  function normalize(v) { const length = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / length, v[1] / length, v[2] / length]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function multiplyVector(v, scalar) { return [v[0] * scalar, v[1] * scalar, v[2] * scalar]; }
  function lerpVector(a, b, amount) { return [a[0] + (b[0] - a[0]) * amount, a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount]; }
  function lookAt(eye, target) {
    const forward = normalize([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
    let right = normalize(cross(forward, [0, 1, 0]));
    if (Math.hypot(right[0], right[1], right[2]) < .01) right = [1, 0, 0];
    const up = cross(right, forward);
    return new Float32Array([
      right[0], up[0], -forward[0], 0,
      right[1], up[1], -forward[1], 0,
      right[2], up[2], -forward[2], 0,
      -dot(right, eye), -dot(up, eye), dot(forward, eye), 1,
    ]);
  }
  function modelMatrix(position, radius, rotation, tilt) {
    return multiply(translate(position[0], position[1], position[2]), multiply(rotateY(rotation), multiply(rotateX(tilt), scale(radius))));
  }
  function transformPoint(matrix, point) {
    return {
      x: matrix[0] * point[0] + matrix[4] * point[1] + matrix[8] * point[2] + matrix[12],
      y: matrix[1] * point[0] + matrix[5] * point[1] + matrix[9] * point[2] + matrix[13],
      z: matrix[2] * point[0] + matrix[6] * point[1] + matrix[10] * point[2] + matrix[14],
      w: matrix[3] * point[0] + matrix[7] * point[1] + matrix[11] * point[2] + matrix[15],
    };
  }

  let width = 0, height = 0;
  let yaw = 0, pitch = 0;
  const pitchLimit = Math.PI * 5 / 6;
  const cruiseSpeed = 0.035;
  let yawVelocity = cruiseSpeed, pitchVelocity = 0;
  let dragging = false, dragDistance = 0, suppressClick = false, lastX = 0, lastY = 0, lastMoveTime = 0;
  let focusedBody = null;
  let projection = identity(), view = identity(), viewProjection = identity();
  let cameraEye = [0, 0, 0], cameraTarget = [0, 0, -120];
  let sceneTime = performance.now(), lastFrameTime = sceneTime;

  if (backgroundCanvas) backgroundCanvas.style.display = 'none';
  if (labelLayer) { labelLayer.replaceChildren(); labelLayer.style.display = 'none'; }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth; height = window.innerHeight;
    canvas.width = Math.floor(width * ratio); canvas.height = Math.floor(height * ratio);
    canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
    gl.viewport(0, 0, canvas.width, canvas.height);
    projection = perspective(Math.PI / 2.95, Math.max(.5, width / height), .1, 1200);
  }
  function updateBodies(time) {
    const parents = new Map(bodies.map((body) => [body.key, body]));
    bodies.forEach((body) => {
      if (!body.parent) return;
      const parent = parents.get(body.parent);
      if (!parent) return;
      const a = time * body.orbitSpeed + body.orbitPhase;
      const local = [Math.cos(a) * body.orbit, Math.sin(a) * Math.sin(body.orbitTilt) * body.orbit * .65, Math.sin(a) * Math.cos(body.orbitTilt) * body.orbit];
      body.position = add(parent.position, local);
    });
  }
  function flightDirection() {
    const cosPitch = Math.cos(pitch);
    return normalize([Math.sin(yaw) * cosPitch, Math.sin(pitch), -Math.cos(yaw) * cosPitch]);
  }
  function updateFlightMotion(dt) {
    if (dragging) return;
    yaw += yawVelocity * dt;
    pitch = Math.max(-pitchLimit, Math.min(pitchLimit, pitch + pitchVelocity * dt));
    yawVelocity += (focusedBody ? cruiseSpeed * .72 : cruiseSpeed - yawVelocity) * Math.min(1, dt * (focusedBody ? .7 : 1.1));
    pitchVelocity *= Math.exp(-dt * 3.6);
    if (Math.abs(pitchVelocity) < .0005) pitchVelocity = 0;
  }
  function updateCamera(time, dt) {
    let desiredEye, desiredTarget;
    if (focusedBody) {
      const distance = Math.max(23, focusedBody.radius * 3.1 + 13);
      const cp = Math.cos(Math.max(-1.25, Math.min(1.25, pitch)));
      const offset = [Math.sin(yaw) * cp * distance, Math.sin(Math.max(-1.25, Math.min(1.25, pitch))) * distance, Math.cos(yaw) * cp * distance];
      desiredTarget = [...focusedBody.position];
      desiredEye = add(focusedBody.position, offset);
    } else {
      const drift = [Math.sin(time * .00013) * 4.5, Math.cos(time * .00017) * 2.4, Math.sin(time * .00010) * 5.5];
      desiredEye = drift;
      desiredTarget = add(desiredEye, multiplyVector(flightDirection(), 170));
    }
    const ease = 1 - Math.exp(-dt * 4.2);
    cameraEye = lerpVector(cameraEye, desiredEye, ease);
    cameraTarget = lerpVector(cameraTarget, desiredTarget, ease);
    view = lookAt(cameraEye, cameraTarget);
    viewProjection = multiply(projection, view);
  }
  function drawScene(time) {
    gl.clearColor(.003, .005, .018, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(starProgram);
    gl.bindBuffer(gl.ARRAY_BUFFER, starPosition);
    gl.enableVertexAttribArray(starAttributes.position); gl.vertexAttribPointer(starAttributes.position, 3, gl.FLOAT, false, 8 * 4, 0);
    gl.enableVertexAttribArray(starAttributes.size); gl.vertexAttribPointer(starAttributes.size, 1, gl.FLOAT, false, 8 * 4, 3 * 4);
    gl.enableVertexAttribArray(starAttributes.color); gl.vertexAttribPointer(starAttributes.color, 3, gl.FLOAT, false, 8 * 4, 4 * 4);
    gl.enableVertexAttribArray(starAttributes.alpha); gl.vertexAttribPointer(starAttributes.alpha, 1, gl.FLOAT, false, 8 * 4, 7 * 4);
    gl.uniformMatrix4fv(starUniforms.projection, false, projection); gl.uniformMatrix4fv(starUniforms.view, false, view);
    gl.drawArrays(gl.POINTS, 0, stars.length / 8);
    gl.disable(gl.BLEND);

    gl.useProgram(bodyProgram); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.bindBuffer(gl.ARRAY_BUFFER, sphere.position); gl.enableVertexAttribArray(bodyAttributes.position); gl.vertexAttribPointer(bodyAttributes.position, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, sphere.normal); gl.enableVertexAttribArray(bodyAttributes.normal); gl.vertexAttribPointer(bodyAttributes.normal, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sphere.index);
    gl.uniformMatrix4fv(bodyUniforms.projection, false, projection); gl.uniformMatrix4fv(bodyUniforms.view, false, view);
    gl.uniform3f(bodyUniforms.light, -80, 90, 45); gl.uniform3fv(bodyUniforms.eye, cameraEye); gl.uniform1f(bodyUniforms.pulse, time); gl.uniform1f(bodyUniforms.time, time * .001);
    bodies.forEach((body, bodyIndex) => {
      const rotation = time * body.spin + body.seed;
      gl.uniformMatrix4fv(bodyUniforms.model, false, modelMatrix(body.position, body.radius, rotation, Math.sin(body.seed) * .18));
      gl.uniform3fv(bodyUniforms.colorA, body.colorA); gl.uniform3fv(bodyUniforms.colorB, body.colorB);
      gl.uniform1f(bodyUniforms.glow, body.glow); gl.uniform1f(bodyUniforms.selected, body === focusedBody ? 1 : 0); gl.uniform1f(bodyUniforms.seed, body.seed + bodyIndex * .37);
      gl.drawElements(gl.TRIANGLES, sphere.count, gl.UNSIGNED_SHORT, 0);
    });
  }
  function screenPosition(body) {
    const point = transformPoint(viewProjection, body.position);
    if (point.w <= 0 || point.z < -point.w || point.z > point.w) return undefined;
    const focal = height / (2 * Math.tan((Math.PI / 2.95) / 2));
    return { x: (point.x / point.w * .5 + .5) * width, y: (-point.y / point.w * .5 + .5) * height, radius: Math.max(12, body.radius * focal / point.w), depth: point.w };
  }
  function pickBody(clientX, clientY) {
    updateCamera(sceneTime, 0);
    return bodies.map((body) => ({ body, position: screenPosition(body) })).filter((item) => item.position)
      .sort((a, b) => a.position.depth - b.position.depth)
      .find(({ position }) => Math.hypot(clientX - position.x, clientY - position.y) < position.radius + 15)?.body;
  }
  function focusWorld(key) {
    const body = bodies.find((item) => item.key === key);
    if (!body) return;
    focusedBody = body;
    yaw = 0; pitch = 0; yawVelocity = cruiseSpeed * .72; pitchVelocity = 0;
    activateTab(worldTabs[body.key] || 'update');
  }
  function render(time) {
    const dt = Math.min(.05, Math.max(.001, (time - lastFrameTime) / 1000));
    lastFrameTime = time; sceneTime = time;
    updateBodies(time); updateFlightMotion(dt); updateCamera(time, dt); drawScene(time);
    requestAnimationFrame(render);
  }

  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    if (pickBody(event.clientX, event.clientY)) return;
    event.preventDefault();
    dragging = true; dragDistance = 0; lastX = event.clientX; lastY = event.clientY; lastMoveTime = performance.now();
    yawVelocity = 0; pitchVelocity = 0;
    try { canvas.setPointerCapture(event.pointerId); } catch { /* optional */ }
    document.body.classList.add('is-dragging');
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    event.preventDefault();
    const now = performance.now(), dt = Math.max(.008, (now - lastMoveTime) / 1000);
    const dx = event.clientX - lastX, dy = event.clientY - lastY;
    const sensitivity = .0024;
    const yawDelta = -dx * sensitivity, pitchDelta = -dy * sensitivity;
    yaw += yawDelta; pitch = Math.max(-pitchLimit, Math.min(pitchLimit, pitch + pitchDelta));
    yawVelocity = yawDelta / dt; pitchVelocity = pitchDelta / dt;
    dragDistance += Math.abs(dx) + Math.abs(dy); lastX = event.clientX; lastY = event.clientY; lastMoveTime = now;
  });
  function endDrag(event) {
    if (!dragging) return;
    dragging = false; document.body.classList.remove('is-dragging'); suppressClick = dragDistance > 8;
    window.setTimeout(() => { suppressClick = false; }, 140); dragDistance = 0;
    try { canvas.releasePointerCapture(event.pointerId); } catch { /* optional */ }
  }
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('click', (event) => {
    if (suppressClick) { suppressClick = false; return; }
    const hit = pickBody(event.clientX, event.clientY);
    if (hit) focusWorld(hit.key);
  });
  document.querySelectorAll('[data-world]').forEach((tag) => tag.addEventListener('click', () => focusWorld(tag.dataset.world)));
  window.addEventListener('resize', resize);
  resize(); updateBodies(sceneTime); updateCamera(sceneTime, .016); render(sceneTime);
}

try {
  initSpaceScene();
} catch (error) {
  console.error('3D scene failed to start:', error);
  const sceneStatus = document.querySelector('.status-pill');
  if (sceneStatus) sceneStatus.innerHTML = '<i></i> 3D SCENE ERROR';
}
refreshUsbDevices();
refreshSerialDevices();
