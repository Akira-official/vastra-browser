import { create } from 'zustand';
import { safeStorage } from './persist';

// Chrome-style Google apps launcher (the 9 dots on Home and New Tab).
// "Your favorites" sits on top and is yours to edit: remove, reorder, add any
// Google app from the list below, or add your own site.

const G = (file) => `https://www.gstatic.com/images/branding/product/2x/${file}.png`;

export const GOOGLE_APPS = [
  { id: 'account', name: 'Account', url: 'https://myaccount.google.com/', avatar: true },
  { id: 'drive', name: 'Drive', url: 'https://drive.google.com/', icon: G('drive_2020q4_48dp') },
  { id: 'business', name: 'Business Profile Manager', short: 'Business …', url: 'https://business.google.com/', icon: G('google_my_business_48dp') },
  { id: 'gmail', name: 'Gmail', url: 'https://mail.google.com/', icon: G('gmail_2020q4_48dp') },
  { id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com/', icon: G('youtube_48dp') },
  { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/', icon: G('gemini_48dp') },
  { id: 'maps', name: 'Maps', url: 'https://maps.google.com/', icon: G('maps_48dp') },
  { id: 'search', name: 'Search', url: 'https://www.google.com/', icon: G('googleg_48dp') },
  { id: 'calendar', name: 'Calendar', url: 'https://calendar.google.com/', icon: G('calendar_2020q4_48dp') },
  { id: 'news', name: 'News', url: 'https://news.google.com/', icon: G('news_48dp') },
  { id: 'photos', name: 'Photos', url: 'https://photos.google.com/', icon: G('photos_48dp') },
  { id: 'meet', name: 'Meet', url: 'https://meet.google.com/', icon: G('meet_2020q4_48dp') },
  { id: 'vids', name: 'Vids', url: 'https://vids.google.com/', icon: G('vids_48dp') },
  { id: 'sheets', name: 'Sheets', url: 'https://docs.google.com/spreadsheets/', icon: G('sheets_2020q4_48dp') },
  { id: 'docs', name: 'Docs', url: 'https://docs.google.com/document/', icon: G('docs_2020q4_48dp') },
  { id: 'slides', name: 'Slides', url: 'https://docs.google.com/presentation/', icon: G('slides_2020q4_48dp') },
  { id: 'keep', name: 'Keep', url: 'https://keep.google.com/', icon: G('keep_2020q4_48dp') },
  { id: 'translate', name: 'Translate', url: 'https://translate.google.com/', icon: G('translate_48dp') },
  { id: 'chat', name: 'Chat', url: 'https://chat.google.com/', icon: G('chat_2020q4_48dp') },
  { id: 'contacts', name: 'Contacts', url: 'https://contacts.google.com/', icon: G('contacts_48dp') },
  { id: 'forms', name: 'Forms', url: 'https://docs.google.com/forms/', icon: G('forms_2020q4_48dp') },
  { id: 'play', name: 'Play', url: 'https://play.google.com/', icon: G('play_48dp') },
];

export const DEFAULT_FAVORITES = ['account', 'drive', 'business', 'gmail', 'youtube', 'gemini', 'maps', 'search', 'calendar'];
export const MAX_FAVORITES = 18;
const KEY = 'vastra.googleApps.v1';

export function normalizeSiteUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return null;
    return u.toString();
  } catch { return null; }
}

const saved = safeStorage.read(KEY, null);
const known = new Set(GOOGLE_APPS.map((a) => a.id));

export const useGoogleAppsStore = create((set, get) => ({
  // Ordered favorites: Google app ids, or custom ids from `custom`.
  favorites: Array.isArray(saved?.favorites) ? saved.favorites.filter((id) => typeof id === 'string') : DEFAULT_FAVORITES,
  // Your own sites: { id, name, url }.
  custom: Array.isArray(saved?.custom) ? saved.custom.filter((c) => c?.id && normalizeSiteUrl(c.url)) : [],

  byId: (id) => GOOGLE_APPS.find((a) => a.id === id) || get().custom.find((c) => c.id === id) || null,
  addFavorite: (id) => {
    const { favorites } = get();
    if (favorites.includes(id) || favorites.length >= MAX_FAVORITES) return;
    set({ favorites: [...favorites, id] });
  },
  removeFavorite: (id) => set({
    favorites: get().favorites.filter((f) => f !== id),
    // A removed custom site is gone for good; Google apps go back to the list.
    custom: known.has(id) ? get().custom : get().custom.filter((c) => c.id !== id),
  }),
  moveFavorite: (id, toIndex) => {
    const list = get().favorites.filter((f) => f !== id);
    list.splice(Math.max(0, Math.min(toIndex, list.length)), 0, id);
    set({ favorites: list });
  },
  addCustom: ({ name, url }) => {
    const href = normalizeSiteUrl(url);
    if (!href || get().favorites.length >= MAX_FAVORITES) return null;
    let label = String(name || '').trim().slice(0, 24);
    if (!label) {
      try { const h = new URL(href).hostname.replace(/^www\./, ''); label = h.charAt(0).toUpperCase() + h.split('.')[0].slice(1); } catch { label = 'Site'; }
    }
    const item = { id: `c-${Date.now().toString(36)}`, name: label, url: href };
    set({ custom: [...get().custom, item], favorites: [...get().favorites, item.id] });
    return item;
  },
  reset: () => set({ favorites: DEFAULT_FAVORITES, custom: [] }),
}));

useGoogleAppsStore.subscribe((s, prev) => {
  if (s.favorites !== prev.favorites || s.custom !== prev.custom) safeStorage.write(KEY, { favorites: s.favorites, custom: s.custom });
});
