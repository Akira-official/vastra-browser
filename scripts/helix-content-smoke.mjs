import assert from 'node:assert/strict';

const baseUrl = process.env.VASTRA_SMOKE_BASE_URL || 'http://127.0.0.1:9230/api/v1';
const token = process.env.VASTRA_SMOKE_TOKEN || 'vastra-160-live';
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, { headers, ...options });
  const body = await response.json();
  if (!response.ok || body.ok === false) throw new Error(body.error || `${path} failed with ${response.status}`);
  return body.result;
}

async function action(command, args = {}) {
  return request('/action', { method: 'POST', body: JSON.stringify({ command, args }) });
}

async function waitForPage(id) {
  await action('wait.for_load', { id, timeout: 30000 });
  return request(`/observe?id=${encodeURIComponent(id)}&screenshot=false&detail=fast`);
}

async function main() {
  const session = await request('/session');
  assert.equal(session.app.version, '1.8.0');
  const created = [];
  try {
    const article = await action('tab.create', { url: 'https://www.w3.org/WAI/fundamentals/accessibility-intro/', background: true, activate: false });
    created.push(article.id);
    const observedArticle = await waitForPage(article.id);
    assert.equal(observedArticle.activeTab.id, article.id);
    assert.match(observedArticle.page.textSample, /accessibility/i);
    assert.ok(observedArticle.page.textLength > 500);
    assert.ok(Array.isArray(observedArticle.page.headings) && observedArticle.page.headings.length > 0);

    const transcriptFixture = encodeURIComponent(`<!doctype html><title>Transcript fixture</title><h1>AI safety briefing</h1><div data-testid="transcript"><div class="segment"><span class="timestamp">0:00</span><span class="text">Ground every important claim in evidence.</span></div><div class="segment"><span class="timestamp">0:15</span><span class="text">Ask before irreversible actions.</span></div></div>`);
    const media = await action('tab.create', { url: `data:text/html,${transcriptFixture}`, background: true, activate: false });
    created.push(media.id);
    const transcript = await action('media.get_transcript', { id: media.id, language: 'en' });
    assert.equal(transcript.segments.length, 2);
    assert.match(transcript.text, /Ground every important claim in evidence/);
    assert.match(transcript.text, /Ask before irreversible actions/);

    const pdfUrl = 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf';
    const pdfTab = await action('tab.create', { url: pdfUrl, background: true, activate: false });
    created.push(pdfTab.id);
    const pdf = await action('extract.pdf', { id: pdfTab.id, url: pdfUrl, maxPages: 5 });
    assert.equal(pdf.pageCount, 1);
    assert.match(pdf.text, /Dummy PDF file/i);

    console.log(JSON.stringify({
      ok: true,
      version: session.app.version,
      article: { title: observedArticle.page.title, textLength: observedArticle.page.textLength, headings: observedArticle.page.headings.length },
      transcript: { segments: transcript.segments.length, text: transcript.text },
      pdf: { pageCount: pdf.pageCount, extractedPages: pdf.extractedPages, sample: pdf.text.slice(0, 100) },
    }, null, 2));
  } finally {
    await Promise.all(created.map((id) => action('tab.close', { id }).catch(() => {})));
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
