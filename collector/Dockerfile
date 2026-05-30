# Microsoft'un resmî Playwright & Chromium bağımlılıkları yüklü Node imajı kullanılıyor (En kararlı yöntem)
FROM mcr.microsoft.com/playwright:v1.44.1-jammy

# Çalışma dizinini ayarla
WORKDIR /app

# Bağımlılık tanımlarını kopyala
COPY package*.json ./

# Sürüm kararlılığı için kurulum yap
RUN npm install

# Proje dosyalarını kopyala
COPY . .

# Başlangıç betiğini çalıştırılabilir yap
RUN chmod +x start.sh

# API Portunu aç
EXPOSE 8080

# Xvfb ve Express sunucusunu başlat
CMD ["/bin/bash", "start.sh"]
