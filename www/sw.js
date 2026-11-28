// Service Worker Oficial SD Vidros & SD MÃ³veis Projetados
// Suporte a PWA, Cache Offline e Alarme de Ponto em Segundo Plano (Mesmo com o App Fechado)

const CACHE_NAME = 'sdv-pwa-v2.6';
const ASSETS_CACHE = [
  '/',
  '/index.html',
  '/cliente.html',
  '/funcionario.html',
  '/login.html',
  '/logo.jpg',
  '/logo_moveis.jpg',
  '/banner.jpg',
  '/banner_moveis.jpg'
];

let alarmesPontoConfig = [
  { hora: '08:00', label: 'Entrada no Trabalho' },
  { hora: '12:00', label: 'SaÃ­da para AlmoÃ§o' },
  { hora: '13:00', label: 'Retorno do AlmoÃ§o' },
  { hora: '17:00', label: 'SaÃ­da / Fim de Expediente' }
];
let colaboradorNome = 'Colaborador';
let alarmesDisparadosHoje = {};
let alarmePontoAtivo = true;
let antecedenciaMinConfig = 5;
let tocarSabadoConfig = false;
let tocarDomingoConfig = false;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_CACHE).catch(() => {}))
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(self.clients.claim());
});

// Interceptador Fetch: ObrigatÃ³rio para critÃ©rios de instalaÃ§Ã£o PWA no Chrome / Android
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then((cachedResponse) => {
      if (cachedResponse) {
        fetch(e.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            caches.open(CACHE_NAME).then((cache) => cache.put(e.request, networkResponse));
          }
        }).catch(() => {});
        return cachedResponse;
      }
      return fetch(e.request).then((response) => {
        if (!response || response.status !== 200 || response.type !== 'basic') {
          return response;
        }
        const responseToCache = response.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(e.request, responseToCache);
        });
        return response;
      }).catch(() => caches.match(e.request));
    })
  );
});

// Recebe mensagens do app / portal
self.addEventListener('message', (e) => {
  if (!e.data) return;
  if (e.data.action === 'configurarAlarmesPonto') {
    if (Array.isArray(e.data.alarmes)) {
      alarmesPontoConfig = e.data.alarmes;
    }
    if (typeof e.data.ativo === 'boolean') alarmePontoAtivo = e.data.ativo;
    if (typeof e.data.antecedenciaMin === 'number') antecedenciaMinConfig = e.data.antecedenciaMin;
    if (typeof e.data.tocarSabado === 'boolean') tocarSabadoConfig = e.data.tocarSabado;
    if (typeof e.data.tocarDomingo === 'boolean') tocarDomingoConfig = e.data.tocarDomingo;
    if (e.data.nome) colaboradorNome = e.data.nome;
    if (e.data.testar) {
      dispararNotificacaoAlarme('Teste de Alarme de Ponto', 'O alarme do ponto estÃ¡ ativo e tocarÃ¡ ' + antecedenciaMinConfig + ' minutos antes de cada turno mesmo com o aplicativo fechado!');
    }
  }
});

// Periodic Background Sync (quando suportado pelo navegador)
self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'alarme-ponto-sync') {
    e.waitUntil(checarHorarioAtual());
  }
});

// NotificaÃ§Ã£o Clicada -> Abre o portal na tela de ponto
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const urlToOpen = e.notification.data && e.notification.data.url ? e.notification.data.url : '/funcionario.html?aba=ponto';

  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes('funcionario.html') && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(urlToOpen);
      }
    })
  );
});

// Checador de alarme em segundo plano a cada 30 segundos
function checarHorarioAtual() {
  if (!alarmePontoAtivo) return;
  const agora = new Date();
  const dia = agora.toISOString().slice(0, 10);
  if (!alarmesDisparadosHoje[dia]) alarmesDisparadosHoje = { [dia]: {} };

  const diaSem = agora.getDay();
  // Respeita a escolha do usuÃ¡rio para SÃ¡bado e Domingo
  if (diaSem === 6 && !tocarSabadoConfig) return;
  if (diaSem === 0 && !tocarDomingoConfig) return;

  const minTotaisAgora = agora.getHours() * 60 + agora.getMinutes();

  alarmesPontoConfig.forEach((item) => {
    if (!item.hora) return;
    const partes = item.hora.split(':');
    const minAlvo = parseInt(partes[0]) * 60 + parseInt(partes[1]);
    const minAlarme = minAlvo - (antecedenciaMinConfig !== undefined ? antecedenciaMinConfig : 5);

    const chaveAlarme = `${dia}_${item.hora}`;
    if (minTotaisAgora >= minAlarme && minTotaisAgora <= minAlarme + 2 && !alarmesDisparadosHoje[dia][chaveAlarme]) {
      alarmesDisparadosHoje[dia][chaveAlarme] = true;
      const avisoMin = antecedenciaMinConfig > 0 ? `Faltam ${antecedenciaMinConfig} minutos para` : 'HorÃ¡rio de';
      dispararNotificacaoAlarme(
        `â° Alarme de Ponto: ${item.label} (${item.hora})`,
        `AtenÃ§Ã£o ${colaboradorNome}! ${avisoMin} o seu horÃ¡rio de ${item.label}. Toque aqui para registrar o ponto agora.`
      );
    }
  });
}

function dispararNotificacaoAlarme(titulo, corpo) {
  self.registration.showNotification(titulo, {
    body: corpo,
    icon: '/logo.jpg',
    badge: '/logo.jpg',
    vibrate: [500, 250, 500, 250, 500, 250, 1000],
    tag: 'alarme-ponto-' + Date.now(),
    renotify: true,
    requireInteraction: true,
    data: {
      url: '/funcionario.html?aba=ponto&origem=alarme'
    },
    actions: [
      { action: 'registrar', title: 'â±ï¸ Bater Ponto Agora' }
    ]
  });
}

// Loop periÃ³dico em background do Service Worker
setInterval(checarHorarioAtual, 30000);

