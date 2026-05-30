# 🛡️ TacticalOSINT - Coğrafi & Topluluk Odaklı Taktiksel İstihbarat Platformu

TacticalOSINT; Telegram kanalları, Reddit toplulukları ve RSS haber sitelerinden gerçek zamanlı Açık Kaynak İstihbaratı (OSINT) verisi toplayan, verileri yerel yapay zeka (Ollama/Gemma3) ile anlamlandırıp konumlandıran, siber tehdit istihbaratı (CTI) ile zenginleştiren ve taktiksel bir coğrafi harita üzerinde görselleştiren yeni nesil bir tehdit izleme ve analiz panelidir.

---

## 🚀 Öne Çıkan Gelişmiş Özellikler

### 🗺️ 1. Coğrafi İstihbarat Taktiksel Haritası (Geographic Intelligence)
* **Özelleştirilmiş Şema Harita (Varsayılan Koyu Vektör Katmanı):** Platform açıldığında varsayılan olarak **Taktiksel Karanlık Şema (CartoDB Dark Matter)** devreye girer. Arayüzün askeri HUD temasıyla %100 uyumlu, gözü yormayan vektörel bir zemin sunar.
* **Gerçek Zamanlı Yüksek Çözünürlüklü ESRI Uydu Haritası (World Imagery):** Tek tıkla ultra yüksek çözünürlüklü gerçek uydu katmanına geçiş olanağı sağlar.
* **Dinamik Hibrit Sınır ve Şehir Etiketleri:** Uydu haritası katmanı seçildiğinde şehir, bölge, ülke ve sınır adlarının net okunabilmesi için dinamik etiket katmanı uydu görüntüsünün üzerine akıllıca bindirilir.
* **Telemetri Gösterge Paneli:** Haritada görüntülenen aktif harita katmanını, sistemdeki toplam aktif düğüm (node) sayısını ve Leaflet üzerindeki harita koordinatlarını anlık yansıtan gelişmiş taktiksel göstergeler sunar.
* **Dinamik Risk Dalgaları (Core & Pulse Nodes):** Haritada konumlandırılan tehdit verileri, tehdit seviyesine (Düşük: Yeşil, Orta: Turuncu, Kritik: Kırmızı) göre dinamik büyüyen interaktif halkalar (Core Node ve titreşen Pulse Ring) ile temsil edilir.

### 🛡️ 2. Siber Tehdit İstihbaratı (CTI - Cyber Threat Intelligence) Entegrasyonları
* **AbuseIPDB Entegrasyonu (IP İtibar Sorgu & Alarm):** Gelen ham verilerde geçen IP adreslerini anlık olarak yakalar, AbuseIPDB API'si ile sorgular, risk skoru ve botnet/saldırgan/spam analizini detaylı rapor olarak sunar. Kota dostu çalışması için günlük 1000 sorguluk AbuseIPDB kota sınırını aşmayan güvenlik ve takip paneli barındırır.
* **VirusTotal Entegrasyonu (Zararlı Yazılım, URL ve Domain Analizi):** Dosya Hash'lerini (MD5, SHA1, SHA256), şüpheli domain adreslerini ve URL'leri API üzerinden gerçek zamanlı analiz eder. Günlük 500 sorguluk VT kota takip paneli mevcuttur.
* **Arayüz Tehdit Vurgulama & Anlık CTI Bağlantıları:** RSS, Telegram ve Reddit akışlarında geçen tüm IP'ler (`🔒 IP`), Dosya Hash'leri (`🔑 Hash`) ve URL'ler (`🔗 URL`) otomatik regex ile çözümlenir ve tıklandığında sol taraftaki CTI analiz bölmesini otomatik açıp sorgulama başlatan butonlara dönüştürülür.
* **Hızlı Önbellek Mekanizması (Fast Cache):** Aynı IP, Hash veya domain sorgularının API kotalarını tüketmemesi için backend tarafında 15 dakikalık akıllı önbellek mekanizması devrededir.

### ☁️ 3. Meteorolojik Operasyonel Analiz Modülü (OpenWeather)
* **Bağımsız ve Özel Konumlandırma:** Diğer renkli ve numaralandırılmış panellerden tamamen ayrı, sol menünün en altında bağımsız bir kutuda konumlandırılmıştır.
* **Mat ve Yüksek Kontrastlı HUD Tasarımı (kutu içinde gri silik):** Arka planla karışmaması için tok koyu mat gri arka plan (`rgba(24, 24, 27, 0.95)`), ince beyazımsı kenarlıklar ve yüksek kontrastlı beyaz metinlerle okunabilirliği maksimum düzeye getirilmiş taktiksel kutu stili uygulanmıştır.
* **Sürekli Aktif ve Daraltılabilir Yapı:** Varsayılan olarak açık (genişletilmiş) gelir, sağ üstündeki soluk gri `[ GİZLE ] / [ GÖSTER ]` toggle'ı ile istenildiği zaman kapatılabilir.
* **Geo-IP Konum Tabanlı Otomatik Arama:** Arayüz açıldığında Geo-IP servisleri üzerinden kullanıcının giriş yaptığı şehri anında tespit eder (Örn: Ankara ise Ankara), arama kutusuna doldurur ve hava durumunu otomatik sorgular.
* **Operasyonel Askeri Değerlendirme:** İHA/SİHA uçuş uygunluğu (Rüzgar, görüş ve yağışa bağlı olarak OPTIMAL, CAUTION, CRITICAL değerlendirmesi) ve yüksek sıcaklık/kuru rüzgara bağlı orman yangını yayılım riski analizlerini otomatik olarak hesaplar ve operasyonel askeri rapor üretir.

