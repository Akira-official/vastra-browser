// Google sign-in probe — release gate for "can users sign in to Google inside
// a Vastra tab?". Loads accounts.google.com with the same session setup and
// tab preload Vastra uses, types a throwaway identifier with trusted input
// events, and classifies Google's answer:
//   pass    → Google judged the identifier (password step, or "Couldn't find
//             your Google Account"), i.e. the browser itself was accepted
//   blocked → "This browser or app may not be secure" / rejected URL
//
//   npx electron scripts/google-signin-probe.cjs            (surface on)
//   npx electron scripts/google-signin-probe.cjs --no-surface
//
// No credentials are used; the identifier does not belong to anyone.
'use strict';

const path = require('node:path');
const { app, BrowserWindow, ipcMain, session } = require('electron');

const surface = !process.argv.includes('--no-surface');
const IDENTIFIER = process.env.PROBE_IDENTIFIER || `vastra.probe.${Date.now().toString(36)}@gmail.com`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function chromeUserAgent() {
  const plat = process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7'
    : process.platform === 'linux' ? 'X11; Linux x86_64' : 'Windows NT 10.0; Win64; x64';
  return `Mozilla/5.0 (${plat}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
}

async function typeText(wc, text) {
  for (const ch of text) {
    wc.sendInputEvent({ type: 'char', keyCode: ch });
    await sleep(25 + Math.random() * 40);
  }
}

app.whenReady().then(async () => {
  ipcMain.on('identity:chrome-surface', (e) => { e.returnValue = surface; });
  const ses = session.fromPartition(`probe-${Date.now()}`);
  ses.setUserAgent(chromeUserAgent(), 'en-US,en;q=0.9');
  const win = new BrowserWindow({
    width: 1000, height: 760, show: process.argv.includes('--show'),
    webPreferences: { session: ses, preload: path.join(__dirname, '..', 'electron', 'preload', 'tab.cjs'), contextIsolation: true, sandbox: true },
  });
  const wc = win.webContents;
  let verdict = 'unknown';
  try {
    await wc.loadURL('https://accounts.google.com/signin/v2/identifier?hl=en&flowName=GlifWebSignIn');
    await sleep(2500);
    const chromeShape = await wc.executeJavaScript('JSON.stringify(Object.keys(window.chrome || {}))');
    const ok = await wc.executeJavaScript(`(() => { const el = document.querySelector('input[type=email], #identifierId'); if (!el) return false; el.focus(); return true; })()`);
    if (!ok) throw new Error('identifier field not found');
    await typeText(wc, IDENTIFIER);
    await sleep(400);
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
    for (let i = 0; i < 20 && verdict === 'unknown'; i++) {
      await sleep(500);
      const url = wc.getURL();
      const text = await wc.executeJavaScript('document.body ? document.body.innerText.slice(0, 4000) : ""').catch(() => '');
      if (/signin\/rejected|disallowed_useragent/.test(url) || /may not be secure|browser or app may not be secure/i.test(text)) verdict = 'blocked';
      else if (/couldn.t find (?:your google|this) account|enter your password|Enter a valid email/i.test(text) || /challenge|pwd/.test(url)) verdict = 'pass';
    }
    const pageText = verdict === 'unknown' ? (await wc.executeJavaScript('document.body.innerText').catch(() => '')).replace(/\s+/g, ' ').slice(0, 300) : undefined;
    console.log(JSON.stringify({ surface, verdict, pageText, chromeKeys: JSON.parse(chromeShape), electron: process.versions.electron, finalUrl: wc.getURL().split('?')[0] }));
  } catch (err) {
    console.log(JSON.stringify({ surface, verdict: 'error', error: err.message }));
  }
  app.exit(verdict === 'pass' ? 0 : 1);
});
