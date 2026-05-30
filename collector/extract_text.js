const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  
  const html = fs.readFileSync('/app/data/login_failed_runtime.html', 'utf8');
  await page.setContent(html);
  
  const text = await page.evaluate(() => document.body.innerText);
  console.log('--- BODY INNER TEXT ---');
  console.log(text);
  console.log('-----------------------');
  
  await browser.close();
})();
