'use strict';

const CRX_MAGIC = Buffer.from('Cr24');
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const STORE_ID = /^[a-p]{32}$/;
const { createHash } = require('node:crypto');

function parseStoreExtensionId(input) {
  const value = String(input || '').trim().toLowerCase();
  if (STORE_ID.test(value)) return value;
  try {
    const url = new URL(value);
    const allowed = url.hostname === 'chromewebstore.google.com' || url.hostname === 'chrome.google.com';
    if (!allowed) return null;
    const match = url.pathname.match(/(?:^|\/)([a-p]{32})(?:\/|$)/);
    return match?.[1] || null;
  } catch { return null; }
}

function buildStoreDownloadUrl(id, chromeVersion) {
  if (!STORE_ID.test(id)) throw new Error('Invalid Chrome Web Store extension ID.');
  const version = String(chromeVersion || '130.0.0.0').replace(/[^0-9.]/g, '') || '130.0.0.0';
  const params = new URLSearchParams({
    response: 'redirect',
    prodversion: version,
    acceptformat: 'crx2,crx3',
    x: `id=${id}&installsource=ondemand&uc`,
  });
  return `https://clients2.google.com/service/update2/crx?${params.toString()}`;
}

function crxZipOffset(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) throw new Error('Extension package is empty or truncated.');
  if (buffer.subarray(0, 4).equals(ZIP_MAGIC)) return 0;
  if (!buffer.subarray(0, 4).equals(CRX_MAGIC) || buffer.length < 12) throw new Error('The download is not a valid CRX package.');

  const version = buffer.readUInt32LE(4);
  let offset;
  if (version === 2) {
    if (buffer.length < 16) throw new Error('The CRX2 header is truncated.');
    offset = 16 + buffer.readUInt32LE(8) + buffer.readUInt32LE(12);
  } else if (version === 3) {
    offset = 12 + buffer.readUInt32LE(8);
  } else {
    throw new Error(`Unsupported CRX version ${version}.`);
  }
  if (offset < 0 || offset + 4 > buffer.length || !buffer.subarray(offset, offset + 4).equals(ZIP_MAGIC)) {
    throw new Error('The CRX package does not contain a valid ZIP payload.');
  }
  return offset;
}

function readVarint(buffer, start) {
  let value = 0;
  let shift = 0;
  let offset = start;
  while (offset < buffer.length && shift < 35) {
    const byte = buffer[offset];
    value |= (byte & 0x7f) << shift;
    offset += 1;
    if ((byte & 0x80) === 0) return { value: value >>> 0, offset };
    shift += 7;
  }
  throw new Error('The CRX protobuf header is malformed.');
}

function protobufLengthFields(buffer) {
  const fields = [];
  let offset = 0;
  while (offset < buffer.length) {
    const tag = readVarint(buffer, offset);
    offset = tag.offset;
    const fieldNumber = tag.value >>> 3;
    const wireType = tag.value & 7;
    if (wireType === 2) {
      const length = readVarint(buffer, offset);
      offset = length.offset;
      const end = offset + length.value;
      if (end > buffer.length) throw new Error('The CRX protobuf field is truncated.');
      fields.push({ fieldNumber, bytes: buffer.subarray(offset, end) });
      offset = end;
    } else if (wireType === 0) {
      offset = readVarint(buffer, offset).offset;
    } else if (wireType === 1) offset += 8;
    else if (wireType === 5) offset += 4;
    else throw new Error('The CRX protobuf uses an unsupported wire type.');
    if (offset > buffer.length) throw new Error('The CRX protobuf header is truncated.');
  }
  return fields;
}

function crxPublicKey(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12 || !buffer.subarray(0, 4).equals(CRX_MAGIC)) return null;
  const version = buffer.readUInt32LE(4);
  if (version === 2) {
    if (buffer.length < 16) return null;
    const keyLength = buffer.readUInt32LE(8);
    return keyLength && 16 + keyLength <= buffer.length ? buffer.subarray(16, 16 + keyLength) : null;
  }
  if (version !== 3) return null;
  const headerLength = buffer.readUInt32LE(8);
  if (!headerLength || 12 + headerLength > buffer.length) return null;
  const fields = protobufLengthFields(buffer.subarray(12, 12 + headerLength));
  const proof = fields.find((field) => field.fieldNumber === 2) || fields.find((field) => field.fieldNumber === 3);
  if (!proof) return null;
  const publicKey = protobufLengthFields(proof.bytes).find((field) => field.fieldNumber === 1);
  return publicKey?.bytes || null;
}

function extensionIdFromPublicKey(publicKey) {
  if (!Buffer.isBuffer(publicKey) || publicKey.length === 0) return null;
  const bytes = createHash('sha256').update(publicKey).digest().subarray(0, 16);
  let id = '';
  for (const byte of bytes) id += String.fromCharCode(97 + (byte >>> 4), 97 + (byte & 0x0f));
  return id;
}

function compareVersions(left, right) {
  const a = String(left || '0').split('.').map((part) => Number.parseInt(part, 10) || 0);
  const b = String(right || '0').split('.').map((part) => Number.parseInt(part, 10) || 0);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    if ((a[index] || 0) > (b[index] || 0)) return 1;
    if ((a[index] || 0) < (b[index] || 0)) return -1;
  }
  return 0;
}

function storeListingUrl(id) {
  if (!STORE_ID.test(id)) return null;
  return `https://chromewebstore.google.com/detail/${id}`;
}

module.exports = {
  buildStoreDownloadUrl,
  compareVersions,
  crxPublicKey,
  crxZipOffset,
  extensionIdFromPublicKey,
  parseStoreExtensionId,
  storeListingUrl,
};
