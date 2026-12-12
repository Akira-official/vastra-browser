'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const safeExtractZip = require('../electron/main/safe-extract-zip.cjs');

test('safe ZIP paths accept normal extension files', () => {
  assert.deepEqual(safeExtractZip.safeRelativeName('folder/manifest.json'), { normalized: 'folder/manifest.json', directory: false });
  assert.deepEqual(safeExtractZip.safeRelativeName('icons/'), { normalized: 'icons', directory: true });
});

test('safe ZIP paths reject traversal, absolute, drive, ADS, and ambiguous Windows names', () => {
  for (const unsafe of ['../escape.txt', '/absolute.txt', 'C:/escape.txt', 'folder/file.txt:evil', 'folder/name.']) {
    assert.throws(() => safeExtractZip.safeRelativeName(unsafe), /unsafe|outside/i, unsafe);
  }
});

test('safe ZIP extraction rejects Unix symbolic links', () => {
  const symlink = { externalFileAttributes: (0o120777 << 16) >>> 0 };
  const regular = { externalFileAttributes: (0o100644 << 16) >>> 0 };
  assert.equal(safeExtractZip.unixFileType(symlink), 0o120000);
  assert.equal(safeExtractZip.unixFileType(regular), 0o100000);
});
