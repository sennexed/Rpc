import type { PresenceConfig } from './types.ts';

export function buildDiscordActivityPayload(
  config: PresenceConfig,
  applicationId: string,
  sessionStartSec: number,
  existingToken?: string,
) {
  const activity: Record<string, unknown> = {
    name: config.name.trim() || 'Custom Presence',
    type: config.type,
    application_id: applicationId || 'YOUR_DISCORD_CLIENT_ID',
    platform: config.platform || 'desktop',
  };

  if (config.details.trim()) {
    activity.details = config.details.trim();
  }
  if (config.state.trim()) {
    activity.state = config.state.trim();
  }
  if (config.show_timestamp) {
    activity.timestamps = { start: sessionStartSec };
  }

  const assets: Record<string, string> = {};
  if (config.large_image.trim()) {
    assets.large_image = config.large_image.trim();
  }
  if (config.large_text.trim()) {
    assets.large_text = config.large_text.trim();
  }
  if (Object.keys(assets).length > 0) {
    activity.assets = assets;
  }

  const buttons: string[] = [];
  const buttonUrls: string[] = [];

  const label = config.button_label.trim();
  const url = config.button_url.trim();
  if (label && /^https?:\/\//i.test(url)) {
    buttons.push(label);
    buttonUrls.push(url);
  }

  const inviteRaw = (config.discord_invite || '').trim();
  if (inviteRaw && buttons.length < 2) {
    const inviteCode = /^[a-zA-Z0-9_-]{2,64}$/.test(inviteRaw) ? inviteRaw : null;
    let normalizedInvite = inviteCode ? `https://discord.gg/${inviteCode}` : '';
    if (!normalizedInvite) {
      const candidate = /^https?:\/\//i.test(inviteRaw) ? inviteRaw : `https://${inviteRaw}`;
      try {
        const u = new URL(candidate);
        const h = u.hostname.toLowerCase();
        const p = u.pathname.replace(/\/+$/, '');
        if (
          (h === 'discord.gg' || h === 'www.discord.gg') &&
          /^\/[a-zA-Z0-9_-]{2,64}$/.test(p)
        ) {
          normalizedInvite = `https://discord.gg${p}`;
        } else if (
          (h === 'discord.com' ||
            h === 'www.discord.com' ||
            h === 'discordapp.com' ||
            h === 'www.discordapp.com') &&
          /^\/invite\/([a-zA-Z0-9_-]{2,64})$/i.test(p)
        ) {
          normalizedInvite = `https://discord.gg/${p.replace(/^\/invite\//i, '')}`;
        }
      } catch {
        normalizedInvite = '';
      }
    }
    if (normalizedInvite) {
      buttons.push((config.invite_label || 'Join Discord').trim().slice(0, 32) || 'Join Discord');
      buttonUrls.push(normalizedInvite);
    }
  }

  if (buttons.length > 0) {
    activity.buttons = buttons;
    activity.metadata = { button_urls: buttonUrls };
  }

  const payload: Record<string, unknown> = {
    activities: [activity],
  };
  if (existingToken) {
    payload.token = existingToken;
  }
  return payload;
}

export function generateWispbytePackageJson(): string {
  return JSON.stringify(
    {
      name: 'discord-oauth-rpc',
      version: '1.0.0',
      description:
        'Discord Rich Presence via official OAuth2 headless sessions for Wispbyte',
      main: 'index.js',
      scripts: {
        start: 'node index.js',
      },
      engines: {
        node: '>=18.0.0',
      },
      dependencies: {
        dotenv: '^16.4.7',
        express: '^4.21.2',
      },
    },
    null,
    2,
  );
}

export function generateWispbyteEnvExample(): string {
  return [
    '# Copy this file to .env (or set these variables in Wispbyte Startup settings)',
    'CLIENT_ID=your_discord_application_client_id',
    'CLIENT_SECRET=your_discord_application_client_secret',
    'REDIRECT_URI=http://YOUR_WISPBYTE_HOST:YOUR_PORT/callback',
    '# Wispbyte automatically injects SERVER_PORT; PORT is used as a fallback',
    'PORT=3000',
  ].join('\n');
}

