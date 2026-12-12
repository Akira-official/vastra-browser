const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildStoreDownloadUrl,
  compareVersions,
  crxPublicKey,
  crxZipOffset,
  extensionIdFromPublicKey,
  parseStoreExtensionId,
  storeListingUrl,
} = require('../electron/main/extensions-core.cjs');

const id = 'abcdefghijklmnopabcdefghijklmnop';
const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);

test('parses raw IDs and both Chrome Web Store URL formats', () => {
  assert.equal(parseStoreExtensionId(id), id);
  assert.equal(parseStoreExtensionId(`https://chromewebstore.google.com/detail/example/${id}`), id);
  assert.equal(parseStoreExtensionId(`https://chrome.google.com/webstore/detail/example/${id}?hl=en`), id);
  assert.equal(parseStoreExtensionId('https://example.com/' + id), null);
  assert.equal(parseStoreExtensionId('not-an-extension'), null);
});

test('builds a Store update request scoped to a validated ID', () => {
  const url = new URL(buildStoreDownloadUrl(id, '130.0.6723.191'));
  assert.equal(url.hostname, 'clients2.google.com');
  assert.equal(url.searchParams.get('prodversion'), '130.0.6723.191');
  assert.match(url.searchParams.get('x'), new RegExp(`id=${id}`));
  assert.equal(storeListingUrl(id), `https://chromewebstore.google.com/detail/${id}`);
});

test('finds ZIP payloads in raw ZIP, CRX2, and CRX3 packages', () => {
  assert.equal(crxZipOffset(zip), 0);

  const crx2 = Buffer.alloc(16 + 3 + 2);
  crx2.write('Cr24'); crx2.writeUInt32LE(2, 4); crx2.writeUInt32LE(3, 8); crx2.writeUInt32LE(2, 12);
  assert.equal(crxZipOffset(Buffer.concat([crx2, zip])), 21);

  const crx3 = Buffer.alloc(12 + 5);
  crx3.write('Cr24'); crx3.writeUInt32LE(3, 4); crx3.writeUInt32LE(5, 8);
  assert.equal(crxZipOffset(Buffer.concat([crx3, zip])), 17);
});

test('extracts CRX signing keys and derives stable Chrome extension IDs', () => {
  const key = Buffer.from('test-public-key');
  const crx2Header = Buffer.alloc(16);
  crx2Header.write('Cr24'); crx2Header.writeUInt32LE(2, 4); crx2Header.writeUInt32LE(key.length, 8); crx2Header.writeUInt32LE(0, 12);
  const crx2 = Buffer.concat([crx2Header, key, zip]);
  assert.deepEqual(crxPublicKey(crx2), key);
  assert.match(extensionIdFromPublicKey(key), /^[a-p]{32}$/);

  const proof = Buffer.concat([Buffer.from([0x0a, key.length]), key]);
  const header = Buffer.concat([Buffer.from([0x12, proof.length]), proof]);
  const crx3Header = Buffer.alloc(12);
  crx3Header.write('Cr24'); crx3Header.writeUInt32LE(3, 4); crx3Header.writeUInt32LE(header.length, 8);
  const crx3 = Buffer.concat([crx3Header, header, zip]);
  assert.deepEqual(crxPublicKey(crx3), key);
});

test('rejects malformed CRX data', () => {
  assert.throws(() => crxZipOffset(Buffer.from('nope')), /valid CRX/);
  const bad = Buffer.alloc(12); bad.write('Cr24'); bad.writeUInt32LE(4, 4);
  assert.throws(() => crxZipOffset(bad), /Unsupported CRX version/);
});

test('compares dotted extension versions numerically', () => {
  assert.equal(compareVersions('2.10.0', '2.9.9'), 1);
  assert.equal(compareVersions('1.0', '1.0.0'), 0);
  assert.equal(compareVersions('3.0.1', '3.1'), -1);
});
