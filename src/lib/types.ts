export type ActivityType = 0 | 2 | 3 | 5;

export interface PresenceConfig {
  name: string;
  type: ActivityType;
  platform: 'desktop' | 'android' | 'ios';
  details: string;
  state: string;
  large_image: string;
  large_text: string;
  button_label: string;
  button_url: string;
  discord_invite: string;
  invite_label: string;
  show_timestamp: boolean;
}

export interface DiscordUser {
  id: string;
  username: string;
  global_name: string | null;
  avatar_url: string | null;
}

export interface AuthStatus {
  configured: boolean;
  connected: boolean;
  user: DiscordUser | null;
  expires_at: number | null;
  last_push_at: number | null;
  last_push_status: 'idle' | 'active' | 'error' | 'rate_limited';
  last_error: string | null;
  heartbeat_interval_minutes: number;
  has_session_token: boolean;
  callback_url: string;
}

export interface PushResponse {
  ok: boolean;
  status: 'active' | 'error' | 'rate_limited';
  pushed_at: number;
  has_session_token: boolean;
  message: string;
  retry_after_seconds?: number;
}

export const DEFAULT_PRESENCE_CONFIG: PresenceConfig = {
  name: 'Visual Studio Code',
  type: 0,
  platform: 'desktop',
  details: 'Building Discord RPC on Wispbyte',
  state: 'OAuth2 headless session active',
  large_image: '',
  large_text: 'Node.js 24/7 Host',
  button_label: 'View Project',
  button_url: 'https://github.com',
  discord_invite: '',
  invite_label: 'Join Discord',
  show_timestamp: true,
};

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  0: 'Playing',
  2: 'Listening to',
  3: 'Watching',
  5: 'Competing in',
};
