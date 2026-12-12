'use strict';

const { randomUUID } = require('node:crypto');
const {
  buildStoreDownloadUrl,
  compareVersions,
  crxPublicKey,
  crxZipOffset,
  extensionIdFromPublicKey,
  parseStoreExtensionId,
  storeListingUrl,
} = require('./extensions-core.cjs');

const MAX_CRX_BYTES = 80 * 1024 * 1024;
const UPDATE_INTERVAL_MS = 24 * 60 * 60 * 1000;

function createExtensionsManager({ app, dialog, emit, extractZip, fs, getSession, log, net, path }) {
  const restoreErrors = new Map();

  function registryPath() { return path.join(app.getPath('userData'), 'vastra-extensions.json'); }
  function storeRoot() { return path.join(app.getPath('userData'), 'store-extensions'); }
  function readRegistry() {
    try {
      if (!fs.existsSync(registryPath())) return [];
      const parsed = JSON.parse(fs.readFileSync(registryPath(), 'utf8'));
      return Array.isArray(parsed)
        ? parsed.map((item) => typeof item === 'string' ? { path: item, source: 'unpacked' } : item).filter((item) => item?.path)
        : [];
    } catch (error) { log('read extension registry', error); return []; }
  }
  function writeRegistry(entries) {
    fs.mkdirSync(path.dirname(registryPath()), { recursive: true });
    fs.writeFileSync(registryPath(), JSON.stringify(entries, null, 2));
  }
  function api() {
    const ses = getSession();
    return ses ? (ses.extensions || ses) : null;
  }

  function registryEntryFor(id) { return readRegistry().find((item) => item.id === id || item.storeId === id); }
  function resolveManifestText(value, manifest, extensionPath) {
    const match = typeof value === 'string' ? value.match(/^__MSG_(.+)__$/) : null;
    if (!match || !manifest?.default_locale) return value;
    try {
      const messages = JSON.parse(fs.readFileSync(path.join(extensionPath, '_locales', manifest.default_locale, 'messages.json'), 'utf8'));
      return messages?.[match[1]]?.message || value;
    } catch { return value; }
  }
  function summary(extension, fallbackPath, entry = {}) {
    const manifest = extension?.manifest || {};
    const extensionPath = extension?.path || fallbackPath || entry.path || '';
    const permissions = [...new Set([...(manifest.permissions || []), ...(manifest.host_permissions || [])].filter((item) => typeof item === 'string'))];
    return {
      id: extension?.id || entry.id || null,
      name: resolveManifestText(extension?.name || manifest.name || path.basename(extensionPath), manifest, extensionPath),
      version: extension?.version || manifest.version || entry.version || '0.0.0',
      description: resolveManifestText(manifest.description || '', manifest, extensionPath),
      path: extensionPath,
      manifestVersion: manifest.manifest_version || null,
      permissions,
      source: entry.source || 'unpacked',
      storeId: entry.storeId || null,
      storeUrl: entry.storeUrl || null,
      lastCheckedAt: entry.lastCheckedAt || null,
      status: restoreErrors.has(extension?.id || entry.id) ? 'error' : 'ready',
      error: restoreErrors.get(extension?.id || entry.id) || null,
    };
  }

  async function loadUnpacked(extensionPath, persist = true, metadata = {}) {
    const resolved = path.resolve(extensionPath);
    if (!fs.existsSync(path.join(resolved, 'manifest.json'))) throw new Error('That folder does not contain a manifest.json file.');
    const extensions = api();
    if (!extensions?.loadExtension) throw new Error('Extensions are unavailable in this Electron build.');
    const extension = await extensions.loadExtension(resolved, { allowFileAccess: true });
    const current = { ...metadata, id: extension.id, path: resolved, source: metadata.source || 'unpacked' };
    const item = summary(extension, resolved, current);
    restoreErrors.delete(item.id);
    if (persist) {
      const entries = readRegistry().filter((entry) => entry.path !== resolved && entry.id !== item.id && entry.storeId !== current.storeId);
      entries.push({ ...current, version: item.version });
      writeRegistry(entries);
    }
    return item;
  }

  async function list() {
    const extensions = api();
    if (!extensions?.getAllExtensions) return [];
    const loaded = await Promise.resolve(extensions.getAllExtensions());
    const entries = readRegistry();
    const loadedIds = new Set((loaded || []).map((extension) => extension.id));
    const result = (loaded || []).map((extension) => {
      const entry = entries.find((item) => item.id === extension.id || item.path === extension.path) || {};
      return summary(extension, entry.path, entry);
    });
    for (const entry of entries) {
      if (!loadedIds.has(entry.id) && restoreErrors.has(entry.id)) result.push(summary(null, entry.path, entry));
    }
    return result;
  }

  async function removeTreeWithin(target, allowedRoot) {
    const resolved = path.resolve(target);
    const root = path.resolve(allowedRoot);
    if (resolved === root || !resolved.startsWith(root + path.sep)) throw new Error('Refused to remove a path outside the managed extension directory.');
    await fs.promises.rm(resolved, { recursive: true, force: true, maxRetries: 2 });
  }
  async function cleanupStaging(stagingRoot) {
    const tempRoot = path.resolve(app.getPath('temp'));
    const resolved = path.resolve(stagingRoot);
    if (!path.basename(resolved).startsWith('vastra-store-')) return;
    await removeTreeWithin(resolved, tempRoot).catch((error) => log('cleanup extension staging', error));
  }

  function isGoogleDownload(urlValue) {
    try {
      const host = new URL(urlValue).hostname;
      return host === 'google.com' || host.endsWith('.google.com') || host.endsWith('.googleusercontent.com') || host.endsWith('.gvt1.com');
    } catch { return false; }
  }
  async function downloadCrx(storeId) {
    const url = buildStoreDownloadUrl(storeId, process.versions.chrome);
    const response = await net.fetch(url, {
      redirect: 'follow',
      headers: { 'Cache-Control': 'no-cache', 'User-Agent': getSession()?.getUserAgent?.() || `Chrome/${process.versions.chrome}` },
    });
    if (!response.ok) throw new Error(`Chrome Web Store returned ${response.status}. The extension may be unavailable.`);
    if (!isGoogleDownload(response.url || url)) throw new Error('The Store download redirected to an unexpected host.');
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > MAX_CRX_BYTES) throw new Error('The extension package is larger than Vastra’s 80 MB safety limit.');
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_CRX_BYTES) throw new Error('The extension package is larger than Vastra’s 80 MB safety limit.');
    return buffer;
  }

  function validateZipEntry(entry) {
    const raw = String(entry.fileName || '').replace(/\\/g, '/');
    const normalized = path.posix.normalize(raw);
    if (path.posix.isAbsolute(normalized) || normalized === '..' || normalized.startsWith('../')) {
      throw new Error('The extension package contains an unsafe file path.');
    }
  }
  async function stageStoreExtension(storeId) {
    const stagingRoot = path.join(app.getPath('temp'), `vastra-store-${storeId}-${randomUUID()}`);
    const zipPath = path.join(stagingRoot, 'extension.zip');
    const unpackedPath = path.join(stagingRoot, 'unpacked');
    try {
      await fs.promises.mkdir(unpackedPath, { recursive: true });
      const crx = await downloadCrx(storeId);
      const offset = crxZipOffset(crx);
      const publicKey = crxPublicKey(crx);
      if (!publicKey) throw new Error('The Store package does not contain a usable signing key.');
      if (extensionIdFromPublicKey(publicKey) !== storeId) throw new Error('The Store package signing key does not match the requested extension ID.');
      await fs.promises.writeFile(zipPath, crx.subarray(offset));
      await extractZip(zipPath, { dir: unpackedPath, onEntry: validateZipEntry });
      const manifestPath = path.join(unpackedPath, 'manifest.json');
      if (!fs.existsSync(manifestPath)) throw new Error('The Store package does not contain a manifest.json file.');
      const manifest = JSON.parse(await fs.promises.readFile(manifestPath, 'utf8'));
      if (![2, 3].includes(manifest.manifest_version)) throw new Error('Only Manifest V2 and V3 extensions can be loaded.');
      if (!manifest.version || !manifest.name) throw new Error('The extension manifest is missing its name or version.');
      if (!manifest.key) {
        manifest.key = publicKey.toString('base64');
        await fs.promises.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
      }
      return { manifest, stagingRoot, unpackedPath };
    } catch (error) {
      await cleanupStaging(stagingRoot);
      throw error;
    }
  }

  async function installStaged(storeId, staged, existingEntry = null) {
    const idRoot = path.join(storeRoot(), storeId);
    const target = path.join(idRoot, staged.manifest.version);
    await fs.promises.mkdir(idRoot, { recursive: true });
    if (fs.existsSync(target)) await removeTreeWithin(target, storeRoot());
    await fs.promises.cp(staged.unpackedPath, target, { recursive: true, errorOnExist: true });

    const extensions = api();
    const oldPath = existingEntry?.path;
    try {
      if (existingEntry?.id && extensions?.removeExtension) await Promise.resolve(extensions.removeExtension(existingEntry.id));
      const item = await loadUnpacked(target, false, {
        source: 'chrome-web-store', storeId, storeUrl: storeListingUrl(storeId), lastCheckedAt: Date.now(),
      });
      if (item.id !== storeId) {
        if (extensions?.removeExtension) await Promise.resolve(extensions.removeExtension(item.id));
        throw new Error('The installed extension ID does not match the Chrome Web Store package.');
      }
      const entries = readRegistry().filter((entry) => entry.id !== item.id && entry.storeId !== storeId && entry.path !== target);
      entries.push({
        id: item.id, path: target, source: 'chrome-web-store', storeId,
        storeUrl: storeListingUrl(storeId), version: item.version, lastCheckedAt: Date.now(),
      });
      writeRegistry(entries);
      if (oldPath && oldPath !== target && path.resolve(oldPath).startsWith(path.resolve(storeRoot()) + path.sep)) {
        await removeTreeWithin(oldPath, storeRoot()).catch((error) => log('remove old extension version', error));
      }
      emit?.('extensions:changed', { type: existingEntry ? 'updated' : 'installed', extension: item });
      return item;
    } catch (error) {
      await removeTreeWithin(target, storeRoot()).catch(() => {});
      if (oldPath && fs.existsSync(oldPath)) {
        try { await loadUnpacked(oldPath, false, existingEntry); } catch (restoreError) { log('restore previous extension after failed update', restoreError); }
      }
      throw error;
    }
  }

  async function installFromStore(input, ownerWindow) {
    const storeId = parseStoreExtensionId(input);
    if (!storeId) return { ok: false, error: 'Paste a valid Chrome Web Store link or 32-character extension ID.' };
    let staged;
    try {
      staged = await stageStoreExtension(storeId);
      const manifest = staged.manifest;
      const permissions = [...new Set([...(manifest.permissions || []), ...(manifest.host_permissions || [])].filter((item) => typeof item === 'string'))];
      const name = resolveManifestText(manifest.name, manifest, staged.unpackedPath);
      const detail = permissions.length
        ? `Version ${manifest.version}\n\nRequested access:\n${permissions.slice(0, 14).map((item) => `• ${item}`).join('\n')}${permissions.length > 14 ? `\n• …and ${permissions.length - 14} more` : ''}`
        : `Version ${manifest.version}\n\nThis extension does not declare browser or website permissions.`;
      const confirmation = await dialog.showMessageBox(ownerWindow, {
        type: 'warning',
        title: 'Install Chrome extension',
        message: `Install ${name}?`,
        detail: `${detail}\n\nElectron supports a subset of Chrome extension APIs, so some features may not work.`,
        buttons: ['Cancel', 'Install extension'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (confirmation.response !== 1) return { ok: false, canceled: true };
      const existing = readRegistry().find((entry) => entry.storeId === storeId);
      const extension = await installStaged(storeId, staged, existing || null);
      return { ok: true, extension };
    } catch (error) {
      log('install Chrome Web Store extension', storeId, error);
      return { ok: false, error: error.message };
    } finally {
      if (staged?.stagingRoot) await cleanupStaging(staged.stagingRoot);
    }
  }

  async function updateStoreEntry(entry) {
    let staged;
    try {
      staged = await stageStoreExtension(entry.storeId);
      if (compareVersions(staged.manifest.version, entry.version) <= 0) {
        const entries = readRegistry().map((item) => item.storeId === entry.storeId ? { ...item, lastCheckedAt: Date.now() } : item);
        writeRegistry(entries);
        return { id: entry.id, status: 'current', version: entry.version };
      }
      const extension = await installStaged(entry.storeId, staged, entry);
      return { id: entry.id, status: 'updated', version: extension.version };
    } finally {
      if (staged?.stagingRoot) await cleanupStaging(staged.stagingRoot);
    }
  }
  async function updateAll({ force = true } = {}) {
    const entries = readRegistry().filter((entry) => entry.source === 'chrome-web-store' && entry.storeId);
    const results = [];
    for (const entry of entries) {
      if (!force && entry.lastCheckedAt && Date.now() - entry.lastCheckedAt < UPDATE_INTERVAL_MS) continue;
      try { results.push(await updateStoreEntry(entry)); }
      catch (error) { log('update Chrome Web Store extension', entry.storeId, error); results.push({ id: entry.id, status: 'failed', error: error.message }); }
    }
    return {
      checked: results.length,
      updated: results.filter((item) => item.status === 'updated').length,
      failed: results.filter((item) => item.status === 'failed').length,
      results,
    };
  }

  async function remove(id) {
    const extensions = api();
    const entry = registryEntryFor(id);
    if (!extensions?.removeExtension) return false;
    await Promise.resolve(extensions.removeExtension(id));
    writeRegistry(readRegistry().filter((item) => item.id !== id && item.storeId !== id));
    restoreErrors.delete(id);
    if (entry?.source === 'chrome-web-store' && entry.storeId) {
      const idRoot = path.join(storeRoot(), entry.storeId);
      if (fs.existsSync(idRoot)) await removeTreeWithin(idRoot, storeRoot());
    }
    emit?.('extensions:changed', { type: 'removed', id });
    return true;
  }

  async function reload(id) {
    const entry = readRegistry().find((e) => e.id === id);
    if (!entry) throw new Error('Extension not registered in registry.');
    const extensions = api();
    if (!extensions) throw new Error('Extensions API unavailable.');
    try {
      await Promise.resolve(extensions.removeExtension(id));
    } catch (e) {
      log('removeExtension failed during reload', e);
    }
    const item = await loadUnpacked(entry.path, true, entry);
    emit?.('extensions:changed', { type: 'reloaded', id });
    return item;
  }

  async function restore() {
    for (const entry of readRegistry()) {
      try { await loadUnpacked(entry.path, false, entry); }
      catch (error) { restoreErrors.set(entry.id, error.message); log('restore extension failed', entry.path, error); }
    }
  }
  function scheduleUpdates() {
    const timer = setTimeout(() => updateAll({ force: false }).catch((error) => log('scheduled extension update', error)), 15_000);
    timer.unref?.();
  }
  function showFolder(extensionPath) {
    if (!extensionPath) return false;
    return path.join(extensionPath, 'manifest.json');
  }

  return { installFromStore, list, loadUnpacked, reload, remove, restore, scheduleUpdates, showFolder, updateAll };
}

module.exports = { createExtensionsManager };
