const { getSession } = require('./db');

(async () => {
  const cookies = await getSession('twitter_cookies');
  if (!cookies) {
    console.log('No cookies found in SQLite.');
    return;
  }
  
  console.log(`Found ${cookies.length} cookies in SQLite:`);
  cookies.forEach(c => {
    console.log(`- ${c.name} (domain: ${c.domain}, path: ${c.path}, expires: ${c.expires})`);
  });
  
  const hasAuthToken = cookies.some(c => c.name === 'auth_token');
  console.log('\nHas auth_token:', hasAuthToken);
})();
