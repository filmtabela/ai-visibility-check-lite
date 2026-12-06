'use strict';

// SSRF-safe fetcher: public http(s) hosts only, ports 80/443, max 4 redirects,
// every redirect hop re-validated, response size and time capped.

const dns = require('dns').promises;
const net = require('net');

const { SITE_URL } = require('./config');
const UA = `AIVisibilityCheckLite/1.0 (+${SITE_URL})`;
const MAX_BYTES = 1.5 * 1024 * 1024;
const TIMEOUT_MS = 8000;

function fail(code, msg) {
  const e = new Error(msg);
  e.code = code;
  return e;
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === '::1' || l === '::') return true;
    if (/^f[cd]/.test(l) || /^fe[89ab]/.test(l)) return true;
    const mapped = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return false;
  }
  return true;
}

async function assertPublic(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || /\.(localhost|local|internal)$/.test(host)) {
    throw fail('NOT_PUBLIC', 'That address is not a public website.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw fail('NOT_PUBLIC', 'That address is not a public website.');
    return;
  }
  if (!host.includes('.')) throw fail('NOT_PUBLIC', 'That address is not a public website.');
  let addrs;
  try {
    addrs = await dns.lookup(host, { all: true });
  } catch (e) {
    throw fail('DNS', 'That website could not be found.');
  }
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
    throw fail('NOT_PUBLIC', 'That address is not a public website.');
  }
}

function normalizeUrl(input) {
  let s = String(input || '').trim();
  if (!s) throw fail('INVALID_URL', 'Please enter a website address.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try {
    u = new URL(s);
  } catch (e) {
    throw fail('INVALID_URL', 'That does not look like a website address.');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw fail('INVALID_URL', 'Only http and https addresses are supported.');
  }
  if (u.username || u.password) throw fail('INVALID_URL', 'Addresses with logins are not supported.');
  if (u.port && u.port !== '80' && u.port !== '443') throw fail('INVALID_URL', 'Unusual ports are not supported.');
  u.hash = '';
  return u;
}

async function safeFetch(url, { maxBytes = MAX_BYTES, timeoutMs = TIMEOUT_MS } = {}) {
  let current = new URL(url);
  const started = Date.now();
  for (let hop = 0; hop <= 4; hop++) {
    await assertPublic(current.hostname);
    const left = timeoutMs - (Date.now() - started);
    if (left <= 0) throw fail('TIMEOUT', 'The website took too long to answer.');
    let res;
    try {
      res = await fetch(current.toString(), {
        redirect: 'manual',
        headers: { 'user-agent': UA, accept: 'text/html,text/plain,application/xml;q=0.9,*/*;q=0.5' },
        signal: AbortSignal.timeout(left),
      });
    } catch (e) {
      throw fail(e.name === 'TimeoutError' ? 'TIMEOUT' : 'UNREACHABLE', 'The website could not be reached.');
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location'), current);
      if (current.protocol !== 'http:' && current.protocol !== 'https:') {
        throw fail('UNREACHABLE', 'The website redirected somewhere unsupported.');
      }
      continue;
    }
    const reader = res.body ? res.body.getReader() : null;
    const chunks = [];
    let size = 0;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > maxBytes) {
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    }
    return {
      url: current.toString(),
      status: res.status,
      contentType: res.headers.get('content-type') || '',
      body: Buffer.concat(chunks).toString('utf8'),
    };
  }
  throw fail('UNREACHABLE', 'The website redirected too many times.');
}

module.exports = { safeFetch, normalizeUrl, isPrivateIp };
