/** Authenticated Web UI HTTP bridge for dsh-taiga. */

const ROUTE_PREFIX = '/api/dsh-taiga';
const MAX_BODY_BYTES = 32 * 1024;
const REQUEST_TIMEOUT_MS = 30000;

function writeJson(res, status, payload) {
  if (res.writableEnded || res.destroyed) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        req.destroy(new Error('Request body too large'));
        reject(new Error('Request body too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          reject(new Error('Expected a JSON object body'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new Error('Malformed JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function createRequestSignal(req, res) {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on('close', onClose);
  req.on('aborted', onClose);
  return {
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
    cleanup() {
      res.off('close', onClose);
      req.off('aborted', onClose);
    },
  };
}

function requireMethod(req, res, expected) {
  if (req.method === expected) return true;
  res.writeHead(405, { Allow: expected, 'Cache-Control': 'no-store' });
  res.end();
  return false;
}

export function installTaigaRoutes(ctx, client) {
  const routes = [
    {
      kind: 'exact',
      path: `${ROUTE_PREFIX}/status`,
      async handler(req, res) {
        if (!requireMethod(req, res, 'GET')) return;
        const { signal, cleanup } = createRequestSignal(req, res);
        try {
          const status = await client.getStatus(signal);
          writeJson(res, 200, { ok: true, status });
        } catch (err) {
          writeJson(res, 500, { ok: false, error: err?.message || String(err) });
        } finally {
          cleanup();
        }
      },
    },
    {
      kind: 'exact',
      path: `${ROUTE_PREFIX}/config`,
      async handler(req, res) {
        if (!requireMethod(req, res, 'POST')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (err) {
          writeJson(res, 400, { ok: false, error: err?.message || String(err) });
          return;
        }
        const baseUrl = typeof body.base_url === 'string' ? body.base_url : '';
        if (!baseUrl.trim()) {
          writeJson(res, 400, { ok: false, error: 'base_url is required.' });
          return;
        }
        try {
          const saved = await client.saveBaseUrl(baseUrl);
          writeJson(res, 200, { ok: true, base_url: saved.base_url });
        } catch (err) {
          writeJson(res, 400, { ok: false, error: err?.message || String(err) });
        }
      },
    },
    {
      kind: 'exact',
      path: `${ROUTE_PREFIX}/login`,
      async handler(req, res) {
        if (!requireMethod(req, res, 'POST')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (err) {
          writeJson(res, 400, { ok: false, error: err?.message || String(err) });
          return;
        }
        const { signal, cleanup } = createRequestSignal(req, res);
        try {
          let loginResult;
          if (typeof body.auth_token === 'string' && body.auth_token.trim()) {
            loginResult = await client.loginWithToken({
              authToken: body.auth_token,
              refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : undefined,
              signal,
            });
          } else if (typeof body.username === 'string' && body.username.trim() && typeof body.password === 'string' && body.password) {
            loginResult = await client.loginWithPassword({
              username: body.username.trim(),
              password: body.password,
              signal,
            });
          } else {
            writeJson(res, 400, { ok: false, error: 'Provide either auth_token or both username and password.' });
            return;
          }
          const status = await client.getStatus(signal);
          writeJson(res, 200, { ok: true, result: loginResult, status });
        } catch (err) {
          // Not 401: that status means the DSH session itself is unauthenticated.
          writeJson(res, 400, { ok: false, error: err?.message || String(err) });
        } finally {
          cleanup();
        }
      },
    },
    {
      kind: 'exact',
      path: `${ROUTE_PREFIX}/logout`,
      async handler(req, res) {
        if (!requireMethod(req, res, 'POST')) return;
        const { signal, cleanup } = createRequestSignal(req, res);
        try {
          await client.clearGrant();
          const status = await client.getStatus(signal);
          writeJson(res, 200, { ok: true, status });
        } catch (err) {
          writeJson(res, 500, { ok: false, error: err?.message || String(err) });
        } finally {
          cleanup();
        }
      },
    },
  ];

  for (const route of routes) ctx.effect(() => ctx.webServer.register(route));
}
