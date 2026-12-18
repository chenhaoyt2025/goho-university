import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {
  adminDfuComboEntries,
  validateBennuComboDfu,
  displayFirmwareVersion,
  displayFirmwareProductName,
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

test('test and admin-only firmware is hidden from ordinary users', () => {
  assert.equal(isFirmwareEntryVisible(betaEntry, false), false);
  assert.equal(isFirmwareEntryVisible(betaEntry, true), true);
  assert.equal(isFirmwareEntryVisible({ ...betaEntry, adminOnly: false }, true), false);
  assert.equal(isFirmwareEntryVisible({ ...betaEntry, status: 'RELEASE' }, true), false);
  assert.equal(isFirmwareEntryVisible({ type: 'application', status: 'TEST' }, false), false);
  assert.equal(isFirmwareEntryVisible({ type: 'application', status: 'TEST' }, true), true);
  assert.equal(isFirmwareEntryVisible({ type: 'application', adminOnly: true, status: 'RELEASE' }, false), false);
  assert.equal(isFirmwareEntryVisible({ type: 'application', version: '0.4.0' }, false), true);
});

test('catalog labels use official product name and only the manifest version', () => {
  assert.equal(displayFirmwareProductName({ name: 'GOHO Bennu', id: 'tinyusb-shared-task-006' }), 'GOHO Bennu');
  assert.equal(displayFirmwareProductName({ id: 'tinyusb-shared-task-006' }), '未命名模块');
  assert.equal(displayFirmwareVersion({ ...betaEntry, version: '0.4.0B', displayVersion: '0.4.0B TinyUSB TEST TASK-006', releaseLabel: 'Shared' }), '0.4.0B');
  assert.equal(displayFirmwareVersion({ version: '0.3.5', releaseLabel: 'B01' }), '0.3.5');
  assert.equal(displayFirmwareVersion({ version: '0.3.5' }), '0.3.5');
  assert.equal(displayFirmwareVersion({ id: 'tinyusb-shared-task-006' }), '');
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

test('Bennu Combo is a dated admin-only ROM DFU choice, never a virtual-disk app', () => {
  assert.deepEqual(adminDfuComboEntries(false), []);
  assert.deepEqual(adminDfuComboEntries('true'), []);
  const [combo] = adminDfuComboEntries(true);
  assert.equal(combo.buildDate, '2026-12-16');
  assert.equal(combo.type, 'dfu-combo');
  assert.equal(combo.format, 'bin');
  assert.equal(combo.flashAddress, '0x08000000');
  assert.match(combo.file, /79091d566f8d9c62f748a02b5db7b4b636518e00\/dfu\/.+\.bin$/);
  assert.equal(isFirmwareEntryVisible(combo, true), false);
});

test('Bennu Combo flashing requires DfuSe and four exact erasable H743 sectors', () => {
  const image = { address: 0x08000000, data: new Uint8Array(481976) };
  const segment = { start: 0x08000000, end: 0x08200000, size: 0x20000, erasable: true };
  assert.doesNotThrow(() => validateBennuComboDfu(image, 2, [segment]));
  assert.throws(() => validateBennuComboDfu(image, 1, [segment]));
  assert.throws(() => validateBennuComboDfu(image, 2, []));
  assert.throws(() => validateBennuComboDfu(image, 2, [{ ...segment, erasable: false }]));
  assert.throws(() => validateBennuComboDfu(image, 2, [{ ...segment, size: 0x100000 }]));
  assert.throws(() => validateBennuComboDfu(image, 2, [{ ...segment, end: 0x08060000 }]));
  assert.throws(() => validateBennuComboDfu({ ...image, address: 0x081e0000 }, 2, [segment]));
});
