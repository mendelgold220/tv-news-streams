const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = 3456;

// Fetch a URL, follow redirects, return {finalUrl, body, headers, statusCode}
function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const options = {
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0',
      },
    };

    https.request(options, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        fetchUrl(res.headers.location).then(resolve).catch(reject);
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({
        finalUrl: url,
        body: Buffer.concat(chunks),
        headers: res.headers,
        statusCode: res.statusCode,
      }));
    }).on('error', reject).end();
  });
}

// Get redirect location without following
function getRedirect(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    https.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: 'HEAD',
      headers: { 'User-Agent': 'Mozilla/5.0' },
    }, (res) => {
      res.resume();
      resolve(res.headers.location || url);
    }).on('error', reject).end();
  });
}

// Pipe a URL response to an HTTP response
function pipeUrl(targetUrl, res) {
  const u = new URL(targetUrl);
  https.request({
    hostname: u.hostname,
    path: u.pathname + u.search,
    method: 'GET',
    headers: { 'User-Agent': 'Mozilla/5.0' },
  }, (proxyRes) => {
    if (proxyRes.statusCode >= 300 && proxyRes.statusCode < 400 && proxyRes.headers.location) {
      proxyRes.resume();
      pipeUrl(proxyRes.headers.location, res);
      return;
    }
    res.writeHead(proxyRes.statusCode, {
      'Access-Control-Allow-Origin': '*',
      'Content-Type': proxyRes.headers['content-type'] || 'application/octet-stream',
    });
    proxyRes.pipe(res);
  }).on('error', (err) => {
    res.writeHead(502, { 'Access-Control-Allow-Origin': '*' });
    res.end('Error: ' + err.message);
  }).end();
}

const m3u8Cache = {};

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': '*',
    });
    res.end();
    return;
  }

  // Serve main page
  if (req.url === '/' || req.url === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(fs.readFileSync(path.join(__dirname, 'tv-streams.html')));
    return;
  }

  // Proxy m3u8 playlist — rewrite relative .ts URLs to absolute CDN URLs
  if (req.url.startsWith('/live/') && req.url.endsWith('/sd')) {
    try {
      const cacheKey = req.url;
      const cached = m3u8Cache[cacheKey];
      // Cache for 4 seconds to avoid rate limiting
      if (cached && (Date.now() - cached.time < 4000)) {
        res.writeHead(200, {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'no-cache',
        });
        res.end(cached.body);
        return;
      }

      // First get the CDN redirect URL
      const cdnUrl = await getRedirect('https://tvpass.org' + req.url);
      const cdnBase = cdnUrl.substring(0, cdnUrl.lastIndexOf('/') + 1);

      // Fetch the actual m3u8
      const result = await fetchUrl('https://tvpass.org' + req.url);
      let m3u8 = result.body.toString('utf8');

      // Check for rate limiting
      if (result.statusCode === 429 || m3u8.includes('Too many requests')) {
        if (cached) {
          // Serve stale cache
          res.writeHead(200, {
            'Access-Control-Allow-Origin': '*',
            'Content-Type': 'application/vnd.apple.mpegurl',
          });
          res.end(cached.body);
          return;
        }
        res.writeHead(429, { 'Access-Control-Allow-Origin': '*', 'Retry-After': '5' });
        res.end('Rate limited');
        return;
      }

      // Rewrite relative .ts segment URLs to absolute CDN URLs
      m3u8 = m3u8.replace(/^(\d{4}\/.*\.ts)$/gm, cdnBase + '$1');

      // Cache it
      m3u8Cache[cacheKey] = { body: m3u8, time: Date.now() };

      res.writeHead(200, {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Cache-Control': 'no-cache',
      });
      res.end(m3u8);
    } catch (err) {
      console.error('m3u8 proxy error:', err.message);
      res.writeHead(502, { 'Access-Control-Allow-Origin': '*' });
      res.end('Error: ' + err.message);
    }
    return;
  }

  // Proxy any other /live/ requests (segment files, etc)
  if (req.url.startsWith('/live/')) {
    pipeUrl('https://tvpass.org' + req.url, res);
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`TV Streams running at http://localhost:${PORT}`);
});
