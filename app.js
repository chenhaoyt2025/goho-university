import { currentScopeWorkspace, currentStartupPanelLayout } from "./startup-panel-layout.mjs?v=2";
import {
  adminDfuComboEntries,
  GOHO_STANDALONE_DFU,
  displayFirmwareProductName,
  displayFirmwareVersion,
  extractFirmwareVersionFromLabels,
  isFirmwareEntryVisible,
  parseCdcFirmwareVersionLine,
  preserveCdcReleaseVersion,
  selectRuntimeFirmwareVersion,
  validateBennuComboDfu,
  verifyFirmwareIntegrity,
} from './firmware-catalog.mjs?v=4';
import {
  Target, FLASH_DEVICE_FILTERS, classifyFirmwareDevice, dfuModeInterfaces,
  effectiveFirmwareTarget, mayWriteGohoDfu, permittedDfuEntries, sameFirmwareDevice,
  selectFirmwareDevice, spotykachEntries, validateStandaloneGohoBootloaderDfu,
} from './firmware-device-target.mjs?v=3';
import { SPOTYKACH_BOOT, spotykachDfuPlan, writeSpotykachDfu } from './spotykach-dfu.mjs?v=1';

const dfuButton = document.querySelector('#dfuButton');
const gohoDfuChoices = document.querySelector('#gohoDfuChoices');
const gohoDfuConfirmLabel = document.querySelector('#gohoDfuConfirmLabel');
const gohoDfuConfirm = document.querySelector('#gohoDfuConfirm');
const gohoRegularDiskActions = document.querySelector('#gohoRegularDiskActions');
const spotykachXUpdateActions = document.querySelector('#spotykachXUpdateActions');
const dfuSpotykachActions = document.querySelector('#dfuSpotykachActions');
const spotykachRomActions = document.querySelector('#spotykachRomActions');
const spotykachRomConfirm = document.querySelector('#spotykachRomConfirm');
const spotykachBootButton = document.querySelector('#spotykachBootButton');
const firmwareUsbScan = document.querySelector('#firmwareUsbScan');
const flashButton = document.querySelector('#flashButton');
const flashProgress = document.querySelector('#flashProgress');
const dfuStatus = document.querySelector('#dfuStatus');
const firmwareFile = document.querySelector('#firmwareFile');
const firmwareName = document.querySelector('#firmwareName');
const bootloaderFile = document.querySelector('#bootloaderFile');
const gohoBootloaderButton = document.querySelector('#gohoBootloaderButton');
const bootloaderVersionMenu = document.querySelector('#bootloaderVersionMenu');
const bootloaderLocalButton = document.querySelector('#bootloaderLocalButton');
const firmwareCascade = document.querySelector('#firmwareCascade');
const firmwareCascadeButton = document.querySelector('#firmwareCascadeButton');
const firmwareCascadeMenu = document.querySelector('#firmwareCascadeMenu');
const firmwareModuleList = document.querySelector('#firmwareModuleList');
const firmwareVersionMenu = document.querySelector('#firmwareVersionMenu');
const firmwareLocalButton = document.querySelector('#firmwareLocalButton');
const firmwareCatalogStatus = document.querySelector('#firmwareCatalogStatus');
const serialPanel = document.querySelector('#serial');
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

let adminMode = false;
let adminKeyBuffer = '';

function toggleAdminMode() {
  if (flashing) return;
  adminMode = !adminMode;
  if (!adminMode) spotykachRomConfirmed = false;
  if (!adminMode) gohoDfuBoardConfirmed = false;
  document.body.classList.toggle('admin-mode', adminMode);
  if (dfuPanel) dfuPanel.hidden = !adminMode;
  if (adminDfuButton) adminDfuButton.hidden = !adminMode;
  if (!adminMode && adminDfuOverlay) {
    const returnFocus = adminDfuOverlay.contains(document.activeElement);
    adminDfuOverlay.hidden = true;
    adminDfuButton?.setAttribute('aria-expanded', 'false');
    if (returnFocus) document.querySelector('[data-tab-target="usb"]')?.focus();
  }
  if (!adminMode && selectedBootloader?.catalog && (selectedBootloader.catalog.adminOnly === true
    || !isGohoFirmwareEntry(selectedBootloader.catalog))) {
    selectedBootloader = undefined;
  }
  serialPanel.hidden = !adminMode;
  renderFirmwareCatalog();
}

document.addEventListener('keydown', (event) => {
  if (event.isComposing || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
    adminKeyBuffer = '';
    return;
  }
  const target = event.target;
  if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) {
    adminKeyBuffer = '';
    return;
  }
  if (!/^[a-z]$/i.test(event.key)) {
    adminKeyBuffer = '';
    return;
  }
  adminKeyBuffer = (adminKeyBuffer + event.key.toLowerCase()).slice(-2);
  if (adminKeyBuffer === 'ho') {
    adminKeyBuffer = '';
    toggleAdminMode();
  }
});
const virtualDiskButton = document.querySelector('#virtualDiskButton');
const virtualDiskFile = document.querySelector('#virtualDiskFile');
const virtualDiskReadmeFile = document.querySelector('#virtualDiskReadmeFile');
const virtualDiskDropZone = document.querySelector('#virtualDiskDropZone');
const virtualDiskProgress = document.querySelector('#virtualDiskProgress');
const virtualDiskFileName = document.querySelector('#virtualDiskFileName');
const virtualDiskStatus = document.querySelector('#virtualDiskStatus');
const enterVirtualDiskButton = document.querySelector('#enterVirtualDiskButton');
const audioRefreshButton = document.querySelector('#audioRefreshButton');
const audioInputSelect = document.querySelector('#audioInputSelect');
const audioInputChannelSelect = document.querySelector('#audioInputChannelSelect');
const BROWSER_TAB_AUDIO_ID = '__goho_browser_tab__';
const audioOutputSelect = document.querySelector('#audioOutputSelect');
const audioOutputChannelSelect = document.querySelector('#audioOutputChannelSelect');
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
const audioScopeWindow = document.querySelector('#audioScopeWindow');
const audioScopeLaunch = document.querySelector('#audioScopeLaunch');
const audioScopeClose = document.querySelector('#audioScopeClose');
const audioScopeWindowDragHandle = document.querySelector('#audioScopeWindowDragHandle');
const audioScopeResizeHandle = document.querySelector('#audioScopeResizeHandle');
const audioScopeCanvas = document.querySelector('#audioScopeCanvas');
const audioScopeWaterfallCanvas = document.querySelector('#audioScopeWaterfallCanvas');
const audioScopeXytCanvas = document.querySelector('#audioScopeXytCanvas');
const audioScopeState = document.querySelector('#audioScopeState');
const audioScopeChannels = document.querySelector('#audioScopeChannels');
const audioScopeModeButtons = Array.from(document.querySelectorAll('[data-scope-mode]'));
const audioScopeControlRows = Array.from(document.querySelectorAll('[data-scope-controls]'));
const audioScopeTimebase = document.querySelector('#audioScopeTimebase');
const audioScopeTimeZoom = document.querySelector('#audioScopeTimeZoom');
const audioScopeTimeZoomValue = document.querySelector('#audioScopeTimeZoomValue');
const audioScopeTrigger = document.querySelector('#audioScopeTrigger');
const audioScopeTriggerValue = document.querySelector('#audioScopeTriggerValue');
const audioScopeXScale = document.querySelector('#audioScopeXScale');
const audioScopeXScaleValue = document.querySelector('#audioScopeXScaleValue');
const audioScopeYScale = document.querySelector('#audioScopeYScale');
const audioScopeYScaleValue = document.querySelector('#audioScopeYScaleValue');
const audioScopeXOffset = document.querySelector('#audioScopeXOffset');
const audioScopeXOffsetValue = document.querySelector('#audioScopeXOffsetValue');
const audioScopeYOffset = document.querySelector('#audioScopeYOffset');
const audioScopeYOffsetValue = document.querySelector('#audioScopeYOffsetValue');
const audioScopePhase = document.querySelector('#audioScopePhase');
const audioScopePhaseValue = document.querySelector('#audioScopePhaseValue');
const audioScopePhosphor = document.querySelector('#audioScopePhosphor');
const audioScopePhosphorValue = document.querySelector('#audioScopePhosphorValue');
const audioScopeDecay = document.querySelector('#audioScopeDecay');
const audioScopeDecayValue = document.querySelector('#audioScopeDecayValue');
const audioScopeFft = document.querySelector('#audioScopeFft');
const audioScopeFreqScale = document.querySelector('#audioScopeFreqScale');
const audioScopeStyle = document.querySelector('#audioScopeStyle');
const audioScopeView = document.querySelector('#audioScopeView');
const audioScopeStereoLayout = document.querySelector('#audioScopeStereoLayout');
const audioScopeWaterfallBrightness = document.querySelector('#audioScopeWaterfallBrightness');
const audioScopeWaterfallBrightnessValue = document.querySelector('#audioScopeWaterfallBrightnessValue');
const audioScopeXytBrightness = document.querySelector('#audioScopeXytBrightness');
const audioScopeXytBrightnessValue = document.querySelector('#audioScopeXytBrightnessValue');
const deviceNotice = document.querySelector('#deviceNotice');
const deviceNoticeText = document.querySelector('#deviceNoticeText');
const deviceNoticeBrand = document.querySelector('#deviceNoticeBrand');
const deviceNoticeCopy = document.querySelector('#deviceNoticeCopy');
const deviceNoticeVersions = document.querySelector('#deviceNoticeVersions');
const deviceNoticeBootloader = document.querySelector('#deviceNoticeBootloader');
const deviceNoticeBootloaderVersion = document.querySelector('#deviceNoticeBootloaderVersion');
const deviceNoticeBootloaderName = document.querySelector('#deviceNoticeBootloaderName');
const deviceNoticeFirmware = document.querySelector('#deviceNoticeFirmware');
const deviceNoticeFirmwareName = document.querySelector('#deviceNoticeFirmwareName');
const deviceNoticeFirmwareVersion = document.querySelector('#deviceNoticeFirmwareVersion');
const deviceNoticeConnectionLines = document.querySelector('#deviceNoticeConnectionLines');
const dfuTitle = document.querySelector('#dfu-title');
const dfuPanel = document.querySelector('.world-panel-dfu');
const adminDfuOverlay = document.createElement('div');
adminDfuOverlay.className = 'admin-dfu-overlay';
adminDfuOverlay.id = 'adminDfuOverlay';
adminDfuOverlay.hidden = true;
adminDfuOverlay.setAttribute('role', 'dialog');
adminDfuOverlay.setAttribute('aria-modal', 'true');
adminDfuOverlay.setAttribute('aria-label', '管理员 DFU 烧录');
adminDfuOverlay.tabIndex = -1;
adminDfuOverlay.innerHTML = '<section class="admin-dfu-window"><header><strong>管理员 DFU</strong><button type="button" aria-label="关闭管理员窗口">×</button></header><div class="admin-dfu-content"></div></section>';
(document.querySelector('.space-app') || document.body).append(adminDfuOverlay);
adminDfuOverlay.querySelector('.admin-dfu-content').append(dfuPanel);
const adminDfuButton = document.createElement('button');
adminDfuButton.className = 'admin-dfu-launcher';
adminDfuButton.type = 'button';
adminDfuButton.hidden = true;
adminDfuButton.setAttribute('aria-label', '打开管理员 DFU 烧录窗口');
adminDfuButton.setAttribute('aria-haspopup', 'dialog');
adminDfuButton.setAttribute('aria-controls', 'adminDfuOverlay');
adminDfuButton.setAttribute('aria-expanded', 'false');
adminDfuButton.title = '管理员 DFU';
adminDfuButton.innerHTML = '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M14 4v13m-5-5 5 5 5-5M6 17v5h16v-5"/></svg>';
document.querySelector('.dock-stack')?.append(adminDfuButton);
adminDfuButton.addEventListener('click', () => {
  if (!adminMode) return;
  adminDfuOverlay.hidden = false;
  window.gohoFocusFloatingPanel?.(adminDfuOverlay);
  adminDfuButton.setAttribute('aria-expanded', 'true');
  adminDfuOverlay.querySelector('header button')?.focus();
});
adminDfuOverlay.querySelector('header button').addEventListener('click', () => {
  adminDfuOverlay.hidden = true;
  adminDfuButton.setAttribute('aria-expanded', 'false');
  if (adminMode) adminDfuButton.focus();
});
adminDfuOverlay.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    adminDfuOverlay.hidden = true;
    adminDfuButton.setAttribute('aria-expanded', 'false');
    if (adminMode) adminDfuButton.focus();
    return;
  }
  if (event.key !== 'Tab') return;
  const controls = Array.from(adminDfuOverlay.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'))
    .filter((element) => !element.hidden && element.getClientRects().length);
  if (!controls.length) { event.preventDefault(); adminDfuOverlay.focus(); return; }
  const first = controls[0];
  const last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});
const bleMidiConnectButton = document.querySelector('#bleMidiConnectButton');
const bleMidiDisconnectButton = document.querySelector('#bleMidiDisconnectButton');
const bleMidiDeviceName = document.querySelector('#bleMidiDeviceName');
const espWifiScanButton = document.querySelector('#espWifiScanButton');
const espWifiNetworkSelect = document.querySelector('#espWifiNetworkSelect');
const espWifiPassword = document.querySelector('#espWifiPassword');
const espWifiManualSsid = document.querySelector('#espWifiManualSsid');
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
const controlSystem = document.querySelector('#controlSystem');
const fullscreenToggle = document.querySelector('#fullscreenToggle');
let dockHoverTimer;
let dockHoverTarget;

function syncFullscreenToggle() {
  const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement || document.webkitIsFullScreen);
  fullscreenToggle?.setAttribute('aria-pressed', String(active));
  fullscreenToggle?.setAttribute('aria-label', active ? '退出全屏' : '进入全屏');
  fullscreenToggle?.setAttribute('title', active ? '退出全屏' : '全屏');
}

fullscreenToggle?.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement || document.webkitIsFullScreen) {
      const exitFullscreen = document.exitFullscreen || document.webkitExitFullscreen;
      if (exitFullscreen) await exitFullscreen.call(document);
      return;
    }
    const root = document.documentElement;
    const requestFullscreen = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!requestFullscreen) throw new Error('当前浏览器不支持全屏');
    await requestFullscreen.call(root);
  } catch (error) {
    fullscreenToggle.setAttribute('title', error.message || '无法切换全屏');
  }
});
document.addEventListener('fullscreenchange', syncFullscreenToggle);
document.addEventListener('webkitfullscreenchange', syncFullscreenToggle);
syncFullscreenToggle();
const worldTabs = Object.freeze({
  tools: 'usb',
  eurorack: 'usb',
  pedal: 'usb',
  firmware: 'usb',
  'usb-audio': 'usb',
  'ble-midi': 'ble',
  'ableton-link': 'ble',
  software: 'ble',
  satellite: 'usb',
  fx: 'usb',
  vst: 'usb',
  max: 'ble',
  macos: 'ble',
  neutron: 'ble',
});

function activateTab(name) {
  const target = tabButtons.some((button) => button.dataset.tabTarget === name) ? name : 'usb';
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
  controlSystem?.setAttribute('data-expanded', 'true');
}

tabButtons.forEach((button) => {
  button.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return;
    dockHoverTarget = button;
    window.clearTimeout(dockHoverTimer);
    dockHoverTimer = window.setTimeout(() => {
      if (dockHoverTarget === button) activateTab(button.dataset.tabTarget);
    }, 100);
    controlSystem?.setAttribute('data-expanded', 'true');
    button.classList.add('is-magnified');
    button.previousElementSibling?.classList.add('is-near');
    button.nextElementSibling?.classList.add('is-near');
  });
  button.addEventListener('pointerleave', () => {
    if (dockHoverTarget === button) {
      dockHoverTarget = undefined;
      window.clearTimeout(dockHoverTimer);
    }
    button.classList.remove('is-magnified');
    button.previousElementSibling?.classList.remove('is-near');
    button.nextElementSibling?.classList.remove('is-near');
  });
  button.addEventListener('focus', () => {
    activateTab(button.dataset.tabTarget);
    controlSystem?.setAttribute('data-expanded', 'true');
  });
  button.addEventListener('click', () => {
    activateTab(button.dataset.tabTarget);
    controlSystem?.setAttribute('data-expanded', 'true');
    window.gohoFocusFloatingPanel?.(controlSystem?.querySelector('#commandRail'));
    if (button.dataset.tabTarget === 'usb') void requestGohoMidiVersionAccess();
  });
});
activateTab('usb');
controlSystem?.setAttribute('data-expanded', 'false');

window.addEventListener('goho:cosmic-background-click', () => {
  if (controlSystem?.dataset.expanded === 'true') controlSystem.dataset.expanded = 'false';
});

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
const VIRTUAL_DISK_FIRMWARE_NAME = 'UPDATE.BIN';
// GOHO UPDATE is now 768 KiB (1536 × 512-byte sectors); reserve FAT/root and README space.
const VIRTUAL_DISK_TOTAL_SECTORS = 1536;
const VIRTUAL_DISK_SECTOR_BYTES = 512;
const VIRTUAL_DISK_MAX_FIRMWARE_BYTES = (VIRTUAL_DISK_TOTAL_SECTORS - 11 - 1) * VIRTUAL_DISK_SECTOR_BYTES;
const VIRTUAL_DISK_POLL_INTERVAL_MS = 600;
const VIRTUAL_DISK_POLL_TIMEOUT_MS = 45000;
const VIRTUAL_DISK_MOUNT_TIMEOUT_MS = 20000;
const VIRTUAL_DISK_AUTO_SCAN_INTERVAL_MS = 1600;
const VIRTUAL_DISK_REBOOT_STATUS_RECOVERY_MS = 10000;
const VIRTUAL_DISK_HANDLE_DB = 'goho-university-device-handles';
const VIRTUAL_DISK_HANDLE_STORE = 'handles';
const VIRTUAL_DISK_HANDLE_KEY = 'goho-update-root';
const GOHO_CDC_BINDING_STORAGE_KEY = 'goho-university-cdc-usb-id';
const BLE_MIDI_SERVICE_UUID = '03b80e5a-ede8-4b33-a751-6ce34ec4c700';
const BLE_MIDI_CHARACTERISTIC_UUID = '7772e5db-3868-4112-a1a9-f2669d106bf3';
const LINK_BRIDGE_SERVICE_UUID = '9c5d3f2a-0d8e-4a0f-9a5d-4f7e9b0c22a0';
const LINK_BRIDGE_CHARACTERISTIC_UUID = '9c5d3f2a-0d8e-4a0f-9a5d-4f7e9b0c22a1';
const LINK_BRIDGE_STATUS_MAGIC = 0xa1;
const LINK_TEMPO_MIN = 30;
const LINK_TEMPO_MAX = 300;
const SERIAL_LOG_MAX_ENTRIES = 256;
const SERIAL_LOG_REFRESH_INTERVAL_MS = 50;
const FIRMWARE_MANIFEST_URL = 'https://raw.githubusercontent.com/chenhaoyt2025/GOHO-firmware/main/firmware-manifest.json';
const FIRMWARE_RAW_BASE_URL = 'https://raw.githubusercontent.com/chenhaoyt2025/GOHO-firmware/main/';

let usbDevices = [];
let selectedUsbDevice;
let explicitlySelectedFirmwareDevice;
let firmwareTarget = Target.NONE;
let gohoDfuBoardConfirmed = false;
let spotykachBoardConfirmed = false;
let spotykachRomConfirmed = false;
let spotykachFlashDevice;
let spotykachFlashDisconnected = false;
let usbRefreshGeneration = 0;
let renderedTargetPanel = '';
let verifiedGohoVolume = false;
let selectedBootloader;
let lastChosenBootloaderLabel = '';
let installedBootloaderVersion = '';
let installedBootloaderName = 'bootloader';
let detectedFirmwareName = '';
let detectedFirmwareVersion = '';
let midiReportedBootloaderName = '';
let midiReportedBootloaderVersion = '';
let midiReportedFirmwareName = '';
let midiReportedFirmwareVersion = '';
let midiBootloaderSourceKey = '';
let midiFirmwareSourceKey = '';
let deviceFirmwareNamesByIdentity = new Map();
const cdcFirmwareInfoDecoder = new TextDecoder();
let cdcFirmwareInfoLineBuffer = '';
let dfuModeReady = false;
let firmwareCatalog = { bootloaders: [], firmwares: [], spotykachX: null, spotykachXUsbAudioBeta: null };
let diskFirmwareEntries = [];
let diskFirmwareGroups = [];
let activeFirmwareGroupIndex = -1;
let firmwareCascadeCloseTimer;
let bootloaderMenuCloseTimer;
firmwareCascadeMenu.classList.add('is-floating');
document.body.append(firmwareCascadeMenu);
let serialPort;
let serialWriter;
let serialReader;
let monitorRunning = false;
let virtualDiskAckResolver;
let virtualDiskAckTimer;
let virtualDiskAckBuffer = '';
const virtualDiskAckDecoder = new TextDecoder();
let receivedChunks = [];
let serialLogRefreshTimer;
let serialLogTimestampSecond = -1;
let serialLogTimestamp = '';
let flashing = false;
let virtualDiskHandle;
let virtualDiskBusy = false;
let virtualDiskSourceLoading = false;
let virtualDiskUpdatePending = false;
let virtualDiskPollToken = 0;
let virtualDiskReady = false;
let virtualDiskEntering = false;
let virtualDiskAutoScanTimer;
let virtualDiskAutoScanInFlight = false;
let audioInputDevices = [];
let audioOutputDevices = [];
let audioDefaultOutputDevice;
let audioOutputChannelCounts = new Map();
let audioOutputProbeToken = 0;
let audioChannelInfo = new Map();
let audioProbeToken = 0;
let audioRevSendTimer;
let audioSourceMode = 'OFF';
let audioStream;
let audioRoutingPending = false;
let audioContext;
let audioSource;
let audioSplitter;
let audioMerger;
let audioOutputSplitter;
let audioOutputMerger;
let audioGain;
let audioScopeAnalyserLeft;
let audioScopeAnalyserRight;
let audioScopeAnalyserAux;
let audioScopeSplitter;
let audioScopeFrequencyLeft;
let audioScopeFrequencyRight;
let audioScopeXYPoints;
let audioScopeSilentGain;
let audioScopeContext;
let audioScopeSourceKind;
let audioScopeSourceNode;
let selectedAudioIsMono = false;
let audioScopeIsMono = false;
let ambientAudioScopeSource;
let usbAudioSelected = Boolean(audioInputSelect.value);
let ambientAudioMuted = window.gohoAmbientMuted !== false;
window.gohoAudioPriorityState = { usbSelected: usbAudioSelected };
let audioScopeDataLeft;
let audioScopeDataRight;
let audioScopeDataAux;
let audioScopeFrame;
let audioScopeLastFrameTime = 0;
let audioScopeChannelMetricsAt = 0;
let audioScopeDisplayGain = 1;
let audioScopeMode = 'trace';
let audioScopeInputMode = 'STEREO';
let audioScopeScaleX = 1;
let audioScopeScaleY = 1;
let audioScopeOffsetX = 0;
let audioScopeOffsetY = 0;
let audioScopePhaseAngle = 0;
let audioScopeGlow = 0.45;
let audioScopeDecayCurve = 1.2;
let audioScopeTriggerLevel = 0;
let audioScopeWaterfall;
let audioScopeWaterfallLoad;
let audioScopeWaterfallFailed = false;
let audioScopeXyt;
let audioScopeXytLoad;
let audioScopeXytFailed = false;
const audioScopeXytControls = {
  preset: document.querySelector('#audioScopePreset'),
  x: document.querySelector('#audioScopeXMap'),
  y: document.querySelector('#audioScopeYMap'),
  z: document.querySelector('#audioScopeZMap'),
  symmetry: document.querySelector('#audioScopeSymmetry'),
  symmetryCount: document.querySelector('#audioScopeSymmetryCount'),
  depthSpread: document.querySelector('#audioScopeDepthSpread'),
  curvature: document.querySelector('#audioScopeCurvature'),
  decayMode: document.querySelector('#audioScopeDecayMode'),
  decayCurve: document.querySelector('#audioScopeDecayShape'),
  oscillator: document.querySelector('#audioScopeOscillator'),
  oscillatorRate: document.querySelector('#audioScopeOscillatorFreq'),
  auxChannel: document.querySelector('#audioScopeAuxChannel'),
  centerX: document.querySelector('#audioScopeCenterX'),
  centerY: document.querySelector('#audioScopeCenterY'),
  rotation: document.querySelector('#audioScopeRotation'),
  mirror: document.querySelector('#audioScopeMirror'),
  sector: document.querySelector('#audioScopeSector'),
  spatial: document.querySelector('#audioScopeSpatial'),
};
const AUDIO_SCOPE_WINDOW_KEY = 'goho.audioScopeWindow.v1';
const AUDIO_SCOPE_STARTUP_LAYOUT_KEY = 'goho.audioScopeStartupLayout.v3';

function audioScopeLandscapeInset() {
  const probe = document.createElement('span');
  probe.style.cssText = 'position:fixed;left:max(56px,calc(env(safe-area-inset-left) + 52px));top:0;width:0;height:0;visibility:hidden';
  document.body.append(probe);
  const value = probe.getBoundingClientRect().left;
  probe.remove();
  return value || 56;
}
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
let espWifiScanTimer;
let espWifiScanActive = false;
let espWifiScanFeedback = "";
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

function usbDeviceNoticeIdentity(vendorId, productId) {
  return Number.isInteger(vendorId) && Number.isInteger(productId)
    ? `usb:${vendorId}:${productId}`
    : '';
}

const DEVICE_NOTICE_DEBOUNCE_MS = 450;
const DEVICE_NOTICE_DURATION_MS = 3000;
const DEVICE_NOTICE_CONNECT_FLASH_MS = 1000;
const recentDeviceNoticeKeys = new Map();
const recentDeviceDisconnectKeys = new Map();
const watchedMidiAccesses = new WeakSet();
const watchedMidiVersionInputs = new WeakSet();
const midiVersionReceiverStates = new WeakMap();
const midiVersionQueryTimes = new Map();
const midiDeviceConnectionStates = new Map();
const GOHO_BOOTLOADER_IDS = Object.freeze({
  1: { name: 'bootloader', capacityKiB: 768 },
  2: { name: 'bootloader EX', capacityKiB: 768 },
  3: { name: '512 bootloader', capacityKiB: 512 },
  4: { name: 'bootloader EX 512', capacityKiB: 512 },
});
const USB_MIDI_VERSION_CC = Object.freeze({
  queryOrMarker: 119,
  protocol: 118,
  major: 117,
  minor: 116,
  patch: 115,
  recordType: 114,
  bootloaderId: 113,
  nameLength: 112,
  nameByte: 111,
});
const USB_MIDI_VERSION_CHANNEL_STATUS = 0xBF;
const GOHO_MIDI_VERSION_CACHE_KEY = 'goho-midi-version-cache-v2';
const GOHO_MIDI_VERSION_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
let deviceNoticeTimer;
let deviceNoticeHideTimer;
let deviceNoticeTypingTimer;
let deviceNoticeTransitionTimer;
let pendingDeviceNotice;
let pendingDeviceDisconnect;
let activeDeviceNotice;
let deviceDisconnectTimer;
let virtualDiskUpdateRecoveryTimer;
let mediaDeviceSnapshot = new Map();
let mediaDeviceSnapshotInitialized = false;
let mediaDeviceScan = Promise.resolve();

