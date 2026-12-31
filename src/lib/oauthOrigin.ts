export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export function isSafeDisplayUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const ALLOWED_INVITE_HOSTS = new Set([
  'discord.gg',
  'www.discord.gg',
  'discord.com',
  'www.discord.com',
  'discordapp.com',
  'www.discordapp.com',
]);

export function normalizeDiscordInviteUrl(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Accept bare custom invite codes like "myserver" or "abc-123"
  if (/^[a-zA-Z0-9_-]{2,64}$/.test(trimmed)) {
    return `https://discord.gg/${trimmed}`;
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_INVITE_HOSTS.has(host)) return null;

    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (host.endsWith('discord.gg')) {
      const code = cleanPath.replace(/^\/+/, '');
      if (!/^[a-zA-Z0-9_-]{2,64}$/.test(code)) return null;
      return `https://discord.gg/${code}`;
    }

    const match = cleanPath.match(/^\/invite\/([a-zA-Z0-9_-]{2,64})$/i);
    if (!match) return null;
    return `https://discord.gg/${match[1]}`;
  } catch {
    return null;
  }
}
