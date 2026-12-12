import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

// Tracks the TOTAL time the user has actively spent in Vastra. Persisted
// locally; it only ever goes up (accumulated by a heartbeat in App.jsx while
// the window is visible) and is NEVER reset automatically — the only way to
// zero it is the manual "Reset" button in Settings (which confirms first).
const KEY = 'vastra.usage.v1';

const defaults = { totalMs: 0, since: Date.now() };
const initial = { ...defaults, ...safeStorage.read(KEY, {}) };
if (!initial.since) initial.since = Date.now();

export const useUsageStore = create((set, get) => ({
  ...initial,
  addMs: (ms) => { if (ms > 0) set({ totalMs: (get().totalMs || 0) + ms }); },
  reset: () => set({ totalMs: 0, since: Date.now() }),
}));

persistStore(useUsageStore, KEY, (s) => ({ totalMs: s.totalMs, since: s.since }));
