/* Справочник формул ученика в стиле «Журнал». Те же адреса, что и у классического экрана. */
(function () {
  'use strict';
  var katexLoad = null;
  function ensureKatex() {
    if (window.katex) return Promise.resolve(true);
    if (katexLoad) return katexLoad;
    katexLoad = new Promise(function (resolve) {
      var s = document.createElement('script'), done = false;
      function finish(ok) { if (!done) { done = true; resolve(ok); } }
      s.src = '/app/vendor/katex.min.js?v=0.16.11'; s.async = true;
      s.onload = function () { finish(!!window.katex); }; s.onerror = function () { finish(false); };
      document.head.appendChild(s); setTimeout(function () { finish(false); }, 3500);
    });
    return katexLoad;
  }
  function paintMath(root) {
    root.querySelectorAll('.fx-math').forEach(function (el) {
      try { if (window.katex) window.katex.render(el.dataset.latex || '', el, { throwOnError: false, displayMode: true, strict: false, output: 'mathml' }); } catch (_) {}
    });
  }
  function renderMath(root) { paintMath(root); if (!window.katex) ensureKatex().then(function (ok) { if (ok) paintMath(root); }); }
  function math(latex) { var d = C.el('div', 'fx-math', latex || ''); d.dataset.latex = latex || ''; return d; }

  function levelName(type, n) { return n ? n + (type === 'COLLEGE' ? ' курс' : ' класс') : ''; }
  function itemLevel(x) {
    var a = x.education_level === 'COLLEGE' ? x.course_min : x.grade_min, b = x.education_level === 'COLLEGE' ? x.course_max : x.grade_max;
    if (!a) return '';
    return a + (b && b !== a ? '–' + b : '') + (x.education_level === 'COLLEGE' ? ' курс' : ' класс');
  }
  function vars(v) {
    try {
      var x = typeof v === 'string' ? JSON.parse(v) : v;
      if (!Array.isArray(x)) return String(v || '');
      return x.map(function (a) { return typeof a === 'string' ? a : (a.symbol || a.name || '') + (a.description ? ' — ' + a.description : ''); }).filter(Boolean).join('\n');
    } catch (_) { return String(v || ''); }
  }

  function render(main, opts) {
    opts = opts || {};
    var st = { fav: false, type: null, level: null, own: null };
    var controls = C.el('form', 'stu-filters'), query = C.el('input'), subject = C.el('select'), level = C.el('select');
    query.type = 'search'; query.maxLength = 200; query.placeholder = 'Поиск: сила, импульс, моль…'; query.setAttribute('aria-label', 'Поиск формулы');
    subject.setAttribute('aria-label', 'Предмет'); level.setAttribute('aria-label', 'Уровень');
    [['', 'Все предметы'], ['PHYSICS', 'Физика'], ['CHEMISTRY', 'Химия']].forEach(function (e) { subject.appendChild(new Option(e[1], e[0])); });
    var fav = C.button('Избранное', 'secondary'); fav.setAttribute('aria-pressed', 'false');
    controls.append(query, subject, level, fav);
    var note = C.el('p', 'c-row-s'), results = C.el('div'), request = 0, timer = null;
    results.setAttribute('aria-live', 'polite');
    main.append(controls, note, results);

    function fillLevels() {
      var type = st.type || 'SCHOOL', max = type === 'COLLEGE' ? 4 : 11;
      level.replaceChildren(new Option('Мой уровень' + (st.own && st.own.level ? ' · ' + levelName(st.own.type, st.own.level) : ''), ''));
      for (var i = 1; i <= max; i++) level.appendChild(new Option(levelName(type, i), String(i)));
      level.value = st.level && (!st.own || st.level !== st.own.level) ? String(st.level) : '';
    }

    function favButton(x) {
      var b = C.button(x.favorite ? 'В избранном' : 'В избранное', 'text', function (e) {
        e.preventDefault(); e.stopPropagation(); b.disabled = true;
        C.api('/student/formula/favorite', { method: 'POST', body: { formula_id: Number(x.id), favorite: !x.favorite } }).then(function () {
          x.favorite = !x.favorite; b.textContent = x.favorite ? 'В избранном' : 'В избранное';
          b.setAttribute('aria-pressed', String(!!x.favorite));
        }, function (err) { C.toast(err.status === 401 ? 'Войди заново, чтобы сохранить.' : 'Не получилось сохранить.'); }).then(function () { b.disabled = false; });
      });
      b.setAttribute('aria-pressed', String(!!x.favorite));
      return b;
    }

    function card(x) {
      var box = C.el('details', 'c-section fx-card'), sum = C.el('summary', 'fx-sum');
      sum.appendChild(C.el('b', '', x.title || 'Формула'));
      sum.appendChild(C.el('span', 'c-lesson-meta', [C.subjectLabel(x.subject), x.section, x.topic, itemLevel(x)].filter(Boolean).join(' · ')));
      sum.appendChild(math(x.formula_latex));
      if (x.description) sum.appendChild(C.el('span', 'c-row-s', x.description));
      box.appendChild(sum);
      var more = C.el('div', 'fx-more'), act = C.el('div', 'c-actions');
      act.appendChild(favButton(x)); box.append(more, act);
      box.addEventListener('toggle', function () {
        if (!box.open || box.dataset.loaded) return; box.dataset.loaded = '1';
        more.replaceChildren(C.el('div', 'c-skel'));
        C.api('/student/formula?id=' + encodeURIComponent(x.id)).then(function (d) {
          more.replaceChildren();
          [['Обозначения', d.variables_json && d.variables_json !== '[]' ? vars(d.variables_json) : ''], ['Когда применять', d.conditions], ['Откуда берётся', d.derivation], ['Пример', d.example], ['Для экзамена', d.exam_note]].forEach(function (s) {
            if (!s[1]) return; more.append(C.label('', s[0]), C.el('p', 'msg-text', s[1]));
          });
        }, function () { delete box.dataset.loaded; more.replaceChildren(C.el('p', 'c-row-s', 'Подробности не загрузились. Закрой и открой ещё раз.')); });
      });
      return box;
    }

    function load() {
      var current = ++request;
      results.replaceChildren(C.el('div', 'c-skel'), C.el('div', 'c-skel'));
      var p = new URLSearchParams({ q: query.value.trim(), subject: subject.value, favorites: st.fav ? '1' : '0', education_level: st.type || '', level: level.value || '' });
      return C.api('/student/formulas?' + p).then(function (d) {
        if (current !== request) return;
        var edu = d.education || {}, br = d.browse || {};
        if (!st.own) st.own = { type: edu.type || br.education_level || 'SCHOOL', level: edu.level || br.level || null };
        st.type = br.education_level || st.type || st.own.type; st.level = br.level || null;
        fillLevels();
        note.textContent = 'Сейчас: ' + (st.type === 'COLLEGE' ? 'колледж' : 'школа') + (st.level ? ', ' + levelName(st.type, st.level) : ', все уровни') + (st.fav ? ' · только избранное' : '') + '. Нажми на формулу, чтобы увидеть обозначения и пример.';
        var items = d.items || [];
        if (!items.length) { results.replaceChildren(C.empty(st.fav ? 'В избранном пока ничего нет.' : 'Ничего не нашлось. Попробуй другое слово.')); return; }
        results.replaceChildren.apply(results, items.map(card));
        renderMath(results);
      }, function (e) {
        if (current !== request) return;
        if (e.status === 401 && opts.onUnauthorized) { opts.onUnauthorized(); return; }
        results.replaceChildren(C.error(e.message, load));
      });
    }

    controls.addEventListener('submit', function (e) { e.preventDefault(); load(); });
    query.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(load, 300); });
    subject.addEventListener('change', load);
    level.addEventListener('change', load);
    fav.addEventListener('click', function () { st.fav = !st.fav; fav.setAttribute('aria-pressed', String(st.fav)); load(); });
    return load();
  }
  window.CabFormulas = { render: render };
})();
