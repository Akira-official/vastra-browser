'use strict';

const GOOGLE_EXTERNAL_URLS = Object.freeze({
  signin: 'https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fmyaccount.google.com%2F',
  account: 'https://myaccount.google.com/',
  signout: 'https://accounts.google.com/Logout',
  help: 'https://support.google.com/accounts/answer/7675428',
  setup: 'https://console.cloud.google.com/apis/credentials',
});

function googleExternalUrl(action) {
  return GOOGLE_EXTERNAL_URLS[action] || null;
}

function isGoogleAuthRejectedUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' || url.hostname !== 'accounts.google.com') return false;
    const path = url.pathname.toLowerCase();
    return /\/(?:v\d+\/)?signin\/rejected(?:\/|$)/.test(path)
      || url.searchParams.get('error') === 'disallowed_useragent';
  } catch {
    return false;
  }
}

// Sign-in pages of the big identity providers. Vastra treats them as hands-off:
// no DevTools-protocol debugger attached, no request-header rewriting, real
// popups so `window.opener` survives, and Helix can never read or act on them.
const IDENTITY_HOSTS = new Set([
  'accounts.google.com',
  'accounts.youtube.com',
  'login.microsoftonline.com',
  'login.live.com',
  'login.microsoft.com',
  'appleid.apple.com',
  'idmsa.apple.com',
]);
const IDENTITY_PATHS = [
  { host: 'github.com', path: /^\/(?:login|session|sessions\/)/ },
  { host: 'www.facebook.com', path: /^\/(?:login|v\d+\.\d+\/dialog\/oauth|dialog\/oauth)/ },
];

function isIdentityUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    if (IDENTITY_HOSTS.has(host)) return true;
    return IDENTITY_PATHS.some((rule) => rule.host === host && rule.path.test(url.pathname));
  } catch {
    return false;
  }
}

function isGoogleIdentityUrl(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'accounts.google.com' || host === 'accounts.youtube.com';
  } catch {
    return false;
  }
}

module.exports = {
  GOOGLE_EXTERNAL_URLS,
  googleExternalUrl,
  isGoogleAuthRejectedUrl,
  isIdentityUrl,
  isGoogleIdentityUrl,
};
