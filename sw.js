// O Aurion funciona só online (decisão do dono). Este arquivo existe para o navegador
// oferecer "Instalar app" / "Adicionar à tela inicial". Ele não guarda nada no aparelho.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
