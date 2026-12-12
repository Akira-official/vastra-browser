import { useTabStore } from '@/store/tabStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useNotesStore, pageKey } from '@/store/notesStore';

// Share a space as a link. The space (its tabs and the notes on those pages)
// is compressed into the part of the link after "#", which browsers never
// send to a server — so nothing is uploaded or stored anywhere. Opening the
// link in Vastra offers to import it; in any other browser the share page
// shows the list of links.

export const SHARE_BASE = 'https://vastra.vyomagroup.online/share.html';

function toB64Url(bytes) {
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64Url(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function pipe(bytes, stream) {
  const out = await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
  return new Uint8Array(out);
}

export function buildSpacePayload(workspaceId, { includeNotes = true } = {}) {
  const ws = useWorkspaceStore.getState().workspaces.find((w) => w.id === workspaceId);
  const tabs = useTabStore.getState().tabs.filter((t) => t.workspaceId === workspaceId && t.kind === 'web' && !t.incognito && /^https?:/.test(t.url || ''));
  const notes = includeNotes ? useNotesStore.getState().notes.filter((n) => n.url && n.body && tabs.some((t) => pageKey(t.url) === pageKey(n.url))) : [];
  return {
    v: 1,
    n: ws?.name || 'Shared space',
    c: ws?.color || 'orange',
    t: tabs.slice(0, 60).map((t) => ({ u: t.url, t: (t.title || '').slice(0, 120), p: t.pinned ? 1 : undefined })),
    o: notes.slice(0, 30).map((n) => ({ u: n.url, b: n.body.slice(0, 4000) })),
  };
}

export async function encodeSpace(payload) {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  const packed = await pipe(json, new CompressionStream('deflate-raw'));
  return `${SHARE_BASE}#s=${toB64Url(packed)}`;
}

export async function decodeSpace(link) {
  const m = /#s=([A-Za-z0-9_-]+)/.exec(String(link || ''));
  if (!m) throw new Error("That isn't a Vastra space link.");
  const raw = await pipe(fromB64Url(m[1]), new DecompressionStream('deflate-raw'));
  const data = JSON.parse(new TextDecoder().decode(raw));
  if (data?.v !== 1 || !Array.isArray(data.t)) throw new Error('This space link is damaged or from a newer Vastra.');
  // Only plain web links are accepted.
  data.t = data.t.filter((x) => /^https?:\/\//i.test(x?.u || '')).slice(0, 60);
  data.o = (Array.isArray(data.o) ? data.o : []).filter((x) => /^https?:\/\//i.test(x?.u || '') && typeof x.b === 'string').slice(0, 30);
  return data;
}

export function isShareLink(url) {
  return String(url || '').startsWith(`${SHARE_BASE}#s=`);
}

// Create a new space from a shared one and open its tabs there.
export function importSpace(data) {
  const wsStore = useWorkspaceStore.getState();
  const name = String(data.n || 'Shared space').slice(0, 40);
  wsStore.addWorkspace({ name, color: data.c || 'orange' });
  const created = useWorkspaceStore.getState().workspaces.at(-1);
  if (!created) return null;
  useWorkspaceStore.getState().setActive(created.id);
  const tabs = useTabStore.getState();
  data.t.forEach((x, i) => {
    const t = tabs.openWeb(x.u, created.id, { activate: i === 0 });
    if (x.t) useTabStore.getState().update(t.id, { title: x.t, asleep: i !== 0 });
    if (x.p) useTabStore.getState().pin(t.id);
  });
  const notes = useNotesStore.getState();
  data.o.forEach((x) => notes.upsertForUrl(x.u, data.t.find((t) => pageKey(t.u) === pageKey(x.u))?.t || '', { body: x.b }));
  return created;
}