### 📱 4. Gelişmiş Telegram İstihbarat Akışı (Telegram Monitoring)
* **Albüm Gruplama (Media Album Grouping):** Aynı kanaldan 5 saniye içinde peş peşe paylaşılan çoklu görselleri tek bir kartta yan yana albüm önizlemeleri olarak konsolide eder.
* **Görsel Bütünlük:** Metinsiz sadece görsel içeren paylaşımlarda şık `[GÖRSEL / MEDYA PAYLAŞIMI]` yer tutucusu ile arayüz bütünlüğünü korur.
* **Medya Galerisi & Video Önizleme:** İntersept edilen son 50 özgün medya öğesini (fotoğraf/video) piksel hassasiyetinde mikro ızgarada listeler. Videolar için bant genişliğini tüketmeyen hafif ilk-kare oynatma desteği.
* **Doğrudan Telegram Derin Link Desteği:** Kartlara veya galerideki görsellere tıklandığında doğrudan kaynak kanaldaki ilgili mesaja yönlendirir.
* **Kopyalama Tekilleştirme:** Farklı kanallarda paylaşılan birebir aynı mesajları tespit ederek tek karta indirger ve footera alternatif paylaşan kanalları parlak yönlendirme butonları olarak ekler.

### 📱 5. Reddit Topluluk İstihbaratı (Reddit Community Signals)
* **API Blokaj Bypass:** Reddit API engellemelerini aşan Playwright proxy'si üzerinden kesintisiz veri toplama.
* **Çoklu Görsel/Albüm Desteği:** Reddit gönderilerindeki görselleri ve galerileri (single/multiple) çözerek Telegram kartlarıyla birebir aynı boyutlarda şık yarı şeffaf albümler halinde listeler.
* **Yüksek Performanslı Canlı Tarama:** Butona tıklandığında önbelleği bypass eden `concurrent.futures.ThreadPoolExecutor` destekli 4 paralel kanallı hızlı tarama (3 dakikadan ~30 saniyeye indirilmiş yanıt süresi).

### 🤖 6. Yapay Zeka Tehdit & Konum Analizi
* **Ollama Entegrasyonu:** Çekilen tüm ham iletileri yerel Ollama (Gemma 3) yapay zeka modeliyle tarayarak tehdit skoru üretir ve olası olay yerini/ilçesini/koordinatlarını otomatik belirler.

---

## 🛠️ Sistem Mimarisi

Platform tamamen konteynerize edilmiş olup mikroservis mimarisine sahiptir:
* **Frontend:** Next.js (TypeScript, Leaflet Map)
* **Backend:** FastAPI (Python 3.11, SQLAlchemy ORM, Uvicorn, BeautifulSoup)
* **Collector (Kazıcı):** Express.js (Node 20, Playwright / Firefox Headless, Session Management)
* **Veritabanı:** PostgreSQL 16 (Veri kalıcılığı) & SQLite (Hızlı Telegram oturum önbellekleri)
* **Önbellek & Kuyruk:** Redis 7 (Hızlı kuyruk yönetimi)

---

## ⚙️ Kurulum ve Çalıştırma

