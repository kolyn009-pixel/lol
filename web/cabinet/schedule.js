/* Кабинет «Журнал»: Расписание преподавателя. Контракт эндпоинтов — как в старом кабинете. */
(function () {
  'use strict';
  window.__lpNoReload = true;
  var T = C.legacy('teacher', 'schedule');
  var STATUS = { SCHEDULED: 'Запланировано', PLANNED: 'Запланировано', PENDING: 'Ждёт подтверждения', IN_PROGRESS: 'Идёт', STARTED: 'Идёт', COMPLETED: 'Завершено', FINISHED: 'Завершено', CANCELLED: 'Отменено', CONFIRMED: 'Подтверждено' };
  var ERR = { invalid_start_time: 'Проверьте дату и время.', start_time_in_past: 'Выберите будущее время.', slot_unavailable: 'Это время уже занято.', program_not_found: 'Направление недоступно. Выберите другое.', cross_origin_forbidden: 'Обновите страницу и повторите.', unauthorized: 'Войдите заново.' };
  var focus = null, openModal = null;
  var weekOffset = 0, items = [], groups = [], tz = '', body, bar, grid, rangeEl, hadData = false;

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function monday(off) { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + off * 7); return d; }
  function parseDay(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fmtLong(d) { return d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }); }
  function status(s) { var k = String(s || '').toUpperCase(); return STATUS[k] || (k && !/^[A-Z0-9_ -]+$/.test(String(s)) ? String(s) : ''); }
  function msg(e) { return ERR[e.code] || e.message || 'Не получилось. Попробуйте ещё раз.'; }
  function post(path, b) {
    return C.api(path, { method: 'POST', body: b }).catch(function (e) { throw e; });
  }
  function tr(e) { var m = ERR[(e && e.message) || '']; if (m) e.message = m; return e; }
  function isCancelled(l) { return String(l.lesson_status || l.status || '').toUpperCase() === 'CANCELLED'; }

  function range() { var m = monday(weekOffset), e = new Date(m); e.setDate(e.getDate() + 7); return { m: m, e: e }; }

  function load() {
    var r = range(), q = '?start=' + ymd(r.m) + 'T00:00:00&end=' + ymd(r.e) + 'T00:00:00&limit=500';
    return Promise.all([
      C.api('/teacher/crm/schedule' + q),
      C.groupLessons(ymd(r.m) + 'T00:00:00', ymd(r.e) + 'T00:00:00').catch(function () { return { items: [] }; })
    ]).then(function (a) {
      hadData = true; items = a[0].items || []; groups = (a[1].items || []).filter(function (g) {
        var d = String(g.start_time || '').slice(0, 10); return d >= ymd(r.m) && d < ymd(r.e);
      });
      paint();
      if (focus) {
        var target = (focus.group ? groups : items).find(function (x) { return Number(x.id) === focus.id; });
        var show = focus.group ? openGroup : openLesson;
        focus = null;
        if (target) show(target);
        else C.toast('Занятие не найдено в выбранной неделе.');
      }
    }, function (e) {
      if (e.status === 401) { location.replace(T); return; }
      if (!hadData) { grid.replaceChildren(C.error(tr(e).message, load)); } else C.toast('Не удалось обновить. Показаны прежние данные.');
    });
  }

  function paint() {
    var r = range(), last = new Date(r.e); last.setDate(last.getDate() - 1);
    rangeEl.textContent = r.m.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) + ' — ' + last.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    var today = ymd(new Date()), frag = document.createDocumentFragment(), total = 0;
    /* На телефоне текущая неделя начинается с сегодняшнего дня; прошедшие дни — свёрнуты. */
    var narrow = window.matchMedia && window.matchMedia('(max-width: 1199px)').matches, pastBox = null, pastN = 0;
    if (narrow && weekOffset === 0 && ymd(r.m) < today) { pastBox = C.el('details', 'sch-past'); pastBox.appendChild(C.el('summary', '', 'Прошедшие дни недели')); }
    for (var i = 0; i < 7; i++) {
      var d = new Date(r.m); d.setDate(d.getDate() + i); var key = ymd(d);
      var day = C.el('section', 'sch-day' + (key === today ? ' today' : '')); if (key === today) day.setAttribute('aria-current', 'date');
      var dh = C.el('div', 'sch-dh'); dh.append(C.el('span', '', (key === today ? 'Сегодня · ' : '') + d.toLocaleDateString('ru-RU', { weekday: 'short' }) + ', ' + d.getDate() + ' ' + d.toLocaleDateString('ru-RU', { month: 'short' })));
      if (key >= today) { var plus = C.el('button', 'sch-add', '+'); plus.type = 'button'; plus.setAttribute('aria-label', 'Новый урок на ' + d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })); (function (k) { plus.addEventListener('click', function () { chooseFormat(k); }); })(key); dh.appendChild(plus); }
      day.appendChild(dh);
      var list = [];
      items.forEach(function (l) { if (String(l.start_time).slice(0, 10) === key) list.push({ k: 'lesson', l: l }); });
      groups.forEach(function (g) { if (String(g.start_time).slice(0, 10) === key) list.push({ k: 'group', l: g }); });
      list.sort(function (a, b) { return String(a.l.start_time).localeCompare(String(b.l.start_time)); });
      if (!list.length) { day.classList.add('empty'); day.appendChild(C.el('p', 'sch-none', 'Занятий нет')); }
      list.forEach(function (x) { total++; day.appendChild(card(x)); });
      if (pastBox && key < today) { pastBox.appendChild(day); pastN += list.length; } else frag.appendChild(day);
    }
    if (pastBox) { pastBox.firstChild.textContent = 'Прошедшие дни недели' + (pastN ? ' · занятий: ' + pastN : ''); frag.insertBefore(pastBox, frag.firstChild); }
    grid.replaceChildren(frag);
    if (!total) grid.insertBefore(C.empty('На этой неделе занятий нет. Добавьте урок кнопкой «+ Урок».'), grid.firstChild);
    var bell = items.filter(function (l) { return String(l.payment_status || '').toUpperCase() === 'AWAITING_PAYMENT' && !isCancelled(l); }).length; void bell;
  }

  function card(x) {
    var l = x.l, g = x.k === 'group', b = C.el('button', 'sch-item' + (!g && isCancelled(l) ? ' cancelled' : ''));
    b.type = 'button';
    var w = C.el('span', 'sch-w');
    w.append(C.el('span', 'sch-t', C.hhmm(l.start_time) + (l.duration_minutes ? ' · ' + l.duration_minutes + ' мин' : '')));
    w.append(document.createElement('br'), document.createTextNode(g ? (l.group_name || 'Группа') : (l.name || 'Занятие')));
    b.appendChild(w);
    var m = C.el('span', 'sch-m'); m.appendChild(C.el('span', 'c-tag', g ? 'Группа' : 'Индивидуально'));
    var s = C.subjectLabel(l.subject); if (s) m.appendChild(C.el('span', '', s));
    if (!g) { var ps = C.payStatus(l.payment_status); if (ps && !isCancelled(l)) m.appendChild(C.el('span', 'c-pay ' + ps.cls, ps.text)); }
    var st = status(g ? l.status : l.lesson_status); if (st && (isCancelled(l) || /Идёт|Завершено/.test(st))) m.appendChild(C.el('span', '', st));
    b.appendChild(m);
    b.addEventListener('click', function () { g ? openGroup(l) : openLesson(l); });
    return b;
  }

  function fmtWhen(l) { var d = parseDay(String(l.start_time).slice(0, 10)); return fmtLong(d) + ', ' + C.hhmm(l.start_time); }

  function openGroup(g) {
    var bd = C.el('div', 'sch-facts');
    bd.append(C.el('p', '', fmtWhen(g)), C.el('p', '', [C.subjectLabel(g.subject), C.subjectLabel(g.study_goal)].filter(Boolean).join(' · ')));
    if (g.participants != null) bd.append(C.el('p', '', 'Были: ' + (g.attended || 0) + ' из ' + g.participants));
    var target = g.group_id ? '/app/cabinet/students.html?' + new URLSearchParams({ group: g.group_id, lesson: g.id }) : C.legacy('teacher', 'groups');
    var a = C.el('div', 'sch-acts');
    C.flowButtons(Object.assign({ kind: 'group_lesson' }, g)).forEach(function (b) { a.appendChild(b); });
    a.appendChild(C.button('Участники занятия', 'secondary', target)); bd.appendChild(a);
    openModal = C.modal({ title: g.group_name || 'Групповое занятие', body: bd });
  }

  function openLesson(l) {
    var bd = C.el('div', 'sch-facts'), cancelled = isCancelled(l), st = status(l.lesson_status);
    bd.append(C.el('p', '', fmtWhen(l) + (l.duration_minutes ? ' · ' + l.duration_minutes + ' мин' : '')),
      C.el('p', '', [C.subjectLabel(l.subject), C.subjectLabel(l.study_goal)].filter(Boolean).join(' · ')));
    var ps = C.payStatus(l.payment_status), line = [st, ps && ps.text, Number(l.price) > 0 ? Number(l.price).toLocaleString('ru-RU') + ' ₽' : ''].filter(Boolean).join(' · ');
    if (line) bd.append(C.el('p', '', line));
    var out = C.el('div'); out.setAttribute('aria-live', 'polite');
    var acts = C.el('div', 'sch-acts'), m;
    function fail(e) { out.replaceChildren(Object.assign(C.el('p', 'sch-err', msg(tr(e))), { role: 'alert' })); }
    function done(text) { m.close(); C.toast(text); load(); }
    function busy(btn, fn) {
      btn.disabled = true; var t = btn.textContent; out.replaceChildren();
      return fn().then(function () { }, function (e) { fail(e); }).then(function () { btn.disabled = false; btn.textContent = t; });
    }
    if (!cancelled) {
      var isDone = /Завершено/.test(st);
      if (!isDone) {
        C.flowButtons(l).forEach(function (b) { acts.appendChild(b); });
        if (C.lessonState(l) === 'planned') {
          acts.appendChild(C.button('Перенести', 'secondary', function () { reschedulePanel(l, out, m, done, fail); }));
          acts.appendChild(C.button('Отменить', 'secondary', function () { cancelPanel(l, out, m, done, fail); }));
        }
      }
      if (window.AdeliaLessonPayment) {
        var pw = C.el('div', 'sch-acts'); pw.style.marginTop = '0';
        pw.innerHTML = window.AdeliaLessonPayment.buttons(Object.assign({}, l, { name: l.name })) || '';
        if (pw.children.length) acts.append.apply(acts, [].slice.call(pw.children));
      }
    }
    bd.append(out, acts);
    m = openModal = C.modal({ title: l.name || 'Занятие', body: bd });
    document.addEventListener('adelia:lesson-payment-changed', function h() { document.removeEventListener('adelia:lesson-payment-changed', h); m.close(); setTimeout(load, 250); });
  }

  /* ---- свободное время: рабочие часы минус занятия этого дня ---- */
  var hoursP = null;
  function workingHours() { if (!hoursP) hoursP = C.api('/teacher/working-hours').then(function (d) { return d.items || []; }, function () { hoursP = null; return []; }); return hoursP; }
  function mins(t) { var m = String(t || '').match(/(\d{2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
  function hm(n) { return p2(Math.floor(n / 60)) + ':' + p2(n % 60); }
  function freeSlots(day, duration, skipId) {
    var next = ymd(new Date(parseDay(day).getTime() + 864e5));
    return Promise.all([workingHours(), C.api('/teacher/crm/schedule?start=' + day + 'T00:00:00&end=' + next + 'T00:00:00&limit=100').catch(function () { return { items: [] }; })]).then(function (a) {
      var wd = (parseDay(day).getDay() + 6) % 7;
      var spans = a[0].filter(function (w) { return w.active !== false && Number(w.weekday) === wd; }).map(function (w) { return [mins(w.start_time), mins(w.end_time)]; });
      var busy = (a[1].items || []).filter(function (l) { return !isCancelled(l) && Number(l.id) !== Number(skipId); }).map(function (l) { var st = mins(String(l.start_time).slice(11)); return [st, st + Number(l.duration_minutes || 60)]; });
      groups.concat([]).forEach(function (g) { if (String(g.start_time).slice(0, 10) === day && String(g.status || '').toUpperCase() !== 'CANCELLED') busy.push([mins(String(g.start_time).slice(11)), mins(String(g.end_time || '').slice(11)) || mins(String(g.start_time).slice(11)) + 60]); });
      var nowM = day === ymd(new Date()) ? new Date().getHours() * 60 + new Date().getMinutes() : -1, out = [];
      spans.forEach(function (sp) {
        for (var t = Math.ceil(sp[0] / 30) * 30; t + duration <= sp[1]; t += 30) {
          if (t <= nowM) continue;
          if (busy.some(function (b) { return t < b[1] && t + duration > b[0]; })) continue;
          if (out.indexOf(t) < 0) out.push(t);
        }
      });
      return out.sort(function (x, y) { return x - y; }).map(hm);
    });
  }
  /* Под полем даты и времени — кнопки свободного времени в этот день. */
  function slotPicker(input, durationOf, skipId) {
    var box = C.el('div', 'sch-slots'); box.setAttribute('aria-live', 'polite');
    var last = '';
    function refresh() {
      var day = String(input.value).slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) { box.replaceChildren(); return; }
      var key = day + '|' + durationOf(); if (key === last) return; last = key;
      box.replaceChildren(C.el('span', 'sch-slots-l', 'Ищу свободное время…'));
      freeSlots(day, durationOf(), skipId).then(function (list) {
        if (String(input.value).slice(0, 10) !== day) return;
        if (!list.length) { box.replaceChildren(C.el('span', 'sch-slots-l', 'В рабочих часах этого дня свободного времени нет.')); return; }
        var chips = list.slice(0, 16).map(function (t) {
          var b = C.el('button', 'sch-slot', t); b.type = 'button';
          b.setAttribute('aria-pressed', String(String(input.value).slice(11, 16) === t));
          b.addEventListener('click', function () { input.value = day + 'T' + t; [].forEach.call(box.querySelectorAll('.sch-slot'), function (x) { x.setAttribute('aria-pressed', String(x === b)); }); });
          return b;
        });
        box.replaceChildren.apply(box, [C.el('span', 'sch-slots-l', 'Свободно:')].concat(chips));
      });
    }
    input.addEventListener('change', refresh); input.addEventListener('input', refresh);
    setTimeout(refresh, 0);
    return { el: box, refresh: function () { last = ''; refresh(); } };
  }

  function reschedulePanel(l, out, m, done, fail) {
    var f = C.el('form', 'sch-form'), lab = C.el('label', '', 'Новое время'), inp = document.createElement('input');
    inp.type = 'datetime-local'; inp.required = true; inp.value = String(l.start_time).slice(0, 16); inp.name = 'desired_start'; lab.appendChild(inp);
    var go = C.button('Перенести', 'primary'); go.type = 'submit';
    var picker = slotPicker(inp, function () { return Number(l.duration_minutes || 60); }, l.id);
    f.append(lab, picker.el, go); out.replaceChildren(f);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!inp.value || inp.value === String(l.start_time).slice(0, 16)) { fail(new Error('Выберите новое время.')); return; }
      go.disabled = true;
      post('/teacher/lesson/reschedule', { lesson_id: l.id, desired_start: inp.value, note: 'CABINET_SCHEDULE' }).then(function (r) {
        done(r.status === 'waiting_occupant' ? 'Запрос создан — нужно согласие другого ученика.' : 'Занятие перенесено.');
      }, function (er) { go.disabled = false; fail(er); });
    });
    inp.focus();
  }

  function cancelPanel(l, out, m, done, fail) {
    var f = C.el('form', 'sch-form'), lab = C.el('label', '', 'Причина отмены (можно оставить пустой)'), inp = document.createElement('input');
    inp.name = 'reason'; inp.maxLength = 300; lab.appendChild(inp);
    f.append(lab, C.el('p', 'sch-ok', 'Отменить занятие? Оплата и минуты ученика не сгорят.'));
    var go = C.button('Да, отменить занятие', 'primary'); go.type = 'submit'; f.appendChild(go); out.replaceChildren(f);
    f.addEventListener('submit', function (e) {
      e.preventDefault(); go.disabled = true;
      post('/teacher/lesson/cancel', { lesson_id: l.id, reason: inp.value }).then(function () { done('Занятие отменено без штрафа.'); }, function (er) { go.disabled = false; fail(er); });
    });
    inp.focus();
  }

  var HUMAN = { PHYSICS: 'Физика', CHEMISTRY: 'Химия', MATH: 'Математика', SCHOOL: 'Школьная программа', EGE: 'ЕГЭ', OGE: 'ОГЭ', OLYMPIAD: 'Олимпиада' };
  function h(x) { return HUMAN[x] || x || ''; }

  function createPanel(pre) {
    pre = (pre && typeof pre === 'object' && !pre.target && (pre.user_id || pre.date)) ? pre : null;
    var f = C.el('form', 'sch-form'), out = C.el('div'); out.setAttribute('aria-live', 'polite');
    function field(label, ctrl) { var l = C.el('label', '', label); l.appendChild(ctrl); f.appendChild(l); return ctrl; }
    var stu = document.createElement('select'); stu.name = 'user_id'; stu.required = true; stu.innerHTML = '<option value="">Загружаю учеников…</option>';
    field('Ученик', stu);
    var prog = document.createElement('select'); prog.name = 'program_id'; prog.disabled = true; prog.innerHTML = '<option value="">Сначала выберите ученика</option>';
    field('Направление', prog);
    var when = document.createElement('input'); when.type = 'datetime-local'; when.name = 'start_time'; when.required = true;
    var n = new Date(Date.now() + 3600000); n.setMinutes(Math.ceil(n.getMinutes() / 30) * 30, 0, 0); when.value = ymd(n) + 'T' + p2(n.getHours()) + ':' + p2(n.getMinutes());
    if (pre && pre.date) when.value = pre.date + 'T' + (pre.date === ymd(new Date()) ? when.value.slice(11, 16) : '16:00');
    field('Дата и время', when);
    var dur = document.createElement('select'); dur.name = 'duration_minutes';
    [30, 45, 60, 90, 120].forEach(function (v) { var o = document.createElement('option'); o.value = v; o.textContent = v + ' минут'; if (v === 60) o.selected = true; dur.appendChild(o); });
    field('Длительность', dur);
    var picker = slotPicker(when, function () { return Number(dur.value) || 60; });
    f.appendChild(picker.el); dur.addEventListener('change', picker.refresh);
    var rep = document.createElement('select'); rep.name = 'repeat_weeks';
    [[1, 'Не повторять'], [4, 'Каждую неделю · 4 недели'], [8, 'Каждую неделю · 8 недель'], [12, 'Каждую неделю · 12 недель'], [16, 'Каждую неделю · 16 недель']].forEach(function (v) { rep.appendChild(new Option(v[1], v[0])); });
    field('Повтор', rep);
    var pay = document.createElement('select'); pay.name = 'payment_mode';
    [['AWAITING_PAYMENT', 'Оплата до занятия'], ['BALANCE', 'Из баланса ученика'], ['FREE', 'Бесплатное занятие']].forEach(function (v) { var o = document.createElement('option'); o.value = v[0]; o.textContent = v[1]; pay.appendChild(o); });
    field('Оплата', pay);
    var go = C.button('Создать урок', 'primary'); go.type = 'submit'; f.append(out, go);
    function fail(e) { out.replaceChildren(Object.assign(C.el('p', 'sch-err', msg(tr(e))), { role: 'alert' })); }
    var programs = [];
    C.api('/teacher/crm/students?limit=500').then(function (d) {
      stu.innerHTML = '<option value="">Выберите ученика</option>';
      (d.items || []).forEach(function (s) { var o = document.createElement('option'); o.value = s.id; o.textContent = s.name || 'Ученик'; stu.appendChild(o); });
      if (pre && pre.user_id) { stu.value = String(pre.user_id); stu.dispatchEvent(new Event('change')); }
    }, function (e) { stu.innerHTML = '<option value="">—</option>'; fail(e); });
    stu.addEventListener('change', function () {
      programs = []; prog.disabled = true; out.replaceChildren(); if (!stu.value) return;
      C.api('/teacher/lesson/options?user_id=' + encodeURIComponent(stu.value)).then(function (d) {
        programs = d.programs || [];
        prog.innerHTML = '<option value="">Выберите направление</option>';
        programs.forEach(function (p) { var o = document.createElement('option'); o.value = p.id; o.textContent = h(p.subject) + ' · ' + h(p.study_goal); prog.appendChild(o); });
        if (programs.length === 1) prog.value = String(programs[0].id);
        prog.disabled = false;
        if (!programs.length) out.replaceChildren(C.el('p', 'sch-err', 'У ученика нет подтверждённого направления. Добавьте его в карточке ученика.'));
      }, fail);
    });
    var m = C.modal({ title: 'Новый урок', body: f, actions: [{ text: 'Закрыть', kind: 'secondary' }] });
    f.addEventListener('submit', function (e) {
      e.preventDefault(); out.replaceChildren();
      if (!stu.value) { fail(new Error('Выберите ученика.')); return; }
      var b = { user_id: Number(stu.value), start_time: when.value, duration_minutes: Number(dur.value), payment_mode: pay.value };
      if (prog.value) b.program_id = Number(prog.value);
      var weeks = Math.max(1, Math.min(26, Number(rep.value) || 1));
      go.disabled = true;
      /* Повтор — те же запросы создания урока по одному на каждую неделю; занятое время пропускается и называется. */
      var made = 0, skipped = [], firstErr = null;
      var starts = []; for (var i = 0; i < weeks; i++) { var d0 = new Date(parseDay(when.value.slice(0, 10)).getTime() + i * 7 * 864e5); starts.push(ymd(d0) + 'T' + when.value.slice(11, 16)); }
      starts.reduce(function (p, st, i) {
        return p.then(function () {
          if (weeks > 1) out.replaceChildren(C.el('p', 'sch-ok', 'Создаю ' + (i + 1) + ' из ' + weeks + '…'));
          return post('/teacher/lesson/create', Object.assign({}, b, { start_time: st })).then(function () { made++; }, function (er) {
            if (weeks === 1) throw er;
            firstErr = firstErr || er; skipped.push(st.slice(8, 10) + '.' + st.slice(5, 7));
          });
        });
      }, Promise.resolve()).then(function () {
        if (!made && firstErr) throw firstErr;
        m.close();
        C.toast(weeks === 1 ? 'Занятие назначено.' : 'Создано занятий: ' + made + (skipped.length ? '. Не получилось: ' + skipped.join(', ') + ' — ' + msg(tr(firstErr)) : ''));
        if (window.__schNoBoot) { if (window.__schAfterCreate) window.__schAfterCreate(); return; }
        return showCreatedWeek(when.value.slice(0, 10));
      }).catch(function (er) { go.disabled = false; fail(er); });
    });
  }

  function showCreatedWeek(day) {
    weekOffset = Math.floor((Date.parse(day) - Date.parse(ymd(monday(0)))) / 604800000);
    return load();
  }

  function createGroupPanel(group, onCreated) {
    var form = C.el('form', 'sch-form'), feedback = C.el('div');
    feedback.setAttribute('aria-live', 'polite');
    function field(label, input, values) {
      Object.assign(input, values);
      var wrapper = C.el('label', '', label);
      wrapper.appendChild(input); form.appendChild(wrapper);
      return input;
    }
    var select = field('Группа', document.createElement('select'), { required: true, disabled: true });
    var day = field('Дата первого занятия', document.createElement('input'), { type: 'date', required: true });
    var clock = field('Время по расписанию', document.createElement('input'), { type: 'time', required: true, step: 900 });
    var duration = field('Длительность, мин', document.createElement('input'),
      { type: 'number', required: true, min: 30, max: 240, step: 15, value: 60 });
    var weeks = field('Количество недель', document.createElement('input'),
      { type: 'number', required: true, min: 1, max: 26, value: 1 });
    var submit = C.button('Добавить в расписание', 'primary');
    submit.type = 'submit'; submit.disabled = true;
    form.append(feedback, submit);
    var modal = C.modal({ title: 'Групповое занятие', body: form });

    function error(e) {
      var conflict = /^schedule_conflict:(.+)$/.exec(e.message);
      var text = conflict ? 'В расписании занято: ' + conflict[1] :
        ({ quarter_hour_required: 'Выберите время с шагом 15 минут.',
           lesson_crosses_midnight: 'Урок должен закончиться до полуночи.',
           invalid_duration: 'Укажите от 30 до 240 минут с шагом 15.',
           invalid_weeks: 'Укажите от 1 до 26 недель.',
           start_date_too_far: 'Выберите дату в пределах года.' })[e.message] || msg(e);
      feedback.replaceChildren(C.error(text));
    }
    function fill(list) {
      select.appendChild(new Option('Выберите группу', ''));
      list.forEach(function (g) { select.appendChild(new Option(g.name || 'Группа', g.id)); });
      if (group) select.value = String(group.id);
      select.disabled = false; submit.disabled = !list.length;
      if (list.length) select.focus();
      else feedback.replaceChildren(C.empty('Сначала создайте учебную группу.'));
    }
    if (group) fill([group]);
    else C.api('/teacher/groups').then(function (d) {
      if (form.isConnected) fill((d.items || []).filter(function (g) { return g.active !== false && g.active !== 0; }));
    }, error);

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (submit.disabled || !form.reportValidity()) return;
      submit.disabled = true; feedback.replaceChildren();
      post('/teacher/group/weekly-session', {
        group_id: Number(select.value), starts_on: day.value,
        weekday: (new Date(day.value).getUTCDay() + 6) % 7, start_time: clock.value,
        duration_minutes: Number(duration.value), weeks: Number(weeks.value)
      }).then(function (result) {
        modal.close();
        C.toast(result.already_created ? 'Занятия уже есть в расписании.' : 'Занятий добавлено: ' + result.lesson_count);
        return onCreated(result.starts_on || day.value);
      }, function (e) { submit.disabled = false; error(e); });
    });
  }

  function chooseFormat(date) {
    date = typeof date === 'string' ? date : '';
    C.modal({ title: 'Новый урок', actions: [
      { text: 'Индивидуально', kind: 'primary', onClick: function () { queueMicrotask(function () { createPanel(date ? { date: date } : null); }); } },
      { text: 'Группа', kind: 'secondary', onClick: function () { queueMicrotask(function () { createGroupPanel(null, showCreatedWeek); }); } },
      { text: 'Отмена', kind: 'text' }
    ] });
  }

  window.CabSchedule = { create: createPanel, createGroup: createGroupPanel };
  if (window.__schNoBoot) return;
  C.boot({
    role: 'teacher', menu: C.TEACHER_MENU, active: 'schedule',
    render: function (main) {
      var params = new URLSearchParams(location.search), id = Number(params.get('id')), day = params.get('date') || '';
      if (Number.isSafeInteger(id) && id > 0 && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
        var targetDay = Date.parse(day), firstDay = Date.parse(ymd(monday(0)));
        if (Number.isFinite(targetDay)) {
          weekOffset = Math.floor((targetDay - firstDay) / 604800000);
          focus = { id: id, group: params.get('kind') === 'group_lesson' };
        }
      }
      main.appendChild(C.el('h1', 'cab-title', 'Расписание'));
      bar = C.el('div', 'sch-bar');
      var prev = C.button('← Неделя', 'secondary', function () { weekOffset--; load(); });
      var next = C.button('Неделя →', 'secondary', function () { weekOffset++; load(); });
      var tod = C.button('Сегодня', 'secondary', function () { weekOffset = 0; load(); });
      rangeEl = C.el('div', 'sch-range'); rangeEl.setAttribute('aria-live', 'polite');
      var add = C.button('+ Урок', 'primary', chooseFormat);
      bar.append(prev, rangeEl, next, tod, add);
      grid = C.el('div', 'sch-week'); grid.setAttribute('aria-live', 'polite');
      for (var i = 0; i < 3; i++) grid.appendChild(C.el('div', 'c-skel'));
      main.append(bar, grid);
      document.title = 'Расписание — Аделия';
      document.addEventListener('adelia:lesson-payment-changed', function () { setTimeout(load, 250); });
      document.addEventListener('adelia:lesson-flow-changed', function () { if (openModal) { openModal.close(); openModal = null; } setTimeout(load, 250); });
      return load();
    }
  });
})();
