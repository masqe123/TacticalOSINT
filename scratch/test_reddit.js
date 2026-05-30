const https = require('https');

const options = {
  hostname: 'www.reddit.com',
  path: '/r/Turkey/new/.rss',
  method: 'GET',
  headers: {
    'User-Agent': 'windows:TacticalOSINTApp:v1.0.0 (by /u/TacticalOSINT)',
    'Accept': 'application/atom+xml, application/xml, text/xml, */*',
    'Accept-Language': 'en-US,en;q=0.9',
  }
};

const req = https.request(options, (res) => {
  console.log(`Status Code: ${res.statusCode}`);
  console.log('Headers:', JSON.stringify(res.headers, null, 2));

  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });

  res.on('end', () => {
    console.log(`Data length: ${data.length}`);
    console.log('First 500 chars:', data.substring(0, 500));
  });
});

req.on('error', (e) => {
  console.error('Error:', e);
});

req.end();
