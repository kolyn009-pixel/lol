/* Переписка с преподавателем в стиле «Журнал» для ученика и родителя.
   CabChat.mount(container, {
     load(): Promise<items>, send(text, attachment): Promise, upload(file): Promise<attachment>,
     mine(item): bool, meLabel, placeholder, emptyText, texts: { required, retry, offline }, onUnauthorized()
   }) */
(function () {
  'use strict';
  var MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

  function time(v) {
    var d = new Date(v); if (!v || isNaN(d)) return '';
    var today = new Date().toDateString() === d.toDateString();
    return (today ? '' : d.getDate() + ' ' + MON[d.getMonth()] + ', ') + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function attachments(m) {
    var at = m.attachment;
    var list = Array.isArray(at) ? at : at && Array.isArray(at.items) ? at.items : at && typeof at === 'object' ? [at] : [];
    if (!list.length && m.attachment_ref) list = [{ url: /^\/api\//.test(m.attachment_ref) ? m.attachment_ref : '', name: m.attachment_name, kind: m.attachment_type }];
    return list.filter(function (a) { return a && /^(\/api\/|https:\/\/)/.test(String(a.url || '')); });
  }

  function mount(root, o) {
    var t = o.texts || {};
    var hist = C.el('div', 'msg-hist'); hist.setAttribute('role', 'log'); hist.setAttribute('aria-label', 'История сообщений');
    var form = C.el('form', 'msg-form'), ta = C.el('textarea', 'msg-ta');
    ta.rows = 3; ta.maxLength = 4000; ta.placeholder = o.placeholder || ''; ta.setAttribute('aria-label', 'Сообщение');
    var row = C.el('div', 'msg-form-row'), pick = C.el('label', 'c-btn msg-pick', 'Файл'), file = document.createElement('input');
    file.type = 'file'; file.accept = 'image/*,application/pdf'; file.hidden = true; pick.appendChild(file);
    var fname = C.el('span', 'msg-fname'), send = C.el('button', 'c-btn primary', 'Отправить'); send.type = 'submit';
    var state = C.el('p', 'msg-state'); state.setAttribute('aria-live', 'polite');
    row.append(pick, fname, send); form.append(ta, row, state);
    root.append(hist, form);
    var last = '', busy = false, polling = false, alive = true;

    function bubble(m) {
      var mine = o.mine(m), b = C.el('div', 'msg-b ' + (mine ? 'out' : 'in')), text = m.text != null ? m.text : m.body;
      if (text) b.appendChild(C.el('div', 'msg-text', text));
      attachments(m).forEach(function (a) {
        var l = C.el('a', 'msg-att', (String(a.kind || '').toLowerCase() === 'photo' ? 'Фото: ' : 'Файл: ') + (a.name || 'открыть'));
        l.href = a.url; l.target = '_blank'; l.rel = 'noopener'; b.appendChild(l);
      });
      var st = String(m.status || '').toUpperCase(), meta = [mine ? o.meLabel : 'Преподаватель', time(m.created_at)];
      if (mine) meta.push(st === 'READ' || m.read_at ? 'прочитано' : st === 'FAILED' ? 'не доставлено' : 'отправлено');
      b.appendChild(C.el('span', 'msg-b-t', meta.filter(Boolean).join(' · ')));
      return b;
    }

    function refresh(force) {
      if (!alive || polling || (document.hidden && !force)) return Promise.resolve(); polling = true;
      return o.load().then(function (items) {
        items = items || [];
        var sig = items.map(function (m) { return m.id + ':' + m.status + ':' + (m.read_at || ''); }).join(',');
        if (sig !== last || force) {
          var stick = hist.scrollHeight - hist.scrollTop - hist.clientHeight < 90;
          if (items.length) hist.replaceChildren.apply(hist, items.map(bubble));
          else hist.replaceChildren(C.empty(o.emptyText || 'Сообщений пока нет.'));
          last = sig || 'empty'; if (stick || force) hist.scrollTop = hist.scrollHeight;
        }
        if (state.dataset.net) { state.textContent = ''; delete state.dataset.net; }
      }, function (e) {
        if (e.status === 401 && o.onUnauthorized) { o.onUnauthorized(); return; }
        if (!last) hist.replaceChildren(C.error(e.message, function () { refresh(true); }));
        else if (!busy) { state.textContent = t.offline || 'Нет связи.'; state.dataset.net = '1'; }
      }).then(function () { polling = false; });
    }

    file.addEventListener('change', function () { fname.textContent = file.files[0] ? file.files[0].name : ''; });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit(); });
    form.addEventListener('submit', function (e) {
      e.preventDefault(); if (busy) return;
      var text = ta.value.trim(), f = file.files[0];
      if (!text && !f) { state.textContent = t.required || ''; return; }
      busy = true; send.disabled = true; state.textContent = f ? 'Загружаю файл…' : 'Отправляю…';
      Promise.resolve(f ? o.upload(f) : null).then(function (att) { return o.send(text, att); }).then(function () {
        ta.value = ''; file.value = ''; fname.textContent = ''; state.textContent = 'Отправлено';
        return refresh(true);
      }, function (err) {
        if (err.status === 401 && o.onUnauthorized) { o.onUnauthorized(); return; }
        state.textContent = 'Не получилось отправить. ' + ((t.errors && t.errors[err.message]) || t.retry || '');
      }).then(function () { busy = false; send.disabled = false; });
    });

    var timer = setInterval(function () { refresh(false); }, 20000);
    function onVis() { if (!document.hidden) refresh(false); }
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', function () { clearInterval(timer); });
    return {
      ready: refresh(true),
      destroy: function () { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVis); }
    };
  }

  function upload(url, fields) {
    return function (f) {
      var fd = new FormData(); Object.keys(fields || {}).forEach(function (k) { fd.append(k, String(fields[k])); }); fd.append('file', f);
      return fetch(url, { method: 'POST', credentials: 'same-origin', body: fd }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) { var e = new Error(j.error === 'media_too_large' ? 'Файл слишком большой.' : 'Не получилось загрузить файл.'); e.status = r.status; throw e; }
          return j.attachment;
        });
      });
    };
  }

  window.CabChat = { mount: mount, upload: upload };
})();
