import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const root = path.resolve('dist/client');
async function walk(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(p)));
    else files.push(p);
  }
  return files;
}
const files = (await walk(root)).filter(
  (p) => !p.endsWith('sw.js') && !p.endsWith('.map'),
);
const assets = files.map(
  (p) => '/' + path.relative(root, p).split(path.sep).join('/'),
);
const hash = createHash('sha256');
for (const p of files) hash.update(await readFile(p));
const version = hash.digest('hex').slice(0, 12);
await writeFile(
  path.join(root, 'sw.js'),
  `
const CACHE='folio-${version}';
const ASSETS=${JSON.stringify(assets)};
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(ASSETS);await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('folio-')&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==self.location.origin)return;
 // Only the static app shell is cached. Supabase, auth responses and private files never enter Cache Storage.
 if(event.request.mode==='navigate'&&url.pathname==='/'){
  event.respondWith(fetch(event.request).catch(async()=>{const c=await caches.open(CACHE);return await c.match('/index.html')||Response.error()}));return;
 }
 if(ASSETS.includes(url.pathname))event.respondWith((async()=>{const c=await caches.open(CACHE);return await c.match(url.pathname)||fetch(event.request)})());
});
`,
);
console.log('PWA precache:', assets.length, 'assets, version', version);
