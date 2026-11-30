/* Open Journal on normal web entry. Shortcut, desktop and installed-app routes keep their handlers. */
(function () {
  'use strict';
  var path = location.pathname.replace(/\/index\.html$/, '').replace(/\/+$/, '');
  var role = {
    '/teacher': 'teacher', '/app/teacher.html': 'teacher', '/app/parent': 'parent', '/parent': 'parent', '/app': 'student'
  }[path];
  if (!role) return;

  var current = new URL(location.href);
  var teacherApp = role === 'teacher' && /^\/teacher(\/|$)/.test(location.pathname);
  var next = (teacherApp ? '/teacher/cabinet/' : '/app/cabinet/') + role + '.html';
  /* Ярлыки установленного приложения (#schedule и т.п.) ведут в те же разделы «Журнала». */
  var HASH_PAGE = { dashboard: 'teacher.html', schedule: 'schedule.html', groups: 'students.html?tab=groups', students: 'students.html', messages: 'messages.html', homework: 'homework.html', payments: 'payments.html' };
  var section = current.searchParams.get('section');
  var check;
  var navigationDone = false;
  var authenticated = false;

  function standalone() {
    return !!(window.adeliaDesktop?.desktop || navigator.standalone ||
      window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches);
  }

  function prefersClassic() {
    try { return localStorage.getItem('adelia:cabinet') === 'old'; }
    catch (_) { return false; }
  }
  function desktopApp() { return !!(window.adeliaDesktop && window.adeliaDesktop.desktop); }
  /* Установленное приложение может открыть только страницы своей области (/teacher/ или /app/).
     Перед переходом убеждаемся, что сервер действительно отдаёт там «Журнал». */
  function reachable(url) {
    return fetch(url, { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (t) { return t.indexOf('cabinet/core.js') >= 0; }, function () { return false; });
  }
  function journalTarget() {
    if (current.searchParams.has('classic')) return null;
    var hash = current.hash.replace(/^#/, '');
    /* вход в программе для компьютера (?desktop_login=…) не мешает перейти в «Журнал» после входа */
    var params = new URLSearchParams(current.search); params.delete('desktop_login');
    if (params.toString()) return null;
    if (hash && !(role === 'teacher' && HASH_PAGE[hash])) return null;
    var url = hash ? next.replace(/[^/]+$/, HASH_PAGE[hash]) : next;
    if (!standalone()) return Promise.resolve(url);
    /* Программа для компьютера и установленные приложения тоже открывают «Журнал» по умолчанию
       (кто выбрал старый кабинет, сюда не попадает — см. prefersClassic).
       Приложение ученика живёт в /app/ и «Журнал» (/app/cabinet/) в его области.
       Приложение родителя живёт в /app/parent/: ему открываем «Журнал» по адресу внутри области (/app/parent/cabinet/). */
    if (role === 'parent' && !desktopApp()) url = '/app/parent/cabinet/parent.html';
    if (role === 'teacher' && !teacherApp && !desktopApp()) return null;
    return reachable(url.replace(/\?.*$/, '')).then(function (ok) { return ok ? url : null; });
  }

  function addLink() {
    /* в установленном приложении ссылка ведёт на «Журнал» внутри его области, чтобы можно было вернуться из старого кабинета */
    var href = next;
    if (standalone() && !desktopApp() && role === 'parent') href = '/app/parent/cabinet/parent.html';
    var a = document.getElementById('cabSwitchLink');
    if (!a) {
      a = document.createElement('a');
      a.id = 'cabSwitchLink';
      a.href = href;
      a.textContent = 'Кабинет «Журнал»';
      a.addEventListener('click', function () {
        try { localStorage.setItem('adelia:cabinet', 'new'); } catch (_) {}
      });
    }
    var host = document.querySelector('.header-actions, #root > header, .topbar');
    if (a.parentNode === (host || document.body)) return;
    a.className = 'journal-cabinet-link' + (host ? '' : ' is-floating');
    (host || document.body).appendChild(a);
  }

  function openSection() {
    if (navigationDone) return;
    var selector = role === 'teacher' && {
      schedule: '[data-view="schedule"]', groups: '[data-view="groups"]', students: '[data-view="students"]',
      library: '[data-view="library"]', formulas: '[data-view="formulas"]',
      finance: '[data-view="finance"]', analytics: '[data-view="analytics"]',
      health: '[data-view="health"]', plans: '[data-learning-open]', requests: '[data-request-center]',
      homework: '[data-view="newHomework"]'
    }[section];
    if (role === 'parent' && section === 'messages') selector = '#parentMessagesOpen';
    if (role === 'student' && section === 'formulas') selector = '[data-tab="formulas"]';
    if (typeof selector !== 'string') return;
    if (role === 'teacher' && document.querySelector('#app > .loading')) {
      var app = document.querySelector('#app');
      var observer = new MutationObserver(function () {
        if (!app.querySelector(':scope > .loading')) { observer.disconnect(); openSection(); }
      });
      observer.observe(app, { childList: true });
      setTimeout(function () { observer.disconnect(); }, 15000);
      return;
    }
    var button = document.querySelector(selector);
    if (button) {
      navigationDone = true;
      button.click();
    }
  }

  function inspectSession() {
    if (navigationDone) return;
    if (check) return check;
    check = fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (response) { return response.ok ? response.json() : null; })
      .then(function (session) {
        if (!session || session.authenticated !== true || (session.role || session.session?.role) !== role) return;
        authenticated = true;
        var target = prefersClassic() ? null : journalTarget();
        return Promise.resolve(target).then(function (url) {
          if (url) { navigationDone = true; location.replace(url); return; }
          addLink();
          openSection();
        });
      })
      .catch(function () { /* the current cabinet still handles connection and sign-in */ })
      .finally(function () { check = null; });
    return check;
  }

  if (role === 'parent') {
    window.addEventListener('adelia:parent-render', function (event) {
      if (!event.detail?.parentId) return;
      if (authenticated) { addLink(); openSection(); }
      else inspectSession();
    });
  } else {
    window.addEventListener(role === 'teacher' ? 'adelia:teacher-login' : 'adelia:student-authenticated',
      function () { if (check) check.then(inspectSession); else inspectSession(); }, { once: true });
  }
  inspectSession();
})();
