import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  getRedirectUri,
  getSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSession,
  sessions,
  type DiscordSessionEntry,
} from './server/oauthHelpers.ts';
import {
  DEFAULT_PRESENCE_CONFIG,
  type ActivityType,
  type AuthStatus,
  type DiscordUser,
  type PresenceConfig,
} from './src/lib/types.ts';
import { buildDiscordActivityPayload } from './src/lib/wispbyteBundle.ts';

const DISCORD_AUTHORIZE_URL = 'https://discord.com/api/oauth2/authorize';
const DISCORD_TOKEN_URL = 'https://discord.com/api/oauth2/token';
const DISCORD_ME_URL = 'https://discord.com/api/v10/users/@me';
const DISCORD_HEADLESS_URL = 'https://discord.com/api/v10/users/@me/headless-sessions';
const DISCORD_SCOPE = 'activities.write identify';

const HEARTBEAT_INTERVAL_MS = 15 * 60 * 1000;
const REFRESH_BUFFER_MS = 5 * 60 * 1000;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

function getDiscordClientId(): string {
  return (process.env['DISCORD_CLIENT_ID'] || '').trim();
}

function getDiscordClientSecret(): string {
  return (process.env['DISCORD_CLIENT_SECRET'] || '').trim();
}

function isDiscordConfigured(): boolean {
  return Boolean(getDiscordClientId() && getDiscordClientSecret());
}

function isSafeHttpUrl(raw: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function clampStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

const ALLOWED_INVITE_HOSTS = new Set([
  'discord.gg',
  'www.discord.gg',
  'discord.com',
  'www.discord.com',
  'discordapp.com',
  'www.discordapp.com',
]);

function normalizeDiscordInviteUrl(raw: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^[a-zA-Z0-9_-]{2,64}$/.test(trimmed)) {
    return `https://discord.gg/${trimmed}`;
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_INVITE_HOSTS.has(host)) return '';
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (host.endsWith('discord.gg')) {
      const code = cleanPath.replace(/^\/+/, '');
      return /^[a-zA-Z0-9_-]{2,64}$/.test(code) ? `https://discord.gg/${code}` : '';
    }
    const match = cleanPath.match(/^\/invite\/([a-zA-Z0-9_-]{2,64})$/i);
    return match ? `https://discord.gg/${match[1]}` : '';
  } catch {
    return '';
  }
}

function sanitizeConfig(raw: Record<string, unknown>, base: PresenceConfig): PresenceConfig {
  const allowedTypes: ActivityType[] = [0, 2, 3, 5];
  const allowedPlatforms: Array<'desktop' | 'android' | 'ios'> = ['desktop', 'android', 'ios'];
  const parsedType = Number(raw['type']) as ActivityType;
  const rawPlatform = raw['platform'];
  const buttonUrl = clampStr(raw['button_url'], 512);
  const rawInvite = clampStr(raw['discord_invite'], 256);

  return {
    name: clampStr(raw['name'], 128) || base.name || 'Custom Presence',
    type: allowedTypes.includes(parsedType) ? parsedType : base.type,
    platform:
      typeof rawPlatform === 'string' &&
      allowedPlatforms.includes(rawPlatform as 'desktop' | 'android' | 'ios')
        ? (rawPlatform as 'desktop' | 'android' | 'ios')
        : base.platform,
    details: clampStr(raw['details'], 128),
    state: clampStr(raw['state'], 128),
    large_image: clampStr(raw['large_image'], 512),
    large_text: clampStr(raw['large_text'], 128),
    button_label: clampStr(raw['button_label'], 32),
    button_url: buttonUrl && isSafeHttpUrl(buttonUrl) ? buttonUrl : '',
    discord_invite: rawInvite ? normalizeDiscordInviteUrl(rawInvite) : '',
    invite_label: clampStr(raw['invite_label'], 32) || 'Join Discord',
    show_timestamp:
      typeof raw['show_timestamp'] === 'boolean' ? raw['show_timestamp'] : base.show_timestamp,
  };
}

function loadConfig(): PresenceConfig {
  try {
    if (!fs.existsSync(CONFIG_FILE)) {
      return { ...DEFAULT_PRESENCE_CONFIG };
    }
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) as Record<string, unknown>;
    return sanitizeConfig(parsed, DEFAULT_PRESENCE_CONFIG);
  } catch {
    return { ...DEFAULT_PRESENCE_CONFIG };
  }
}

function saveConfig(config: PresenceConfig): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${CONFIG_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(config, null, 2), 'utf8');
  fs.renameSync(tmpFile, CONFIG_FILE);
}

