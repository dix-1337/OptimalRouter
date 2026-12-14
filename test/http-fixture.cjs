const { once } = require('node:events');

const fetchLocal = globalThis.fetch;

async function serve(t, app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  const address = 'http://127.0.0.1:' + server.address().port;

  return async (url, { method = 'GET', body, token, headers = {} } = {}) => {
    const requestHeaders = token === undefined ? { ...headers } : { ...headers, Authorization: 'Bearer ' + token };
    const json = body !== undefined && typeof body !== 'string';
    const raw = await fetchLocal(address + url, {
      method,
      redirect: 'manual',
      headers: json ? { ...requestHeaders, 'Content-Type': 'application/json' } : requestHeaders,
      body: json ? JSON.stringify(body) : body,
    });
    const responseType = raw.headers.get('content-type') ?? '';
    const responseBody = responseType.includes('application/json') ? await raw.json() : await raw.text();
    return { status: raw.status, body: responseBody, headers: raw.headers };
  };
}

module.exports = { serve };
