'use strict';
(() => {
  const status = document.getElementById('offline-status');
  const browserLink = document.getElementById('offline-browser');
  const installButton = document.getElementById('offline-install');
  const telegram = window.parent !== window || /tgWebApp(?:Platform|Data|Version)=/.test(location.hash) ||
    Boolean(window.TelegramWebviewProxy || window.external?.notify || window.Telegram?.WebApp);
  if (telegram) {
    const sdk = document.createElement('script');
    sdk.src = 'https://telegram.org/js/telegram-web-app.js';
    sdk.onload = () => { window.Telegram?.WebApp?.ready(); window.Telegram?.WebApp?.expand(); };
    document.head.append(sdk);
  }
  browserLink.addEventListener('click', event => {
    if (window.Telegram?.WebApp?.openLink) {
      event.preventDefault();
      window.Telegram.WebApp.openLink(browserLink.href);
    }
  });

  let promptEvent;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent = event;
    installButton.hidden = false;
  });
  installButton.addEventListener('click', async () => {
    const pending = promptEvent;
    promptEvent = null;
    installButton.hidden = true;
    if (pending) await pending.prompt();
  });
  window.addEventListener('appinstalled', () => { installButton.hidden = true; promptEvent = null; });
  const unavailable = () => {
    status.textContent = telegram ? 'Для работы без сети откройте веб-версию в браузере.' :
      'Сохранить каталог не удалось. Откройте веб-версию с интернетом ещё раз.';
  };
  if (!('serviceWorker' in navigator)) { unavailable(); return; }

  const words = new Intl.PluralRules('ru');
  function display(count) {
    if (!Number.isSafeInteger(count) || count < 1) { unavailable(); return; }
    const label = {one:'аромат сохранён', few:'аромата сохранены', many:'ароматов сохранено'}[words.select(count)];
    status.textContent = count + ' ' + label + ' для работы без сети.';
  }
  async function register() {
    status.textContent = 'Проверяем сохранение каталога…';
    const registration = await navigator.serviceWorker.register('./sw.js', {scope:'./', updateViaCache:'none'});
    function ask(worker) {
      if (!worker) return;
      const channel = new MessageChannel();
      channel.port1.onmessage = ({data}) => { display(data.count); channel.port1.close(); };
      worker.postMessage('offline-status', [channel.port2]);
    }
    function track(worker) {
      if (!worker) return;
      const changed = () => {
        if (worker.state === 'activated') ask(worker);
        if (worker.state === 'redundant' && !registration.active) unavailable();
      };
      worker.addEventListener('statechange', changed);
      changed();
    }
    track(registration.installing);
    registration.addEventListener('updatefound', () => track(registration.installing));
    navigator.serviceWorker.addEventListener('controllerchange', () => ask(navigator.serviceWorker.controller));
    window.addEventListener('online', () => {
      if (registration.active) ask(registration.active);
      registration.update().catch(() => { if (!registration.active) unavailable(); });
    });
    if (registration.active) ask(registration.active);
  }
  register().catch(unavailable);
})();
