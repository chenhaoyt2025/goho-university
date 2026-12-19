import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Target, classifyFirmwareDevice, dfuModeInterfaces, effectiveFirmwareTarget, mayWriteGohoDfu,
  permittedDfuEntries, sameFirmwareDevice, selectFirmwareDevice, spotykachEntries,
  validateStandaloneGohoBootloaderDfu, vettedSpotykachXAsset,
} from '../firmware-device-target.mjs';
import { GOHO_STANDALONE_DFU, adminDfuComboEntries } from '../firmware-catalog.mjs';

const configure = (interfaceName, interfaceProtocol = 2) => [{
  configurationValue: 1,
  interfaces: [{ interfaceNumber: 0, alternates: [{
    alternateSetting: 0, interfaceClass: 0xfe, interfaceSubclass: 1, interfaceProtocol, interfaceName,
  }] }],
}];
const internal = '@Internal Flash /0x08000000/16*128Kg';
const daisyFlash = '@Flash /0x90000000/64*4Kg/0x90040000/60*64Kg/0x90400000/60*64Kg';
const rom = {
  vendorId: 0x0483, productId: 0xdf11, manufacturerName: 'STMicroelectronics',
  productName: 'DFU in FS Mode', configurations: configure(internal),
};
const goho = { vendorId: 0x0483, productId: 0x5740, productName: 'GOHO bootloader' };
const synthuxX = {
  vendorId: 0x0483, productId: 0x5740, manufacturerName: 'Synthux', productName: 'SpotykachX',
};
const officialSpotykachDescriptor = {
  vendorId: 0x0483, productId: 0xdf11, manufacturerName: 'Electrosmith',
  productName: 'Daisy Bootloader', deviceVersionMajor: 2, configurations: configure(daisyFlash),
};

const gohoEntries = [GOHO_STANDALONE_DFU, ...adminDfuComboEntries(true)];

test('same VID/PID routes ROM and Daisy separately; version is not identity', () => {
  assert.equal(classifyFirmwareDevice(rom), Target.STM32);
  assert.equal(classifyFirmwareDevice(officialSpotykachDescriptor), Target.DAISY);
  assert.equal(classifyFirmwareDevice({ ...rom, productName: 'STM32 Generic' }), Target.NONE);
  assert.equal(classifyFirmwareDevice({ ...rom, configurations: configure(internal, 1) }), Target.NONE);
  assert.equal(classifyFirmwareDevice({ ...officialSpotykachDescriptor, productId: 0xa360 }), Target.DAISY);
  assert.equal(classifyFirmwareDevice({ ...officialSpotykachDescriptor, manufacturerName: 'Unknown' }), Target.NONE);
});

test('shared 0483:5740 only classifies branded products; no generic identification', () => {
  assert.equal(classifyFirmwareDevice(goho), Target.GOHO);
  assert.equal(classifyFirmwareDevice(synthuxX), Target.X_RUNTIME);
  assert.equal(classifyFirmwareDevice({ ...synthuxX, manufacturerName: 'other' }), Target.NONE);
  assert.equal(classifyFirmwareDevice({ ...goho, productName: 'GOHO Bennu' }), Target.NONE);
  assert.equal(classifyFirmwareDevice({ ...goho, productName: 'Daisy Seed External' }), Target.NONE);
});

test('protocol-2 alternates are mandatory for either DFU boot route', () => {
  assert.equal(dfuModeInterfaces(rom)[0].alternate.interfaceName, internal);
  assert.deepEqual(dfuModeInterfaces({ configurations: configure(internal, 1) }), []);
  assert.deepEqual(dfuModeInterfaces(null), []);
});

test('multiple compatible devices require one explicitly selected USBDevice', () => {
  assert.deepEqual(selectFirmwareDevice([rom, goho]), { kind: Target.MULTIPLE });
  assert.deepEqual(selectFirmwareDevice([rom, goho], goho), { kind: Target.GOHO, device: goho });
  assert.deepEqual(selectFirmwareDevice([]), { kind: Target.NONE });
  assert.deepEqual(selectFirmwareDevice([goho, { vendorId: 0 }]), { kind: Target.GOHO, device: goho });
});

