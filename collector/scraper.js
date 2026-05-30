const { firefox } = require('playwright');
const { saveSession, getSession, saveTweet } = require('./db');

let activeVerificationResolve = null;
let activeBrowser = null;

// Semaphore class to limit concurrent profile scrapes to protect CPU and avoid rapid fire bot suspends
class Semaphore {
  constructor(max) {
    this.max = max;
    this.current = 0;
    this.queue = [];
  }
  async acquire() {
    if (this.current < this.max) {
      this.current++;
      return;
    }
    await new Promise(resolve => this.queue.push(resolve));
  }
  release() {
    this.current--;
    if (this.queue.length > 0) {
      this.current++;
      const next = this.queue.shift();
      next();
    }
  }
}

const scrapeSemaphore = new Semaphore(4); // Maximum 4 parallel sweeps to prevent browser overhead and bans
const lastLoginAttempts = new Map(); // username -> timestamp of last login attempt
const activeLogins = new Map(); // username -> Promise resolving when active login finishes
const LOGIN_THROTTLE_MS = 2 * 60 * 1000; // Throttle logins to 2 minutes to prevent rapid-fire loops

// Milisaniye bazlı rastgele bekleme fonksiyonu (Anti-detection için kritik)
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const randomDelay = () => delay(500 + Math.random() * 1500);

/**
 * 2FA / Giriş doğrulama kodunun gelmesini bekleyen Promise
 */
function waitForVerificationCode() {
  return new Promise((resolve) => {
    activeVerificationResolve = resolve;
  });
}

/**
 * API üzerinden gelen doğrulama kodunu çözümler ve Playwright akışını devam ettirir.
 */
function submitVerificationCode(code) {
  if (activeVerificationResolve) {
    activeVerificationResolve(code);
    activeVerificationResolve = null;
    return true;
  }
  return false;
}

/**
 * Playwright Tarayıcı örneğini (Browser) ilklendirir veya mevcut olanı döner.
 */
async function getBrowser() {
  if (activeBrowser && activeBrowser.isConnected()) return activeBrowser;

  console.log('[BROWSER] Yeni Firefox tarayıcı başlatılıyor veya çöken tarayıcı yenileniyor...');
  try {
    if (activeBrowser) {
      await activeBrowser.close().catch(() => {});
    }
  } catch (e) {}

  activeBrowser = await firefox.launch({
    headless: false, // Headless: false inside xvfb virtual display to bypass bot detection
  });

  return activeBrowser;
}

/**
 * Twitter Giriş Akışı (Playwright Login Flow)
 */
