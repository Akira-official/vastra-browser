import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

// Privacy & security preferences. Every toggle here is honored for real by
// the Electron main process (ad/tracker blocking, HTTPS upgrade, DNT header)
// and the live counters are pushed back from main as requests are blocked.

const KEY = 'vastra.privacy.v1';

const defaults = {
  // protection toggles (all backed by the main process)
  blockTrackers: true,
  blockAds: true,
  httpsOnly: true,
  doNotTrack: true,

  // permissions
  cameraDefault:    'ask',  // 'ask' | 'allow' | 'block'
  micDefault:       'ask',
  locationDefault:  'ask',
  notificationsDefault: 'ask',

  // running counters (fed from main; reset each launch to match the session)
  trackersBlocked: 0,
  adsBlocked: 0,
  httpsUpgrades: 0,

  startedTs: Date.now(),
  customUserAgents: {},
};

// Merge stored toggles over defaults; counters always start fresh.
const stored = safeStorage.read(KEY, {});
const initial = { ...defaults, ...stored, trackersBlocked: 0, adsBlocked: 0, httpsUpgrades: 0 };

export const usePrivacyStore = create((set, get) => ({
  ...initial,

  setFlag:  (key, value) => set({ [key]: value }),
  toggle:   (key) => set({ [key]: !get()[key] }),
  setPerm:  (key, value) => set({ [key]: value }),
  setCustomUserAgents: (mapping) => set({ customUserAgents: mapping }),

  // Counters come from the main process (real blocked-request totals).
  setCounters: (c = {}) => set({
    trackersBlocked: c.trackersBlocked ?? get().trackersBlocked,
    adsBlocked:      c.adsBlocked      ?? get().adsBlocked,
    httpsUpgrades:   c.httpsUpgrades   ?? get().httpsUpgrades,
  }),

  // Score is a friendly 0-100 derived from how many protections are on.
  score: () => {
    const s = get();
    const flags = [s.blockTrackers, s.blockAds, s.httpsOnly, s.doNotTrack];
    const on = flags.filter(Boolean).length;
    return Math.round((on / flags.length) * 100);
  },

  reset: () => set({ ...defaults, startedTs: Date.now() }),
}));

// Persist only the user's choices — not the live counters.
persistStore(usePrivacyStore, KEY, (s) => ({
  blockTrackers: s.blockTrackers,
  blockAds: s.blockAds,
  httpsOnly: s.httpsOnly,
  doNotTrack: s.doNotTrack,
  cameraDefault: s.cameraDefault,
  micDefault: s.micDefault,
  locationDefault: s.locationDefault,
  notificationsDefault: s.notificationsDefault,
  customUserAgents: s.customUserAgents,
}));
