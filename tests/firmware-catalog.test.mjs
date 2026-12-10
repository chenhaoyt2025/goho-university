import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {
  displayFirmwareVersion,
  extractFirmwareVersionFromLabels,
  isExtendedFirmwareVersion,
  isFirmwareEntryVisible,
  parseCdcFirmwareVersionLine,
  preserveCdcReleaseVersion,
  selectRuntimeFirmwareVersion,
  verifyFirmwareIntegrity,
} from '../firmware-catalog.mjs';

const betaEntry = {
  type: 'application-test',
  adminOnly: true,
  status: 'TEST',
  version: '0.3.5',
  displayVersion: '0.3.5-B01',
  releaseLabel: 'B01',
  default: false,
  recommended: false,
};

test('application-test entries are visible only in admin mode with the required flags', () => {
  assert.equal(isFirmwareEntryVisible(betaEntry, false), false);
  assert.equal(isFirmwareEntryVisible(betaEntry, true), true);
  assert.equal(isFirmwareEntryVisible({ ...betaEntry, adminOnly: false }, true), false);
  assert.equal(isFirmwareEntryVisible({ ...betaEntry, status: 'RELEASE' }, true), false);
  // Existing application records remain compatible; application-test is the
  // explicit admin-only manifest type for firmware test candidates.
  assert.equal(isFirmwareEntryVisible({ type: 'application', status: 'TEST' }, false), true);
});

test('displayVersion is preserved verbatim and releaseLabel is a fallback', () => {
  assert.equal(displayFirmwareVersion(betaEntry), '0.3.5-B01');
  assert.equal(displayFirmwareVersion({ version: '0.3.5', releaseLabel: 'B01' }), '0.3.5-B01');
  assert.equal(displayFirmwareVersion({ version: '0.3.5' }), '0.3.5');
  assert.equal(betaEntry.default, false);
  assert.equal(betaEntry.recommended, false);
});

test('CDC version parser supports numeric and full release records', () => {
  assert.deepEqual(parseCdcFirmwareVersionLine('OK version=0.3.5 CDC=1 Audio=1 USB=1 release=0.3.5-B01'), {
    productLabel: '', version: '0.3.5-B01', isRelease: true,
  });
  assert.equal(parseCdcFirmwareVersionLine('OK version=0.3.5 CDC=1 Audio=1 USB=1').version, '0.3.5');
  assert.equal(parseCdcFirmwareVersionLine('TRACEINFO|version=0.3.5-B01|samples=128').version, '0.3.5-B01');
  assert.equal(parseCdcFirmwareVersionLine('BOOT RELEASE 0.3.5-B01').version, '0.3.5-B01');
  assert.deepEqual(parseCdcFirmwareVersionLine('BOOT GOHO v0.3.5'), {
    productLabel: 'GOHO', version: '0.3.5', isRelease: false,
  });
  assert.equal(parseCdcFirmwareVersionLine('BOOT GOHO v0.3.5 build 42').version, '0.3.5');
  assert.equal(parseCdcFirmwareVersionLine('BOOT GOHO v0.3.5-B01 build 42').version, '0.3.5-B01');
  assert.equal(extractFirmwareVersionFromLabels(['__GOHO_RUNTIME_VERSION__ GOHO Bennu ver:0.3.5-B01']), '0.3.5-B01');
  assert.equal(extractFirmwareVersionFromLabels(['GOHO Bennu v0.3.5']), '0.3.5');
  assert.equal(isExtendedFirmwareVersion('0.3.5-B01'), true);
  assert.equal(isExtendedFirmwareVersion('0.3.5'), false);
  assert.equal(preserveCdcReleaseVersion('0.3.5-B01', '0.3.5'), '0.3.5-B01');
  assert.equal(preserveCdcReleaseVersion('0.3.5-B01', '0.3.5', true), '0.3.5');
  assert.equal(selectRuntimeFirmwareVersion('0.3.5-B01', '0.3.5', '0.3.5'), '0.3.5-B01');
  assert.equal(selectRuntimeFirmwareVersion('0.3.5', '0.3.4', '0.3.5'), '0.3.4');
});

test('download verification checks byte length and SHA-256', async () => {
  const data = new TextEncoder().encode('GOHO firmware test fixture');
  const digest = new Uint8Array(await webcrypto.subtle.digest('SHA-256', data));
  const sha256 = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const entry = { ...betaEntry, sizeBytes: data.byteLength, sha256 };
  const result = await verifyFirmwareIntegrity(entry, data, webcrypto.subtle);
  assert.equal(result.verified, true);
  assert.equal(result.sizeBytes, data.byteLength);
  await assert.rejects(() => verifyFirmwareIntegrity({ ...entry, sizeBytes: data.byteLength + 1 }, data, webcrypto.subtle), /长度校验失败/);
  await assert.rejects(() => verifyFirmwareIntegrity({ ...entry, sha256: '0'.repeat(64) }, data, webcrypto.subtle), /SHA-256 校验失败/);
  await assert.rejects(() => verifyFirmwareIntegrity({ ...betaEntry, sizeBytes: data.byteLength }, data, webcrypto.subtle), /必须同时提供文件长度和 SHA-256/);
});
