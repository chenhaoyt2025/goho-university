const VERSION_TOKEN = String.raw`v?(\d+(?:\.\d+){1,3}(?:[-+][A-Za-z0-9][A-Za-z0-9.-]*)?)`;

export function isFirmwareEntryVisible(entry, adminMode = false) {
  const type = String(entry?.type || 'application').trim().toLowerCase();
  if (type === 'application-test') {
    return adminMode === true
      && entry?.adminOnly === true
      && String(entry?.status || '').toUpperCase() === 'TEST';
  }
  if (type !== 'application') return false;

  const isTest = String(entry?.status || '').trim().toUpperCase() === 'TEST';
  if (!adminMode && (entry?.adminOnly === true || isTest)) return false;
  return true;
}

export function displayFirmwareVersion(entry) {
  return String(entry?.version || '').trim();
}

export function displayFirmwareProductName(entry) {
  return String(entry?.name || '').trim() || '未命名模块';
}

export function parseCdcFirmwareVersionLine(line) {
  const text = String(line || '');
  let match = text.match(new RegExp(`^\\s*BOOT\\s+RELEASE\\s+${VERSION_TOKEN}(?:\\s+.*)?\\s*$`, 'i'));
  if (match) return { productLabel: '', version: match[1], isRelease: true };

  match = text.match(new RegExp(`^\\s*BOOT\\s+(.+?)\\s+${VERSION_TOKEN}(?:\\s+.*)?\\s*$`, 'i'));
  if (match) {
    const version = match[2];
    return { productLabel: match[1].replace(/^v/i, '').trim(), version, isRelease: /[-+]/.test(version) };
  }

  const release = text.match(new RegExp(`\\brelease\\s*=\\s*${VERSION_TOKEN}`, 'i'));
  if (release) return { productLabel: '', version: release[1], isRelease: true };

  const statusVersion = text.match(new RegExp(`\\bversion\\s*=\\s*${VERSION_TOKEN}`, 'i'));
  if (statusVersion) {
    const version = statusVersion[1];
    return { productLabel: '', version, isRelease: /[-+]/.test(version) };
  }
  return null;
}

export function extractFirmwareVersionFromLabels(labels = []) {
  const pattern = new RegExp(`(?:firmware|fw|version|ver)[\\s:=._-]*${VERSION_TOKEN}`, 'i');
  for (const label of labels) {
    const match = String(label || '').match(pattern);
    if (match) return match[1];
  }
  const bareVersionPattern = new RegExp(`(?:^|[\\s_-])${VERSION_TOKEN}(?=$|[^\\w.+-])`, 'i');
  for (const label of labels) {
    const match = String(label || '').match(bareVersionPattern);
    if (match) return match[1];
  }
  return '';
}

export function isExtendedFirmwareVersion(version) {
  return /\d+(?:\.\d+){1,3}[-+][A-Za-z0-9]/.test(String(version || ''));
}

export function preserveCdcReleaseVersion(previousVersion, incomingVersion, explicitRelease = false) {
  const previous = String(previousVersion || '').trim();
  const incoming = String(incomingVersion || '').trim();
  if (!explicitRelease && !isExtendedFirmwareVersion(incoming) && isExtendedFirmwareVersion(previous)
    && previous.split(/[-+]/, 1)[0] === incoming) return previous;
  return incoming;
}

export function selectRuntimeFirmwareVersion(cdcDetectedVersion, midiReportedVersion, detectedVersion) {
  const cdcVersion = String(cdcDetectedVersion || '').trim();
  return isExtendedFirmwareVersion(cdcVersion)
    ? cdcVersion
    : String(midiReportedVersion || detectedVersion || '').trim();
}

