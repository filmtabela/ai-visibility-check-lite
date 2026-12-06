#!/usr/bin/env node
'use strict';

const { checkSite } = require('../src');

const args = process.argv.slice(2);
const json = args.includes('--json');
const target = args.find((a) => !a.startsWith('--'));

if (!target) {
  console.error('Usage: node bin/check.js <website> [--json]\nExample: node bin/check.js example.com');
  process.exit(2);
}

checkSite(target)
  .then((r) => {
    if (json) return console.log(JSON.stringify(r, null, 2));
    const icon = { pass: 'PASS', warn: 'PART', fail: 'FAIL' };
    console.log(`\nAI visibility check: ${r.url}`);
    console.log(`Score: ${r.score}/${r.total}  (${r.band})\n`);
    for (const c of r.checks) {
      console.log(`[${icon[c.status]}] ${c.label}  ${c.points}/${c.max}`);
      if (c.advice) console.log(`       -> ${c.advice}`);
    }
    const blocked = r.trainingBots.filter((b) => !b.allowed).map((b) => b.label);
    console.log('\nAI training crawlers (not scored): ' + (blocked.length ? 'blocked for ' + blocked.join(', ') : 'all allowed'));
    console.log('\nThis measures how ready a site is for AI search. It does not query ChatGPT directly.\n');
  })
  .catch((e) => {
    console.error('Could not check that site: ' + e.message);
    process.exit(1);
  });
