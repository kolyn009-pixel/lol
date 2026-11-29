#!/usr/bin/env bash
# Снимок живого кода сервера в git-ветку server-live-snapshot-<дата>.
# Зачем: часть модулей есть только на сервере (например, web_backend/student_accounts_api.py,
# day_off_api.py, acquisition_api.py, sport_api.py, self_study_pwa.py, teacher_push_queue.py,
# receipt_accounting.py, core/lesson_reschedule_details.py), и из репозитория сервер не запускается.
#
# Запуск на сервере под root:  bash scripts/server_live_snapshot.sh [базовая-ветка]
# Ничего не меняет в /opt/adelia-current: только читает его и создаёт worktree во /tmp.
# Push делает только после вашего «yes».
set -euo pipefail

LIVE=${LIVE:-/opt/adelia-current}
REPO=${REPO:-/opt/tutorbot}
BASE=${1:-style/adelia-journal-rollout}
BRANCH="server-live-snapshot-$(date +%Y%m%d-%H%M)"
WT="/tmp/$BRANCH"

[ -d "$REPO/.git" ] || { echo "Нет git-репозитория в $REPO" >&2; exit 1; }
LIVE_REAL=$(readlink -f "$LIVE")
echo "Живой релиз: $LIVE_REAL"

git -C "$REPO" fetch --depth=50 origin "$BASE"
git -C "$REPO" worktree add -b "$BRANCH" "$WT" "origin/$BASE"

# Только код. Базы, окружение, загрузки, логи и виртуальное окружение не копируются.
rsync -a --delete \
  --exclude '.git' --exclude 'venv/' --exclude '.venv/' --exclude '__pycache__/' --exclude '*.pyc' \
  --exclude '*.db' --exclude '*.db-*' --exclude '*.sqlite*' --exclude '*.env' --exclude '.env*' \
  --exclude 'data/' --exclude 'uploads/' --exclude 'media/' --exclude 'logs/' --exclude '*.log' \
  --exclude 'backups/' --exclude 'node_modules/' --exclude 'desktop/dist/' \
  "$LIVE_REAL/" "$WT/"

cd "$WT"
git add -A
# Простая проверка на секреты перед коммитом.
if git diff --cached -U0 | grep -E '^\+' | grep -Ei '(bot_?token|api_?key|secret|password|passwd)\s*[=:]\s*["'"'"']?[A-Za-z0-9_\-:]{12,}' ; then
  echo "Похоже на секрет в изменениях выше. Остановлено: уберите его и запустите снова." >&2
  exit 2
fi
git -c user.name="Adelia server" -c user.email="server@adeliatutor.ru" commit -q -m "Snapshot of live server code from $LIVE_REAL" || { echo "Отличий от $BASE нет."; exit 0; }
git --no-pager diff --stat "origin/$BASE"..HEAD | tail -25
read -r -p "Отправить ветку $BRANCH на GitHub? (yes/no) " ans
[ "$ans" = "yes" ] && git push -u origin "$BRANCH" && echo "Готово: $BRANCH"
echo "Worktree: $WT (удалить потом: git -C $REPO worktree remove $WT)"
