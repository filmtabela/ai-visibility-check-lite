'use strict';

// Scoring engine. Pure functions, no network, so it can be tested with fixtures.
// Input: the fetched pieces of a site. Output: a score out of 100 and a list of checks.

const { parseRobots, botAllowed } = require('./robots');

// Bots that decide whether an AI assistant can find and cite you today.
const SEARCH_BOTS = [
  ['OAI-SearchBot', 'ChatGPT search'],
  ['ChatGPT-User', 'ChatGPT browsing'],
  ['PerplexityBot', 'Perplexity'],
  ['Claude-SearchBot', 'Claude search'],
];
// Training crawlers. Blocking these is a choice, so they are reported but not scored.
const TRAINING_BOTS = [
  ['GPTBot', 'OpenAI training'],
  ['ClaudeBot', 'Anthropic training'],
  ['Google-Extended', 'Google Gemini training'],
  ['Applebot-Extended', 'Apple AI training'],
];

const ORG_TYPES = /^(Organization|LocalBusiness|Corporation|Person|Store|Restaurant|ProfessionalService|MedicalBusiness|LegalService|Dentist|Physician|Product|Service|WebSite)$/i;

function decode(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function metaContent(html, attr, name) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const a = tag.match(new RegExp(attr + '\\s*=\\s*["\']([^"\']+)["\']', 'i'));
    if (a && a[1].toLowerCase() === name.toLowerCase()) {
      const c = tag.match(/content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i);
      return c ? decode(c[1] !== undefined ? c[1] : c[2]) : '';
    }
  }
  return null;
}

function jsonLdTypes(html) {
  const types = [];
  const re = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    try {
      const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) return n.forEach(walk);
        const t = n['@type'];
        if (t) (Array.isArray(t) ? t : [t]).forEach((x) => types.push(String(x)));
        if (n['@graph']) walk(n['@graph']);
      };
      walk(JSON.parse(m[1]));
    } catch (e) {
      /* broken JSON-LD simply does not count */
    }
  }
  return types;
}

function visibleText(html) {
  return decode(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  );
}

function check(id, label, max, points, advice) {
  const status = points >= max ? 'pass' : points > 0 ? 'warn' : 'fail';
  return { id, label, max, points, status, advice: status === 'pass' ? '' : advice };
}

/**
 * @param {object} input
 * @param {string} input.url        final homepage URL
 * @param {string} input.html       homepage HTML
 * @param {string|null} input.robots   robots.txt text, or null if missing
 * @param {boolean} input.hasSitemap
 * @param {boolean} input.hasLlmsTxt
 */
function analyze({ url, html, robots, hasSitemap, hasLlmsTxt }) {
  const checks = [];
  const h = String(html || '');
  const parsed = parseRobots(robots || '');

  // 1. AI search bots (6 points each, 24 total)
  const botReport = [];
  for (const [bot, label] of SEARCH_BOTS) {
    const ok = botAllowed(parsed, bot);
    botReport.push({ bot, label, allowed: ok });
    checks.push(check('bot_' + bot, `${label} may read your site (${bot})`, 6, ok ? 6 : 0,
      `Your robots.txt blocks ${bot}. Remove the Disallow rule if you want ${label} to be able to recommend you.`));
  }
  const trainingReport = TRAINING_BOTS.map(([bot, label]) => ({ bot, label, allowed: botAllowed(parsed, bot) }));

  // 2. Basics
  checks.push(check('sitemap', 'Sitemap found', 8, hasSitemap ? 8 : 0,
    'Add a sitemap.xml and list it in robots.txt so crawlers can find all your pages.'));
  checks.push(check('https', 'Secure connection (https)', 5, /^https:/i.test(url) ? 5 : 0,
    'Serve your site over https.'));

  const title = decode((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
  checks.push(check('title', 'Clear page title', 6,
    title.length >= 10 && title.length <= 70 ? 6 : title ? 3 : 0,
    'Give the homepage a title of 10-70 characters that says what you do and where.'));

  const desc = metaContent(h, 'name', 'description');
  checks.push(check('description', 'Meta description', 6,
    desc && desc.length >= 50 && desc.length <= 170 ? 6 : desc ? 3 : 0,
    'Add a meta description of 50-170 characters that states plainly what you offer.'));

  const h1s = (h.match(/<h1\b/gi) || []).length;
  checks.push(check('h1', 'One main heading (h1)', 5, h1s === 1 ? 5 : h1s > 1 ? 2 : 0,
    'Use exactly one h1 that names your business and what it does.'));

  checks.push(check('canonical', 'Canonical link', 3, /<link\b[^>]*rel\s*=\s*["']canonical["']/i.test(h) ? 3 : 0,
    'Add a canonical link so AI and search engines know your preferred address.'));
  checks.push(check('lang', 'Page language declared', 3, /<html\b[^>]*\blang\s*=/i.test(h) ? 3 : 0,
    'Add a lang attribute to the html tag, for example lang="en".'));

  // 3. Structured data: the strongest signal in this list
  const types = jsonLdTypes(h);
  const hasOrg = types.some((t) => ORG_TYPES.test(t));
  checks.push(check('schema', 'Structured data describing your business (JSON-LD)', 12,
    hasOrg ? 12 : types.length ? 4 : 0,
    'Add JSON-LD with your business name, address, contact details and services (Organization or LocalBusiness). It tells AI exactly who you are.'));

  const og = ['og:title', 'og:description', 'og:image'].filter((p) => metaContent(h, 'property', p)).length;
  checks.push(check('og', 'Social preview tags (Open Graph)', 4, og >= 3 ? 4 : og > 0 ? 2 : 0,
    'Add og:title, og:description and og:image so links to your site preview properly.'));

  // 4. Readable without JavaScript
  const words = visibleText(h).split(' ').filter(Boolean).length;
  checks.push(check('content', 'Readable text on the page (no JavaScript needed)', 10,
    words >= 150 ? 10 : words >= 50 ? 5 : 0,
    `Only ${words} words were readable without running JavaScript. AI crawlers mostly cannot run scripts, so put your key information in the page HTML.`));

  const contact = /href\s*=\s*["'](mailto:|tel:)/i.test(h) || /\b\+?\d[\d\s().-]{8,}\d\b/.test(visibleText(h));
  checks.push(check('contact', 'Contact details visible', 5, contact ? 5 : 0,
    'Show an email, phone number or address in plain text so AI can quote how to reach you.'));

  checks.push(check('llms', 'llms.txt file', 3, hasLlmsTxt ? 3 : 0,
    'Optional: add /llms.txt, a short plain-text summary of your business written for AI assistants.'));

  const noindex = /<meta\b[^>]*name\s*=\s*["']robots["'][^>]*content\s*=\s*["'][^"']*noindex/i.test(h);
  checks.push(check('noindex', 'Page is allowed to be indexed', 6, noindex ? 0 : 6,
    'Your homepage carries a noindex tag, which asks search engines to ignore it. Remove it.'));

  const score = checks.reduce((s, c) => s + c.points, 0);
  const total = checks.reduce((s, c) => s + c.max, 0);
  const band = score >= 80 ? 'Strong' : score >= 55 ? 'Partly ready' : 'Hard for AI to find';
  return { score, total, band, checks, trainingBots: trainingReport, searchBots: botReport };
}

module.exports = { analyze };