async function fetchDiscordUser(accessToken: string): Promise<DiscordUser | null> {
  try {
    const resp = await fetch(DISCORD_ME_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      id?: string;
      username?: string;
      global_name?: string | null;
      avatar?: string | null;
    };
    if (!data.id || !data.username) return null;
    const avatarUrl = data.avatar
      ? `https://cdn.discordapp.com/avatars/${data.id}/${data.avatar}.png?size=128`
      : null;
    return {
      id: data.id,
      username: data.username,
      global_name: data.global_name ?? null,
      avatar_url: avatarUrl,
    };
  } catch {
    return null;
  }
}

async function refreshDiscordSessionToken(
  session: DiscordSessionEntry,
): Promise<DiscordSessionEntry> {
  if (!session.refreshToken) {
    throw new Error('No refresh token available. Please re-authorize with Discord.');
  }

  const resp = await fetch(DISCORD_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: getDiscordClientId(),
      client_secret: getDiscordClientSecret(),
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };

  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Token refresh HTTP ${resp.status}`);
  }

  session.accessToken = data.access_token;
  session.refreshToken = data.refresh_token || session.refreshToken;
  session.expiresAt = Date.now() + Number(data.expires_in || 604800) * 1000;
  return session;
}

async function pushHeadlessPresence(
  session: DiscordSessionEntry,
  config: PresenceConfig,
): Promise<{
  ok: boolean;
  status: 'active' | 'error' | 'rate_limited';
  message: string;
  retryAfterSeconds?: number;
}> {
  if (!isDiscordConfigured()) {
    session.lastPushAt = Date.now();
    session.lastPushStatus = 'error';
    session.lastError = 'Discord credentials are not configured on the server.';
    return { ok: false, status: 'error', message: session.lastError };
  }

  if (session.nextRetryAt && Date.now() < session.nextRetryAt) {
    const waitSec = Math.ceil((session.nextRetryAt - Date.now()) / 1000);
    return {
      ok: false,
      status: 'rate_limited',
      message: `Rate limited by Discord. Retry in ${waitSec}s.`,
      retryAfterSeconds: waitSec,
    };
  }

  try {
    if (Date.now() >= session.expiresAt - REFRESH_BUFFER_MS) {
      await refreshDiscordSessionToken(session);
    }

    const send = (includeToken: boolean) =>
      fetch(DISCORD_HEADLESS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(
          buildDiscordActivityPayload(
            config,
            getDiscordClientId(),
            Math.floor(session.sessionCreatedAt / 1000),
            includeToken ? (session.sessionToken ?? undefined) : undefined,
          ),
        ),
        signal: AbortSignal.timeout(15000),
      });

    let resp = await send(Boolean(session.sessionToken));

    if (resp.status === 400 && session.sessionToken) {
      resp = await send(false);
    }
    if (resp.status === 401 && session.refreshToken) {
      await refreshDiscordSessionToken(session);
      resp = await send(false);
    }

    if (resp.status === 429) {
      const retryHeader = resp.headers.get('retry-after');
      let retrySec = Number(retryHeader || 60);
      try {
        const body = (await resp.json()) as { retry_after?: number };
        if (body.retry_after && body.retry_after > 0) {
          retrySec = body.retry_after;
        }
      } catch {
        // Ignore parse failure
      }
      const clampedSec = Math.min(Math.max(Math.ceil(retrySec), 5), 3600);
      session.lastPushAt = Date.now();
      session.lastPushStatus = 'rate_limited';
      session.lastError = `Rate limited by Discord. Backing off for ${clampedSec}s.`;
      session.nextRetryAt = Date.now() + clampedSec * 1000;
      return {
        ok: false,
        status: 'rate_limited',
        message: session.lastError,
        retryAfterSeconds: clampedSec,
      };
    }

    const rawText = await resp.text();
    let parsed: { token?: string; message?: string; error_description?: string } = {};
    try {
      parsed = rawText ? (JSON.parse(rawText) as typeof parsed) : {};
    } catch {
      parsed = {};
    }

    if (!resp.ok) {
      const detail = parsed.message || parsed.error_description || `HTTP ${resp.status}`;
      throw new Error(`Discord API rejected update: ${detail}`);
    }

    if (parsed.token) {
      session.sessionToken = parsed.token;
    }

    session.lastPushAt = Date.now();
    session.lastPushStatus = 'active';
    session.lastError = null;
    session.nextRetryAt = null;
    return {
      ok: true,
      status: 'active',
      message: 'Rich Presence updated via Discord headless session.',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to push presence';
    session.lastPushAt = Date.now();
    session.lastPushStatus = 'error';
    session.lastError = message;
    return { ok: false, status: 'error', message };
  }
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json());
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

// 1. Return Discord OAuth2 authorization URL with browser-bound state nonce
app.get('/api/auth/url', (_req, res) => {
  const clientId = getDiscordClientId();
  if (!clientId || !getDiscordClientSecret()) {
    res.status(400).json({
      error:
        'Add DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in Settings > Secrets to authorize directly from this preview.',
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_OPTIONS,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: DISCORD_SCOPE,
    state,
    prompt: 'consent',
  });

  res.json({ url: `${DISCORD_AUTHORIZE_URL}?${params.toString()}` });
});

// 2. OAuth2 Callback (register with and without trailing slash)
app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
    return;
  }

  try {
    const tokenResp = await fetch(DISCORD_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: getDiscordClientId(),
        client_secret: getDiscordClientSecret(),
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
      signal: AbortSignal.timeout(15000),
    });

    const tokenData = (await tokenResp.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    const user = await fetchDiscordUser(tokenData.access_token);
    const sessionId = crypto.randomBytes(32).toString('hex');
    const session = saveSession(sessionId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || null,
      expiresAt: Date.now() + Number(tokenData.expires_in || 604800) * 1000,
      sessionToken: null,
      user,
      sessionCreatedAt: Date.now(),
      lastPushAt: null,
      lastPushStatus: 'idle',
      lastError: null,
      nextRetryAt: null,
    });

    // Trigger immediate first Rich Presence push
    await pushHeadlessPresence(session, loadConfig());

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('[OAuth2] Callback error:', err instanceof Error ? err.message : err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'Token exchange failed'));
  }
});

// 3. Connection status
app.get('/api/auth/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);

  const payload: AuthStatus = {
    configured: isDiscordConfigured(),
    connected: Boolean(session),
    user: session?.user ?? null,
    expires_at: session?.expiresAt ?? null,
    last_push_at: session?.lastPushAt ?? null,
    last_push_status: session?.lastPushStatus ?? 'idle',
    last_error: session?.lastError ?? null,
    heartbeat_interval_minutes: 15,
    has_session_token: Boolean(session?.sessionToken),
    callback_url: getRedirectUri('/auth/callback'),
  };

  res.json(payload);
});

// 4. Logout (Origin check enforced on SameSite=None cookie mutation)
app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// 5. Read/write Rich Presence config
app.get('/api/config', (_req, res) => {
  res.json(loadConfig());
});

app.post('/api/config', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);

  // Enforce Origin check whenever mutating an authenticated session
  if (session && !isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const current = loadConfig();
  const updated = sanitizeConfig((req.body ?? {}) as Record<string, unknown>, current);
  saveConfig(updated);

  if (!session) {
    res.json({
      ok: true,
      config: updated,
      pushed: false,
      message: 'Configuration saved to config.json and synced to your Wispbyte bundle.',
    });
    return;
  }

  const result = await pushHeadlessPresence(session, updated);
  res.json({
    ok: result.ok,
    config: updated,
    pushed: true,
    status: result.status,
    pushed_at: session.lastPushAt,
    has_session_token: Boolean(session.sessionToken),
    message: result.message,
    retry_after_seconds: result.retryAfterSeconds,
  });
});

// 6. Manual Rich Presence push
app.post('/api/presence/push', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.status(401).json({
      ok: false,
      status: 'error',
      pushed_at: Date.now(),
      has_session_token: false,
      message: 'Not authorized with Discord.',
    });
    return;
  }

  const result = await pushHeadlessPresence(session, loadConfig());
  res.status(result.ok ? 200 : 400).json({
    ok: result.ok,
    status: result.status,
    pushed_at: session.lastPushAt ?? Date.now(),
    has_session_token: Boolean(session.sessionToken),
    message: result.message,
    retry_after_seconds: result.retryAfterSeconds,
  });
});

// Keep active headless sessions alive every 15 minutes
const heartbeatInterval = setInterval(() => {
  const config = loadConfig();
  for (const session of sessions.values()) {
    if (session.sessionExpiresAt > Date.now()) {
      pushHeadlessPresence(session, config).catch((err) => {
        console.error('[Heartbeat] Error:', err instanceof Error ? err.message : err);
      });
    }
  }
}, HEARTBEAT_INTERVAL_MS);

heartbeatInterval.unref?.();

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`[Server] Listening on http://0.0.0.0:${port}`);
  });
}

startServer();
