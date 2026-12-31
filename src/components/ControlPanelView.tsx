import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  DEFAULT_PRESENCE_CONFIG,
  type ActivityType,
  type AuthStatus,
  type PresenceConfig,
} from '../lib/types.ts';
import { isSafeDisplayUrl, normalizeDiscordInviteUrl } from '../lib/oauthOrigin.ts';
import { DiscordPresencePreview } from './DiscordPresencePreview.tsx';

interface Props {
  config: PresenceConfig;
  authStatus: AuthStatus | null;
  saving: boolean;
  pushing: boolean;
  onChange: (next: PresenceConfig) => void;
  onSave: (config: PresenceConfig) => Promise<void>;
  onPushNow: () => Promise<void>;
  onReset: () => void;
  onAuthorize: () => void;
  onOpenFiles: () => void;
}

function formatTime(ms: number | null | undefined): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function ControlPanelView({
  config,
  authStatus,
  saving,
  pushing,
  onChange,
  onSave,
  onPushNow,
  onReset,
  onAuthorize,
  onOpenFiles,
}: Props) {
  const [urlError, setUrlError] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const updateField = <K extends keyof PresenceConfig>(key: K, value: PresenceConfig[K]) => {
    if (key === 'button_url') {
      const strVal = String(value).trim();
      if (strVal && !isSafeDisplayUrl(strVal)) {
        setUrlError('Use an https:// or http:// URL.');
      } else {
        setUrlError(null);
      }
    }
    if (key === 'discord_invite') {
      const strVal = String(value).trim();
      if (strVal && !normalizeDiscordInviteUrl(strVal)) {
        setInviteError('Enter a valid invite code or discord.gg / discord.com/invite link.');
      } else {
        setInviteError(null);
      }
    }
    onChange({ ...config, [key]: value });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedUrl = config.button_url.trim();
    if (trimmedUrl && !isSafeDisplayUrl(trimmedUrl)) {
      setUrlError('Button URL must begin with https:// or http://.');
      return;
    }
    const trimmedInvite = (config.discord_invite || '').trim();
    if (trimmedInvite && !normalizeDiscordInviteUrl(trimmedInvite)) {
      setInviteError('Enter a valid invite code or discord.gg / discord.com/invite link.');
      return;
    }
    setUrlError(null);
    setInviteError(null);
    await onSave(config);
  };

  const normalizedInvitePreview = normalizeDiscordInviteUrl(config.discord_invite);

  const connectionLabel = !authStatus?.configured
    ? 'Ready for Wispbyte export'
    : !authStatus.connected
      ? 'Not authorized'
      : authStatus.last_push_status === 'active'
        ? 'Active'
        : authStatus.last_push_status === 'rate_limited'
          ? 'Rate limited'
          : authStatus.last_push_status === 'error'
            ? 'Push error'
            : 'Authorized';

  const statusTone =
    connectionLabel === 'Active'
      ? 'text-[#6ee7b7]'
      : connectionLabel === 'Rate limited'
        ? 'text-[#fcd34d]'
        : connectionLabel === 'Push error'
          ? 'text-[#fca5a5]'
          : 'text-[#d4d9e6]';

  return (
    <div className="space-y-8">
      {/* Status Overview Row */}
      <div className="grid grid-cols-2 gap-4 border-b border-[#242938] pb-6 md:grid-cols-4">
        <div>
          <p className="text-xs text-[#98a2b8]">Status</p>
          <p className={`mt-1 flex items-center gap-1.5 text-sm font-semibold ${statusTone}`}>
            {connectionLabel === 'Active' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : connectionLabel === 'Push error' || connectionLabel === 'Rate limited' ? (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#98a2b8]" aria-hidden="true" />
            )}
            <span className="truncate">{connectionLabel}</span>
          </p>
        </div>
        <div>
          <p className="text-xs text-[#98a2b8]">Token expiry</p>
          <p className="mt-1 font-mono text-sm font-medium text-[#f1f3f8] tabular-nums">
            {formatTime(authStatus?.expires_at)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#98a2b8]">Last heartbeat</p>
          <p className="mt-1 font-mono text-sm font-medium text-[#f1f3f8] tabular-nums">
            {formatTime(authStatus?.last_push_at)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#98a2b8]">Refresh loop</p>
          <p className="mt-1 flex items-center gap-1.5 font-mono text-sm font-medium text-[#f1f3f8] tabular-nums">
            <Clock className="h-3.5 w-3.5 text-[#98a2b8]" aria-hidden="true" />
            <span>Every {authStatus?.heartbeat_interval_minutes ?? 15} min</span>
          </p>
        </div>
      </div>

      {/* Contextual Notice when preview secrets are unset */}
      {authStatus && !authStatus.configured && (
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#242938] bg-[#151821] px-5 py-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#f1f3f8]">
              Preview mode — bundle sync enabled
            </p>
            <p className="text-xs text-[#98a2b8]">
              Every edit updates your live preview and embeds straight into your downloadable{' '}
              <span className="font-mono text-[#c7d2fe]">index.js</span>. Add{' '}
              <span className="font-mono text-[#c7d2fe]">DISCORD_CLIENT_ID</span> and{' '}
              <span className="font-mono text-[#c7d2fe]">DISCORD_CLIENT_SECRET</span> in Secrets to
              test OAuth2 right here.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenFiles}
            className="min-h-[40px] shrink-0 rounded-lg border border-[#2f3649] bg-[#1b1f2b] px-4 py-2 text-xs font-semibold text-[#f1f3f8] transition-colors hover:bg-[#242938] whitespace-nowrap"
          >
            Get Wispbyte Files
          </button>
        </div>
      )}

      {authStatus?.last_error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#5a2228] bg-[#211317] px-4 py-3 text-sm text-[#fecaca]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{authStatus.last_error}</span>
        </div>
      )}

      {/* Main 2-column Workspace */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-6 lg:col-span-7">
          <div className="rounded-xl border border-[#242938] bg-[#151821] p-5 sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#f1f3f8]">Rich Presence Fields</h2>
                <p className="mt-0.5 text-xs text-[#98a2b8]">
                  Stored locally in <span className="font-mono text-[#c7d2fe]">config.json</span>{' '}
                  and pushed via Discord headless sessions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setUrlError(null);
                  setInviteError(null);
                  onReset();
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#98a2b8] transition-colors hover:bg-[#1e2330] hover:text-[#f1f3f8] whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label htmlFor="rpc-name" className="mb-1.5 block text-xs font-medium text-[#d4d9e6]">
                    Activity name
                  </label>
                  <input
                    id="rpc-name"
                    type="text"
                    maxLength={128}
                    required
                    value={config.name}
                    onChange={(e) => updateField('name', e.target.value)}
                    placeholder="Visual Studio Code"
                    className="min-h-[44px] w-full rounded-lg border border-[#242938] bg-[#0e1015] px-3 py-2 text-sm text-[#f1f3f8] placeholder-[#646f87] focus:border-[#5865f2] focus:outline-none focus:ring-1 focus:ring-[#5865f2]"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label htmlFor="rpc-type" className="mb-1.5 block text-xs font-medium text-[#d4d9e6]">
                    Activity type
                  </label>
                  <select
                    id="rpc-type"
                    value={config.type}
                    onChange={(e) => updateField('type', Number(e.target.value) as ActivityType)}
                    className="min-h-[44px] w-full rounded-lg border border-[#242938] bg-[#0e1015] px-3 py-2 text-sm text-[#f1f3f8] focus:border-[#5865f2] focus:outline-none focus:ring-1 focus:ring-[#5865f2]"
                  >
                    <option value={0}>Playing</option>
                    <option value={2}>Listening to</option>
                    <option value={3}>Watching</option>
                    <option value={5}>Competing in</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label htmlFor="rpc-platform" className="mb-1.5 block text-xs font-medium text-[#d4d9e6]">
                    Platform
                  </label>
                  <select
                    id="rpc-platform"
                    value={config.platform}
                    onChange={(e) =>
                      updateField('platform', e.target.value as PresenceConfig['platform'])
                    }
                    className="min-h-[44px] w-full rounded-lg border border-[#242938] bg-[#0e1015] px-3 py-2 text-sm text-[#f1f3f8] focus:border-[#5865f2] focus:outline-none focus:ring-1 focus:ring-[#5865f2]"
                  >
                    <option value="desktop">Desktop</option>
                    <option value="android">Android</option>
                    <option value="ios">iOS</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="rpc-details" className="text-xs font-medium text-[#d4d9e6]">
                    Details (top line)
                  </label>
                  <span className="font-mono text-[11px] text-[#7c879f] tabular-nums">
                    {config.details.length}/128
                  </span>
                </div>
                <input
                  id="rpc-details"
                  type="text"
                  maxLength={128}
                  value={config.details}
                  onChange={(e) => updateField('details', e.target.value)}
                  placeholder="Building Discord RPC on Wispbyte"
                  className="min-h-[44px] w-full rounded-lg border border-[#242938] bg-[#0e1015] px-3 py-2 text-sm text-[#f1f3f8] placeholder-[#646f87] focus:border-[#5865f2] focus:outline-none focus:ring-1 focus:ring-[#5865f2]"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="rpc-state" className="text-xs font-medium text-[#d4d9e6]">
                    State (second line)
                  </label>
                  <span className="font-mono text-[11px] text-[#7c879f] tabular-nums">
                    {config.state.length}/128
                  </span>
                </div>
                <input
                  id="rpc-state"
                  type="text"
                  maxLength={128}
                  value={config.state}
                  onChange={(e) => updateField('state', e.target.value)}
                  placeholder="OAuth2 headless session active"
                  className="min-h-[44px] w-full rounded-lg border border-[#242938] bg-[#0e1015] px-3 py-2 text-sm text-[#f1f3f8] placeholder-[#646f87] focus:border-[#5865f2] focus:outline-none focus:ring-1 focus:ring-[#5865f2]"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                <div>
                  <label htmlFor="rpc-large-image" className="mb-1.5 block text-xs font-medium text-[#d4d9e6]">
                    Large image key or HTTPS URL
                  </label>
                  <input
                    id="rpc-large-image"
                    type="text"
                    maxLength={512}
                    value={config.large_image}
                    onChange={(e) => updateField('large_image', e.target.value)}
                    placeholder="my_art_asset_key"
                    className="min-h-[44px] w-full rounded-lg border border-[#242938] bg-[#0e1015] px-3 py-2 font-mono text-sm text-[#f1f3f8] placeholder-[#646f87] focus:border-[#5865f2] focus:outline-none focus:ring-1 focus:ring-[#5865f2]"
                  />
                </div>
                <div>
                  <label htmlFor="rpc-large-text" className="mb-1.5 block text-xs font-medium text-[#d4d9e6]">
                    Large image hover text
                  </label>
                  <input
                    id="rpc-large-text"
                    type="text"
                    maxLength={128}
                    value={config.large_text}
                    onChange={(e) => updateField('large_text', e.target.value)}
                    placeholder="Node.js 24/7 Host"
                    className="min-h-[44px] w-full rounded-lg border border-[#242938] bg-[#0e1015] px-3 py-2 text-sm text-[#f1f3f8] placeholder-[#646f87] focus:border-[#5865f2] focus:outline-none focus:ring-1 focus:ring-[#5865f2]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label htmlFor="rpc-btn-label" className="text-xs font-medium text-[#d4d9e6]">
                      Button label
                    </label>
                    <span className="font-mono text-[11px] text-[#7c879f] tabular-nums">
                      {config.button_label.length}/32
                    </span>
                  </div>
                  <input
                    id="rpc-btn-label"
                    type="text"
                    maxLength={32}
                    value={config.button_label}
                    onChange={(e) => updateField('button_label', e.target.value)}
                    placeholder="View Project"
                    className="min-h-[44px] w-full rounded-lg border border-[#242938] bg-[#0e1015] px-3 py-2 text-sm text-[#f1f3f8] placeholder-[#646f87] focus:border-[#5865f2] focus:outline-none focus:ring-1 focus:ring-[#5865f2]"
                  />
                </div>
                <div>
                  <label htmlFor="rpc-btn-url" className="mb-1.5 block text-xs font-medium text-[#d4d9e6]">
                    Button URL
                  </label>
                  <input
                    id="rpc-btn-url"
                    type="url"
                    maxLength={512}
                    value={config.button_url}
                    onChange={(e) => updateField('button_url', e.target.value)}
                    placeholder="https://github.com"
                    className="min-h-[44px] w-full rounded-lg border border-[#242938] bg-[#0e1015] px-3 py-2 text-sm text-[#f1f3f8] placeholder-[#646f87] focus:border-[#5865f2] focus:outline-none focus:ring-1 focus:ring-[#5865f2]"
                  />
                  {urlError && (
                    <p role="alert" className="mt-1 text-xs text-[#fca5a5]">
                      {urlError}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label htmlFor="rpc-invite-url" className="text-xs font-medium text-[#d4d9e6]">
                      Discord invite link
                    </label>
                    <span className="text-[11px] text-[#7c879f]">Optional button 2</span>
                  </div>
                  <input
                    id="rpc-invite-url"
                    type="text"
                    maxLength={256}
                    value={config.discord_invite}
                    onChange={(e) => updateField('discord_invite', e.target.value)}
                    placeholder="discord.gg/yourserver"
                    className="min-h-[44px] w-full rounded-lg border border-[#242938] bg-[#0e1015] px-3 py-2 font-mono text-sm text-[#f1f3f8] placeholder-[#646f87] focus:border-[#5865f2] focus:outline-none focus:ring-1 focus:ring-[#5865f2]"
                  />
                  {inviteError ? (
                    <p role="alert" className="mt-1 text-xs text-[#fca5a5]">
                      {inviteError}
                    </p>
                  ) : normalizedInvitePreview ? (
                    <p className="mt-1 text-xs text-[#98a2b8]">
                      Resolves to{' '}
                      <span className="font-mono text-[#c7d2fe]">{normalizedInvitePreview}</span>
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-[#7c879f]">
                      Accepts a code, <span className="font-mono">discord.gg/…</span>, or{' '}
                      <span className="font-mono">discord.com/invite/…</span>
                    </p>
                  )}
                </div>
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label htmlFor="rpc-invite-label" className="text-xs font-medium text-[#d4d9e6]">
                      Invite button label
                    </label>
                    <span className="font-mono text-[11px] text-[#7c879f] tabular-nums">
                      {(config.invite_label || '').length}/32
                    </span>
                  </div>
                  <input
                    id="rpc-invite-label"
                    type="text"
                    maxLength={32}
                    value={config.invite_label}
                    onChange={(e) => updateField('invite_label', e.target.value)}
                    placeholder="Join Discord"
                    className="min-h-[44px] w-full rounded-lg border border-[#242938] bg-[#0e1015] px-3 py-2 text-sm text-[#f1f3f8] placeholder-[#646f87] focus:border-[#5865f2] focus:outline-none focus:ring-1 focus:ring-[#5865f2]"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-[#242938] pt-4">
                <div>
                  <span className="block text-sm font-medium text-[#f1f3f8]">
                    Elapsed session timer
                  </span>
                  <span className="block text-xs text-[#98a2b8]">
                    Displays running session duration beneath your state text.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={config.show_timestamp}
                  onChange={(e) => updateField('show_timestamp', e.target.checked)}
                  className="h-5 w-5 rounded border-[#242938] bg-[#0e1015] accent-[#5865f2]"
                />
              </label>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                type="submit"
                disabled={saving || Boolean(urlError) || Boolean(inviteError)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#5865f2] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#4752c4] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>
                  {saving
                    ? 'Saving...'
                    : authStatus?.connected
                      ? 'Save & Push Presence'
                      : 'Save & Sync to Bundle'}
                </span>
              </button>

              {authStatus?.connected ? (
                <button
                  type="button"
                  disabled={pushing}
                  onClick={onPushNow}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#2f3649] bg-[#1b1f2b] px-5 py-2.5 text-sm font-semibold text-[#f1f3f8] transition-colors hover:bg-[#242938] disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`h-4 w-4 ${pushing ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{pushing ? 'Pushing...' : 'Push Now'}</span>
                </button>
              ) : authStatus?.configured ? (
                <button
                  type="button"
                  onClick={onAuthorize}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#2f3649] bg-[#1b1f2b] px-5 py-2.5 text-sm font-semibold text-[#f1f3f8] transition-colors hover:bg-[#242938] whitespace-nowrap"
                >
                  <span>Authorize with Discord</span>
                </button>
              ) : null}
            </div>
          </div>
        </form>

        {/* Preview Column */}
        <aside className="lg:sticky lg:top-24 lg:col-span-5">
          <DiscordPresencePreview config={config} authStatus={authStatus} />
        </aside>
      </div>
    </div>
  );
}

export { DEFAULT_PRESENCE_CONFIG };
