const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  
  const html = fs.readFileSync('/app/data/login_page.html', 'utf8');
  await page.setContent(html);
  
  const elements = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('button, input[type="button"], input[type="submit"], input[type="text"], input[type="password"]')).map(el => ({
      tagName: el.tagName,
      id: el.id,
      name: el.name,
      type: el.type,
      text: el.innerText || el.textContent || el.value || '',
      outerHTML: el.outerHTML.slice(0, 300)
    }));
  });
  
  console.log('Button and Input Elements:', JSON.stringify(elements, null, 2));
  await browser.close();
})();
