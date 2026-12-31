import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import {
  DEFAULT_PRESENCE_CONFIG,
  type AuthStatus,
  type PresenceConfig,
  type PushResponse,
} from './lib/types.ts';
import { isTrustedOAuthOrigin } from './lib/oauthOrigin.ts';
import { ControlPanelView } from './components/ControlPanelView.tsx';
import { WispbyteFilesView } from './components/WispbyteFilesView.tsx';
import { SetupGuideView } from './components/SetupGuideView.tsx';
import { PayloadInspectorView } from './components/PayloadInspectorView.tsx';

type TabId = 'panel' | 'files' | 'guide' | 'payload';

const NAV_ITEMS: Array<{ id: TabId; label: string }> = [
  { id: 'panel', label: 'Control Panel' },
  { id: 'files', label: 'Wispbyte Files' },
  { id: 'guide', label: 'Setup Guide' },
  { id: 'payload', label: 'API Payload' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('panel');
  const [config, setConfig] = useState<PresenceConfig>(DEFAULT_PRESENCE_CONFIG);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/auth/status', { credentials: 'include' });
      if (resp.ok) {
        const data = (await resp.json()) as AuthStatus;
        setAuthStatus(data);
      }
    } catch {
      // Ignore transient network errors during poll
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      try {
        const [cfgResp, statusResp] = await Promise.all([
          fetch('/api/config', { credentials: 'include' }),
          fetch('/api/auth/status', { credentials: 'include' }),
        ]);
        if (!cancelled && cfgResp.ok) {
          const cfg = (await cfgResp.json()) as PresenceConfig;
          setConfig(cfg);
        }
        if (!cancelled && statusResp.ok) {
          const st = (await statusResp.json()) as AuthStatus;
          setAuthStatus(st);
        }
      } catch {
        // Keep defaults on error
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setNotice({
          type: 'success',
          text: 'Authorized with Discord. Initial Rich Presence pushed via headless session.',
        });
        fetchStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setNotice({
          type: 'error',
          text: String(event.data.error || 'Discord authorization failed.'),
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [fetchStatus, stopPolling]);

  const handleAuthorize = async () => {
    setNotice(null);
    if (authStatus && !authStatus.configured) {
      setActiveTab('guide');
      setNotice({
        type: 'error',
        text: 'Add DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in Settings > Secrets, or download your Wispbyte bundle to run OAuth on your server.',
      });
      return;
    }

    setConnecting(true);
    try {
      const resp = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'Could not start Discord OAuth2 flow.');
      }

      const popup = window.open(data.url, 'discord_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setConnecting(false);
        setNotice({
          type: 'error',
          text: 'Please allow popups for this site to authorize with Discord.',
        });
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        await fetchStatus();
      }, 500);
    } catch (err) {
      setConnecting(false);
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to connect to Discord.',
      });
    }
  };

  const handleLogout = async () => {
    setNotice(null);
    try {
      const resp = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (!resp.ok) throw new Error('Disconnect failed.');
      setNotice({ type: 'success', text: 'Disconnected Discord session.' });
      await fetchStatus();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to disconnect.',
      });
    }
  };

  const handleSaveConfig = async (nextConfig: PresenceConfig) => {
    setSaving(true);
    setNotice(null);
    try {
      const resp = await fetch('/api/config', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextConfig),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        config?: PresenceConfig;
        message?: string;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || data.message || 'Failed to save configuration.');
      }
      if (data.config) setConfig(data.config);
      setNotice({
        type: data.ok === false ? 'error' : 'success',
        text: data.message || 'Saved config.json.',
      });
      await fetchStatus();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePushNow = async () => {
    setPushing(true);
    setNotice(null);
    try {
      const resp = await fetch('/api/presence/push', {
        method: 'POST',
        credentials: 'include',
      });
      const data = (await resp.json().catch(() => ({}))) as PushResponse;
      setNotice({
        type: data.ok ? 'success' : 'error',
        text: data.message || (data.ok ? 'Presence refreshed.' : 'Push failed.'),
      });
      await fetchStatus();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Push failed.',
      });
    } finally {
      setPushing(false);
    }
  };

  const handleReset = () => {
    setConfig({ ...DEFAULT_PRESENCE_CONFIG });
    setNotice({
      type: 'success',
      text: 'Restored default presence fields. Click Save to persist changes.',
    });
  };

  return (
    <div className="min-h-screen bg-[#0e1015] text-[#f1f3f8]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#242938] bg-[#0e1015]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('panel')}
            className="text-lg font-bold tracking-tight text-[#f1f3f8] whitespace-nowrap shrink-0"
          >
            PresenceKit
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 md:flex"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`border-b-2 py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-[#5865f2] text-[#f1f3f8]'
                      : 'border-transparent text-[#98a2b8] hover:text-[#f1f3f8]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            {authStatus?.connected ? (
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[38px] rounded-lg border border-[#5a2228] bg-transparent px-4 py-2 text-xs font-semibold text-[#fca5a5] transition-colors hover:bg-[#261417] whitespace-nowrap shrink-0"
              >
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={handleAuthorize}
                disabled={connecting}
                className="min-h-[38px] rounded-lg bg-[#5865f2] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {connecting ? 'Connecting...' : 'Authorize Discord'}
              </button>
            )}
          </div>
        </div>

        {/* Mobile single-row scrollable navigation */}
        <nav
          aria-label="Mobile navigation"
          className="flex gap-5 overflow-x-auto border-t border-[#1d212e] px-4 md:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`border-b-2 py-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-[#5865f2] text-[#f1f3f8]'
                    : 'border-transparent text-[#98a2b8]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        {notice && (
          <div
            role="status"
            className={`mb-6 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              notice.type === 'error'
                ? 'border-[#5a2228] bg-[#211317] text-[#fecaca]'
                : 'border-[#1d4e38] bg-[#10241b] text-[#bbf7d0]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {notice.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-current opacity-70 transition-opacity hover:opacity-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-6">
            <div className="h-14 animate-pulse rounded-xl bg-[#151821]" />
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              <div className="h-[520px] animate-pulse rounded-xl bg-[#151821] lg:col-span-7" />
              <div className="h-[340px] animate-pulse rounded-xl bg-[#151821] lg:col-span-5" />
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'panel' && (
              <ControlPanelView
                config={config}
                authStatus={authStatus}
                saving={saving}
                pushing={pushing}
                onChange={setConfig}
                onSave={handleSaveConfig}
                onPushNow={handlePushNow}
                onReset={handleReset}
                onAuthorize={handleAuthorize}
                onOpenFiles={() => setActiveTab('files')}
              />
            )}
            {activeTab === 'files' && <WispbyteFilesView config={config} />}
            {activeTab === 'guide' && <SetupGuideView authStatus={authStatus} />}
            {activeTab === 'payload' && (
              <PayloadInspectorView config={config} authStatus={authStatus} />
            )}
          </>
        )}
      </main>

      <footer className="mt-12 border-t border-[#242938]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs text-[#7c879f] sm:px-6">
          <span>PresenceKit · Official Discord OAuth2 (activities.write)</span>
          <span>No user tokens or self-bots · Wispbyte Node 18+ ready</span>
        </div>
      </footer>
    </div>
  );
}