async function performLogin(page, cred) {
  const email = cred.email;
  const username = cred.username;
  const password = cred.password;

  if (!username || !password) {
    throw new Error('HATA: Twitter giriş bilgileri eksik.');
  }

  // If email is empty or a placeholder, fallback to the username for the first input
  const isEmailPlaceholder = !email || email.includes('example.com') || email.includes('your_email') || email.includes('your-twitter');
  const loginIdentifier = isEmailPlaceholder ? username : email;

  console.log(`[LOGIN] Twitter giriş sayfası açılıyor (@${username})...`);
  await page.goto('https://x.com/i/flow/login', { waitUntil: 'domcontentloaded' });
  await randomDelay();

  // 1. Kullanıcı adı veya E-posta gir
  console.log(`[LOGIN] Giriş kimliği yazılıyor (${isEmailPlaceholder ? 'kullanıcı adı' : 'e-posta'}): ${loginIdentifier}`);
  const inputSelector = 'input[autocomplete="username"], input[name="username_or_email"], input#jf-input-username_or_email, input[name="text"]';
  const matchedInput = await page.waitForSelector(inputSelector, { state: 'visible', timeout: 15000 });
  await matchedInput.fill(loginIdentifier);
  await randomDelay();
  
  console.log('[LOGIN] Giriş kimliği onaylanıyor (Enter)...');
  await page.keyboard.press('Enter');
  await randomDelay();

  // Giriş kısıtlaması veya hata kontrolleri (Hızlı hata fırlatma)
  const isLimited = await page.locator('text=temporarily limited, text=limited your login, text=try again later').first().isVisible().catch(() => false);
  if (isLimited) {
    throw new Error('Twitter bu hesaba girişi geçici olarak kısıtladı. Lütfen daha sonra tekrar deneyin veya alternatif bir operatör hesabı ekleyin.');
  }

  // Sıra dışı giriş uyarısı veya e-posta doğrulama ekranı çıkarsa
  const isUsernamePage = await page.locator('input[data-testid="ocfEnterTextTextInput"]').isVisible().catch(() => false);
  if (isUsernamePage) {
    console.log('[LOGIN] Ek güvenlik doğrulaması: Kullanıcı adı isteniyor...');
    await page.fill('input[data-testid="ocfEnterTextTextInput"]', username);
    await randomDelay();
    await page.keyboard.press('Enter');
    await randomDelay();
  }

  // 2. Şifre gir
  console.log('[LOGIN] Şifre yazılıyor...');
  const passwordSelector = 'input[name="password"]';
  const matchedPassword = await page.waitForSelector(passwordSelector, { state: 'visible', timeout: 10000 });
  await matchedPassword.fill(password);
  await randomDelay();
  
  console.log('[LOGIN] Şifre onaylanıyor (Enter)...');
  await page.keyboard.press('Enter');
  await randomDelay();

  // Şifre sonrası kısıtlama veya yanlış kimlik kontrolü
  const isLimitedAfter = await page.locator('text=temporarily limited, text=limited your login, text=try again later').first().isVisible().catch(() => false);
  if (isLimitedAfter) {
    throw new Error('Twitter bu hesaba girişi geçici olarak kısıtladı. Lütfen daha sonra tekrar deneyin veya alternatif bir operatör hesabı ekleyin.');
  }

  const isWrongPassword = await page.locator('text=wrong password, text=şifre yanlış, text=Şifre yanlış, text=incorrect').first().isVisible().catch(() => false);
  if (isWrongPassword) {
    throw new Error('HATA: Twitter şifresi yanlış veya kullanıcı adı hatalı. Lütfen bilgilerinizi kontrol edin.');
  }

  // 3. E-posta/Telefon doğrulama kodu (2FA/MFA) kontrolü
  const isVerificationPage = await page.locator('input[data-testid="ocfEnterTextTextInput"]').isVisible().catch(() => false);
  if (isVerificationPage) {
    console.warn('[LOGIN] ⚠️ Twitter doğrulama kodu (MFA) istiyor!');
    console.warn('[LOGIN] Lütfen /api/twitter/verify uç noktasına POST atarak kodu gönderin.');
    
    // Kod gelene kadar Playwright akışını askıya al
    const code = await waitForVerificationCode();
    console.log('[LOGIN] Doğrulama kodu alındı, giriliyor:', code);
    await page.fill('input[data-testid="ocfEnterTextTextInput"]', code);
    await randomDelay();
    await page.keyboard.press('Enter');
    await randomDelay();
  }

  // Giriş başarısını kontrol et (Ana sayfanın yüklenmesini bekle)
  let loginSuccess = false;
  try {
    await page.waitForURL('**/home', { timeout: 20000 });
    loginSuccess = true;
  } catch (err) {
    console.warn('[LOGIN] Doğrudan ana sayfaya yönlendirilemedi, profil sayfası veya çerezler kontrol ediliyor...');
  }

  // Oturum çerezlerini doğrulayarak kaydet
  const cookies = await page.context().cookies();
  const hasAuthToken = cookies.some(c => c.name === 'auth_token');
  
  if (!hasAuthToken) {
    console.error(`[LOGIN] ❌ Giriş BAŞARISIZ! auth_token çerezi bulunamadı (@${username}).`);
    try {
      await page.screenshot({ path: `/app/data/login_failed_${username}.png` });
      const html = await page.content();
      require('fs').writeFileSync(`/app/data/login_failed_${username}.html`, html);
    } catch (_) {}
    throw new Error(`Twitter giriş işlemi başarısız (@${username}): Oturum çerezi (auth_token) alınamadı. Lütfen bilgilerinizi veya hesap durumunu kontrol edin.`);
  }

  const cookieKey = `twitter_cookies_${username.toLowerCase()}`;
  await saveSession(cookieKey, cookies);
  console.log(`[LOGIN] Oturum başarıyla açıldı ve çerezler SQLite veritabanına kaydedildi (@${username}).`);
}

