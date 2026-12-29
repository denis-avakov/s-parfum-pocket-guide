'use strict';
(() => {
  const status = document.getElementById('offline-status');
  const update = document.getElementById('update-ready');
  const telegram = window.parent !== window || /tgWebApp(?:Platform|Data|Version)=/.test(location.hash) ||
    Boolean(window.TelegramWebviewProxy || window.external?.notify || window.Telegram?.WebApp);
  if (telegram) {
    const sdk = document.createElement('script');
    sdk.src = 'https://telegram.org/js/telegram-web-app.js';
    sdk.onload = () => { window.Telegram?.WebApp?.ready(); window.Telegram?.WebApp?.expand(); };
    document.head.append(sdk);
  }
  const unavailable = () => {
    status.textContent = telegram ? 'Для работы без сети откройте веб-версию в браузере.' :
      'Сохранить каталог не удалось. Откройте веб-версию с интернетом ещё раз.';
  };
  if (!('serviceWorker' in navigator)) { unavailable(); return; }

  const words = new Intl.PluralRules('ru');
  function display(count) {
    if (!Number.isSafeInteger(count) || count < 1) { unavailable(); return; }
    const label = {one:'аромат сохранён', few:'аромата сохранены', many:'ароматов сохранено'}[words.select(count)];
    status.textContent = count + ' ' + label + ' офлайн';
  }
  async function register() {
    status.textContent = 'Проверяем сохранение каталога…';
    let pageWorker = navigator.serviceWorker.controller;
    const registration = await navigator.serviceWorker.register('./sw.js', {scope:'./', updateViaCache:'none'});
    // Keep a search, filter draft or open card intact until the reader
    // chooses to switch. The next navigation already uses the new cache.
    function controllerChanged() {
      const current = navigator.serviceWorker.controller;
      if (!pageWorker) pageWorker = current;
      if (current && current !== pageWorker) update.hidden = false;
      ask(current);
    }
    update.onclick = () => location.reload();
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
    navigator.serviceWorker.addEventListener('controllerchange',controllerChanged);
    if (navigator.serviceWorker.controller !== pageWorker) controllerChanged();
    // Telegram can resume an existing webview instead of loading the app again.
    let checkedAt = Date.now();
    function checkForUpdates() {
      checkedAt = Date.now();
      registration.update().catch(() => { if (!registration.active) unavailable(); });
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && navigator.onLine && update.hidden && Date.now()-checkedAt>60_000) checkForUpdates();
    });
    window.addEventListener('online', () => {
      if (registration.active) ask(registration.active);
      checkForUpdates();
    });
    if (registration.active) ask(registration.active);
  }
  register().catch(unavailable);
})();
