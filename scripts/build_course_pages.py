#!/usr/bin/env python3
"""Генерирует SEO-страницы курсов (web/courses/*.html) в стиле «Журнал».

Живые адреса: https://adeliatutor.ru/<slug>/ (копия в /var/www/adeliatutor.ru/<slug>/index.html),
предпросмотр: /app/courses/<slug>.html. Цены, группы и профиль преподавателя подгружает landing-e.js.
Запуск: python3 scripts/build_course_pages.py
"""
import html, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANDING = open(os.path.join(ROOT, 'web', 'landing-e.html'), encoding='utf-8').read()
HEADER = re.search(r'<header class="e-header">.*?</header>', LANDING, re.S).group(0)
FOOTER = re.search(r'<footer class="e-footer">.*?</footer>', LANDING, re.S).group(0)
TEACHER = re.search(r'<section class="e-section e-teacher".*?</section>', LANDING, re.S).group(0)
HEADER = HEADER.replace('href="#e-', 'href="/#e-')
TEACHER = TEACHER.replace('<p class="e-label">05 / Преподаватель</p>', '<p class="e-label">04 / Преподаватель</p>')

COMMON_FAQ = [
    ('Как проходит занятие?', 'Онлайн: видеосвязь и общая доска. Ссылку на урок и напоминание присылает Аделия в Telegram или ВКонтакте.'),
    ('Сколько длится урок?', 'Индивидуальное занятие — 60 минут. В мини-группе — по расписанию группы.'),
    ('Индивидуально или в группе — что выбрать?', 'Индивидуально — если нужен свой темп и гибкое время. Мини-группа — если важны постоянное расписание и живое общение, и обычно выходит дешевле за занятие.'),
    ('Как родитель узнает о прогрессе?', 'В кабинете родителя видно расписание, оплату и домашние задания, а раз в месяц приходит отчёт.'),
    ('С чего начать?', 'С пробного урока: выберите свободное время онлайн, и преподаватель подтвердит запись.'),
]

COURSES = [
    dict(slug='oge-fizika', goal='OGE', subject='PHYSICS', gmin=9, gmax=9, grade='9',
         title='Подготовка к ОГЭ по физике онлайн — Аделия',
         desc='Подготовка к ОГЭ по физике онлайн для 9 класса: все темы кодификатора, экспериментальное задание, индивидуально или в мини-группе. Живой преподаватель и отчёты родителям.',
         h1='Подготовка к <em>ОГЭ по физике</em> онлайн', name='ОГЭ по физике',
         lead='Для 9 класса: все темы экзамена, задачи с развёрнутым ответом и экспериментальное задание. Занятия индивидуально или в мини-группе с живым преподавателем.',
         course_text='Все темы экзамена и экспериментальное задание',
         points=['Все разделы кодификатора: механика, тепловые явления, электричество и магнетизм, оптика, квантовые явления',
                 'Экспериментальное задание: как собрать установку, провести измерения и оформить ответ',
                 'Задачи с развёрнутым ответом и разбор критериев проверки',
                 'Домашка с автопроверкой: ошибки возвращаются на повторение',
                 'Пробники в формате экзамена и карта тем: видно, что уже освоено'],
         faq=[('С какого времени начинать готовиться к ОГЭ по физике?', 'Удобнее всего — с начала 9 класса: хватает времени пройти все темы и потренироваться на вариантах. Если до экзамена осталось меньше, составим план под оставшийся срок.')]),
    dict(slug='ege-fizika', goal='EGE', subject='PHYSICS', gmin=11, gmax=11, grade='11',
         title='Подготовка к ЕГЭ по физике онлайн — Аделия',
         desc='Подготовка к ЕГЭ по физике онлайн для 10–11 класса: обе части экзамена, задачи с развёрнутым решением, индивидуально или в мини-группе. Живой преподаватель и отчёты родителям.',
         h1='Подготовка к <em>ЕГЭ по физике</em> онлайн', name='ЕГЭ по физике',
         lead='Для 10–11 класса: первая часть на скорость и точность, вторая — задачи с полным решением по критериям. Индивидуально или в мини-группе с живым преподавателем.',
         course_text='Обе части и задачи с развёрнутым ответом',
         points=['Все разделы кодификатора ЕГЭ, от механики до квантовой физики',
                 'Первая часть: типовые задания и приёмы, которые экономят время',
                 'Вторая часть: как оформить решение, чтобы получить полный балл по критериям',
                 'Домашка с автопроверкой и личный журнал ошибок',
                 'Пробники в формате экзамена и карта тем экзамена'],
         faq=[('Можно ли начать готовиться к ЕГЭ в 11 классе?', 'Да. Сначала определим пробелы, затем составим план по темам, которые дают больше всего баллов за оставшееся время.')]),
    dict(slug='oge-himiya', goal='OGE', subject='CHEMISTRY', gmin=9, gmax=9, grade='9',
         title='Подготовка к ОГЭ по химии онлайн — Аделия',
         desc='Подготовка к ОГЭ по химии онлайн для 9 класса: все темы экзамена и практическая часть, индивидуально или в мини-группе. Живой преподаватель и отчёты родителям.',
         h1='Подготовка к <em>ОГЭ по химии</em> онлайн', name='ОГЭ по химии',
         lead='Для 9 класса: теория без зубрёжки, расчётные задачи и практическая часть экзамена. Индивидуально или в мини-группе с живым преподавателем.',
         course_text='Все темы экзамена и практическая часть',
         points=['Все темы экзамена: строение вещества, реакции, классы неорганических соединений',
                 'Расчётные задачи: алгоритм решения и оформление',
                 'Практическая часть: как спланировать опыт и описать наблюдения',
                 'Домашка с автопроверкой: ошибки возвращаются на повторение',
                 'Пробники в формате экзамена и карта тем'],
         faq=[('Нужна ли база по химии, чтобы начать?', 'Нет. На первом занятии проверим, что уже знакомо, и начнём с тем, где есть пробелы.')]),
]

