const test = require('node:test');
const assert = require('node:assert/strict');
const {
  googleExternalUrl,
  isGoogleAuthRejectedUrl,
} = require('../electron/main/google-auth.cjs');

test('Google external destinations are fixed HTTPS allowlisted URLs', () => {
  for (const action of ['signin', 'account', 'signout', 'help', 'setup']) {
    const url = new URL(googleExternalUrl(action));
    assert.equal(url.protocol, 'https:');
    assert.ok(url.hostname.endsWith('google.com'));
  }
  assert.equal(googleExternalUrl('https://evil.example/'), null);
  assert.equal(googleExternalUrl('../signin'), null);
});

test('detects Google embedded-user-agent rejection pages only', () => {
  assert.equal(isGoogleAuthRejectedUrl('https://accounts.google.com/v3/signin/rejected?continue=x'), true);
  assert.equal(isGoogleAuthRejectedUrl('https://accounts.google.com/signin/rejected'), true);
  assert.equal(isGoogleAuthRejectedUrl('https://accounts.google.com/o/oauth2/auth?error=disallowed_useragent'), true);
  assert.equal(isGoogleAuthRejectedUrl('https://accounts.google.com/AccountChooser'), false);
  assert.equal(isGoogleAuthRejectedUrl('https://evil.example/signin/rejected'), false);
  assert.equal(isGoogleAuthRejectedUrl('not a url'), false);
});
