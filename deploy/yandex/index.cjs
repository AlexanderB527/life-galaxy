const { readFile } = require('node:fs/promises');
const { extname, join } = require('node:path');

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

exports.handler = async (event, context) => {
  if ((event.path ?? event.url ?? '/').startsWith('/api/')) return require('./cloud.cjs').handleApi(event, context);
  const request = (event.path ?? event.url ?? '/').split('?')[0];
  const asset = request === '/' ? 'index.html' : request.slice(1);
  const type = types[extname(asset)];
  if (event.httpMethod !== 'GET' || !type ||
      !/^(?:assets\/)?[a-zA-Z0-9._-]+$/.test(asset)) {
    return { statusCode: 404, body: 'Not found' };
  }

  try {
    const content = await readFile(join(__dirname, 'web', asset));
    return {
      statusCode: 200,
      isBase64Encoded: true,
      headers: {
        'Content-Type': type,
        'Cache-Control': asset.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
      body: content.toString('base64'),
    };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { statusCode: 404, body: 'Not found' };
  }
};
