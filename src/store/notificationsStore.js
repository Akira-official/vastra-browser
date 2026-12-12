import { create } from 'zustand';

// Notifications start clean. New items are pushed by the app at runtime
// (download complete, workspace activity, default-browser flips, etc.).
export const useNotificationsStore = create((set, get) => ({
  items: [],
  markAllRead: () => set({ items: get().items.map((n) => ({ ...n, unread: false })) }),
  dismiss: (id) => set({ items: get().items.filter((n) => n.id !== id) }),
  add: (n) => set({ items: [{ id: crypto.randomUUID(), time: 'now', unread: true, ...n }, ...get().items] }),
}));