test('a same-name replacement cannot inherit confirmation if no serial identifies it', () => {
  assert.equal(sameFirmwareDevice(rom, { ...rom }), false);
  assert.equal(sameFirmwareDevice(rom, rom), true);
  assert.equal(sameFirmwareDevice({ ...rom, serialNumber: 's' }, { ...rom, serialNumber: 's' }), true);
  assert.equal(sameFirmwareDevice({ ...rom, serialNumber: 's' }, { ...rom, serialNumber: 'other' }), false);
  assert.equal(sameFirmwareDevice({ ...rom, serialNumber: 's' }, { ...officialSpotykachDescriptor, serialNumber: 's' }), false);
});

test('GOHO entries only exist for admin on GOHO or ROM; no GOHO entries on Daisy/X', () => {
  assert.deepEqual(permittedDfuEntries(Target.STM32, true, gohoEntries).map(i => i.type), ['bootloader', 'dfu-combo']);
  assert.equal(permittedDfuEntries(Target.GOHO, true, gohoEntries).length, 2);
  assert.deepEqual(permittedDfuEntries(Target.STM32, false, gohoEntries), []);
  for (const target of [Target.MULTIPLE, Target.NONE, Target.DAISY, Target.SPOTYKACH, Target.X_RUNTIME]) {
    assert.deepEqual(permittedDfuEntries(target, true, gohoEntries), []);
  }
});