function normalizeFirmwareStatusName(value) {
  return formatFirmwareName(value)
    .toLowerCase()
    .replace(/\s*\+\s*/g, ' plus ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firmwareNameFromDeviceLabels(labels) {
  const candidates = [...new Set(firmwareCatalog.firmwares
    .map((entry) => formatFirmwareName(entry.name || entry.product || ''))
    .filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  const normalizedLabels = labels.map((value) => normalizeFirmwareStatusName(value)).filter(Boolean);
  return candidates.find((candidate) => {
    const normalizedCandidate = normalizeFirmwareStatusName(candidate);
    return normalizedLabels.some((label) => label.includes(normalizedCandidate));
  }) || '';
}

function refreshDetectedFirmwareName() {
  const labels = [...deviceFirmwareNamesByIdentity.values()].flat();
  detectedFirmwareName = firmwareNameFromDeviceLabels(labels);
  const cdcRuntimeLabels = labels.filter((label) => String(label).startsWith('__GOHO_RUNTIME_VERSION__'));
  const version = extractFirmwareVersionFromLabels(cdcRuntimeLabels) || extractFirmwareVersionFromLabels(labels);
  detectedFirmwareVersion = detectedFirmwareName
    ? version
    : '';
}

function rememberCdcFirmwareVersion(productLabel, version, isRelease = false) {
  if (!serialPort || !version) return;
  const identity = serialPortNoticeIdentity(serialPort);
  if (!identity) return;
  const currentLabels = deviceFirmwareNamesByIdentity.get(identity) || [];
  const isGohoDevice = /goho/i.test(productLabel)
    || currentLabels.some((label) => /goho/i.test(label))
    || gohoCdcIdentityMatches(identity);
  if (!isGohoDevice) return;

  const moduleName = firmwareNameFromDeviceLabels([...currentLabels, productLabel]) || productLabel || 'GOHO';
  const previousRuntimeLabel = [...currentLabels].reverse().find((label) => String(label).startsWith('__GOHO_RUNTIME_VERSION__'));
  const previousVersion = String(previousRuntimeLabel || '').match(/\bver:([^\s]+)/i)?.[1] || '';
  version = preserveCdcReleaseVersion(previousVersion, version, isRelease);
  const retainedLabels = currentLabels.filter((label) => !String(label).startsWith('__GOHO_RUNTIME_VERSION__'));
  retainedLabels.push(`__GOHO_RUNTIME_VERSION__ ${moduleName} ver:${version}`);
  deviceFirmwareNamesByIdentity.set(identity, retainedLabels);
  refreshDetectedFirmwareName();
  updateFirmwareStatusRows();
}

function clearCdcFirmwareVersion(identity) {
  if (!identity) return;
  const currentLabels = deviceFirmwareNamesByIdentity.get(identity);
  if (!currentLabels) return;
  const retainedLabels = currentLabels.filter((label) => !String(label).startsWith('__GOHO_RUNTIME_VERSION__'));
  if (retainedLabels.length) deviceFirmwareNamesByIdentity.set(identity, retainedLabels);
  else deviceFirmwareNamesByIdentity.delete(identity);
  refreshDetectedFirmwareName();
  updateFirmwareStatusRows();
}

function captureCdcFirmwareVersion(bytes) {
  const text = cdcFirmwareInfoDecoder.decode(bytes, { stream: true });
  const lines = `${cdcFirmwareInfoLineBuffer}${text}`.split(/\r\n|\n|\r/);
  cdcFirmwareInfoLineBuffer = lines.pop() || '';
  for (const line of lines) {
    const parsed = parseCdcFirmwareVersionLine(line);
    if (parsed) rememberCdcFirmwareVersion(parsed.productLabel, parsed.version, parsed.isRelease);
  }
}

function resetCdcFirmwareVersionCapture() {
  cdcFirmwareInfoDecoder.decode();
  cdcFirmwareInfoLineBuffer = '';
}

function firmwareVersionFromSource(source) {
  const catalogVersion = source?.catalog?.bootloaderVersion || source?.catalog?.version;
  if (catalogVersion) return String(catalogVersion).trim();
  const label = source?.file?.name || source?.name || '';
  const match = String(label).match(/(?:^|[\s._-])v?(\d+(?:\.\d+){1,3})(?=$|[\s._-])/i);
  return match?.[1] || '';
}


function firmwareStatusRows() {
  const target = currentFirmwareTarget();
  if ([Target.SPOTYKACH, Target.X_RUNTIME].includes(target)) {
    return {
      bootloaderName: target === Target.SPOTYKACH ? 'Daisy Bootloader' : 'bootloader',
      bootloader: '',
      firmwareName: target === Target.X_RUNTIME ? 'Spotykach X' : 'Spotykach',
      firmwareVersion: '',
    };
  }
  return {
    bootloader: midiReportedBootloaderVersion || installedBootloaderVersion || '',
    bootloaderName: midiReportedBootloaderName || installedBootloaderName || 'bootloader',
    firmwareName: midiReportedFirmwareName || detectedFirmwareName || '',
    firmwareVersion: selectRuntimeFirmwareVersion(detectedFirmwareVersion, midiReportedFirmwareVersion, detectedFirmwareVersion),
  };
}

function connectedPeripheralStatusLines() {
  const lines = [];
  const inputDevice = audioInputDevices.find((device) => device.deviceId === audioInputSelect.value);
  const label = String(inputDevice?.label || audioInputSelect.selectedOptions[0]?.textContent || '').trim();
  const monoChannel = audioMonoChannelSelect.value === '' ? null : Number(audioMonoChannelSelect.value);
  const stereoChannel = audioStereoChannelSelect.value === '' ? null : Number(audioStereoChannelSelect.value);
  const audioIsRunning = Boolean(audioStream && audioContext && audioContext.state !== 'closed');
  if (audioIsRunning && label && /(goho|usb)/i.test(label)) {
    const channel = monoChannel !== null
      ? 'CH' + (monoChannel + 1)
      : stereoChannel !== null
        ? 'CH' + (stereoChannel + 1) + '–' + (stereoChannel + 2)
        : '';
    const normalizedLabel = label.replace(/\s+/g, ' ');
    const shortLabel = normalizedLabel.length > 18
      ? normalizedLabel.slice(0, 17).trimEnd() + '…'
      : normalizedLabel;
    if (channel) lines.push('AUDIO · ' + shortLabel + ' · ' + channel);
  }
  if (bleMidiCharacteristic) lines.push(`BLE MIDI · ${bleMidiDevice?.name || 'CONNECTED'}`);
  return lines;
}

function alignFirmwareStatusRows() {
  if (!deviceNoticeVersions || !deviceNoticeBootloader || !deviceNoticeFirmware) return;
  deviceNoticeVersions.style.width = '100%';
  deviceNoticeBootloader.style.width = '100%';
  deviceNoticeFirmware.style.width = '100%';
  deviceNoticeFirmware.style.marginLeft = '0';
  if (deviceNoticeConnectionLines) {
    deviceNoticeConnectionLines.style.width = '100%';
    deviceNoticeConnectionLines.style.marginLeft = '0';
  }
}

function updateFirmwareStatusRows() {
  if (!deviceNoticeBootloader || !deviceNoticeFirmware) return;
  refreshDetectedFirmwareName();
  const rows = firmwareStatusRows();
  deviceNoticeBootloaderVersion.textContent = rows.bootloader || '?/?/?';
  deviceNoticeBootloaderVersion.classList.toggle('is-unknown', !rows.bootloader);
  deviceNoticeBootloaderName.textContent = rows.bootloaderName || 'bootloader';
  deviceNoticeFirmwareName.textContent = rows.firmwareName || '???';
  deviceNoticeFirmwareVersion.textContent = rows.firmwareVersion || '?/?/?';
  deviceNoticeFirmwareVersion.classList.toggle('is-unknown', !rows.firmwareVersion);
  const midiUnavailableHint = typeof navigator.requestMIDIAccess === 'function'
    ? ''
    : ' · 当前浏览器不能通过 USB MIDI 读取运行时版本';
  deviceNoticeBootloader.title = `ver:${rows.bootloader || '?/?/?'} ${rows.bootloaderName || 'bootloader'}${midiUnavailableHint}`;
  deviceNoticeFirmware.title = `ver:${rows.firmwareVersion || '?/?/?'} ${rows.firmwareName || '???'}${midiUnavailableHint}`;
  const connectionRows = connectedPeripheralStatusLines();
  deviceNoticeConnectionLines.replaceChildren(...connectionRows.map((line) => {
    const row = document.createElement('span');
    row.className = 'device-notice-firmware-line';
    row.textContent = line;
    return row;
  }));
  deviceNoticeConnectionLines.hidden = connectionRows.length === 0;
  alignFirmwareStatusRows();
}

window.addEventListener('resize', alignFirmwareStatusRows, { passive: true });

function clearVirtualDiskUpdateRecoveryTimer() {
  window.clearTimeout(virtualDiskUpdateRecoveryTimer);
  virtualDiskUpdateRecoveryTimer = undefined;
}

function scheduleVirtualDiskUpdateRecovery() {
  clearVirtualDiskUpdateRecoveryTimer();
  virtualDiskUpdateRecoveryTimer = window.setTimeout(async () => {
    if (!virtualDiskUpdatePending) return;
    await Promise.all([
      scanPreviouslyConnectedDeviceNotices(),
      scanConnectedMediaDeviceChanges(true, true),
    ]);
    await sleep(650);
    if (!virtualDiskUpdatePending) return;
    virtualDiskUpdatePending = false;
    virtualDiskUpdateRecoveryTimer = undefined;
    activeDeviceNotice = undefined;
    setVirtualDiskStatus('设备启动未确认；请检查连接');
  }, VIRTUAL_DISK_REBOOT_STATUS_RECOVERY_MS);
}

function setStatusBarContent(primary, _detail, kind, source = '') {
  if (!deviceNotice || !deviceNoticeBrand || !deviceNoticeCopy || !deviceNoticeVersions) return;
  const brand = primary.match(/^(GOHO|Spotykach) /)?.[1] || '';
  const branded = Boolean(brand);
  deviceNotice.dataset.branded = String(branded);
  deviceNotice.dataset.deviceKind = kind;
  deviceNotice.dataset.deviceSource = source || 'unknown';
  deviceNotice.hidden = false;
  deviceNoticeBrand.hidden = !branded;
  deviceNoticeBrand.textContent = brand.toUpperCase();
  deviceNoticeCopy.hidden = false;
  deviceNoticeCopy.textContent = branded ? primary.slice(brand.length + 1) : primary;
  updateFirmwareStatusRows();
}

function updateStatusBar() {
  if (!deviceNotice || !deviceNoticeVersions) return;

  if ([Target.SPOTYKACH, Target.X_RUNTIME].includes(currentFirmwareTarget())) {
    setStatusBarContent('Spotykach connected', '', 'connected', 'usb');
    return;
  }

  if (virtualDiskBusy || virtualDiskSourceLoading || virtualDiskUpdatePending) {
    if (deviceNoticeTypingTimer) window.clearInterval(deviceNoticeTypingTimer);
    if (deviceNoticeTransitionTimer) window.clearTimeout(deviceNoticeTransitionTimer);
    deviceNoticeTypingTimer = undefined;
    deviceNoticeTransitionTimer = undefined;
    setStatusBarContent('updating', '', 'updating', 'disk');
    return;
  }
  if (flashing) {
    if (deviceNoticeTypingTimer) window.clearInterval(deviceNoticeTypingTimer);
    if (deviceNoticeTransitionTimer) window.clearTimeout(deviceNoticeTransitionTimer);
    deviceNoticeTypingTimer = undefined;
    deviceNoticeTransitionTimer = undefined;
    setStatusBarContent('DFU mode', '', 'dfu-mode', 'usb');
    return;
  }
  if (activeDeviceNotice?.kind === 'disconnect') {
    setStatusBarContent('disconnect', '', 'disconnect', activeDeviceNotice.source);
    return;
  }
  if (dfuModeReady) {
    if (deviceNoticeTypingTimer) window.clearInterval(deviceNoticeTypingTimer);
    if (deviceNoticeTransitionTimer) window.clearTimeout(deviceNoticeTransitionTimer);
    deviceNoticeTypingTimer = undefined;
    deviceNoticeTransitionTimer = undefined;
    setStatusBarContent('DFU mode', '', 'dfu-mode', 'usb');
    return;
  }
  if (virtualDiskEntering) {
    if (deviceNoticeTypingTimer) window.clearInterval(deviceNoticeTypingTimer);
    if (deviceNoticeTransitionTimer) window.clearTimeout(deviceNoticeTransitionTimer);
    deviceNoticeTypingTimer = undefined;
    deviceNoticeTransitionTimer = undefined;
    setStatusBarContent('GOHO connecting', '', 'goho', 'cdc');
    return;
  }
  if (virtualDiskReady) {
    setStatusBarContent('GOHO connected', '', 'connected', 'disk');
    return;
  }
  if (activeDeviceNotice?.kind === 'goho') {
    if ((deviceNotice.dataset.deviceKind === 'goho' && deviceNoticeTypingTimer)
      || (deviceNotice.dataset.deviceKind === 'connecting-flash' && deviceNoticeTransitionTimer)) return;
    setStatusBarContent('GOHO connected', '', 'connected', activeDeviceNotice.source);
    return;
  }
  if (activeDeviceNotice) {
    setStatusBarContent(
      activeDeviceNotice.kind === 'disconnect' ? 'disconnect' : 'unknown device',
      '',
      activeDeviceNotice.kind,
      activeDeviceNotice.source,
    );
    return;
  }
  setStatusBarContent('disconnect', '', 'disconnected', '');
}

function presentDeviceNotice(kind, source) {
  if (!deviceNotice || !deviceNoticeText || !deviceNoticeBrand || !deviceNoticeCopy || !deviceNoticeVersions) return;
  window.clearTimeout(deviceNoticeHideTimer);
  window.clearTimeout(deviceNoticeTransitionTimer);
  window.clearInterval(deviceNoticeTypingTimer);
  deviceNoticeTypingTimer = undefined;
  deviceNoticeTransitionTimer = undefined;

  activeDeviceNotice = { kind, source };
  if (kind === 'goho') {
    virtualDiskUpdatePending = false;
    clearVirtualDiskUpdateRecoveryTimer();
  }

  if (kind === 'goho') {
    const message = 'GOHO connecting';
    const brandLength = 'GOHO'.length;
    let visibleCharacters = 0;
    deviceNotice.dataset.branded = 'true';
    deviceNotice.dataset.deviceKind = 'goho';
    deviceNotice.dataset.deviceSource = source || 'unknown';
    deviceNotice.hidden = false;
    deviceNoticeBrand.hidden = false;
    deviceNoticeBrand.textContent = '';
    deviceNoticeCopy.hidden = false;
    deviceNoticeCopy.textContent = '';
    updateFirmwareStatusRows();
    deviceNoticeTypingTimer = window.setInterval(() => {
      visibleCharacters += 1;
      deviceNoticeBrand.textContent = message.slice(0, Math.min(visibleCharacters, brandLength));
      deviceNoticeCopy.textContent = visibleCharacters > brandLength
        ? message.slice(brandLength, visibleCharacters)
        : '';
      if (visibleCharacters >= message.length) {
        window.clearInterval(deviceNoticeTypingTimer);
        deviceNoticeTypingTimer = undefined;
        deviceNotice.dataset.deviceKind = 'connecting-flash';
        deviceNoticeTransitionTimer = window.setTimeout(() => {
          if (deviceNotice.dataset.deviceKind !== 'connecting-flash') return;
          setStatusBarContent('GOHO connected', '', 'connected', source);
          deviceNoticeTransitionTimer = undefined;
        }, DEVICE_NOTICE_CONNECT_FLASH_MS);
      }
    }, Math.ceil(1000 / 12));
    return;
  }

  setStatusBarContent(kind === 'disconnect' ? 'disconnect' : 'unknown device', '', kind, source);
  const notice = activeDeviceNotice;
  deviceNoticeHideTimer = window.setTimeout(() => {
    if (activeDeviceNotice !== notice) return;
    activeDeviceNotice = undefined;
    updateStatusBar();
  }, DEVICE_NOTICE_DURATION_MS);
}

function queueDeviceDisconnectNotice({ source, identity = '' }) {
  const key = identity || `${source}:unidentified`;
  if (identity) deviceFirmwareNamesByIdentity.delete(identity);
  refreshDetectedFirmwareName();
  updateFirmwareStatusRows();
  const now = Date.now();
  const recent = recentDeviceDisconnectKeys.get(key);
  if (recent && now - recent < 4000) return;
  recentDeviceDisconnectKeys.set(key, now);
  recentDeviceNoticeKeys.delete(key);
  if (!pendingDeviceDisconnect) pendingDeviceDisconnect = { keys: new Set(), sources: new Set() };
  pendingDeviceDisconnect.keys.add(key);
  pendingDeviceDisconnect.sources.add(source);
  window.clearTimeout(deviceDisconnectTimer);
  deviceDisconnectTimer = window.setTimeout(() => {
    const batch = pendingDeviceDisconnect;
    pendingDeviceDisconnect = undefined;
    if (!batch) return;
    const disconnectedAt = Date.now();
    for (const key of batch.keys) recentDeviceDisconnectKeys.set(key, disconnectedAt);
    for (const [key, value] of recentDeviceDisconnectKeys) {
      if (disconnectedAt - value > 8000) recentDeviceDisconnectKeys.delete(key);
    }
    presentDeviceNotice('disconnect', [...batch.sources].join(','));
  }, 250);
}

function serialPortNoticeIdentity(port) {
  try {
    const info = port.getInfo();
    return usbDeviceNoticeIdentity(info.usbVendorId, info.usbProductId);
  } catch {
    return '';
  }
}
function queueDeviceConnectionNotice({ source, identity = '', names = [] }) {
  const deviceNames = names.map((name) => String(name || '').trim()).filter(Boolean);
  const labelKey = deviceNames.map((name) => name.toLowerCase()).sort().join('|');
  const key = identity || (labelKey ? `name:${labelKey}` : `${source}:unidentified`);
  recentDeviceDisconnectKeys.delete(key);
  if (deviceNames.length) {
    const previousNames = deviceFirmwareNamesByIdentity.get(key) || [];
    deviceFirmwareNamesByIdentity.set(key, [...new Set([...previousNames, ...deviceNames])]);
  }
  refreshDetectedFirmwareName();
  updateFirmwareStatusRows();

  const detectedGoho = deviceNames.some((name) => /goho/i.test(name))
    || gohoCdcIdentityMatches(identity);
  const knownGoho = detectedGoho || Boolean(detectedFirmwareName);
  if (virtualDiskUpdatePending && knownGoho) {
    virtualDiskUpdatePending = false;
    clearVirtualDiskUpdateRecoveryTimer();
    updateStatusBar();
  }

  const now = Date.now();
  const recent = recentDeviceNoticeKeys.get(key);
  if (recent && now - recent.time < 4000) {
    if (detectedGoho && recent.kind !== 'goho') {
      recent.kind = 'goho';
      recent.time = now;
      presentDeviceNotice('goho', source);
    }
    return;
  }
  if (!pendingDeviceNotice) pendingDeviceNotice = { keys: new Map(), names: [], sources: new Set() };
  pendingDeviceNotice.keys.set(key, detectedGoho ? 'goho' : 'unknown');
  pendingDeviceNotice.names.push(...deviceNames);
  pendingDeviceNotice.sources.add(source);
  window.clearTimeout(deviceNoticeTimer);
  deviceNoticeTimer = window.setTimeout(() => {
    const batch = pendingDeviceNotice;
    pendingDeviceNotice = undefined;
    if (!batch) return;
    const kind = batch.names.some((name) => /goho/i.test(name)) ? 'goho' : 'unknown';
    const shownAt = Date.now();
    for (const key of batch.keys.keys()) recentDeviceNoticeKeys.set(key, { time: shownAt, kind });
    for (const [key, value] of recentDeviceNoticeKeys) {
      if (shownAt - value.time > 8000) recentDeviceNoticeKeys.delete(key);
    }
    presentDeviceNotice(kind, [...batch.sources].join(','));
  }, DEVICE_NOTICE_DEBOUNCE_MS);
}

async function reportSerialDeviceConnection(port) {
  if (!port || typeof port.getInfo !== 'function') return;
  try {
    const info = port.getInfo();
    const names = [];
    if (navigator.usb && typeof navigator.usb.getDevices === 'function'
      && Number.isInteger(info.usbVendorId) && Number.isInteger(info.usbProductId)) {
      try {
        const devices = await navigator.usb.getDevices();
        const device = devices.find((item) => (
          item.vendorId === info.usbVendorId && item.productId === info.usbProductId
        ));
        if (device) names.push(device.manufacturerName, device.productName);
      } catch { /* WebUSB metadata is optional; Web Serial exposes USB IDs only. */ }
    }
    const identity = usbDeviceNoticeIdentity(info.usbVendorId, info.usbProductId);
    if (!names.some((name) => /goho/i.test(name)) && gohoCdcIdentityMatches(identity)) names.push('GOHO CDC');
    queueDeviceConnectionNotice({ source: 'cdc', identity, names });
  } catch {
    queueDeviceConnectionNotice({ source: 'cdc', names: [] });
  }
}

async function scanPreviouslyConnectedDeviceNotices() {
  let usbDevices = [];
  if ('usb' in navigator) {
    try {
      usbDevices = await navigator.usb.getDevices();
      for (const device of usbDevices) {
        queueDeviceConnectionNotice({
          source: 'usb',
          identity: usbDeviceNoticeIdentity(device.vendorId, device.productId),
          names: [device.manufacturerName, device.productName],
        });
      }
    } catch { /* Only inspect USB devices this origin has already been allowed to see. */ }
  }

  if ('serial' in navigator) {
    try {
      const ports = await navigator.serial.getPorts();
      const binding = readGohoCdcBinding();
      for (const port of ports) {
        if (port.connected === false || typeof port.getInfo !== 'function') continue;
        try {
          const info = port.getInfo();
          const matchingUsbDevice = usbDevices.find((device) => (
            device.vendorId === info.usbVendorId && device.productId === info.usbProductId
          ));
          const names = [matchingUsbDevice?.manufacturerName, matchingUsbDevice?.productName].filter(Boolean);
          const bindingMatches = binding
            && binding.vendorId === info.usbVendorId
            && binding.productId === info.usbProductId;
          if (bindingMatches && !names.some((name) => /goho/i.test(name))) names.push('GOHO CDC');
          queueDeviceConnectionNotice({
            source: 'cdc',
            identity: usbDeviceNoticeIdentity(info.usbVendorId, info.usbProductId),
            names,
          });
        } catch { /* Skip ports whose metadata is unavailable. */ }
      }
    } catch { /* Previously authorized serial ports are optional. */ }
  }
}

function isGohoUsbMidiPort(port) {
  const label = `${port?.manufacturer || ''} ${port?.name || ''}`;
  return /goho/i.test(label) && !/(?:\bBLE\b|Bluetooth|\bC6\b)/i.test(label);
}

function midiPortVersionKey(port) {
  return `${port?.type || 'port'}:${port?.id || port?.name || 'unknown'}`;
}

function gohoMidiCacheIdentity(port) {
  if (!port) return '';
  try {
    const info = port.getInfo?.() || {};
    const vendorId = Number.isInteger(info.usbVendorId) ? info.usbVendorId : '';
    const productId = Number.isInteger(info.usbProductId) ? info.usbProductId : '';
    const manufacturer = String(info.manufacturer || port.manufacturer || '').trim().toLowerCase();
    const name = String(info.name || port.name || '').trim().toLowerCase();
    return [vendorId, productId, manufacturer, name].join('|');
  } catch {
    return '';
  }
}

function readGohoMidiVersionCache(identity) {
  if (!identity) return undefined;
  try {
    const cache = JSON.parse(localStorage.getItem(GOHO_MIDI_VERSION_CACHE_KEY) || '{}');
    const record = cache[identity];
    if (!record || !Number.isFinite(record.savedAt)
      || Date.now() - record.savedAt > GOHO_MIDI_VERSION_CACHE_MAX_AGE_MS) return undefined;
    return record;
  } catch {
    return undefined;
  }
}

function writeGohoMidiVersionCache(port, values) {
  const identity = gohoMidiCacheIdentity(port);
  if (!identity) return;
  try {
    const cache = JSON.parse(localStorage.getItem(GOHO_MIDI_VERSION_CACHE_KEY) || '{}');
    cache[identity] = { ...cache[identity], ...values, savedAt: Date.now() };
    const keys = Object.keys(cache);
    if (keys.length > 20) {
      keys.sort((a, b) => (cache[b]?.savedAt || 0) - (cache[a]?.savedAt || 0));
      for (const key of keys.slice(20)) delete cache[key];
    }
    localStorage.setItem(GOHO_MIDI_VERSION_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Live MIDI reports remain authoritative when browser storage is unavailable.
  }
}

function restoreGohoMidiVersionCache(port) {
  const cached = readGohoMidiVersionCache(gohoMidiCacheIdentity(port));
  if (!cached) return;
  const sourceKey = midiPortVersionKey(port);
  let changed = false;
  if ((!midiBootloaderSourceKey || midiBootloaderSourceKey === sourceKey)
    && cached.bootloaderVersion && cached.bootloaderName) {
    midiReportedBootloaderName = cached.bootloaderName;
    midiReportedBootloaderVersion = cached.bootloaderVersion;
    midiBootloaderSourceKey = sourceKey;
    changed = true;
  }
  if ((!midiFirmwareSourceKey || midiFirmwareSourceKey === sourceKey)
    && cached.firmwareVersion && cached.firmwareName) {
    midiReportedFirmwareName = cached.firmwareName;
    midiReportedFirmwareVersion = cached.firmwareVersion;
    midiFirmwareSourceKey = sourceKey;
    changed = true;
  }
  if (changed) updateFirmwareStatusRows();
}

function applyGohoMidiVersionRecord(record, sourceKey, port) {
  const version = `${record.major}.${record.minor}.${record.patch}`;
  if (record.type === 1) {
    const identity = GOHO_BOOTLOADER_IDS[record.bootloaderId];
    if (!identity) return;
    midiReportedBootloaderName = identity.name;
    midiReportedBootloaderVersion = version;
    midiBootloaderSourceKey = sourceKey;
  } else if (record.type === 2 && record.bootloaderId === 0) {
    midiReportedFirmwareName = firmwareNameFromDeviceLabels([record.name])
      || formatFirmwareName(record.name)
      || record.name;
    midiReportedFirmwareVersion = version;
    midiFirmwareSourceKey = sourceKey;
  } else {
    return;
  }
  writeGohoMidiVersionCache(port, record.type === 1
    ? { bootloaderName: midiReportedBootloaderName, bootloaderVersion: midiReportedBootloaderVersion }
    : { firmwareName: midiReportedFirmwareName, firmwareVersion: midiReportedFirmwareVersion });
  updateFirmwareStatusRows();
}

function finishGohoMidiVersionRecord(input, state) {
  const record = state.record;
  state.active = false;
  if (!record || record.protocol !== 1 || ![1, 2].includes(record.type)
    || !Number.isInteger(record.bootloaderId)
    || ![record.major, record.minor, record.patch].every((part) => Number.isInteger(part) && part >= 0 && part <= 127)
    || !Number.isInteger(record.nameLength) || record.nameLength < 1 || record.nameLength > 32
    || record.nameBytes.length !== record.nameLength
    || record.nameBytes.some((byte) => byte < 0x20 || byte > 0x7E)) return;
  const name = String.fromCharCode(...record.nameBytes);
  applyGohoMidiVersionRecord({ ...record, name }, midiPortVersionKey(input), input);
}

function handleGohoMidiVersionMessage(input, event) {
  const data = event.data;
  if (!data || data.length < 3 || data[0] !== USB_MIDI_VERSION_CHANNEL_STATUS) return;
  const [, controller, value] = data;
  let state = midiVersionReceiverStates.get(input);
  if (controller === USB_MIDI_VERSION_CC.queryOrMarker && value === 2) {
    state = { active: true, record: { nameBytes: [] } };
    midiVersionReceiverStates.set(input, state);
    return;
  }
  if (!state?.active) return;
  if (controller === USB_MIDI_VERSION_CC.queryOrMarker && value === 3) {
    finishGohoMidiVersionRecord(input, state);
    return;
  }
  const record = state.record;
  if (controller === USB_MIDI_VERSION_CC.protocol) record.protocol = value;
  else if (controller === USB_MIDI_VERSION_CC.recordType) record.type = value;
  else if (controller === USB_MIDI_VERSION_CC.bootloaderId) record.bootloaderId = value;
  else if (controller === USB_MIDI_VERSION_CC.major) record.major = value;
  else if (controller === USB_MIDI_VERSION_CC.minor) record.minor = value;
  else if (controller === USB_MIDI_VERSION_CC.patch) record.patch = value;
  else if (controller === USB_MIDI_VERSION_CC.nameLength) record.nameLength = value;
  else if (controller === USB_MIDI_VERSION_CC.nameByte && record.nameBytes.length < 32) record.nameBytes.push(value);
}

function attachGohoMidiVersionInput(input) {
  if (!input || watchedMidiVersionInputs.has(input)) return Promise.resolve();
  watchedMidiVersionInputs.add(input);
  input.addEventListener('midimessage', (event) => handleGohoMidiVersionMessage(input, event));
  return input.open().catch(() => {});
}

async function queryGohoMidiVersions(midiAccess) {
  if (!midiAccess) return;
  const inputs = [...midiAccess.inputs.values()].filter((port) => port.state === 'connected' && isGohoUsbMidiPort(port));
  if (!inputs.length) return;
  await Promise.all(inputs.map(attachGohoMidiVersionInput));
  inputs.forEach(restoreGohoMidiVersionCache);
  const outputs = [...midiAccess.outputs.values()].filter((port) => port.state === 'connected' && isGohoUsbMidiPort(port));
  for (const output of outputs) {
    const key = midiPortVersionKey(output);
    const lastSent = midiVersionQueryTimes.get(key) || 0;
    if (Date.now() - lastSent < 2000) continue;
    midiVersionQueryTimes.set(key, Date.now());
    try {
      await output.open();
      output.send([USB_MIDI_VERSION_CHANNEL_STATUS, USB_MIDI_VERSION_CC.queryOrMarker, 1]);
    } catch {
      // MIDI permission or an endpoint may disappear while connecting.
    }
  }
}

async function requestGohoMidiVersionAccess() {
  if (typeof navigator.requestMIDIAccess !== 'function') return;
  try {
    const midiAccess = await navigator.requestMIDIAccess({ sysex: false });
    watchMidiDeviceConnections(midiAccess, true);
    await queryGohoMidiVersions(midiAccess);
  } catch {
    // The site keeps working when Web MIDI is unsupported or permission is denied.
  }
}

function clearGohoMidiVersionForPort(port) {
  if (!port || port.type !== 'input') return;
  const sourceKey = midiPortVersionKey(port);
  if (midiBootloaderSourceKey === sourceKey) {
    midiReportedBootloaderName = '';
    midiReportedBootloaderVersion = '';
    midiBootloaderSourceKey = '';
  }
  if (midiFirmwareSourceKey === sourceKey) {
    midiReportedFirmwareName = '';
    midiReportedFirmwareVersion = '';
    midiFirmwareSourceKey = '';
  }
  updateFirmwareStatusRows();
}

function watchMidiDeviceConnections(midiAccess, reportExisting = false) {
  if (!midiAccess) return;
  if (watchedMidiAccesses.has(midiAccess)) {
    void queryGohoMidiVersions(midiAccess);
    return;
  }
  watchedMidiAccesses.add(midiAccess);
  const ports = [...midiAccess.inputs.values(), ...midiAccess.outputs.values()];
  for (const port of ports) {
    const key = `${port.type}:${port.id || port.name || 'port'}`;
    midiDeviceConnectionStates.set(key, port.state);
    if (reportExisting && port.state === 'connected') {
      const names = [port.manufacturer, port.name].filter(Boolean);
      if (!/(?:\bBLE\b|Bluetooth|\bC6\b)/i.test(names.join(' '))) {
        queueDeviceConnectionNotice({ source: 'midi', identity: `midi:${key}`, names });
      }
    }
  }
  midiAccess.addEventListener('statechange', (event) => {
    const port = event.port || event.target;
    if (!port || typeof port.state !== 'string') return;
    const key = `${port.type}:${port.id || port.name || 'port'}`;
    const previousState = midiDeviceConnectionStates.get(key);
    midiDeviceConnectionStates.set(key, port.state);
    if (port.state === 'disconnected' && previousState === 'connected') {
      queueDeviceDisconnectNotice({ source: 'midi', identity: `midi:${key}` });
      clearGohoMidiVersionForPort(port);
      void queryGohoMidiVersions(midiAccess);
      return;
    }
    if (port.state !== 'connected' || previousState === 'connected') return;
    const names = [port.manufacturer, port.name].filter(Boolean);
    if (/(?:\bBLE\b|Bluetooth|\bC6\b)/i.test(names.join(' '))) return;
    queueDeviceConnectionNotice({ source: 'midi', identity: `midi:${key}`, names });
    void queryGohoMidiVersions(midiAccess);
  });
  void queryGohoMidiVersions(midiAccess);
}

async function watchPreviouslyGrantedMidiAccess() {
  if (typeof navigator.requestMIDIAccess !== 'function' || !navigator.permissions?.query) return;
  try {
    const permission = await navigator.permissions.query({ name: 'midi', sysex: false });
    if (permission.state !== 'granted') return;
    watchMidiDeviceConnections(await navigator.requestMIDIAccess({ sysex: false }), true);
  } catch { /* Do not request MIDI permission on page load. */ }
}

window.addEventListener('pageshow', (event) => {
  if (event.persisted) void watchPreviouslyGrantedMidiAccess();
});

function scanConnectedMediaDeviceChanges(notifyChanges, reportInitialGoho = false) {
  mediaDeviceScan = mediaDeviceScan.then(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const wasInitialized = mediaDeviceSnapshotInitialized;
    const devices = await navigator.mediaDevices.enumerateDevices();
    const nextSnapshot = new Map();
    for (const device of devices) {
      if (!['audioinput', 'audiooutput'].includes(device.kind) || !device.deviceId
        || ['default', 'communications'].includes(device.deviceId)) continue;
      const key = `${device.kind}:${device.deviceId}`;
      nextSnapshot.set(key, device);
      if (reportInitialGoho && /goho/i.test(device.label || '')) {
        queueDeviceConnectionNotice({
          source: 'audio',
          identity: `media:${device.groupId || key}`,
          names: [device.label],
        });
      }
      if (notifyChanges && mediaDeviceSnapshotInitialized && !mediaDeviceSnapshot.has(key)) {
        queueDeviceConnectionNotice({
          source: 'audio',
          identity: `media:${device.groupId || key}`,
          names: [device.label],
        });
      }
    }
    if (notifyChanges && mediaDeviceSnapshotInitialized) {
      for (const [key, device] of mediaDeviceSnapshot) {
        if (nextSnapshot.has(key)) continue;
        queueDeviceDisconnectNotice({
          source: 'audio',
          identity: `media:${device.groupId || key}`,
        });
      }
    }
    mediaDeviceSnapshot = nextSnapshot;
    mediaDeviceSnapshotInitialized = true;
    updateFirmwareStatusRows();
  }).catch(() => {});
  return mediaDeviceScan;
}

function serialPortUsbIdentity(port) {
  const info = port.getInfo();
  return Number.isInteger(info.usbVendorId) && Number.isInteger(info.usbProductId)
    ? { vendorId: info.usbVendorId, productId: info.usbProductId }
    : undefined;
}

function gohoCdcIdentityMatches(identity) {
  const binding = readGohoCdcBinding();
  return Boolean(binding && identity === usbDeviceNoticeIdentity(binding.vendorId, binding.productId));
}

function readGohoCdcBinding() {
  try {
    const value = JSON.parse(localStorage.getItem(GOHO_CDC_BINDING_STORAGE_KEY) || 'null');
    return Number.isInteger(value?.vendorId) && Number.isInteger(value?.productId) ? value : undefined;
  } catch {
    return undefined;
  }
}

function rememberGohoCdcPort(port) {
  const identity = serialPortUsbIdentity(port);
  if (!identity) return;
  try { localStorage.setItem(GOHO_CDC_BINDING_STORAGE_KEY, JSON.stringify(identity)); } catch { /* Optional browser-local shortcut. */ }
}

function currentFirmwareTarget() {
  if (firmwareTarget === Target.NONE && virtualDiskReady && verifiedGohoVolume) return Target.GOHO;
  return effectiveFirmwareTarget(firmwareTarget, spotykachBoardConfirmed);
}

function canFlashSelectedGohoImage(device = selectedUsbDevice, source = selectedBootloader) {
  return dfuModeReady && !virtualDiskBusy && !virtualDiskSourceLoading && !virtualDiskUpdatePending
    && mayWriteGohoDfu(device, {
      target: currentFirmwareTarget(), boardConfirmed: gohoDfuBoardConfirmed, admin: adminMode, source,
    });
}

function updateFlashButton() {
  flashButton.disabled = flashing || !canFlashSelectedGohoImage();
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
  return displayFirmwareProductName(entry);
}

function formatFirmwareName(value) {
  return String(value || '')
    .replace(/[_\s-]*plus\b/gi, ' +')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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

function updateFirmwareSourceUi() {
  if (dfuTitle) {
    dfuTitle.textContent = 'DFU';
    dfuTitle.hidden = !adminMode;
  }
  const diskSourceBusy = virtualDiskBusy || virtualDiskSourceLoading;
  const target = currentFirmwareTarget();
  const dfuChoices = permittedDfuEntries(target, adminMode, [GOHO_STANDALONE_DFU, ...adminDfuComboEntries(adminMode)]);
  const dfuLocked = !dfuChoices.length || flashing;
  const firmwareBrowseLocked = diskSourceBusy || !diskFirmwareGroups.length;
  gohoDfuChoices.hidden = !dfuChoices.length;
  gohoBootloaderButton.disabled = dfuLocked;
  bootloaderLocalButton.disabled = dfuLocked || !dfuModeReady || !gohoDfuBoardConfirmed;
  bootloaderFile.disabled = bootloaderLocalButton.disabled;
  dfuButton.disabled = flashing;
  firmwareUsbScan.disabled = flashing;
  gohoDfuConfirmLabel.hidden = !adminMode || !dfuModeReady;
  gohoDfuConfirm.disabled = flashing;
  gohoDfuConfirm.checked = gohoDfuBoardConfirmed;
  spotykachRomActions.hidden = !adminMode || target !== Target.STM32;
  spotykachRomConfirm.checked = spotykachRomConfirmed;
  spotykachRomConfirm.disabled = flashing;
  spotykachBootButton.disabled = flashing || !canFlashSpotykach(selectedUsbDevice, true);
  dfuButton.textContent = selectedUsbDevice ? '重新选择 USB 设备' : '选择 USB 设备';
  gohoBootloaderButton.closest('.firmware-source-row')?.classList.toggle('is-disabled', dfuLocked);
  if (dfuLocked) {
    bootloaderVersionMenu.hidden = true;
    gohoBootloaderButton.setAttribute('aria-expanded', 'false');
  }
  firmwareCascadeButton.disabled = firmwareBrowseLocked;
  firmwareLocalButton.disabled = !virtualDiskReady || diskSourceBusy;
  firmwareFile.disabled = !virtualDiskReady || diskSourceBusy;
  virtualDiskFile.disabled = !virtualDiskReady || diskSourceBusy;
  firmwareCascade.closest('.firmware-source-row')?.classList.toggle('is-disabled', firmwareBrowseLocked);
  if (diskSourceBusy) closeFirmwareCascadeMenu();
  virtualDiskDropZone.classList.toggle('is-ready', virtualDiskReady && !diskSourceBusy);
  virtualDiskDropZone.setAttribute('aria-disabled', String(!virtualDiskReady || diskSourceBusy));
  flashButton.hidden = !dfuChoices.length;
  firmwareName.textContent = selectedBootloader?.name || (dfuModeReady
    ? '请选择固件；请先核对硬件再烧录' : '烧录前请用核心板 USB 1 进入 STM32 ROM DFU');
  renderFirmwareTargetPanels();
  updateFlashButton();
}

function sortFirmwareEntriesNewestFirst(a, b) {
  return String(b.buildDate || b.date || '').localeCompare(String(a.buildDate || a.date || ''))
    || String(b.version || b.id || '').localeCompare(String(a.version || a.id || ''), undefined, { numeric: true, sensitivity: 'base' });
}

function renderBootloaderVersionMenu() {
  bootloaderVersionMenu.replaceChildren();
  const dfuEntries = permittedDfuEntries(currentFirmwareTarget(), adminMode,
    [GOHO_STANDALONE_DFU, ...adminDfuComboEntries(adminMode)]);
  dfuEntries.forEach((entry) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'firmware-version-option';
    option.setAttribute('role', 'menuitem');
    option.textContent = `${entry.name} · ${entry.version}`;
    option.addEventListener('click', () => {
      if (!adminMode || !dfuEntries.includes(entry) || ![Target.STM32, Target.GOHO].includes(currentFirmwareTarget())) return;
      selectedBootloader = catalogSource(entry, entry.type);
      lastChosenBootloaderLabel = selectedBootloader.name;
      bootloaderVersionMenu.hidden = true;
      gohoBootloaderButton.setAttribute('aria-expanded', 'false');
      setDfuStatus(dfuModeReady ? `已选择：${selectedBootloader.name}`
        : '此设备在 GOHO 更新盘模式。请从核心板 USB 1 进入 STM32 ROM DFU，再选择镜像。');
      updateFirmwareSourceUi();
    });
    bootloaderVersionMenu.append(option);
  });
}

function renderFirmwareTargetPanels() {
  const target = currentFirmwareTarget();
  const dedicatedPanel = [Target.DAISY, Target.SPOTYKACH, Target.X_RUNTIME].includes(target);
  gohoRegularDiskActions.hidden = dedicatedPanel;
  spotykachXUpdateActions.hidden = !dedicatedPanel;
  dfuSpotykachActions.hidden = !dedicatedPanel;
  if (!dedicatedPanel) {
    renderedTargetPanel = '';
    spotykachXUpdateActions.replaceChildren();
    dfuSpotykachActions.replaceChildren();
    return;
  }
  closeFirmwareCascadeMenu();
  const renderKey = target + ':' + flashing + ':' + JSON.stringify([firmwareCatalog.spotykachX, firmwareCatalog.spotykachXUsbAudioBeta]);
  if (renderedTargetPanel === renderKey) return;
  renderedTargetPanel = renderKey;
  for (const panel of [spotykachXUpdateActions, dfuSpotykachActions]) {
    panel.replaceChildren();
    const notice = document.createElement('span');
    notice.className = 'catalog-status';
    notice.setAttribute('role', 'status');
    if (target === Target.DAISY) {
      notice.textContent = '这是通用 Daisy Bootloader，USB 不足以确认机型。不会显示 GOHO 固件。';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button button-secondary';
      button.textContent = '我确认所选设备是 Spotykach';
      button.addEventListener('click', () => {
        if (firmwareTarget !== Target.DAISY || !selectedUsbDevice) return;
        spotykachBoardConfirmed = true;
        updateFirmwareSourceUi();
        updateStatusBar();
      });
      panel.append(notice, button);
      continue;
    }
    notice.textContent = target === Target.SPOTYKACH
      ? 'Spotykach Bootloader · 只列应用固件，不更新 Bootloader'
      : '已识别 Spotykach X。更新前请先进入 Spotykach Bootloader。';
    panel.append(notice);
    const appEntries = spotykachEntries(Target.SPOTYKACH, firmwareCatalog.spotykachX, firmwareCatalog.spotykachXUsbAudioBeta);
    for (const [index, entry] of appEntries.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button ' + (index ? 'button-secondary' : 'button-primary');
      button.textContent = `烧录 ${entry.label}`;
      button.disabled = flashing || target !== Target.SPOTYKACH || !entry.asset;
      if (!entry.asset && entry.reason) button.title = entry.reason;
      button.addEventListener('click', () => void flashSpotykach(entry, false));
      panel.append(button);
    }
    const status = document.createElement('span');
    status.className = 'catalog-status';
    status.setAttribute('role', 'status');
    status.dataset.spotykachStatus = '';
    panel.append(status);
    const footer = document.createElement('small');
    const link = document.createElement('a');
    link.className = 'text-button';
    link.href = 'https://synthux.academy/firmware';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = '官方固件与说明 ↗';
    footer.append(link);
    if (appEntries.some(entry => entry.id === 'spotykach-x-usb-audio-beta')) {
      const betaLink = document.createElement('a');
      betaLink.className = 'text-button';
      betaLink.href = 'https://github.com/chenhaoyt2025/GOHO-firmware/tree/main/spotykach-x/usb-audio-beta';
      betaLink.target = '_blank';
      betaLink.rel = 'noopener noreferrer';
      betaLink.textContent = ' USB Audio Beta 说明与许可 ↗';
      footer.append(betaLink);
    }
    panel.append(footer);
  }
}

function canFlashSpotykach(device, boot) {
  if (!device || device !== selectedUsbDevice || virtualDiskBusy || virtualDiskSourceLoading || virtualDiskUpdatePending) return false;
  const type = classifyFirmwareDevice(device);
  return boot
    ? adminMode && spotykachRomConfirmed && !gohoDfuBoardConfirmed && dfuModeReady && type === Target.STM32
    : spotykachBoardConfirmed && currentFirmwareTarget() === Target.SPOTYKACH && type === Target.DAISY;
}

async function flashSpotykach(entry, boot) {
  const device = selectedUsbDevice;
  if (flashing || !canFlashSpotykach(device, boot)) return;
  const asset = boot ? SPOTYKACH_BOOT : entry.asset;
  if (!asset) return;
  const url = boot ? asset.url : entry.id === 'spotykach-stock'
    ? new URL(asset.file, import.meta.url).href : manifestFileUrl(asset.file);
  const check = () => {
    if (spotykachFlashDisconnected || !canFlashSpotykach(device, boot)) {
      throw new Error('设备已断开或选择已变更。');
    }
  };
  const show = (message, percent) => {
    if (typeof percent === 'number') flashProgress.value = percent;
    setDfuStatus(message);
    for (const panel of [spotykachXUpdateActions, dfuSpotykachActions]) {
      const status = panel.querySelector('[data-spotykach-status]');
      if (status) status.textContent = message;
    }
  };
  flashing = true;
  spotykachFlashDevice = device;
  spotykachFlashDisconnected = false;
  flashProgress.hidden = false;
  flashProgress.value = 0;
  updateFirmwareSourceUi();
  let result, started = false;
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), 45000);
  try {
    show('正在下载并校验固件，尚未擦除。');
    const { bytes } = await resolveFirmwareSource({ kind: 'remote', name: entry.label, catalog: asset, url }, { signal: deadline.signal });
    clearTimeout(timer);
    check();
    if (!device.opened) await device.open();
    const descriptor = await readDfuFunctionalDescriptor(device);
    if (!descriptor?.canDownload || descriptor.version !== 0x011a) throw new Error('未确认 DfuSe 下载接口，未擦除。');
    const { resolveRomFlashInterface } = await import('./dfu-rom-interface.mjs?v=1');
    const makePlan = name => spotykachDfuPlan({ boot, memoryName: name, segments: parseMemoryDescriptor(name), bytes,
      transferSize: descriptor.transferSize });
    const settings = await resolveRomFlashInterface(device, dfuModeInterfaces(device), name => {
      try { makePlan(name); return true; } catch { return false; }
    }).catch(() => { throw new Error('没有匹配的 Spotykach DFU Flash 区域，未擦除。'); });
    const plan = makePlan(settings.memoryName);
    check();
    const config = settings.configuration.configurationValue;
    if (device.configuration?.configurationValue !== config) await device.selectConfiguration(config);
    const intf = settings.intf.interfaceNumber;
    await device.claimInterface(intf);
    const alternate = settings.alternate.alternateSetting;
    if (device.configuration.interfaces.find(i => i.interfaceNumber === intf)?.alternate?.alternateSetting !== alternate) {
      await device.selectAlternateInterface(intf, alternate);
    }
    await ensureDfuIdle(device, intf);
    check();
    const download = async (block, chunk) => {
      const sent = await dfuOut(device, intf, DFU.DNLOAD, block, chunk);
      if (sent !== chunk.byteLength) throw new Error('DFU 传输长度不完整。');
    };
    const awaitIdle = () => pollDfu(device, intf, state => state === DFU.STATE_DNLOAD_IDLE);
    await writeSpotykachDfu({ plan, bytes, check, download, awaitIdle, onStage: show,
      command: async (code, address) => {
        const packet = new Uint8Array(5);
        packet[0] = code;
        new DataView(packet.buffer).setUint32(1, address, true);
        if (code === DFU.ERASE_SECTOR) started = true;
        await download(0, packet);
        await awaitIdle();
      },
    });
    try {
      await pollDfu(device, intf, state => [DFU.STATE_MANIFEST, DFU.STATE_MANIFEST_WAIT_RESET, DFU.STATE_IDLE].includes(state));
    } catch (error) {
      if (!spotykachFlashDisconnected && !/not.?found|disconnect|device.*unavailable/i.test(String(error))) throw error;
    }
    result = boot ? 'Spotykach V2 Bootloader 写入完成。可退出 DFU 后重新连接。'
      : `${entry.label} 写入完成。设备将重启；如未自动退出烧录模式，请手动重启。`;
  } catch (error) {
    result = started ? `烧录未完成：${error.message || error}。请重新进入对应的 DFU 模式后重试。`
      : `未写入设备：${error.message || error}`;
  } finally {
    clearTimeout(timer);
    if (device.opened) try { await device.close(); } catch { /* Device can reboot on manifestation. */ }
    flashing = false;
    spotykachFlashDevice = undefined;
    updateFirmwareSourceUi();
    updateStatusBar();
    show(result);
  }
}

function isGohoFirmwareEntry(entry) {
  return /^GOHO\b/i.test(entry?.name || '') || /^goho-/i.test(entry?.id || '');
}

function renderFirmwareCatalog() {
  diskFirmwareEntries = firmwareCatalog.firmwares.filter((entry) => {
    const source = catalogSource(entry, 'firmware');
    return isFirmwareEntryVisible(entry, adminMode)
      && source.format === 'bin'
      && (adminMode || isGohoFirmwareEntry(entry));
  });
  const grouped = new Map();
  diskFirmwareEntries.forEach((entry) => {
    const name = displayFirmwareProductName(entry);
    if (!grouped.has(name)) grouped.set(name, []);
    grouped.get(name).push(entry);
  });
  diskFirmwareGroups = [...grouped.entries()]
    .map(([name, entries]) => ({
      name,
      adminOnly: !entries.some(isGohoFirmwareEntry),
      entries: entries.sort(sortFirmwareEntriesNewestFirst),
    }))
    .sort((a, b) => Number(b.adminOnly) - Number(a.adminOnly) || a.name.localeCompare(b.name));
  activeFirmwareGroupIndex = -1;
  firmwareModuleList.replaceChildren();
  if (!diskFirmwareGroups.length) {
    const empty = document.createElement('span');
    empty.className = 'firmware-menu-empty';
    empty.textContent = '没有在线 BIN APP';
    firmwareModuleList.append(empty);
  }
  diskFirmwareGroups.forEach((group, index) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'firmware-module-option';
    option.classList.toggle('is-admin-only', group.adminOnly);
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    option.innerHTML = `<span></span><span aria-hidden="true">›</span>`;
    option.firstElementChild.textContent = group.name;
    const reveal = () => renderFirmwareVersions(index);
    option.addEventListener('pointerenter', reveal);
    option.addEventListener('focus', reveal);
    option.addEventListener('click', reveal);
    firmwareModuleList.append(option);
  });
  firmwareVersionMenu.classList.remove('is-admin-only');
  firmwareVersionMenu.replaceChildren();
  const firstHint = document.createElement('span');
  firstHint.className = 'firmware-menu-empty';
  firstHint.textContent = diskFirmwareGroups.length ? '悬停或选择模块' : '没有版本';
  firmwareVersionMenu.append(firstHint);
  firmwareCatalogStatus.textContent = `${diskFirmwareGroups.length} 个模块 · ${diskFirmwareEntries.length} 个版本`;
  renderBootloaderVersionMenu();
  updateFirmwareSourceUi();
}

