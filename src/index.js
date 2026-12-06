'use strict';

const { safeFetch, normalizeUrl } = require('./fetcher');
const { analyze } = require('./analyze');

// Fetches the homepage plus robots.txt, sitemap.xml and llms.txt, then scores them.
async function checkSite(input) {
  const target = normalizeUrl(input);
  const page = await safeFetch(target.toString());
  if (page.status >= 400) {
    const e = new Error(`The website answered with an error (${page.status}).`);
    e.code = 'HTTP_ERROR';
    throw e;
  }
  const origin = new URL(page.url).origin;

  // Supporting files: a failure here is normal, not an error.
  const soft = async (path, max) => {
    try {
      const r = await safeFetch(origin + path, { maxBytes: max });
      return r.status === 200 ? r : null;
    } catch (e) {
      return null;
    }
  };
  const [robots, sitemap, llms] = await Promise.all([
    soft('/robots.txt', 200 * 1024),
    soft('/sitemap.xml', 200 * 1024),
    soft('/llms.txt', 100 * 1024),
  ]);

  const looksLikeHtml = (r) => r && /<html|<!doctype/i.test(r.body.slice(0, 500));
  const robotsText = robots && !looksLikeHtml(robots) ? robots.body : null;
  const sitemapOk = !!(sitemap && /<(urlset|sitemapindex)\b/i.test(sitemap.body));
  const sitemapInRobots = /^\s*sitemap\s*:/im.test(robotsText || '');

  const result = analyze({
    url: page.url,
    html: page.body,
    robots: robotsText,
    hasSitemap: sitemapOk || sitemapInRobots,
    hasLlmsTxt: !!(llms && !looksLikeHtml(llms)),
  });
  return { url: page.url, ...result };
}

module.exports = { checkSite, analyze };
