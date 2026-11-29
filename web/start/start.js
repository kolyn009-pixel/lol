/* Запись на пробный урок: 3 шага (о себе → время → связь). Без фреймворков. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var form = $('#trialForm'), state = $('#state'), tz = $('#timezone'), tzSelect = $('#timezoneSelect');
  var slotStart = $('#slotStart'), slotEnd = $('#slotEnd'), consent = $('#consent');
  var selected = null, watchTimer = null, prefetchKey = '', prefetchPromise = null;
  var trialRequest = null, createPromise = null, requiredChannel = '', done = false;

  function goal(name, params) { if (window.adeliaGoal) window.adeliaGoal(name, params); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function safeUrl(u) { u = String(u || '').trim(); return /^https:\/\//i.test(u) ? u : '#'; }

  var ERRORS = {
    too_many_attempts: 'Слишком много попыток. Попробуйте через полчаса или оставьте телефон.',
    trial_busy: 'Сейчас много незавершённых записей. Попробуйте через несколько минут или оставьте телефон.',
    consent_required: 'Отметьте согласие на обработку данных.',
    phone_invalid: 'Проверьте номер телефона: нужно 10–15 цифр.',
    name_required: 'Укажите имя.',
    cross_origin_forbidden: 'Обновите страницу и попробуйте ещё раз.'
  };
  function message(code, fallback) { return ERRORS[code] || fallback; }

  /* ---- кто записывается: ученику «ты», родителю «Вы» ---- */
  var COPY = {
    student: { name: 'Как тебя зовут', lead: 'Три коротких шага: пара слов о себе, свободное время и способ связи.', parentNote: false },
    parent: { name: 'Ваше имя', lead: 'Три коротких шага: пара слов об ученике, свободное время и способ связи.', parentNote: true }
  };
  function who() { var r = form.querySelector('input[name="who"]:checked'); return r ? r.value : 'student'; }
  function applyWho() {
    var c = COPY[who()];
    $('#nameLabel').textContent = c.name;
    $('#s-lead').textContent = c.lead;
    $$('.s-consent__parent').forEach(function (x) { x.hidden = !c.parentNote; });
  }
  $$('input[name="who"]').forEach(function (r) { r.addEventListener('change', applyWho); });
  applyWho();

  /* ---- часовой пояс ---- */
  var detected = '';
  try { detected = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
  if (detected && $$('#timezoneSelect option').some(function (o) { return o.value === detected; })) tzSelect.value = detected;
  else $('#tzHint').textContent = 'Выберите свой часовой пояс — время занятий покажем в нём.';
  tz.value = tzSelect.value;
  function tzText() { var o = tzSelect.options[tzSelect.selectedIndex]; return o ? o.text : ''; }

  function slotsUrl() { return '/api/public/trial/slots?timezone=' + encodeURIComponent(tzSelect.value) + '&days=14&duration_minutes=60'; }
  function prefetch() {
    var key = tzSelect.value;
    if (prefetchKey === key && prefetchPromise) return prefetchPromise;
    prefetchKey = key;
    prefetchPromise = fetch(slotsUrl(), { cache: 'no-store' }).then(function (r) {
      return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Не удалось загрузить расписание'); return d; });
    }).catch(function (e) { if (prefetchKey === key) prefetchPromise = null; throw e; });
    return prefetchPromise;
  }
  tzSelect.addEventListener('change', function () { tz.value = tzSelect.value; prefetchKey = ''; prefetchPromise = null; prefetch().catch(function () {}); });

  /* ---- шаги ---- */
  function step(n) {
    $$('.s-step').forEach(function (x) { x.classList.toggle('is-active', x.getAttribute('data-step') === String(n)); });
    $$('[data-step-mark]').forEach(function (x) {
      if (x.getAttribute('data-step-mark') === String(n)) x.setAttribute('aria-current', 'step'); else x.removeAttribute('aria-current');
    });
    var active = form.querySelector('.s-step.is-active h2');
    if (active) { active.tabIndex = -1; active.focus({ preventScroll: true }); }
    var top = form.getBoundingClientRect().top + window.scrollY - 16;
    if (window.scrollY > top) window.scrollTo({ top: top, behavior: 'smooth' });
  }
  $$('[data-back]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (trialRequest) { $('#channelState').textContent = 'Время уже закреплено за вами. Завершите подключение мессенджера.'; return; }
      step(+b.getAttribute('data-back'));
    });
  });

  var dayFmt = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  function dayName(iso) { return dayFmt.format(new Date(iso)); }
  function hhmm(iso) { var m = String(iso || '').match(/T(\d{2}):(\d{2})/); return m ? m[1] + ':' + m[2] : ''; }

  function loadSlots() {
    tz.value = tzSelect.value; step(2);
    $('#slotZone').textContent = 'Время указано для пояса: ' + tzText();
    var box = $('#slots'); box.innerHTML = '<p class="s-hint">Ищу свободные окна…</p>'; $('#slotState').innerHTML = '';
    return prefetch().then(function (d) {
      var days = d.items || [];
      if (!days.length) {
        box.innerHTML = '<div class="s-empty"><b>Свободных окон на ближайшие две недели нет.</b> Оставьте телефон на следующем шаге — преподаватель подберёт время.</div>';
        var b = document.createElement('button'); b.type = 'button'; b.className = 's-btn'; b.textContent = 'Оставить телефон →';
        b.addEventListener('click', function () { selected = null; $('#chosenSlot').textContent = 'Время подберём вместе'; step(3); });
        box.appendChild(b); return;
      }
      box.innerHTML = days.map(function (day) {
        return '<section class="s-day"><h3>' + esc(dayName(day.slots[0].local_start)) + '</h3><div class="s-slots">' +
          day.slots.map(function (s) {
            return '<button type="button" class="s-slot" data-start="' + esc(s.start_time) + '" data-end="' + esc(s.end_time) + '" data-local="' + esc(s.local_start) + '">' + esc(s.label) + '</button>';
          }).join('') + '</div></section>';
      }).join('');
      $$('.s-slot').forEach(function (b) {
        b.addEventListener('click', function () {
          selected = { start: b.getAttribute('data-start'), end: b.getAttribute('data-end'), local: b.getAttribute('data-local') };
          slotStart.value = selected.start; slotEnd.value = selected.end;
          $$('.s-slot').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          $('#chosenSlot').textContent = dayName(selected.local) + ', ' + hhmm(selected.local) + ' · ' + tzText();
          goal('trial_slot');
          setTimeout(function () { step(3); }, 150);
        });
      });
    }).catch(function (e) {
      box.innerHTML = '';
      $('#slotState').innerHTML = '<p class="s-error" role="alert">' + esc(e.message || 'Ошибка загрузки расписания') + '</p>';
    });
  }
  $('#toSlots').addEventListener('click', function () {
    var req = $$('[data-step="1"] [required]');
    for (var i = 0; i < req.length; i++) if (!req[i].reportValidity()) return;
    goal('trial_step1');
    loadSlots();
  });

  /* ---- заявка ---- */
  function payload(extra) {
    var data = {};
    new FormData(form).forEach(function (v, k) { data[k] = v; });
    delete data.who;
    data.consent = consent.checked;
    data.timezone = tz.value;
    data.note = [who() === 'parent' ? 'Записывает родитель.' : '', data.note || ''].filter(Boolean).join(' ');
    if (selected) { data.selected_slot_start = selected.start; data.selected_slot_end = selected.end; data.preferred_time = $('#chosenSlot').textContent; }
    else { delete data.selected_slot_start; delete data.selected_slot_end; data.preferred_time = 'Подобрать время вместе'; }
    delete data.phone;
    return Object.assign(data, extra || {});
  }
  function needConsent() {
    if (consent.checked) return false;
    consent.focus(); consent.reportValidity();
    state.innerHTML = '<p class="s-error" role="alert">' + esc(ERRORS.consent_required) + '</p>';
    return true;
  }
  function postTrial(data) {
    return fetch('/api/public/trial', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(data) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) {
            if (j.error === 'trial_slot_taken') {
              prefetchKey = ''; prefetchPromise = null; loadSlots();
              throw new Error('Это время только что заняли. Выберите другое окно.');
            }
            throw new Error(message(j.error, 'Не удалось записаться. Попробуйте ещё раз.'));
          }
          return j;
        });
      });
  }
  function createLinkingRequest() {
    if (trialRequest) return Promise.resolve(trialRequest);
    if (createPromise) return createPromise;
    if (!selected) return Promise.reject(new Error('Сначала выберите время.'));
    createPromise = postTrial(payload()).then(function (j) {
      var id = Number(j.request_id || 0), token = String(j.manage_token || '');
      if (!id || !token) throw new Error('Не удалось создать защищённый доступ к записи.');
      try { sessionStorage.setItem('adelia_trial_request_id', String(id)); sessionStorage.setItem('adelia_trial_manage_token', token); } catch (e) {}
      trialRequest = { requestId: id, manageToken: token };
      return trialRequest;
    }).catch(function (e) { createPromise = null; throw e; });
    return createPromise;
  }

  /* ---- телефон ---- */
  function postPhone(phone) {
    if (!trialRequest) return postTrial(payload({ phone: phone }));
    /* мессенджер уже начали подключать: время закреплено за этой заявкой, просто добавляем телефон */
    return fetch('/api/public/trial/phone', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ request_id: trialRequest.requestId, manage_token: trialRequest.manageToken, phone: phone }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(message(j.error, 'Не удалось записаться. Попробуйте ещё раз.')); return j; }); });
  }
  $('#phoneSubmit').addEventListener('click', function () {
    if (done) return;
    state.innerHTML = '';
    if (needConsent()) return;
    var phone = $('#phone'), digits = phone.value.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) { phone.focus(); state.innerHTML = '<p class="s-error" role="alert">' + esc(ERRORS.phone_invalid) + '</p>'; return; }
    var btn = $('#phoneSubmit'); btn.disabled = true; btn.textContent = 'Отправляю…';
    postPhone(phone.value.trim()).then(function (j) {
      if (watchTimer) { clearInterval(watchTimer); watchTimer = null; }
      goal('trial_done', { channel: 'phone' });
      success(j.request_id, selected ? 'Время закреплено и ждёт подтверждения преподавателя.' : 'Преподаватель свяжется и подберёт удобное время.',
        'Мы позвоним или напишем по номеру ' + phone.value.trim() + '. Подключить Аделию в Telegram или ВКонтакте можно будет потом.');
    }).catch(function (e) {
      btn.disabled = false; btn.textContent = 'Записаться по телефону';
      state.innerHTML = '<p class="s-error" role="alert">' + esc(e.message) + '</p>';
    });
  });

  /* ---- мессенджер ---- */
  function linked(j, ch) { return ch === 'TELEGRAM' ? !!(j.telegram && j.telegram.linked) : !!(j.vk && j.vk.linked); }
  function channelStatus(id, token) {
    return fetch('/api/public/trial/channel/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', cache: 'no-store', body: JSON.stringify({ request_id: id, manage_token: token }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'status'); return j; }); });
  }
  function watch(id, token, ch) {
    if (watchTimer) clearInterval(watchTimer);
    var tries = 0;
    watchTimer = setInterval(function () {
      tries++;
      channelStatus(id, token).then(function (j) {
        if (linked(j, ch)) {
          clearInterval(watchTimer); watchTimer = null;
          goal('trial_done', { channel: ch.toLowerCase() });
          success(id, 'Время закреплено и ждёт подтверждения преподавателя.', 'Аделия уже на связи в ' + (ch === 'VK' ? 'ВКонтакте' : 'Telegram') + ': там появятся ссылка на урок, доска и чат с преподавателем.');
        }
      }).catch(function () {});
      if (tries >= 150 && watchTimer) { clearInterval(watchTimer); watchTimer = null; $('#channelState').textContent = 'Не дождалась подключения. Если вы уже нажали Start, обновите страницу или оставьте телефон.'; }
    }, 2000);
  }
  function renderLaunch(ch, j) {
    var box = $('#channelState');
    if (ch === 'VK') {
      var code = String(j.vk_code || '').trim();
      box.innerHTML = '<p>Откройте сообщество и отправьте этот код:</p><p class="s-code"><code>' + esc(code) + '</code> <button type="button" class="s-link" id="copyCode">Скопировать</button></p>' +
        '<a class="s-btn s-btn--ink" href="' + esc(safeUrl(j.vk_url)) + '" target="_blank" rel="noopener">Открыть ВКонтакте ↗</a><p class="s-hint">После отправки кода вернитесь сюда — запись завершится сама.</p>';
      var copy = $('#copyCode');
      copy.addEventListener('click', function () {
        (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(function () { copy.textContent = 'Скопировано'; }, function () { copy.textContent = 'Выделите код вручную'; });
      });
    } else {
      box.innerHTML = '<p>Откройте бота и нажмите «Start»:</p><a class="s-btn s-btn--ink" href="' + esc(safeUrl(j.telegram_url)) + '" target="_blank" rel="noopener">Открыть Telegram ↗</a><p class="s-hint">После запуска бота вернитесь сюда — запись завершится сама.</p>';
    }
  }
  function startChannel(ch) {
    if (requiredChannel || done) return;
    state.innerHTML = '';
    if (needConsent()) return;
    requiredChannel = ch;
    $$('[data-pretrial-channel]').forEach(function (b) { b.disabled = true; });
    $('#channelState').textContent = 'Готовлю подключение…';
    createLinkingRequest().then(function (c) {
      return fetch('/api/public/trial/channel/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ request_id: c.requestId, manage_token: c.manageToken, channel: ch }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(message(j.error, 'Не удалось подключить мессенджер.')); return j; }); })
        .then(function (j) {
          renderLaunch(ch, j); watch(c.requestId, c.manageToken, ch);
          $$('[data-pretrial-channel]').forEach(function (b) { if (b.getAttribute('data-pretrial-channel') !== ch) b.disabled = false; });
          requiredChannel = '';
        });
    }).catch(function (e) {
      requiredChannel = '';
      $$('[data-pretrial-channel]').forEach(function (b) { b.disabled = false; });
      $('#channelState').textContent = '';
      state.innerHTML = '<p class="s-error" role="alert">' + esc(e.message) + '</p>';
    });
  }
  $$('[data-pretrial-channel]').forEach(function (b) { b.addEventListener('click', function () { startChannel(b.getAttribute('data-pretrial-channel')); }); });

  function success(id, title, text) {
    done = true;
    var slot = $('#chosenSlot').textContent;
    form.innerHTML = '<section class="s-step is-active s-done" aria-labelledby="s-done-title">' +
      '<p class="s-label">Заявка №' + esc(id) + '</p>' +
      '<h2 id="s-done-title" tabindex="-1">Вы записаны на <em>пробный урок</em></h2>' +
      (slot ? '<p class="s-done__slot">' + esc(slot) + '</p>' : '') +
      '<p><b>' + esc(title) + '</b></p><p>' + esc(text) + '</p>' +
      '<p><a class="s-link" href="/">← На главную</a></p></section>';
    $$('[data-step-mark]').forEach(function (x) { x.removeAttribute('aria-current'); });
    var h = $('#s-done-title'); if (h) h.focus();
  }

  form.addEventListener('submit', function (e) { e.preventDefault(); });
  goal('trial_open');
  setTimeout(function () { prefetch().catch(function () {}); }, 0);
})();
