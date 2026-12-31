import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import type { AuthStatus } from '../lib/types.ts';

function CopyBlock({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="mt-2.5 flex items-center justify-between gap-3 rounded-lg border border-[#242938] bg-[#0e1015] px-3.5 py-2.5">
      <div className="min-w-0">
        {label && <p className="mb-0.5 text-[11px] text-[#7c879f]">{label}</p>}
        <code className="block overflow-x-auto font-mono text-xs text-[#c7d2fe] whitespace-nowrap">
          {value}
        </code>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-md border border-[#2f3649] bg-[#1b1f2b] px-2.5 py-1 text-xs font-medium text-[#f1f3f8] transition-colors hover:bg-[#242938] whitespace-nowrap"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-[#6ee7b7]" aria-hidden="true" />
            <span>Copied</span>
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Copy</span>
          </>
        )}
      </button>
    </div>
  );
}

export function SetupGuideView({ authStatus }: { authStatus: AuthStatus | null }) {
  const liveCallbackUrl =
    authStatus?.callback_url || `${window.location.origin}/auth/callback`;

  return (
    <div className="max-w-3xl space-y-8">
      <div className="border-b border-[#242938] pb-5">
        <h2 className="text-xl font-semibold text-[#f1f3f8]">
          Discord Developer Portal &amp; Wispbyte Setup
        </h2>
        <p className="mt-1 text-sm text-[#98a2b8]">
          Deploy once on Wispbyte using Discord&apos;s official OAuth2 flow with the{' '}
          <span className="font-mono text-[#c7d2fe]">activities.write</span> scope — no personal
          user token or self-bot required.
        </p>
      </div>

      <ol className="space-y-6">
        <li className="border-b border-[#242938] pb-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-[#f1f3f8]">
                01. Create your Discord application
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#98a2b8]">
                Open the Discord Developer Portal, click New Application, and name it whatever you
                want displayed on your profile (for example, Visual Studio Code or your project
                name). Copy the Client ID and Client Secret from OAuth2 settings.
              </p>
            </div>
            <a
              href="https://discord.com/developers/applications"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#2f3649] px-3 py-1.5 text-xs font-medium text-[#f1f3f8] transition-colors hover:bg-[#1b1f2b] whitespace-nowrap"
            >
              <span>Portal</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
          <p className="mt-3 text-xs text-[#7c879f]">
            Optional: Upload images under Rich Presence &rarr; Art Assets and reference the exact
            asset key in the Large image field.
          </p>
        </li>

        <li className="border-b border-[#242938] pb-6">
          <h3 className="text-base font-semibold text-[#f1f3f8]">
            02. Register OAuth2 Redirect URIs
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-[#98a2b8]">
            In OAuth2 &rarr; General &rarr; Redirects, add the exact callback URL for your Wispbyte
            server. It must match your <span className="font-mono text-[#c7d2fe]">REDIRECT_URI</span>{' '}
            environment variable character for character, including scheme and port.
          </p>
          <CopyBlock
            label="Wispbyte production Redirect URI (replace with your assigned host and port)"
            value="http://YOUR_WISPBYTE_HOST:YOUR_PORT/callback"
          />
          <CopyBlock
            label="This live preview Redirect URI (if testing OAuth inside this app)"
            value={liveCallbackUrl}
          />
        </li>

        <li className="border-b border-[#242938] pb-6">
          <h3 className="text-base font-semibold text-[#f1f3f8]">
            03. Configure Wispbyte environment variables
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-[#98a2b8]">
            In your Wispbyte panel, upload <span className="font-mono text-[#c7d2fe]">package.json</span>{' '}
            and <span className="font-mono text-[#c7d2fe]">index.js</span> from the Wispbyte Files
            tab, then create a <span className="font-mono text-[#c7d2fe]">.env</span> file in the
            same root folder (or enter these in the Startup tab).
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-[#242938] bg-[#0e1015] p-4 font-mono text-xs leading-relaxed text-[#d4d9e6]">
            {`CLIENT_ID=your_discord_application_client_id
CLIENT_SECRET=your_discord_application_client_secret
REDIRECT_URI=http://node1.wispbyte.com:25565/callback
PORT=25565`}
          </pre>
          <p className="mt-2.5 text-xs text-[#98a2b8]">
            Pterodactyl-based hosts automatically inject{' '}
            <span className="font-mono text-[#c7d2fe]">SERVER_PORT</span>. The generated server
            checks <span className="font-mono text-[#c7d2fe]">SERVER_PORT || PORT || 3000</span>{' '}
            automatically.
          </p>
        </li>

        <li className="border-b border-[#242938] pb-6">
          <h3 className="text-base font-semibold text-[#f1f3f8]">
            04. Install dependencies &amp; start on Wispbyte
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-[#98a2b8]">
            Ensure the Node.js egg is set to Node 18 or newer (required for native{' '}
            <span className="font-mono text-[#c7d2fe]">fetch</span> and{' '}
            <span className="font-mono text-[#c7d2fe]">AbortSignal.timeout</span>). Wispbyte runs{' '}
            <span className="font-mono text-[#c7d2fe]">npm install</span> and{' '}
            <span className="font-mono text-[#c7d2fe]">node index.js</span> on startup.
          </p>
          <CopyBlock label="Startup command" value="node index.js" />
        </li>

        <li>
          <h3 className="text-base font-semibold text-[#f1f3f8]">
            05. Authorize once from your mobile browser
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-[#98a2b8]">
            Open <span className="font-mono text-[#c7d2fe]">http://YOUR_WISPBYTE_HOST:YOUR_PORT</span>{' '}
            on your phone or desktop and tap Authorize with Discord. Tokens are saved atomically to{' '}
            <span className="font-mono text-[#c7d2fe]">tokens.json</span>, auto-refreshed whenever
            within 5 minutes of expiration, and re-posted every 15 minutes so Discord&apos;s
            20-minute headless session never expires.
          </p>
        </li>
      </ol>
    </div>
  );
}