### 📋 Ön Gereksinimler
Sistemi çalıştırmadan önce makinenizde şunların kurulu olduğundan emin olun:
1. [Docker & Docker Desktop](https://www.docker.com/products/docker-desktop/)
2. (Opsiyonel) Lokal yapay zeka analizleri için [Ollama](https://ollama.com/) (Kurulu değilse sistem dahili kural tabanlı yedek algoritma ile konum ve tehdit puanlamasını sürdürür).

### 🔧 1. Çevre Değişkenlerinin Yapılandırılması
Projenin ana dizininde bulunan **`.env`** dosyasını oluşturun ve kendi API anahtarlarınıza göre düzenleyin (Örnek şablon için `.env.example` dosyasını inceleyebilirsiniz):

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

# OpenWeather Map API Key (Meteoroloji Sorguları İçin Gereklidir)
OPENWEATHER_API_KEY=your_openweather_api_key_here

# AbuseIPDB API Key (IP Analizleri İçin Gereklidir)
ABUSEIPDB_API_KEY=your_abuseipdb_api_key_here

# VirusTotal API Key (Domain/URL/Hash Tehdit Sorguları İçin Gereklidir)
VIRUSTOTAL_API_KEY=your_virustotal_api_key_here
```

### 🐳 2. Sistemi Docker Compose ile Başlatma
Terminalinizden projenin kök dizinine giderek aşağıdaki komutu çalıştırın:

```bash
# Tüm servisleri arka planda derleyerek ayağa kaldırır
docker compose up -d --build
```

Docker tüm servisleri derleyip ayağa kaldırdıktan sonra sisteminiz hazır hale gelecektir:
* **İstihbarat Arayüzü (Frontend):** `http://localhost:3000`
* **API Sunucusu (Backend):** `http://localhost:8000`
* **Kazıcı Proxy (Collector):** `http://localhost:8080`

---

## 🖥️ Kullanım Kılavuzu

### 📡 1. Canlı İzleme ve Harita Kontrolü
* Platformu açtıktan sonra en üstteki Coğrafi İstihbarat Haritasından bölgelerdeki tehdit yoğunluklarını ve olay düğümlerini inceleyebilirsiniz.
* Harita başlığındaki **📡 UYDU HARİTASI** butonuna basarak anlık olarak yüksek çözünürlüklü ESRI uydu görüntüsüne geçebilirsiniz. **🗺️ ŞEMA HARİTA** ile varsayılan göz yormayan karanlık şemalı taktiksel haritaya anında geri dönebilirsiniz.

### 🛡️ 2. Siber Tehdit Analizlerinin Kullanımı (AbuseIPDB & VirusTotal)
* Haber akışlarında veya Telegram iletilerinde geçen IP, Hash ve URL linkleri mavi/mor/kırmızı vurgulu butonlar olarak görünür.
* Vurgulanmış bir IP'ye tıkladığınızda AbuseIPDB paneli otomatik açılır ve AbuseIPDB veritabanında kayıtlı olan itibar puanı, ülke, servis sağlayıcısı ve son kötü niyetli raporları gösterir.
* Hash, domain veya URL butonlarına tıkladığınızda ise VirusTotal analiz bölmesi açılır, zararlı yazılım analiz raporunu, temiz/şüpheli oranını ve tehdit kategorisi özetini listeler.
* Dilerseniz sol taraftaki **`[5] SİBER TEHDİT İSTİHBARATI (ABUSEIPDB)`** ve **`[6] VİRÜSTOTAL ZARARLI ANALİZİ (VIRUSTOTAL)`** panellerindeki arama çubuklarına manuel olarak da IP, Domain, URL ya da dosya hash'i yazıp doğrudan sorgulama başlatabilirsiniz.

### ☁️ 3. Operasyonel Meteoroloji Analizi (OpenWeather)
* Sol menünün en altında yer alan gri askeri paneli inceleyebilirsiniz.
* Sayfa açıldığında giriş konumunuz otomatik olarak algılanıp sorgulandığı için güncel sıcaklık, rüzgar hızı, nem, görüş mesafesi ve bulutluluk durumları anında listelenecektir.
* **Operasyonel Değerlendirme:** Paneldeki *İHA/SİHA Uçuş Uygunluğu* bildirimine bakarak hava muhalefeti olup olmadığını görebilir, rüzgar hızı veya düşük görüş limiti gibi kısıtlamaları inceleyebilirsiniz.
* Farklı bir bölgenin hava durumunu incelemek için arama kutusuna istediğiniz şehir adını (Örn: `Şırnak`, `Hatay`) yazıp **SORGULA** butonuna basmanız yeterlidir.

### 📱 4. Telegram İstihbaratı ve Kanal Yönetimi
* Üstteki menüden **🤖 TELEGRAM İSTİHBARATI** sekmesine geçin.
* Sol taraftaki **`[4] TELEGRAM OPERATÖR BAĞLANTISI`** panelini kullanarak takip listesindeki Telegram kanallarını görebilir veya yeni kanallar ekleyip (`+ EKLE`), dilediğinizi takipten çıkarabilirsiniz (`×`).
* Kanallardan gelen anlık veriler, gruplandırılmış albümleri ve tekilleştirilmiş alternatif kanalları ile birlikte anında akışta görünecektir.

---

## 🛑 Sorumluluk Reddi (Disclaimer)
Bu yazılım eğitim, araştırma, analiz ve Açık Kaynak İstihbaratı (OSINT) gözlemleri amacıyla geliştirilmiştir. Sosyal ağların ve bilgi sağlayıcıların kullanım sözleşmelerine uygun şekilde kullanılması tamamen son kullanıcının sorumluluğundadır.
