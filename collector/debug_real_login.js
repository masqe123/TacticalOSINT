const { chromium } = require('playwright');
const fs = require('fs');
require('dotenv').config();

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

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
  
  const email = process.env.TWITTER_EMAIL;
  const username = process.env.TWITTER_USERNAME;
  const password = process.env.TWITTER_PASSWORD;

  console.log('Credentials loaded:');
  console.log('Email:', email);
  console.log('Username:', username);
  console.log('Password length:', password ? password.length : 0);

  const isEmailPlaceholder = !email || email.includes('example.com') || email.includes('your_email') || email.includes('your-twitter');
  const loginIdentifier = isEmailPlaceholder ? username : email;

  try {
    console.log('[DEBUG] Navigating to login...');
    await page.goto('https://x.com/i/flow/login', { waitUntil: 'networkidle', timeout: 30000 });
    await delay(3000);
    await page.screenshot({ path: '/app/data/step1_initial.png' });
    console.log('[DEBUG] Step 1 screenshot taken.');

    const inputSelector = 'input[autocomplete="username"], input[name="username_or_email"], input#jf-input-username_or_email, input[name="text"]';
    console.log('[DEBUG] Waiting for username input...');
    const matchedInput = await page.waitForSelector(inputSelector, { timeout: 15000 });
    console.log('[DEBUG] Username input found. Filling...');
    await matchedInput.fill(loginIdentifier);
    await delay(1000);
    await page.screenshot({ path: '/app/data/step2_username_filled.png' });

    console.log('[DEBUG] Pressing Enter...');
    await page.keyboard.press('Enter');
    await delay(4000);
    await page.screenshot({ path: '/app/data/step3_after_username_enter.png' });

    // Check if it asks for username again (security check)
    const isUsernamePage = await page.locator('input[data-testid="ocfEnterTextTextInput"]').isVisible().catch(() => false);
    if (isUsernamePage) {
      console.log('[DEBUG] Security check: asking for username...');
      await page.fill('input[data-testid="ocfEnterTextTextInput"]', username);
      await delay(1000);
      await page.screenshot({ path: '/app/data/step3_security_username.png' });
      await page.keyboard.press('Enter');
      await delay(3000);
    }

    console.log('[DEBUG] Waiting for password field...');
    const passwordSelector = 'input[name="password"]';
    const matchedPassword = await page.waitForSelector(passwordSelector, { timeout: 10000 });
    console.log('[DEBUG] Password field found. Filling...');
    await matchedPassword.fill(password);
    await delay(1000);
    await page.screenshot({ path: '/app/data/step4_password_filled.png' });

    console.log('[DEBUG] Pressing Enter...');
    await page.keyboard.press('Enter');
    await delay(6000);
    await page.screenshot({ path: '/app/data/step5_after_password_enter.png' });

    console.log('[DEBUG] Current URL after login:', page.url());
    
    // Check if 2FA page
    const isVerificationPage = await page.locator('input[data-testid="ocfEnterTextTextInput"]').isVisible().catch(() => false);
    if (isVerificationPage) {
      console.log('[DEBUG] 2FA/Verification page visible!');
    }

    const html = await page.content();
    fs.writeFileSync('/app/data/debug_login_result.html', html);
    console.log('[DEBUG] All steps finished.');
  } catch (err) {
    console.error('[DEBUG] Failed during flow:', err.message);
    try {
      await page.screenshot({ path: '/app/data/step_failed.png' });
    } catch (_) {}
  } finally {
    await browser.close();
  }
})();
