const http = require('http');

const url = 'http://localhost:8080/api/scrape?url=' + encodeURIComponent('https://www.reddit.com/r/Turkey/new/');
console.log('Sending request to collector:', url);

http.get(url, (res) => {
  console.log(`Status: ${res.statusCode}`);
  let data = '';
  res.on('data', (chunk) => { data += chunk; });
  res.on('end', () => {
    try {
      const payload = JSON.parse(data);
      console.log('Status of payload:', payload.status);
      if (payload.status === 'success') {
        const html = payload.content;
        console.log('HTML Length:', html.length);
        
        // Let's do a simple regex or parser to see if shreddit-post is present and what attributes it has
        const regex = /<shreddit-post[^>]*>/g;
        const matches = html.match(regex);
        if (matches) {
          console.log(`Found ${matches.length} shreddit-post tags.`);
          matches.slice(0, 5).forEach((tag, idx) => {
            console.log(`Tag ${idx + 1}:`, tag);
          });
        } else {
          console.log('No shreddit-post tags found in HTML.');
          console.log('First 1000 chars of HTML:', html.substring(0, 1000));
        }
      } else {
        console.log('Payload error:', payload.message, payload.detail);
      }
    } catch (e) {
      console.log('JSON Parse Error:', e.message);
      console.log('Raw data snippet:', data.substring(0, 500));
    }
  });
}).on('error', (e) => {
  console.error('HTTP Request Error:', e);
});
