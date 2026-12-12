// Vastra's website. Release notes, privacy policy and terms live there, so
// the browser and the site never disagree about what changed.
export const SITE = 'https://vastra.vyomagroup.online';

export const siteUrl = {
  home: () => `${SITE}/`,
  changelog: (version) => `${SITE}/changelog.html${version ? `#v${String(version).replace(/^v/, '')}` : ''}`,
  privacy: () => `${SITE}/privacy.html`,
  terms: () => `${SITE}/terms.html`,
  download: () => `${SITE}/download.html`,
};
