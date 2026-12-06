#!/usr/bin/env node
'use strict';

const fs = require('fs');
const { checkSite } = require('../src');

const args = process.argv.slice(2);
const json = args.includes('--json');
const flagValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const minScoreRaw = flagValue('--min-score');
const minScore = minScoreRaw === undefined ? null : Number(minScoreRaw);
const valueArgs = new Set([minScoreRaw].filter(Boolean));
const target = args.find((a) => !a.startsWith('--') && !valueArgs.has(a));

if (!target || (minScoreRaw !== undefined && !Number.isFinite(minScore))) {
  console.error(
    'Usage: node bin/check.js <website> [--json] [--min-score N]\n' +
      'Example: node bin/check.js example.com --min-score 70\n' +
      '--min-score N  exit with code 1 if the score is below N (for CI).'
  );
  process.exit(2);
}

// Markdown report, shown on the GitHub Actions run page when available.
function markdown(r) {
  const icon = { pass: 'PASS', warn: 'PART', fail: 'FAIL' };
  let md = `## AI visibility check: ${r.url}\n\n**Score: ${r.score}/${r.total} (${r.band})**\n\n`;
  md += '| Result | Check | Points |\n|---|---|---|\n';
  for (const c of r.checks) md += `| ${icon[c.status]} | ${c.label} | ${c.points}/${c.max} |\n`;
  const todo = r.checks.filter((c) => c.advice);
  if (todo.length) md += '\n### What to fix\n' + todo.map((c) => `- **${c.label}:** ${c.advice}`).join('\n') + '\n';
  return md;
}

checkSite(target)
  .then((r) => {
    if (process.env.GITHUB_STEP_SUMMARY) {
      try {
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown(r) + '\n');
      } catch (e) {
        /* summary is a bonus, never fail the check because of it */
      }
    }
    if (process.env.GITHUB_OUTPUT) {
      try {
        fs.appendFileSync(process.env.GITHUB_OUTPUT, `score=${r.score}\nband=${r.band}\n`);
      } catch (e) {
        /* same: optional */
      }
    }
    if (json) {
      console.log(JSON.stringify(r, null, 2));
    } else {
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
    }
    if (minScore !== null && r.score < minScore) {
      console.error(`Score ${r.score} is below the required minimum of ${minScore}.`);
      process.exit(1);
    }
  })
  .catch((e) => {
    console.error('Could not check that site: ' + e.message);
    process.exit(1);
  });
