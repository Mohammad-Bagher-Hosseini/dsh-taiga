/** Taiga REST API v1 client backed by DSH credentials. */

export const DEFAULT_BASE_URL = 'https://api.taiga.io';
export const CREDENTIAL_KEY = 'dsh-taiga/default';
export const TOKEN_ENV_REF = 'TAIGA_AUTH_TOKEN';

const MAX_ERROR_BODY = 600;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const REFRESH_TIMEOUT_MS = 15000;

export const ITEM_KINDS = {
  userstory: { collection: 'userstories', history: 'userstory', byRef: 'by_ref', label: 'user story' },
  task: { collection: 'tasks', history: 'task', byRef: 'by_ref', label: 'task' },
  issue: { collection: 'issues', history: 'issue', byRef: 'by_ref', label: 'issue' },
  epic: { collection: 'epics', history: 'epic', byRef: 'by_ref', label: 'epic' },
};

export function normalizeBaseUrl(raw) {
  const candidate = String(raw || '').trim() || DEFAULT_BASE_URL;
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`Invalid Taiga base URL: ${candidate}`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Taiga base URL must use http or https: ${candidate}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Taiga base URL must not contain credentials');
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

export function truncate(text, max = 400) {
  if (typeof text !== 'string') return '';
  if (text.length <= max) return text;
  return text.slice(0, max) + `... [truncated ${text.length - max} chars]`;
}

export function validateRelativeApiPath(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.startsWith('/api/v1/')) {
    throw new Error('Path must be a relative path starting with /api/v1/');
  }
  if (rawPath.includes('\\') || rawPath.startsWith('//')) {
    throw new Error('Path must not contain backslashes or protocol-relative prefixes');
  }
  const [pathname] = rawPath.split('?');
  const decoded = decodeURIComponent(pathname);
  if (decoded.includes('\\') || decoded.includes('//')) {
    throw new Error('Path must not contain backslashes or repeated slashes');
  }
  const segments = decoded.split('/');
  if (segments.includes('..') || segments.includes('.')) {
    throw new Error('Path must not contain dot segments');
  }
  return rawPath;
}

export function buildQueryString(params) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length > 0) qs.set(key, value.join(','));
    } else {
      qs.set(key, String(value));
    }
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

export class TaigaApiError extends Error {
  constructor(message, { status, method, path, body } = {}) {
    super(message);
    this.name = 'TaigaApiError';
    this.status = status;
    this.method = method;
    this.path = path;
    this.body = body;
  }
}

