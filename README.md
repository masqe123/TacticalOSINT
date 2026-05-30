# 🛡️ TacticalOSINT - Coğrafi & Topluluk Odaklı Taktiksel İstihbarat Platformu

TacticalOSINT; Telegram kanalları, Reddit toplulukları, RSS haber siteleri ve X (Twitter) hesaplarından gerçek zamanlı veri toplayan, verileri yapay zeka (Ollama/Gemma3) ile anlamlandırıp konumlandıran ve taktiksel bir coğrafi harita üzerinde görselleştiren yeni nesil bir Açık Kaynak İstihbaratı (OSINT) izleme panelidir.

---

## 🚀 Öne Çıkan Özellikler

### 📡 1. Coğrafi İstihbarat Taktiksel Haritası (Geographic Intelligence)
* **Çift Katman Desteği:** Tek tıkla ultra yüksek çözünürlüklü **Gerçek Uydu Görüntüsü (Esri World Imagery)** ile **Taktiksel Karanlık Şema (CartoDB Dark)** katmanları arasında anlık geçiş.
* **Hibrit Sınır ve Şehir Etiketleri:** Uydu görüntüsü seçildiğinde şehir ve bölge adlarının net okunabilmesi için dinamik katman bindirme.
* **Telemetri Paneli:** Haritada görüntülenen aktif katmanı, seçilen tehdit konumunu ve koordinatları anlık yansıtan gelişmiş göstergeler.

### 📱 2. Gelişmiş Telegram İstihbarat Akışı (Telegram Monitoring)
* **Albüm Gruplama (Media Album Grouping):** Aynı kanaldan 5 saniye içinde peş peşe paylaşılan çoklu görselleri tek bir taktiksel kartta yan yana albüm önizlemeleri olarak konsolide eder.
* **Doğrulama ve Kararlılık:** Metinsiz sadece görsel içeren paylaşımlarda şık `[GÖRSEL / MEDYA PAYLAŞIMI]` yer tutucusu ile görsel bütünlük.
* **Medya Galerisi & Video Önizleme:** İntersept edilen son 50 özgün medya öğesini (fotoğraf/video) piksel hassasiyetinde mikro ızgarada listeler. Videolar için bant genişliğini tüketmeyen hafif ilk-kare oynatma desteği.
* **Doğrudan Telegram Derin Link Desteği:** Kartlara veya galerideki görsellere tıklandığında doğrudan kaynak kanaldaki ilgili mesaja yönlendirme.
* **Kopyalama Tekilleştirme:** Farklı kanallarda paylaşılan birebir aynı mesajları tespit ederek tek karta indirger ve footera alternatif paylaşan kanalları parlak yönlendirme butonları olarak ekler.

### 📱 3. Reddit Topluluk İstihbaratı (Reddit Community Signals)
* **429/Cloudflare Blokaj Bypass:** Reddit API engellemelerini aşan Playwright proxy'si üzerinden kesintisiz veri toplama.
* **Çoklu Görsel/Albüm Desteği:** Reddit gönderilerindeki görselleri ve galerileri (single/multiple) çözerek Telegram kartlarıyla birebir aynı boyutlarda şık yarı şeffaf albümler halinde listeleme.
* **Yüksek Performanslı Canlı Tarama:** Butona tıklandığında 10 dakikalık önbelleği bypass eden `concurrent.futures.ThreadPoolExecutor` destekli 4 paralel kanallı hızlı tarama (3 dakikadan ~30 saniyeye indirilmiş yanıt süresi).

### 🤖 4. Yapay Zeka Tehdit & Konum Analizi
* **Ollama Entegrasyonu:** Çekilen tüm ham iletileri yerel Ollama (Gemma 3) yapay zeka modeliyle tarayarak tehdit skoru üretir ve olası olay yerini/ilçesini/koordinatlarını otomatik belirler.

---

## 🛠️ Sistem Mimarisi

Platform tamamen konteynerize edilmiş olup mikroservis mimarisine sahiptir:
* **Frontend:** Next.js (TypeScript, Tailwind CSS, Leaflet Map)
* **Backend:** FastAPI (Python 3.11, SQLAlchemy ORM, Uvicorn, BeautifulSoup)
* **Collector (Kazıcı):** Express.js (Node 20, Playwright / Firefox Headless, Session Management)
* **Veritabanı:** PostgreSQL 16 (Veri kalıcılığı) & SQLite (Hızlı Telegram/Twitter oturum önbellekleri)
* **Önbellek & Kuyruk:** Redis 7 (Hızlı kuyruk yönetimi)