def page(c):
    url = f'https://adeliatutor.ru/{c["slug"]}/'
    faq = c['faq'] + COMMON_FAQ
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'Course', 'name': c['name'], 'description': c['desc'], 'url': url, 'inLanguage': 'ru',
         'educationalLevel': f'{c["grade"]} класс',
         'provider': {'@type': 'EducationalOrganization', 'name': 'Аделия', 'url': 'https://adeliatutor.ru/'},
         'hasCourseInstance': [{'@type': 'CourseInstance', 'courseMode': 'online'}]},
        {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in faq]},
        {'@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': 'Аделия', 'item': 'https://adeliatutor.ru/'},
            {'@type': 'ListItem', 'position': 2, 'name': c['name'], 'item': url}]}]}
    e = html.escape
    subj_attr = f' data-subject="{c["subject"]}"' if c['subject'] != 'PHYSICS' else ''
    points = '\n'.join(f'        <li>{e(p)}</li>' for p in c['points'])
    faq_html = '\n'.join(f'    <details class="c-faq__item"><summary>{e(q)}</summary><p>{e(a)}</p></details>' for q, a in faq)
    others = ' · '.join(f'<a href="/{x["slug"]}/">{e(x["name"])}</a>' for x in COURSES if x is not c)
    return f'''<!doctype html>
<html lang="ru" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{e(c["title"])}</title>
<meta name="description" content="{e(c["desc"])}">
<meta name="theme-color" content="#FFFFFF">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:locale" content="ru_RU">
<meta property="og:site_name" content="Аделия">
<meta property="og:title" content="{e(c["title"])}">
<meta property="og:description" content="{e(c["desc"])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="https://adeliatutor.ru/app/assets/og/adelia-og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" sizes="32x32" href="/app/assets/icons/adelia-mark-32.png?v=20261022-unified2">
<link rel="apple-touch-icon" sizes="180x180" href="/app/assets/icons/adelia-mark-180.png?v=20261022-unified2">
<link rel="preload" href="/app/fonts/playfair-display-cyrillic-500-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/app/fonts.css?v=20261129-1">
<link rel="stylesheet" href="/app/tokens.css?v=20261129-1">
<link rel="stylesheet" href="/app/landing-e.css?v=20261129-1">
<link rel="stylesheet" href="/app/courses/course-e.css?v=20261129-1">
<script type="application/ld+json">
{json.dumps(ld, ensure_ascii=False, indent=1)}
</script>
</head>
<body class="e-page" data-goal="{c["goal"]}" data-subject="{c["subject"]}">
<a class="e-skip" href="#main">Перейти к содержанию</a>

{HEADER}

<main id="main">
<nav class="c-crumbs" aria-label="Навигация"><a href="/">Аделия</a> / <span aria-current="page">{e(c["name"])}</span></nav>

<section class="e-hero c-hero" aria-labelledby="c-title">
  <div class="e-hero__copy">
    <p class="e-label">{e(c["grade"])} класс · онлайн · индивидуально или в мини-группе</p>
    <h1 class="e-hero__title c-hero__title" id="c-title">{c["h1"]}</h1>
    <p class="e-lead">{e(c["lead"])}</p>
    <div class="e-actions">
      <a class="e-btn e-btn--accent e-btn--lg" href="/start/">Записаться на пробное занятие</a>
      <a class="e-arrow-link" href="#c-program">Что входит в курс →</a>
    </div>
  </div>
</section>

<section class="e-section" id="c-program" aria-labelledby="c-program-title">
  <div class="e-section__head">
    <h2 class="e-h-section" id="c-program-title">Что <em>входит</em></h2>
    <p class="e-label">01 / Программа</p>
  </div>
  <ul class="c-points">
{points}
  </ul>
</section>

<section class="e-section e-courses" id="e-courses" aria-labelledby="c-price-title">
  <div class="e-section__head">
    <h2 class="e-h-section" id="c-price-title">Форматы и <em>цена</em></h2>
    <p class="e-label">02 / Стоимость</p>
  </div>
  <ul class="e-course-list">
    <li class="e-course" data-course="{c["slug"]}" data-goal="{c["goal"]}"{subj_attr} data-grade-min="{c["gmin"]}" data-grade-max="{c["gmax"]}">
        <span class="e-course__grade" aria-hidden="true">{e(c["grade"])}</span>
        <span class="e-course__body">
          <span class="e-course__title">{e(c["name"])}</span>
          <span class="e-course__text">{e(c["course_text"])}</span>
        </span>
        <div class="e-course__formats">
          <a href="/start/?format=individual"><span class="e-label">Индивидуально</span> <span class="e-course__price" data-price>Цена — при записи</span> <span aria-hidden="true">→</span></a>
          <a class="e-course__group is-empty" href="#e-groups" data-group-link><span class="e-label">В группе</span> <span class="e-course__price" data-group-price>Группы набираются</span> <span aria-hidden="true">→</span></a>
        </div>
    </li>
  </ul>
  <p class="e-note">Цена указана за одно занятие: 60 минут индивидуально или занятие в группе.</p>
</section>

<section class="e-band" id="e-groups" aria-labelledby="e-groups-title">
<div class="e-section e-groups">
  <div class="e-section__head">
    <h2 class="e-h-section" id="e-groups-title">Группы и <em>события</em></h2>
    <p class="e-label">03 / Набор</p>
  </div>
  <div class="e-rows" id="e-opportunities" aria-live="polite">
    <p class="e-note">Мини-группы набираются в течение учебного года. Если подходящей группы сейчас нет, начните с пробного урока — подберём формат.</p>
  </div>
</div>
</section>

{TEACHER}

<section class="e-section c-faq" aria-labelledby="c-faq-title">
  <div class="e-section__head">
    <h2 class="e-h-section" id="c-faq-title">Частые <em>вопросы</em></h2>
    <p class="e-label">05 / Вопросы</p>
  </div>
  <div class="c-faq__list">
{faq_html}
  </div>
  <p class="e-note c-others">Другие курсы: {others} · <a href="/#e-courses">все программы</a></p>
</section>

<section class="e-final" aria-labelledby="e-final-title">
  <div class="e-final__inner">
    <h2 class="e-final__title" id="e-final-title">Начните с <em>пробного урока</em></h2>
    <a class="e-btn e-btn--ink e-btn--xl" href="/start/">Записаться</a>
  </div>
</section>
</main>

{FOOTER}

<script src="/app/metrika.js?v=20261129-1" defer></script>
<script src="/app/landing-e.js?v=20261129-1" defer></script>
</body>
</html>
'''

for c in COURSES:
    path = os.path.join(ROOT, 'web', 'courses', c['slug'] + '.html')
    open(path, 'w', encoding='utf-8').write(page(c))
    print('wrote', os.path.relpath(path, ROOT))
