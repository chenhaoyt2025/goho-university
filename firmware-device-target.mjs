import { isSpotykachXRuntime } from './spotykach-x-device.mjs?v=2';

// Device routing is separate from image integrity and write authorization.
export const Target = Object.freeze({
  NONE: 'none',
  MULTIPLE: 'multiple',
  STM32: 'stm32-rom-dfu',
  GOHO: 'goho-bootloader',
  DAISY: 'daisy-bootloader-unconfirmed',
  SPOTYKACH: 'spotykach-bootloader-compatible',
  X_RUNTIME: 'spotykach-x-runtime',
});

export const FLASH_DEVICE_FILTERS = Object.freeze([
  { vendorId: 0x0483, productId: 0xdf11 }, // STM32 ROM and the shipped Spotykach V2 loader
  { vendorId: 0x0483, productId: 0xa360 }, // Daisy releases can use this other PID
  { vendorId: 0x0483, productId: 0x5740 }, // GOHO MSC and X runtime share this ID
]);

const stock = Object.freeze({
  id: 'spotykach-stock',
  label: 'Spotykach 原版 · v1.4.1',
  asset: Object.freeze({
    file: './assets/spotykach/spotykach_1.4.1.bin',
    sizeBytes: 223612, sha256: 'fc6e7c229c30c140ab844a22408aaef7ef2626d7adcf7decd5f544d4f05d3cf6',
  }),
  download: 'https://github.com/Synthux-Academy/Spotykach/releases/download/v1.4.1/spotykach_1.4.1.bin',
});

const exactX = Object.freeze({
  id: 'spotykach-x',
  label: 'Spotykach X',
  reason: '这次指定的 X 版本尚无核对一致的公开镜像。',
});

const sameText = (actual, expected) => String(actual || '').trim() === expected;

export function dfuModeInterfaces(device) {
  const result = [];
  for (const configuration of device?.configurations || []) {
    for (const intf of configuration.interfaces || []) {
      for (const alternate of intf.alternates || []) {
        if (alternate.interfaceClass === 0xfe && alternate.interfaceSubclass === 1 && alternate.interfaceProtocol === 2) {
          result.push({ configuration, intf, alternate });
        }
      }
    }
  }
  return result;
}

export function classifyFirmwareDevice(device) {
  if (device?.vendorId !== 0x0483) return Target.NONE;
  const { productId, manufacturerName, productName } = device;
  if (productId === 0x5740) {
    if (sameText(productName, 'GOHO bootloader')) return Target.GOHO;
    if (isSpotykachXRuntime(device)) return Target.X_RUNTIME;
  }
  if (!dfuModeInterfaces(device).length) return Target.NONE;
  if (productId === 0xdf11 && sameText(productName, 'DFU in FS Mode')) return Target.STM32;
  if ([0xdf11, 0xa360].includes(productId) && sameText(manufacturerName, 'Electrosmith')
    && sameText(productName, 'Daisy Bootloader')) return Target.DAISY;
  return Target.NONE;
}

export function sameFirmwareDevice(a, b) {
  if (!a || !b) return false;
  return a === b || Boolean(a.serialNumber && b.serialNumber && a.serialNumber === b.serialNumber
    && a.vendorId === b.vendorId && a.productId === b.productId
    && a.manufacturerName === b.manufacturerName && a.productName === b.productName);
}

export function selectFirmwareDevice(devices, explicitlySelected) {
  if (explicitlySelected && classifyFirmwareDevice(explicitlySelected) !== Target.NONE) {
    return { kind: classifyFirmwareDevice(explicitlySelected), device: explicitlySelected };
  }
  const options = Array.from(devices || []).map(device => ({ kind: classifyFirmwareDevice(device), device }))
    .filter(option => option.kind !== Target.NONE);
  return options.length === 1 ? options[0] : { kind: options.length ? Target.MULTIPLE : Target.NONE };
}

export function effectiveFirmwareTarget(kind, isConfirmedSpotykach) {
  // The official V2 binary has generic Daisy strings and shares VID/PID (and
  // the QSPI map is not an authenticated product ID). Only a board-owner
  // confirmation of the selected Daisy device can resolve this ambiguity.
  return kind === Target.DAISY && isConfirmedSpotykach === true ? Target.SPOTYKACH : kind;
}

export function permittedDfuEntries(target, admin, gohoEntries) {
  return admin === true && [Target.STM32, Target.GOHO].includes(target)
    ? Array.from(gohoEntries || []) : [];
}

const exactXHash = 'ce840d11fc58e34caaa7c93f30ae82fe5c06d5b3f34e69160c82a103bfb18f8b';

export function vettedSpotykachXAsset(entry) {
  if (!entry || entry.sha256 !== exactXHash || entry.sizeBytes !== 231732) return null;
  if (typeof entry.file !== 'string' || !/^spotykach-x\/[A-Za-z0-9][A-Za-z0-9_.-]{0,125}\.bin$/.test(entry.file)
    || entry.file.includes('..')) return null;
  const version = typeof entry.version === 'string' ? entry.version.trim() : '';
  if (!version || version.length > 48) return null;
  return Object.freeze({ file: entry.file, version, sha256: entry.sha256, sizeBytes: entry.sizeBytes });
}

function vettedSpotykachUsbAudioBeta(entry) {
  if (entry?.file !== 'spotykach-x/usb-audio-beta/Spotykach-X-USB-Audio-DUPLEX03-beta.bin' ||
      entry?.sha256 !== '81e925635032a58eaa58b1ea0180de5403482a897a0b30c96e3f0ae8fac6ae32' ||
      entry?.sizeBytes !== 238796 || entry?.version !== 'DUPLEX03-beta') return null;
  return Object.freeze({ file: entry.file, version: entry.version, sha256: entry.sha256, sizeBytes: entry.sizeBytes });
}

export function spotykachEntries(target, xAsset, betaAsset) {
  if (target === Target.X_RUNTIME) return [exactX];
  if (target !== Target.SPOTYKACH) return [];
  const asset = vettedSpotykachXAsset(xAsset);
  const beta = vettedSpotykachUsbAudioBeta(betaAsset);
  const entries = [stock, asset ? { ...exactX, asset, label: 'Spotykach X · ' + asset.version } : exactX];
  if (beta) entries.push({ id: 'spotykach-x-usb-audio-beta', label: 'Spotykach X USB Audio · Beta (DUPLEX03)', asset: beta });
  return entries;
}

export function mayWriteGohoDfu(device, { target, boardConfirmed, admin, source } = {}) {
  return admin === true && boardConfirmed === true && target === Target.STM32
    && classifyFirmwareDevice(device) === Target.STM32
    && (source?.type === 'bootloader' || source?.type === 'dfu-combo');
}

export function validateStandaloneGohoBootloaderDfu(image, protocol, segments) {
  const base = 0x08000000;
  const sector = 0x20000;
  if (protocol !== 0x02 || image?.address !== base || !image.data || image.data.byteLength < 8
    || image.data.byteLength > sector) {
    throw new Error('独立 GOHO Bootloader 必须只占 STM32 ROM DFU 的第一扇区。');
  }
  if (!segments.some(part => part.start === base && part.end >= base + sector
    && part.size === sector && part.erasable)) {
    throw new Error('未确认 STM32 内部 Flash 的第一扇区，已阻止擦除。');
  }
  const bytes = image.data;
  const vectors = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const reset = vectors.getUint32(4, true);
  if (!(reset & 1) || reset < base || reset >= base + sector) {
    throw new Error('此文件的启动向量不是独立 GOHO Bootloader，已阻止擦除。');
  }
}
