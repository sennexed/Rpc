import { useEffect, useState } from 'react';
import { ExternalLink, Gamepad2, Headphones, Monitor, Trophy, Tv } from 'lucide-react';
import {
  ACTIVITY_TYPE_LABELS,
  type ActivityType,
  type AuthStatus,
  type PresenceConfig,
} from '../lib/types.ts';
import { isSafeDisplayUrl, normalizeDiscordInviteUrl } from '../lib/oauthOrigin.ts';

const DEFAULT_AVATAR = '/src/assets/images/discord_avatar_sample_1798697002769.jpg';
const DEFAULT_COVER = '/src/assets/images/presence_cover_art_1798697003527.jpg';

function ActivityIcon({ type }: { type: ActivityType }) {
  const cls = 'h-3.5 w-3.5 shrink-0 text-[#98a2b8]';
  if (type === 2) return <Headphones className={cls} aria-hidden="true" />;
  if (type === 3) return <Tv className={cls} aria-hidden="true" />;
  if (type === 5) return <Trophy className={cls} aria-hidden="true" />;
  return <Gamepad2 className={cls} aria-hidden="true" />;
}

function formatElapsed(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

interface Props {
  config: PresenceConfig;
  authStatus: AuthStatus | null;
}

export function DiscordPresencePreview({ config, authStatus }: Props) {
  const [elapsedSec, setElapsedSec] = useState(142);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);

  useEffect(() => {
    if (!config.show_timestamp) return;
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [config.show_timestamp]);

  const user = authStatus?.user ?? null;
  const displayName = user?.global_name || user?.username || 'dev.yatharth';
  const handle = user ? `@${user.username}` : '@dev.yatharth';
  const avatarSrc = !avatarFailed ? user?.avatar_url || DEFAULT_AVATAR : null;

  const isExternalCover = isSafeDisplayUrl(config.large_image);
  const coverSrc = !coverFailed ? (isExternalCover ? config.large_image : DEFAULT_COVER) : null;
  const showAssetKeyHint = Boolean(config.large_image.trim() && !isExternalCover);

  const hasValidButton = Boolean(
    config.button_label.trim() && isSafeDisplayUrl(config.button_url),
  );
  const normalizedInvite = normalizeDiscordInviteUrl(config.discord_invite);
  const inviteLabel = (config.invite_label || 'Join Discord').trim() || 'Join Discord';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#f1f3f8]">Live Profile Preview</h2>
        <span className="text-xs text-[#98a2b8]">
          {config.platform === 'desktop'
            ? 'Desktop'
            : config.platform === 'android'
              ? 'Android'
              : 'iOS'}
        </span>
      </div>

      {/* Simulated Discord Profile Card */}
      <div className="overflow-hidden rounded-xl border border-[#242938] bg-[#111319]">
        {/* Banner */}
        <div className="h-16 bg-gradient-to-r from-[#2c3358] via-[#1f243b] to-[#1a1f31]" />

        <div className="px-5 pb-5">
          {/* Avatar overlapping banner */}
          <div className="-mt-9 mb-3 flex items-end justify-between">
            <div className="relative h-16 w-16 overflow-hidden rounded-full border-4 border-[#111319] bg-[#1f2432]">
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-[#2b3145] text-lg font-semibold text-[#f1f3f8]">
                  {displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
            <span className="pb-1 text-xs text-[#98a2b8]">
              {authStatus?.connected ? 'Connected profile' : 'Sample preview'}
            </span>
          </div>

          <div className="mb-4">
            <p className="text-base font-semibold leading-tight text-[#f1f3f8]">{displayName}</p>
            <p className="mt-0.5 text-xs text-[#98a2b8]">{handle}</p>
          </div>

          {/* Activity Divider */}
          <div className="border-t border-[#242938] pt-4">
            <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-[#d4d9e6]">
              <ActivityIcon type={config.type} />
              <span>{ACTIVITY_TYPE_LABELS[config.type]}</span>
              <span className="truncate font-semibold text-[#f1f3f8]">
                {config.name.trim() || 'Custom Presence'}
              </span>
            </div>

            <div className="flex items-start gap-3.5">
              {/* Large Image */}
              <div
                className="relative h-[76px] w-[76px] shrink-0 overflow-hidden rounded-lg bg-[#1c202c]"
                title={config.large_text || undefined}
              >
                {coverSrc ? (
                  <img
                    src={coverSrc}
                    alt={config.large_text || config.name}
                    referrerPolicy="no-referrer"
                    onError={() => setCoverFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#23293d] to-[#141720]">
                    <Monitor className="h-7 w-7 text-[#818cf8]" aria-hidden="true" />
                  </div>
                )}
              </div>

              {/* Activity Copy */}
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="truncate text-sm font-semibold text-[#f1f3f8]">
                  {config.name.trim() || 'Custom Presence'}
                </p>
                {config.details.trim() && (
                  <p className="truncate text-xs text-[#d4d9e6]">{config.details}</p>
                )}
                {config.state.trim() && (
                  <p className="truncate text-xs text-[#98a2b8]">{config.state}</p>
                )}
                {config.show_timestamp && (
                  <p className="pt-0.5 font-mono text-xs text-[#6ee7b7] tabular-nums">
                    {formatElapsed(elapsedSec)} elapsed
                  </p>
                )}
              </div>
            </div>

            {showAssetKeyHint && (
              <p className="mt-2.5 text-xs text-[#98a2b8]">
                Asset key <span className="font-mono text-[#c7d2fe]">{config.large_image}</span>{' '}
                resolves from your Discord Developer Portal art assets when live.
              </p>
            )}

            {(hasValidButton || normalizedInvite) && (
              <div className="mt-4 space-y-2">
                {hasValidButton && (
                  <a
                    href={config.button_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#242938] px-4 py-2 text-xs font-medium text-[#f1f3f8] transition-colors hover:bg-[#2f3649]"
                  >
                    <span className="truncate">{config.button_label}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#98a2b8]" aria-hidden="true" />
                  </a>
                )}
                {normalizedInvite && (
                  <a
                    href={normalizedInvite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#5865f2] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#4752c4]"
                  >
                    <span className="truncate">{inviteLabel}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-white/80" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quiet metadata footer */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#98a2b8]">
        <span>Headless session</span>
        <span aria-hidden="true">·</span>
        <span>20 min Discord TTL</span>
        <span aria-hidden="true">·</span>
        <span>15 min auto-heartbeat</span>
      </div>
    </div>
  );
}
