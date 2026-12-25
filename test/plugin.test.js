/** Runs the plugin against a fake Taiga server mounted under a subpath. Run with: node --test */
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { apply } from '../index.js';

let taiga, origin, hits, valid, refreshes, historyStatus, lastPatch;
before(async () => {
  taiga = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : undefined;
    const url = new URL(req.url, 'http://x');
    const send = (status, data, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(data)); };
    hits.push({ path: url.pathname, auth: req.headers.authorization, query: url.searchParams });
    if (!url.pathname.startsWith('/taiga/api/v1/')) return send(404, {});
    const path = url.pathname.slice('/taiga/api/v1'.length);
    if (path === '/auth') return body.password === 'good' ? send(200, { id: 7, username: 'u', auth_token: 'old', refresh: 'r0' }) : send(401, { _error_message: 'bad login' });
    if (path === '/auth/refresh') {
      if (body.refresh !== `r${refreshes}`) return send(401, {});
      refreshes += 1; valid = `new${refreshes}`;
      return send(200, { auth_token: valid, refresh: `r${refreshes}` });
    }
    if (path !== '/projects' && req.headers.authorization !== `Bearer ${valid}`) return send(401, {});
    if (path === '/users/me') return send(200, { id: 7, username: 'u' });
    if (path === '/projects') return send(200, [{ id: 1, name: 'P', slug: 'p' }], { 'x-paginated': 'true', 'x-paginated-by': '30', 'x-pagination-count': '1', 'x-pagination-current': '1' });
    if (path === '/milestones') return send(200, [{ id: 2, name: 'S' }], { 'x-paginated': 'true', 'x-paginated-by': '30', 'x-pagination-next': 'yes' });
    if (path === '/tasks/5') { if (req.method === 'PATCH') lastPatch = body; return send(200, { id: 5, ref: 1, subject: 't', version: 3 }); }
    if (path === '/history/task/5') return send(historyStatus, []);
    return send(404, {});
  });
  await new Promise((r) => taiga.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${taiga.address().port}/taiga`;
});
after(() => taiga.close());
beforeEach(() => { hits = []; valid = 'old'; refreshes = 0; historyStatus = 200; lastPatch = undefined; });

function mount(baseUrl, store = {}) {
  const toolMap = {}, routes = {}, saved = [];
  const credentials = {
    readRecord: async () => store.record, resolve: async () => undefined,
    modifyRecord: async (_k, fn) => { const next = await fn(store.record); if (next) store.record = next; },
    deleteRecord: async () => { store.record = undefined; },
  };
  const ctx = {
    fiber: { entry: {} },
    get: (n) => ({ credentials, configEditor: { edit: async (_e, fn) => saved.push(fn({})) } })[n],
    tools: { register: (t) => { toolMap[t.name] = t; } },
    webServer: { register: (r) => { routes[r.path] = r; return () => { delete routes[r.path]; }; } },
    effect: (fn) => fn(), inject: (_d, fn) => fn(ctx),
  };
  apply(ctx, { baseUrl });
  const call = async (name, args = {}) => {
    const value = await toolMap[name].execute(args, { signal: AbortSignal.timeout(5000) });
    assert.deepStrictEqual(value, JSON.parse(JSON.stringify(value)), 'result must be lossless JSON');
    return value;
  };
  return { call, store, routes, saved };
}
const login = (p) => p.call('taiga_login', { username: 'u', password: 'good' });

test('lists are lossless JSON and report the page size, under a subpath', async () => {
  const p = mount(origin); await login(p);
  assert.equal((await p.call('taiga_list_projects')).pagination.page_size, 30);
  assert.equal((await p.call('taiga_list_milestones', { project: 1 })).pagination.has_next, true);
  assert.ok(hits.every((h) => h.path.startsWith('/taiga/api/v1/')));
});
test('parallel expired requests share one rotating refresh', async () => {
  const p = mount(origin); await login(p); valid = 'expired';
  await Promise.all([1, 2, 3, 4].map(() => p.call('taiga_get_item', { kind: 'task', id: 5 })));
  assert.equal(refreshes, 1);
  assert.equal(p.store.record.payload.refreshToken, 'r1');
  assert.equal(p.store.record.payload.username, 'u');
});
test('a stored token is never sent to another server', async () => {
  const p = mount(origin); await login(p); hits = [];
  const other = mount(origin.replace('/taiga', '/taiga/api/v1/other'), p.store);
  const status = await other.call('taiga_status');
  assert.equal(status.url_mismatch, true);
  assert.equal(status.stored_credentials_url, origin);
  assert.equal(status.auth_source, 'none');
  assert.ok(hits.length > 0 && hits.every((h) => h.auth === undefined));
});
test('an HTTP error still counts as reachable; a refused connection does not', async () => {
  assert.equal((await mount(origin.replace('/taiga', '/wrong')).call('taiga_status')).connected, true);
  assert.equal((await mount('http://127.0.0.1:1').call('taiga_status')).connected, false);
});
test('comment failures are reported', async () => {
  const p = mount(origin); await login(p);
  assert.equal((await p.call('taiga_get_item', { kind: 'task', id: 5 })).comments_error, undefined);
  historyStatus = 500;
  assert.match((await p.call('taiga_get_item', { kind: 'task', id: 5 })).comments_error, /500/);
});
test('null unassigns and the current version is sent', async () => {
  const p = mount(origin); await login(p);
  await p.call('taiga_update_item', { kind: 'task', id: 5, assigned_to: null });
  assert.deepEqual(lastPatch, { version: 3, assigned_to: null });
});
test('panel routes: login, bad password, save URL, logout', async () => {
  const p = mount(origin);
  const server = http.createServer((req, res) => p.routes[req.url].handler(req, res));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const post = async (path, body) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/dsh-taiga/${path}`, { method: 'POST', body: JSON.stringify(body) });
    return { status: res.status, text: await res.text() };
  };
  try {
    const bad = await post('login', { username: 'u', password: 'nope' });
    assert.equal(bad.status, 400); assert.match(bad.text, /bad login/); assert.equal(p.store.record, undefined);
    const good = await post('login', { username: 'u', password: 'good' });
    assert.equal(good.status, 200); assert.equal(JSON.parse(good.text).status.authenticated, true);
    assert.doesNotMatch(good.text, /"old"|"r0"|"good"/);
    assert.equal((await post('config', { base_url: 'https://t.example/x/' })).status, 200);
    assert.deepEqual(p.saved, [{ baseUrl: 'https://t.example/x' }]);
    assert.equal((await post('config', { base_url: 'ftp://x' })).status, 400);
    assert.equal((await post('logout', {})).status, 200); assert.equal(p.store.record, undefined);
  } finally { server.close(); server.closeAllConnections(); }
});
