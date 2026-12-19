// build.mjs 가 이 파일로 app/sw.js 를 만든다. app/sw.js 를 직접 고치지 말 것.
const CACHE = 'voca30-448292f6a8';
const FILES = ["./","index.html","style.css","app.js","logic.js","words.js","manifest.webmanifest","icon-192.png","icon-512.png"];
// 음성은 DAY를 처음 열 때 받아 저장한다. 내용이 바뀐 DAY만 파일 이름이 달라져 다시 받는다.
const AUDIO_CACHE = 'voca30-audio';
const AUDIO = ["audio/day-01-076178c39c.bin","audio/day-02-589203dc9a.bin","audio/day-03-d7b806bab0.bin","audio/day-04-0982e7e294.bin","audio/day-05-3e0d2e1d0b.bin","audio/day-06-1c243efa80.bin","audio/day-07-d865b1b908.bin","audio/day-08-f5c096a116.bin","audio/day-09-49845aff83.bin","audio/day-10-ac3094f031.bin","audio/day-11-13ae4772be.bin","audio/day-12-d0b096d3c6.bin","audio/day-13-49ed3cd9be.bin","audio/day-14-f88a28bccd.bin","audio/day-15-6d0ab1721e.bin","audio/day-16-d5dafab755.bin","audio/day-17-c6a7743aa3.bin","audio/day-18-3558109174.bin","audio/day-19-35834e2d09.bin","audio/day-20-85da20f862.bin","audio/day-21-1fa760f321.bin","audio/day-22-9ae412bbcf.bin","audio/day-23-c0d8df9a48.bin","audio/day-24-6013929043.bin","audio/day-25-4cee07e9d8.bin","audio/day-26-c16a89b1bb.bin","audio/day-27-4352970e6d.bin","audio/day-28-f40f7246bf.bin","audio/day-29-d9977d88f9.bin","audio/day-30-29e3d3edae.bin"];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('voca30-') && k !== CACHE && k !== AUDIO_CACHE).map((k) => caches.delete(k))))
      .then(() => caches.open(AUDIO_CACHE))
      .then(async (c) => {
        const keep = new Set(AUDIO.map((f) => new URL(f, self.registration.scope).href));
        await Promise.all((await c.keys()).filter((r) => !keep.has(r.url)).map((r) => c.delete(r)));
      })
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (e.request.url.includes('/audio/')) {
    e.respondWith(audio(e));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});

async function audio(e) {
  const cache = await caches.open(AUDIO_CACHE);
  const hit = await cache.match(e.request);
  if (hit) return hit;
  const res = await fetch(e.request);
  if (res.ok) e.waitUntil(cache.put(e.request, res.clone()));
  return res;
}