/**
 * Belirtilen Twitter kullanıcısının profilindeki ilk 5 tweeti kazır.
 * Çoklu hesap rotasyonu ve izole tarayıcı oturumları içerir.
 */
async function scrapeTwitterProfile(targetUsername, customCredentials = null) {
  // Stagger start randomly between 0-3 seconds *before* acquiring the semaphore.
  const staggerTime = Math.floor(Math.random() * 3000);
  console.log(`[SCRAPE] @${targetUsername} taraması ${staggerTime}ms geciktiriliyor (Semafor öncesi)...`);
  await delay(staggerTime);

  // Acquire the semaphore to restrict to max 4 concurrent browsers
  await scrapeSemaphore.acquire();

  // Load all candidates (Primary + Alternatives)
  const candidates = [];
  
  // 1. Primary Credential
  const primaryEmail = customCredentials?.email || process.env.TWITTER_EMAIL;
  const primaryUsername = customCredentials?.username || process.env.TWITTER_USERNAME;
  const primaryPassword = customCredentials?.password || process.env.TWITTER_PASSWORD;
  
  const isPrimaryUserPlaceholder = !primaryUsername || primaryUsername.includes('your_username');
  const isPrimaryPassPlaceholder = !primaryPassword || primaryPassword.includes('your_password');
  
  if (!isPrimaryUserPlaceholder && !isPrimaryPassPlaceholder) {
    candidates.push({
      username: primaryUsername,
      password: primaryPassword,
      email: primaryEmail,
      type: 'Ana'
    });
  }

  // 2. Alternative Credentials
  if (customCredentials?.alternatives && customCredentials.alternatives.length > 0) {
    customCredentials.alternatives.forEach((alt, idx) => {
      candidates.push({
        username: alt.username,
        password: alt.password,
        email: alt.email,
        type: `Alternatif ${idx + 1}`
      });
    });
  }

  if (candidates.length === 0) {
    scrapeSemaphore.release();
    throw new Error('Twitter credentials are empty or placeholders. Using tactical fallback.');
  }

  let browser;
  let context = null;
  let page = null;
  let lastError = null;

  try {
    browser = await getBrowser();

    // Iterate through candidates in order to find a working session/login
    for (const cred of candidates) {
      const uLower = cred.username.toLowerCase();
      console.log(`[SCRAPE] @${targetUsername} için ${cred.type} hesabı deneniyor: @${cred.username}`);

      // Check if this specific account is throttled
      const lastAttempt = lastLoginAttempts.get(uLower) || 0;
      const timeSinceLast = Date.now() - lastAttempt;
      if (timeSinceLast < LOGIN_THROTTLE_MS) {
        const minutesLeft = Math.ceil((LOGIN_THROTTLE_MS - timeSinceLast) / 60000);
        console.warn(`[SCRAPE] ⚠️ @${cred.username} hesabı kısıtlama beklemesinde. Kalan süre: ${minutesLeft} dk. Sıradaki alternatife geçiliyor.`);
        lastError = new Error(`@${cred.username} hesabı kısıtlama beklemesinde.`);
        continue;
      }

      // Create isolated context for this candidate using the natural native User-Agent to prevent fingerprint mismatch
      context = await browser.newContext({
        viewport: { width: 1280, height: 800 }
      });

      // Load specific cookies for this account from SQLite
      const cookieKey = `twitter_cookies_${uLower}`;
      const savedCookies = await getSession(cookieKey);
      if (savedCookies && savedCookies.length > 0) {
        console.log(`[BROWSER] @${cred.username} için kayıtlı çerezler yüklendi...`);
        await context.addCookies(savedCookies);
      }

      page = await context.newPage();

      try {
        console.log(`[SCRAPE] @${targetUsername} profiline yönlendiriliyor (Hesap: @${cred.username})...`);
        await page.goto(`https://x.com/${targetUsername}`, { waitUntil: 'domcontentloaded' });

        // Check if already logged in
        let isAlreadyLoggedIn = await page.waitForSelector('article[data-testid="tweet"]', { timeout: 4000 }).then(() => true).catch(() => false);

        if (!isAlreadyLoggedIn) {
          console.log(`[SCRAPE] @${targetUsername} için tweetler doğrudan yüklenemedi. Giriş kontrolü (Hesap: @${cred.username})...`);
          const isLoginNeeded = await page.locator('[data-testid="login"]').isVisible().catch(() => false);
          const hasJoinBanner = await page.locator('text=Keşfetmeye başla').isVisible().catch(() => false);
          
          if (isLoginNeeded || hasJoinBanner || page.url().includes('login') || page.url().includes('onboarding')) {
            const uLower = cred.username.toLowerCase();
            
            if (activeLogins.has(uLower)) {
              console.log(`[LOGIN-MUTEX] @${cred.username} için devam eden bir giriş işlemi var. Tamamlanması bekleniyor...`);
              await activeLogins.get(uLower);
              console.log(`[LOGIN-MUTEX] @${cred.username} için giriş işlemi tamamlandı. Yeni çerezler SQLite'tan yükleniyor...`);
              
              // Close current page to update context
              await page.close().catch(() => {});
              
              // Load the newly saved cookies
              const freshCookies = await getSession(cookieKey);
              if (freshCookies && freshCookies.length > 0) {
                await context.addCookies(freshCookies);
              }
              
              // Re-create page and load profile with fresh cookies
              page = await context.newPage();
              console.log(`[SCRAPE] Yeni çerezlerle @${targetUsername} profiline yönlendiriliyor (Hesap: @${cred.username})...`);
              await page.goto(`https://x.com/${targetUsername}`, { waitUntil: 'domcontentloaded' });
              
              isAlreadyLoggedIn = await page.waitForSelector('article[data-testid="tweet"]', { timeout: 4000 }).then(() => true).catch(() => false);
              
              if (isAlreadyLoggedIn) {
                console.log(`[LOGIN-MUTEX] Çerezler başarıyla yeniden kullanıldı. Kazıma işlemine devam ediliyor!`);
              } else {
                console.warn(`[LOGIN-MUTEX] Yeni çerezler uygulandı ancak oturum hâlâ aktif değil. Bu hesap atlanıyor.`);
                throw new Error(`Kayıtlı oturum çerezleri geçersiz çıktı (@${cred.username}).`);
              }
            } else {
              // We are responsible for performing the login!
              let resolveLogin;
              const loginPromise = new Promise((resolve) => {
                resolveLogin = resolve;
              });
              activeLogins.set(uLower, loginPromise);
              
              try {
                console.log(`[SCRAPE] @${cred.username} hesabı ile giriş başlatılıyor...`);
                await performLogin(page, cred);
                
                // Return to target profile after successful login
                await page.goto(`https://x.com/${targetUsername}`, { waitUntil: 'domcontentloaded' });
                await randomDelay();
                
                resolveLogin(true);
                activeLogins.delete(uLower);
              } catch (loginErr) {
                resolveLogin(false);
                activeLogins.delete(uLower);
                throw loginErr;
              }
            }
          }
        }

        // Wait for tweets (15 seconds timeout)
        const tweetSelector = 'article[data-testid="tweet"]';
        await page.waitForSelector(tweetSelector, { timeout: 15000 });

        const tweetElements = await page.$$(tweetSelector);
        console.log(`[SCRAPE] Profilde ${tweetElements.length} adet tweet bulundu (Hesap: @${cred.username})...`);

        const scrapedTweets = [];
        for (const tweetEl of tweetElements) {
          if (scrapedTweets.length >= 5) break;

          const isRetweet = await tweetEl.$('div[data-testid="socialContext"]').then(res => res !== null);
          if (isRetweet) continue;

          try {
            const tweetText = await tweetEl.$eval('div[data-testid="tweetText"]', el => el.textContent.trim()).catch(() => '');
            const displayName = await tweetEl.$eval('div[data-testid="User-Name"] span', el => el.textContent.trim()).catch(() => '');
            const timeEl = await tweetEl.$('time');
            if (!timeEl) continue;

            const createdAt = await timeEl.getAttribute('datetime');
            const href = await tweetEl.$eval('time', el => el.parentElement.getAttribute('href')).catch(() => '');
            if (!href) continue;
            const tweetUrl = `https://x.com${href}`;

            const tweetData = {
              username: targetUsername.toLowerCase(),
              displayName,
              tweetText,
              createdAt,
              tweetUrl
            };

            const isNew = await saveTweet(tweetData);
            if (isNew) {
              console.log(`[DB] Yeni tweet kaydedildi: ${tweetUrl}`);
            }
            scrapedTweets.push(tweetData);
          } catch (err) {
            console.error('[SCRAPE] Tweet ayrıştırma hatası:', err.message);
          }
        }

        // We found a working account, scraped successfully, so we close context and return!
        await page.close().catch(() => {});
        await context.close().catch(() => {});
        return scrapedTweets;

      } catch (err) {
        console.warn(`[SCRAPE] ⚠️ @${cred.username} hesabı ile deneme başarısız oldu. Hata:`, err.message);
        
        // Mark failed login/scrape attempt for this account to throttle it
        lastLoginAttempts.set(uLower, Date.now());
        lastError = err;
        
        // Close context for this failed candidate
        if (page) await page.close().catch(() => {});
        if (context) await context.close().catch(() => {});
        page = null;
        context = null;
      }
    }

    // If we finished the loop, it means ALL candidates failed!
    throw lastError || new Error('Tüm aktif ve alternatif Twitter hesapları başarısız oldu veya kısıtlandı.');

  } finally {
    if (page) await page.close().catch(() => {});
    if (context) await context.close().catch(() => {});
    scrapeSemaphore.release();
  }
}