export async function verifyFirmwareIntegrity(entry, bytes, subtle = globalThis.crypto?.subtle) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const expectedSize = entry?.sizeBytes;
  const expectedHash = String(entry?.sha256 || '').trim();
  const requiresIntegrity = entry?.type === 'application-test' || entry?.adminOnly === true;
  const hasSize = expectedSize !== undefined && expectedSize !== null;
  const hasHash = expectedHash.length > 0;

  if (!hasSize && !hasHash) {
    if (requiresIntegrity) throw new Error('测试固件清单缺少文件长度或 SHA-256');
    return { verified: false };
  }
  if (!hasSize || !hasHash) throw new Error('固件清单必须同时提供文件长度和 SHA-256');
  const size = Number(expectedSize);
  if (!Number.isSafeInteger(size) || size < 0) throw new Error('固件清单的文件长度无效');
  if (data.byteLength !== size) throw new Error(`固件长度校验失败：清单 ${size} 字节，下载 ${data.byteLength} 字节`);
  if (!/^[a-f0-9]{64}$/i.test(expectedHash)) throw new Error('固件清单中的 SHA-256 格式无效');
  if (!subtle?.digest) throw new Error('当前安全上下文不支持 SHA-256 校验');

  const digest = new Uint8Array(await subtle.digest('SHA-256', data));
  const actualHash = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  if (actualHash.toLowerCase() !== expectedHash.toLowerCase()) throw new Error('固件 SHA-256 校验失败');
  return { verified: true, sizeBytes: size, sha256: actualHash };
}

// This is a ROM DFU image, never an application for the GOHO UPDATE disk.
const BENNU_DFU_COMBO = Object.freeze({
  id: 'bennu-b06-ram768-dfu-combo-test',
  name: 'GOHO Bennu DFU Combo (TEST)',
  version: '0.4.0-B06 + BL 1.1.0',
  bootloaderVersion: '1.1.0',
  buildDate: '2026-12-16',
  file: "https://raw.githubusercontent.com/chenhaoyt2025/GOHO-firmware/79091d566f8d9c62f748a02b5db7b4b636518e00/dfu/GOHO-BENNU-v0.4.0-B06-BL1.1.0-RAM768-DFU-COMBO-TEST.bin",
  format: 'bin',
  type: 'dfu-combo',
  adminOnly: true,
  status: 'TEST',
  flashAddress: '0x08000000',
  sizeBytes: 481976,
  sha256: '932eedcf92f3df486b47f49571261be857da3bf1fcfcd31c6333fe3617eed0c6',
});

export const GOHO_STANDALONE_DFU = Object.freeze({
  id: 'goho-ram768-bootloader-dfu-1.1.0',
  name: 'GOHO Bootloader',
  version: '1.1.0',
  bootloaderVersion: '1.1.0',
  file: 'https://raw.githubusercontent.com/chenhaoyt2025/GOHO-firmware/79091d566f8d9c62f748a02b5db7b4b636518e00/bootloaders/GOHO-BOOTLOADER-v1.1.0-TEST.bin',
  format: 'bin',
  type: 'bootloader',
  flashAddress: '0x08000000',
  sizeBytes: 131072,
  sha256: '8781a3307a10ee2fcd788eee4d75537431d2068001bfb8696c95bb8ca3e86223',
});

export function adminDfuComboEntries(adminMode) {
  return adminMode === true ? [BENNU_DFU_COMBO] : [];
}

export function validateBennuComboDfu(image, protocol, segments) {
  const flashStart = 0x08000000;
  const sectorSize = 0x20000;
  if (image.address !== flashStart || image.data.byteLength !== 481976 || protocol !== 0x02) {
    throw new Error('Bennu Combo 仅支持 STM32 ROM DFU，地址和镜像长度必须匹配');
  }
  for (let addr = flashStart; addr < flashStart + image.data.byteLength; addr += sectorSize) {
    const sector = segments.find((range) => range.start <= addr && range.end > addr);
    if (!sector?.erasable || sector.size !== sectorSize || (addr - sector.start) % sectorSize !== 0
      || sector.end < addr + sectorSize || addr + sectorSize > 0x081e0000) {
      throw new Error('Bennu Combo 的 Flash 扇区布局不匹配，已阻止擦除');
    }
  }
}
