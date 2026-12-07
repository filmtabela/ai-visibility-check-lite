# AI Visibility Check (Lite)

A free, open-source tool that shows how ready a website is to be **found, trusted and recommended by AI assistants** such as ChatGPT, Perplexity, Claude and Google AI.

More and more customers ask an AI instead of searching Google. If your site blocks AI crawlers, hides its text behind JavaScript, or says nothing structured about your business, the AI has little to work with, and recommends someone else.

This tool reads your public homepage, `robots.txt`, `sitemap.xml` and `llms.txt`, then gives a score out of 100 with plain-English advice for every check that did not pass.

**Prefer a web page?** Use the free hosted version at [check.ftech.co.in](https://check.ftech.co.in) (English, Spanish, Portuguese, Arabic and Chinese).

## Quick start

```
git clone https://github.com/filmtabela/ai-visibility-check-lite
cd ai-visibility-check-lite
node bin/check.js yourbusiness.com
```

Example output:

```
AI visibility check: https://example.com/
Score: 62/100  (Partly ready)

[PASS] ChatGPT search may read your site (OAI-SearchBot)  6/6
[FAIL] Sitemap found  0/8
       -> Add a sitemap.xml and list it in robots.txt so crawlers can find all your pages.
[PART] Clear page title  3/6
       -> Give the homepage a title of 10-70 characters that says what you do and where.
...
```

## Run it

You need [Node.js](https://nodejs.org) 18 or newer. There is nothing to install.

```
node bin/check.js yourbusiness.com
```

Add `--json` for machine-readable output:

```
node bin/check.js yourbusiness.com --json
```

Use it from your own code:

```js
const { checkSite } = require('./src');
const result = await checkSite('yourbusiness.com');
console.log(result.score, result.band);
```

## Use it as a GitHub Action

Check your site every week, and fail the build if the score drops. Add this file to your own repo as `.github/workflows/ai-visibility.yml`:

```yaml
name: AI visibility
on:
  schedule:
    - cron: '0 6 * * 1'   # every Monday
  workflow_dispatch:
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: filmtabela/ai-visibility-check-lite@main
        with:
          url: yourbusiness.com
          min-score: 70
```

The full report appears on the run page, with advice for every check that did not pass. Leave out `min-score` to only report. The step also gives you `score` and `band` as outputs.

From the command line, `--min-score 70` does the same: it exits with code 1 when the score is lower.

## What it checks (100 points)

| Area | Points |
|---|---|
| AI search bots allowed in robots.txt (OAI-SearchBot, ChatGPT-User, PerplexityBot, Claude-SearchBot) | 24 |
| Structured data describing your business (JSON-LD) | 12 |
| Readable text without JavaScript | 10 |
| Sitemap | 8 |
| Page title, meta description, one h1 | 17 |
| Not blocked by a noindex tag | 6 |
| https, contact details, social preview tags, canonical link, page language, llms.txt | 23 |

AI **training** crawlers (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended) are reported but **not scored**. Blocking them is a legitimate choice and does not stop AI search from finding you.

## Reading the score

| Score | Band | Meaning |
|---|---|---|
| 80 to 100 | Strong | AI assistants can read and describe your site. Fix the remaining items when convenient. |
| 55 to 79 | Partly ready | The basics work, but gaps make you harder to recommend. |
| 0 to 54 | Hard for AI to find | Fix the failed checks first, starting with the ones worth the most points. |

Exit codes: `0` success, `1` the site could not be checked or the score is below `--min-score`, `2` wrong usage.

## What it does not do

It measures readiness for AI search. It does **not** ask ChatGPT or any other AI about your business, so it cannot tell you what an AI currently says. Use the check as a starting point, then ask the assistants directly.

## Limits

- It reads the homepage only, not every page of your site.
- It does not run JavaScript. If your text only appears after scripts run, the "Readable text" check will tell you, because most AI crawlers cannot see it either.
- Each request is capped at 8 seconds and 1.5 MB.
- Sites that block automated requests (for example with a bot-protection page) may return an error instead of a score. That is a limit of the check, not a verdict on your site.

## Safety

The tool only fetches public websites. It refuses private, local and internal addresses, limits redirects, response size and time, and re-checks every redirect.

## Tests

```
node test/run.js
```

The tests use fixtures and need no internet connection.

## Want it fixed, not just measured?

A score tells you what is wrong. [FortuneTech](https://ftech.co.in) fixes it for you: structured data, crawler access, content AI can read, and ongoing monitoring. Email hello@ftech.co.in.

## Contributing

Issues and pull requests are welcome. Keep the tool dependency-free, add a test in `test/run.js` for every change to a check, and run `node test/run.js` before you open a pull request.

## Licence

GNU Affero General Public License v3.0 or later. You may use, change and share this code, including running it as a web service, as long as your version is released under the same licence.