export function generateWispbyteIndexJs(initialConfig: PresenceConfig): string {
  const defaultConfigJson = JSON.stringify(
    {
      name: initialConfig.name || 'Visual Studio Code',
      type: initialConfig.type,
      platform: initialConfig.platform || 'desktop',
      details: initialConfig.details,
      state: initialConfig.state,
      large_image: initialConfig.large_image,
      large_text: initialConfig.large_text,
      button_label: initialConfig.button_label,
      button_url: initialConfig.button_url,
      discord_invite: initialConfig.discord_invite || '',
      invite_label: initialConfig.invite_label || 'Join Discord',
      show_timestamp: initialConfig.show_timestamp,
    },
    null,
    2,
  )
    .split('\n')
    .map((line, i) => (i === 0 ? line : `  ${line}`))
    .join('\n');

  return `'use strict';

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');

// ---------------------------------------------------------------------------
// Configuration & Environment
// ---------------------------------------------------------------------------
const CLIENT_ID = (process.env.CLIENT_ID || '').trim();
const CLIENT_SECRET = (process.env.CLIENT_SECRET || '').trim();
const REDIRECT_URI = (process.env.REDIRECT_URI || '').trim();
const PORT = Number(process.env.SERVER_PORT || process.env.PORT || 3000);

const DISCORD_AUTHORIZE_URL = 'https://discord.com/api/oauth2/authorize';
const DISCORD_TOKEN_URL = 'https://discord.com/api/oauth2/token';
const DISCORD_ME_URL = 'https://discord.com/api/v10/users/@me';
const DISCORD_HEADLESS_URL = 'https://discord.com/api/v10/users/@me/headless-sessions';
const OAUTH_SCOPES = 'activities.write identify';

const TOKENS_FILE = path.join(__dirname, 'tokens.json');
const CONFIG_FILE = path.join(__dirname, 'config.json');
const HEARTBEAT_MS = 15 * 60 * 1000; // 15 minutes (sessions expire after 20 min)
const REFRESH_BUFFER_MS = 5 * 60 * 1000; // Refresh 5 minutes before expiry

const DEFAULT_CONFIG = ${defaultConfigJson};

// In-memory runtime tracking
const pendingStates = new Map();
const STATE_TTL_MS = 10 * 60 * 1000;
let sessionStartSec = Math.floor(Date.now() / 1000);
let refreshInFlight = null;
let pushInFlight = null;
let heartbeatTimer = null;
let runtimeState = {
  lastPushAt: null,
  lastPushStatus: 'idle',
  lastError: null,
  nextRetryAt: null,
};

// ---------------------------------------------------------------------------
// Safe JSON File Persistence
// ---------------------------------------------------------------------------
function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error(\`[Storage] Failed to read \${path.basename(filePath)}:\`, err.message);
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  const tmpPath = \`\${filePath}.tmp\`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function loadTokens() {
  return readJsonSafe(TOKENS_FILE, null);
}

function saveTokens(tokens) {
  writeJsonAtomic(TOKENS_FILE, tokens);
}

function loadConfig() {
  const saved = readJsonSafe(CONFIG_FILE, null);
  if (!saved || typeof saved !== 'object') {
    writeJsonAtomic(CONFIG_FILE, DEFAULT_CONFIG);
    return { ...DEFAULT_CONFIG };
  }
  return { ...DEFAULT_CONFIG, ...saved };
}

function saveConfig(config) {
  writeJsonAtomic(CONFIG_FILE, config);
}

// ---------------------------------------------------------------------------
// Validation & Escaping Helpers
// ---------------------------------------------------------------------------
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(raw) {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function clampString(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function normalizeDiscordInviteUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (/^[a-zA-Z0-9_-]{2,64}$/.test(trimmed)) {
    return \`https://discord.gg/\${trimmed}\`;
  }
  const candidate = /^https?:\\/\\//i.test(trimmed) ? trimmed : \`https://\${trimmed}\`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    const cleanPath = parsed.pathname.replace(/\\/+$/, '');
    if ((host === 'discord.gg' || host === 'www.discord.gg') && /^\\/[a-zA-Z0-9_-]{2,64}$/.test(cleanPath)) {
      return \`https://discord.gg\${cleanPath}\`;
    }
    if (
      (host === 'discord.com' || host === 'www.discord.com' || host === 'discordapp.com' || host === 'www.discordapp.com')
    ) {
      const m = cleanPath.match(/^\\/invite\\/([a-zA-Z0-9_-]{2,64})$/i);
      if (m) return \`https://discord.gg/\${m[1]}\`;
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeConfigInput(body, fallback) {
  const allowedTypes = [0, 2, 3, 5];
  const allowedPlatforms = ['desktop', 'android', 'ios'];
  const parsedType = Number(body.type);
  const buttonUrl = clampString(body.button_url, 512);
  const rawInvite = clampString(body.discord_invite, 256);

  return {
    name: clampString(body.name, 128) || fallback.name || 'Custom Presence',
    type: allowedTypes.includes(parsedType) ? parsedType : fallback.type || 0,
    platform: allowedPlatforms.includes(body.platform) ? body.platform : fallback.platform || 'desktop',
    details: clampString(body.details, 128),
    state: clampString(body.state, 128),
    large_image: clampString(body.large_image, 512),
    large_text: clampString(body.large_text, 128),
    button_label: clampString(body.button_label, 32),
    button_url: buttonUrl && isSafeHttpUrl(buttonUrl) ? buttonUrl : '',
    discord_invite: rawInvite ? normalizeDiscordInviteUrl(rawInvite) : '',
    invite_label: clampString(body.invite_label, 32) || 'Join Discord',
    show_timestamp: body.show_timestamp === true || body.show_timestamp === 'on' || body.show_timestamp === 'true',
  };
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function cleanupPendingStates() {
  const now = Date.now();
  for (const [k, exp] of pendingStates.entries()) {
    if (exp <= now) pendingStates.delete(k);
  }
}

function verifyEnvConfigured() {
  return Boolean(CLIENT_ID && CLIENT_SECRET && REDIRECT_URI);
}

function formatTimestamp(ms) {
  if (!ms) return 'Never';
  return new Date(ms).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

// ---------------------------------------------------------------------------
// OAuth2 Token Refresh Helper (Auto-refreshes if expired or < 5 min left)
// ---------------------------------------------------------------------------
async function refreshAccessToken(currentTokens) {
  if (!currentTokens || !currentTokens.refresh_token) {
    throw new Error('No refresh_token available. Please re-authorize with Discord.');
  }

  const body = new URLSearchParams({
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    grant_type: 'refresh_token',
    refresh_token: currentTokens.refresh_token,
  });

  const resp = await fetch(DISCORD_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(15000),
  });

  const text = await resp.text();
  let data = {};
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(\`Discord token refresh returned non-JSON (\${resp.status})\`);
  }

  if (!resp.ok || !data.access_token) {
    const reason = data.error_description || data.error || \`HTTP \${resp.status}\`;
    throw new Error(\`Token refresh failed: \${reason}\`);
  }

  const updated = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || currentTokens.refresh_token,
    expires_at: Date.now() + Number(data.expires_in || 604800) * 1000,
    scope: data.scope || currentTokens.scope || OAUTH_SCOPES,
    token_type: data.token_type || 'Bearer',
    session_token: currentTokens.session_token || null,
    user: currentTokens.user || null,
    updated_at: Date.now(),
  };

  saveTokens(updated);
  console.log(\`[OAuth2] Access token refreshed. Next expiry: \${new Date(updated.expires_at).toISOString()}\`);
  return updated;
}

async function ensureValidToken() {
  const tokens = loadTokens();
  if (!tokens || !tokens.access_token) {
    return null;
  }

  const needsRefresh =
    !tokens.expires_at || Date.now() >= Number(tokens.expires_at) - REFRESH_BUFFER_MS;

  if (!needsRefresh) {
    return tokens;
  }

  if (!refreshInFlight) {
    refreshInFlight = refreshAccessToken(tokens).finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

// ---------------------------------------------------------------------------
// Discord Headless Session / Rich Presence Updater
// ---------------------------------------------------------------------------
function buildActivityPayload(config, existingSessionToken) {
  const activity = {
    name: config.name || 'Custom Presence',
    type: Number.isInteger(config.type) ? config.type : 0,
    application_id: CLIENT_ID,
    platform: ['desktop', 'android', 'ios'].includes(config.platform) ? config.platform : 'desktop',
  };

  if (config.details) activity.details = config.details;
  if (config.state) activity.state = config.state;
  if (config.show_timestamp) {
    activity.timestamps = { start: sessionStartSec };
  }

  const assets = {};
  if (config.large_image) assets.large_image = config.large_image;
  if (config.large_text) assets.large_text = config.large_text;
  if (Object.keys(assets).length > 0) activity.assets = assets;

  const buttons = [];
  const buttonUrls = [];
  if (config.button_label && config.button_url && isSafeHttpUrl(config.button_url)) {
    buttons.push(config.button_label);
    buttonUrls.push(config.button_url);
  }
  const normalizedInvite = normalizeDiscordInviteUrl(config.discord_invite);
  if (normalizedInvite && buttons.length < 2) {
    buttons.push(clampString(config.invite_label, 32) || 'Join Discord');
    buttonUrls.push(normalizedInvite);
  }
  if (buttons.length > 0) {
    activity.buttons = buttons;
    activity.metadata = { button_urls: buttonUrls };
  }

  const payload = { activities: [activity] };
  if (existingSessionToken) {
    payload.token = existingSessionToken;
  }
  return payload;
}

async function pushPresence(reason = 'manual') {
  if (!verifyEnvConfigured()) {
    runtimeState = {
      lastPushAt: Date.now(),
      lastPushStatus: 'error',
      lastError: 'Missing CLIENT_ID, CLIENT_SECRET, or REDIRECT_URI in environment.',
      nextRetryAt: null,
    };
    return { ok: false, error: runtimeState.lastError };
  }

  if (runtimeState.nextRetryAt && Date.now() < runtimeState.nextRetryAt) {
    const waitSec = Math.ceil((runtimeState.nextRetryAt - Date.now()) / 1000);
    return { ok: false, error: \`Rate limited by Discord. Retry in \${waitSec}s.\`, rateLimited: true };
  }

  if (pushInFlight) {
    return pushInFlight;
  }

  pushInFlight = (async () => {
    try {
      let tokens = await ensureValidToken();
      if (!tokens) {
        runtimeState.lastPushStatus = 'idle';
        runtimeState.lastError = 'Not authorized with Discord yet.';
        return { ok: false, error: runtimeState.lastError };
      }

      const config = loadConfig();
      const sendRequest = async (tok, includeSessionToken) => {
        const payload = buildActivityPayload(
          config,
          includeSessionToken ? tok.session_token : null
        );
        return fetch(DISCORD_HEADLESS_URL, {
          method: 'POST',
          headers: {
            Authorization: \`Bearer \${tok.access_token}\`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15000),
        });
      };

      let resp = await sendRequest(tokens, Boolean(tokens.session_token));

      // Retry once without stale session_token if Discord rejects it
      if (resp.status === 400 && tokens.session_token) {
        console.warn('[Presence] Existing session token rejected; creating a fresh headless session.');
        resp = await sendRequest(tokens, false);
      }

      // Retry once after token refresh on 401
      if (resp.status === 401 && tokens.refresh_token) {
        console.warn('[Presence] Received 401; attempting token refresh and retry.');
        tokens = await refreshAccessToken(tokens);
        resp = await sendRequest(tokens, false);
      }

      if (resp.status === 429) {
        const retryHeader = resp.headers.get('retry-after');
        let retrySec = Number(retryHeader || 60);
        try {
          const errJson = await resp.json();
          if (errJson && Number(errJson.retry_after) > 0) {
            retrySec = Number(errJson.retry_after);
          }
        } catch {
          // Ignore JSON parse errors on 429
        }
        const safeWaitMs = Math.min(Math.max(retrySec, 5), 3600) * 1000;
        runtimeState = {
          lastPushAt: Date.now(),
          lastPushStatus: 'rate_limited',
          lastError: \`Rate limited by Discord. Backing off for \${Math.ceil(safeWaitMs / 1000)}s.\`,
          nextRetryAt: Date.now() + safeWaitMs,
        };
        console.warn(\`[Presence] (\${reason}) \${runtimeState.lastError}\`);
        return { ok: false, error: runtimeState.lastError, rateLimited: true };
      }

      const rawText = await resp.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }

      if (!resp.ok) {
        const detail = data.message || data.error_description || rawText.slice(0, 200) || \`HTTP \${resp.status}\`;
        throw new Error(\`Discord API error (\${resp.status}): \${detail}\`);
      }

      // Persist headless session token so subsequent heartbeats update the same session
      if (data.token && data.token !== tokens.session_token) {
        tokens.session_token = data.token;
        tokens.updated_at = Date.now();
        saveTokens(tokens);
      }

      runtimeState = {
        lastPushAt: Date.now(),
        lastPushStatus: 'active',
        lastError: null,
        nextRetryAt: null,
      };
      console.log(\`[Presence] (\${reason}) Rich Presence updated successfully.\`);
      return { ok: true, data };
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      runtimeState = {
        lastPushAt: Date.now(),
        lastPushStatus: 'error',
        lastError: msg,
        nextRetryAt: null,
      };
      console.error(\`[Presence] (\${reason}) Update failed:\`, msg);
      return { ok: false, error: msg };
    } finally {
      pushInFlight = null;
    }
  })();

  return pushInFlight;
}

async function fetchDiscordUser(accessToken) {
  try {
    const resp = await fetch(DISCORD_ME_URL, {
      headers: { Authorization: \`Bearer \${accessToken}\` },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) return null;
    const u = await resp.json();
    const avatarUrl = u.avatar
      ? \`https://cdn.discordapp.com/avatars/\${u.id}/\${u.avatar}.png?size=128\`
      : null;
    return {
      id: u.id,
      username: u.username,
      global_name: u.global_name || null,
      avatar_url: avatarUrl,
    };
  } catch (err) {
    console.warn('[OAuth2] Could not fetch user profile:', err.message);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Express App & Routes
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Step 1: OAuth2 Authorize Redirect
app.get('/login', (req, res) => {
  if (!verifyEnvConfigured()) {
    return res
      .status(500)
      .type('html')
      .send('<h2>Missing environment variables.</h2><p>Set CLIENT_ID, CLIENT_SECRET, and REDIRECT_URI in .env or Wispbyte startup settings.</p><p><a href="/">Back to panel</a></p>');
  }

  cleanupPendingStates();
  const state = crypto.randomBytes(24).toString('hex');
  pendingStates.set(state, Date.now() + STATE_TTL_MS);

  res.setHeader(
    'Set-Cookie',
    \`oauth_state=\${state}; Path=/callback; HttpOnly; SameSite=Lax; Max-Age=600\`
  );

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: OAUTH_SCOPES,
    state,
    prompt: 'consent',
  });

  return res.redirect(\`\${DISCORD_AUTHORIZE_URL}?\${params.toString()}\`);
});

// Step 2: OAuth2 Callback
app.get('/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query;
  const cookies = parseCookies(req.headers.cookie);
  const cookieState = cookies.oauth_state || '';

  // Clear state cookie immediately
  res.setHeader('Set-Cookie', 'oauth_state=; Path=/callback; HttpOnly; SameSite=Lax; Max-Age=0');

  if (error) {
    const msg = error_description || error;
    console.warn('[OAuth2] Authorization denied:', msg);
    return res.redirect(\`/?notice=\${encodeURIComponent(String(msg))}&type=error\`);
  }

  if (!code || typeof code !== 'string') {
    return res.redirect('/?notice=Missing+authorization+code&type=error');
  }

  // Validate single-use CSRF state
  const storedExp = typeof state === 'string' ? pendingStates.get(state) : null;
  if (storedExp) pendingStates.delete(state);

  const stateBuf = Buffer.from(String(state || ''), 'utf8');
  const cookieBuf = Buffer.from(String(cookieState || ''), 'utf8');
  const stateMatch =
    Boolean(storedExp && storedExp > Date.now()) &&
    stateBuf.length === cookieBuf.length &&
    crypto.timingSafeEqual(stateBuf, cookieBuf);

  if (!stateMatch) {
    console.warn('[OAuth2] Invalid or expired OAuth state parameter.');
    return res.redirect('/?notice=Invalid+OAuth+state.+Please+try+again.&type=error');
  }

  try {
    const body = new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
    });

    const tokenResp = await fetch(DISCORD_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(15000),
    });

    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      const reason = tokenData.error_description || tokenData.error || \`HTTP \${tokenResp.status}\`;
      throw new Error(reason);
    }

    const user = await fetchDiscordUser(tokenData.access_token);
    const saved = {
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token || null,
      expires_at: Date.now() + Number(tokenData.expires_in || 604800) * 1000,
      scope: tokenData.scope || OAUTH_SCOPES,
      token_type: tokenData.token_type || 'Bearer',
      session_token: null,
      user,
      updated_at: Date.now(),
    };
    saveTokens(saved);

    sessionStartSec = Math.floor(Date.now() / 1000);
    const pushResult = await pushPresence('oauth-callback');

    if (pushResult.ok) {
      return res.redirect('/?notice=Authorized+and+Rich+Presence+activated.&type=success');
    }
    return res.redirect(
      \`/?notice=\${encodeURIComponent('Authorized, but initial push failed: ' + pushResult.error)}&type=error\`
    );
  } catch (err) {
    console.error('[OAuth2] Callback exchange error:', err.message);
    return res.redirect(\`/?notice=\${encodeURIComponent('OAuth error: ' + err.message)}&type=error\`);
  }
});

// Update config.json and immediately push Rich Presence
app.post('/update', async (req, res) => {
  try {
    const current = loadConfig();
    const updated = sanitizeConfigInput(req.body || {}, current);
    saveConfig(updated);

    const pushResult = await pushPresence('panel-update');
    if (req.is('application/json')) {
      return res.json({ ok: pushResult.ok, config: updated, error: pushResult.error || null });
    }

    if (pushResult.ok) {
      return res.redirect('/?notice=Config+saved+and+presence+updated.&type=success');
    }
    return res.redirect(
      \`/?notice=\${encodeURIComponent('Config saved. Presence status: ' + (pushResult.error || 'Pending auth'))}&type=error\`
    );
  } catch (err) {
    console.error('[Panel] Update error:', err.message);
    return res.redirect(\`/?notice=\${encodeURIComponent('Save failed: ' + err.message)}&type=error\`);
  }
});

// Manual heartbeat refresh
app.post('/refresh', async (_req, res) => {
  const pushResult = await pushPresence('manual-refresh');
  if (pushResult.ok) {
    return res.redirect('/?notice=Presence+refreshed+with+Discord.&type=success');
  }
  return res.redirect(
    \`/?notice=\${encodeURIComponent('Refresh failed: ' + (pushResult.error || 'Unknown error'))}&type=error\`
  );
});

// Clear local tokens
app.post('/disconnect', (_req, res) => {
  try {
    if (fs.existsSync(TOKENS_FILE)) fs.unlinkSync(TOKENS_FILE);
    runtimeState = { lastPushAt: null, lastPushStatus: 'idle', lastError: null, nextRetryAt: null };
    return res.redirect('/?notice=Disconnected+and+cleared+tokens.json.&type=success');
  } catch (err) {
    return res.redirect(\`/?notice=\${encodeURIComponent('Disconnect failed: ' + err.message)}&type=error\`);
  }
});

// JSON health endpoint for uptime checks
app.get('/health', (_req, res) => {
  const tokens = loadTokens();
  res.json({
    ok: true,
    configured: verifyEnvConfigured(),
    authorized: Boolean(tokens && tokens.access_token),
    expires_at: tokens ? tokens.expires_at : null,
    last_push_at: runtimeState.lastPushAt,
    status: runtimeState.lastPushStatus,
  });
});

// Mobile-friendly dark-mode control panel
app.get('/', (req, res) => {
  const config = loadConfig();
  const tokens = loadTokens();
  const isAuthorized = Boolean(tokens && tokens.access_token);
  const envOk = verifyEnvConfigured();
  const notice = typeof req.query.notice === 'string' ? req.query.notice.slice(0, 240) : '';
  const noticeType = req.query.type === 'error' ? 'error' : 'success';

  const statusText = !envOk
    ? 'Missing env config'
    : !isAuthorized
      ? 'Not connected'
      : runtimeState.lastPushStatus === 'active'
        ? 'Active'
        : runtimeState.lastPushStatus === 'rate_limited'
          ? 'Rate limited'
          : runtimeState.lastPushStatus === 'error'
            ? 'Push error'
            : 'Authorized';

  const statusColor =
    statusText === 'Active'
      ? '#4ade80'
      : statusText === 'Rate limited'
        ? '#fbbf24'
        : statusText === 'Missing env config' || statusText === 'Push error'
          ? '#f87171'
          : '#9ca3af';

  const displayName =
    tokens && tokens.user ? tokens.user.global_name || tokens.user.username : 'Not signed in';

  const html = \`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Discord Presence Control Panel</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0e1015;
      --surface: #151821;
      --input: #0b0d12;
      --border: #242938;
      --text: #f1f3f8;
      --muted: #98a2b8;
      --accent: #5865f2;
      --accent-hover: #4752c4;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px 16px 48px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .wrap { max-width: 680px; margin: 0 auto; }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 18px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 20px;
      flex-wrap: wrap;
    }
    h1 { font-size: 20px; margin: 0; font-weight: 600; letter-spacing: -0.01em; }
    .sub { color: var(--muted); font-size: 13px; margin: 4px 0 0; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 16px;
    }
    .notice {
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 14px;
      margin-bottom: 16px;
      border: 1px solid var(--border);
      background: #1a2232;
    }
    .notice.error { border-color: #7f1d1d; background: #261417; color: #fecaca; }
    .notice.success { border-color: #14532d; background: #102418; color: #bbf7d0; }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 14px;
      margin-bottom: 18px;
    }
    .meta-label { font-size: 12px; color: var(--muted); margin-bottom: 2px; }
    .meta-val { font-size: 14px; font-weight: 500; word-break: break-word; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 10px 18px;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 600;
      text-decoration: none;
      border: 1px solid transparent;
      cursor: pointer;
    }
    .btn-primary { background: var(--accent); color: #fff; }
    .btn-primary:hover { background: var(--accent-hover); }
    .btn-secondary { background: transparent; color: var(--text); border-color: var(--border); }
    .btn-secondary:hover { background: #1f2432; }
    .btn-danger { background: transparent; color: #fca5a5; border-color: #5a2228; }
    form.fields { display: grid; gap: 14px; }
    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    @media (max-width: 560px) { .row-2 { grid-template-columns: 1fr; } }
    label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
    input[type="text"], input[type="url"], select {
      width: 100%;
      min-height: 44px;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--input);
      color: var(--text);
      font-size: 15px;
    }
    input:focus, select:focus { outline: 2px solid var(--accent); border-color: transparent; }
    .check-row { display: flex; align-items: center; gap: 10px; font-size: 14px; color: var(--text); }
    .check-row input { width: 18px; height: 18px; accent-color: var(--accent); }
    .footer-note { font-size: 12px; color: var(--muted); margin-top: 8px; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #c7d2fe; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Discord Presence Panel</h1>
        <p class="sub">Official OAuth2 headless sessions &middot; 15-minute heartbeat</p>
      </div>
      <a class="btn btn-primary" href="/login">Authorize with Discord</a>
    </header>

    \${notice ? \`<div class="notice \${noticeType}">\${escapeHtml(notice)}</div>\` : ''}

    <section class="card">
      <div class="meta-grid">
        <div>
          <div class="meta-label">Status</div>
          <div class="meta-val" style="color: \${statusColor}">\${escapeHtml(statusText)}</div>
        </div>
        <div>
          <div class="meta-label">Account</div>
          <div class="meta-val">\${escapeHtml(displayName)}</div>
        </div>
        <div>
          <div class="meta-label">Token expires</div>
          <div class="meta-val">\${escapeHtml(tokens ? formatTimestamp(tokens.expires_at) : '—')}</div>
        </div>
        <div>
          <div class="meta-label">Last push</div>
          <div class="meta-val">\${escapeHtml(formatTimestamp(runtimeState.lastPushAt))}</div>
        </div>
      </div>

      \${runtimeState.lastError ? \`<p class="footer-note" style="color:#fca5a5;margin:0 0 14px;">\${escapeHtml(runtimeState.lastError)}</p>\` : ''}

      <div class="actions">
        \${isAuthorized ? \`
          <form method="POST" action="/refresh" style="margin:0;">
            <button type="submit" class="btn btn-secondary">Push Now</button>
          </form>
          <form method="POST" action="/disconnect" style="margin:0;">
            <button type="submit" class="btn btn-danger">Disconnect</button>
          </form>
        \` : \`
          <p class="footer-note" style="margin:0;">Authorize once via Discord OAuth2 to store tokens in <code>tokens.json</code> and start automatic refreshes.</p>
        \`}
      </div>
    </section>

    <section class="card">
      <h2 style="font-size:16px;margin:0 0 14px;">Rich Presence Fields</h2>
      <form class="fields" method="POST" action="/update">
        <div class="row-2">
          <div>
            <label for="name">Activity name</label>
            <input id="name" name="name" type="text" maxlength="128" value="\${escapeHtml(config.name)}" required />
          </div>
          <div>
            <label for="type">Activity type</label>
            <select id="type" name="type">
              <option value="0" \${config.type === 0 ? 'selected' : ''}>Playing</option>
              <option value="2" \${config.type === 2 ? 'selected' : ''}>Listening to</option>
              <option value="3" \${config.type === 3 ? 'selected' : ''}>Watching</option>
              <option value="5" \${config.type === 5 ? 'selected' : ''}>Competing in</option>
            </select>
          </div>
        </div>

        <div>
          <label for="details">Details (top line)</label>
          <input id="details" name="details" type="text" maxlength="128" value="\${escapeHtml(config.details)}" placeholder="Working on something cool" />
        </div>

        <div>
          <label for="state">State (second line)</label>
          <input id="state" name="state" type="text" maxlength="128" value="\${escapeHtml(config.state)}" placeholder="Hosted on Wispbyte" />
        </div>

        <div class="row-2">
          <div>
            <label for="large_image">Large image key or HTTPS URL</label>
            <input id="large_image" name="large_image" type="text" maxlength="512" value="\${escapeHtml(config.large_image)}" placeholder="my_asset_key" />
          </div>
          <div>
            <label for="large_text">Large image hover text</label>
            <input id="large_text" name="large_text" type="text" maxlength="128" value="\${escapeHtml(config.large_text)}" placeholder="Optional tooltip" />
          </div>
        </div>

        <div class="row-2">
          <div>
            <label for="button_label">Button label</label>
            <input id="button_label" name="button_label" type="text" maxlength="32" value="\${escapeHtml(config.button_label)}" placeholder="View Website" />
          </div>
          <div>
            <label for="button_url">Button URL (https://)</label>
            <input id="button_url" name="button_url" type="url" maxlength="512" value="\${escapeHtml(config.button_url)}" placeholder="https://example.com" />
          </div>
        </div>

        <div class="row-2">
          <div>
            <label for="discord_invite">Discord invite link</label>
            <input id="discord_invite" name="discord_invite" type="text" maxlength="256" value="\${escapeHtml(config.discord_invite)}" placeholder="discord.gg/yourserver" />
          </div>
          <div>
            <label for="invite_label">Invite button label</label>
            <input id="invite_label" name="invite_label" type="text" maxlength="32" value="\${escapeHtml(config.invite_label || 'Join Discord')}" placeholder="Join Discord" />
          </div>
        </div>

        <label class="check-row" for="show_timestamp">
          <input id="show_timestamp" name="show_timestamp" type="checkbox" \${config.show_timestamp ? 'checked' : ''} />
          Show elapsed session timer
        </label>

        <div>
          <button type="submit" class="btn btn-primary" style="width:100%;">Save &amp; Push Presence</button>
        </div>
      </form>
      <p class="footer-note">Saved to <code>config.json</code>. Redirect URI: <code>\${escapeHtml(REDIRECT_URI || 'Not set')}</code></p>
    </section>
  </div>
</body>
</html>\`;

  res.status(200).type('html').send(html);
});

// ---------------------------------------------------------------------------
// Startup, Heartbeat & Graceful Process Handling
// ---------------------------------------------------------------------------
app.listen(PORT, '0.0.0.0', () => {
  console.log(\`[Server] Listening on http://0.0.0.0:\${PORT}\`);
  if (!verifyEnvConfigured()) {
    console.warn('[Server] Missing CLIENT_ID, CLIENT_SECRET, or REDIRECT_URI. Configure .env or Wispbyte env vars.');
  }

  // Ensure config.json exists on first boot
  loadConfig();

  // Trigger an initial update on boot if tokens.json already exists
  if (loadTokens()) {
    pushPresence('startup').catch((err) => {
      console.error('[Startup] Presence push error:', err.message);
    });
  }

  // Keep headless session alive every 15 minutes (Discord expires sessions after 20 min)
  heartbeatTimer = setInterval(() => {
    if (loadTokens()) {
      pushPresence('heartbeat').catch((err) => {
        console.error('[Heartbeat] Unexpected error:', err.message);
      });
    }
  }, HEARTBEAT_MS);
});

// Keep container alive on unexpected promise rejections
process.on('unhandledRejection', (reason) => {
  console.error('[Process] Unhandled rejection:', reason);
});

function shutdown(signal) {
  console.log(\`[Process] Received \${signal}. Shutting down cleanly.\`);
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
`;
}