---

## ⚙️ Kurulum ve Çalıştırma

### 📋 Ön Gereksinimler
Sistemi çalıştırmadan önce makinenizde şunların kurulu olduğundan emin olun:
1. [Docker & Docker Compose](https://www.docker.com/products/docker-desktop/)
2. (Opsiyonel) Lokal yapay zeka analizleri için [Ollama](https://ollama.com/) (Kurulu değilse sistem dahili kural tabanlı yedek algoritmaya geçer).

### 🔧 1. Çevre Değişkenlerinin Yapılandırılması
Projenin ana dizininde bulunan **`.env`** dosyasını açın ve kendi konfigürasyonunuza göre düzenleyin:

```env
# Postgres Veritabanı Konfigürasyonu
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_DB=postgres
DATABASE_URL=postgresql://postgres:postgres@db:5432/postgres

# API Bağlantı Adresi
NEXT_PUBLIC_API_URL=http://localhost:8000

# Yapay Zeka (Ollama) Yapılandırması
OLLAMA_HOST=http://host.docker.internal:11434
OLLAMA_MODEL=gemma3:12b-it-q4_K_M

# Twitter Kazıcı Giriş Bilgileri (Oturum açma ve rate-limit koruması için gereklidir)
TWITTER_EMAIL=kullanici_postaniz@example.com
TWITTER_USERNAME=twitter_kullanici_adiniz
TWITTER_PASSWORD=twitter_sifreniz
```

### 🐳 2. Sistemi Docker Compose ile Başlatma
Terminale girerek aşağıdaki komutu çalıştırın:

```bash
# Tüm servisleri arka planda derleyerek ayağa kaldırır
docker compose up -d --build
```

Docker tüm imajları indirip derledikten sonra sisteminiz tamamen hazır hale gelecektir:
* **İstihbarat Arayüzü (Frontend):** `http://localhost:3000`
* **API Sunucusu (Backend):** `http://localhost:8000`
* **Kazıcı Proxy (Collector):** `http://localhost:8080`

---

## 🖥️ Kullanım Kılavuzu

### 📡 1. Canlı İzleme ve Harita Kontrolü
* Paneli açtıktan sonra sol taraftaki Coğrafi İstihbarat Haritasından bölgelerdeki tehdit yoğunluklarını inceleyebilirsiniz.
* Harita başlığındaki **📡 UYDU HARİTASI** butonuna basarak anlık olarak yüksek çözünürlüklü ESRI uydu görüntüsüne geçebilirsiniz. **🗺️ ŞEMA HARİTA** ile varsayılan koyu temalı haritaya geri dönebilirsiniz.

### 📱 2. Telegram İstihbaratı
* Üstteki menüden **TELEGRAM İSTİHBARATI** sekmesine geçin.
* Telegram kanallarından gelen anlık veriler otomatik olarak önünüze düşecektir. Tehdit skorları `DÜŞÜK`, `ORTA`, `YÜKSEK` ve `KRİTİK` olarak renk kodlarıyla işaretlenir.
* Sağ taraftaki **Medya Galerisi** üzerinden en son intersept edilen görsellere hızlıca göz atabilir, tıklayarak orijinal Telegram mesajına gidebilirsiniz.

### 📱 3. Reddit İstihbaratı
* **REDDIT TOPLULUK İSTİHBARATI** sekmesinden r/Turkey, r/CombatFootage gibi kritik topluluklarda paylaşılan en son görselli/albümlü gönderileri inceleyebilirsiniz.
* ** Yenile** butonuna bastığınızda, önbellek süresi bypass edilerek Reddit sunucularından anlık canlı tarama (force-refresh) tetiklenir.

---

## 🛑 Sorumluluk Reddi (Disclaimer)
Bu yazılım eğitim, araştırma ve Açık Kaynak İstihbaratı (OSINT) analizleri amacıyla geliştirilmiştir. Sosyal ağların (X, Reddit, Telegram) kullanım sözleşmelerine uygun şekilde kullanılması tamamen son kullanıcının sorumluluğundadır.
