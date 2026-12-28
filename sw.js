// Lets the town open without internet. With internet, the newest files always win.
const CACHE = 'vespera-town';

self.addEventListener('install', () => self.skipWaiting());

// The page sends the files it used (see js/app.js). All are kept together or none, so versions never mix.
async function keep(files) {
  const cache = await caches.open(CACHE);
  await cache.addAll(files);
  for (const { url } of await cache.keys()) if (!files.includes(url)) await cache.delete(url);
}
self.addEventListener('message', (event) => event.waitUntil(keep(event.data)));

// The page itself is kept under its folder address.
async function saved(request) {
  const cache = await caches.open(CACHE);
  return cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
}

// Each time the page opens, this decides between the internet and the copy, for all its files.
const PATIENCE = 5000;   // milliseconds
let useCopy = false;
async function answer(request) {
  // "no-cache" asks the site whether the file has changed, so an update shows at once.
  // It asks by address: with the request itself, the browser may still give the old page it remembers.
  const online = () => fetch(request.url, { cache: 'no-cache' });
  if (request.mode === 'navigate') {
    const late = new Promise((_, stop) => setTimeout(stop, PATIENCE));
    try {
      const page = await Promise.race([online(), late]);
      useCopy = false;
      return page;
    } catch { useCopy = true; }
  }
  const copy = useCopy && await saved(request);
  return copy || online().catch(async () => await saved(request) ?? Response.error());
}
self.addEventListener('fetch', (event) => {
  if (event.request.method === 'GET') event.respondWith(answer(event.request));
});
