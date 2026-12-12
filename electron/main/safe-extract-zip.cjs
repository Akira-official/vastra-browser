'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const yauzl = require('yauzl');

const DEFAULT_MAX_FILE_BYTES = 128 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 512 * 1024 * 1024;
const DEFAULT_MAX_ENTRIES = 20000;

function safeRelativeName(fileName) {
  const raw = String(fileName || '').replace(/\\/g, '/');
  if (!raw || raw.includes('\0') || /^[a-z]:/i.test(raw) || raw.startsWith('/') || raw.startsWith('//')) {
    throw new Error('The ZIP contains an unsafe absolute file path.');
  }
  const normalized = path.posix.normalize(raw);
  if (normalized === '..' || normalized.startsWith('../')) throw new Error('The ZIP contains a path outside its extraction directory.');
  const parts = normalized.split('/').filter(Boolean);
  if (!parts.length || parts.some((part) => part === '..' || part.includes(':') || /[. ]$/.test(part))) {
    throw new Error('The ZIP contains a path that is unsafe on Windows.');
  }
  return { normalized: parts.join('/'), directory: raw.endsWith('/') };
}

function unixFileType(entry) {
  const mode = (entry.externalFileAttributes >>> 16) & 0xffff;
  return mode & 0o170000;
}

function openZip(zipPath) {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, decodeStrings: true, validateEntrySizes: true, strictFileNames: true }, (error, zip) => {
      if (error) reject(error);
      else resolve(zip);
    });
  });
}

function openEntryStream(zip, entry) {
  return new Promise((resolve, reject) => zip.openReadStream(entry, (error, stream) => error ? reject(error) : resolve(stream)));
}

async function safeExtractZip(zipPath, options = {}) {
  const root = path.resolve(String(options.dir || ''));
  if (!root) throw new Error('A ZIP extraction directory is required.');
  await fs.promises.mkdir(root, { recursive: true });
  const zip = await openZip(zipPath);
  const maxFileBytes = Math.max(1, Number(options.maxFileBytes || DEFAULT_MAX_FILE_BYTES));
  const maxTotalBytes = Math.max(maxFileBytes, Number(options.maxTotalBytes || DEFAULT_MAX_TOTAL_BYTES));
  const maxEntries = Math.max(1, Number(options.maxEntries || DEFAULT_MAX_ENTRIES));
  const destinations = new Set();
  let totalBytes = 0;
  let entryCount = 0;

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      try { zip.close(); } catch {}
      if (error) reject(error);
      else resolve({ entries: entryCount, bytes: totalBytes });
    };
    zip.once('error', finish);
    zip.once('end', () => finish());
    zip.on('entry', (entry) => {
      (async () => {
        entryCount += 1;
        if (entryCount > maxEntries) throw new Error(`The ZIP contains more than ${maxEntries} entries.`);
        options.onEntry?.(entry);
        const { normalized, directory } = safeRelativeName(entry.fileName);
        const destination = path.resolve(root, ...normalized.split('/'));
        if (destination === root || !destination.startsWith(root + path.sep)) throw new Error('The ZIP entry resolves outside its extraction directory.');
        const destinationKey = process.platform === 'win32' ? destination.toLowerCase() : destination;
        if (destinations.has(destinationKey)) throw new Error('The ZIP contains duplicate or ambiguous file paths.');
        destinations.add(destinationKey);

        const fileType = unixFileType(entry);
        if (fileType === 0o120000) throw new Error('The ZIP contains a symbolic link, which is not allowed.');
        if (fileType && fileType !== 0o040000 && fileType !== 0o100000) throw new Error('The ZIP contains an unsupported special file.');
        if (directory || fileType === 0o040000) {
          await fs.promises.mkdir(destination, { recursive: true });
          return;
        }

        const uncompressedSize = Number(entry.uncompressedSize || 0);
        if (!Number.isSafeInteger(uncompressedSize) || uncompressedSize < 0 || uncompressedSize > maxFileBytes) {
          throw new Error(`A ZIP entry exceeds the ${Math.round(maxFileBytes / 1024 / 1024)} MB per-file limit.`);
        }
        totalBytes += uncompressedSize;
        if (totalBytes > maxTotalBytes) throw new Error(`The ZIP exceeds the ${Math.round(maxTotalBytes / 1024 / 1024)} MB extraction limit.`);
        await fs.promises.mkdir(path.dirname(destination), { recursive: true });
        const stream = await openEntryStream(zip, entry);
        await pipeline(stream, fs.createWriteStream(destination, { flags: 'wx', mode: 0o600 }));
      })().then(() => {
        if (!settled) zip.readEntry();
      }, finish);
    });
    zip.readEntry();
  });
}

module.exports = safeExtractZip;
module.exports.safeRelativeName = safeRelativeName;
module.exports.unixFileType = unixFileType;

