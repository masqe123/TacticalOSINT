const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  console.log('[DEBUG] Launching browser...');
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-blink-features=AutomationControlled'
    ]
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 }
  });

  const page = await context.newPage();
  console.log('[DEBUG] Navigating to https://x.com/i/flow/login...');
  
  try {
    await page.goto('https://x.com/i/flow/login', { waitUntil: 'networkidle', timeout: 30000 });
    console.log('[DEBUG] Navigation completed. Current URL:', page.url());
    
    // Wait a bit for dynamic content
    await new Promise(r => setTimeout(r, 5000));
    
    console.log('[DEBUG] Saving screenshot...');
    await page.screenshot({ path: '/app/data/login_screenshot.png' });
    
    const html = await page.content();
    fs.writeFileSync('/app/data/login_page.html', html);
    console.log('[DEBUG] Dumped HTML and screenshot successfully.');
  } catch (err) {
    console.error('[DEBUG] Navigation failed:', err.message);
    try {
      await page.screenshot({ path: '/app/data/login_failed.png' });
    } catch (_) {}
  } finally {
    await browser.close();
  }
})();
