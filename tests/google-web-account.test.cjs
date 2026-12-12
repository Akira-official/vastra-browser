'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGoogleWebAccount, parseListAccounts, parseMembership, parseCurrentPhoto, sizedPhotoUrl, isSignedInLanding } = require('../electron/main/google-web-account.cjs');

const LIST = JSON.stringify(['gaia.l.a.r', [
  ['gaia.l.a', 1, 'Asha Rao', 'asha@example.com', 'https://lh3.googleusercontent.com/a/abc=s48-c', 1, 1, 0, null, 1, '1098', null],
  ['gaia.l.a', 1, 'Old', 'old@example.com', '', 1, 1, 0, null, 0, '7', null],
]]);

test('parses the default account and drops invalid sessions', () => {
  const accounts = parseListAccounts(LIST);
  assert.equal(accounts.length, 1);
  assert.deepEqual(accounts[0], { name: 'Asha Rao', email: 'asha@example.com', photo: 'https://lh3.googleusercontent.com/a/abc=s48-c', valid: true, id: '1098' });
  assert.deepEqual(parseListAccounts('not json'), []);
  assert.deepEqual(parseListAccounts(JSON.stringify(['gaia.l.a.r', []])), []);
});

test('rejects unsafe photo URLs', () => {
  const list = JSON.stringify(['gaia.l.a.r', [['gaia.l.a', 1, 'X', 'x@example.com', 'javascript:alert(1)', 1, 1, 0, null, 1, '1']]]);
  assert.equal(parseListAccounts(list)[0].photo, '');
});

test('recognises the signed-in landing page only', () => {
  assert.equal(isSignedInLanding('https://myaccount.google.com/?pli=1'), true);
  assert.equal(isSignedInLanding('https://accounts.google.com/v3/signin/identifier'), false);
  assert.equal(isSignedInLanding('http://myaccount.google.com/'), false);
});

function fakeSession({ list = LIST, fail = false } = {}) {
  const cookies = [
    { domain: '.google.com', path: '/', name: 'SID', secure: true },
    { domain: '.youtube.com', path: '/', name: 'LOGIN_INFO', secure: true },
    { domain: 'example.com', path: '/', name: 'keep', secure: true },
  ];
  const removed = [];
  return {
    removed,
    fetch: async (url, opts = {}) => {
      if (fail) throw new Error('offline');
      if (url.startsWith('https://accounts.google.com/ListAccounts')) {
        // Mirrors Google: only an empty form POST is accepted.
        if (opts.method !== 'POST') return { ok: false, status: 400, text: async () => 'Bad Request', headers: new Map() };
        return { ok: true, text: async () => list, headers: new Map() };
      }
      return { ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    },
    cookies: {
      get: async () => cookies,
      remove: async (url, name) => { removed.push(`${url}|${name}`); },
      flushStore: async () => {},
    },
  };
}

test('reads the account with a cached data-URL avatar', async () => {
  const ses = fakeSession();
  const web = createGoogleWebAccount({ getSession: () => ses, BrowserWindow: null });
  const acc = await web.account();
  assert.equal(acc.email, 'asha@example.com');
  assert.equal(acc.sub, 'gaia:1098');
  assert.match(acc.picture, /^data:image\/png;base64,/);
});

test('keeps the last known account when offline', async () => {
  let fail = false;
  const ses = fakeSession();
  const web = createGoogleWebAccount({ getSession: () => ({ ...ses, fetch: (...a) => (fail ? Promise.reject(new Error('offline')) : ses.fetch(...a)) }), BrowserWindow: null, now: (() => { let t = 0; return () => (t += 10 * 60 * 1000); })() });
  assert.equal((await web.account()).email, 'asha@example.com');
  fail = true;
  assert.equal((await web.account()).email, 'asha@example.com');
});

test('sign out removes only Google cookies', async () => {
  const ses = fakeSession();
  const web = createGoogleWebAccount({ getSession: () => ses, BrowserWindow: null });
  const res = await web.signOut();
  assert.equal(res.removed, 2);
  assert.ok(ses.removed.every((r) => !r.includes('example.com')));
  assert.equal(await web.account(), null);
});

test('sizes both shapes of Google photo URL without breaking them', () => {
  assert.equal(sizedPhotoUrl('https://lh3.googleusercontent.com/-x/AAAAAAAAAAI/AAAAAAAAAAA/y/s48-c/photo.jpg'),
    'https://lh3.googleusercontent.com/-x/AAAAAAAAAAI/AAAAAAAAAAA/y/s128-c/photo.jpg');
  assert.equal(sizedPhotoUrl('https://lh3.googleusercontent.com/a/abc=s96-c'), 'https://lh3.googleusercontent.com/a/abc=s128-c');
  assert.equal(sizedPhotoUrl('https://lh3.googleusercontent.com/a/abc'), 'https://lh3.googleusercontent.com/a/abc=s128-c');
});

test('reads the paid Google plan only when storage matches it', () => {
  const card = (bytes, label, name) => `[["${bytes}","${label}"],null,null,null,"${name}",null,["x"]]`;
  const quota = (label, bytes) => `[["${label}",${bytes}],["77.71 GB",83445399302],"1","Your storage is 1% full",3]`;
  const pro = `data:${card(5497558138880, '5 TB', 'Google AI Pro')} data:${quota('5 TB', 5497558138880)}`;
  assert.deepEqual(parseMembership(pro), { tier: 'pro', name: 'Google AI Pro', storage: '5 TB' });
  const ultra = `${card(2199023255552, '2 TB', 'Google AI Pro')}${card(32985348833280, '30 TB', 'Google AI Ultra')}${quota('30 TB', 32985348833280)}`;
  assert.equal(parseMembership(ultra).tier, 'ultra');
  // Free account seeing an upgrade offer: 15 GB quota → no plan.
  assert.equal(parseMembership(`${card(2199023255552, '2 TB', 'Google AI Pro')}${quota('15 GB', 16106127360)}`), null);
  // No quota on the page at all → no plan.
  assert.equal(parseMembership(card(2199023255552, '2 TB', 'Google AI Pro')), null);
  // Paid storage, unknown card → plain Google One.
  assert.equal(parseMembership(quota('100 GB', 107374182400)).tier, 'one');
});

test('finds the current letter avatar next to the account id', () => {
  const page = String.raw`x,'Fff','1083459','https:\/\/lh3.googleusercontent.com\/a\/ACg8ocJHfNABJ9DIgBsPrRfdpLnv\x3dmo-il',[1]`;
  assert.equal(parseCurrentPhoto(page, '1083459'), 'https://lh3.googleusercontent.com/a/ACg8ocJHfNABJ9DIgBsPrRfdpLnv=s96-c');
  assert.equal(parseCurrentPhoto(page, '999'), '');
});