function positionFirmwareCascadeMenu() {
  if (firmwareCascadeMenu.hidden) return;
  const anchor = firmwareCascadeButton.getBoundingClientRect();
  const menu = firmwareCascadeMenu.getBoundingClientRect();
  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = Math.min(menu.width || 340, viewportWidth - 16);
  const height = Math.min(menu.height || 188, viewportHeight - 16);
  const left = Math.max(8, Math.min(anchor.left, viewportWidth - width - 8));
  const below = anchor.bottom + 5;
  const top = below + height <= viewportHeight - 8
    ? below
    : Math.max(8, Math.min(anchor.top - height - 5, viewportHeight - height - 8));
  firmwareCascadeMenu.style.left = `${left}px`;
  firmwareCascadeMenu.style.top = `${top}px`;
}

function closeFirmwareCascadeMenu() {
  window.clearTimeout(firmwareCascadeCloseTimer);
  firmwareCascadeMenu.hidden = true;
  firmwareCascadeButton.setAttribute('aria-expanded', 'false');
}

function scheduleFirmwareCascadeClose() {
  window.clearTimeout(firmwareCascadeCloseTimer);
  firmwareCascadeCloseTimer = window.setTimeout(closeFirmwareCascadeMenu, 180);
}

function renderFirmwareVersions(groupIndex) {
  const group = diskFirmwareGroups[groupIndex];
  if (!group) return;
  activeFirmwareGroupIndex = groupIndex;
  firmwareCascadeMenu.hidden = false;
  firmwareCascadeButton.setAttribute('aria-expanded', 'true');
  firmwareModuleList.querySelectorAll('.firmware-module-option').forEach((option, index) => {
    const active = index === groupIndex;
    option.classList.toggle('is-active', active);
    option.setAttribute('aria-selected', String(active));
  });
  firmwareVersionMenu.classList.toggle('is-admin-only', group.adminOnly);
  firmwareVersionMenu.replaceChildren();
  group.entries.forEach((entry) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'firmware-version-option';
    option.setAttribute('role', 'menuitem');
    option.textContent = displayFirmwareVersion(entry);
    option.addEventListener('click', () => {
      if (!isFirmwareEntryVisible(entry, adminMode)) {
        setVirtualDiskStatus('该测试固件仅在管理员模式下可用');
        return;
      }
      if (!virtualDiskReady) {
        setVirtualDiskStatus('进入 GOHO UPDATE 磁盘模式后才能烧录');
        return;
      }
      closeFirmwareCascadeMenu();
      void writeOnlineDiskFirmware(entry);
    });
    firmwareVersionMenu.append(option);
  });
  positionFirmwareCascadeMenu();
}

