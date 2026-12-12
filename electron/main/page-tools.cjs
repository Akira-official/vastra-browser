'use strict';

// Page tools that run inside a web tab: media ("Playing now") controls,
// full-page screenshots, responsive device preview and an on-page ruler.
// Everything here only reads or nudges the page the user is looking at.

// ---------------------------------------------------------------------------
// Media
const MEDIA_INFO_SCRIPT = `(() => {
  const md = navigator.mediaSession && navigator.mediaSession.metadata;
  const els = Array.from(document.querySelectorAll('video, audio'));
  const el = els.find((e) => !e.paused) || els.slice().sort((a, b) => (b.duration || 0) - (a.duration || 0))[0];
  const art = md && md.artwork && md.artwork.length ? md.artwork[md.artwork.length - 1].src : '';
  let thumb = art;
  if (!thumb) {
    const og = document.querySelector('meta[property="og:image"]');
    thumb = og ? og.content : '';
  }
  return {
    title: (md && md.title) || document.title || '',
    artist: (md && md.artist) || '',
    album: (md && md.album) || '',
    artwork: thumb || '',
    hasMedia: !!el || !!md,
    playing: !!el && !el.paused,
    duration: el && isFinite(el.duration) ? el.duration : 0,
    current: el ? el.currentTime : 0,
    host: location.hostname,
  };
})()`;

function mediaControlScript(action) {
  return `(() => {
    const action = ${JSON.stringify(action)};
    const host = location.hostname;
    const els = Array.from(document.querySelectorAll('video, audio'));
    const el = els.find((e) => !e.paused) || els[0];
    const click = (sels) => {
      for (const s of sels) {
        const b = Array.from(document.querySelectorAll(s)).find((x) => x.offsetParent !== null || x.getClientRects().length);
        if (b) { b.click(); return true; }
      }
      return false;
    };
    // Sites whose own buttons are the reliable way (DRM players).
    const preferButtons = /spotify\\.com$/.test(host);
    if (action === 'toggle') {
      if (preferButtons || !el) return click(['[data-testid="control-button-playpause"]', '#play-pause-button', '.ytp-play-button', 'button[aria-label^="Play" i]', 'button[aria-label^="Pause" i]']);
      if (el.paused) el.play(); else el.pause();
      return true;
    }
    if (action === 'next') {
      return click(['.ytp-next-button', '[data-testid="control-button-skip-forward"]', 'ytmusic-player-bar .next-button', '.next-button', 'button[aria-label^="Next" i]', 'button[aria-label*="skip forward" i]']);
    }
    if (action === 'prev') {
      if (el && el.currentTime > 4 && !preferButtons) { el.currentTime = 0; return true; }
      return click(['[data-testid="control-button-skip-back"]', 'ytmusic-player-bar .previous-button', '.previous-button', 'button[aria-label^="Previous" i]']);
    }
    return false;
  })()`;
}

async function mediaInfo(wc) {
  try { return await wc.executeJavaScript(MEDIA_INFO_SCRIPT, true); } catch { return null; }
}
async function mediaControl(wc, action) {
  if (!['toggle', 'next', 'prev'].includes(action)) return false;
  try { return !!(await wc.executeJavaScript(mediaControlScript(action), true)); } catch { return false; }
}

// ---------------------------------------------------------------------------
// Full-page screenshot through the DevTools protocol.
async function fullPageScreenshot(wc) {
  const dbg = wc.debugger;
  let attachedHere = false;
  try {
    if (!dbg.isAttached()) { dbg.attach('1.3'); attachedHere = true; }
    const m = await dbg.sendCommand('Page.getLayoutMetrics');
    const size = m.cssContentSize || m.contentSize;
    const width = Math.max(1, Math.ceil(size.width));
    const height = Math.max(1, Math.min(16384, Math.ceil(size.height)));
    const shot = await dbg.sendCommand('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true, fromSurface: true,
      clip: { x: 0, y: 0, width, height, scale: 1 },
    });
    return { ok: true, data: Buffer.from(shot.data, 'base64'), width, height };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  } finally {
    if (attachedHere) { try { dbg.detach(); } catch {} }
  }
}

