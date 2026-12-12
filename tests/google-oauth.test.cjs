const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createGoogleOAuth, parseGoogleOAuthClient, pkceChallenge } = require('../electron/main/google-oauth.cjs');

test('Desktop client parser rejects web clients and PKCE is deterministic', () => {
  const client = parseGoogleOAuthClient({ installed: {
    client_id: '123-test.apps.googleusercontent.com',
    client_secret: 'secret',
    project_id: 'vastra-test',
  } });
  assert.equal(client.clientId, '123-test.apps.googleusercontent.com');
  assert.equal(client.projectId, 'vastra-test');
  assert.throws(() => parseGoogleOAuthClient({ web: { client_id: client.clientId } }), /Desktop app/);
  assert.equal(pkceChallenge('abc'), 'ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0');
});

test('Desktop OAuth uses system browser, validates callback, and stores only encrypted state', async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vastra-google-oauth-'));
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(`sealed:${value}`),
    decryptString: (value) => String(value).startsWith('sealed:') ? String(value).slice(7) : '',
  };
  let openedUrl = '';
  const fetchImpl = async (url, options = {}) => {
    if (String(url).includes('/revoke')) return new Response('', { status: 200 });
    if (String(url).includes('/token')) {
      const body = new URLSearchParams(options.body);
      assert.equal(body.get('code'), 'mock-code');
      assert.ok(body.get('code_verifier'));
      assert.match(body.get('redirect_uri'), /^http:\/\/127\.0\.0\.1:\d+\/oauth2\/callback$/);
      return new Response(JSON.stringify({ access_token: 'access-secret', refresh_token: 'refresh-secret', expires_in: 3600, scope: 'openid email profile' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    assert.equal(options.headers.authorization, 'Bearer access-secret');
    return new Response(JSON.stringify({ sub: 'user-1', name: 'Vastra Tester', email: 'test@example.com', picture: 'https://example.com/avatar.png' }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const oauth = createGoogleOAuth({
    app: { getPath: () => temp }, safeStorage,
    dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
    shell: { openExternal: async (url) => { openedUrl = url; } },
    fetchImpl,
  });
  oauth.configureFromObject({ installed: { client_id: '123-test.apps.googleusercontent.com', client_secret: 'client-secret', project_id: 'vastra-test' } });
  const connection = oauth.connect();
  for (let i = 0; i < 100 && !openedUrl; i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  const authorization = new URL(openedUrl);
  assert.equal(authorization.hostname, 'accounts.google.com');
  assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authorization.searchParams.get('scope'), 'openid email profile');
  const callback = new URL(authorization.searchParams.get('redirect_uri'));
  callback.searchParams.set('code', 'mock-code');
  callback.searchParams.set('state', authorization.searchParams.get('state'));
  const callbackResponse = await fetch(callback);
  assert.equal(callbackResponse.status, 200);
  const result = await connection;
  assert.equal(result.ok, true);
  assert.equal(result.status.profile.email, 'test@example.com');
  const raw = fs.readFileSync(path.join(temp, 'google-oauth.secure.json'), 'utf8');
  assert.doesNotMatch(raw, /access-secret|refresh-secret|test@example\.com|client-secret/);
  assert.equal(oauth.status().connected, true);
  await oauth.disconnect();
  assert.equal(oauth.status().connected, false);
  fs.rmSync(temp, { recursive: true, force: true });
});

// --- Regression cover for the TOBEFIXED audit ---------------------------
// Builds a connected store directly so each test can drive one code path.
function connectedOAuth({ fetchImpl, accessTokenExpiresIn = 0, profile }) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vastra-google-verify-'));
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(`sealed:${value}`),
    decryptString: (value) => String(value).startsWith('sealed:') ? String(value).slice(7) : '',
  };
  const oauth = createGoogleOAuth({
    app: { getPath: () => temp }, safeStorage,
    dialog: {}, shell: {}, fetchImpl, log: () => {},
  });
  oauth.configureFromObject({ installed: { client_id: '123-test.apps.googleusercontent.com', client_secret: 'client-secret' } });
  const file = path.join(temp, 'google-oauth.secure.json');
  const read = () => JSON.parse(String(safeStorage.decryptString(Buffer.from(JSON.parse(fs.readFileSync(file, 'utf8')).encrypted, 'base64'))));
  const write = (blob) => fs.writeFileSync(file, JSON.stringify({ version: 1, encrypted: Buffer.from(`sealed:${JSON.stringify(blob)}`).toString('base64') }));
  const blob = read();
  blob.token = { accessToken: 'access-secret', refreshToken: 'refresh-secret', expiresAt: Date.now() + accessTokenExpiresIn };
  blob.profile = profile || { name: 'Vastra Tester', email: 'test@example.com', picture: '', sub: 'user-1' };
  write(blob);
  return { oauth, temp, read, write, cleanup: () => fs.rmSync(temp, { recursive: true, force: true }) };
}

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('a grant revoked at Google stops reporting as connected', async () => {
  const { oauth, read, cleanup } = connectedOAuth({
    fetchImpl: async (url) => {
      if (String(url).includes('/token')) return jsonResponse({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, 400);
      throw new Error(`unexpected request to ${url}`);
    },
  });
  assert.equal(oauth.status().connected, true);
  const status = await oauth.verify({ force: true });
  assert.equal(status.connected, false, 'a revoked refresh token must clear the connection');
  assert.equal(status.profile, null, 'the mirrored identity must be dropped too');
  assert.equal(read().token, null, 'the revoked token must not stay on disk');
  cleanup();
});

test('a revoked grant is also caught when Google rejects userinfo', async () => {
  // The access token can still be unexpired locally, so no refresh happens;
  // Google rejects the profile call with 401 instead.
  const { oauth, cleanup } = connectedOAuth({
    accessTokenExpiresIn: 3_600_000,
    fetchImpl: async (url) => {
      if (String(url).includes('userinfo')) return jsonResponse({ error: { code: 401, status: 'UNAUTHENTICATED' } }, 401);
      throw new Error(`unexpected request to ${url}`);
    },
  });
  const status = await oauth.verify({ force: true });
  assert.equal(status.connected, false);
  assert.equal(status.profile, null);
  cleanup();
});

test('a network failure never looks like a revoked account', async () => {
  const { oauth, read, cleanup } = connectedOAuth({
    fetchImpl: async () => { throw new Error('getaddrinfo ENOTFOUND oauth2.googleapis.com'); },
  });
  const status = await oauth.verify({ force: true });
  assert.equal(status.connected, true, 'being offline must not sign the user out');
  assert.equal(read().token.refreshToken, 'refresh-secret');
  cleanup();
});

test('verification is throttled between forced checks', async () => {
  let tokenCalls = 0;
  const { oauth, cleanup } = connectedOAuth({
    fetchImpl: async (url) => {
      if (String(url).includes('/token')) { tokenCalls += 1; return jsonResponse({ access_token: 'fresh', expires_in: 3600 }); }
      return jsonResponse({ sub: 'user-1', name: 'Vastra Tester', email: 'test@example.com' });
    },
  });
  await oauth.verify({ force: true });
  assert.equal(tokenCalls, 1);
  await oauth.verify();
  await oauth.verify();
  assert.equal(tokenCalls, 1, 'unforced checks inside the interval must not call Google again');
  cleanup();
});

test('the profile photo is cached locally and unsafe values are dropped', async () => {
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const { oauth, cleanup } = connectedOAuth({
    fetchImpl: async (url) => {
      if (String(url).includes('/token')) return jsonResponse({ access_token: 'fresh', expires_in: 3600 });
      if (String(url).includes('userinfo')) return jsonResponse({ sub: 'user-1', name: 'Vastra Tester', email: 'test@example.com', picture: 'https://lh3.googleusercontent.com/a/x' });
      return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
    },
  });
  const status = await oauth.verify({ force: true });
  assert.match(status.profile.picture, /^data:image\/png;base64,/, 'the photo must be cached so it renders offline');
  cleanup();

  // A non-https, non-data picture must never reach the renderer.
  const unsafe = connectedOAuth({
    fetchImpl: async () => { throw new Error('no network needed'); },
    profile: { name: 'X', email: 'x@example.com', picture: 'javascript:alert(1)', sub: 'user-2' },
  });
  assert.equal(unsafe.oauth.status().profile.picture, '');
  unsafe.cleanup();
});

test('disconnect admits when Google could not be reached to revoke', async () => {
  const offline = connectedOAuth({ fetchImpl: async () => { throw new Error('network down'); } });
  const failed = await offline.oauth.disconnect();
  assert.equal(failed.connected, false, 'the local copy is always cleared');
  assert.equal(failed.revoked, false);
  assert.match(failed.warning, /myaccount\.google\.com/, 'the user must be told to finish revoking');
  offline.cleanup();

  const online = connectedOAuth({ fetchImpl: async () => new Response('', { status: 200 }) });
  const clean = await online.oauth.disconnect();
  assert.equal(clean.revoked, true);
  assert.equal(clean.warning, '');
  online.cleanup();
});

test('state written by another process is not served from a stale cache', async () => {
  const { oauth, read, write, cleanup } = connectedOAuth({ fetchImpl: async () => { throw new Error('no network needed'); } });
  assert.equal(oauth.status().connected, true);
  // Simulate a second Vastra window disconnecting the account.
  const blob = read();
  blob.token = null;
  blob.profile = null;
  write(blob);
  assert.equal(oauth.status().connected, false, 'the in-memory copy must be retired when the file changes');
  cleanup();
});
