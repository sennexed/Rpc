import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { AuthStatus, PresenceConfig } from '../lib/types.ts';
import { buildDiscordActivityPayload } from '../lib/wispbyteBundle.ts';

const PAYLOAD_DOCS = [
  {
    field: 'activities[].application_id',
    type: 'snowflake',
    required: 'Yes',
    note: 'Your Discord Application Client ID from the Developer Portal.',
  },
  {
    field: 'activities[].platform',
    type: 'string',
    required: 'Yes',
    note: 'Must be desktop, android, or ios.',
  },
  {
    field: 'activities[].type',
    type: 'integer',
    required: 'Yes',
    note: '0 Playing, 2 Listening, 3 Watching, or 5 Competing.',
  },
  {
    field: 'activities[].details',
    type: 'string',
    required: 'No',
    note: 'Top line under the activity title (max 128 chars).',
  },
  {
    field: 'activities[].state',
    type: 'string',
    required: 'No',
    note: 'Second line showing status or context (max 128 chars).',
  },
  {
    field: 'activities[].assets.large_image',
    type: 'string',
    required: 'No',
    note: 'Uploaded art asset key or an external HTTPS image URL.',
  },
  {
    field: 'activities[].buttons / metadata.button_urls',
    type: 'string[]',
    required: 'No',
    note: 'Up to 2 buttons (custom link and/or Discord invite URL) paired with labels.',
  },
  {
    field: 'token',
    type: 'string',
    required: 'No',
    note: 'Returned by Discord on the first push; reused to refresh the same session.',
  },
];

export function PayloadInspectorView({
  config,
  authStatus,
}: {
  config: PresenceConfig;
  authStatus: AuthStatus | null;
}) {
  const [copied, setCopied] = useState(false);

  const jsonPayload = useMemo(() => {
    const sampleTimestamp = Math.floor(Date.now() / 1000) - 142;
    const obj = buildDiscordActivityPayload(
      config,
      'YOUR_DISCORD_CLIENT_ID',
      sampleTimestamp,
      authStatus?.has_session_token ? 'existing_headless_session_token' : undefined,
    );
    return JSON.stringify(obj, null, 2);
  }, [config, authStatus?.has_session_token]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonPayload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#242938] pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-xl font-semibold text-[#f1f3f8]">Headless Session API Payload</h2>
          <p className="mt-1 text-sm text-[#98a2b8]">
            Exact JSON body sent to{' '}
            <span className="font-mono text-[#c7d2fe]">
              POST https://discord.com/api/v10/users/@me/headless-sessions
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-[#2f3649] bg-[#1b1f2b] px-4 py-2 text-xs font-semibold text-[#f1f3f8] transition-colors hover:bg-[#242938] whitespace-nowrap"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#6ee7b7]" aria-hidden="true" />
              <span>Copied JSON</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy JSON</span>
            </>
          )}
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#242938] bg-[#111319]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#242938] bg-[#151821] px-4 py-2.5 text-xs text-[#98a2b8]">
          <span className="font-mono font-semibold text-[#6ee7b7]">POST</span>
          <span className="font-mono text-[#d4d9e6]">/api/v10/users/@me/headless-sessions</span>
          <span aria-hidden="true">·</span>
          <span>Scope: activities.write</span>
          <span aria-hidden="true">·</span>
          <span>Authorization: Bearer &lt;access_token&gt;</span>
        </div>
        <pre className="overflow-x-auto p-5 font-mono text-xs leading-relaxed text-[#d4d9e6]">
          <code>{jsonPayload}</code>
        </pre>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#242938] bg-[#151821]">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#242938] text-xs font-medium text-[#98a2b8]">
              <th className="px-4 py-3">Field</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Required</th>
              <th className="px-4 py-3">Description</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#242938] text-xs">
            {PAYLOAD_DOCS.map((row) => (
              <tr key={row.field} className="hover:bg-[#1a1e2a]">
                <td className="px-4 py-3 font-mono text-[#c7d2fe] whitespace-nowrap">{row.field}</td>
                <td className="px-4 py-3 font-mono text-[#98a2b8] whitespace-nowrap">{row.type}</td>
                <td className="px-4 py-3 text-[#d4d9e6] whitespace-nowrap">{row.required}</td>
                <td className="px-4 py-3 text-[#98a2b8]">{row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
