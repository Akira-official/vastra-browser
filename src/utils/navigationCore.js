export function isUrlLike(input) {
  const value = (input || '').trim();
  if (!value || /\s/.test(value)) return false;
  if (/^[a-z][a-z0-9+.-]*:(\/\/|[^/])/i.test(value)) return true;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(value)) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(value)) return true;
  if (/^\[[0-9a-f:]+\](:\d+)?(\/.*)?$/i.test(value)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(value);
}

export function isLocalHost(input) {
  const authority = input.replace(/^\/\//, '').split('/')[0].toLowerCase();
  const host = authority.startsWith('[')
    ? authority.slice(0, authority.indexOf(']') + 1)
    : authority.split(':')[0];
  return host === 'localhost'
    || host === '127.0.0.1'
    || host === '0.0.0.0'
    || host === '::1'
    || host === '[::1]'
    || host.endsWith('.local')
    || /^10\./.test(host)
    || /^192\.168\./.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

export function resolveNavigationInput(input, searchUrlFor) {
  const value = (input || '').trim();
  if (!value) return null;
  if (isUrlLike(value)) {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return value;
    if (isLocalHost(value)) return `http://${value}`;
    if (/^[a-z][a-z0-9+.-]*:[^\d]/i.test(value)) return value;
    return `https://${value}`;
  }
  return searchUrlFor(value);
}

export function prettyLabel(urlValue) {
  try {
    const url = new URL(urlValue);
    return url.hostname.replace(/^www\./, '') + (url.pathname && url.pathname !== '/' ? url.pathname : '');
  } catch { return urlValue; }
}
