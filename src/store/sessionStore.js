import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

// Local Vastra profile plus a privacy-safe view of the Google connection.
// Google authentication happens in the trusted system browser; Vastra stores
// no OAuth secrets in the renderer. Only the approved display identity
// (name / email / picture URL) is mirrored here so the signed-in account
// survives a restart the way it does in Chrome.

const KEY = 'vastra.session.v2';
// Bump when the persisted shape changes, and add a step to `migrate` below.
const SCHEMA_VERSION = 3;

function freshGuest() {
  return {
    guestId: 'guest_' + crypto.randomUUID().slice(0, 8),
    profile: {                                  // editable, persisted locally
      name: 'Guest',
      email: '',
      avatar: null,                             // data URL or remote URL
    },
    // Which profile fields the user edited by hand. Hand-edited fields win
    // over the Google identity so a custom name/photo is never clobbered.
    overrides: { name: false, email: false, avatar: false },
    googleProfile: null,                        // { name, email, picture, sub }
    user: null,                                 // populated when signed in
    createdAt: Date.now(),
    lastSeen: Date.now(),
  };
}

// Upgrade an older persisted blob to the current shape. Each step is
// additive, so an install that skipped versions still lands on the latest.
function migrate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const from = Number(raw.schemaVersion) || 2;
  let next = { ...raw };
  if (from < 3) {
    // v2 had no per-field overrides and no mirrored Google identity. Treat a
    // pre-existing non-default name/email/avatar as a deliberate user edit so
    // connecting Google does not silently overwrite it.
    const profile = next.profile || {};
    next = {
      ...next,
      overrides: {
        name: !!profile.name && profile.name !== 'Guest',
        email: !!profile.email,
        avatar: !!profile.avatar,
      },
      googleProfile: null,
    };
  }
  return { ...next, schemaVersion: SCHEMA_VERSION };
}

const stored = migrate(safeStorage.read(KEY, null));
const base = freshGuest();
const initial = stored
  ? {
      ...base,
      ...stored,
      profile: { ...base.profile, ...(stored.profile || {}) },
      overrides: { ...base.overrides, ...(stored.overrides || {}) },
      googleProfile: stored.googleProfile || null,
    }
  : base;
initial.schemaVersion = SCHEMA_VERSION;
initial.lastSeen = Date.now();

const emptyGoogleConnection = () => ({
  status: 'unknown',
  connected: false,
  available: true,
  checking: false,
  checkedAt: null,
  webSessionConnected: false,
  oauthConnected: false,
  oauthConfigured: false,
  profile: null,
  lastVerifiedAt: null,
  error: null,
});

const clean = (value, max) => String(value || '').trim().slice(0, max);
// The main process serves either a locally cached data URL (preferred, works
// offline) or the original https photo URL. Anything else is dropped.
const safePicture = (value) => {
  const raw = String(value || '');
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(raw)) return raw;
  return /^https:\/\//.test(raw) ? raw : '';
};

// Paid Google plan as read by the main process: { tier, name, storage }.
const PLAN_TIERS = new Set(['one', 'plus', 'pro', 'ultra']);
function cleanPlan(plan) {
  if (!plan || !PLAN_TIERS.has(plan.tier)) return null;
  return { tier: plan.tier, name: String(plan.name || '').slice(0, 60), storage: String(plan.storage || '').slice(0, 20) };
}

