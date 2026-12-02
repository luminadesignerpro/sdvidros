// Service Worker Oficial SD Vidros & SD Móveis Projetados
// Suporte a PWA, Cache Offline e Alarme de Ponto em Segundo Plano (Mesmo com o App Fechado)

const CACHE_NAME = 'sdv-pwa-v2.9';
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
  { hora: '12:00', label: 'Saída para Almoço' },
  { hora: '13:00', label: 'Retorno do Almoço' },
  { hora: '17:00', label: 'Saída / Fim de Expediente' }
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
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_CACHE).catch(() => { }))
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// Interceptador Fetch: Obrigatório para critérios de instalação PWA no Chrome / Android
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;

  const url = new URL(e.request.url);
  const isHtmlOrNav = e.request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html');

  if (isHtmlOrNav) {
    // Network-First para HTML/navegação: garante que atualizações apareçam na hora no celular e PC
    e.respondWith(
      fetch(e.request, { cache: 'no-store' }).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, responseToCache));
        }
        return networkResponse;
      }).catch(() => caches.match(e.request))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then((cachedResponse) => {
      if (cachedResponse) {
        fetch(e.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            caches.open(CACHE_NAME).then((cache) => cache.put(e.request, networkResponse));
          }
        }).catch(() => { });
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
      dispararNotificacaoAlarme('Teste de Alarme de Ponto', 'O alarme do ponto está ativo e tocará ' + antecedenciaMinConfig + ' minutos antes de cada turno mesmo com o aplicativo fechado!');
    }
  }
});

// Periodic Background Sync (quando suportado pelo navegador)
self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'alarme-ponto-sync') {
    e.waitUntil(checarHorarioAtual());
  }
});

// Notificação Clicada -> Abre o portal na tela de ponto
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
  // Respeita a escolha do usuário para Sábado e Domingo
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
      const avisoMin = antecedenciaMinConfig > 0 ? `Faltam ${antecedenciaMinConfig} minutos para` : 'Horário de';
      dispararNotificacaoAlarme(
        `⏰ Alarme de Ponto: ${item.label} (${item.hora})`,
        `Atenção ${colaboradorNome}! ${avisoMin} o seu horário de ${item.label}. Toque aqui para registrar o ponto agora.`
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
      { action: 'registrar', title: '⏱️ Bater Ponto Agora' }
    ]
  });
}

// Loop periódico em background do Service Worker
setInterval(checarHorarioAtual, 30000);
