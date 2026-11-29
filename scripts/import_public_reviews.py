#!/usr/bin/env python3
"""Добавить подтверждённые отзывы на лендинг (блок «Отзывы»).

Отзывы берутся только настоящие — например, скопированные из профиля на Профи.ру.
Формат файла (UTF-8 JSON):
  [{"author": "Мария, мама ученика 9 класса", "text": "…", "source_url": "https://profi.ru/profile/SolovyevNV2"}]
Запуск на сервере:
  cd /opt/adelia-current && ADELIA_DB_PATH=/opt/tutorbot/tutor.db /opt/tutorbot/venv/bin/python scripts/import_public_reviews.py reviews.json
Повторный запуск не создаёт дублей (сравнивается текст отзыва).
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from database import connect
from web_backend.public_reviews import add_public_review, ensure_public_reviews_table

def main(path):
    items = json.load(open(path, encoding='utf-8'))
    ensure_public_reviews_table()
    conn = connect()
    existing = {r[0].strip() for r in conn.execute('SELECT text FROM public_reviews')}
    conn.close()
    added = 0
    for i, x in enumerate(items):
        text = str(x.get('text') or '').strip()
        if len(text) < 20 or text in existing:
            continue
        add_public_review(str(x.get('author') or 'Ученик').strip()[:120], text[:1200], x.get('source') or 'Профи.ру',
                          x.get('source_url'), int(x.get('rating') or 5), 10 + i)
        existing.add(text)
        added += 1
    print(f'Добавлено отзывов: {added}, пропущено: {len(items) - added}')

if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
