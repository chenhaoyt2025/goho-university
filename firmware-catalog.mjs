const VERSION_TOKEN = String.raw`v?(\d+(?:\.\d+){1,3}(?:[-+][A-Za-z0-9][A-Za-z0-9.-]*)?)`;

export function isFirmwareEntryVisible(entry, adminMode = false) {
  const type = String(entry?.type || 'application').trim().toLowerCase();
  if (entry?.adminOnly === true && !adminMode) return false;
  if (type === 'application-test') {
    return adminMode === true
      && entry?.adminOnly === true
      && String(entry?.status || '').toUpperCase() === 'TEST';
  }
  return type === 'application';
}

export function displayFirmwareVersion(entry) {
  const displayVersion = String(entry?.displayVersion || '').trim();
  if (displayVersion) return displayVersion;
  const version = String(entry?.version || '').trim();
  const releaseLabel = String(entry?.releaseLabel || '').trim();
  if (version && releaseLabel && !version.endsWith(`-${releaseLabel}`)) return `${version}-${releaseLabel}`;
  return version || String(entry?.id || entry?.file || '').trim();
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
