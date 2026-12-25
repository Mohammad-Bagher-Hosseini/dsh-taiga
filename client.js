window.__ModuleLoader__.load({
  id: 'dsh-taiga',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback, useRef } = React;

    const API_BASE = '/api/dsh-taiga';

    const PANEL_CSS = [
      '.dsh-taiga-root { display: flex; flex-direction: column; gap: 16px; max-width: 640px; width: 100%; box-sizing: border-box; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.5; }',
      '.dsh-taiga-card { background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2)); border: 1px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2)); border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; box-sizing: border-box; }',
      '.dsh-taiga-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }',
      '.dsh-taiga-title-group { display: flex; align-items: center; gap: 8px; min-width: 0; }',
      '.dsh-taiga-title { font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); margin: 0; }',
      '.dsh-taiga-subtitle { font-size: 12px; color: var(--dsw-alias-label-secondary); margin: 0; }',
      '.dsh-taiga-status-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }',
      '.dsh-taiga-status-pill { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 500; min-width: 0; }',
      '.dsh-taiga-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }',
      '.dsh-taiga-dot-ok { background: var(--dsw-alias-state-success-primary); }',
      '.dsh-taiga-dot-warn { background: var(--dsw-alias-state-warn-primary); }',
      '.dsh-taiga-dot-err { background: var(--dsw-alias-state-error-primary); }',
      '.dsh-taiga-dot-idle { background: var(--dsw-alias-state-idle-primary); }',
      '.dsh-taiga-label { display: block; font-size: 12px; font-weight: 500; color: var(--dsw-alias-label-secondary); margin-bottom: 4px; }',
      '.dsh-taiga-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }',
      '.dsh-taiga-input { min-width: 0; width: 100%; box-sizing: border-box; height: 34px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-primary); font-size: 13px; outline: none; }',
      '.dsh-taiga-row > .dsh-taiga-input { flex: 1 1 200px; width: auto; }',
      '.dsh-taiga-input:focus { border-color: var(--dsw-alias-border-selected, var(--dsw-alias-brand-primary)); }',
      '.dsh-taiga-input::placeholder { color: var(--dsw-alias-label-tertiary); }',
      '.dsh-taiga-btn { display: inline-flex; align-items: center; justify-content: center; height: 34px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-button-elevated-fill, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap; }',
      '.dsh-taiga-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dsh-taiga-btn:disabled { opacity: 0.55; cursor: not-allowed; }',
      '.dsh-taiga-btn-primary { border-color: transparent; background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary)); color: var(--dsw-alias-label-primary-foreground); }',
      '.dsh-taiga-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-brand-primary)); }',
      '.dsh-taiga-btn-danger { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-border-l2); }',
      '.dsh-taiga-btn-danger:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-danger, var(--dsw-alias-interactive-bg-hover)); }',
      '.dsh-taiga-tabs { display: inline-flex; gap: 4px; padding: 3px; border-radius: 8px; background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l2); align-self: flex-start; max-width: 100%; flex-wrap: wrap; }',
      '.dsh-taiga-tab { border: none; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 500; padding: 5px 10px; border-radius: 6px; cursor: pointer; }',
      '.dsh-taiga-tab-active { background: var(--dsw-alias-interactive-bg-active, var(--dsw-alias-card-fill)); color: var(--dsw-alias-label-primary); }',
      '.dsh-taiga-form { display: flex; flex-direction: column; gap: 10px; }',
      '.dsh-taiga-field { display: flex; flex-direction: column; min-width: 0; }',
      '.dsh-taiga-banner { font-size: 12px; border-radius: 8px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base)); word-break: break-word; }',
      '.dsh-taiga-banner-ok { border-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }',
      '.dsh-taiga-banner-warn { border-color: var(--dsw-alias-state-warn-primary); color: var(--dsw-alias-state-warn-label, var(--dsw-alias-state-warn-primary)); }',
      '.dsh-taiga-banner-err { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }',
      '.dsh-taiga-note { font-size: 11px; color: var(--dsw-alias-label-tertiary); margin: 0; }',
      '.dsh-taiga-meta { font-size: 12px; color: var(--dsw-alias-label-secondary); margin: 0; word-break: break-word; }',
    ].join('\n');

    function TaigaGlyph({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 36 36', 'aria-hidden': true, style: { display: 'block', flexShrink: 0 } },
        h('path', { d: 'M18 6 L25 13 L18 18 L11 13 Z', fill: '#4eb5a8' }),
        h('path', { d: 'M30 18 L23 25 L18 18 L23 11 Z', fill: '#2c7a7b' }),
        h('path', { d: 'M18 30 L11 23 L18 18 L25 23 Z', fill: '#3b9a90' }),
        h('path', { d: 'M6 18 L13 11 L18 18 L13 25 Z', fill: '#64c4b8' }),
        h('circle', { cx: 18, cy: 18, r: 2.6, fill: '#234e52' }),
      );
    }

    async function apiJson(path, options) {
      const res = await fetch(`${API_BASE}${path}`, {
        credentials: 'same-origin',
        ...options,
        headers: {
          Accept: 'application/json',
          ...(options && options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options && options.headers ? options.headers : {}),
        },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.ok === false) {
        const msg = (data && data.error) || `Request failed (HTTP ${res.status})`;
        throw new Error(msg);
      }
      return data;
    }

    function authSourceLabel(source) {
      if (source === 'credential-record') return 'Stored in DSH credentials (dsh-taiga/default)';
      if (source === 'credential-ref:TAIGA_AUTH_TOKEN') return 'From TAIGA_AUTH_TOKEN credential reference';
      if (source === 'env:TAIGA_AUTH_TOKEN') return 'From TAIGA_AUTH_TOKEN environment variable';
      return 'Not configured';
    }

    function TaigaSettingsPanel({ showHeading = false }) {
      const [status, setStatus] = useState(null);
      const [loading, setLoading] = useState(true);
      const [busy, setBusy] = useState(false);
      const [message, setMessage] = useState(null); // { kind: "ok"|"warn"|"err", text: string }
      const [baseUrl, setBaseUrl] = useState('https://api.taiga.io');
      const [authMode, setAuthMode] = useState('password');
      const [username, setUsername] = useState('');
      const [password, setPassword] = useState('');
      const [authToken, setAuthToken] = useState('');
      const [refreshToken, setRefreshToken] = useState('');
      const urlDirtyRef = useRef(false);
      const mountedRef = useRef(true);

      useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
      }, []);

      const applyStatus = useCallback((nextStatus) => {
        if (!mountedRef.current || !nextStatus) return;
        setStatus(nextStatus);
        if (!urlDirtyRef.current) {
          const preferred = nextStatus.configured_base_url || nextStatus.base_url;
          if (preferred) setBaseUrl(preferred);
        }
      }, []);

      const refreshStatus = useCallback(async ({ silent = false } = {}) => {
        if (!silent) {
          setLoading(true);
          setMessage(null);
        }
        try {
          const data = await apiJson('/status', { method: 'GET' });
          applyStatus(data.status);
        } catch (err) {
          if (mountedRef.current) {
            setMessage({ kind: 'err', text: err.message || 'Failed to check Taiga status.' });
          }
        } finally {
          if (mountedRef.current) setLoading(false);
        }
      }, [applyStatus]);

      useEffect(() => {
        refreshStatus({ silent: true });
      }, [refreshStatus]);

      const handleSaveUrl = async (e) => {
        e.preventDefault();
        const trimmed = baseUrl.trim();
        if (!trimmed) {
          setMessage({ kind: 'err', text: 'Enter a valid Taiga server URL.' });
          return;
        }
        setBusy(true);
        setMessage(null);
        try {
          const data = await apiJson('/config', {
            method: 'POST',
            body: JSON.stringify({ base_url: trimmed }),
          });
          urlDirtyRef.current = false;
          if (mountedRef.current) {
            setBaseUrl(data.base_url);
            setMessage({ kind: 'ok', text: `Saved server URL: ${data.base_url}` });
          }
          await refreshStatus({ silent: true });
        } catch (err) {
          if (mountedRef.current) setMessage({ kind: 'err', text: err.message });
        } finally {
          if (mountedRef.current) setBusy(false);
        }
      };

      const handleLogin = async (e) => {
        e.preventDefault();
        let payload;
        if (authMode === 'password') {
          if (!username.trim() || !password) {
            setMessage({ kind: 'err', text: 'Enter both username and password.' });
            return;
          }
          payload = { username: username.trim(), password };
        } else {
          if (!authToken.trim()) {
            setMessage({ kind: 'err', text: 'Enter a Taiga Bearer auth token.' });
            return;
          }
          payload = {
            auth_token: authToken.trim(),
            refresh_token: refreshToken.trim() || undefined,
          };
        }
        setBusy(true);
        setMessage(null);
        try {
          // Save an edited URL first, so credentials only go to the server shown in the form.
          if (urlDirtyRef.current) {
            const saved = await apiJson('/config', {
              method: 'POST',
              body: JSON.stringify({ base_url: baseUrl.trim() }),
            });
            urlDirtyRef.current = false;
            if (mountedRef.current) setBaseUrl(saved.base_url);
          }
          const data = await apiJson('/login', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          if (mountedRef.current) {
            setPassword('');
            setAuthToken('');
            setRefreshToken('');
            applyStatus(data.status);
            const userLabel = data.result?.user?.username ? `@${data.result.user.username}` : 'Taiga';
            setMessage({ kind: 'ok', text: `Signed in as ${userLabel} and saved credentials securely.` });
          }
        } catch (err) {
          if (mountedRef.current) setMessage({ kind: 'err', text: err.message });
        } finally {
          if (mountedRef.current) setBusy(false);
        }
      };

      const handleLogout = async () => {
        setBusy(true);
        setMessage(null);
        try {
          const data = await apiJson('/logout', { method: 'POST', body: '{}' });
          if (mountedRef.current) {
            applyStatus(data.status);
            setMessage({ kind: 'ok', text: 'Removed stored Taiga credentials.' });
          }
        } catch (err) {
          if (mountedRef.current) setMessage({ kind: 'err', text: err.message });
        } finally {
          if (mountedRef.current) setBusy(false);
        }
      };

      let dotClass = 'dsh-taiga-dot dsh-taiga-dot-idle';
      let statusText = 'Checking connection…';
      if (!loading && status) {
        if (status.authenticated && status.user) {
          dotClass = 'dsh-taiga-dot dsh-taiga-dot-ok';
          const displayName = status.user.full_name && status.user.full_name !== status.user.username
            ? `${status.user.full_name} (@${status.user.username})`
            : `@${status.user.username}`;
          statusText = `Connected · Signed in as ${displayName}`;
        } else if (status.connected) {
          dotClass = 'dsh-taiga-dot dsh-taiga-dot-warn';
          statusText = 'Server reachable · Not signed in';
        } else {
          dotClass = 'dsh-taiga-dot dsh-taiga-dot-err';
          statusText = 'Cannot reach Taiga server';
        }
      } else if (!loading) {
        dotClass = 'dsh-taiga-dot dsh-taiga-dot-err';
        statusText = 'Status unavailable';
      }

      return h(
        'div',
        { className: 'dsh-taiga-root' },
        h('style', null, PANEL_CSS),

        showHeading && h(
          'div',
          { className: 'dsh-taiga-header' },
          h(
            'div',
            { className: 'dsh-taiga-title-group' },
            h(TaigaGlyph, { size: 20 }),
            h(
              'div',
              null,
              h('h2', { className: 'dsh-taiga-title' }, 'Taiga'),
              h('p', { className: 'dsh-taiga-subtitle' }, 'Configure the Taiga server URL and agent credentials.'),
            ),
          ),
        ),

        // Connection status card
        h(
          'div',
          { className: 'dsh-taiga-card' },
          h(
            'div',
            { className: 'dsh-taiga-status-row' },
            h(
              'div',
              { className: 'dsh-taiga-status-pill' },
              h('span', { className: dotClass, 'aria-hidden': true }),
              h('span', null, statusText),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'dsh-taiga-btn',
                disabled: busy || loading,
                onClick: () => refreshStatus({ silent: false }),
              },
              loading ? 'Checking…' : 'Check connection',
            ),
          ),
          status && h(
            'p',
            { className: 'dsh-taiga-meta' },
            `Active server: ${status.base_url} · Auth: ${authSourceLabel(status.auth_source)}${status.has_refresh_token ? ' (auto-refresh enabled)' : ''}`,
          ),
          status && status.url_mismatch && h(
            'div',
            { className: 'dsh-taiga-banner dsh-taiga-banner-warn' },
            `Stored credentials belong to ${status.stored_credentials_url} and are not used for ${status.base_url}. Sign in again for this server.`,
          ),
          status && status.error && h(
            'div',
            { className: 'dsh-taiga-banner dsh-taiga-banner-err' },
            status.error,
          ),
        ),

        // Server URL card
        h(
          'form',
          { className: 'dsh-taiga-card', onSubmit: handleSaveUrl },
          h('div', { className: 'dsh-taiga-field' },
            h('label', { className: 'dsh-taiga-label', htmlFor: 'dsh-taiga-url' }, 'Server URL'),
            h(
              'div',
              { className: 'dsh-taiga-row' },
              h('input', {
                id: 'dsh-taiga-url',
                type: 'url',
                className: 'dsh-taiga-input',
                placeholder: 'https://api.taiga.io',
                value: baseUrl,
                disabled: busy,
                onChange: (e) => {
                  urlDirtyRef.current = true;
                  setBaseUrl(e.target.value);
                },
              }),
              h(
                'button',
                { type: 'submit', className: 'dsh-taiga-btn', disabled: busy },
                'Save URL',
              ),
            ),
          ),
          h(
            'p',
            { className: 'dsh-taiga-note' },
            'Changing the server requires signing in again.',
          ),
        ),

        // Credentials card
        h(
          'form',
          { className: 'dsh-taiga-card', onSubmit: handleLogin },
          h(
            'div',
            { className: 'dsh-taiga-header' },
            h('span', { className: 'dsh-taiga-label', style: { marginBottom: 0 } }, 'Credentials'),
            h(
              'div',
              { className: 'dsh-taiga-tabs', role: 'tablist', 'aria-label': 'Authentication method' },
              h(
                'button',
                {
                  type: 'button',
                  role: 'tab',
                  'aria-selected': authMode === 'password',
                  className: `dsh-taiga-tab${authMode === 'password' ? ' dsh-taiga-tab-active' : ''}`,
                  onClick: () => setAuthMode('password'),
                },
                'Username & password',
              ),
              h(
                'button',
                {
                  type: 'button',
                  role: 'tab',
                  'aria-selected': authMode === 'token',
                  className: `dsh-taiga-tab${authMode === 'token' ? ' dsh-taiga-tab-active' : ''}`,
                  onClick: () => setAuthMode('token'),
                },
                'Auth token',
              ),
            ),
          ),

          authMode === 'password'
            ? h(
                'div',
                { className: 'dsh-taiga-form' },
                h(
                  'div',
                  { className: 'dsh-taiga-field' },
                  h('label', { className: 'dsh-taiga-label', htmlFor: 'dsh-taiga-username' }, 'Username or email'),
                  h('input', {
                    id: 'dsh-taiga-username',
                    type: 'text',
                    autoComplete: 'username',
                    className: 'dsh-taiga-input',
                    value: username,
                    disabled: busy,
                    onChange: (e) => setUsername(e.target.value),
                  }),
                ),
                h(
                  'div',
                  { className: 'dsh-taiga-field' },
                  h('label', { className: 'dsh-taiga-label', htmlFor: 'dsh-taiga-password' }, 'Password'),
                  h('input', {
                    id: 'dsh-taiga-password',
                    type: 'password',
                    autoComplete: 'current-password',
                    className: 'dsh-taiga-input',
                    value: password,
                    disabled: busy,
                    onChange: (e) => setPassword(e.target.value),
                  }),
                ),
              )
            : h(
                'div',
                { className: 'dsh-taiga-form' },
                h(
                  'div',
                  { className: 'dsh-taiga-field' },
                  h('label', { className: 'dsh-taiga-label', htmlFor: 'dsh-taiga-token' }, 'Bearer auth token'),
                  h('input', {
                    id: 'dsh-taiga-token',
                    type: 'password',
                    autoComplete: 'off',
                    className: 'dsh-taiga-input',
                    placeholder: 'eyJ...',
                    value: authToken,
                    disabled: busy,
                    onChange: (e) => setAuthToken(e.target.value),
                  }),
                ),
                h(
                  'div',
                  { className: 'dsh-taiga-field' },
                  h('label', { className: 'dsh-taiga-label', htmlFor: 'dsh-taiga-refresh' }, 'Refresh token (optional)'),
                  h('input', {
                    id: 'dsh-taiga-refresh',
                    type: 'password',
                    autoComplete: 'off',
                    className: 'dsh-taiga-input',
                    placeholder: 'Optional refresh token for auto-renewal',
                    value: refreshToken,
                    disabled: busy,
                    onChange: (e) => setRefreshToken(e.target.value),
                  }),
                ),
              ),

          h(
            'div',
            { className: 'dsh-taiga-row' },
            h(
              'button',
              { type: 'submit', className: 'dsh-taiga-btn dsh-taiga-btn-primary', disabled: busy },
              busy ? 'Working…' : (authMode === 'password' ? 'Sign in' : 'Save token'),
            ),
            status && status.has_stored_credentials && h(
              'button',
              {
                type: 'button',
                className: 'dsh-taiga-btn dsh-taiga-btn-danger',
                disabled: busy,
                onClick: handleLogout,
              },
              'Sign out',
            ),
          ),
          h(
            'p',
            { className: 'dsh-taiga-note' },
            'Your password is not stored. The sign-in token is kept in DSH credentials on this machine.',
          ),
        ),

        message && h(
          'div',
          {
            role: 'status',
            className: `dsh-taiga-banner ${message.kind === 'ok' ? 'dsh-taiga-banner-ok' : message.kind === 'warn' ? 'dsh-taiga-banner-warn' : 'dsh-taiga-banner-err'}`,
          },
          message.text,
        ),
      );
    }

    function BundleConfigView(props) {
      if (props && props.view === 'summary') return 'Configure Taiga URL and credentials';
      return h(TaigaSettingsPanel, { showHeading: false });
    }

    function SettingsSectionView() {
      return h(TaigaSettingsPanel, { showHeading: true });
    }

    function SettingsSectionIcon(props) {
      return h(TaigaGlyph, { size: (props && props.size) || 16 });
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: 'dsh-taiga',
        }, BundleConfigView));

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'taiga',
          order: 60,
          label: 'Taiga',
        }, SettingsSectionView));

        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: 'taiga',
        }, SettingsSectionIcon));
      },
    };
  },
});