// ---------------------------------------------------------------------------
// Responsive preview: emulate a phone/tablet viewport, scaled to fit.
const DEVICES = {
  iphone: { name: 'iPhone 15', width: 393, height: 852, dpr: 3 },
  pixel: { name: 'Pixel 8', width: 412, height: 915, dpr: 2.6 },
  ipad: { name: 'iPad Air', width: 820, height: 1180, dpr: 2 },
  laptop: { name: 'Laptop', width: 1280, height: 800, dpr: 1 },
};
function setDevice(wc, device, bounds) {
  if (!device || !DEVICES[device]) {
    try { wc.disableDeviceEmulation(); } catch {}
    return { ok: true, device: null };
  }
  const d = DEVICES[device];
  const availH = Math.max(200, (bounds?.height || 800) - 24);
  const availW = Math.max(200, (bounds?.width || 1200) - 24);
  const scale = Math.min(1, availH / d.height, availW / d.width);
  try {
    wc.enableDeviceEmulation({
      screenPosition: device === 'laptop' ? 'desktop' : 'mobile',
      screenSize: { width: d.width, height: d.height },
      viewPosition: { x: Math.round((availW - d.width * scale) / 2) + 12, y: 12 },
      deviceScaleFactor: d.dpr,
      viewSize: { width: d.width, height: d.height },
      scale,
    });
    return { ok: true, device, name: d.name };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
}

// ---------------------------------------------------------------------------
// Ruler: crosshair + drag-to-measure overlay. Toggle on/off; Esc closes.
const RULER_SCRIPT = `(() => {
  const ID = '__vastra_ruler';
  const old = document.getElementById(ID);
  if (old) { old.__cleanup && old.__cleanup(); old.remove(); return false; }
  const root = document.createElement('div');
  root.id = ID;
  root.style.cssText = 'position:fixed;inset:0;z-index:2147483647;cursor:crosshair;font:600 11px ui-monospace,monospace;';
  const h = document.createElement('div'); h.style.cssText = 'position:fixed;left:0;right:0;height:1px;background:rgba(249,115,22,.85);pointer-events:none';
  const v = document.createElement('div'); v.style.cssText = 'position:fixed;top:0;bottom:0;width:1px;background:rgba(249,115,22,.85);pointer-events:none';
  const box = document.createElement('div'); box.style.cssText = 'position:fixed;border:1px solid #f97316;background:rgba(249,115,22,.12);display:none;pointer-events:none';
  const tip = document.createElement('div'); tip.style.cssText = 'position:fixed;padding:3px 6px;border-radius:6px;background:#111;color:#fff;pointer-events:none;white-space:nowrap';
  const help = document.createElement('div'); help.textContent = 'Ruler — drag to measure · Esc to close';
  help.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);padding:5px 10px;border-radius:999px;background:#111;color:#fff;pointer-events:none';
  root.append(h, v, box, tip, help);
  let start = null;
  const move = (e) => {
    h.style.top = e.clientY + 'px'; v.style.left = e.clientX + 'px';
    let text = e.clientX + ', ' + e.clientY;
    if (start) {
      const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY);
      const w = Math.abs(e.clientX - start.x), hh = Math.abs(e.clientY - start.y);
      Object.assign(box.style, { display: 'block', left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' });
      text = w + ' × ' + hh + ' px';
    }
    tip.textContent = text;
    tip.style.left = (e.clientX + 12) + 'px'; tip.style.top = (e.clientY + 12) + 'px';
  };
  const down = (e) => { e.preventDefault(); start = { x: e.clientX, y: e.clientY }; };
  const up = () => { start = null; };
  const key = (e) => { if (e.key === 'Escape') { root.__cleanup(); root.remove(); } };
  root.addEventListener('mousemove', move);
  root.addEventListener('mousedown', down);
  root.addEventListener('mouseup', up);
  document.addEventListener('keydown', key, true);
  root.__cleanup = () => document.removeEventListener('keydown', key, true);
  document.documentElement.appendChild(root);
  return true;
})()`;
async function toggleRuler(wc) {
  try { return { ok: true, on: !!(await wc.executeJavaScript(RULER_SCRIPT, true)) }; }
  catch (error) { return { ok: false, error: String(error?.message || error) }; }
}

// ---------------------------------------------------------------------------
// Feeds: is this text an RSS/Atom/RDF document?
function looksLikeFeed(text) {
  return /<(rss|feed|rdf:RDF)[\s>]/i.test(String(text || '').slice(0, 4000));
}

module.exports = {
  mediaInfo, mediaControl, fullPageScreenshot, setDevice, DEVICES, toggleRuler, looksLikeFeed,
};
