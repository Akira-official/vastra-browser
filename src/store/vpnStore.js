import { create } from 'zustand';
import { safeStorage, persistStore } from './persist';

// VPN preferences. The settings here are REAL and persist; they're wired to
// the Chromium proxy engine in the main process (window.vastra.vpn.apply).
// The free Vastra VPN needs a server endpoint to actually route traffic — until
// one is configured, `serverConfigured` is false and we never claim to be
// "connected" (no fake protection state). A paid VPN tier lands later.

const KEY = 'vastra.vpn.v1';

const defaults = {
  enabled: false,            // master switch
  connectOnStart: false,     // auto-connect when the browser launches
  bypassSearch: true,        // let the default search engine bypass the VPN
  bypassIntranet: true,      // let LAN / intranet hosts bypass the VPN
  bypassRules: [],           // extra host patterns that skip the VPN

  // Set true only when a real proxy/VPN server endpoint exists. Free tier is
  // "coming soon" until then — we never fake a connected state.
  serverConfigured: false,
};

const initial = safeStorage.read(KEY, defaults);

export const useVpnStore = create((set, get) => ({
  ...initial,

  toggle: (key) => set({ [key]: !get()[key] }),
  setKey: (key, value) => set({ [key]: value }),

  addBypassRule: (host) => {
    const h = (host || '').trim();
    if (!h || (get().bypassRules || []).includes(h)) return;
    set({ bypassRules: [...(get().bypassRules || []), h] });
  },
  removeBypassRule: (idx) => set({ bypassRules: (get().bypassRules || []).filter((_, i) => i !== idx) }),
}));

persistStore(useVpnStore, KEY);
