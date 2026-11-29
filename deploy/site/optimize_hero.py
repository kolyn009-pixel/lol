#!/usr/bin/env python3
"""Сжать фото преподавателя для лендинга (2 МБ PNG → WebP/JPEG ~100–200 КБ).

Запуск на сервере ДО выкладки нового landing-e.html (он ссылается на эти файлы):
    sudo python3 deploy/site/optimize_hero.py /var/www/adeliatutor.ru/assets/nikolay-adelia-hero.png
Нужен Pillow: `sudo apt install python3-pil` (или `pip install pillow`).
Создаёт рядом: nikolay-adelia-hero-1536.jpg, -1536.webp, -768.webp. Исходный PNG не трогает.
"""
import os, sys
from PIL import Image

src = sys.argv[1] if len(sys.argv) > 1 else '/var/www/adeliatutor.ru/assets/nikolay-adelia-hero.png'
base = os.path.join(os.path.dirname(src), 'nikolay-adelia-hero')
img = Image.open(src).convert('RGB')
for width in (1536, 768):
    h = round(img.height * width / img.width)
    v = img.resize((width, h), Image.LANCZOS) if width != img.width else img
    v.save(f'{base}-{width}.webp', 'WEBP', quality=80, method=6)
    if width == 1536:
        v.save(f'{base}-1536.jpg', 'JPEG', quality=82, optimize=True, progressive=True)
for name in (f'{base}-1536.webp', f'{base}-768.webp', f'{base}-1536.jpg'):
    print(name, os.path.getsize(name) // 1024, 'КБ')
