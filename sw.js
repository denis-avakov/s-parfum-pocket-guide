'use strict';
importScripts('./offline-release.js');

const scope = self.registration.scope;
const at = name => new URL(name, scope).href;
const cachePrefix = 's-parfum:' + scope + ':';
const release = cachePrefix + offlineVersion;
const marker = at('./.offline-ready');
const paths = new Map(Object.keys(offlineFiles).map(name => [at(name), name]));
let installing;

async function savedCount() {
  if (!await caches.has(release)) return 0;
  const cache = await caches.open(release);
  const ready = await cache.match(marker);
  if (!ready) return 0;
  const keys = new Set((await cache.keys()).map(request => request.url));
  if (![...paths.keys()].every(url => keys.has(url))) return 0;
  return Number(await ready.text());
}

async function downloadRelease() {
  const saved = await savedCount();
  if (saved) return saved;
  // Reuse large, unchanged catalogs on slow mobile connections. Only trust
  // cached bytes that match this release's digest, just like network responses.
  const keys = await caches.keys();
  const last = keys.reverse().find(key=>key.startsWith(cachePrefix) && key!==release);
  const previous = last && await caches.open(last);
  async function valid(response,expected) {
    if (!response?.ok) return false;
    const body = await response.clone().arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',body));
    return Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')===expected;
  }
  // Validate all responses before committing the ready marker. A partial rollout
  // or interrupted transfer must never replace a working offline installation.
  const entries = await Promise.all(Object.entries(offlineFiles).map(async ([name, expected]) => {
    const url = at(name);
    const prior = previous && await previous.match(url);
    if (await valid(prior,expected)) return {name,url,response:prior};
    const response = await fetch(url, {cache:'reload', redirect:'error'});
    if (!await valid(response,expected)) throw new Error('Incomplete release: ' + name);
    return {name, url, response};
  }));
  const catalog = await entries.find(entry => entry.name === 'catalog.json').response.clone().json();
  if (!Array.isArray(catalog) || !catalog.length || !catalog.every(row => row.code && row.title)) {
    throw new Error('Invalid catalog');
  }
  const cache = await caches.open(release);
  await Promise.all(entries.map(entry => cache.put(entry.url, entry.response)));
  await cache.put(marker, new Response(String(catalog.length)));
  return catalog.length;
}

function ensureRelease() {
  if (!installing) installing = downloadRelease().finally(() => { installing = null; });
  return installing;
}

self.addEventListener('install', event => {
  // Telegram may keep a hidden webview alive. Never wait for every tab to
  // close, but only take over when the complete offline copy is ready.
  event.waitUntil(ensureRelease().then(()=>self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await ensureRelease();
    await self.clients.claim();
    const previous = (await caches.keys()).filter(name => name.startsWith(cachePrefix) && name !== release);
    await Promise.all(previous.map(name => caches.delete(name)));
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const clean = url.origin + url.pathname;
  const name = clean === scope && event.request.mode === 'navigate' ? 'index.html' : paths.get(clean);
  if (!name) return;
  event.respondWith((async () => {
    const cache = await caches.open(release);
    return await cache.match(at(name)) || fetch(event.request);
  })());
});
self.addEventListener('message', event => {
  if (event.data !== 'offline-status' || !event.ports[0]) return;
  event.waitUntil((async () => {
    let count = 0;
    try { count = await ensureRelease(); } catch { /* Send a truthful status after a failed download. */ }
    event.ports[0].postMessage({count});
  })());
});