firmwareCascadeButton.addEventListener('click', () => {
  window.clearTimeout(firmwareCascadeCloseTimer);
  firmwareCascadeMenu.hidden = !firmwareCascadeMenu.hidden;
  firmwareCascadeButton.setAttribute('aria-expanded', String(!firmwareCascadeMenu.hidden));
  if (firmwareCascadeMenu.hidden) return;
  if (activeFirmwareGroupIndex >= 0) renderFirmwareVersions(activeFirmwareGroupIndex);
  else positionFirmwareCascadeMenu();
});
firmwareCascade.addEventListener('pointerleave', scheduleFirmwareCascadeClose);
firmwareCascade.addEventListener('pointerenter', () => window.clearTimeout(firmwareCascadeCloseTimer));
firmwareCascadeMenu.addEventListener('pointerenter', () => window.clearTimeout(firmwareCascadeCloseTimer));
firmwareCascadeMenu.addEventListener('pointerleave', scheduleFirmwareCascadeClose);
const repositionFirmwareCascadeMenu = () => positionFirmwareCascadeMenu();
window.addEventListener('resize', repositionFirmwareCascadeMenu, { passive: true });
window.addEventListener('scroll', repositionFirmwareCascadeMenu, { passive: true, capture: true });

async function loadFirmwareCatalog() {
  try {
    const response = await fetch(`${FIRMWARE_MANIFEST_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const manifest = await response.json();
    firmwareCatalog = {
      bootloaders: Array.isArray(manifest.bootloaders) ? manifest.bootloaders : [],
      firmwares: Array.isArray(manifest.firmwares) ? manifest.firmwares : [],
      spotykachX: manifest.spotykachX ?? null,
      spotykachXUsbAudioBeta: manifest.spotykachXUsbAudioBeta ?? null,
    };
    renderFirmwareCatalog();
    updateFirmwareStatusRows();
    updateStatusBar();
  } catch (error) {
    firmwareCatalogStatus.textContent = '在线列表不可用';
    firmwareModuleList.replaceChildren(Object.assign(document.createElement('span'), { className: 'firmware-menu-empty', textContent: '在线列表不可用' }));
    firmwareVersionMenu.replaceChildren(Object.assign(document.createElement('span'), { className: 'firmware-menu-empty', textContent: '—' }));
    diskFirmwareEntries = [];
    diskFirmwareGroups = [];
    updateFirmwareSourceUi();
    setDfuStatus(`在线固件列表：${error.message || error}；仍可使用本地文件`);
  }
}

gohoBootloaderButton.addEventListener('click', () => {
  window.clearTimeout(bootloaderMenuCloseTimer);
  if (gohoBootloaderButton.disabled) return;
  bootloaderVersionMenu.hidden = !bootloaderVersionMenu.hidden;
  gohoBootloaderButton.setAttribute('aria-expanded', String(!bootloaderVersionMenu.hidden));
});
const bootloaderCascade = gohoBootloaderButton.closest('.bootloader-cascade');
bootloaderCascade.addEventListener('pointerenter', () => window.clearTimeout(bootloaderMenuCloseTimer));
bootloaderCascade.addEventListener('pointerleave', () => {
  bootloaderMenuCloseTimer = window.setTimeout(() => {
    bootloaderVersionMenu.hidden = true;
    gohoBootloaderButton.setAttribute('aria-expanded', 'false');
  }, 180);
});
document.addEventListener('pointerdown', (event) => {
  if (bootloaderCascade.contains(event.target)) return;
  bootloaderVersionMenu.hidden = true;
  gohoBootloaderButton.setAttribute('aria-expanded', 'false');
});

bootloaderLocalButton.addEventListener('click', () => {
  if (!bootloaderLocalButton.disabled) bootloaderFile.click();
});

firmwareLocalButton.addEventListener('click', () => {
  if (!gohoRegularDiskActions.hidden && virtualDiskReady && !virtualDiskBusy && !virtualDiskSourceLoading) firmwareFile.click();
});

async function writeOnlineDiskFirmware(entry) {
  if (!entry || gohoRegularDiskActions.hidden || !virtualDiskReady || flashing || virtualDiskBusy || virtualDiskSourceLoading) return;
  if (!isFirmwareEntryVisible(entry, adminMode)) {
    setVirtualDiskStatus('该测试固件仅在管理员模式下可用');
    return;
  }
  virtualDiskSourceLoading = true;
  updateFirmwareSourceUi();
  setVirtualDiskStatus(`正在下载 ${catalogLabel(entry)}…`);
  try {
    const source = catalogSource(entry, 'firmware');
    const resolved = await resolveFirmwareSource(source);
    if (!isFirmwareEntryVisible(entry, adminMode)) throw new Error('管理员模式已关闭，已取消测试固件下载');
    if (!virtualDiskReady || !virtualDiskHandle) throw new Error('GOHO UPDATE 已断开，请重新进入磁盘模式');
    const fileName = decodeURIComponent(new URL(source.url).pathname.split('/').pop() || `${entry.id || 'application'}.bin`);
    if (!fileName.toLowerCase().endsWith('.bin')) throw new Error('虚拟磁盘只支持 application BIN');
    const file = new File([resolved.bytes], fileName, { type: 'application/octet-stream' });
    virtualDiskSourceLoading = false;
    updateFirmwareSourceUi();
    await loadVirtualDiskFile(file);
  } catch (error) {
    setVirtualDiskStatus(`在线 APP 失败：${error.message || error}`);
  } finally {
    virtualDiskSourceLoading = false;
    updateFirmwareSourceUi();
  }
}

function refreshLog() {
  if (serialLogRefreshTimer !== undefined) {
    window.clearTimeout(serialLogRefreshTimer);
    serialLogRefreshTimer = undefined;
  }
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

function getSerialLogTimestamp() {
  const second = Math.floor(Date.now() / 1000);
  if (second !== serialLogTimestampSecond) {
    serialLogTimestampSecond = second;
    serialLogTimestamp = new Date(second * 1000).toLocaleTimeString();
  }
  return serialLogTimestamp;
}

function scheduleLogRefresh() {
  if (serialLogRefreshTimer !== undefined) return;
  serialLogRefreshTimer = window.setTimeout(() => {
    serialLogRefreshTimer = undefined;
    refreshLog();
  }, SERIAL_LOG_REFRESH_INTERVAL_MS);
}

function appendSerialLogEntry(entry) {
  receivedChunks.push(entry);
  if (receivedChunks.length > SERIAL_LOG_MAX_ENTRIES) {
    receivedChunks.splice(0, receivedChunks.length - SERIAL_LOG_MAX_ENTRIES);
  }
  scheduleLogRefresh();
}

function addMessage(message) {
  appendSerialLogEntry({ time: getSerialLogTimestamp(), message });
}

function addBytes(direction, bytes) {
  appendSerialLogEntry({
    time: getSerialLogTimestamp(),
    direction,
    bytes: new Uint8Array(bytes),
  });
}

function applyFirmwareDevice(route, automatic = false) {
  const changed = route.kind !== firmwareTarget
    || Boolean(selectedUsbDevice || route.device) && !sameFirmwareDevice(selectedUsbDevice, route.device);
  selectedUsbDevice = route.device;
  firmwareTarget = route.kind;
  dfuModeReady = firmwareTarget === Target.STM32;
  if (changed) {
    gohoDfuBoardConfirmed = false;
    spotykachBoardConfirmed = false;
    spotykachRomConfirmed = false;
    selectedBootloader = undefined;
    bootloaderVersionMenu.hidden = true;
    gohoBootloaderButton.setAttribute('aria-expanded', 'false');
  }
  const descriptions = {
    [Target.STM32]: '已连接通用 STM32 ROM DFU；不能自动识别板型，请先确认 GOHO 与 USB 1。',
    [Target.GOHO]: '已识别 GOHO Bootloader；请使用核心板 USB 1 进入 STM32 ROM DFU 后烧录。',
    [Target.DAISY]: '已发现 Daisy Bootloader；请确认这是 Spotykach。',
    [Target.X_RUNTIME]: '已识别 Spotykach X；请先进入其 Bootloader 再选择应用。',
    [Target.MULTIPLE]: '有多个候选设备；请手动选择，网页不会自动选。',
    [Target.NONE]: '等待 USB 烧录设备；首次使用请点“选择 USB 设备”。',
  };
  if (changed || !automatic) setDfuStatus(descriptions[firmwareTarget]);
  renderBootloaderVersionMenu();
  updateFirmwareSourceUi();
}

async function refreshUsbDevices() {
  if (!('usb' in navigator) || flashing) return;
  const generation = ++usbRefreshGeneration;
  try {
    const devices = await navigator.usb.getDevices();
    if (generation !== usbRefreshGeneration || flashing) return;
    usbDevices = devices;
    const explicitlySelected = devices.find(device => sameFirmwareDevice(device, explicitlySelectedFirmwareDevice));
    if (!explicitlySelected) explicitlySelectedFirmwareDevice = undefined;
    applyFirmwareDevice(selectFirmwareDevice(devices, explicitlySelected), true);
  } catch (error) {
    if (generation !== usbRefreshGeneration || flashing) return;
    explicitlySelectedFirmwareDevice = undefined;
    applyFirmwareDevice({ kind: Target.NONE });
    setDfuStatus(`USB 扫描失败：${error.message || error}`);
  }
}

async function refreshSerialDevices() {
  if (!('serial' in navigator)) return;
  await navigator.serial.getPorts();
}

firmwareFile.addEventListener('change', async () => {
  const file = firmwareFile.files?.[0];
  firmwareFile.value = '';
  if (!file) return;
  if (!virtualDiskReady || !virtualDiskHandle) {
    setVirtualDiskStatus('GOHO UPDATE 未连接；请先进入磁盘模式再选择 APP');
    updateFirmwareSourceUi();
    return;
  }
  if (!file.name.toLowerCase().endsWith('.bin')) {
    setVirtualDiskStatus('虚拟磁盘 APP 只支持 .BIN 文件');
    return;
  }
  activeFirmwareGroupIndex = -1;
  closeFirmwareCascadeMenu();
  await loadVirtualDiskFile(file);
});

bootloaderFile.addEventListener('change', () => {
  const file = bootloaderFile.files?.[0];
  bootloaderFile.value = '';
  const lowerName = file?.name.toLowerCase() || '';
  if (file && !lowerName.endsWith('.bin') && !lowerName.endsWith('.hex')) {
    setDfuStatus('Bootloader 只支持 .bin 或 .hex');
    return;
  }
  if (!file) return;
  if (!dfuModeReady || !gohoDfuBoardConfirmed || !adminMode) {
    setDfuStatus('请先确认所选 GOHO 核心板已通过 USB 1 进入 DFU');
    updateFirmwareSourceUi();
    return;
  }
  selectedBootloader = localSource(file, 'bootloader');
  lastChosenBootloaderLabel = selectedBootloader.name;
  setDfuStatus(`已选择 Bootloader：${file.name}`);
  updateFirmwareSourceUi();
});

void loadFirmwareCatalog();


async function chooseFirmwareUsbDevice() {
  if (flashing) return;
  if (!('usb' in navigator)) {
    setDfuStatus(browserMessage('WebUSB'));
    return;
  }
  ++usbRefreshGeneration;
  try {
    const candidate = await navigator.usb.requestDevice({ filters: FLASH_DEVICE_FILTERS });
    ++usbRefreshGeneration;
    if (flashing) return;
    const kind = classifyFirmwareDevice(candidate);
    explicitlySelectedFirmwareDevice = kind === Target.NONE ? undefined : candidate;
    gohoDfuBoardConfirmed = false;
    spotykachBoardConfirmed = false;
    spotykachRomConfirmed = false;
    selectedBootloader = undefined;
    applyFirmwareDevice(kind === Target.NONE ? { kind: Target.NONE } : { kind, device: candidate });
    if (kind === Target.NONE) setDfuStatus('所选设备没有受支持的烧录身份，不显示固件。');
  } catch (error) {
    if (error.name !== 'NotFoundError') setDfuStatus(`未连接：${error.message || error}`);
  }
}

dfuButton.addEventListener('click', chooseFirmwareUsbDevice);
firmwareUsbScan.addEventListener('click', chooseFirmwareUsbDevice);
gohoDfuConfirm.addEventListener('change', () => {
  gohoDfuBoardConfirmed = adminMode && dfuModeReady && gohoDfuConfirm.checked;
  if (gohoDfuBoardConfirmed) spotykachRomConfirmed = false;
  updateFirmwareSourceUi();
});

spotykachRomConfirm.addEventListener('change', () => {
  spotykachRomConfirmed = adminMode && dfuModeReady && !flashing && spotykachRomConfirm.checked;
  if (spotykachRomConfirmed) gohoDfuBoardConfirmed = false;
  updateFirmwareSourceUi();
});
spotykachBootButton.addEventListener('click', () => void flashSpotykach(SPOTYKACH_BOOT, true));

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

async function resolveFirmwareSource(source, { signal, onVerify } = {}) {
  if (!source?.url) {
    if (source?.kind === 'remote') throw new Error(`${source.name} 没有 file 路径`);
    return source;
  }
  const response = await fetch(source.url, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`${source.name} 下载失败：HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (source.catalog) {
    onVerify?.();
    await verifyFirmwareIntegrity(source.catalog, bytes);
  }
  return { ...source, bytes };
}

async function loadDfuImages(onStage = setDfuStatus) {
  if (!dfuModeReady || !selectedBootloader) throw new Error('请先确认 DFU 模式并选择 goho bootloader');
  const sources = [selectedBootloader];
  if (sources.some((source) => source.type === 'dfu-combo') && !adminMode) throw new Error('Combo 只在管理员 DFU 模式可用');
  return Promise.all(sources.map(async (source) => {
    let resolved = source;
    if (source.kind === 'remote') {
      onStage('正在下载固件（尚未擦除 Flash）');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45000);
      try {
        resolved = await resolveFirmwareSource(source, {
          signal: controller.signal,
          onVerify: () => onStage('正在校验固件（尚未擦除 Flash）'),
        });
      } catch (error) {
        if (controller.signal.aborted && error.name === 'AbortError') {
          throw new Error('下载超过 45 秒，尚未擦除 Flash。可改选本地 HEX');
        }
        throw error;
      } finally {
        clearTimeout(timer);
      }
    }
    onStage('正在读取固件镜像（尚未擦除 Flash）');
    return { source, ...(await loadFirmwareImage(resolved)) };
  }));
}

async function openDfuDevice(device, images) {
  const matches = dfuModeInterfaces(device);
  if (classifyFirmwareDevice(device) !== Target.STM32 || !matches.length) {
    throw new Error('没有确认的 STM32 ROM DFU 接口，已阻止擦除。');
  }
  if (!device.opened) await device.open();
  const { resolveRomFlashInterface } = await import('./dfu-rom-interface.mjs?v=1');
  const settings = await resolveRomFlashInterface(device, matches, (name) => {
    if (!/^@Internal Flash\s*\//i.test(name)) return false;
    try {
      validateGohoDfuImages(images, 0x02, name);
      return true;
    } catch { return false; }
  });
  if (!device.configuration || device.configuration.configurationValue !== settings.configuration.configurationValue) {
    await device.selectConfiguration(settings.configuration.configurationValue);
  }
  await device.claimInterface(settings.intf.interfaceNumber);
  const activeAlternate = device.configuration.interfaces
    .find((item) => item.interfaceNumber === settings.intf.interfaceNumber)?.alternate?.alternateSetting ?? 0;
  if (settings.alternate.alternateSetting !== activeAlternate) {
    await device.selectAlternateInterface(settings.intf.interfaceNumber, settings.alternate.alternateSetting);
  }
  return settings;
}

function validateGohoDfuImages(images, protocol, memoryName) {
  if (images.length !== 1 || !/^@Internal Flash\s*\//i.test(memoryName || '')) {
    throw new Error('没有确认 STM32 内部 Flash；已阻止擦除。');
  }
  const [image] = images;
  const segments = parseMemoryDescriptor(memoryName);
  if (image.source.type === 'dfu-combo') validateBennuComboDfu(image, protocol, segments);
  else if (image.source.type === 'bootloader') validateStandaloneGohoBootloaderDfu(image, protocol, segments);
  else throw new Error('此 DFU 模式只允许 GOHO Bootloader 或 Bennu Combo。');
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
    setDfuStatus(`正在擦除 Flash：${Math.round((erased / length) * 100)}%`);
  }
}

async function flashDfu() {
  if (flashing || !canFlashSelectedGohoImage()) return;
  const device = selectedUsbDevice;
  const source = selectedBootloader;
  flashing = true;
  updateFirmwareSourceUi();
  updateStatusBar();
  flashProgress.hidden = false;
  flashProgress.value = 0;
  let deviceOpened = false;
  try {
    const images = await loadDfuImages();
    setDfuStatus('正在连接 STM32 DFU（尚未擦除 Flash）');
    if (selectedUsbDevice !== device || selectedBootloader !== source || !canFlashSelectedGohoImage(device, source)) {
      throw new Error('设备或固件选择已变更；没有擦除。');
    }
    const settings = await openDfuDevice(device, images);
    deviceOpened = true;
    const memoryName = settings.memoryName ?? settings.alternate.interfaceName;
    const intfNumber = settings.intf.interfaceNumber;
    setDfuStatus('正在检查 DFU 状态和 Flash 布局（尚未擦除 Flash）');
    await ensureDfuIdle(device, intfNumber);
    const descriptor = await readDfuFunctionalDescriptor(device);
    const transferSize = descriptor?.transferSize || DEFAULT_DFU_TRANSFER_SIZE;
    if (descriptor && !descriptor.canDownload) throw new Error('DFU 设备不支持下载');
    const manifestationTolerant = descriptor?.manifestationTolerant ?? true;
    const protocol = settings.alternate.interfaceProtocol;
    if (selectedUsbDevice !== device || selectedBootloader !== source || !canFlashSelectedGohoImage(device, source)) {
      throw new Error('设备或固件选择已变更；没有擦除。');
    }
    validateGohoDfuImages(images, protocol, memoryName);
    const totalBytes = images.reduce((sum, image) => sum + image.data.length, 0);
    let completedBytes = 0;
    setDfuStatus(`DFU 已连接 · ${images.map((image) => image.source.name).join(' + ')}`);
    for (const image of images) {
      if (protocol === 0x02) {
        setDfuStatus('正在擦除目标 Flash 扇区，请勿拔线');
        await eraseDfuMemory(device, intfNumber, image.address, image.data.length, memoryName);
        let sent = 0;
        while (sent < image.data.length) {
          const chunk = image.data.slice(sent, sent + transferSize);
          await dfuseCommand(device, intfNumber, DFU.SET_ADDRESS, image.address + sent);
          await dfuOut(device, intfNumber, DFU.DNLOAD, 2, chunk);
          await pollDfu(device, intfNumber, (state) => state === DFU.STATE_DNLOAD_IDLE);
          sent += chunk.length;
          const overall = completedBytes + sent;
          flashProgress.value = 20 + Math.round((overall / totalBytes) * 75);
          setDfuStatus(`正在写入 ${image.source.name}：${Math.round((sent / image.data.length) * 100)}%`);
        }
      } else {
        let sent = 0;
        let block = 0;
        while (sent < image.data.length) {
          const chunk = image.data.slice(sent, sent + transferSize);
          await dfuOut(device, intfNumber, DFU.DNLOAD, block++, chunk);
          await pollDfu(device, intfNumber, (state) => state === DFU.STATE_DNLOAD_IDLE);
          sent += chunk.length;
          flashProgress.value = Math.round(((completedBytes + sent) / totalBytes) * 95);
          setDfuStatus(`正在写入 ${image.source.name}：${Math.round((sent / image.data.length) * 100)}%`);
        }
        await dfuOut(device, intfNumber, DFU.DNLOAD, block, new Uint8Array());
      }
      completedBytes += image.data.length;
    }
    if (protocol === 0x02) {
      setDfuStatus('固件已写入，正在请求设备重启');
      const last = images[images.length - 1];
      await dfuseCommand(device, intfNumber, DFU.SET_ADDRESS, last.address);
      await dfuOut(device, intfNumber, DFU.DNLOAD, 0, new Uint8Array());
    }
    if (manifestationTolerant) {
      try {
        await pollDfu(device, intfNumber, (state) => state === DFU.STATE_MANIFEST || state === DFU.STATE_MANIFEST_WAIT_RESET || state === DFU.STATE_IDLE);
      } catch (error) {
        if (!String(error).match(/NotFound|unavailable|disconnected/i)) throw error;
      }
    }
    flashProgress.value = 100;
    installedBootloaderVersion = firmwareVersionFromSource(source);
    setDfuStatus('烧录完成，设备正在重启');
  } catch (error) {
    setDfuStatus(`烧录失败：${error.message || error}`);
    flashProgress.value = 0;
  } finally {
    if (deviceOpened || device?.opened) {
      try { await device.close(); } catch { /* device may reboot after manifestation */ }
    }
    flashing = false;
    updateFirmwareSourceUi();
    updateStatusBar();
  }
}

flashButton.addEventListener('click', flashDfu);

function setDfuStatus(message) {
  dfuStatus.textContent = message;
  updateStatusBar();
}

function setVirtualDiskStatus(message) {
  virtualDiskStatus.textContent = message;
  updateStatusBar();
}

function setVirtualDiskBindingPrompt(visible, label = '绑定 GOHO UPDATE') {
  virtualDiskButton.hidden = !visible;
  virtualDiskButton.textContent = label;
}

function setVirtualDiskReady(ready) {
  virtualDiskReady = ready;
  if (!ready) {
    verifiedGohoVolume = false;
    activeFirmwareGroupIndex = -1;
    closeFirmwareCascadeMenu();
  }
  enterVirtualDiskButton.textContent = ready ? 'GOHO UPDATE 已连接' : '一键进入 GOHO UPDATE';
  enterVirtualDiskButton.disabled = ready || virtualDiskEntering;
  virtualDiskDropZone.classList.toggle('is-mounted', ready);
  renderBootloaderVersionMenu();
  updateFirmwareSourceUi();
  updateStatusBar();
}

function normalizeVolumeName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').toUpperCase();
}

function isReadmeName(name) {
  return String(name || '').toUpperCase().replace(/\s+/g, '') === 'README.TXT';
}

