# Выкладка улучшений сайта (29.11.2026)

Ветка `feat/site-improvements-20261129` поверх PR #21. На сервер ничего не выкладывалось.
Порядок — по правилам из CLAUDE.md: снимок живых файлов → трёхстороннее слияние → `/root/adelia_update.sh`.

## 1. Что выкладывается через обычное обновление (/opt/adelia-current)

Бэкенд (нужен рестарт `tutorbot-web`):
- `web_backend/api.py`: ограничитель попыток считает каждого посетителя отдельно (`client_ip`), у разных действий свои лимиты; вместо `cgi` используется `web_backend/multipart_form.py`.
- `web_backend/api_v4.py`, `api_v6.py`, `api_v7.py`, `group_workspace_api.py`, `public_group_registration_api.py`, `stage9_api.py`: везде реальный адрес посетителя.
- `web_backend/public_trial.py`: обязательное согласие (`consent_at`), проверка телефона, не больше 6 незавершённых записей одновременно, `attach_phone()`.
- Новый маршрут `POST /api/public/trial/phone`: оставить телефон, если мессенджер не подключился.
- Миграция: колонка `public_trial_requests.consent_at` добавляется сама при первом обращении (`ensure_schema`), данные не меняются.

Фронтенд (`/app/…` и `/start/…`):
- `web/start/` — новая страница записи (стиль «Журнал», телефон, согласие, «кто записывается»). `start-e.css`, `redirect.js` — новые файлы.
- `web/landing-e.*` — отзывы и группы со статичным текстом, ссылки на страницы курсов, картинка для соцсетей, шрифты со своего сервера, Метрика (выключена).
- `web/fonts/`, `web/fonts.css`, `web/metrika.js`, `web/assets/og/adelia-og.png`, `web/courses/` — новые.
- `web/legal.js`: ссылка на тарифы вела на несуществующий `/#prices`.
- `web/public_trial.js` удалён: нигде не подключался и содержал синтаксическую ошибку.

Важно: старая `/start/start.js` и новый сервер несовместимы (сервер теперь требует согласие). Бэкенд и `web/start/` выкладывать вместе.
Если перед обновлением на сервере есть файлы, которых нет в этой ветке, сначала снимок: `bash scripts/server_live_snapshot.sh`.

## 2. Корень сайта (/var/www/adeliatutor.ru) — вручную

Главную (`index.html`) менять только после явного «да» владельца.

```bash
# 1) Сжать фото преподавателя (без этого на новой главной не будет фото!)
sudo apt install -y python3-pil
sudo python3 /opt/adelia-current/deploy/site/optimize_hero.py /var/www/adeliatutor.ru/assets/nikolay-adelia-hero.png

# 2) robots.txt и sitemap.xml
sudo cp /opt/adelia-current/deploy/site/robots.txt /opt/adelia-current/deploy/site/sitemap.xml /var/www/adeliatutor.ru/

# 3) Страницы курсов
for s in oge-fizika ege-fizika oge-himiya; do
  sudo mkdir -p /var/www/adeliatutor.ru/$s
  sudo cp /opt/adelia-current/web/courses/$s.html /var/www/adeliatutor.ru/$s/index.html
done

# 4) Главная — только после «да» владельца
sudo cp /var/www/adeliatutor.ru/index.html /root/index.html.bak-$(date +%F)
sudo cp /opt/adelia-current/web/landing-e.html /var/www/adeliatutor.ru/index.html
```

Предпросмотр до переключения главной: `/app/landing-e.html`, `/app/courses/oge-fizika.html`, `/start/`.

## 3. nginx

См. `deploy/nginx/README.md`: HSTS, запрет встраивания, скрытая версия nginx, CSP в режиме наблюдения, долгий кэш статики с `?v=`.

## 4. После выкладки

- Отзывы: собрать 5–6 настоящих отзывов с Профи.ру в JSON и выполнить `scripts/import_public_reviews.py` (инструкция внутри файла). Пока отзывов нет, на главной стоит ссылка на Профи.ру.
- Метрика: создать счётчик, вписать номер в `web/metrika.js` (`COUNTER_ID`), добавить цели `cta_trial`, `trial_open`, `trial_step1`, `trial_slot`, `trial_done` и упомянуть Метрику в политике конфиденциальности.
- Яндекс Вебмастер: добавить `https://adeliatutor.ru/sitemap.xml`, переобход главной и страниц курсов.
- Проверка: пройти запись на пробное по телефону и через Telegram, убедиться, что заявка пришла преподавателю.

## 5. Проверено

- Самопроверки: `public_trial_protection`, `multipart_form`, `public_group_registration` и ещё 12 в новом CI (`.github/workflows/site-checks.yml`).
- Браузер (Playwright, локальный сервер с заглушками API): главная, 3 страницы курсов и запись на пробное на компьютере и телефоне, без горизонтальной прокрутки и ошибок в консоли; оба пути записи (телефон и Telegram → телефон).
