# nginx: что поменять на сервере

Ничего из этого не применяется само: файлы лежат в репозитории как заготовка.
Порядок — по правилам из CLAUDE.md (сначала копия текущего конфига).

1. Скопировать конфиг сайта на всякий случай:
   `sudo cp /etc/nginx/sites-available/adeliatutor.ru /root/nginx-adeliatutor.ru.bak-$(date +%F)`
2. Скрыть версию nginx: в `/etc/nginx/nginx.conf`, внутри `http { }`, добавить `server_tokens off;`
3. Положить `adelia-security-headers.conf` в `/etc/nginx/snippets/` и в `server { … listen 443 … }` сайта добавить
   `include snippets/adelia-security-headers.conf;`
   Повторить эту строку в каждом `location`, где уже есть свой `add_header` (например, `/assets/`).
   У `/api/` заголовки ставит само приложение — там include не нужен.
4. Кэш статики: `map` из `adelia-static-cache.conf` — в `http { }`, сам `location` — в `server { }` сайта.
5. Проверить и применить: `sudo nginx -t && sudo systemctl reload nginx`
6. Проверить в браузере (DevTools → Network → Headers у главной): есть `Strict-Transport-Security`, `X-Frame-Options`,
   в `Server` нет версии. В консоли не должно быть массовых сообщений CSP. Если они есть по делу — дописать источник в CSP.
7. Через неделю без проблем: в `adelia-security-headers.conf` заменить `Content-Security-Policy-Report-Only` на `Content-Security-Policy`.

Откат: вернуть копию из шага 1 и `sudo systemctl reload nginx`.