function parseBootloaderReadmeInfo(text) {
  const firstLine = String(text || '').split(/\r\n|\n|\r/, 1)[0].trim();
  const match = firstLine.match(/^GOHO_BOOTLOADER\|id=(\d)\|name=([^|]{1,40})\|capacity_kib=(\d{3})\|version=(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i);
  if (!match) return undefined;
  const id = Number(match[1]);
  const identity = GOHO_BOOTLOADER_IDS[id];
  const capacityKiB = Number(match[3]);
  const versionParts = match.slice(4, 7).map(Number);
  if (!identity || capacityKiB !== identity.capacityKiB || versionParts.some((part) => part > 127)) return undefined;
  return { id, name: identity.name, capacityKiB, version: versionParts.join('.') };
}

function parseBootloaderFilename(name) {
  const filename = String(name || '').trim().toUpperCase();
  const match = filename.match(/^(?:(EX)512|(512)EX|(512)|(EX))?([0-9])([0-9])([0-9])\.TXT$/);
  if (!match) return undefined;
  const id = match[1] || match[2] ? 4 : match[3] ? 3 : match[4] ? 2 : 1;
  return {
    id,
    name: GOHO_BOOTLOADER_IDS[id].name,
    version: `${match[5]}.${match[6]}.${match[7]}`,
  };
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
  let bootloaderInfo;
  let hasGohoMarker = false;
  let hasGohoIdentity = false;
  if (readme) {
    const readmeFile = await readme.handle.getFile();
    const text = await readmeFile.slice(0, 512).text();
    bootloaderInfo = parseBootloaderReadmeInfo(text);
    hasGohoIdentity = Boolean(bootloaderInfo);
    hasGohoMarker = text.includes('GOHO_v1 USB UPDATE');
  }
  if (!bootloaderInfo) {
    bootloaderInfo = entries
      .filter(({ handle }) => handle.kind === 'file')
      .map(({ name }) => parseBootloaderFilename(name))
      .find(Boolean);
  }
  const hasVolumeName = normalizeVolumeName(directoryHandle.name) === VIRTUAL_DISK_VOLUME_NAME;
  if (!hasVolumeName && !hasGohoMarker) {
    throw new Error('没有找到 GOHO UPDATE 或 README.TXT，请先让设备进入虚拟磁盘模式');
  }
  return { entries, hasGohoMarker, hasGohoIdentity, hasVolumeName, bootloaderInfo };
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
  verifiedGohoVolume = info.hasGohoIdentity === true;
  virtualDiskUpdatePending = false;
  clearVirtualDiskUpdateRecoveryTimer();
  installedBootloaderVersion = info.bootloaderInfo?.version || '';
  installedBootloaderName = info.bootloaderInfo?.name || 'bootloader';
  updateFirmwareStatusRows();
  virtualDiskReady = true;
  setVirtualDiskReady(true);
  setVirtualDiskBindingPrompt(false);
  const binNames = virtualDiskBinNames(info.entries);
  virtualDiskFileName.textContent = `${VIRTUAL_DISK_VOLUME_NAME} · ${binNames.length ? `已有 ${binNames.join(', ')}` : '可写入'}`;
  setVirtualDiskStatus(binNames.length
    ? 'GOHO UPDATE 已连接；如不是 UPDATE.BIN，请先移除旧 BIN'
    : 'GOHO UPDATE 已连接，等待固件');
}

async function readBootloaderReadmeFile(file) {
  if (!file) return;
  if (!isReadmeName(file.name)) throw new Error('请选择 GOHO UPDATE 里的 README.TXT');
  const text = await file.slice(0, 512).text();
  const bootloaderInfo = parseBootloaderReadmeInfo(text);
  if (!bootloaderInfo) throw new Error('README.TXT 首行没有有效的 Bootloader 信息');
  installedBootloaderVersion = bootloaderInfo.version;
  installedBootloaderName = bootloaderInfo.name;
  updateFirmwareStatusRows();
  virtualDiskFileName.textContent = 'README.TXT · Bootloader 信息已读取';
  setVirtualDiskStatus('已读取 Bootloader 信息；当前浏览器不支持自动写入虚拟磁盘');
}

async function chooseVirtualDisk() {
  if (!('showDirectoryPicker' in window)) {
    setVirtualDiskStatus('选择 GOHO UPDATE 里的 README.TXT，只读取 Bootloader 信息');
    virtualDiskReadmeFile.click();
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
    ensureVirtualDiskAutoScan();
    setVirtualDiskStatus('GOHO UPDATE 已绑定；进入磁盘模式后会自动检测');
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
    setVirtualDiskStatus('此浏览器不支持自动访问磁盘；可选 README.TXT 查看 Bootloader 版本');
    setVirtualDiskBindingPrompt(true, '选择 README.TXT');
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
  ensureVirtualDiskAutoScan();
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
  setVirtualDiskStatus(`${VIRTUAL_DISK_VOLUME_NAME} 已记忆；等待磁盘出现`);
  setVirtualDiskBindingPrompt(true, '重新授权 GOHO UPDATE');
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

function ensureVirtualDiskAutoScan() {
  if (!virtualDiskHandle || virtualDiskAutoScanTimer !== undefined) return;
  virtualDiskAutoScanTimer = window.setInterval(() => {
    void scanRememberedVirtualDisk();
  }, VIRTUAL_DISK_AUTO_SCAN_INTERVAL_MS);
}

async function scanRememberedVirtualDisk() {
  if (!virtualDiskHandle || virtualDiskAutoScanInFlight || virtualDiskBusy || virtualDiskSourceLoading) return false;
  virtualDiskAutoScanInFlight = true;
  const handle = virtualDiskHandle;
  try {
    if (!await requestVirtualDiskPermission(handle)) {
      if (virtualDiskReady) setVirtualDiskReady(false);
      virtualDiskFileName.textContent = `${VIRTUAL_DISK_VOLUME_NAME} · 需要重新授权`;
      setVirtualDiskStatus('请重新授权 GOHO UPDATE 读写权限');
      setVirtualDiskBindingPrompt(true, '重新授权 GOHO UPDATE');
      return false;
    }
    const info = await inspectVirtualDisk(handle);
    if (handle !== virtualDiskHandle) return false;
    if (!virtualDiskReady) {
      updateVirtualDiskMount(info);
      setVirtualDiskStatus('已自动检测到 GOHO UPDATE');
    }
    return true;
  } catch (error) {
    if (isDiskGoneError(error)) {
      if (virtualDiskReady) {
        setVirtualDiskReady(false);
        virtualDiskFileName.textContent = `${VIRTUAL_DISK_VOLUME_NAME} · 等待设备连接`;
        setVirtualDiskStatus('GOHO UPDATE 已断开；等待重新连接');
      }
      return false;
    }
    return false;
  } finally {
    virtualDiskAutoScanInFlight = false;
  }
}

async function loadVirtualDiskFile(file) {
  if (!file || virtualDiskBusy) return;
  if (!virtualDiskHandle || !virtualDiskReady) {
    setVirtualDiskStatus(`请先确认 ${VIRTUAL_DISK_VOLUME_NAME} 已进入磁盘模式，再选择 APP`);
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

  clearVirtualDiskUpdateRecoveryTimer();
  virtualDiskBusy = true;
  virtualDiskUpdatePending = false;
  virtualDiskDropZone.classList.add('is-busy');
  virtualDiskProgress.hidden = false;
  virtualDiskProgress.value = 0;
  virtualDiskFileName.textContent = `${file.name} → ${VIRTUAL_DISK_FIRMWARE_NAME} · ${formatBytes(file.size)}`;
  setVirtualDiskStatus('正在读取并检查应用 BIN…');
  updateFirmwareSourceUi();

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
      deviceFirmwareNamesByIdentity.clear();
      detectedFirmwareName = '';
      virtualDiskUpdatePending = true;
      setVirtualDiskStatus('设备已退出，正在写入 Flash 并自动重启');
      scheduleVirtualDiskUpdateRecovery();
    } else {
      virtualDiskUpdatePending = false;
      clearVirtualDiskUpdateRecoveryTimer();
      setVirtualDiskStatus('已写入，但暂未检测到磁盘退出；请检查设备状态');
    }
  } catch (error) {
    if (writable) {
      try { await writable.abort(); } catch { /* the disk may have disappeared */ }
    }
    clearVirtualDiskUpdateRecoveryTimer();
    if (isDiskGoneError(error)) {
      virtualDiskUpdatePending = false;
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
  const acknowledgement = waitForVirtualDiskAck();
  try {
    await serialWriter.write(bytes);
  } catch (error) {
    cancelVirtualDiskAckWait();
    throw error;
  }
  addBytes('>', bytes);
  const deviceAcceptedCommand = await acknowledgement;
  addMessage(deviceAcceptedCommand
    ? `设备确认 XXX，正在进入 ${VIRTUAL_DISK_VOLUME_NAME}`
    : `已发送 XXX，但未收到设备确认；继续检测 ${VIRTUAL_DISK_VOLUME_NAME}`);
  if (!virtualDiskHandle) {
    setVirtualDiskStatus(deviceAcceptedCommand
      ? `设备已确认并正在进入 ${VIRTUAL_DISK_VOLUME_NAME}；首次使用请绑定一次设备`
      : `已发送 XXX，未收到确认；请观察设备是否重启进入 ${VIRTUAL_DISK_VOLUME_NAME}`);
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
  if (!virtualDiskReady || !virtualDiskHandle) {
    setVirtualDiskStatus(`请先确认 ${VIRTUAL_DISK_VOLUME_NAME} 已进入磁盘模式`);
    return;
  }
  if (virtualDiskBusy || virtualDiskSourceLoading) return;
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
virtualDiskReadmeFile.addEventListener('change', () => {
  const file = virtualDiskReadmeFile.files?.[0];
  virtualDiskReadmeFile.value = '';
  void readBootloaderReadmeFile(file).catch((error) => {
    setVirtualDiskStatus(`README 读取失败：${error.message || error}`);
  });
});
virtualDiskFile.addEventListener('change', () => {
  const file = virtualDiskFile.files?.[0];
  virtualDiskFile.value = '';
  void loadVirtualDiskFile(file);
});
virtualDiskDropZone.addEventListener('click', () => {
  if (virtualDiskReady && !virtualDiskBusy && !virtualDiskSourceLoading) void chooseVirtualDiskFirmwareFile();
});
virtualDiskDropZone.addEventListener('keydown', (event) => {
  if ((event.key === 'Enter' || event.key === ' ') && virtualDiskReady && !virtualDiskBusy && !virtualDiskSourceLoading) {
    event.preventDefault();
    void chooseVirtualDiskFirmwareFile();
  }
});
['dragenter', 'dragover'].forEach((eventName) => {
  virtualDiskDropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    if (virtualDiskReady && !virtualDiskBusy && !virtualDiskSourceLoading) virtualDiskDropZone.classList.add('is-over');
  });
});
virtualDiskDropZone.addEventListener('dragleave', () => virtualDiskDropZone.classList.remove('is-over'));
virtualDiskDropZone.addEventListener('drop', (event) => {
  event.preventDefault();
  virtualDiskDropZone.classList.remove('is-over');
  if (!virtualDiskReady || virtualDiskBusy || virtualDiskSourceLoading) {
    setVirtualDiskStatus(`请先确认 ${VIRTUAL_DISK_VOLUME_NAME} 已进入磁盘模式`);
    return;
  }
  void loadVirtualDiskFile(event.dataTransfer?.files?.[0]);
});
void restoreRememberedVirtualDisk();

function setAudioStatus(message) {
  audioStatus.textContent = message;
}

async function sendUsbMidiSystemReset() {
  if (typeof navigator.requestMIDIAccess !== 'function') {
    throw new Error(browserMessage('Web MIDI'));
  }
  const midiAccess = await navigator.requestMIDIAccess({ sysex: false });
  watchMidiDeviceConnections(midiAccess);
  const outputs = [...midiAccess.outputs.values()].filter((port) => port.state === 'connected');
  const matches = outputs.filter((port) => {
    const label = `${port.manufacturer || ''} ${port.name || ''}`;
    return /GOHO/i.test(label) && !/(?:BLE|Bluetooth|C6)/i.test(label);
  });
  if (matches.length !== 1) {
    const available = outputs
      .map((port) => [port.manufacturer, port.name].filter(Boolean).join(' ') || port.id)
      .join(' / ') || '无';
    throw new Error(matches.length
      ? `找到多个 GOHO USB MIDI 输出：${matches.map((port) => port.name || port.id).join(' / ')}`
      : `没有找到 GOHO USB MIDI 输出；当前 MIDI 输出：${available}`);
  }

  const output = matches[0];
  await output.open();
  output.send([0xff]);
  try {
    await output.close();
  } catch {
    // A reset may disconnect the MIDI port before close completes.
  }
  setAudioStatus(`已发送 USB MIDI System Reset (0xFF) · ${output.name || 'GOHO MIDI'}`);
}

function audioChannelRange(value) {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  return Number.isFinite(value.max) ? value.max : Number.isFinite(value.min) ? value.min : 0;
}

function selectedAudioChannelInfo() {
  return audioChannelInfo.get(audioInputSelect.value);
}

function isBrowserTabAudioSelected() {
  return audioInputSelect.value === BROWSER_TAB_AUDIO_ID;
}

function setBrowserTabAudioInfo(track) {
  const info = track ? audioTrackInfo(track) : undefined;
  audioChannelInfo.set(BROWSER_TAB_AUDIO_ID, {
    // Keep stereo as a selectable request before capture, but never report it
    // as an observed channel count until the returned MediaStreamTrack says so.
    actualChannels: info?.actualChannels || 0,
    maxChannels: info?.maxChannels || 0,
    availableChannels: Math.max(info?.availableChannels || 0, 2),
    sampleRate: info?.sampleRate || 0,
    groupId: BROWSER_TAB_AUDIO_ID,
    deviceId: BROWSER_TAB_AUDIO_ID,
  });
}

function appendBrowserTabAudioOption() {
  if (Array.from(audioInputSelect.options).some((option) => option.value === BROWSER_TAB_AUDIO_ID)) return;
  audioInputSelect.append(new Option('浏览器标签页音频 · 点击后选择标签页', BROWSER_TAB_AUDIO_ID));
}

function audioDeviceLabel(device, index) {
  const info = audioChannelInfo.get(device.deviceId);
  const channels = info?.availableChannels ? ` · input ${info.availableChannels}ch` : '';
  return `${device.label || `音频输入设备 ${index + 1}`}${channels}`;
}

function audioOutputDeviceLabel(device, index) {
  return device.label || `声音输出设备 ${index + 1}`;
}

function selectedAudioOutputLabel() {
  if (audioOutputSelect.value === 'off') return 'OFF · 仅示波器';
  if (audioOutputSelect.value === 'default') return '系统默认设备';
  return audioOutputSelect.value
    ? (audioOutputSelect.selectedOptions[0]?.textContent || '其他声音设备')
    : 'OFF · 仅示波器';
}

function audioOutputIsUnsafe(device) {
  if (isBrowserTabAudioSelected()) return device?.deviceId === 'default';
  const inputDevice = audioInputDevices.find((item) => item.deviceId === audioInputSelect.value);
  return Boolean(inputDevice?.groupId && device?.groupId && inputDevice.groupId === device.groupId);
}

function renderAudioOutputDevices() {
  const previous = audioOutputSelect.value;
  audioOutputSelect.replaceChildren(new Option('OFF · 仅示波器', 'off'));
  const defaultOption = new Option('系统默认设备', 'default');
  defaultOption.disabled = audioOutputIsUnsafe(audioDefaultOutputDevice);
  if (defaultOption.disabled) defaultOption.textContent += ' · 与输入设备相同';
  audioOutputSelect.append(defaultOption);
  audioOutputDevices.forEach((device, index) => {
    const option = new Option(audioOutputDeviceLabel(device, index), device.deviceId);
    option.disabled = audioOutputIsUnsafe(device);
    if (option.disabled) option.textContent += ' · 与输入设备相同';
    audioOutputSelect.append(option);
  });
  if (previous === 'off') {
    audioOutputSelect.value = 'off';
  } else if (previous === 'default' && !defaultOption.disabled) {
    audioOutputSelect.value = 'default';
  } else if (previous && audioOutputDevices.some((device) => device.deviceId === previous && !audioOutputIsUnsafe(device))) {
    audioOutputSelect.value = previous;
  } else {
    audioOutputSelect.value = 'off';
  }
}

function availableAudioOutputChannels() {
  const destination = audioContext?.destination;
  const reported = Number(destination?.maxChannelCount) || Number(destination?.channelCount) || 0;
  const remembered = audioOutputChannelCounts.get(audioOutputSelect.value) || 0;
  return Math.max(0, Math.min(32, reported || remembered));
}

async function probeAudioOutputChannels(deviceId = audioOutputSelect.value) {
  if (!deviceId || deviceId === 'off') return 0;
  const token = ++audioOutputProbeToken;
  const AudioContextConstructor = getAudioContextConstructor();
  if (!AudioContextConstructor) throw new Error('当前浏览器不支持 Web Audio 输出通道检测');

  let context = audioContext;
  let temporaryContext;
  try {
    if (!context || context.state === 'closed') {
      temporaryContext = new AudioContextConstructor({ latencyHint: 'interactive' });
      context = temporaryContext;
    }
    if (typeof context.setSinkId === 'function') {
      await context.setSinkId(deviceId === 'default' ? '' : deviceId);
    } else if (deviceId !== 'default') {
      throw new Error('当前浏览器不支持选择其他声音输出设备');
    }
    if (token !== audioOutputProbeToken) return 0;
    const destination = context.destination;
    const count = Math.max(Number(destination.maxChannelCount) || 0, Number(destination.channelCount) || 0);
    if (count > 0) audioOutputChannelCounts.set(deviceId, Math.min(32, count));
    return count;
  } finally {
    if (temporaryContext) {
      try { await temporaryContext.close(); } catch { /* already closed */ }
    }
    if (token === audioOutputProbeToken) renderAudioOutputChannelOptions();
  }
}

function renderAudioOutputChannelOptions() {
  if (audioOutputSelect.value === 'off') {
    audioOutputChannelSelect.replaceChildren(new Option('OFF', ''));
    audioOutputChannelSelect.hidden = true;
    audioOutputChannelSelect.disabled = true;
    audioChannelSummary.textContent = `输入 ${selectedAudioChannelInfo()?.availableChannels || '待选择'}ch · 输出 OFF · 示波器独立`;
    return;
  }
  audioOutputChannelSelect.hidden = false;
  const channelCount = availableAudioOutputChannels();
  const previous = audioOutputChannelSelect.value;
  audioOutputChannelSelect.replaceChildren();
  if (!channelCount) {
    audioOutputChannelSelect.append(new Option('正在检测输出通道…', ''));
    audioOutputChannelSelect.disabled = true;
    audioChannelSummary.textContent = `输入 ${selectedAudioChannelInfo()?.availableChannels || '待选择'}ch · 输出 ${selectedAudioOutputLabel()} · 通道检测中`;
    return;
  }
  for (let channel = 0; channel < channelCount; channel += 1) {
    audioOutputChannelSelect.append(new Option(`MONO · OUT ${channel + 1}`, `mono:${channel}`));
  }
  for (let first = 0; first + 1 < channelCount; first += 2) {
    audioOutputChannelSelect.append(new Option(`STEREO · OUT ${first + 1}-${first + 2}`, `stereo:${first}`));
  }
  audioOutputChannelSelect.value = Array.from(audioOutputChannelSelect.options).some((option) => option.value === previous)
    ? String(previous)
    : audioOutputChannelSelect.options[0]?.value || '';
  audioOutputChannelSelect.disabled = !channelCount || !audioOutputChannelSelect.options.length;
  const inputChannels = selectedAudioChannelInfo()?.availableChannels || '等待检测';
  audioChannelSummary.textContent = `输入 ${inputChannels}ch · 输出 ${selectedAudioOutputLabel()} · ${channelCount}ch`;
}

function selectedOutputRoute() {
  const [mode, channelText] = String(audioOutputChannelSelect.value || '').split(':');
  const channel = Number(channelText);
  return {
    mode: mode === 'stereo' ? 'stereo' : 'mono',
    startChannel: Number.isInteger(channel) && channel >= 0 ? channel : 0,
  };
}

function updateAudioDeviceLabels() {
  Array.from(audioInputSelect.options).forEach((option) => {
    const index = audioInputDevices.findIndex((device) => device.deviceId === option.value);
    const device = index >= 0 ? audioInputDevices[index] : undefined;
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
  audioScopeXytControls.auxChannel.replaceChildren(new Option('OFF', ''));
  if (!channelCount) {
    updateAudioWheelState();
    renderAudioInputChannelOptions();
    renderAudioOutputChannelOptions();
    return;
  }

  for (let channel = 1; channel <= channelCount; channel += 1) {
    audioMonoChannelSelect.append(new Option(`${channel}`, String(channel - 1)));
    audioScopeXytControls.auxChannel.append(new Option(`CH ${channel}`, String(channel - 1)));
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
  renderAudioInputChannelOptions();
  renderAudioOutputChannelOptions();
}

function renderAudioInputChannelOptions() {
  const info = selectedAudioChannelInfo();
  const channelCount = info?.availableChannels || 0;
  const previous = audioInputChannelSelect.value;
  audioInputChannelSelect.replaceChildren(new Option('选择输入通道', ''));
  for (let channel = 0; channel < channelCount; channel += 1) {
    audioInputChannelSelect.append(new Option(`MONO · CH ${channel + 1}`, `mono:${channel}`));
  }
  for (let first = 0; first + 1 < channelCount; first += 2) {
    audioInputChannelSelect.append(new Option(`STEREO · CH ${first + 1}-${first + 2}`, `stereo:${first}`));
  }
  if (Array.from(audioInputChannelSelect.options).some((option) => option.value === previous)) {
    audioInputChannelSelect.value = previous;
  } else if (audioMonoChannelSelect.value !== '') {
    audioInputChannelSelect.value = `mono:${audioMonoChannelSelect.value}`;
  } else if (audioStereoChannelSelect.value !== '') {
    audioInputChannelSelect.value = `stereo:${audioStereoChannelSelect.value}`;
  }
  audioInputChannelSelect.disabled = !channelCount || audioRoutingPending;
}

function applyAudioInputChannelSelection() {
  const [mode, channelText] = audioInputChannelSelect.value.split(':');
  const channel = Number(channelText);
  audioMonoChannelSelect.value = mode === 'mono' && Number.isInteger(channel) ? String(channel) : '';
  audioStereoChannelSelect.value = mode === 'stereo' && Number.isInteger(channel) ? String(channel) : '';
}

function applyAudioGain() {
  if (audioGain) audioGain.gain.value = audioMuted ? 0 : Number(audioVolume.value) / 100;
}

function updateAudioMuteButton() {
  audioMuteButton.classList.toggle('is-muted', audioMuted);
  audioMuteButton.setAttribute('aria-pressed', String(audioMuted));
  audioMuteButton.setAttribute('aria-label', audioMuted ? '取消静音' : '静音');
  audioMuteButton.setAttribute('title', audioMuted ? '取消静音' : '静音');
}

function updateAudioControls() {
  const running = Boolean(audioStream && audioContext && audioContext.state !== 'closed');
  const opening = audioRoutingPending || Boolean(audioContext && audioContext.state !== 'running' && audioContext.state !== 'closed');
  const hasInputChoice = Boolean(audioInputDevices.length || navigator.mediaDevices?.getDisplayMedia);
  audioRefreshButton.disabled = running || opening;
  audioInputSelect.hidden = false;
  const volumeControls = audioMuteButton.closest('.audio-volume');
  const outputEnabled = audioOutputSelect.value !== 'off';
  if (volumeControls) volumeControls.hidden = !outputEnabled;
  audioInputSelect.disabled = opening || !hasInputChoice;
  audioOutputSelect.disabled = opening || (!audioDefaultOutputDevice && !audioOutputDevices.length);
  updateAudioWheelState();
  updateAudioModeButtons();
  audioMuteButton.disabled = !running || !outputEnabled;
  renderAudioOutputChannelOptions();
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
    groupId: String(settings.groupId || ''),
    deviceId: String(settings.deviceId || ''),
  };
}

function getAudioContextConstructor() {
  return window.AudioContext || window.webkitAudioContext;
}

function setUsbAudioSelected(selected) {
  const next = Boolean(selected);
  if (usbAudioSelected === next) return;
  usbAudioSelected = next;
  window.gohoAudioPriorityState = { usbSelected: next };
  window.dispatchEvent(new CustomEvent('goho:usb-audio-priority', { detail: window.gohoAudioPriorityState }));
  if (!audioScopeWindow.hidden) startAudioScopeVisualization();
}

function audioScopeUnavailableLabel() {
  if (usbAudioSelected) return 'WAITING FOR AUDIO INPUT';
  return ambientAudioMuted ? 'MUTED' : 'WAITING FOR INPUT';
}

function getPreferredAudioScopeSource() {
  if (usbAudioSelected) {
    if (audioStream && audioContext && audioContext.state !== 'closed' && audioMerger) {
      return {
        kind: 'usb',
        context: audioContext,
        node: audioMerger,
        mono: selectedAudioIsMono,
        label: audioScopeInputMode,
      };
    }
    return null;
  }
  if (ambientAudioMuted) return null;
  if (ambientAudioScopeSource?.context && ambientAudioScopeSource.context.state !== 'closed') {
    return {
      ...ambientAudioScopeSource,
      kind: 'ambient',
      mono: Boolean(ambientAudioScopeSource.mono),
      monoAxis: 0,
      label: 'SPACE AUDIO',
    };
  }
  return null;
}

function hasAudioScopeSource() {
  return Boolean(getPreferredAudioScopeSource());
}

window.addEventListener('goho:ambient-scope-source', (event) => {
  ambientAudioScopeSource = event.detail?.active ? event.detail : undefined;
  if (!audioStream && !audioScopeWindow.hidden) startAudioScopeVisualization();
});
window.addEventListener('goho:ambient-mute-state', (event) => {
  ambientAudioMuted = Boolean(event.detail?.muted);
  if (!usbAudioSelected && !audioScopeWindow.hidden) startAudioScopeVisualization();
});

function configureAudioScopeAnalyzers(size) {
  const fftSize = audioScopeMode === 'trace' ? 8192 : Number(size);
  if (![512, 1024, 2048, 4096, 8192].includes(fftSize)) return;
  for (const analyser of [audioScopeAnalyserLeft, audioScopeAnalyserRight, audioScopeAnalyserAux]) {
    if (analyser && analyser.fftSize !== fftSize) analyser.fftSize = fftSize;
  }
  if (audioScopeAnalyserLeft && audioScopeAnalyserRight) {
    audioScopeDataLeft = new Float32Array(audioScopeAnalyserLeft.fftSize);
    audioScopeDataRight = new Float32Array(audioScopeAnalyserRight.fftSize);
    audioScopeFrequencyLeft = new Float32Array(audioScopeAnalyserLeft.frequencyBinCount);
    audioScopeFrequencyRight = new Float32Array(audioScopeAnalyserRight.frequencyBinCount);
  }
  if (audioScopeAnalyserAux) {
    if (audioScopeAnalyserAux.fftSize !== fftSize) audioScopeAnalyserAux.fftSize = fftSize;
    audioScopeDataAux = new Float32Array(audioScopeAnalyserAux.fftSize);
  }
  audioScopeClear = true;
}

function audioScopeWaterfallConfig() {
  return {
    axis: audioScopeFreqScale.value,
    style: audioScopeStyle.value,
    brightness: Number(audioScopeWaterfallBrightness.value) / 100,
    view: audioScopeView.value,
    layout: audioScopeStereoLayout.value,
  };
}

const audioScopeAxisOptions = [
  ['left', 'LEFT'], ['right', 'RIGHT'], ['mono', 'MONO / AUX'], ['time', 'TIME'],
  ['envelope', 'ENVELOPE'], ['spectrum', 'SPECTRUM'], ['phase', 'PHASE'],
  ['oscillator', 'OSCILLATOR'], ['curvature', 'CURVATURE'],
];

function configureAudioScopeXytControls() {
  const defaults = { x: 'left', y: 'right', z: 'time' };
  for (const axis of ['x', 'y', 'z']) {
    const select = audioScopeXytControls[axis];
    if (select.options.length) continue;
    for (const [value, label] of audioScopeAxisOptions) select.add(new Option(label, value));
    select.value = defaults[axis];
  }
}

function audioScopeXytConfig() {
  const config = Object.fromEntries(Object.entries(audioScopeXytControls).map(([key, control]) => [
    key,
    control.type === 'checkbox' ? control.checked : key === 'auxChannel' ? (control.value === '' ? -1 : Number(control.value)) :
      ['depthSpread', 'curvature', 'centerX', 'centerY', 'rotation', 'symmetryCount'].includes(key)
        ? Number(control.value) : key === 'decayCurve' ? Number(control.value) / 100 :
          key === 'oscillatorRate' ? Number(control.value) / 10 : control.value,
  ]));
  config.brightness = Number(audioScopeXytBrightness.value) / 100;
  return config;
}

async function ensureAudioScopeXyt() {
  configureAudioScopeXytControls();
  if (!audioScopeXytLoad) {
    audioScopeXytLoad = import('./audio-scope-xyt.js?v=0.18.52')
      .then(({ AudioScopeXyt }) => {
        audioScopeXyt = new AudioScopeXyt(audioScopeXytCanvas);
        audioScopeXyt.setConfig(audioScopeXytConfig());
        return audioScopeXyt;
      })
      .catch((error) => {
        audioScopeXytFailed = true;
        audioScopeState.textContent = 'XYT UNAVAILABLE';
        throw error;
      });
  }
  return audioScopeXytLoad;
}

async function ensureAudioScopeWaterfall() {
  if (!audioScopeWaterfallLoad) {
    audioScopeWaterfallLoad = import('./audio-scope-waterfall.js?v=0.18.58')
      .then(({ AudioScopeWaterfall }) => {
        audioScopeWaterfall = new AudioScopeWaterfall(audioScopeWaterfallCanvas);
        audioScopeWaterfall.setConfig(audioScopeWaterfallConfig());
        return audioScopeWaterfall.ready;
      })
      .catch((error) => {
        audioScopeWaterfallFailed = true;
        audioScopeState.textContent = 'WATERFALL UNAVAILABLE';
        throw error;
      });
  }
  return audioScopeWaterfallLoad;
}

function updateAudioScopeChannelPresentation() {
  const mono = audioScopeIsMono;
  const scopeSurface = audioScopeCanvas.parentElement;
  scopeSurface.classList.toggle('is-mono', audioScopeMode === 'waterfall' && mono);
  scopeSurface.classList.toggle('is-stereo', audioScopeMode === 'waterfall' && !mono);
  audioScopeStereoLayout.disabled = mono;
}

function showAudioScopeMode(mode) {
  audioScopeMode = mode;
  audioScopeWindow.dataset.scopeMode = mode;
  audioScopeModeButtons.forEach((button) => {
    const active = button.dataset.scopeMode === mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  audioScopeControlRows.forEach((row) => { row.hidden = row.dataset.scopeControls !== mode; });
  audioScopeCanvas.hidden = !['trace', 'xy'].includes(mode);
  audioScopeWaterfallCanvas.hidden = mode !== 'waterfall';
  audioScopeXytCanvas.hidden = mode !== 'xyt';
  const scopeSurface = audioScopeCanvas.parentElement;
  scopeSurface.classList.toggle('is-single', mode !== 'waterfall');
  updateAudioScopeChannelPresentation();
  audioScopeClear = true;
  if (mode === 'waterfall') ensureAudioScopeWaterfall().catch(() => {});
  if (mode === 'xyt') ensureAudioScopeXyt().catch(() => {});
  if (hasAudioScopeSource() && audioScopeWindow.hidden === false) {
    configureAudioScopeAnalyzers(['waterfall', 'xyt'].includes(mode) ? audioScopeFft.value : audioScopeTimebase.value);
    startAudioScopeVisualization();
  } else if (mode === 'waterfall') {
    audioScopeState.textContent = hasAudioScopeSource() ? 'SCOPE PAUSED' : audioScopeUnavailableLabel();
    ensureAudioScopeWaterfall().then((renderer) => renderer.render(null, null, 48000, performance.now(), audioScopeIsMono ? 'MONO' : 'STEREO'))
      .catch(() => { audioScopeState.textContent = 'WATERFALL UNAVAILABLE'; });
  } else if (mode === 'xyt') {
    audioScopeState.textContent = hasAudioScopeSource() ? 'SCOPE PAUSED' : audioScopeUnavailableLabel();
    ensureAudioScopeXyt().catch(() => { audioScopeState.textContent = 'XYT UNAVAILABLE'; });
  } else if (!audioScopeWindow.hidden) {
    drawAudioScopeIdle(audioScopeUnavailableLabel());
  }
}

function audioScopeCanvasContext() {
  const canvas = audioScopeCanvas;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(rect.width * pixelRatio));
  const height = Math.max(1, Math.round(rect.height * pixelRatio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    audioScopeClear = true;
  }
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) return null;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  return { context, width: rect.width, height: rect.height };
}

function restoreAudioScopeWindow() {
  try {
    const saved = JSON.parse(localStorage.getItem(AUDIO_SCOPE_WINDOW_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return;
    if ([saved.left, saved.top, saved.width, saved.height].every(Number.isFinite)) {
      applyAudioScopeWindowGeometry(saved.left, saved.top, saved.width, saved.height);
    }
  } catch { /* use the default window placement */ }
}

function saveAudioScopeWindow() {
  const rect = audioScopeWindow.getBoundingClientRect();
  try {
    localStorage.setItem(AUDIO_SCOPE_WINDOW_KEY, JSON.stringify({
      left: Math.round(rect.left),
      top: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    }));
  } catch { /* window remains usable without persistence */ }
}

function applyStartupAudioScopeLayout() {
  audioScopeWindow.dataset.pairLayout = 'auto';
  const box = currentStartupPanelLayout().scope;
  applyAudioScopeWindowGeometry(box.left, box.top, box.width, box.height);
}

function openAudioScopeWindow({ startup = false } = {}) {
  if (startup) applyStartupAudioScopeLayout();
  audioScopeWindow.hidden = false;
  if (!startup) window.gohoFocusFloatingPanel?.(audioScopeWindow);
  window.gohoAmbientScopeRequested = true;
  window.dispatchEvent(new Event('goho:ambient-scope-request'));
  audioScopeLaunch.setAttribute('aria-expanded', 'true');
  requestAnimationFrame(() => {
    clampAudioScopeWindow();
    startAudioScopeVisualization();
  });
}

function closeAudioScopeWindow() {
  audioScopeWindow.hidden = true;
  window.gohoAmbientScopeRequested = false;
  audioScopeLaunch.setAttribute('aria-expanded', 'false');
  stopAudioScopeVisualization();
  window.dispatchEvent(new Event('goho:ambient-scope-close'));
}

function clampAudioScopeWindow() {
  if (audioScopeWindow.hidden || audioScopeWindow.dataset.positioned !== 'true') return;
  if (audioScopeWindow.dataset.pairLayout === 'auto') { applyStartupAudioScopeLayout(); return; }
  const rect = audioScopeWindow.getBoundingClientRect();
  applyAudioScopeWindowGeometry(rect.left, rect.top, rect.width, rect.height);
}

function applyAudioScopeWindowGeometry(left, top, width, height) {
  const room = currentScopeWorkspace();
  const maxSide = Math.max(1, Math.min(room.right - room.left, room.bottom - room.top));
  const side = Math.min(maxSide, Math.max(Math.min(audioScopeWindow.dataset.pairLayout === 'auto' ? 1 : 260, maxSide), Math.max(width, height)));
  const boundedWidth = side;
  const boundedHeight = side;
  audioScopeWindow.style.left = `${Math.max(room.left, Math.min(left, room.right - boundedWidth))}px`;
  audioScopeWindow.style.top = `${Math.max(room.top, Math.min(top, room.bottom - boundedHeight))}px`;
  audioScopeWindow.style.width = `${boundedWidth}px`;
  audioScopeWindow.style.height = `${boundedHeight}px`;
  audioScopeWindow.style.right = 'auto';
  audioScopeWindow.style.bottom = 'auto';
  audioScopeWindow.dataset.positioned = 'true';
}

restoreAudioScopeWindow();
audioScopeLaunch.addEventListener('click', () => {
  if (audioScopeWindow.hidden) openAudioScopeWindow();
  else window.gohoFocusFloatingPanel?.(audioScopeWindow);
});
audioScopeClose.addEventListener('click', closeAudioScopeWindow);
audioScopeWindowDragHandle.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || event.target.closest('button')) return;
  const rect = audioScopeWindow.getBoundingClientRect();
  const offsetX = event.clientX - rect.left;
  const offsetY = event.clientY - rect.top;
  delete audioScopeWindow.dataset.pairLayout;
  audioScopeWindow.style.left = `${rect.left}px`;
  audioScopeWindow.style.top = `${rect.top}px`;
  audioScopeWindow.style.right = 'auto';
  audioScopeWindow.style.bottom = 'auto';
  audioScopeWindow.dataset.positioned = 'true';
  audioScopeWindowDragHandle.setPointerCapture(event.pointerId);
  const move = (moveEvent) => {
    applyAudioScopeWindowGeometry(moveEvent.clientX - offsetX, moveEvent.clientY - offsetY, rect.width, rect.height);
  };
  const finish = (finishEvent) => {
    audioScopeWindowDragHandle.removeEventListener('pointermove', move);
    audioScopeWindowDragHandle.removeEventListener('pointerup', finish);
    audioScopeWindowDragHandle.removeEventListener('pointercancel', finish);
    if (audioScopeWindowDragHandle.hasPointerCapture(finishEvent.pointerId)) {
      audioScopeWindowDragHandle.releasePointerCapture(finishEvent.pointerId);
    }
    saveAudioScopeWindow();
  };
  audioScopeWindowDragHandle.addEventListener('pointermove', move);
  audioScopeWindowDragHandle.addEventListener('pointerup', finish);
  audioScopeWindowDragHandle.addEventListener('pointercancel', finish);
});
new ResizeObserver(() => {
  if (!audioScopeWindow.hidden) saveAudioScopeWindow();
}).observe(audioScopeWindow);
window.addEventListener('resize', clampAudioScopeWindow, { passive: true });
// The connection strip can grow when version or device lines appear.
if (deviceNotice) new ResizeObserver(clampAudioScopeWindow).observe(deviceNotice);
audioScopeResizeHandle.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
  event.preventDefault();
  event.stopPropagation();
  const rect = audioScopeWindow.getBoundingClientRect();
  const start = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  audioScopeResizeHandle.setPointerCapture(event.pointerId);
  const move = (moveEvent) => {
    const delta = Math.abs(moveEvent.clientX - start.x) >= Math.abs(moveEvent.clientY - start.y)
      ? moveEvent.clientX - start.x : moveEvent.clientY - start.y;
    applyAudioScopeWindowGeometry(start.left, start.top,
      start.width + delta,
      start.height + delta);
  };
  const finish = (finishEvent) => {
    audioScopeResizeHandle.removeEventListener('pointermove', move);
    audioScopeResizeHandle.removeEventListener('pointerup', finish);
    audioScopeResizeHandle.removeEventListener('pointercancel', finish);
    if (audioScopeResizeHandle.hasPointerCapture(finishEvent.pointerId)) {
      audioScopeResizeHandle.releasePointerCapture(finishEvent.pointerId);
    }
    saveAudioScopeWindow();
  };
  audioScopeResizeHandle.addEventListener('pointermove', move);
  audioScopeResizeHandle.addEventListener('pointerup', finish);
  audioScopeResizeHandle.addEventListener('pointercancel', finish);
});

let audioScopeClear = true;

function drawAudioScopeGrid(context, width, height, mode) {
  context.strokeStyle = mode === 'xy' ? 'rgba(174, 204, 220, .075)' : 'rgba(119, 185, 218, .105)';
  context.lineWidth = 0.7;
  context.beginPath();
  const columns = mode === 'xy' ? 20 : 8;
  const rows = mode === 'xy' ? 12 : 4;
  for (let column = 0; column <= columns; column += 1) {
    const x = Math.round((width * column) / columns) + 0.5;
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }
  for (let row = 0; row <= rows; row += 1) {
    const y = Math.round((height * row) / rows) + 0.5;
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.stroke();

  context.strokeStyle = mode === 'xy' ? 'rgba(174, 204, 220, .14)' : 'rgba(158, 205, 229, .24)';
  context.beginPath();
  context.moveTo(0, Math.round(height / 2) + 0.5);
  context.lineTo(width, Math.round(height / 2) + 0.5);
  context.moveTo(Math.round(width / 2) + 0.5, 0);
  context.lineTo(Math.round(width / 2) + 0.5, height);
  context.stroke();

}

function drawAudioScopeIdle(message = 'WAITING FOR INPUT') {
  if (audioScopeMode === 'waterfall') {
    ensureAudioScopeWaterfall().then((renderer) => renderer.render(null, null, 48000, performance.now(), audioScopeIsMono ? 'MONO' : 'STEREO'))
      .catch(() => { audioScopeState.textContent = 'WATERFALL UNAVAILABLE'; });
    return;
  }
  if (audioScopeMode === 'xyt') {
    audioScopeXyt?.clear();
    return;
  }

  const surface = audioScopeCanvasContext();
  if (!surface) return;
  const { context, width, height } = surface;
  if (audioScopeMode === 'xy') context.clearRect(0, 0, width, height);
  else {
    context.fillStyle = '#050b13';
    context.fillRect(0, 0, width, height);
    drawAudioScopeGrid(context, width, height, audioScopeMode);
  }
  context.fillStyle = 'rgba(159, 182, 205, .7)';
  context.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(message, width / 2, height / 2);
  audioScopeClear = false;
}

function findAudioScopeTrigger(samples) {
  const threshold = audioScopeTriggerLevel;
  for (let index = 1; index < samples.length / 2; index += 1) {
    if (samples[index - 1] <= threshold && samples[index] > threshold) {
      return index;
    }
  }
  return 0;
}

function drawTriggeredAudioTrace(samples, context, width, amplitude, trigger) {
  const count = samples.length;
  const zoom = Math.max(0.5, Number(audioScopeTimeZoom.value) / 100);
  const visibleSamples = Math.min(count, Math.max(2, Math.round(Number(audioScopeTimebase.value) / zoom)));
  context.beginPath();
  for (let point = 0; point < width; point += 1) {
    const sampleIndex = (trigger + Math.floor((point / Math.max(width - 1, 1)) * (visibleSamples - 1))) % count;
    const sample = Math.max(-1, Math.min(1, samples[sampleIndex] * audioScopeDisplayGain));
    const y = -sample * amplitude;
    if (point === 0) context.moveTo(point, y);
    else context.lineTo(point, y);
  }
  context.stroke();
}

function drawAudioScopeFrame(time) {
  audioScopeFrame = requestAnimationFrame(drawAudioScopeFrame);
  if (audioScopeWindow.hidden || !audioScopeContext || audioScopeContext.state === 'closed' || !audioScopeAnalyserLeft || !audioScopeAnalyserRight) return;
  const frameInterval = ['waterfall', 'xyt'].includes(audioScopeMode) ? 1000 / 60 : 1000 / 30;
  if (time - audioScopeLastFrameTime < frameInterval) return;
  audioScopeLastFrameTime = time;

  audioScopeAnalyserLeft.getFloatTimeDomainData(audioScopeDataLeft);
  audioScopeAnalyserRight.getFloatTimeDomainData(audioScopeDataRight);
  if (isBrowserTabAudioSelected() && !audioScopeIsMono && time - audioScopeChannelMetricsAt >= 500) {
    const metrics = audioScopeChannelMetrics(audioScopeDataLeft, audioScopeDataRight);
    const correlation = Number.isFinite(metrics.correlation) ? metrics.correlation.toFixed(3) : 'n/a';
    audioScopeChannels.textContent = `${audioScopeInputMode} · CH1/2 RMS ${metrics.rmsLeft.toFixed(4)}/${metrics.rmsRight.toFixed(4)} · corr ${correlation}`;
    audioScopeChannelMetricsAt = time;
  }
  let peak = 0;
  for (let index = 0; index < audioScopeDataLeft.length; index += 1) {
    peak = Math.max(peak, Math.abs(audioScopeDataLeft[index]), Math.abs(audioScopeDataRight[index]));
  }
  if (peak > 0.002) {
    const targetGain = Math.max(1, Math.min(12, 0.78 / peak));
    audioScopeDisplayGain += (targetGain - audioScopeDisplayGain) * 0.14;
  }
  const signalPresent = peak > 0.002;
  const scopeState = signalPresent ? `LIVE · ${audioScopeInputMode}` : `NO SIGNAL · ${audioScopeInputMode}`;
  if (audioScopeState.textContent !== scopeState) audioScopeState.textContent = scopeState;

  if (audioScopeMode === 'waterfall') {
    if (audioScopeWaterfallFailed) return;
    if (!audioScopeWaterfall?.rendererReady) {
      audioScopeState.textContent = 'LOADING SPECTRUM 3D';
      return;
    }
    audioScopeAnalyserLeft.getFloatFrequencyData(audioScopeFrequencyLeft);
    audioScopeAnalyserRight.getFloatFrequencyData(audioScopeFrequencyRight);
    try {
      audioScopeWaterfall.setConfig(audioScopeWaterfallConfig());
      audioScopeWaterfall.render(audioScopeFrequencyLeft, audioScopeFrequencyRight, audioScopeContext.sampleRate, time, audioScopeIsMono ? 'MONO' : 'STEREO');
    } catch (error) {
      audioScopeWaterfallFailed = true;
      audioScopeState.textContent = 'WATERFALL UNAVAILABLE';
      console.warn('USB Audio waterfall could not start:', error);
    }
    return;
  }

  if (audioScopeMode === 'xyt') {
    if (audioScopeXytFailed) return;
    if (!audioScopeXyt) {
      audioScopeState.textContent = 'LOADING XYT';
      return;
    }
    audioScopeAnalyserLeft.getFloatFrequencyData(audioScopeFrequencyLeft);
    audioScopeAnalyserRight.getFloatFrequencyData(audioScopeFrequencyRight);
    if (audioScopeAnalyserAux && audioScopeDataAux) audioScopeAnalyserAux.getFloatTimeDomainData(audioScopeDataAux);
    const rendererConfig = {
      left: audioScopeDataLeft,
      right: audioScopeDataRight,
      frequencyLeft: audioScopeFrequencyLeft,
      frequencyRight: audioScopeFrequencyRight,
      aux: audioScopeDataAux,
      time: time / 1000,
      config: { ...audioScopeXytConfig(), mono: audioScopeIsMono, gain: audioScopeDisplayGain },
    };
    const drawXyt = (renderer) => {
      renderer.render(rendererConfig);
      if (renderer.shaderError) audioScopeState.textContent = 'XYT GPU FALLBACK';
    };
    const showXytError = (error) => {
      audioScopeXytFailed = true;
      audioScopeState.textContent = `XYT ERROR · ${error.message || error}`;
      console.error('USB Audio XYT renderer failed:', error);
    };
    try { drawXyt(audioScopeXyt); } catch (error) { showXytError(error); }
    return;
  }

  const surface = audioScopeCanvasContext();
  if (!surface) return;
  const { context, width, height } = surface;
  if (audioScopeClear) {
    if (audioScopeMode === 'xy') context.clearRect(0, 0, width, height);
    else {
      context.fillStyle = '#050b13';
      context.fillRect(0, 0, width, height);
    }
    audioScopeClear = false;
  } else {
    if (audioScopeMode === 'xy') {
      context.save();
      context.globalCompositeOperation = 'destination-out';
      context.fillStyle = `rgba(0, 0, 0, ${0.035 + (1 - audioScopeGlow) * 0.055})`;
      context.fillRect(0, 0, width, height);
      context.restore();
    } else {
      context.fillStyle = 'rgba(5, 11, 19, 0.3)';
      context.fillRect(0, 0, width, height);
    }
  }
  if (audioScopeMode !== 'xy') drawAudioScopeGrid(context, width, height, audioScopeMode);
  if (!signalPresent) return;

  context.lineWidth = 1.35;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  if (audioScopeMode === 'trace') {
    const leftCenter = height * 0.27;
    const rightCenter = height * 0.73;
    const waveAmplitude = height * 0.18;
    const trigger = findAudioScopeTrigger(audioScopeDataLeft);
    context.save();
    context.translate(0, leftCenter);
    context.strokeStyle = '#77e7ff';
    context.shadowColor = 'rgba(119, 231, 255, .72)';
    context.shadowBlur = 7;
    drawTriggeredAudioTrace(audioScopeDataLeft, context, width, waveAmplitude, trigger);
    context.restore();
    context.save();
    context.translate(0, rightCenter);
    context.strokeStyle = '#b19aff';
    context.shadowColor = 'rgba(177, 154, 255, .7)';
    context.shadowBlur = 7;
    drawTriggeredAudioTrace(audioScopeDataRight, context, width, waveAmplitude, trigger);
    context.restore();
    context.font = '8px ui-monospace, SFMono-Regular, Menlo, monospace';
    context.textAlign = 'left';
    context.textBaseline = 'top';
    context.fillStyle = '#77e7ff';
    context.fillText('L', 7, 5);
    context.fillStyle = '#b19aff';
    context.fillText('R', 7, height / 2 + 5);
    return;
  }

  const radiusX = width * 0.42;
  const radiusY = height * 0.39;
  const centerX = width / 2;
  const centerY = height / 2;
  const phaseSamples = audioScopeIsMono
    ? 0
    : Math.round((audioScopePhaseAngle / 360) * audioScopeDataRight.length);
  if (!audioScopeXYPoints || audioScopeXYPoints.length !== audioScopeDataLeft.length) {
    audioScopeXYPoints = new Float32Array(audioScopeDataLeft.length);
  }
  let pointCount = 0;
  for (let index = 0; index < audioScopeDataLeft.length; index += 2) {
    const left = Math.max(-1, Math.min(1, audioScopeDataLeft[index] * audioScopeDisplayGain * audioScopeScaleX));
    const rightIndex = (index + phaseSamples) % audioScopeDataRight.length;
    const right = Math.max(-1, Math.min(1, audioScopeDataRight[rightIndex] * audioScopeDisplayGain * audioScopeScaleY));
    audioScopeXYPoints[pointCount * 2] = centerX + (left + audioScopeOffsetX) * radiusX;
    audioScopeXYPoints[pointCount * 2 + 1] = centerY - (right + audioScopeOffsetY) * radiusY;
    pointCount += 1;
  }
  const decayBuckets = 12;
  context.lineWidth = 0.8;
  context.shadowColor = 'rgba(119, 231, 255, .42)';
  context.shadowBlur = 2.5;
  for (let bucket = 0; bucket < decayBuckets; bucket += 1) {
    const low = bucket / decayBuckets;
    const high = (bucket + 1) / decayBuckets;
    context.beginPath();
    let hasSegment = false;
    for (let point = 1; point < pointCount; point += 1) {
      const age = point / (pointCount - 1);
      const brightness = age ** audioScopeDecayCurve;
      const segmentBucket = Math.min(decayBuckets - 1, Math.floor(brightness * decayBuckets));
      if (segmentBucket !== bucket) continue;
      if (!hasSegment) {
        context.moveTo(audioScopeXYPoints[(point - 1) * 2], audioScopeXYPoints[(point - 1) * 2 + 1]);
        hasSegment = true;
      }
      context.lineTo(audioScopeXYPoints[point * 2], audioScopeXYPoints[point * 2 + 1]);
    }
    if (!hasSegment) continue;
    const level = (low + high) / 2;
    context.strokeStyle = `rgba(130, 237, 255, ${0.08 + level * 0.92})`;
    context.stroke();
  }
  context.shadowBlur = 0;
  context.fillStyle = 'rgba(119, 206, 231, .7)';
  context.font = '8px ui-monospace, SFMono-Regular, Menlo, monospace';
  context.textAlign = 'left';
  context.textBaseline = 'top';
  context.fillText('L → X', 7, 5);
  context.fillText('R → Y', 7, 16);
}

function audioScopeChannelMetrics(leftSamples, rightSamples) {
  const count = Math.min(leftSamples.length, rightSamples.length);
  if (!count) return { rmsLeft: 0, rmsRight: 0, correlation: Number.NaN };
  let sumLeft = 0;
  let sumRight = 0;
  let sumLeftSquared = 0;
  let sumRightSquared = 0;
  let sumProduct = 0;
  for (let index = 0; index < count; index += 1) {
    const left = leftSamples[index];
    const right = rightSamples[index];
    sumLeft += left;
    sumRight += right;
    sumLeftSquared += left * left;
    sumRightSquared += right * right;
    sumProduct += left * right;
  }
  const rmsLeft = Math.sqrt(sumLeftSquared / count);
  const rmsRight = Math.sqrt(sumRightSquared / count);
  const covariance = sumProduct - (sumLeft * sumRight) / count;
  const varianceLeft = sumLeftSquared - (sumLeft * sumLeft) / count;
  const varianceRight = sumRightSquared - (sumRight * sumRight) / count;
  const denominator = Math.sqrt(Math.max(0, varianceLeft) * Math.max(0, varianceRight));
  return {
    rmsLeft,
    rmsRight,
    correlation: denominator > 1e-12 ? covariance / denominator : Number.NaN,
  };
}

function stopAudioScopeVisualization({ drawIdle = true } = {}) {
  if (audioScopeFrame !== undefined) cancelAnimationFrame(audioScopeFrame);
  audioScopeFrame = undefined;
  audioScopeLastFrameTime = 0;
  if (audioScopeSourceKind === 'ambient') ambientAudioScopeSource?.setMonitoring?.(false);
  if (audioScopeSourceKind === 'usb') {
    try { audioScopeSourceNode?.disconnect(audioScopeSplitter); } catch { /* scope tap may already be disconnected */ }
    audioScopeSplitter?.disconnect();
    try { audioSplitter?.disconnect(audioScopeAnalyserAux); } catch { /* auxiliary tap may already be disconnected */ }
    audioScopeAnalyserLeft?.disconnect();
    audioScopeAnalyserRight?.disconnect();
    audioScopeAnalyserAux?.disconnect();
  }
  audioScopeSilentGain?.disconnect();
  audioScopeAnalyserLeft = undefined;
  audioScopeAnalyserRight = undefined;
  audioScopeAnalyserAux = undefined;
  audioScopeSplitter = undefined;
  audioScopeSilentGain = undefined;
  audioScopeContext = undefined;
  audioScopeSourceKind = undefined;
  audioScopeSourceNode = undefined;
  audioScopeIsMono = false;
  audioScopeDataLeft = undefined;
  audioScopeDataRight = undefined;
  audioScopeDataAux = undefined;
  audioScopeFrequencyLeft = undefined;
  audioScopeFrequencyRight = undefined;
  audioScopeXYPoints = undefined;
  audioScopeClear = true;
  const source = getPreferredAudioScopeSource();
  const state = source ? `SCOPE STOPPED · ${source.label}` : audioScopeUnavailableLabel();
  audioScopeState.textContent = state;
  if (drawIdle && !audioScopeWindow.hidden) drawAudioScopeIdle(state);
}

function startAudioScopeVisualization() {
  if (audioScopeWindow.hidden) return;
  const source = getPreferredAudioScopeSource();
  if (!source) {
    stopAudioScopeVisualization({ drawIdle: false });
    const state = audioScopeUnavailableLabel();
    audioScopeState.textContent = state;
    drawAudioScopeIdle(state);
    return;
  }
  try {
    const rebuildAnalyzers = !audioScopeAnalyserLeft
      || !audioScopeAnalyserRight
      || audioScopeContext !== source.context
      || audioScopeSourceKind !== source.kind
      || audioScopeSourceNode !== source.node
      || audioScopeIsMono !== Boolean(source.mono)
      || (source.kind === 'ambient' && (audioScopeAnalyserLeft !== source.left || audioScopeAnalyserRight !== source.right));
    if (rebuildAnalyzers) {
      if (audioScopeAnalyserLeft || audioScopeContext || audioScopeSourceKind) {
        stopAudioScopeVisualization({ drawIdle: false });
      }
      const fftSize = audioScopeMode === 'trace' ? 8192 :
        Number(['waterfall', 'xyt'].includes(audioScopeMode) ? audioScopeFft.value : audioScopeTimebase.value);
      audioScopeContext = source.context;
      audioScopeSourceKind = source.kind;
      audioScopeSourceNode = source.kind === 'usb' ? source.node : undefined;
      audioScopeIsMono = Boolean(source.mono);
      audioScopeInputMode = source.label;
      audioScopeChannels.textContent = audioScopeInputMode;
      if (source.kind === 'ambient') {
        audioScopeAnalyserLeft = source.left;
        audioScopeAnalyserRight = source.right;
        audioScopeAnalyserLeft.fftSize = fftSize;
        audioScopeAnalyserRight.fftSize = fftSize;
        audioScopeAnalyserLeft.smoothingTimeConstant = 0;
        audioScopeAnalyserRight.smoothingTimeConstant = 0;
      } else {
        audioScopeAnalyserLeft = source.context.createAnalyser();
        audioScopeAnalyserRight = source.context.createAnalyser();
        audioScopeSilentGain = source.context.createGain();
        audioScopeAnalyserLeft.fftSize = fftSize;
        audioScopeAnalyserRight.fftSize = fftSize;
        audioScopeAnalyserLeft.smoothingTimeConstant = 0;
        audioScopeAnalyserRight.smoothingTimeConstant = 0;
        audioScopeSilentGain.gain.value = 0;
      }
      audioScopeDataLeft = new Float32Array(audioScopeAnalyserLeft.fftSize);
      audioScopeDataRight = new Float32Array(audioScopeAnalyserRight.fftSize);
      audioScopeFrequencyLeft = new Float32Array(audioScopeAnalyserLeft.frequencyBinCount);
      audioScopeFrequencyRight = new Float32Array(audioScopeAnalyserRight.frequencyBinCount);
      if (source.kind === 'usb') {
        if (!source.node) throw new Error('音频示波器没有可用输入节点');
        audioScopeSplitter = source.context.createChannelSplitter(2);
        source.node.connect(audioScopeSplitter);
        audioScopeSplitter.connect(audioScopeAnalyserLeft, 0);
        audioScopeSplitter.connect(audioScopeAnalyserRight, 1);
        audioScopeAnalyserLeft.connect(audioScopeSilentGain);
        audioScopeAnalyserRight.connect(audioScopeSilentGain);
        audioScopeSilentGain.connect(source.context.destination);
      }
    }
    audioScopeContext = source.context;
    audioScopeSourceKind = source.kind;
    audioScopeIsMono = Boolean(source.mono);
    audioScopeInputMode = source.label;
    audioScopeChannels.textContent = audioScopeInputMode;
    updateAudioScopeChannelPresentation();
    if (source.kind === 'ambient') source.setMonitoring?.(true);
    const auxChannel = audioScopeXytControls.auxChannel.value === '' ? -1 : Number(audioScopeXytControls.auxChannel.value);
    if (source.kind === 'usb' && auxChannel >= 0 && audioSplitter && !audioScopeAnalyserAux) {
      audioScopeAnalyserAux = source.context.createAnalyser();
      audioScopeAnalyserAux.fftSize = audioScopeAnalyserLeft.fftSize;
      audioScopeAnalyserAux.smoothingTimeConstant = 0;
      audioScopeDataAux = new Float32Array(audioScopeAnalyserAux.fftSize);
      audioSplitter.connect(audioScopeAnalyserAux, auxChannel);
      audioScopeAnalyserAux.connect(audioScopeSilentGain);
    }
    audioScopeClear = true;
    audioScopeLastFrameTime = 0;
    audioScopeState.textContent = `SCOPE CONNECTING · ${source.label}`;
    if (audioScopeFrame === undefined) audioScopeFrame = requestAnimationFrame(drawAudioScopeFrame);
  } catch (error) {
    stopAudioScopeVisualization();
    audioScopeState.textContent = 'SCOPE ERROR';
    console.warn('USB Audio scope could not start:', error);
  }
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

async function refreshAudioOutputInventory() {
  if (!navigator.mediaDevices?.enumerateDevices) {
    audioDefaultOutputDevice = undefined;
    audioOutputDevices = [];
    return;
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  audioDefaultOutputDevice = devices.find((device) => device.kind === 'audiooutput' && device.deviceId === 'default');
  audioOutputDevices = devices.filter((device) => device.kind === 'audiooutput' && device.deviceId !== 'default');
}

async function refreshVisibleAudioDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const previousInput = audioInputSelect.value;
  const inputs = await enumerateAudioInputs();
  await refreshAudioOutputInventory();
  const currentIds = new Set(inputs.map((device) => device.deviceId));
  for (const device of audioInputDevices) {
    if (!currentIds.has(device.deviceId)) audioChannelInfo.delete(device.deviceId);
  }
  audioInputDevices = inputs;
  renderAudioOutputDevices();
  audioInputSelect.replaceChildren(new Option('OFF', ''));
  audioInputDevices.forEach((device, index) => {
    audioInputSelect.append(new Option(audioDeviceLabel(device, index), device.deviceId));
  });
  appendBrowserTabAudioOption();
  if (previousInput === BROWSER_TAB_AUDIO_ID || audioInputDevices.some((device) => device.deviceId === previousInput)) {
    audioInputSelect.value = previousInput;
  }
  updateAudioChannelOptions();
  updateAudioControls();
  updateFirmwareStatusRows();
}

async function probeAudioInput(deviceId) {
  if (!deviceId || !navigator.mediaDevices?.getUserMedia) return;
  const token = ++audioProbeToken;
  setAudioStatus('正在检测所选声卡的输入通道…');
  audioChannelSummary.textContent = `输入通道：检测中 · 输出：${selectedAudioOutputLabel()} ${availableAudioOutputChannels() || '待检测'}ch`;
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
    audioChannelSummary.textContent = `输入通道：${actual}ch${max} · 输出：${selectedAudioOutputLabel()} ${availableAudioOutputChannels() || '待检测'}ch`;
    setAudioStatus(`${audioInputSelect.selectedOptions[0]?.textContent || 'USB Audio'} · ${info.availableChannels}ch · 选择 MONO 或 STEREO`);
  } catch (error) {
    if (token === audioProbeToken) {
      audioChannelInfo.delete(deviceId);
      updateAudioChannelOptions();
      audioChannelSummary.textContent = `输入通道：检测失败 · 输出：${selectedAudioOutputLabel()} ${availableAudioOutputChannels() || '待检测'}ch`;
      setAudioStatus(`通道检测失败：${error.message || error}`);
    }
  } finally {
    probeStream?.getTracks().forEach((track) => track.stop());
    if (token === audioProbeToken) updateAudioControls();
  }
}

async function setAudioOutputDevice(deviceId = audioOutputSelect.value) {
  if (!audioContext || typeof audioContext.setSinkId !== 'function') {
    if (deviceId && deviceId !== 'off' && deviceId !== 'default') throw new Error('当前浏览器不支持选择声音输出设备');
    return;
  }
  if (deviceId === 'off') {
    try { await audioContext.setSinkId({ type: 'none' }); } catch { /* disconnected graph remains silent */ }
    return;
  }
  await audioContext.setSinkId(deviceId === 'default' ? '' : deviceId || '');
}

function configureAudioOutputRoute() {
  if (!audioContext || !audioMerger) return;
  if (audioOutputSplitter) audioMerger.disconnect(audioOutputSplitter);
  audioOutputSplitter?.disconnect();
  audioOutputMerger?.disconnect();
  audioGain?.disconnect();
  if (audioOutputSelect.value === 'off') {
    audioGain = undefined;
    renderAudioOutputChannelOptions();
    return;
  }

  if (!audioGain) audioGain = audioContext.createGain();
  applyAudioGain();

  const destination = audioContext.destination;
  const channelCount = availableAudioOutputChannels() || 2;
  const { mode, startChannel } = selectedOutputRoute();
  const first = Math.min(startChannel, Math.max(channelCount - (mode === 'stereo' ? 2 : 1), 0));
  try {
    destination.channelCount = channelCount;
    destination.channelCountMode = 'explicit';
    destination.channelInterpretation = 'discrete';
  } catch (error) {
    console.info('Using browser-selected audio output channel layout:', error);
  }

  audioOutputSplitter = audioContext.createChannelSplitter(2);
  audioMerger.connect(audioOutputSplitter);
  audioOutputMerger = audioContext.createChannelMerger(channelCount);
  audioOutputMerger.channelInterpretation = 'discrete';
  if (mode === 'mono' || channelCount < 2) {
    audioOutputSplitter.connect(audioOutputMerger, 0, 0);
    audioOutputSplitter.connect(audioOutputMerger, 1, 0);
  } else {
    audioOutputSplitter.connect(audioOutputMerger, 0, first);
    audioOutputSplitter.connect(audioOutputMerger, 1, first + 1);
  }
  audioOutputMerger.connect(audioGain);
  audioGain.connect(destination);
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
  const previousDeviceId = audioInputSelect.value;
  if (!navigator.mediaDevices?.getUserMedia) {
    setAudioStatus(browserMessage('Web Audio / getUserMedia'));
    return;
  }
  audioRefreshButton.disabled = true;
  setAudioStatus('请允许音频设备权限，以扫描输入与输出设备…');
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
    await refreshAudioOutputInventory();
    for (const device of audioInputDevices) audioChannelInfo.delete(device.deviceId);
    renderAudioOutputDevices();
    audioInputSelect.replaceChildren(new Option('OFF', ''));
    audioInputDevices.forEach((device, index) => {
      audioInputSelect.append(new Option(audioDeviceLabel(device, index), device.deviceId));
    });
    appendBrowserTabAudioOption();
    const previousStillAvailable = previousDeviceId === BROWSER_TAB_AUDIO_ID
      || audioInputDevices.some((device) => device.deviceId === previousDeviceId);
    audioInputSelect.value = previousStillAvailable ? previousDeviceId : '';
    setUsbAudioSelected(Boolean(audioInputSelect.value));
    if (!audioInputDevices.length) {
      setAudioStatus('没有检测到音频输入设备；虚拟声卡需先由 macOS 安装并提供');
    } else if (audioInputSelect.value && !isBrowserTabAudioSelected()) {
      setAudioStatus(`检测到 ${audioInputDevices.length} 个输入设备 · 正在检测所选通道`);
      void probeAudioInput(audioInputSelect.value);
    } else if (isBrowserTabAudioSelected()) {
      setBrowserTabAudioInfo();
      updateAudioChannelOptions();
      setAudioStatus(`检测到 ${audioInputDevices.length} 个物理输入 · 浏览器标签页音频入口已保留`);
    } else {
      setAudioStatus(`检测到 ${audioInputDevices.length} 个物理输入 · 也可选择浏览器标签页音频`);
    }
  } catch (error) {
    const previousInputs = audioInputDevices;
    audioInputDevices = [];
    previousInputs.forEach((device) => audioChannelInfo.delete(device.deviceId));
    try { await refreshAudioOutputInventory(); } catch { /* output listing may also require browser permission */ }
    renderAudioOutputDevices();
    audioInputSelect.replaceChildren(new Option('OFF', ''));
    appendBrowserTabAudioOption();
    setUsbAudioSelected(false);
    const reason = error.name === 'NotAllowedError'
      ? '浏览器或 macOS 没有允许音频输入权限'
      : error.name === 'NotFoundError'
        ? '没有找到音频输入设备'
        : `扫描失败：${error.message || error}`;
    setAudioStatus(`${reason} · 仍可选择浏览器标签页音频`);
  } finally {
    permissionStream?.getTracks().forEach((track) => track.stop());
    updateAudioChannelOptions();
    updateAudioControls();
    updateFirmwareStatusRows();
  }
}

async function getBrowserTabAudioStream() {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('当前浏览器不支持浏览器标签页音频捕获');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser' },
      audio: {
        channelCount: { ideal: 2 },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      selfBrowserSurface: 'exclude',
      systemAudio: 'exclude',
      monitorTypeSurfaces: 'exclude',
      preferCurrentTab: false,
    });
  } catch (error) {
    if (error?.name !== 'TypeError') throw error;
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: {
        channelCount: { ideal: 2 },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
  }
  const videoTrack = stream.getVideoTracks()[0];
  const surface = videoTrack?.getSettings?.().displaySurface;
  if (surface && surface !== 'browser') {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error('请选择“浏览器标签页”，不能选择窗口或整个屏幕');
  }
  if (!stream.getAudioTracks().length) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error('所选标签页没有可捕获的音频');
  }
  // getDisplayMedia requires a video track for its user-mediated picker, but
  // the scope only needs audio. Stop video capture immediately after selection.
  videoTrack?.stop();
  return stream;
}

async function stopAudioInputMonitor({ stopStream = true } = {}) {
  stopAudioScopeVisualization();
  audioSource?.disconnect();
  audioSplitter?.disconnect();
  audioMerger?.disconnect();
  audioOutputSplitter?.disconnect();
  audioOutputMerger?.disconnect();
  audioGain?.disconnect();
  audioSource = undefined;
  audioSplitter = undefined;
  audioMerger = undefined;
  audioOutputSplitter = undefined;
  audioOutputMerger = undefined;
  audioGain = undefined;
  if (stopStream) {
    audioStream?.getTracks().forEach((track) => track.stop());
    audioStream = undefined;
  }
  if (audioContext) {
    try { await audioContext.close(); } catch { /* already closed */ }
    audioContext = undefined;
  }
  updateAudioControls();
  setAudioStatus(`监听已停止 · 输出 ${selectedAudioOutputLabel()}`);
  updateFirmwareStatusRows();
  if (!audioScopeWindow.hidden) startAudioScopeVisualization();
}

function selectedAudioInputRoute() {
  const [selectedMode, selectedChannel] = String(audioInputChannelSelect.value || '').split(':');
  const selectedIndex = Number(selectedChannel);
  const monoChannel = audioMonoChannelSelect.value === '' ? null : Number(audioMonoChannelSelect.value);
  const stereoChannel = audioStereoChannelSelect.value === '' ? null : Number(audioStereoChannelSelect.value);
  const mode = selectedMode === 'mono' || selectedMode === 'stereo'
    ? selectedMode
    : monoChannel !== null ? 'mono' : stereoChannel !== null ? 'stereo' : '';
  const startChannel = Number.isInteger(selectedIndex)
    ? selectedIndex
    : mode === 'mono' ? monoChannel : stereoChannel;
  return {
    mode,
    startChannel,
    requiredChannels: mode === 'stereo' ? startChannel + 2 : startChannel + 1,
  };
}

function connectAudioInputChannels(mode, startChannel) {
  if (!audioSplitter || !audioMerger) throw new Error('音频通道路由尚未初始化');
  try { audioSplitter.disconnect(audioMerger); } catch { /* no previous route */ }
  if (mode === 'mono') {
    // Mono is intentionally duplicated to L/R; the scope taps this same
    // selected-channel route so the displayed input matches the monitor path.
    audioSplitter.connect(audioMerger, startChannel, 0);
    audioSplitter.connect(audioMerger, startChannel, 1);
  } else {
    audioSplitter.connect(audioMerger, startChannel, 0);
    audioSplitter.connect(audioMerger, startChannel + 1, 1);
  }
}

function updateAudioInputChannelRoute() {
  if (!audioStream || !audioContext || audioContext.state === 'closed' || !audioSplitter || !audioMerger) return false;
  const { mode, startChannel, requiredChannels } = selectedAudioInputRoute();
  if (!mode || !Number.isInteger(startChannel) || requiredChannels < 1) return false;
  if (requiredChannels > audioSplitter.numberOfOutputs) {
    const error = `所选通道需要 ${requiredChannels} 路输入，当前捕获流只有 ${audioSplitter.numberOfOutputs} 路`;
    setAudioStatus(error);
    audioScopeState.textContent = `SCOPE INPUT ERROR · ${audioSplitter.numberOfOutputs}ch available`;
    if (!audioScopeWindow.hidden) drawAudioScopeIdle('INPUT CHANNEL UNAVAILABLE');
    return true;
  }

  try {
    connectAudioInputChannels(mode, startChannel);
    selectedAudioIsMono = mode === 'mono';
    const sourceLabel = isBrowserTabAudioSelected() ? 'BROWSER TAB AUDIO' : 'AUDIO INPUT';
    const channelText = mode === 'mono'
      ? `MONO CH ${startChannel + 1}→L/R`
      : `STEREO ${startChannel + 1}-${startChannel + 2}→L/R`;
    audioScopeInputMode = `${sourceLabel} · ${mode === 'mono' ? `MONO CH ${startChannel + 1} · L/R` : `STEREO CH ${startChannel + 1}-${startChannel + 2}`}`;
    audioScopeChannels.textContent = audioScopeInputMode;
    if (!audioScopeWindow.hidden) startAudioScopeVisualization();
    const rate = audioStream.getAudioTracks()[0]?.getSettings?.().sampleRate;
    const outputChannels = audioOutputSelect.value === 'off' ? 0 : availableAudioOutputChannels();
    const outputRoute = selectedOutputRoute();
    const outputText = audioOutputSelect.value === 'off'
      ? 'OFF'
      : outputRoute.mode === 'mono' ? `OUT ${outputRoute.startChannel + 1}` : `OUT ${outputRoute.startChannel + 1}-${outputRoute.startChannel + 2}`;
    audioChannelSummary.textContent = `输入 ${audioSplitter.numberOfOutputs}ch · ${channelText} · 输出 ${selectedAudioOutputLabel()}${outputChannels ? ` · ${outputText}` : ''} · 示波器独立`;
    setAudioStatus(`示波器输入：${audioInputSelect.selectedOptions[0]?.textContent || '音频输入'} · ${channelText} · 输出 ${selectedAudioOutputLabel()}${outputChannels ? ` ${outputText}` : ''}${rate ? ` · ${rate} Hz` : ''}`);
  } catch (error) {
    setAudioStatus(`切换输入通道失败：${error.message || error}`);
  }
  return true;
}

async function startAudioInputMonitor() {
  const routingToken = audioRoutingToken;
  const deviceId = audioInputSelect.value;
  const info = selectedAudioChannelInfo();
  const { mode, startChannel, requiredChannels } = selectedAudioInputRoute();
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
  audioRoutingPending = true;
  updateAudioControls();
  let inputStream = audioStream;
  let context;
  try {
    const outputSelection = audioOutputSelect.value || 'off';
    const chosenOutput = audioOutputDevices.find((device) => device.deviceId === outputSelection);
    if (outputSelection !== 'off' && audioOutputIsUnsafe(chosenOutput || audioDefaultOutputDevice, outputSelection === 'default')) {
      throw new Error('当前输出设备与输入路径冲突；请选择另一台输出设备，或将输出设为 OFF');
    }
    if (isBrowserTabAudioSelected() && !inputStream) {
      inputStream = await getBrowserTabAudioStream();
    } else {
      const requestedChannels = Math.max(info.availableChannels, requiredChannels);
      inputStream = await getAudioInputStream(deviceId, requestedChannels);
    }
    if (routingToken !== audioRoutingToken) {
      inputStream.getTracks().forEach((track) => track.stop());
      return;
    }
    audioStream = inputStream;
    context = new AudioContextConstructor({ latencyHint: 'interactive' });
    audioContext = context;
    updateAudioControls();
    await setAudioOutputDevice(outputSelection);
    if (outputSelection !== 'off') {
      const outputCount = Math.max(Number(context.destination.maxChannelCount) || 0, Number(context.destination.channelCount) || 0);
      if (outputCount > 0) audioOutputChannelCounts.set(outputSelection, Math.min(32, outputCount));
    }
    if (routingToken !== audioRoutingToken) {
      try { await context.close(); } catch { /* routing changed */ }
      if (audioContext === context) audioContext = undefined;
      return;
    }
    await context.resume();
    if (routingToken !== audioRoutingToken) {
      try { await context.close(); } catch { /* routing changed */ }
      if (audioContext === context) audioContext = undefined;
      return;
    }
    audioSource = context.createMediaStreamSource(inputStream);
    const settings = inputStream.getAudioTracks()[0]?.getSettings?.() || {};
    const trackChannels = Number(settings.channelCount) || 0;
    const probedChannels = Number(info.actualChannels) || 0;
    const actualChannels = isBrowserTabAudioSelected()
      ? (trackChannels || probedChannels || 0)
      : Math.max(trackChannels || probedChannels || 1, 1);
    if (!actualChannels) {
      throw new Error('浏览器没有报告标签页音频的实际声道数，不能把未知输入当成立体声');
    }
    if (actualChannels < requiredChannels) {
      throw new Error(`浏览器只提供 ${actualChannels} 个输入通道，无法打开所选的第 ${requiredChannels} 通道`);
    }
    audioSplitter = context.createChannelSplitter(actualChannels);
    audioSplitter.channelInterpretation = 'discrete';
    audioMerger = context.createChannelMerger(2);
    try {
      audioMerger.channelCount = 2;
      audioMerger.channelCountMode = 'explicit';
      audioMerger.channelInterpretation = 'discrete';
    } catch {
      // ChannelMergerNode exposes fixed channel settings in some browsers.
    }
    audioSource.connect(audioSplitter);
    connectAudioInputChannels(mode, startChannel);
    if (outputSelection !== 'off') {
      audioGain = context.createGain();
      applyAudioGain();
      renderAudioOutputChannelOptions();
      configureAudioOutputRoute();
    } else {
      audioGain = undefined;
      renderAudioOutputChannelOptions();
    }
    inputStream.getAudioTracks().forEach((track) => {
      track.addEventListener('ended', () => {
        if (audioStream === inputStream) void stopAudioInputMonitor();
      }, { once: true });
    });
    const rate = settings.sampleRate ? ` · ${settings.sampleRate} Hz` : '';
    const captureProcessing = ` · capture ${settings.channelCount || actualChannels}ch · AEC ${settings.echoCancellation === false ? 'OFF' : settings.echoCancellation === true ? 'ON' : '?'} · NS ${settings.noiseSuppression === false ? 'OFF' : settings.noiseSuppression === true ? 'ON' : '?'} · AGC ${settings.autoGainControl === false ? 'OFF' : settings.autoGainControl === true ? 'ON' : '?'}`;
    const channelText = mode === 'mono'
      ? `MONO CH ${startChannel + 1}→L/R`
      : `STEREO CH ${startChannel + 1}-${startChannel + 2}→L/R`;
    const sourceLabel = isBrowserTabAudioSelected() ? 'BROWSER TAB AUDIO' : 'AUDIO INPUT';
    selectedAudioIsMono = mode === 'mono';
    audioScopeInputMode = `${sourceLabel} · ${mode === 'mono' ? `MONO CH ${startChannel + 1} · L/R` : `STEREO CH ${startChannel + 1}-${startChannel + 2}`}`;
    audioScopeChannels.textContent = audioScopeInputMode;
    if (!audioScopeWindow.hidden) startAudioScopeVisualization();
    const inputLabel = audioInputSelect.selectedOptions[0]?.textContent || '音频输入';
    const outputChannels = outputSelection === 'off' ? 0 : availableAudioOutputChannels();
    const outputRoute = selectedOutputRoute();
    const outputText = outputSelection === 'off'
      ? 'OFF'
      : outputRoute.mode === 'mono' ? `OUT ${outputRoute.startChannel + 1}` : `OUT ${outputRoute.startChannel + 1}-${outputRoute.startChannel + 2}`;
    audioChannelSummary.textContent = `输入 ${actualChannels}ch · ${channelText} · 输出 ${selectedAudioOutputLabel()}${outputChannels ? ` · ${outputText}` : ''} · 示波器独立`;
    setAudioStatus(`示波器输入：${inputLabel} · ${channelText} · 输出 ${selectedAudioOutputLabel()}${outputChannels ? ` ${outputText}` : ''}${rate}${captureProcessing}`);
    updateFirmwareStatusRows();
  } catch (error) {
    if (routingToken !== audioRoutingToken) {
      if (context && audioContext === context) {
        try { await context.close(); } catch { /* routing changed */ }
        audioContext = undefined;
      }
      if (inputStream && inputStream !== audioStream) inputStream.getTracks().forEach((track) => track.stop());
      return;
    }
    await stopAudioInputMonitor({ stopStream: true });
    // Keep the selected source and channel choice visible on capture errors so
    // the user can correct/retry it instead of silently falling back to OFF.
    if (isBrowserTabAudioSelected()) updateAudioChannelOptions();
    setAudioStatus(`打开音频输入失败：${error.message || error}`);
  } finally {
    if (routingToken === audioRoutingToken) audioRoutingPending = false;
    updateAudioControls();
  }
}

async function applyAudioRouting() {
  const token = ++audioRoutingToken;
  audioRoutingPending = false;
  if (!audioMonoChannelSelect.value && !audioStereoChannelSelect.value) {
    setUsbAudioSelected(Boolean(audioInputSelect.value));
    if (audioContext) await stopAudioInputMonitor({ stopStream: true });
    setAudioStatus('输入源已选；选择 MONO 或 STEREO 通道以显示波形');
    return;
  }
  setUsbAudioSelected(Boolean(audioInputSelect.value));
  if (audioContext) await stopAudioInputMonitor({ stopStream: !isBrowserTabAudioSelected() });
  if (token !== audioRoutingToken) return;
  await startAudioInputMonitor();
}

audioRefreshButton.addEventListener('click', () => void scanAudioInputs());
audioScopeModeButtons.forEach((button) => {
  button.addEventListener('click', () => showAudioScopeMode(button.dataset.scopeMode));
});
audioScopeTimebase.addEventListener('change', () => {
  configureAudioScopeAnalyzers(audioScopeTimebase.value);
  if (audioScopeMode === 'trace' && !audioScopeWindow.hidden && hasAudioScopeSource()) startAudioScopeVisualization();
});
audioScopeTimeZoom.addEventListener('input', () => {
  audioScopeTimeZoomValue.textContent = `${audioScopeTimeZoom.value}%`;
});
audioScopeTrigger.addEventListener('input', () => {
  audioScopeTriggerLevel = Number(audioScopeTrigger.value) / 100;
  audioScopeTriggerValue.textContent = `${audioScopeTrigger.value}%`;
});
audioScopeXScale.addEventListener('input', () => {
  audioScopeScaleX = Number(audioScopeXScale.value) / 100;
  audioScopeXScaleValue.textContent = `${audioScopeXScale.value}%`;
});
audioScopeYScale.addEventListener('input', () => {
  audioScopeScaleY = Number(audioScopeYScale.value) / 100;
  audioScopeYScaleValue.textContent = `${audioScopeYScale.value}%`;
});
audioScopeXOffset.addEventListener('input', () => {
  audioScopeOffsetX = Number(audioScopeXOffset.value) / 100;
  audioScopeXOffsetValue.textContent = `${audioScopeXOffset.value}%`;
});
audioScopeYOffset.addEventListener('input', () => {
  audioScopeOffsetY = Number(audioScopeYOffset.value) / 100;
  audioScopeYOffsetValue.textContent = `${audioScopeYOffset.value}%`;
});
audioScopePhase.addEventListener('input', () => {
  audioScopePhaseAngle = Number(audioScopePhase.value);
  audioScopePhaseValue.textContent = `${audioScopePhase.value}°`;
});
audioScopePhosphor.addEventListener('input', () => {
  audioScopeGlow = Number(audioScopePhosphor.value) / 100;
  audioScopePhosphorValue.textContent = `${audioScopePhosphor.value}%`;
});
audioScopeDecay.addEventListener('input', () => {
  audioScopeDecayCurve = Number(audioScopeDecay.value) / 100;
  audioScopeDecayValue.textContent = audioScopeDecayCurve.toFixed(2);
});
audioScopeFft.addEventListener('change', () => {
  if (['waterfall', 'xyt'].includes(audioScopeMode)) configureAudioScopeAnalyzers(audioScopeFft.value);
});
audioScopeWaterfallBrightness.addEventListener('input', () => {
  audioScopeWaterfallBrightnessValue.textContent = `${audioScopeWaterfallBrightness.value}%`;
});
[audioScopeFreqScale, audioScopeStyle, audioScopeView, audioScopeStereoLayout, audioScopeWaterfallBrightness]
  .forEach((control) => control.addEventListener('change', () => {
    if (audioScopeWaterfall) audioScopeWaterfall.setConfig(audioScopeWaterfallConfig());
  }));
audioScopeXytBrightness.addEventListener('input', () => {
  audioScopeXytBrightnessValue.textContent = `${audioScopeXytBrightness.value}%`;
  audioScopeXyt?.setConfig(audioScopeXytConfig());
});

const audioScopeXytOutputs = {
  depthSpread: ['audioScopeSpreadValue', (value) => `${value}`],
  curvature: ['audioScopeCurvatureValue', (value) => `${value}`],
  decayCurve: ['audioScopeDecayShapeValue', (value) => (Number(value) / 100).toFixed(2)],
  oscillatorRate: ['audioScopeOscillatorFreqValue', (value) => (Number(value) / 10).toFixed(1)],
  centerX: ['audioScopeCenterXValue', (value) => `${value}`],
  centerY: ['audioScopeCenterYValue', (value) => `${value}`],
  rotation: ['audioScopeRotationValue', (value) => `${value}°`],
};

function updateAudioScopeXytOutput(key) {
  const [id, format] = audioScopeXytOutputs[key] || [];
  if (id) document.querySelector(`#${id}`).textContent = format(audioScopeXytControls[key].value);
}

const audioScopeXytPresets = {
  cone: { x: 'left', y: 'right', z: 'time', symmetry: 'rotation', symmetryCount: '2', depthSpread: '-90', curvature: '8' },
  cylinder: { x: 'left', y: 'right', z: 'time', symmetry: 'rotation', symmetryCount: '2', depthSpread: '0', curvature: '0' },
  expansion: { x: 'left', y: 'right', z: 'time', symmetry: 'rotation', symmetryCount: '2', depthSpread: '110', curvature: '8' },
  tunnel: { x: 'left', y: 'right', z: 'phase', symmetry: 'kaleidoscope', symmetryCount: '4', depthSpread: '-24', curvature: '22', sector: true },
  pencil: { x: 'left', y: 'right', z: 'time', symmetry: 'center', symmetryCount: '2', depthSpread: '6', curvature: '0', decayMode: 'ease-out' },
  kaleidoscope: { x: 'oscillator', y: 'left', z: 'right', symmetry: 'kaleidoscope', symmetryCount: '6', depthSpread: '35', curvature: '36', sector: true },
  volume: { x: 'left', y: 'right', z: 'spectrum', symmetry: 'rotation', symmetryCount: '5', depthSpread: '45', curvature: '18' },
};

function applyAudioScopeXytPreset(name) {
  const preset = audioScopeXytPresets[name];
  if (!preset) return;
  for (const [key, value] of Object.entries(preset)) {
    if (key === 'sector') audioScopeXytControls.sector.checked = value;
    else if (audioScopeXytControls[key]) audioScopeXytControls[key].value = String(value);
    updateAudioScopeXytOutput(key);
  }
  audioScopeXyt?.setConfig(audioScopeXytConfig());
}

configureAudioScopeXytControls();
audioScopeXytControls.preset.addEventListener('change', () => applyAudioScopeXytPreset(audioScopeXytControls.preset.value));
for (const [key, control] of Object.entries(audioScopeXytControls)) {
  if (key === 'preset') continue;
  control.addEventListener('input', () => {
    updateAudioScopeXytOutput(key);
    audioScopeXyt?.setConfig(audioScopeXytConfig());
  });
  control.addEventListener('change', () => {
    if (key === 'auxChannel' && audioStream && !audioScopeWindow.hidden && audioScopeMode === 'xyt') {
      if (audioScopeAnalyserAux) audioSplitter?.disconnect(audioScopeAnalyserAux);
      audioScopeAnalyserAux?.disconnect();
      audioScopeAnalyserAux = undefined;
      audioScopeDataAux = undefined;
      startAudioScopeVisualization();
    }
    audioScopeXyt?.setConfig(audioScopeXytConfig());
  });
}
audioMuteButton.addEventListener('click', () => {
  audioMuted = !audioMuted;
  applyAudioGain();
  updateAudioMuteButton();
});
audioInputSelect.addEventListener('change', async () => {
  audioRoutingToken += 1;
  audioRoutingPending = false;
  if (audioContext) await stopAudioInputMonitor({ stopStream: true });
  setUsbAudioSelected(Boolean(audioInputSelect.value));
  audioMonoChannelSelect.value = '';
  audioStereoChannelSelect.value = '';
  audioInputChannelSelect.value = '';
  if (isBrowserTabAudioSelected()) setBrowserTabAudioInfo();
  else audioChannelInfo.delete(audioInputSelect.value);
  renderAudioOutputDevices();
  updateAudioChannelOptions();
  if (isBrowserTabAudioSelected()) {
    audioOutputSelect.value = 'off';
    audioMonoChannelSelect.value = '';
    audioStereoChannelSelect.value = '0';
    audioInputChannelSelect.value = 'stereo:0';
    applyAudioInputChannelSelection();
    renderAudioOutputDevices();
    updateAudioChannelOptions();
    void applyAudioRouting();
  } else if (audioInputSelect.value) void probeAudioInput(audioInputSelect.value);
  else setAudioStatus('选择音频输入设备');
});
audioInputChannelSelect.addEventListener('change', () => {
  animateAudioWheel(audioInputChannelSelect);
  applyAudioInputChannelSelection();
  updateAudioWheelState();
  if (!updateAudioInputChannelRoute()) void applyAudioRouting();
});
audioOutputSelect.addEventListener('change', async () => {
  try {
    const selectedId = audioOutputSelect.value || 'off';
    const chosen = audioOutputDevices.find((device) => device.deviceId === selectedId);
    if (selectedId !== 'off' && audioOutputIsUnsafe(chosen || audioDefaultOutputDevice)) {
      renderAudioOutputDevices();
      setAudioStatus('为避免声音回授，当前输入对应的输出设备不可选');
      return;
    }
    if (selectedId === 'off') {
      await setAudioOutputDevice('off');
      configureAudioOutputRoute();
      updateAudioControls();
      setAudioStatus(audioStream ? '输出已关闭；输入仍进入示波器' : '输出 OFF · 仅示波器');
    } else {
      await probeAudioOutputChannels(selectedId);
      if (audioContext) configureAudioOutputRoute();
      updateAudioControls();
      setAudioStatus(audioStream
        ? `输入仍进入示波器 · 输出 ${selectedAudioOutputLabel()} · ${availableAudioOutputChannels() || '未知'}ch`
        : `已选择输出 ${selectedAudioOutputLabel()} · ${availableAudioOutputChannels() || '未知'}ch`);
    }
    renderAudioOutputChannelOptions();
  } catch (error) {
    setAudioStatus(`输出设备切换失败：${error.message || error}`);
  }
});
audioOutputChannelSelect.addEventListener('change', () => {
  configureAudioOutputRoute();
  renderAudioOutputChannelOptions();
  if (audioStream) setAudioStatus(`示波器输入独立 · 输出通道 ${audioOutputChannelSelect.selectedOptions[0]?.textContent || 'OUT'} · ${selectedAudioOutputLabel()}`);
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
    void scanConnectedMediaDeviceChanges(true);
    if (audioStream) return;
    void refreshVisibleAudioDevices().catch(() => {});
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

function espWifiTargetName() {
  return espWifiManualSsid.value || espWifiNetworkSelect.value;
}

function finishEspWifiScan(message) {
  clearTimeout(espWifiScanTimer);
  espWifiScanActive = false;
  espWifiScanFeedback = message;
  updateEspWifiUi();
}

function updateEspWifiUi() {
  const bridgeReady = Boolean(linkBridgeCharacteristic);
  espWifiScanButton.disabled = !bridgeReady || espWifiScanActive;
  espWifiNetworkSelect.disabled = !bridgeReady || !espWifiNetworks.length;
  espWifiManualSsid.disabled = !bridgeReady;
  espWifiPassword.disabled = !bridgeReady;
  espWifiSaveButton.disabled = !bridgeReady || !espWifiTargetName();

  if (!bridgeReady) {
    setEspWifiStatus(linkBridgeDiscoveryError || '先连接 ESP32 的 BLE MIDI');
    return;
  }
  if (espWifiScanActive || espWifiScanFeedback) {
    setEspWifiStatus(espWifiScanActive ? '正在扫描 WiFi…' : espWifiScanFeedback);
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
    espWifiNetworks.filter(Boolean).forEach(({ ssid, rssi }) => {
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
  if (total !== espWifiScanExpected) espWifiNetworks = [];
  espWifiScanExpected = total;
  const ssid = new TextDecoder().decode(bytes.slice(5, 5 + ssidLength));
  if (ssid) espWifiNetworks[index] = { ssid, rssi };
  renderEspWifiNetworks();
  if (total === 0 && espWifiScanActive) finishEspWifiScan('没有发现 WiFi，可手动输入网络名称');
  else if (espWifiNetworks.filter(Boolean).length >= total && total > 0 && espWifiScanActive) finishEspWifiScan(`发现 ${total} 个 WiFi 网络`);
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
  if (espWifiScanActive) {
    if (bytes[1] !== 0) finishEspWifiScan(message + '；也可以手动输入网络名称');
    return;
  }
  if (espWifiScanFeedback) return;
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

function isLinkBridgeFrame(bytes) {
  // BLE MIDI packets have a timestamp byte with its high bit set.
  // Private A1–A4 frames instead start with flags/index/result below 0x80.
  if (bytes.length < 2 || (bytes[1] & 0x80)) return false;
  switch (bytes[0]) {
    case 0xA1: return bytes.length === 7 || bytes.length === 11;
    case 0xA2: return bytes.length >= 4 && bytes.length === 4 + bytes[2] + bytes[3];
    case 0xA3: return bytes.length >= 5 && bytes.length === 5 + bytes[4];
    case 0xA4: return bytes.length === 2;
    default: return false;
  }
}

function handleBleMidiNotification(event) {
  const value = event.target.value;
  const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (isLinkBridgeFrame(bytes)) {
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
  clearTimeout(espWifiScanTimer);
  espWifiScanActive = false;
  espWifiScanFeedback = '';
  espWifiManualSsid.value = '';
  espWifiPassword.value = '';
  renderEspWifiNetworks();
  linkLastDeviceBeat = -1;
  setLinkPlaying(false);
  linkPeerCount.textContent = '—';
  bleMidiDeviceName.textContent = '未连接';
  setBleLinkStatus('BLE MIDI 已断开');
  updateLinkUi();
  updateFirmwareStatusRows();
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
    // New firmware advertises bridge capability by returning an A1 status
    // packet from the stable BLE MIDI characteristic. Older firmware returns
    // no data, so it remains ordinary BLE MIDI only.
    linkBridgeCharacteristic = undefined;
    linkBridgeDiscoveryError = '';
    try {
      const bridgeStatus = await bleMidiCharacteristic.readValue();
      const bytes = new Uint8Array(bridgeStatus.buffer, bridgeStatus.byteOffset, bridgeStatus.byteLength);
      if (isLinkBridgeFrame(bytes) && bytes[0] === LINK_BRIDGE_STATUS_MAGIC) {
        linkBridgeCharacteristic = bleMidiCharacteristic;
        handleLinkBridgeStatus(bridgeStatus);
      } else {
        linkBridgeDiscoveryError = '未找到 WiFi 桥接特征';
      }
    } catch (error) {
      linkBridgeDiscoveryError = `WiFi 桥接读取失败：${error.message || error}`;
    }

    if (bleMidiCharacteristic.properties.notify) {
      bleMidiCharacteristic.addEventListener('characteristicvaluechanged', handleBleMidiNotification);
      await bleMidiCharacteristic.startNotifications();
    }

    bleMidiDeviceName.textContent = bleMidiDevice.name || 'BLE MIDI';
    setBleLinkStatus(linkBridgeCharacteristic
      ? 'BLE MIDI 已连接 · 等待 Link 状态'
      : `BLE MIDI 已连接 · ${linkBridgeDiscoveryError || '未找到 WiFi 桥接特征'}`);
    updateLinkUi();
    updateFirmwareStatusRows();
  } catch (error) {
    bleMidiCharacteristic = undefined;
    linkBridgeCharacteristic = undefined;
    linkBridgeDiscoveryError = '';
    bleMidiServer = undefined;
    bleMidiDevice = undefined;
    if (error.name === 'NotFoundError') setBleLinkStatus('未选择 BLE MIDI 设备');
    else setBleLinkStatus(`BLE MIDI 连接失败：${error.message || error}`);
    updateLinkUi();
    updateFirmwareStatusRows();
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
  if (!linkBridgeCharacteristic || espWifiScanActive) return;
  espWifiNetworks = [];
  espWifiScanExpected = 0;
  espWifiScanActive = true;
  espWifiScanFeedback = '';
  renderEspWifiNetworks();
  espWifiScanTimer = setTimeout(() => {
    const found = espWifiNetworks.filter(Boolean).length;
    finishEspWifiScan(found ? `收到 ${found} 个网络；其余扫描结果未返回` : '扫描未返回，可手动输入 WiFi 名称');
  }, 9000);
  try {
    if (!await sendLinkBridgeCommand(0x10)) finishEspWifiScan('扫描命令未发送，可手动输入 WiFi 名称');
  } catch (error) {
    finishEspWifiScan(`WiFi 扫描失败：${error.message || error}`);
  }
});
espWifiNetworkSelect.addEventListener('change', () => {
  if (espWifiNetworkSelect.value) espWifiManualSsid.value = '';
  updateEspWifiUi();
});
espWifiManualSsid.addEventListener('input', () => updateEspWifiUi());
espWifiSaveButton.addEventListener('click', async () => {
  const ssid = espWifiTargetName();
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
  clearTimeout(espWifiScanTimer);
  espWifiScanActive = false;
  espWifiScanFeedback = "";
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
      if (value) {
        captureCdcFirmwareVersion(value);
        if (virtualDiskAckResolver) {
          virtualDiskAckBuffer = `${virtualDiskAckBuffer}${virtualDiskAckDecoder.decode(value)}`.slice(-384);
          if (/OK entering virtual disk/i.test(virtualDiskAckBuffer)) {
            const resolve = virtualDiskAckResolver;
            virtualDiskAckResolver = undefined;
            window.clearTimeout(virtualDiskAckTimer);
            virtualDiskAckTimer = undefined;
            resolve(true);
          } else if (/\bERR\b/i.test(virtualDiskAckBuffer)) {
            const resolve = virtualDiskAckResolver;
            virtualDiskAckResolver = undefined;
            window.clearTimeout(virtualDiskAckTimer);
            virtualDiskAckTimer = undefined;
            resolve(false);
          }
        }
        addBytes('<', value);
      }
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

function waitForVirtualDiskAck(timeoutMs = 1400) {
  window.clearTimeout(virtualDiskAckTimer);
  virtualDiskAckBuffer = '';
  virtualDiskAckDecoder.decode();
  return new Promise((resolve) => {
    virtualDiskAckResolver = resolve;
    virtualDiskAckTimer = window.setTimeout(() => {
      if (virtualDiskAckResolver !== resolve) return;
      virtualDiskAckResolver = undefined;
      virtualDiskAckTimer = undefined;
      resolve(false);
    }, timeoutMs);
  });
}

function cancelVirtualDiskAckWait() {
  window.clearTimeout(virtualDiskAckTimer);
  virtualDiskAckTimer = undefined;
  if (virtualDiskAckResolver) virtualDiskAckResolver(false);
  virtualDiskAckResolver = undefined;
}

async function stopReading() {
  monitorRunning = false;
  if (serialReader) await serialReader.cancel();
  monitorState.textContent = 'STOPPED';
  monitorState.style.color = 'var(--danger)';
}

startMonitor.addEventListener('click', () => {
  if (adminMode) void readSerial();
});
stopMonitor.addEventListener('click', () => {
  if (adminMode) void stopReading();
});

function serialPortUsbId(port) {
  const info = port.getInfo();
  return info.usbVendorId && info.usbProductId
    ? `${info.usbVendorId.toString(16).padStart(4, '0')}:${info.usbProductId.toString(16).padStart(4, '0')}`
    : '';
}

async function findAuthorizedGohoSerialPort() {
  const ports = await navigator.serial.getPorts();
  const binding = readGohoCdcBinding();
  if (binding) {
    const boundPort = ports.find((port) => {
      const identity = serialPortUsbIdentity(port);
      return identity?.vendorId === binding.vendorId && identity?.productId === binding.productId;
    });
    if (boundPort) return boundPort;
  }
  let usbDevices = [];
  if ('usb' in navigator) {
    try { usbDevices = await navigator.usb.getDevices(); } catch { /* WebUSB permission is optional. */ }
  }
  const namedGohoPort = ports.find((port) => {
    const info = port.getInfo();
    const usbDevice = usbDevices.find((device) => (
      device.vendorId === info.usbVendorId && device.productId === info.usbProductId
    ));
    const usbName = `${usbDevice?.manufacturerName || ''} ${usbDevice?.productName || ''}`;
    return /GOHO/i.test(usbName);
  });
  if (namedGohoPort) {
    rememberGohoCdcPort(namedGohoPort);
    return namedGohoPort;
  }
  if (ports.length === 1) {
    rememberGohoCdcPort(ports[0]);
    return ports[0];
  }
  return undefined;
}

async function closeCurrentSerialPort() {
  const identity = serialPortNoticeIdentity(serialPort);
  await stopReading();
  if (serialWriter) {
    try { serialWriter.releaseLock(); } catch { /* already released */ }
    serialWriter = undefined;
  }
  if (serialPort) {
    try { await serialPort.close(); } catch { /* device may already be disconnected */ }
    serialPort = undefined;
  }
  clearCdcFirmwareVersion(identity);
}

async function handleSerialPortDisconnect(port) {
  if (serialPort !== port) return;
  const identity = serialPortNoticeIdentity(port);
  try { await stopReading(); } catch { /* the device is already gone */ }
  if (serialWriter) {
    try { serialWriter.releaseLock(); } catch { /* already released */ }
    serialWriter = undefined;
  }
  serialPort = undefined;
  clearCdcFirmwareVersion(identity);
  serialButton.textContent = '选择 CDC 设备';
  serialStatus.textContent = 'CDC 设备已断开';
  setAudioStatus('USB Audio / CDC 设备已断开，请检查固件或 USB 连接');
}

async function connectGohoSerialAutomatically() {
  if (!('serial' in navigator)) throw new Error(browserMessage('Web Serial'));
  let port = await findAuthorizedGohoSerialPort();
  if (!port) {
    // Web Serial cannot enumerate or name unapproved devices. The first use
    // must authorize the right CDC port; later clicks reuse this saved USB ID.
    port = await navigator.serial.requestPort();
    rememberGohoCdcPort(port);
  }
  if (serialPort === port && serialWriter && serialPort.readable) {
    if (!monitorRunning) void readSerial();
    return serialPort;
  }
  if (serialPort) await closeCurrentSerialPort();
  serialPort = port;
  if (!serialPort.readable) await serialPort.open({ baudRate: Number(baudRate.value) });
  serialWriter = serialPort.writable.getWriter();
  clearCdcFirmwareVersion(serialPortNoticeIdentity(serialPort));
  resetCdcFirmwareVersionCapture();
  rememberGohoCdcPort(serialPort);
  monitorPanel.hidden = false;
  serialButton.textContent = '断开串口';
  const usbId = serialPortUsbId(serialPort);
  serialStatus.textContent = `已自动连接：${portName(serialPort)}${usbId ? ` · USB ${usbId}` : ''}，等待数据`;
  addMessage(`自动连接 GOHO CDC：${portName(serialPort)}${usbId ? ` · USB ${usbId}` : ''}`);
  void reportSerialDeviceConnection(serialPort);
  readSerial();
  return serialPort;
}

enterVirtualDiskButton.addEventListener('click', async () => {
  if (virtualDiskReady) return;
  virtualDiskEntering = true;
  enterVirtualDiskButton.disabled = true;
  setVirtualDiskStatus('正在发送 USB MIDI System Reset…');
  try {
    await sendUsbMidiSystemReset();
  } catch (error) {
    setAudioStatus(`USB MIDI System Reset 发送失败：${error.message || error}`);
  }
  setVirtualDiskStatus('正在连接已授权的 GOHO CDC…');
  try {
    if (await scanRememberedVirtualDisk() && virtualDiskReady) {
      setVirtualDiskStatus('已检测到手动进入的 GOHO UPDATE；未发送 CDC 命令');
      return;
    }
    const webpageCdcAlreadyOpen = Boolean(serialPort && serialWriter && serialPort.readable);
    if (webpageCdcAlreadyOpen) {
      setVirtualDiskStatus('复用当前网页 CDC 连接并发送 XXX…');
    } else if (serialPort) {
      setVirtualDiskStatus('正在释放网页 CDC…');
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
    virtualDiskEntering = false;
    enterVirtualDiskButton.textContent = virtualDiskReady ? 'GOHO UPDATE 已连接' : '一键进入 GOHO UPDATE';
    enterVirtualDiskButton.disabled = virtualDiskReady;
    updateStatusBar();
  }
});

serialButton.addEventListener('click', async () => {
  if (!adminMode) return;
  if (!('serial' in navigator)) {
    serialStatus.textContent = browserMessage('Web Serial');
    return;
  }
  try {
    if (serialPort) {
      const identity = serialPortNoticeIdentity(serialPort);
      await stopReading();
      if (serialWriter) {
        serialWriter.releaseLock();
        serialWriter = undefined;
      }
      await serialPort.close();
      serialPort = undefined;
      clearCdcFirmwareVersion(identity);
      serialButton.textContent = '选择 CDC 设备';
      serialStatus.textContent = '已断开';
      return;
    }
    // Always open the browser chooser so the user explicitly selects the device.
    // Do not silently open the first previously-authorized port from the list.
    serialPort = await navigator.serial.requestPort();
    rememberGohoCdcPort(serialPort);
    await serialPort.open({ baudRate: Number(baudRate.value) });
    serialWriter = serialPort.writable.getWriter();
    clearCdcFirmwareVersion(serialPortNoticeIdentity(serialPort));
    resetCdcFirmwareVersionCapture();
    monitorPanel.hidden = false;
    serialButton.textContent = '断开串口';
    const selectedPortInfo = serialPort.getInfo();
    const usbId = selectedPortInfo.usbVendorId && selectedPortInfo.usbProductId
      ? ` · USB ${selectedPortInfo.usbVendorId.toString(16).padStart(4, '0')}:${selectedPortInfo.usbProductId.toString(16).padStart(4, '0')}`
      : '';
    serialStatus.textContent = `已连接：${portName(serialPort)}${usbId}，等待数据`;
    addMessage(`串口已连接：${portName(serialPort)}${usbId}，波特率 ${baudRate.value}`);
    void reportSerialDeviceConnection(serialPort);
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
  if (!adminMode || !serialWriter || !sendInput.value) return;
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
  navigator.usb.addEventListener('connect', (event) => {
    const device = event.device;
    if (device) {
      queueDeviceConnectionNotice({
        source: 'usb',
        identity: usbDeviceNoticeIdentity(device.vendorId, device.productId),
        names: [device.manufacturerName, device.productName],
      });
    }
    void refreshUsbDevices();
  });
  navigator.usb.addEventListener('disconnect', (event) => {
    if (sameFirmwareDevice(event.device, spotykachFlashDevice)) spotykachFlashDisconnected = true;
    const device = event.device;
    if (device) {
      if (sameFirmwareDevice(device, selectedUsbDevice)) {
        explicitlySelectedFirmwareDevice = undefined;
        applyFirmwareDevice({ kind: Target.NONE });
      }
      queueDeviceDisconnectNotice({
        source: 'usb',
        identity: usbDeviceNoticeIdentity(device.vendorId, device.productId),
      });
    }
    void refreshUsbDevices();
  });
  void refreshUsbDevices();
}
if ('serial' in navigator) {
  navigator.serial.addEventListener('connect', (event) => {
    const port = event.port || (typeof event.target?.getInfo === 'function' ? event.target : undefined);
    void reportSerialDeviceConnection(port);
    void refreshSerialDevices();
  });
  navigator.serial.addEventListener('disconnect', (event) => {
    const port = event.port || (typeof event.target?.getInfo === 'function' ? event.target : undefined);
    if (port) queueDeviceDisconnectNotice({ source: 'cdc', identity: serialPortNoticeIdentity(port) });
    void handleSerialPortDisconnect(port || event.target);
    void refreshSerialDevices();
  });
}


import('./space-scene.js?v=0.17.23').then(({ initSpaceScene }) => {
  initSpaceScene({ worldTabs, activateTab });
}).catch((error) => {
  console.error('3D scene failed to start:', error);
  const sceneStatus = document.querySelector('.status-pill');
  if (sceneStatus) sceneStatus.innerHTML = '<i></i> 3D SCENE ERROR';
});
refreshUsbDevices();
refreshSerialDevices();
updateStatusBar();
void scanConnectedMediaDeviceChanges(false, true);
void watchPreviouslyGrantedMidiAccess();
void scanPreviouslyConnectedDeviceNotices();
requestAnimationFrame(() => {
  showAudioScopeMode('trace');
  openAudioScopeWindow({ startup: true });
});
