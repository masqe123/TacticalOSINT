#!/bin/bash
echo "[START] Başlangıç betiği çalıştırılıyor..."

# 0. Eski kilit dosyalarını temizle (Konteyner yeniden başladığında Xvfb çökmesini önler)
echo "[START] Eski Xvfb kilit dosyaları temizleniyor..."
rm -f /tmp/.X99-lock /tmp/.X11-unix/X99

# 1. Xvfb (Virtual Framebuffer) sunucusunu arka planda başlat
echo "[START] Xvfb arka planda :99 portunda başlatılıyor..."
Xvfb :99 -screen 0 1280x800x24 -nolisten tcp &

# 2. Xvfb'nin hazır olması için kısa bir süre bekle
sleep 2

# 3. DISPLAY ortam değişkenini ayarla (Playwright'ın headful tarayıcıyı buraya çizmesi için)
export DISPLAY=:99
echo "[START] DISPLAY ortam değişkeni tanımlandı: DISPLAY=$DISPLAY"

# 4. Express sunucusunu normal olarak başlat
echo "[START] Node.js Express sunucusu başlatılıyor..."
node server.js