test('generic Daisy requires explicit confirmation, then only the stock and X firmware choices exist', () => {
  const target = classifyFirmwareDevice(officialSpotykachDescriptor);
  assert.equal(effectiveFirmwareTarget(target, false), Target.DAISY);
  assert.deepEqual(spotykachEntries(target), []);
  const confirmed = effectiveFirmwareTarget(target, true);
  assert.equal(confirmed, Target.SPOTYKACH);
  const [stock, x] = spotykachEntries(confirmed);
  assert.equal(stock.id, 'spotykach-stock');
  assert.match(stock.download, /Synthux-Academy\/Spotykach.*\/v1\.4\.1\//);
  assert.equal(x.id, 'spotykach-x');
  assert.equal(x.asset, undefined);
  assert.equal(spotykachEntries(confirmed).length, 2);
  assert.equal(effectiveFirmwareTarget(Target.STM32, true), Target.STM32);
});

test('X catalog remains disabled unless the manifest pins the precise checked release', () => {
  const entry = {
    file: 'spotykach-x/SpotykachX-goho-tested.bin',
    version: '2026-09-03',
    sizeBytes: 231732,
    sha256: 'ce840d11fc58e34caaa7c93f30ae82fe5c06d5b3f34e69160c82a103bfb18f8b',
  };
  assert.deepEqual(vettedSpotykachXAsset(entry), entry);
  assert.equal(spotykachEntries(Target.SPOTYKACH, entry)[1].asset.sha256, entry.sha256);
  assert.equal(spotykachEntries(Target.X_RUNTIME, entry)[0].asset, undefined);
  for (const file of ['../oracle.bin', 'spotykach-x/../oracle.bin', '/spotykach-x/name.bin', 'https://t.test/x.bin', 'spotykach-x/x.hex']) {
    assert.equal(vettedSpotykachXAsset({ ...entry, file }), null);
  }
  assert.equal(vettedSpotykachXAsset({ ...entry, sha256: '614763466312826f3e46ea3f24211f5c37ca36aac52de8d0af7a319a08186ffb' }), null);
  assert.equal(vettedSpotykachXAsset({ ...entry, sizeBytes: 512 * 1024 }), null);
  assert.equal(vettedSpotykachXAsset({ ...entry, version: '' }), null);
});

test('only confirmed STM32 ROM can dispatch GOHO write; neither MSC nor Daisy can', () => {
  const writable = { target: Target.STM32, boardConfirmed: true, admin: true, source: { type: 'bootloader' } };
  assert.equal(mayWriteGohoDfu(rom, writable), true);
  assert.equal(mayWriteGohoDfu(rom, { ...writable, source: { type: 'dfu-combo' } }), true);
  for (const source of [undefined, { type: 'application' }, { type: 'spotykach-application' }]) {
    assert.equal(mayWriteGohoDfu(rom, { ...writable, source }), false);
  }
  assert.equal(mayWriteGohoDfu(rom, { ...writable, boardConfirmed: false }), false);
  assert.equal(mayWriteGohoDfu(rom, { ...writable, admin: false }), false);
  assert.equal(mayWriteGohoDfu(goho, { ...writable, target: Target.GOHO }), false);
  assert.equal(mayWriteGohoDfu(officialSpotykachDescriptor, { ...writable, target: Target.SPOTYKACH }), false);
  assert.equal(mayWriteGohoDfu(officialSpotykachDescriptor, writable), false);
});

test('standalone loader checks protocol, first exact erasable sector, range and Thumb reset vector', () => {
  const base = 0x08000000;
  const data = new Uint8Array(131072);
  const vectors = new DataView(data.buffer);
  vectors.setUint32(4, base + 0x199, true);
  const image = { address: base, data };
  const segments = [{ start: base, end: 0x08200000, size: 0x20000, erasable: true }];
  assert.doesNotThrow(() => validateStandaloneGohoBootloaderDfu(image, 2, segments));
  assert.throws(() => validateStandaloneGohoBootloaderDfu(image, 1, segments));
  assert.throws(() => validateStandaloneGohoBootloaderDfu(image, 2, []));
  assert.throws(() => validateStandaloneGohoBootloaderDfu(image, 2, [{ ...segments[0], erasable: false }]));
  assert.throws(() => validateStandaloneGohoBootloaderDfu(image, 2, [{ ...segments[0], size: 0x10000 }]));
  assert.throws(() => validateStandaloneGohoBootloaderDfu({ ...image, address: base + 0x20000 }, 2, segments));
  assert.throws(() => validateStandaloneGohoBootloaderDfu({ ...image, data: new Uint8Array(481976) }, 2, segments));
  vectors.setUint32(4, 0x08020199, true);
  assert.throws(() => validateStandaloneGohoBootloaderDfu(image, 2, segments));
});

test('only the pinned, published USB Audio Beta adds a third distinct Spotykach application', () => {
  const beta = {
    file: 'spotykach-x/usb-audio-beta/Spotykach-X-USB-Audio-DUPLEX03-beta.bin',
    sha256: '81e925635032a58eaa58b1ea0180de5403482a897a0b30c96e3f0ae8fac6ae32',
    sizeBytes: 238796, version: 'DUPLEX03-beta',
  };
  assert.deepEqual(spotykachEntries(Target.SPOTYKACH, null, beta).map(e => e.id),
    ['spotykach-stock', 'spotykach-x', 'spotykach-x-usb-audio-beta']);
  assert.match(spotykachEntries(Target.SPOTYKACH, null, beta)[2].label, /USB Audio · Beta/);
  assert.deepEqual(spotykachEntries(Target.DAISY, null, beta), []);
  assert.deepEqual(spotykachEntries(Target.STM32, null, beta), []);
  assert.equal(spotykachEntries(Target.SPOTYKACH, null, { ...beta, sizeBytes: 238800 }).length, 2);
  assert.equal(spotykachEntries(Target.SPOTYKACH, null, { ...beta, sha256: '0'.repeat(64) }).length, 2);
  assert.equal(spotykachEntries(Target.SPOTYKACH, null, { ...beta, file: '../wrong.bin' }).length, 2);
});
