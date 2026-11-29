/* Яндекс Метрика для публичных страниц. Выключена, пока не задан номер счётчика.
 * Чтобы включить: создать счётчик на metrika.yandex.ru, вписать номер в COUNTER_ID,
 * добавить цели trial_open, trial_step1, trial_slot, trial_done (тип «JavaScript-событие»)
 * и упомянуть Метрику в политике конфиденциальности. В кабинетах не подключается. */
(function () {
  'use strict';
  var COUNTER_ID = '';
  window.adeliaGoal = function (name, params) {
    try { if (COUNTER_ID && window.ym) window.ym(Number(COUNTER_ID), 'reachGoal', name, params || {}); } catch (e) {}
  };
  if (!COUNTER_ID) return;
  window.ym = window.ym || function () { (window.ym.a = window.ym.a || []).push(arguments); };
  window.ym.l = Date.now();
  var s = document.createElement('script');
  s.async = true; s.src = 'https://mc.yandex.ru/metrika/tag.js';
  document.head.appendChild(s);
  window.ym(Number(COUNTER_ID), 'init', { clickmap: true, trackLinks: true, accurateTrackBounce: true, webvisor: false });
})();
