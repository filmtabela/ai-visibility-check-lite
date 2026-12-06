'use strict';

// Minimal robots.txt reader: enough to answer "may this bot fetch the homepage?"

function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let cur = null;
  let lastWasAgent = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    const val = line.slice(i + 1).trim();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) {
        cur = { agents: [], rules: [] };
        groups.push(cur);
      }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      if (cur) cur.rules.push([key, val]);
      lastWasAgent = false;
    } else if (key === 'sitemap') {
      if (val) sitemaps.push(val);
      lastWasAgent = false;
    } else {
      lastWasAgent = false;
    }
  }
  return { groups, sitemaps };
}

// Returns true if `bot` may fetch the homepage ("/"). A bot's own group wins over "*".
// Within a group the longest matching rule wins; on a tie, Allow wins.
function botAllowed(parsed, bot) {
  const name = bot.toLowerCase();
  const own = parsed.groups.filter((g) => g.agents.includes(name));
  const star = parsed.groups.filter((g) => g.agents.includes('*'));
  const use = own.length ? own : star;
  if (!use.length) return true;
  let best = { len: -1, allow: true };
  for (const g of use) {
    for (const [kind, path] of g.rules) {
      if (!path) continue; // "Disallow:" with no value means allow everything
      const matchesRoot = path === '/' || path === '/*' || path === '*';
      if (!matchesRoot) continue;
      const len = path.length;
      const allow = kind === 'allow';
      if (len > best.len || (len === best.len && allow)) best = { len, allow };
    }
  }
  return best.allow;
}

module.exports = { parseRobots, botAllowed };