/**
 * Genel bir URL'yi Playwright (Firefox) ile açıp JSON veya HTML içeriğini döner.
 */
async function scrapeUrl(url) {
  let context = null;
  let page = null;
  try {
    const browser = await getBrowser();
    context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/115.0'
    });
    page = await context.newPage();
    console.log(`[SCRAPER] Playwright ile sayfa açılıyor: ${url}`);
    
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response) {
      throw new Error('Web sayfasından yanıt alınamadı.');
    }
    
    // Wait for dynamic elements if it's a Reddit subreddit page
    if (url.includes('reddit.com') && url.includes('/r/')) {
      console.log('[SCRAPER] Reddit HTML tespiti. Dinamik shreddit-post gönderilerinin yüklenmesi bekleniyor...');
      await page.waitForSelector('shreddit-post', { state: 'attached', timeout: 15000 }).catch(e => {
        console.warn('[SCRAPER] Reddit shreddit-post öğeleri zaman aşımına uğradı veya sayfada bulunamadı:', e.message);
      });
    }
    
    // Wait 2 seconds for initial load
    await page.waitForTimeout(2000);
    
    // Scroll down 4 times to trigger infinite scroll/lazy loading (critical for Reddit/RSS feeds)
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => window.scrollBy(0, window.innerHeight * 3));
      await page.waitForTimeout(1200);
    }
    
    // Wait another 2 seconds for final elements to render
    await page.waitForTimeout(2000);
    
    const status = response.status();
    const headers = response.headers();
    const contentType = headers['content-type'] || '';
    
    let content;
    if (contentType.includes('application/json')) {
      const bodyText = await page.evaluate(() => {
        const pre = document.querySelector('pre');
        if (pre) return pre.innerText;
        return document.body.innerText;
      });
      try {
        content = JSON.parse(bodyText.trim());
      } catch (e) {
        content = bodyText;
      }
    } else {
      // For HTML pages, return full rendered page HTML
      content = await page.content();
    }
    
    return {
      status: 'success',
      http_status: status,
      content_type: contentType,
      content
    };
  } catch (err) {
    console.error(`[SCRAPER] Hata oluştu (${url}):`, err.message);
    throw err;
  } finally {
    if (page) await page.close().catch(() => {});
    if (context) await context.close().catch(() => {});
  }
}

module.exports = {
  scrapeTwitterProfile,
  submitVerificationCode,
  lastLoginAttempts,
  LOGIN_THROTTLE_MS,
  scrapeUrl
};