export function createTaigaClient(ctx, config = {}) {
  const configuredBaseUrl = normalizeBaseUrl(
    config?.baseUrl || process.env.TAIGA_URL || DEFAULT_BASE_URL,
  );

  async function readGrant() {
    const creds = ctx.get('credentials');
    if (!creds) return undefined;
    const record = await creds.readRecord(CREDENTIAL_KEY);
    if (!record || record.kind !== 'grant' || typeof record.payload !== 'object' || record.payload === null) {
      return undefined;
    }
    return record.payload;
  }

  async function writeGrant(payload) {
    const creds = ctx.get('credentials');
    if (!creds) throw new Error('DSH credentials service is unavailable');
    await creds.modifyRecord(CREDENTIAL_KEY, async () => ({
      kind: 'grant',
      payload: {
        ...payload,
        updatedAt: new Date().toISOString(),
      },
    }));
  }

  async function clearGrant() {
    const creds = ctx.get('credentials');
    if (!creds) throw new Error('DSH credentials service is unavailable');
    await creds.deleteRecord(CREDENTIAL_KEY);
  }

  function grantMatchesServer(grant) {
    return normalizeBaseUrl(grant.baseUrl) === configuredBaseUrl;
  }

  async function resolveAuth() {
    const grant = await readGrant();
    const baseUrl = configuredBaseUrl;
    // A stored token is only ever sent to the server that issued it.
    if (grant?.authToken && grantMatchesServer(grant)) {
      return {
        baseUrl,
        authToken: grant.authToken,
        refreshToken: grant.refreshToken || undefined,
        source: 'credential-record',
        user: grant.username ? { id: grant.userId, username: grant.username, full_name: grant.fullName } : undefined,
      };
    }
    const creds = ctx.get('credentials');
    if (creds) {
      try {
        const resolved = await creds.resolve(TOKEN_ENV_REF);
        if (resolved?.value) {
          return {
            baseUrl,
            authToken: resolved.value,
            source: `credential-ref:${TOKEN_ENV_REF}`,
          };
        }
      } catch {
        // Ignore missing/unresolvable optional ref fallback.
      }
    }
    if (process.env.TAIGA_AUTH_TOKEN) {
      return {
        baseUrl,
        authToken: process.env.TAIGA_AUTH_TOKEN,
        source: 'env:TAIGA_AUTH_TOKEN',
      };
    }
    return {
      baseUrl,
      authToken: undefined,
      source: 'none',
    };
  }

  function buildUrl(baseUrl, path) {
    // Concatenate: new URL(path, base) would drop a subpath such as https://host/taiga.
    const url = new URL(baseUrl + path);
    if (url.origin !== new URL(baseUrl).origin) {
      throw new Error('Refusing to send request to a different origin');
    }
    return url;
  }

  async function readBoundedText(response) {
    const text = await response.text();
    if (text.length > MAX_RESPONSE_BYTES) {
      throw new Error(`Taiga response exceeded ${MAX_RESPONSE_BYTES} bytes`);
    }
    return text;
  }

  // Taiga may rotate refresh tokens, so parallel 401s must share one refresh.
  let refreshing;
  function tryRefresh(auth) {
    refreshing ??= refreshGrant(auth).finally(() => { refreshing = undefined; });
    return refreshing;
  }

  async function refreshGrant(auth) {
    const stored = await readGrant();
    if (!stored?.authToken || !grantMatchesServer(stored)) return undefined;
    // Another request already renewed the token after this one was sent.
    if (stored.authToken !== auth.authToken) return stored.authToken;
    const res = await fetch(buildUrl(auth.baseUrl, '/api/v1/auth/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ refresh: stored.refreshToken }),
      signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
    });
    if (!res.ok) return undefined;
    const data = await res.json();
    if (!data?.auth_token) return undefined;
    await ctx.get('credentials').modifyRecord(CREDENTIAL_KEY, async (current) => {
      // Signed out or signed in again meanwhile: leave that decision alone.
      if (current?.payload?.authToken !== stored.authToken) return undefined;
      return {
        kind: 'grant',
        payload: {
          ...current.payload,
          authToken: data.auth_token,
          refreshToken: data.refresh || stored.refreshToken,
          updatedAt: new Date().toISOString(),
        },
      };
    });
    return data.auth_token;
  }

  function extractPagination(headers) {
    if (headers.get('x-paginated') !== 'true') return undefined;
    const num = (name) => {
      const raw = headers.get(name);
      const parsed = raw !== null ? Number(raw) : NaN;
      return Number.isFinite(parsed) ? parsed : undefined;
    };
    return {
      count: num('x-pagination-count'),
      page: num('x-pagination-current'),
      page_size: num('x-paginated-by'),
      has_next: Boolean(headers.get('x-pagination-next')),
      has_prev: Boolean(headers.get('x-pagination-prev')),
    };
  }

  async function request(method, path, { body, headers: extraHeaders, signal, requireAuth = false, authTokenOverride, allowRefresh = true } = {}) {
    const auth = await resolveAuth();
    const { baseUrl } = auth;
    const token = authTokenOverride !== undefined ? authTokenOverride : auth.authToken;
    if (requireAuth && !token) {
      throw new Error('Not authenticated with Taiga. Sign in under Settings > Taiga (or set TAIGA_AUTH_TOKEN).');
    }
    const url = buildUrl(baseUrl, path);
    const headers = {
      Accept: 'application/json',
      ...(extraHeaders || {}),
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const hasBody = body !== undefined && method !== 'GET' && method !== 'HEAD';
    if (hasBody) headers['Content-Type'] = 'application/json';

    const response = await fetch(url, {
      method,
      headers,
      body: hasBody ? JSON.stringify(body) : undefined,
      signal,
    });

    if (response.status === 401 && allowRefresh && authTokenOverride === undefined && auth.refreshToken) {
      const refreshed = await tryRefresh(auth);
      if (refreshed) {
        return request(method, path, {
          body,
          headers: extraHeaders,
          signal,
          requireAuth,
          authTokenOverride: refreshed,
          allowRefresh: false,
        });
      }
    }

    const rawText = response.status === 204 ? '' : await readBoundedText(response);
    let data = null;
    if (rawText) {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = rawText;
        }
      } else {
        data = rawText;
      }
    }

    if (!response.ok) {
      const detail = typeof data === 'object' && data !== null
        ? JSON.stringify(data)
        : String(data || response.statusText || '');
      const hint = response.status === 401 && authTokenOverride === undefined
        ? ' (credentials missing or expired; sign in under Settings > Taiga)'
        : '';
      throw new TaigaApiError(
        `Taiga API ${method} ${path} failed with HTTP ${response.status}${hint}: ${truncate(detail, MAX_ERROR_BODY)}`,
        { status: response.status, method, path, body: data },
      );
    }

    return {
      status: response.status,
      data,
      pagination: extractPagination(response.headers),
      baseUrl,
    };
  }

  async function resolveProjectId(project, projectSlug, signal) {
    if (typeof project === 'number' && Number.isInteger(project) && project > 0) {
      return project;
    }
    if (typeof projectSlug === 'string' && projectSlug.trim()) {
      const qs = buildQueryString({ slug: projectSlug.trim() });
      const res = await request('GET', `/api/v1/projects/by_slug${qs}`, { signal });
      if (!res.data?.id) {
        throw new Error(`Taiga project not found for slug "${projectSlug}"`);
      }
      return res.data.id;
    }
    throw new Error('Provide either project (numeric ID) or project_slug');
  }

  async function getCurrentUser(signal, opts = {}) {
    const res = await request('GET', '/api/v1/users/me', { signal, requireAuth: true, ...opts });
    return res.data;
  }

  async function getStatus(signal) {
    const auth = await resolveAuth();
    const grant = await readGrant();
    const urlMismatch = Boolean(
      grant?.authToken && !grantMatchesServer(grant),
    );
    const base = {
      base_url: auth.baseUrl,
      configured_base_url: configuredBaseUrl,
      auth_source: auth.source,
      has_stored_credentials: Boolean(grant?.authToken),
      has_refresh_token: Boolean(grant?.refreshToken),
      url_mismatch: urlMismatch,
      ...(urlMismatch ? { stored_credentials_url: grant.baseUrl } : {}),
    };
    if (auth.authToken) {
      try {
        const me = await getCurrentUser(signal);
        return {
          ...base,
          connected: true,
          authenticated: true,
          user: {
            id: me.id,
            username: me.username,
            full_name: me.full_name || me.full_name_display,
            email: me.email,
          },
        };
      } catch (err) {
        return {
          ...base,
          // Any HTTP response means the server was reached.
          connected: err.status !== undefined,
          authenticated: false,
          error: err.message,
        };
      }
    }
    try {
      await request('GET', '/api/v1/projects', { signal });
      return {
        ...base,
        connected: true,
        authenticated: false,
      };
    } catch (err) {
      return {
        ...base,
        connected: err.status !== undefined,
        authenticated: false,
        error: err.message,
      };
    }
  }

  async function saveBaseUrl(rawUrl) {
    const targetUrl = normalizeBaseUrl(rawUrl);
    const entry = ctx.fiber?.entry;
    const editor = ctx.get('configEditor');
    if (!entry || !editor) {
      throw new Error('Configuration editor is unavailable in this profile; update baseUrl in cordis.patch.yml instead.');
    }
    await editor.edit(entry, (current) => ({
      ...(current && typeof current === 'object' ? current : {}),
      baseUrl: targetUrl,
    }));
    return { base_url: targetUrl };
  }

  async function loginWithPassword({ username, password, signal }) {
    const res = await request('POST', '/api/v1/auth', {
      authTokenOverride: '',
      allowRefresh: false,
      signal,
      body: { type: 'normal', username, password },
    });
    const data = res.data;
    if (!data?.auth_token) {
      throw new Error('Taiga login succeeded but did not return auth_token');
    }
    await writeGrant({
      baseUrl: configuredBaseUrl,
      authToken: data.auth_token,
      refreshToken: data.refresh || undefined,
      userId: data.id,
      username: data.username,
      fullName: data.full_name || data.full_name_display,
    });
    return {
      base_url: configuredBaseUrl,
      user: {
        id: data.id,
        username: data.username,
        full_name: data.full_name || data.full_name_display,
        email: data.email,
      },
      has_refresh_token: Boolean(data.refresh),
    };
  }

  async function loginWithToken({ authToken, refreshToken, signal }) {
    const token = String(authToken).trim();
    if (!token) throw new Error('auth_token must not be empty');
    const me = await getCurrentUser(signal, {
      authTokenOverride: token,
      allowRefresh: false,
    });
    await writeGrant({
      baseUrl: configuredBaseUrl,
      authToken: token,
      refreshToken: refreshToken ? String(refreshToken).trim() : undefined,
      userId: me?.id,
      username: me?.username,
      fullName: me?.full_name || me?.full_name_display,
    });
    return {
      base_url: configuredBaseUrl,
      user: {
        id: me?.id,
        username: me?.username,
        full_name: me?.full_name || me?.full_name_display,
        email: me?.email,
      },
      has_refresh_token: Boolean(refreshToken),
    };
  }

  return {
    configuredBaseUrl,
    resolveAuth,
    request,
    resolveProjectId,
    getCurrentUser,
    getStatus,
    saveBaseUrl,
    loginWithPassword,
    loginWithToken,
    clearGrant,
  };
}
