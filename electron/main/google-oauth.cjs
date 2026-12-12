'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const REVOCATION_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';
const DEFAULT_SCOPES = Object.freeze(['openid', 'email', 'profile']);
const CALLBACK_PATH = '/oauth2/callback';
const FLOW_TIMEOUT_MS = 3 * 60 * 1000;
// Google answers these when the user revoked Vastra, deleted the OAuth client,
// or the refresh token expired. Any of them means "no longer connected".
const REVOKED_ERROR_CODES = Object.freeze(['invalid_grant', 'invalid_client', 'unauthorized_client', 'invalid_token']);
// The profile photo is cached locally so the menu renders offline and does not
// ping Google on every paint.
const AVATAR_MAX_BYTES = 256 * 1024;
const AVATAR_TYPES = Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
// Floor between live token checks, so focusing the window does not hammer
// Google's token endpoint.
const VERIFY_MIN_INTERVAL_MS = 5 * 60 * 1000;
const SECURE_STORAGE_MESSAGE = 'Windows secure storage (DPAPI) is unavailable, so Vastra will not keep Google credentials on this device. Sign in to Windows with a normal user account, or check that the Credential Manager service is running, then try again.';

function base64Url(value) {
  return Buffer.from(value).toString('base64url');
}

function pkceChallenge(verifier) {
  return base64Url(crypto.createHash('sha256').update(String(verifier)).digest());
}

function parseGoogleOAuthClient(value) {
  const root = typeof value === 'string' ? JSON.parse(value) : value;
  const source = root?.installed || root?.desktop || null;
  const clientId = String(source?.client_id || '').trim();
  const clientSecret = String(source?.client_secret || '').trim();
  if (!source || !/^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    throw new Error('Choose a Google OAuth client JSON created as a Desktop app.');
  }
  return {
    clientId,
    clientSecret,
    projectId: String(source.project_id || root?.project_id || '').trim().slice(0, 200),
  };
}

