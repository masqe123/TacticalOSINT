require('dotenv').config();
const express = require('express');
const { scrapeTwitterProfile, submitVerificationCode, lastLoginAttempts, LOGIN_THROTTLE_MS, scrapeUrl } = require('./scraper');

const app = express();
const PORT = process.env.PORT || 8080;

app.use(express.json());

// 1. Sağlık Kontrolü (Health Check)
app.get('/api/health', (req, res) => {
  res.json({ status: 'online', service: 'twitter-collector' });
});

// 2. Twitter Profil Kazıma Uç Noktası (Single Account Scrape)
app.get('/api/twitter/:username', async (req, res) => {
  const username = req.params.username.trim();
  
  if (!username) {
    return res.status(400).json({ error: 'Kullanıcı adı boş olamaz.' });
  }

  console.log(`[API] @${username} için kazıma isteği alındı.`);

  // Parse dynamic Twitter credentials from headers
  const customUsername = req.headers['x-twitter-username'];
  const customPassword = req.headers['x-twitter-password'];
  const customEmail = req.headers['x-twitter-email'] || customUsername;

  const alt1Username = req.headers['x-twitter-alt1-username'];
  const alt1Password = req.headers['x-twitter-alt1-password'];
  const alt1Email = req.headers['x-twitter-alt1-email'] || alt1Username;

  const alt2Username = req.headers['x-twitter-alt2-username'];
  const alt2Password = req.headers['x-twitter-alt2-password'];
  const alt2Email = req.headers['x-twitter-alt2-email'] || alt2Username;

  const alt3Username = req.headers['x-twitter-alt3-username'];
  const alt3Password = req.headers['x-twitter-alt3-password'];
  const alt3Email = req.headers['x-twitter-alt3-email'] || alt3Username;

  const customCredentials = customUsername && customPassword ? {
    username: customUsername.trim(),
    password: customPassword.trim(),
    email: customEmail ? customEmail.trim() : '',
    alternatives: [
      alt1Username && alt1Password ? { username: alt1Username.trim(), password: alt1Password.trim(), email: alt1Email ? alt1Email.trim() : '' } : null,
      alt2Username && alt2Password ? { username: alt2Username.trim(), password: alt2Password.trim(), email: alt2Email ? alt2Email.trim() : '' } : null,
      alt3Username && alt3Password ? { username: alt3Username.trim(), password: alt3Password.trim(), email: alt3Email ? alt3Email.trim() : '' } : null
    ].filter(Boolean)
  } : null;

  try {
    const tweets = await scrapeTwitterProfile(username, customCredentials);
    res.json({
      status: 'success',
      username: username.toLowerCase(),
      count: tweets.length,
      tweets
    });
  } catch (error) {
    console.error(`[API] @${username} kazınırken hata oluştu:`, error.message);
    res.status(500).json({
      status: 'error',
      message: 'Twitter kazıma hatası.',
      detail: error.message
    });
  }
});

// 3. İki Aşamalı Doğrulama Kodu Giriş Uç Noktası (MFA verification code submit)
app.post('/api/twitter/verify', (req, res) => {
  const { code } = req.body;

  if (!code || code.trim().length === 0) {
    return res.status(400).json({ error: 'Doğrulama kodu boş olamaz.' });
  }

  console.log(`[API] Doğrulama kodu gönderildi: ${code}`);

  const isResolved = submitVerificationCode(code.trim());

  if (isResolved) {
    res.json({
      status: 'success',
      message: 'Doğrulama kodu başarıyla Playwright motoruna iletildi, giriş işlemi devam ediyor...'
    });
  } else {
    res.status(400).json({
      status: 'error',
      message: 'Aktif bir doğrulama ekranı bekleme oturumu bulunamadı.'
    });
  }
});

// 4. Twitter Hesap Kısıtlaması Durumu Uç Noktası
app.get('/api/twitter/status', (req, res) => {
  const status = {};
  if (lastLoginAttempts) {
    for (const [username, timestamp] of lastLoginAttempts.entries()) {
      const elapsed = Date.now() - timestamp;
      if (elapsed < LOGIN_THROTTLE_MS) {
        const secondsLeft = Math.ceil((LOGIN_THROTTLE_MS - elapsed) / 1000);
        status[username] = {
          throttled: true,
          secondsLeft,
          message: `Twitter kısıtlaması aktif. Kalan bekleme: ${secondsLeft} sn.`
        };
      } else {
        status[username] = { throttled: false };
      }
    }
  }
  res.json(status);
});

// 5. Doğrudan Çerez (Session Cookie) Kaydetme Uç Noktası
app.post('/api/twitter/session', async (req, res) => {
  const { username, cookies } = req.body;
  if (!username || !cookies) {
    return res.status(400).json({ error: 'Username ve cookies alanları zorunludur.' });
  }

  const uLower = username.toLowerCase().trim();
  const cookieKey = `twitter_cookies_${uLower}`;

  let cookieArray = [];
  if (typeof cookies === 'string') {
    cookieArray = [
      {
        name: 'auth_token',
        value: cookies.trim(),
        domain: '.x.com',
        path: '/',
        secure: true,
        httpOnly: true
      }
    ];
  } else if (Array.isArray(cookies)) {
    cookieArray = cookies;
  } else {
    return res.status(400).json({ error: 'Geçersiz çerez formatı.' });
  }

  try {
    const { saveSession } = require('./db');
    await saveSession(cookieKey, cookieArray);
    
    // Manuel çerez yüklendiğinde kısıtlamayı anında sıfırla!
    if (lastLoginAttempts) {
      lastLoginAttempts.delete(uLower);
    }
    
    console.log(`[API] @${username} için yeni oturum çerezleri kaydedildi, kısıtlamalar sıfırlandı.`);
    res.json({ status: 'success', message: `@${username} için oturum çerezleri başarıyla kaydedildi.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 6. Genel Sayfa Kazıma Uç Noktası (Generic Web Scraper for bypassing Cloudflare/429)
app.get('/api/scrape', async (req, res) => {
  const { url } = req.query;
  if (!url) {
    return res.status(400).json({ error: 'url parametresi zorunludur.' });
  }

  console.log(`[API] Genel kazıma isteği alındı: ${url}`);
  try {
    const result = await scrapeUrl(url);
    res.json(result);
  } catch (error) {
    console.error(`[API] Hata: ${url}:`, error.message);
    res.status(500).json({
      status: 'error',
      message: 'Kazıma hatası.',
      detail: error.message
    });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`==================================================`);
  console.log(`🚀 Twitter Collector Express Sunucusu Başlatıldı!`);
  console.log(`   Uç Nokta: http://0.0.0.0:${PORT}`);
  console.log(`==================================================`);
});
