/* Guarda o app no tablet para abrir mesmo sem internet.
   Página: tenta a internet primeiro (pega a versão nova) e cai na cópia guardada se não houver rede.
   Arquivos fixos (ícones, manifesto): usa a cópia guardada. */
const CACHE = 'etiquetas-v4';
const FILES = ['./', './index.html', './argox.js', './app.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function guardar(req, res){
  if(res && res.ok){ const copia = res.clone(); caches.open(CACHE).then(c => c.put(req, copia)); }
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if(req.mode === 'navigate'){
    e.respondWith(fetch(req).then(res => guardar(req, res))
      .catch(() => caches.match(req).then(m => m || caches.match('./index.html'))));
    return;
  }
  e.respondWith(caches.match(req).then(m => m || fetch(req).then(res => guardar(req, res))));
});
