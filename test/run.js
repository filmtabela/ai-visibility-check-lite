'use strict';

const assert = require('assert');
const { parseRobots, botAllowed } = require('../src/robots');
const { analyze } = require('../src/analyze');
const { normalizeUrl, isPrivateIp } = require('../src/fetcher');

let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log('ok  ' + name);
};

// ---- robots.txt
test('no robots.txt allows everything', () => {
  assert.strictEqual(botAllowed(parseRobots(''), 'OAI-SearchBot'), true);
});
test('"User-agent: * / Disallow: /" blocks every bot', () => {
  assert.strictEqual(botAllowed(parseRobots('User-agent: *\nDisallow: /'), 'PerplexityBot'), false);
});
test('a bot-specific group beats the wildcard group', () => {
  const r = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: PerplexityBot\nAllow: /');
  assert.strictEqual(botAllowed(r, 'PerplexityBot'), true);
  assert.strictEqual(botAllowed(r, 'OAI-SearchBot'), false);
});
test('empty Disallow means allow', () => {
  assert.strictEqual(botAllowed(parseRobots('User-agent: *\nDisallow:'), 'ClaudeBot'), true);
});
test('Disallow of a sub-folder does not block the homepage', () => {
  assert.strictEqual(botAllowed(parseRobots('User-agent: *\nDisallow: /admin/'), 'GPTBot'), true);
});
test('stacked user-agent lines share one group', () => {
  const r = parseRobots('User-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /');
  assert.strictEqual(botAllowed(r, 'GPTBot'), false);
  assert.strictEqual(botAllowed(r, 'ClaudeBot'), false);
  assert.strictEqual(botAllowed(r, 'OAI-SearchBot'), true);
});

// ---- scoring
const GOOD = `<!doctype html><html lang="en"><head>
<title>Smile Dental Clinic | Family Dentist in Leeds</title>
<meta name="description" content="Family dentist in Leeds offering check-ups, whitening and emergency appointments for adults and children.">
<link rel="canonical" href="https://smile.example/">
<meta property="og:title" content="Smile Dental"><meta property="og:description" content="Dentist"><meta property="og:image" content="x.png">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Dentist","name":"Smile Dental"}</script>
</head><body><h1>Smile Dental Clinic</h1><a href="tel:+441130000000">Call us</a>
<p>${'We provide friendly dental care for the whole family in Leeds. '.repeat(30)}</p></body></html>`;

test('a well-built site scores 100', () => {
  const r = analyze({ url: 'https://smile.example/', html: GOOD, robots: 'User-agent: *\nAllow: /', hasSitemap: true, hasLlmsTxt: true });
  assert.strictEqual(r.score, 100);
  assert.strictEqual(r.total, 100);
  assert.strictEqual(r.band, 'Strong');
});
test('blocking AI search bots loses points and gives advice', () => {
  const r = analyze({ url: 'https://smile.example/', html: GOOD, robots: 'User-agent: *\nDisallow: /', hasSitemap: true, hasLlmsTxt: true });
  assert.strictEqual(r.score, 76);
  assert.ok(r.checks.find((c) => c.id === 'bot_OAI-SearchBot').advice.includes('robots.txt'));
});
test('blocking only training bots does not reduce the score', () => {
  const r = analyze({ url: 'https://smile.example/', html: GOOD, robots: 'User-agent: GPTBot\nDisallow: /', hasSitemap: true, hasLlmsTxt: true });
  assert.strictEqual(r.score, 100);
  assert.strictEqual(r.trainingBots.find((b) => b.bot === 'GPTBot').allowed, false);
});
test('a script-only page is flagged as unreadable', () => {
  const html = '<html><head><title>App</title></head><body><div id="root"></div><script>render()</script></body></html>';
  const r = analyze({ url: 'https://app.example/', html, robots: null, hasSitemap: false, hasLlmsTxt: false });
  assert.strictEqual(r.checks.find((c) => c.id === 'content').status, 'fail');
  assert.strictEqual(r.band, 'Hard for AI to find');
});
test('noindex is penalised', () => {
  const html = GOOD.replace('</head>', '<meta name="robots" content="noindex,follow"></head>');
  const r = analyze({ url: 'https://smile.example/', html, robots: '', hasSitemap: true, hasLlmsTxt: true });
  assert.strictEqual(r.checks.find((c) => c.id === 'noindex').points, 0);
});
test('broken JSON-LD does not crash and does not count', () => {
  const html = GOOD.replace('{"@context"', '{broken');
  const r = analyze({ url: 'https://smile.example/', html, robots: '', hasSitemap: true, hasLlmsTxt: true });
  assert.strictEqual(r.checks.find((c) => c.id === 'schema').points, 0);
});

// ---- safety of the fetcher
test('private and local addresses are rejected', () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '172.16.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1']) {
    assert.strictEqual(isPrivateIp(ip), true, ip);
  }
  assert.strictEqual(isPrivateIp('8.8.8.8'), false);
});
test('URL input is normalised and unsafe forms are refused', () => {
  assert.strictEqual(normalizeUrl('example.com').toString(), 'https://example.com/');
  for (const bad of ['', 'ftp://example.com', 'https://user:pw@example.com', 'https://example.com:8080']) {
    assert.throws(() => normalizeUrl(bad), undefined, bad);
  }
});

console.log(`\n${passed} tests passed`);
