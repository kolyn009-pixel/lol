/* Кабинет «Журнал»: общее ядро. window.C, C.boot(). Без фреймворков. */
(function () {
  'use strict';
  var C = window.C = {};
  var SUBJ = { PHYSICS: 'Физика', CHEMISTRY: 'Химия', OGE: 'ОГЭ', EGE: 'ЕГЭ', SCHOOL: 'Школьная программа' };
  var PAY = { PAID: ['Оплачено', 'ok'], AWAITING_PAYMENT: ['Ждём оплату', 'due'], UNPAID: ['Не оплачено', 'due'], WAITING: ['Ждём оплату', 'due'], PREPAID: ['Оплачено', 'ok'], FREE: ['Без оплаты', ''] };
  var HOME = { teacher: '/app/teacher.html', student: '/app/', parent: '/app/parent/' };
  var NEWHOME = { teacher: '/app/cabinet/teacher.html', student: '/app/cabinet/student.html', parent: '/app/cabinet/parent.html' };
  var OLD_RE = /^\/(teacher\/?|app\/?|app\/index\.html|app\/teacher\.html|app\/parent\/?|app\/parent\/index\.html)$/;
  /* Установленное приложение преподавателя живёт в /teacher/: держим ссылки внутри этой области,
     иначе телефон откроет страницу во встроенном браузере. /teacher/ отдаёт те же файлы, что /app/. */
  C.teacherScope = /^\/teacher\//.test(location.pathname);
  C.scoped = function (u) {
    if (!C.teacherScope || !u) return u;
    return String(u).replace(/^\/app\/cabinet\//, '/teacher/cabinet/').replace(/^\/app\/teacher\.html/, '/teacher/');
  };
  if (C.teacherScope) { NEWHOME.teacher = C.scoped(NEWHOME.teacher); HOME.teacher = '/teacher/'; }
  /* ссылка в старый кабинет: добавляет classic=1, сохраняя параметры раздела и хэш */
  C.classic = function (u) {
    u = C.scoped(u);
    var m = String(u || '').match(/^([^?#]*)(\?[^#]*)?(#.*)?$/); if (!m || !OLD_RE.test(m[1])) return u;
    var q = m[2] || ''; if (/[?&]classic=1(&|$)/.test(q)) return u;
    return m[1] + (q ? q + '&' : '?') + 'classic=1' + (m[3] || '');
  };
  C.legacy = function (role, section) {
    return C.classic(HOME[role] + (section ? '?section=' + encodeURIComponent(section) : ''));
  };
  C.goOld = function () { try { localStorage.setItem('adelia:cabinet', 'old'); } catch (e) {} };
  try { if (localStorage.getItem('adelia:cabinet') !== 'old') localStorage.setItem('adelia:cabinet', 'new'); } catch (e) {}

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  C.esc = esc;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  C.el = el;

  C.api = function (path, opts) {
    opts = opts || {};
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 12000);
    var init = { method: opts.method || 'GET', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Adelia-Cab': '1' }, signal: ctl.signal };
    if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
    return fetch('/api' + path, init).then(function (r) {
      if (r.headers && r.headers.get('X-Adelia-Cache') === '1') C.offline(true); else if (r.ok && C.isOffline) C.offline(false);
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.detail || j.error || 'Не получилось загрузить. Попробуйте ещё раз.'); e.status = r.status; throw e; }
        return j;
      });
    }, function (err) {
      var e = new Error(err && err.name === 'AbortError' ? 'Сервер долго отвечает. Попробуйте ещё раз.' : 'Нет связи с сервером.'); e.status = 0; throw e;
    }).then(function (v) { clearTimeout(t); return v; }, function (e) { clearTimeout(t); throw e; });
  };

  /* ---- офлайн: тот же service worker, что у классического кабинета (см. web/pwa.js) ---- */
  var SW_URL = '/teacher/teacher-service-worker.js?v=20261129-cab2';
  C.offline = function (on) {
    C.isOffline = !!on;
    var b = document.querySelector('.cab-offline');
    if (!on) { if (b) b.remove(); return; }
    if (b) return;
    b = el('div', 'cab-offline', 'Нет сети, показаны последние данные'); b.setAttribute('role', 'status');
    document.body.insertBefore(b, document.body.firstChild);
  };
  window.addEventListener('online', function () { C.offline(false); });
  if (C.teacherScope && 'serviceWorker' in navigator && !(window.adeliaDesktop && window.adeliaDesktop.desktop)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(SW_URL, { scope: '/teacher/', updateViaCache: 'none' }).catch(function () {});
    });
  }
  C.clearApiCache = function () {
    if (!('serviceWorker' in navigator)) return;
    var m = { type: 'CLEAR_API_CACHE' };
    if (navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage(m);
    navigator.serviceWorker.getRegistration('/teacher/').then(function (r) { if (r && r.active) r.active.postMessage(m); }).catch(function () {});
  };

  /* ---- время ---- */
  C.hhmm = function (iso, tz) {
    if (!iso) return '';
    var s = String(iso), m = s.match(/^\d{4}-\d{2}-\d{2}[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/);
    if (m && !m[3]) return m[1] + ':' + m[2];
    var d = new Date(s); if (isNaN(d)) return '';
    try { return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz || undefined }).format(d); }
    catch (e) { return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', hour12: false }).format(d); }
  };

  /* «Сейчас» в часовом поясе школы в виде YYYY-MM-DDTHH:MM — так же записано время уроков. */
  C.nowIn = function (tz) {
    try {
      var p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
    } catch (e) { var d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); }
  };
  C.minutesBetween = function (a, b) {
    var x = Date.parse(String(a).slice(0, 16) + ':00Z'), y = Date.parse(String(b).slice(0, 16) + ':00Z');
    return isNaN(x) || isNaN(y) ? null : Math.round((y - x) / 60000);
  };

  /* Адрес страницы отражает открытую карточку: «Назад» телефона закрывает её, обновление и ссылка ведут туда же. */
  var routing = false;
  C.nav = function (params) {
    if (routing) return;
    var q = new URLSearchParams();
    Object.keys(params || {}).forEach(function (k) { if (params[k] != null && params[k] !== '') q.set(k, params[k]); });
    var url = location.pathname + (q.toString() ? '?' + q : '');
    if (url !== location.pathname + location.search) history.pushState({ cab: 1 }, '', url);
  };
  C.onRoute = function (fn) {
    window.addEventListener('popstate', function () { routing = true; try { fn(new URLSearchParams(location.search)); } finally { routing = false; } });
  };

  /* ---- компоненты ---- */
  C.label = function (num, text) { return el('p', 'c-label', (num ? num + ' / ' : '') + String(text).toUpperCase()); };
  C.section = function (num, text) { var s = el('section', 'c-section'); s.appendChild(C.label(num, text)); return s; };
  C.empty = function (text) { return el('p', 'c-empty', text); };
  C.error = function (text, retry) {
    var d = el('div', 'c-error'); d.setAttribute('role', 'alert'); d.appendChild(el('span', '', text + ' '));
    if (retry) { var b = C.button('Повторить', 'text', retry); d.appendChild(b); } return d;
  };
  C.button = function (text, kind, onClick) {
    var isLink = typeof onClick === 'string', b = el(isLink ? 'a' : 'button', 'c-btn' + (kind && kind !== 'secondary' ? ' ' + kind : ''), text);
    if (isLink) b.href = onClick; else { b.type = 'button'; if (onClick) b.addEventListener('click', onClick); }
    return b;
  };
  C.subjectLabel = function (s) { return SUBJ[String(s || '').toUpperCase()] || (s ? String(s) : ''); };
  var LSTAT = { PENDING: 'Ждёт подтверждения', CONFIRMED: 'Запланировано', SCHEDULED: 'Запланировано', IN_PROGRESS: 'Идёт', COMPLETED: 'Проведено', CANCELLED: 'Отменено', LATE_CANCELLED: 'Поздняя отмена', SICKNESS: 'Болезнь', REJECTED: 'Отклонено', NO_SHOW: 'Не пришёл', RESCHEDULED: 'Перенесено' };
  C.lessonStatus = function (s) { var k = String(s || '').toUpperCase(); return LSTAT[k] || ''; };
  /* Групповые уроки за период; старый сервер без /range — полный список с фильтром в браузере. */
  C.groupLessons = function (start, end) {
    return C.api('/teacher/group-lessons/range?start=' + encodeURIComponent(start) + '&end=' + encodeURIComponent(end)).catch(function (e) {
      if (e && e.status === 401) throw e;
      return C.api('/teacher/group-lessons?limit=400').then(function (d) {
        return { items: (d.items || []).filter(function (g) { var t = String(g.start_time || '').replace(' ', 'T'); return t >= start && t < end; }) };
      });
    });
  };
  C.payStatus = function (s) { var p = PAY[String(s || '').toUpperCase()]; return p ? { text: p[0], cls: p[1] } : null; };

  /* lessonRow(l, {tz, actions:[Node|string(html из доверенного модуля)], payHtml, link}) */
  C.lessonRow = function (l, o) {
    o = o || {};
    var row = el('article', 'c-lesson'), tm = C.hhmm(l.start_at, o.tz), te = C.hhmm(l.end_at, o.tz);
    row.appendChild(el('div', 'c-lesson-time', tm + (te ? '–' + te : '')));
    var info = el('div', 'c-lesson-info');
    var group = l.format === 'GROUP' || l.kind === 'group_lesson';
    info.appendChild(el('div', 'c-lesson-who', (group ? (l.group_title || l.title) : (l.student_name || l.title)) || 'Занятие'));
    var meta = el('div', 'c-lesson-meta');
    meta.appendChild(el('span', 'c-tag', group ? 'Группа' + (l.members_count ? ' · ' + l.members_count : '') : 'Индивидуально'));
    var subj = C.subjectLabel(l.subject); if (subj) meta.appendChild(el('span', '', subj));
    if (l.goal) { var g = C.subjectLabel(l.goal); meta.appendChild(el('span', '', g)); }
    var ps = C.payStatus(l.payment_status);
    if (ps) meta.appendChild(el('span', 'c-pay ' + ps.cls, ps.text));
    info.appendChild(meta); if (o.extra) info.appendChild(o.extra); row.appendChild(info);
    var act = el('div', 'c-actions');
    (o.actions || []).forEach(function (a) { if (typeof a === 'string') act.insertAdjacentHTML('beforeend', a); else if (a) act.appendChild(a); });
    row.appendChild(act); return row;
  };

  /* ---- ход урока: начать / завершить (индивидуальный и групповой) ---- */
  var FLOW_ERR = {
    payment_required: 'Занятие не оплачено. Отметьте оплату или дождитесь её.',
    invalid_status: 'Это занятие уже нельзя начать.',
    not_found: 'Занятие не найдено. Обновите страницу.',
    not_started: 'Занятие ещё не началось, завершать пока нечего.',
    group_lesson_quorum_not_met: 'Пока мало участников подтвердили участие и оплату. Проверьте список группы.',
    group_lesson_has_unresolved_admissions: 'Есть участники, которых нужно допустить или отклонить. Откройте список участников.',
    group_lesson_not_startable: 'Это групповое занятие уже нельзя начать.',
    group_lesson_not_found: 'Групповое занятие не найдено. Обновите страницу.',
    cross_origin_forbidden: 'Обновите страницу и повторите.',
    server_error: 'Сервер не справился. Попробуйте ещё раз.'
  };
  C.flowError = function (e) {
    var m = (e && e.message) || ''; return FLOW_ERR[m] || (/^[a-z_]+$/.test(m) ? 'Не получилось. Попробуйте ещё раз.' : m || 'Не получилось. Попробуйте ещё раз.');
  };
  var DONE_RE = /^(COMPLETED|FINISHED|CANCELLED|LATE_CANCELLED|REJECTED|SICKNESS|NO_SHOW)$/;
  C.lessonState = function (l) {
    var s = String(l.lesson_status || l.status || '').toUpperCase();
    if (DONE_RE.test(s)) return 'done';
    if (s === 'IN_PROGRESS' || s === 'STARTED') return 'live';
    return 'planned';
  };
  C.isGroupLesson = function (l) { return l.kind === 'group_lesson' || l.kind === 'group' || l.format === 'GROUP' || l.group_id != null && l.user_id == null; };
  /* Открывает ссылку в новой вкладке, созданной синхронно по клику (иначе браузер блокирует окно). */
  C.startLesson = function (l) {
    var w = null; try { w = window.open('', '_blank'); } catch (_) {}
    var group = C.isGroupLesson(l);
    var req = group ? C.api('/teacher/group-lesson/start', { method: 'POST', body: { lesson_id: Number(l.id) } })
      : C.api('/teacher/lesson/open-entry', { method: 'POST', body: { lesson_id: Number(l.id) } });
    return req.then(function (r) {
      var url = group ? (r.telemost && r.telemost.join_url) || l.telemost_join_url : r.meeting_url;
      if (url && /^https?:\/\//.test(url)) {
        if (w) { w.opener = null; w.location = url; } else window.open(url, '_blank', 'noopener');
        if (window.adeliaDesktop && window.adeliaDesktop.desktop && window.adeliaDesktop.openLessonTool) { try { window.adeliaDesktop.openLessonTool('meeting', url); } catch (_) {} }
      } else if (w) w.close();
      C.toast(group ? 'Групповое занятие начато.' : 'Занятие открыто. Ученик получил ссылку.');
      document.dispatchEvent(new CustomEvent('adelia:lesson-flow-changed', { detail: { id: l.id, group: group } }));
      return r;
    }, function (e) { if (w) w.close(); e.message = C.flowError(e); throw e; });
  };
  C.finishLesson = function (l) {
    var group = C.isGroupLesson(l);
    return new Promise(function (resolve) {
      var body = el('div'), ta = null;
      body.appendChild(el('p', '', group ? 'Доступ к Телемосту через Аделию закроется для всех участников.' : 'Аделия зафиксирует время и закроет доступ к Телемосту.'));
      if (!group) {
        ta = el('textarea', 'c-ta'); ta.rows = 3; ta.maxLength = 2000; ta.placeholder = 'Короткий комментарий к уроку (можно оставить пустым)';
        ta.setAttribute('aria-label', 'Комментарий к уроку'); body.appendChild(ta);
      }
      var out = el('div'); out.setAttribute('aria-live', 'polite'); body.appendChild(out);
      var busy = false, handle;
      handle = C.modal({ title: 'Завершить занятие?', body: body, actions: [
        { text: 'Отмена', kind: 'secondary', onClick: function () { resolve(null); } },
        { text: 'Завершить', kind: 'primary', onClick: function () {
          if (busy) return false; busy = true; out.replaceChildren();
          var req = group ? C.api('/teacher/group-lesson/finish', { method: 'POST', body: { lesson_id: Number(l.id) } })
            : C.api('/teacher/lesson/finish', { method: 'POST', body: { lesson_id: Number(l.id), attendance_status: 'PRESENT', mode: 'NOW', tutor_comment: ta ? ta.value.trim() : null } });
          req.then(function (r) {
            if (window.adeliaDesktop && window.adeliaDesktop.endLessonWorkspace) { try { window.adeliaDesktop.endLessonWorkspace(); } catch (_) {} }
            handle.close();
            C.toast('Занятие завершено.');
            document.dispatchEvent(new CustomEvent('adelia:lesson-flow-changed', { detail: { id: l.id, group: group } }));
            resolve(r);
          }, function (e) { busy = false; out.replaceChildren(C.error(C.flowError(e))); });
          return false;
        } }
      ] });
    });
  };
  /* Кнопки хода урока для строки/карточки. Возвращает массив узлов. */
  C.flowButtons = function (l) {
    var st = C.lessonState(l), out = [];
    if (st === 'done') return out;
    var go = C.button(st === 'live' ? 'Открыть занятие' : 'Начать', 'primary', function () {
      go.disabled = true;
      C.startLesson(l).catch(function (e) { C.toast(e.message); }).then(function () { go.disabled = false; });
    });
    out.push(go);
    if (st === 'live') out.push(C.button('Завершить', 'secondary', function () { C.finishLesson(l); }));
    return out;
  };

  var ATTN = { homework: 'Работы на проверку', receipt: 'Чеки на подтверждение', request: 'Заявки', message: 'Сообщения' };
  C.attentionRow = function (a, href) {
    var r = el('a', 'c-attn'); r.href = href || a.link || '#';
    r.appendChild(el('span', 'c-attn-n', String(a.count)));
    var t = el('span', 'c-attn-t'); t.appendChild(el('b', '', ATTN[a.kind] || a.kind));
    var first = (a.items || [])[0];
    if (first) t.appendChild(el('small', '', [first.title, first.subtitle].filter(Boolean).join(' · ')));
    r.appendChild(t); r.appendChild(el('span', '', '→')); r.setAttribute('aria-label', (ATTN[a.kind] || a.kind) + ': ' + a.count);
    return r;
  };

  var toastT;
  C.toast = function (text) {
    var o = document.querySelector('.c-toast'); if (o) o.remove(); clearTimeout(toastT);
    var t = el('div', 'c-toast', text); t.setAttribute('role', 'status'); document.body.appendChild(t);
    toastT = setTimeout(function () { t.remove(); }, 5000);
  };

  C.modal = function (o) {
    var prev = document.activeElement, bd = el('div', 'c-backdrop'), m = el('div', 'c-modal');
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.tabIndex = -1;
    var h = el('h2', '', o.title || ''); h.id = 'cm' + Date.now(); m.setAttribute('aria-labelledby', h.id); m.appendChild(h);
    var body = el('div'); if (typeof o.body === 'string') body.textContent = o.body; else if (o.body) body.appendChild(o.body); m.appendChild(body);
    var act = el('div', 'c-actions'); m.appendChild(act); bd.appendChild(m);
    function close() { document.removeEventListener('keydown', key, true); bd.remove(); if (prev && prev.focus) prev.focus(); }
    function key(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      else if (e.key === 'Tab') {
        var f = [].slice.call(m.querySelectorAll('button,a[href],input,select,textarea')).filter(function (x) { return !x.disabled; });
        if (!f.length) return; var a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    }
    (o.actions || [{ text: 'Закрыть', kind: 'secondary' }]).forEach(function (a) {
      act.appendChild(C.button(a.text, a.kind, function () { if (!a.onClick || a.onClick() !== false) close(); }));
    });
    bd.addEventListener('mousedown', function (e) { if (e.target === bd) close(); });
    document.addEventListener('keydown', key, true); document.body.appendChild(bd);
    (m.querySelector('input,button,a') || m).focus();
    return { close: close };
  };

  /* Кэш на вкладку (sessionStorage); недоступен — просто ходим в сеть. */
  var ME_KEY = 'adelia:cab-me', ME_TTL = 300000, BELL_KEY = 'adelia:cab-bell', BELL_TTL = 60000;
  function sGet(k, ttl) { try { var v = JSON.parse(sessionStorage.getItem(k) || 'null'); return v && Date.now() - v.t < ttl ? v.d : null; } catch (e) { return null; } }
  function sSet(k, d) { try { sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), d: d })); } catch (e) {} }
  function sDel(k) { try { sessionStorage.removeItem(k); } catch (e) {} }
  C.cache = { get: sGet, set: sSet, del: sDel };

  /* Быстрый поиск ученика с любой страницы преподавателя */
  C.findStudent = function () {
    var box = el('div', 'c-find'), inp = el('input'), out = el('div', 'c-find-list'), list = null;
    inp.type = 'search'; inp.placeholder = 'Имя, телефон или @ник'; inp.setAttribute('aria-label', 'Имя, телефон или @ник'); inp.autocomplete = 'off';
    out.setAttribute('aria-live', 'polite'); box.append(inp, out);
    var base = location.pathname.indexOf('/teacher/') === 0 ? '/teacher/cabinet/' : '/app/cabinet/';
    function draw() {
      if (!list) { out.replaceChildren(el('p', 'cab-sub', 'Загружаю учеников…')); return; }
      var q = inp.value.trim().toLowerCase().replace(/^@/, '');
      var rows = list.filter(function (x) { return !q || [x.name, x.telegram_username, x.phone, x.parent_name].join(' ').toLowerCase().indexOf(q) >= 0; }).slice(0, 8);
      out.replaceChildren();
      rows.forEach(function (x) {
        var r = el('div', 'c-find-row'), a = el('a', 'c-find-name', x.name || 'Ученик'); a.href = base + 'students.html?id=' + encodeURIComponent(x.id);
        var meta = [x.grade ? x.grade + ' кл.' : '', C.subjectLabel(x.study_goal || x.main_subject)].filter(Boolean).join(' · ');
        var w = el('span'); w.appendChild(a); if (meta) w.appendChild(el('small', '', meta));
        var m = el('a', 'c-btn text', 'Написать'); m.href = base + 'messages.html?student=' + encodeURIComponent(x.id);
        r.append(w, m); out.appendChild(r);
      });
      if (!rows.length) out.appendChild(el('p', 'cab-sub', 'Никого не нашлось.'));
    }
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var a = out.querySelector('.c-find-name'); if (a) { e.preventDefault(); location.href = a.href; } } });
    C.modal({ title: 'Найти ученика', body: box });
    setTimeout(function () { inp.focus(); }, 0);
    var c = sGet('adelia:cab-students', 300000);
    if (c) { list = c; draw(); return; }
    draw();
    C.api('/teacher/crm/students?limit=500').then(function (d) { list = d.items || []; sSet('adelia:cab-students', list.map(function (x) { return { id: x.id, name: x.name, telegram_username: x.telegram_username, phone: x.phone, parent_name: x.parent_name, grade: x.grade, study_goal: x.study_goal, main_subject: x.main_subject }; })); draw(); },
      function () { out.replaceChildren(el('p', 'cab-sub', 'Не получилось загрузить учеников. Попробуйте ещё раз.')); });
  };

  C.setBell = function (n) {
    var b = document.querySelector('.cab-bell'); if (!b) return;
    var s = b.querySelector('b'); if (s) s.remove();
    n = Number(n) || 0;
    if (n > 0) b.appendChild(el('b', '', n > 99 ? '99+' : String(n)));
    b.setAttribute('aria-label', n > 0 ? 'Уведомления: ' + n : 'Уведомления');
  };

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]'); if (!a || a.origin !== location.origin) return;
    var u = a.pathname + a.search + a.hash, n = C.classic(u); if (n !== u) a.setAttribute('href', n);
  }, true);

  /* ---- boot ---- */
  C.boot = function (opts) {
    var role = opts.role, home = HOME[role];
    document.body.classList.add('cab');
    /* Сессия кэшируется на 5 минут на вкладку: страница строится сразу, проверка идёт параллельно. */
    var cached = sGet(ME_KEY, ME_TTL), built = false;
    if (cached && cached.role === role) { built = true; build(cached); }
    C.api('/auth/me').then(function (me) {
      var s = me && me.session;
      if (!me || !me.authenticated || !s) { sDel(ME_KEY); location.replace(home); return; }
      if (s.role !== role) { sDel(ME_KEY); location.replace(NEWHOME[s.role] || home); return; }
      sSet(ME_KEY, s);
      try { localStorage.setItem('adelia:cab-last', JSON.stringify({ role: s.role, id: s.id || s.user_id || null, name: s.name || s.full_name || '' })); } catch (e) {}
      /* Другой аккаунт на этом устройстве: офлайн-кэш прошлого не показываем. */
      var uid = String(s.id || s.user_id || (s.user && s.user.id) || s.name || '');
      try { var was = localStorage.getItem('adelia:cab-uid'); if (was !== uid) { if (was !== null) C.clearApiCache(); localStorage.setItem('adelia:cab-uid', uid); } } catch (e) {}
      if (!built) build(s);
    }, function (e) { if (e.status === 401) { sDel(ME_KEY); location.replace(C.classic(home)); } else if (!built && e.status === 0 && lastSession()) { built = true; C.offline(true); build(lastSession()); } else if (!built) showFatal(e); else if (e.status === 0) C.offline(true); });
    /* Без сети в новой вкладке: последняя сессия этого устройства (имя и роль, без токенов), данные — из офлайн-кэша. */
    function lastSession() { try { var v = JSON.parse(localStorage.getItem('adelia:cab-last') || 'null'); return v && v.role === role ? v : null; } catch (e) { return null; } }

    function showFatal(e) { document.body.innerHTML = ''; var d = el('div', 'cab-main'); d.append(C.error(e.message || 'Не получилось открыть кабинет.', function () { location.reload(); }), C.button('Открыть рабочий кабинет', 'secondary', C.classic(home))); document.body.appendChild(d); }

    function build(s) {
      var menu = opts.menu || [];
      document.body.innerHTML = ''; if (C.isOffline) C.offline(true);
      var skip = el('a', 'cab-skip', 'К содержимому'); skip.href = '#cabMain'; document.body.appendChild(skip);
      var head = el('header', 'cab-head');
      var brand = el('a', 'cab-brand', 'Аделия'); brand.href = (menu[0] && menu[0].href) || NEWHOME[role]; head.appendChild(brand);
      var nm = s.name || s.full_name || (s.user && (s.user.name || s.user.full_name)) || ''; head.appendChild(el('span', 'cab-name', nm));
      if (role === 'teacher') {
        var find = el('button', 'cab-find'); find.type = 'button'; find.setAttribute('aria-label', 'Найти ученика'); find.title = 'Найти ученика ( / )';
        find.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="M16 16l4.5 4.5"/></svg>';
        find.addEventListener('click', C.findStudent); head.appendChild(find);
        document.addEventListener('keydown', function (e) {
          if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.c-modal')) return;
          var t = e.target, tag = t && t.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
          e.preventDefault(); C.findStudent();
        });
      }
      var bell = el('button', 'cab-bell'); bell.type = 'button'; bell.setAttribute('aria-label', 'Уведомления');
      bell.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/></svg>';
      bell.addEventListener('click', function () { location.href = opts.notifications || (role === 'teacher' ? NEWHOME.teacher + '#attention' : C.classic(home)); }); head.appendChild(bell);
      var old = el('a', 'cab-link cab-old', 'Классический кабинет'); old.href = C.classic(home); old.addEventListener('click', C.goOld); head.appendChild(old);
      var out = el('button', 'cab-link', 'Выйти'); out.type = 'button';
      out.addEventListener('click', function () {
        out.disabled = true;
        sDel(ME_KEY); sDel(BELL_KEY); sDel('adelia:cab-students'); C.clearApiCache(); try { localStorage.removeItem('adelia:cab-last'); } catch (e) {}
        C.api('/auth/logout', { method: 'POST', body: {} }).then(function () {
          location.replace(home);
        }, function (e) {
          if (e.status === 401) { location.replace(C.classic(home)); return; }
          out.disabled = false; C.toast('Не удалось выйти. Попробуйте ещё раз.');
        });
      });
      head.appendChild(out); document.body.appendChild(head);

      var shell = el('div', 'cab-shell'), side = el('nav', 'cab-side'); side.setAttribute('aria-label', 'Разделы');
      menu.forEach(function (m) { var a = el('a', '', m.label); a.href = C.classic(m.href); if (m.key === opts.active) a.setAttribute('aria-current', 'page'); side.appendChild(a); });
      var main = el('main', 'cab-main'); main.id = 'cabMain'; main.tabIndex = -1;
      shell.appendChild(side); shell.appendChild(main); document.body.appendChild(shell);

      var phone = menu.filter(function (m) { return m.phone; }); if (!phone.length) phone = menu.slice(0, 4);
      var rest = menu.filter(function (m) { return phone.indexOf(m) < 0; });
      var tabs = el('nav', 'cab-tabs'); tabs.setAttribute('aria-label', 'Основные разделы');
      phone.forEach(function (m) { var a = el('a', '', m.short || m.label); a.href = C.classic(m.href); if (m.key === opts.active) a.setAttribute('aria-current', 'page'); tabs.appendChild(a); });
      var more = el('div', 'cab-more'); more.hidden = true; more.id = 'cabMore';
      rest.forEach(function (m) { var a = el('a', '', m.label); a.href = C.classic(m.href); if (m.key === opts.active) a.setAttribute('aria-current', 'page'); more.appendChild(a); });
      var oa = el('a', '', 'Классический кабинет'); oa.href = C.classic(home); oa.addEventListener('click', C.goOld); more.appendChild(oa);
      var mb = el('button', '', 'Ещё'); mb.type = 'button'; mb.setAttribute('aria-expanded', 'false'); mb.setAttribute('aria-controls', 'cabMore');
      function toggleMore(open) { more.hidden = !open; mb.setAttribute('aria-expanded', String(open)); }
      mb.addEventListener('click', function () { toggleMore(more.hidden); if (!more.hidden) more.querySelector('a').focus(); });
      more.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { toggleMore(false); mb.focus(); }
      });
      tabs.appendChild(mb); document.body.appendChild(more); document.body.appendChild(tabs);

      C.main = main;
      /* Колокольчик одинаковый на всех страницах преподавателя: всё, что требует внимания. */
      if (role === 'teacher' && opts.active !== 'today') {
        var bellLoad = function (force) {
          var c = sGet(BELL_KEY, BELL_TTL); if (c != null) { C.setBell(c.n); if (!force) return; }
          C.api('/teacher/today').then(function (d) {
            var n = (d.attention || []).reduce(function (t, x) { return t + (Number(x.count) || 0); }, 0);
            sSet(BELL_KEY, { n: n }); C.setBell(n);
          }, function () {});
        };
        bellLoad(false);
        document.addEventListener('visibilitychange', function () { if (!document.hidden) bellLoad(!sGet(BELL_KEY, BELL_TTL)); });
      }
      Promise.resolve().then(function () { return opts.render(main, s); }).catch(function (e) {
        if (e && e.status === 401) { location.replace(C.classic(home)); return; }
        main.innerHTML = ''; main.appendChild(C.error((e && e.message) || 'Что-то пошло не так.', function () { location.reload(); }));
      });
    }
  };
})();

/* Единое меню кабинета преподавателя (все новые страницы используют его) */
(function () {
  window.C.TEACHER_MENU = [
    { key: 'today', label: 'Сегодня', short: 'Сегодня', href: '/app/cabinet/teacher.html', phone: true },
    { key: 'schedule', label: 'Расписание', href: '/app/cabinet/schedule.html', phone: true },
    { key: 'students', label: 'Ученики и группы', href: '/app/cabinet/students.html' },
    { key: 'homework', label: 'Работы', href: '/app/cabinet/homework.html', phone: true },
    { key: 'messages', label: 'Сообщения', href: '/app/cabinet/messages.html', phone: true },
    { key: 'payments', label: 'Оплаты', href: '/app/cabinet/payments.html' },
    { key: 'materials', label: 'Материалы', href: '/app/cabinet/tools.html' },
    { key: 'more', label: 'Другие разделы', href: '/app/cabinet/tools.html?section=more' }
  ];
})();
