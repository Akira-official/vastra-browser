import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./helpers/vite-resolve-hook.mjs', import.meta.url);

const KEY = 'vastra.session.v2';

// Each scenario needs a fresh module instance, because the store reads
// localStorage once at import time. The query string defeats the ESM cache.
let instance = 0;
async function loadStore({ persisted = null, googleStatus } = {}) {
  const memory = persisted ? { [KEY]: JSON.stringify(persisted) } : {};
  globalThis.localStorage = {
    getItem: (key) => memory[key] ?? null,
    setItem: (key, value) => { memory[key] = value; },
  };
  globalThis.window = { vastra: { account: { googleStatus: googleStatus || (async () => ({ available: true, connected: false, oauth: null })) } } };
  instance += 1;
  const { useSessionStore } = await import(`../src/store/sessionStore.js?case=${instance}`);
  return {
    store: useSessionStore,
    state: () => useSessionStore.getState(),
    persisted: () => JSON.parse(memory[KEY] || 'null'),
    setStatus: (next) => { globalThis.window.vastra.account.googleStatus = next; },
  };
}

const connectedStatus = (profile) => async () => ({
  available: true, connected: true, webSessionConnected: false,
  oauth: { connected: true, configured: true, lastVerifiedAt: 1700, profile },
});
const disconnectedStatus = async () => ({
  available: true, connected: false, webSessionConnected: false,
  oauth: { connected: false, configured: true, profile: null },
});

const GOOGLE = { name: 'Vyom A', email: 'vyom@example.com', picture: 'https://lh3.googleusercontent.com/a/x', sub: 'sub-1' };

test('signing in with Google fills and persists the local profile', async () => {
  const { state, persisted } = await loadStore({ googleStatus: connectedStatus(GOOGLE) });
  assert.equal(state().profile.name, 'Guest');
  assert.equal(state().user, null);

  await state().checkGoogleConnection({ verify: true });

  assert.equal(state().profile.name, 'Vyom A');
  assert.equal(state().profile.email, 'vyom@example.com');
  assert.equal(state().profile.avatar, GOOGLE.picture);
  assert.equal(state().user.provider, 'google');
  assert.equal(state().identityKey(), 'sub-1', 'the stable Google subject identifies the profile');
  // This is the actual bug that was reported: it must survive a restart.
  assert.equal(persisted().googleProfile.email, 'vyom@example.com');
  assert.equal(persisted().profile.name, 'Vyom A');
});

test('a restored profile is present before any Google call completes', async () => {
  // Second launch: the persisted blob alone must already show the account.
  const { state } = await loadStore({
    persisted: {
      schemaVersion: 3,
      guestId: 'guest_1', overrides: { name: false, email: false, avatar: false },
      googleProfile: GOOGLE,
      profile: { name: 'Vyom A', email: 'vyom@example.com', avatar: GOOGLE.picture },
      user: { provider: 'google', id: 'sub-1', name: 'Vyom A', email: 'vyom@example.com' },
    },
  });
  assert.equal(state().profile.name, 'Vyom A');
  assert.equal(state().user.provider, 'google');
});

test('hand-edited fields are never overwritten by the Google account', async () => {
  const { state } = await loadStore({ googleStatus: connectedStatus(GOOGLE) });
  await state().checkGoogleConnection();

  state().setName('Boss');
  state().setAvatar(null);
  await state().checkGoogleConnection();

  assert.equal(state().profile.name, 'Boss', 'a custom display name wins');
  assert.equal(state().profile.avatar, null, 'a removed photo stays removed');
  assert.equal(state().profile.email, 'vyom@example.com', 'untouched fields keep syncing');

  state().resetProfileField('name');
  assert.equal(state().profile.name, 'Vyom A', 'dropping the override restores the Google value');
});

test('disconnecting drops the Google identity but keeps user edits', async () => {
  const { state, setStatus } = await loadStore({ googleStatus: connectedStatus(GOOGLE) });
  await state().checkGoogleConnection();
  state().setName('Boss');

  setStatus(disconnectedStatus);
  await state().checkGoogleConnection({ verify: true, force: true });

  assert.equal(state().user, null);
  assert.equal(state().googleProfile, null);
  assert.equal(state().profile.email, '', 'the Google-derived email is retired');
  assert.equal(state().profile.name, 'Boss', 'the hand-edited name is kept');
});

test('upgrading a v2 profile treats existing personalisation as deliberate', async () => {
  const { state } = await loadStore({
    persisted: {
      // No schemaVersion: the shape that shipped before this migration existed.
      guestId: 'guest_old',
      profile: { name: 'Custom Name', email: '', avatar: 'data:image/png;base64,AAA' },
      user: null,
    },
  });
  assert.deepEqual(state().overrides, { name: true, email: false, avatar: true });
  assert.equal(state().schemaVersion, 3);
});

test('only https and cached data-URL photos are accepted', async () => {
  const { state } = await loadStore();
  state().adoptGoogleProfile({ ...GOOGLE, picture: 'javascript:alert(1)' });
  assert.equal(state().googleProfile.picture, '');

  state().adoptGoogleProfile({ ...GOOGLE, picture: 'data:image/png;base64,iVBORw==' });
  assert.equal(state().googleProfile.picture, 'data:image/png;base64,iVBORw==');
});

test('a secure-storage failure is reported with its real cause', async () => {
  const { state } = await loadStore({
    googleStatus: async () => ({
      available: false, connected: false,
      oauth: { connected: false, configured: false, profile: null, secureStorageMessage: 'Windows secure storage (DPAPI) is unavailable.' },
    }),
  });
  await state().checkGoogleConnection({ verify: true });
  assert.equal(state().googleConnection.status, 'unavailable');
  assert.match(state().googleConnection.error, /DPAPI/);
});

test('signing out clears the Google account', async () => {
  const { state } = await loadStore({ googleStatus: connectedStatus(GOOGLE) });
  await state().checkGoogleConnection();
  assert.equal(state().isSignedIn(), true);
  state().signOut();
  assert.equal(state().isSignedIn(), false);
  assert.equal(state().googleProfile, null);
  assert.equal(state().profile.name, 'Guest');
});