export const useSessionStore = create((set, get) => ({
  ...initial,
  // Live connection metadata. Re-checked on boot, on window focus, and
  // whenever the profile menu opens.
  googleConnection: emptyGoogleConnection(),

  isSignedIn: () => !!get().user,

  // Profile editing (guest or signed in — both write to .profile). Anything
  // written here is a deliberate user edit, so it is marked as an override.
  setProfile: (patch) => {
    const current = get();
    const touched = Object.keys(patch || {}).filter((key) => key in current.overrides);
    set({
      profile: { ...current.profile, ...patch },
      overrides: { ...current.overrides, ...Object.fromEntries(touched.map((key) => [key, true])) },
    });
  },
  setName:    (name)   => get().setProfile({ name }),
  setEmail:   (email)  => get().setProfile({ email }),
  setAvatar:  (avatar) => get().setProfile({ avatar }),
  clearAvatar: () => get().setProfile({ avatar: null }),

  // Drop a manual override and fall back to the Google value when connected.
  resetProfileField: (field) => {
    const google = get().googleProfile;
    const fallback = field === 'avatar'
      ? (safePicture(google?.picture) || null)
      : (clean(google?.[field], 320) || (field === 'name' ? 'Guest' : ''));
    set({
      profile: { ...get().profile, [field]: fallback },
      overrides: { ...get().overrides, [field]: false },
    });
  },

  // Mirror the approved Google identity into the persisted local profile so
  // the account is still there after a restart. Fields the user customised
  // are left untouched.
  adoptGoogleProfile: (incoming) => {
    const googleProfile = incoming
      ? {
          name: clean(incoming.name, 200),
          email: clean(incoming.email, 320),
          picture: safePicture(incoming.picture),
          sub: clean(incoming.sub, 128),
          plan: cleanPlan(incoming.plan),
        }
      : null;
    if (!googleProfile || (!googleProfile.email && !googleProfile.name)) return;

    const { profile, overrides } = get();
    const next = { ...profile };
    if (!overrides.name && googleProfile.name) next.name = googleProfile.name;
    if (!overrides.email && googleProfile.email) next.email = googleProfile.email;
    if (!overrides.avatar && googleProfile.picture) next.avatar = googleProfile.picture;

    set({
      googleProfile,
      profile: next,
      user: {
        provider: 'google',
        id: googleProfile.sub || googleProfile.email || 'google',
        name: googleProfile.name,
        email: googleProfile.email,
        avatar: googleProfile.picture,
        plan: googleProfile.plan,
      },
    });
  },

  // Called when Google reports disconnected. Keeps hand-edited fields and
  // drops the Google-derived ones so a stale account never lingers in the UI.
  clearGoogleProfile: () => {
    const { profile, overrides, user, googleProfile } = get();
    if (!googleProfile && user?.provider !== 'google') return;
    const next = { ...profile };
    if (!overrides.name) next.name = 'Guest';
    if (!overrides.email) next.email = '';
    if (!overrides.avatar) next.avatar = null;
    set({
      googleProfile: null,
      profile: next,
      user: user?.provider === 'google' ? null : user,
    });
  },

  // Reserved for a future first-party Vastra account.
  signInLocal: (user) => set({
    user: { provider: 'guest', ...user },
    profile: { ...get().profile, name: user.name || get().profile.name, email: user.email || get().profile.email, avatar: user.avatar || get().profile.avatar },
  }),
  signOut: () => {
    get().clearGoogleProfile();
    set({ user: null });
  },

  // `verify: true` asks main to re-check the grant with Google (throttled
  // there), which is what retires an account the user revoked elsewhere.
  checkGoogleConnection: async ({ verify = false, force = false } = {}) => {
    if (get().googleConnection.checking) return get().googleConnection;
    const api = typeof window !== 'undefined' ? window.vastra?.account?.googleStatus : null;
    if (!api) {
      const next = { ...emptyGoogleConnection(), status: 'unavailable', available: false, error: 'Google session status is unavailable.' };
      set({ googleConnection: next });
      return next;
    }
    set({ googleConnection: { ...get().googleConnection, checking: true, error: null } });
    try {
      const result = await api({ verify, force });
      const connected = result?.connected === true;
      const oauth = result?.oauth || null;
      const available = result?.available !== false;
      const next = {
        status: available ? (connected ? 'connected' : 'disconnected') : 'unavailable',
        connected,
        available,
        checking: false,
        checkedAt: Number.isFinite(result?.checkedAt) ? result.checkedAt : Date.now(),
        webSessionConnected: result?.webSessionConnected === true,
        oauthConnected: oauth?.connected === true,
        oauthConfigured: oauth?.configured === true,
        profile: result?.webAccount || oauth?.profile || null,
        webAccount: result?.webAccount || null,
        lastVerifiedAt: Number(oauth?.lastVerifiedAt) || null,
        error: available
          ? null
          : (oauth?.secureStorageMessage || 'Google session status is unavailable.'),
      };
      set({ googleConnection: next });
      // Persist (or retire) the signed-in identity so it survives a restart.
      // The account the browser is signed in to wins; a desktop OAuth grant
      // is the fallback.
      const account = result?.webAccount || (next.oauthConnected ? next.profile : null);
      // Google cookies present but the lookup failed (offline): keep the
      // known profile instead of flashing back to Guest.
      if (account) get().adoptGoogleProfile(account);
      else if (available && !next.webSessionConnected) get().clearGoogleProfile();
      return next;
    } catch {
      const next = {
        ...emptyGoogleConnection(),
        status: 'unavailable',
        available: false,
        checkedAt: Date.now(),
        error: 'Google session status could not be checked.',
      };
      set({ googleConnection: next });
      return next;
    }
  },

  // Chrome-style browser sign-in: Google's page in its own window, sharing
  // the session every tab uses. The account becomes the Vastra profile.
  signInWithGoogle: async () => {
    const api = typeof window !== 'undefined' ? window.vastra?.account?.signInWithGoogle : null;
    if (!api) return { ok: false, error: 'Google sign-in is available in the Vastra app.' };
    const result = await api();
    if (result?.ok && result.account) {
      get().adoptGoogleProfile(result.account);
      await get().checkGoogleConnection({ force: true });
    }
    return result || { ok: false };
  },
  signOutOfGoogle: async () => {
    const api = typeof window !== 'undefined' ? window.vastra?.account?.signOutOfGoogle : null;
    const result = api ? await api() : { ok: false };
    get().clearGoogleProfile();
    set({ user: null });
    await get().checkGoogleConnection({ force: true });
    return result;
  },

  identityKey: () => get().user?.id || get().guestId,
}));

persistStore(useSessionStore, KEY, (s) => ({
  schemaVersion: SCHEMA_VERSION,
  guestId: s.guestId,
  profile: s.profile,
  overrides: s.overrides,
  googleProfile: s.googleProfile,
  user: s.user,
  createdAt: s.createdAt,
  lastSeen: s.lastSeen,
}));
