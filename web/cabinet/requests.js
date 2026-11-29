/* Кабинет «Журнал»: Заявки преподавателя. Эндпоинты — как в старом центре заявок
   (teacher/requests, request/lesson|schedule/approve|reject, group-registration/review). */
(function () {
  'use strict';
  var el = function (t, c, x) { return C.el(t, c, x); };
  var DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  var ERR = { cross_origin_forbidden: 'Обновите страницу и повторите.', unauthorized: 'Войдите заново.', server_error: 'Сервер не справился. Попробуйте ещё раз.', slot_unavailable: 'Это время уже занято.' };
  var root, loading = false, hadData = false;

  function err(e) { var m = (e && e.message) || ''; return ERR[m] || (/^[a-z_:]+$/.test(m) ? 'Не получилось. Попробуйте ещё раз.' : m || 'Не получилось. Попробуйте ещё раз.'); }
  function post(path, body) { return C.api(path, { method: 'POST', body: body }); }
  function when(s) {
    var d = new Date(String(s || '').replace(' ', 'T')); if (isNaN(d)) return '';
    return d.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' }) + ', ' + C.hhmm(s);
  }
  function meta(parts) { var m = el('div', 'pay-meta'); parts.filter(Boolean).forEach(function (p) { m.appendChild(typeof p === 'string' ? el('span', '', p) : p); }); return m; }
  function row(who, metaParts) { var r = el('article', 'pay-row'), info = el('div', 'pay-info'); info.append(el('div', 'pay-who', who || 'Ученик'), meta(metaParts)); r.appendChild(info); return r; }

  /* Причина отклонения — в окне, а не в системном prompt(). */
  function askReason(title, onOk) {
    var inp = el('input', 'c-ta'); inp.type = 'text'; inp.maxLength = 300; inp.placeholder = 'Причина (можно оставить пустой)'; inp.setAttribute('aria-label', 'Причина');
    C.modal({ title: title, body: inp, actions: [{ text: 'Отмена', kind: 'secondary' }, { text: 'Отклонить', kind: 'primary', onClick: function () { onOk(inp.value.trim()); } }] });
  }

  function act(box, state, fn, okText) {
    var all = box.querySelectorAll('button'); [].forEach.call(all, function (b) { b.disabled = true; }); state.textContent = '';
    return fn().then(function () { C.toast(okText); return load(); }, function (e) { [].forEach.call(all, function (b) { b.disabled = false; }); state.textContent = err(e); });
  }

  function groupRegs(list) {
    var s = C.section('01', 'Запись в группы');
    if (!list.length) { s.appendChild(C.empty('Новых записей в группы нет.')); return s; }
    list.forEach(function (x) {
      var st = x.status === 'WAITLIST' ? 'Лист ожидания' : x.status === 'CONTACTED' ? 'Связались' : 'Новая заявка';
      var r = row(x.name, [el('span', 'c-tag', 'Группа'), x.group_name, x.grade ? x.grade + ' класс' : '', st, x.phone || x.contact || '']);
      var a = el('div', 'c-actions'), state = el('span', 'hw-state'); state.setAttribute('aria-live', 'polite');
      if (x.status !== 'CONTACTED') a.appendChild(C.button('Связались', 'secondary', function () { act(a, state, function () { return post('/teacher/group-registration/review', { request_id: Number(x.id), status: 'CONTACTED' }); }, 'Отмечено: связались.'); }));
      a.appendChild(C.button('Закрыть заявку', 'text', function () {
        C.modal({ title: 'Закрыть заявку?', body: 'Заявка пропадёт из списка.', actions: [{ text: 'Отмена', kind: 'secondary' }, { text: 'Закрыть', kind: 'primary', onClick: function () { act(a, state, function () { return post('/teacher/group-registration/review', { request_id: Number(x.id), status: 'CLOSED' }); }, 'Заявка закрыта.'); } }] });
      }));
      a.appendChild(state); r.appendChild(a); s.appendChild(r);
    });
    return s;
  }

  function lessons(list) {
    var s = C.section('02', 'Запросы занятий');
    if (!list.length) { s.appendChild(C.empty('Ученики пока ничего не запросили.')); return s; }
    list.forEach(function (x) {
      var r = row(x.name, [el('span', 'c-tag', x.is_trial ? 'Пробное' : 'Индивидуально'), when(x.start_time), x.duration_minutes ? x.duration_minutes + ' мин' : '', C.subjectLabel(x.subject), Number(x.price) > 0 ? Number(x.price).toLocaleString('ru-RU') + ' ₽' : '']);
      var a = el('div', 'c-actions'), state = el('span', 'hw-state'); state.setAttribute('aria-live', 'polite');
      a.appendChild(C.button('Подтвердить', 'primary', function () { act(a, state, function () { return post('/teacher/request/lesson/approve', { lesson_id: Number(x.id) }); }, 'Занятие подтверждено.'); }));
      a.appendChild(C.button('Отклонить', 'secondary', function () { askReason('Отклонить запрос?', function (reason) { act(a, state, function () { return post('/teacher/request/lesson/reject', { lesson_id: Number(x.id), reason: reason }); }, 'Запрос отклонён.'); }); }));
      a.appendChild(state); r.appendChild(a); s.appendChild(r);
    });
    return s;
  }

  function slotText(x) {
    var t = (DAYS[Number(x.weekday)] || x.weekday) + ' · ' + String(x.start_time || '').slice(0, 5) + (x.duration_minutes ? ' · ' + x.duration_minutes + ' мин' : '');
    if (x.student_local_weekday && x.student_local_start_time) t += ' (у ученика: ' + x.student_local_weekday + ' · ' + x.student_local_start_time + ')';
    return t;
  }
  function schedules(groups) {
    var s = C.section('03', 'Постоянное расписание');
    if (!groups.length) { s.appendChild(C.empty('Запросов постоянного расписания нет.')); return s; }
    groups.forEach(function (g) {
      var items = g.items || [];
      var r = row(g.name, [el('span', 'c-tag', 'Индивидуально'), items.length + ' в неделю', C.subjectLabel(g.subject), g.region || '']);
      var info = r.querySelector('.pay-info'), state = el('span', 'hw-state'); state.setAttribute('aria-live', 'polite');
      items.forEach(function (x) {
        var line = el('div', 'c-actions req-slot'); line.appendChild(el('span', 'pay-meta', slotText(x)));
        line.appendChild(C.button('Подтвердить', 'secondary', function () { act(r, state, function () { return post('/teacher/request/schedule/approve', { schedule_id: Number(x.id) }); }, 'Время подтверждено.'); }));
        line.appendChild(C.button('Отклонить', 'text', function () { askReason('Отклонить это время?', function (reason) { act(r, state, function () { return post('/teacher/request/schedule/reject', { schedule_id: Number(x.id), reason: reason }); }, 'Время отклонено.'); }); }));
        info.appendChild(line);
      });
      if (items.length > 1) {
        var a = el('div', 'c-actions');
        a.appendChild(C.button('Подтвердить всё', 'primary', function () {
          act(r, state, function () { return items.reduce(function (p, x) { return p.then(function () { return post('/teacher/request/schedule/approve', { schedule_id: Number(x.id) }); }); }, Promise.resolve()); }, 'Расписание подтверждено.');
        }));
        r.appendChild(a);
      }
      r.appendChild(state); s.appendChild(r);
    });
    return s;
  }

  function trials(list) {
    var s = C.section('04', 'Пробные занятия');
    var open = list.filter(function (x) { return x.status === 'NEW' || x.status === 'CONTACTED'; });
    if (!open.length) { s.appendChild(C.empty('Новых заявок на пробное нет.')); return s; }
    open.forEach(function (x) {
      var chosen = x.selected_slot_start || x.trial_start || x.preferred_time;
      var r = row(x.name || x.student_name, [el('span', 'c-tag', 'Пробное'), x.grade ? x.grade + ' класс' : '', C.subjectLabel(x.subject), C.subjectLabel(x.study_goal), chosen ? 'Выбрано: ' + when(chosen) : '', x.status === 'CONTACTED' ? 'Связались' : 'Новая']);
      var a = el('div', 'c-actions');
      /* Назначение пробного (время, Телемост, доска) пока живёт в доске пробных классического кабинета. */
      a.appendChild(C.button('Назначить пробное', 'secondary', C.legacy('teacher', 'requests')));
      r.appendChild(a); s.appendChild(r);
    });
    return s;
  }

  function paint(d) {
    var groups = (d.schedule_groups && d.schedule_groups.length) ? d.schedule_groups : (d.schedule_requests || []).map(function (x) { return { name: x.name, subject: x.subject, region: x.region, items: [x] }; });
    var f = document.createDocumentFragment();
    f.append(groupRegs(d.group_registrations || []), lessons(d.lesson_requests || []), schedules(groups), trials(d.trials || []));
    root.replaceChildren(f);
  }

  function load() {
    if (loading) return Promise.resolve(); loading = true;
    return C.api('/teacher/requests').then(function (d) { hadData = true; paint(d); }, function (e) {
      if (e.status === 401) { location.replace(C.legacy('teacher', 'requests')); return; }
      if (!hadData) root.replaceChildren(C.error(err(e), load)); else C.toast('Не удалось обновить. Показаны прежние данные.');
    }).then(function () { loading = false; });
  }

  C.boot({
    role: 'teacher', menu: C.TEACHER_MENU, active: 'more',
    render: function (main) {
      main.append(el('h1', 'cab-title', 'Заявки'), el('p', 'cab-sub', 'Запись в группы, запросы занятий, постоянное расписание и пробные.'));
      root = el('div'); root.setAttribute('aria-live', 'polite');
      for (var i = 0; i < 3; i++) root.appendChild(el('div', 'c-skel'));
      main.appendChild(root); document.title = 'Заявки — Аделия';
      document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
      return load();
    }
  });
})();