function callbackHtml(ok, message) {
  const title = ok ? 'Connected to Vastra' : 'Google connection was not completed';
  const accent = ok ? '#10b981' : '#f97316';
  const safeMessage = String(message || '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${title}</title></head><body style="margin:0;background:#11151d;color:#edf2f7;font:15px system-ui;display:grid;min-height:100vh;place-items:center"><main style="max-width:520px;padding:36px;border:1px solid #2b3340;border-radius:24px;background:#191f2a;box-shadow:0 24px 70px #0008"><div style="color:${accent};font-weight:800;letter-spacing:.14em;font-size:11px">VASTRA SECURE ACCOUNT CONNECTION</div><h1 style="font-size:28px;margin:12px 0">${title}</h1><p style="color:#aeb8c8;line-height:1.65">${safeMessage}</p><p style="color:#7f8a9d;font-size:12px">You can close this tab and return to Vastra.</p></main></body></html>`;
}

function createGoogleOAuth({ app, safeStorage, dialog, shell, fetchImpl, openTrustedExternal, log = () => {} }) {
  const storePath = path.join(app.getPath('userData'), 'google-oauth.secure.json');
  const fetcher = fetchImpl || globalThis.fetch;
  let cache = null;
  let cacheStamp = null;
  let activeFlow = null;
  let lastVerifiedAt = 0;
  let verifyInFlight = null;

  function secureStorageAvailable() {
    return !!safeStorage?.isEncryptionAvailable?.();
  }

  // Identity of the file on disk. A second Vastra process (or an external
  // edit) changes this, which retires our in-memory copy instead of serving
  // stale connection state until restart.
  function diskStamp() {
    try {
      const stat = fs.statSync(storePath);
      return `${stat.mtimeMs}:${stat.size}`;
    } catch {
      return 'missing';
    }
  }

  function load() {
    const stamp = diskStamp();
    if (cache && cacheStamp === stamp) return cache;
    const empty = { client: null, token: null, profile: null, updatedAt: null };
    cacheStamp = stamp;
    if (!secureStorageAvailable()) return (cache = empty);
    try {
      const envelope = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      if (!envelope?.encrypted) return (cache = empty);
      const decoded = safeStorage.decryptString(Buffer.from(envelope.encrypted, 'base64'));
      const parsed = JSON.parse(decoded);
      return (cache = { ...empty, ...parsed });
    } catch {
      return (cache = empty);
    }
  }

  function save(next) {
    if (!secureStorageAvailable()) throw new Error(SECURE_STORAGE_MESSAGE);
    const normalized = {
      client: next.client || null,
      token: next.token || null,
      profile: next.profile || null,
      updatedAt: Date.now(),
    };
    const encrypted = safeStorage.encryptString(JSON.stringify(normalized)).toString('base64');
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    fs.writeFileSync(storePath, JSON.stringify({ version: 1, encrypted }), { mode: 0o600 });
    cache = normalized;
    cacheStamp = diskStamp();
    return normalized;
  }

  function status() {
    const stored = load();
    return {
      available: secureStorageAvailable(),
      configured: !!stored.client?.clientId,
      connected: !!stored.token?.refreshToken || (!!stored.token?.accessToken && Number(stored.token.expiresAt || 0) > Date.now()),
      profile: stored.profile ? {
        name: String(stored.profile.name || '').slice(0, 200),
        email: String(stored.profile.email || '').slice(0, 320),
        // Prefer the locally cached copy so the photo renders offline.
        picture: safePictureRef(stored.profile),
        sub: String(stored.profile.sub || '').slice(0, 128),
      } : null,
      projectId: String(stored.client?.projectId || '').slice(0, 200),
      checkedAt: Date.now(),
      lastVerifiedAt,
      flowActive: !!activeFlow,
      secureStorageMessage: secureStorageAvailable() ? '' : SECURE_STORAGE_MESSAGE,
    };
  }

  function configureFromObject(value) {
    const client = parseGoogleOAuthClient(value);
    const stored = load();
    save({ ...stored, client, token: null, profile: null });
    return status();
  }

  async function importClientJson(ownerWindow) {
    const picked = await dialog.showOpenDialog(ownerWindow, {
      title: 'Choose Google Desktop OAuth client JSON',
      properties: ['openFile'],
      filters: [{ name: 'Google OAuth client JSON', extensions: ['json'] }],
    });
    if (picked.canceled || !picked.filePaths?.[0]) return { ok: false, canceled: true };
    const filePath = picked.filePaths[0];
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > 128 * 1024) throw new Error('The selected OAuth JSON is invalid or too large.');
    return { ok: true, status: configureFromObject(fs.readFileSync(filePath, 'utf8')) };
  }

  async function fetchJson(url, options) {
    if (typeof fetcher !== 'function') throw new Error('Secure network access is unavailable.');
    const response = await fetcher(url, { ...options, signal: AbortSignal.timeout(30000) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(String(body?.error_description || body?.error?.message || body?.error || `Google returned HTTP ${response.status}`).slice(0, 500));
      // Keep the machine-readable parts so callers can tell "the user revoked
      // us" apart from "the network is down".
      error.code = String(typeof body?.error === 'string' ? body.error : body?.error?.status || '').slice(0, 64);
      error.httpStatus = response.status;
      throw error;
    }
    return body;
  }

  // True only when Google says the grant itself is gone. A timeout, a DNS
  // failure, or a 5xx must never look like a revoked account.
  function isGrantRevoked(error) {
    if (REVOKED_ERROR_CODES.includes(String(error?.code || '').toLowerCase())) return true;
    return error?.httpStatus === 400 || error?.httpStatus === 401;
  }

  // Download the Google profile photo once and keep it as a data URL, so the
  // profile menu works offline and stops calling Google on every render.
  async function cacheAvatar(pictureUrl) {
    if (!/^https:\/\//.test(String(pictureUrl || '')) || typeof fetcher !== 'function') return '';
    try {
      const response = await fetcher(pictureUrl, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) return '';
      const type = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!AVATAR_TYPES.includes(type)) return '';
      const buffer = Buffer.from(await response.arrayBuffer());
      if (!buffer.length || buffer.length > AVATAR_MAX_BYTES) return '';
      return `data:${type};base64,${buffer.toString('base64')}`;
    } catch (error) {
      log('Google avatar cache failed', error);
      return '';
    }
  }

  // What the renderer should render: the cached copy when we have one, the
  // https URL as a fallback, and nothing at all for anything else.
  function safePictureRef(profile) {
    const cached = String(profile?.pictureData || '');
    if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(cached)) return cached;
    return /^https:\/\//.test(String(profile?.picture || '')) ? String(profile.picture) : '';
  }

  // Normalise a userinfo response into the shape we persist, reusing the
  // previously cached photo when the URL has not changed.
  async function buildProfile(userinfo, previous) {
    const picture = /^https:\/\//.test(String(userinfo?.picture || '')) ? String(userinfo.picture) : '';
    const reusable = previous?.picture === picture ? String(previous?.pictureData || '') : '';
    return {
      name: String(userinfo?.name || '').slice(0, 200),
      email: String(userinfo?.email || '').slice(0, 320),
      picture,
      pictureData: reusable || (picture ? await cacheAvatar(picture) : ''),
      sub: String(userinfo?.sub || '').slice(0, 128),
    };
  }

  async function exchangeCode(client, code, verifier, redirectUri) {
    const params = new URLSearchParams({
      client_id: client.clientId,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    });
    if (client.clientSecret) params.set('client_secret', client.clientSecret);
    return fetchJson(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
  }

  async function fetchProfile(accessToken) {
    return fetchJson(USERINFO_ENDPOINT, { headers: { authorization: `Bearer ${accessToken}` } });
  }

  async function getAccessToken() {
    const stored = load();
    if (stored.token?.accessToken && Number(stored.token.expiresAt || 0) > Date.now() + 60000) return stored.token.accessToken;
    if (!stored.client?.clientId || !stored.token?.refreshToken) throw new Error('Google is not connected.');
    const params = new URLSearchParams({
      client_id: stored.client.clientId,
      refresh_token: stored.token.refreshToken,
      grant_type: 'refresh_token',
    });
    if (stored.client.clientSecret) params.set('client_secret', stored.client.clientSecret);
    const refreshed = await fetchJson(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    if (!refreshed.access_token) throw new Error('Google did not refresh the access token.');
    save({
      ...stored,
      token: {
        ...stored.token,
        accessToken: refreshed.access_token,
        expiresAt: Date.now() + Math.max(60, Number(refreshed.expires_in || 3600)) * 1000,
        scope: String(refreshed.scope || stored.token.scope || DEFAULT_SCOPES.join(' ')),
        tokenType: String(refreshed.token_type || stored.token.tokenType || 'Bearer'),
      },
    });
    return refreshed.access_token;
  }

  // Ask Google whether the stored grant is still real, and refresh the
  // profile while we are there. This is what stops a revoked account from
  // showing as "Connected" forever, and it is the only caller that needs
  // getAccessToken, which was previously dead code.
  async function verify({ force = false, refreshProfile = true } = {}) {
    const stored = load();
    if (!stored.client?.clientId || !stored.token?.refreshToken) return status();
    if (!force && Date.now() - lastVerifiedAt < VERIFY_MIN_INTERVAL_MS) return status();
    if (verifyInFlight) return verifyInFlight;

    verifyInFlight = (async () => {
      try {
        const accessToken = await getAccessToken();
        if (refreshProfile) {
          const userinfo = await fetchProfile(accessToken);
          const latest = load();
          save({ ...latest, profile: await buildProfile(userinfo, latest.profile) });
        }
        lastVerifiedAt = Date.now();
      } catch (error) {
        if (isGrantRevoked(error)) {
          // The user revoked Vastra (or the client was deleted). Retire the
          // stored identity so the UI stops claiming a live connection.
          log('Google grant is no longer valid; clearing stored token', error);
          const latest = load();
          try { save({ ...latest, token: null, profile: null }); } catch (saveError) { log('Google token clear failed', saveError); }
          lastVerifiedAt = Date.now();
        } else {
          // Offline or a Google outage: keep the credentials, report the last
          // known state, and try again on the next check.
          log('Google connection could not be verified', error);
        }
      }
      return status();
    })().finally(() => { verifyInFlight = null; });

    return verifyInFlight;
  }

  function stopActiveFlow(error) {
    if (!activeFlow) return;
    const flow = activeFlow;
    activeFlow = null;
    clearTimeout(flow.timeout);
    try { flow.server.close(); } catch {}
    if (error) flow.reject(error);
  }

  async function connect() {
    const stored = load();
    if (!secureStorageAvailable()) throw new Error(SECURE_STORAGE_MESSAGE);
    if (!stored.client?.clientId) throw new Error('Import a Google Desktop OAuth client JSON first.');
    if (activeFlow) throw new Error('A Google connection is already waiting in your browser.');

    const state = base64Url(crypto.randomBytes(32));
    const verifier = base64Url(crypto.randomBytes(64));
    const challenge = pkceChallenge(verifier);
    const client = stored.client;

    return new Promise((resolve, reject) => {
      const server = http.createServer(async (request, response) => {
        try {
          const callback = new URL(request.url || '/', 'http://127.0.0.1');
          if (callback.pathname !== CALLBACK_PATH) {
            response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
            response.end('Not found');
            return;
          }
          if (callback.searchParams.get('state') !== state) throw new Error('The OAuth security state did not match.');
          const providerError = callback.searchParams.get('error');
          if (providerError) throw new Error(providerError === 'access_denied' ? 'Google connection was cancelled.' : `Google returned ${providerError}.`);
          const code = callback.searchParams.get('code');
          if (!code) throw new Error('Google did not return an authorization code.');
          const redirectUri = `http://127.0.0.1:${server.address().port}${CALLBACK_PATH}`;
          const tokenResponse = await exchangeCode(client, code, verifier, redirectUri);
          if (!tokenResponse.access_token) throw new Error('Google did not return an access token.');
          const userinfo = await fetchProfile(tokenResponse.access_token);
          const latest = load();
          const profile = await buildProfile(userinfo, latest.profile);
          save({
            ...latest,
            token: {
              accessToken: tokenResponse.access_token,
              refreshToken: tokenResponse.refresh_token || latest.token?.refreshToken || '',
              expiresAt: Date.now() + Math.max(60, Number(tokenResponse.expires_in || 3600)) * 1000,
              scope: String(tokenResponse.scope || DEFAULT_SCOPES.join(' ')),
              tokenType: String(tokenResponse.token_type || 'Bearer'),
            },
            profile,
          });
          lastVerifiedAt = Date.now();
          response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
          response.end(callbackHtml(true, `Google connected ${profile.email ? `as ${profile.email}` : 'successfully'}. No browser cookies were copied.`));
          const result = { ok: true, status: status() };
          const flow = activeFlow;
          activeFlow = null;
          clearTimeout(flow?.timeout);
          setTimeout(() => { try { server.close(); } catch {} }, 250);
          resolve(result);
        } catch (error) {
          log('Google OAuth callback failed', error);
          response.writeHead(400, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
          response.end(callbackHtml(false, error.message));
          stopActiveFlow(error);
        }
      });
      server.on('error', (error) => stopActiveFlow(error));
      activeFlow = {
        server,
        reject,
        timeout: setTimeout(() => stopActiveFlow(new Error('Google connection timed out. Start it again when ready.')), FLOW_TIMEOUT_MS),
      };
      server.listen(0, '127.0.0.1', async () => {
        try {
          const redirectUri = `http://127.0.0.1:${server.address().port}${CALLBACK_PATH}`;
          const authUrl = new URL(AUTH_ENDPOINT);
          authUrl.search = new URLSearchParams({
            client_id: client.clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: DEFAULT_SCOPES.join(' '),
            state,
            code_challenge: challenge,
            code_challenge_method: 'S256',
            access_type: 'offline',
            prompt: 'select_account consent',
            include_granted_scopes: 'true',
          }).toString();
          if (typeof openTrustedExternal === 'function') await openTrustedExternal(authUrl.toString());
          else await shell.openExternal(authUrl.toString(), { activate: true });
        } catch (error) {
          stopActiveFlow(error);
        }
      });
    });
  }

  async function disconnect() {
    stopActiveFlow(new Error('Google connection was cancelled.'));
    const stored = load();
    save({ ...stored, token: null, profile: null });
    lastVerifiedAt = 0;
    const revocationToken = stored.token?.refreshToken || stored.token?.accessToken;
    let revoked = !revocationToken;
    if (revocationToken && typeof fetcher === 'function') {
      try {
        const response = await fetcher(REVOCATION_ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: revocationToken }).toString(),
          signal: AbortSignal.timeout(15000),
        });
        // A 400 here means Google had already dropped the grant, which is the
        // outcome we wanted anyway.
        revoked = response.ok || response.status === 400;
      } catch (error) { log('Google token revocation failed', error); }
    }
    // The local copy is always gone; say so honestly when Google's copy is not.
    return {
      ...status(),
      revoked,
      warning: revoked ? '' : 'Vastra deleted its local copy, but Google could not be reached to revoke the grant. Remove Vastra at myaccount.google.com/permissions to finish signing out.',
    };
  }

  function close() {
    stopActiveFlow(new Error('Vastra is closing.'));
  }

  return { status, verify, importClientJson, configureFromObject, connect, getAccessToken, disconnect, close };
}

module.exports = { createGoogleOAuth, parseGoogleOAuthClient, pkceChallenge, callbackHtml };
