import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import type { PresenceConfig } from '../lib/types.ts';
import {
  generateWispbyteEnvExample,
  generateWispbyteIndexJs,
  generateWispbytePackageJson,
} from '../lib/wispbyteBundle.ts';

type FileKey = 'index.js' | 'package.json' | '.env.example' | 'config.json';

interface FileDef {
  name: FileKey;
  subtitle: string;
  content: string;
  mime: string;
}

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function WispbyteFilesView({ config }: { config: PresenceConfig }) {
  const [selected, setSelected] = useState<FileKey>('index.js');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const files = useMemo<FileDef[]>(
    () => [
      {
        name: 'index.js',
        subtitle: 'CommonJS Express server, OAuth2 flow, token refresh & 15-min heartbeat',
        content: generateWispbyteIndexJs(config),
        mime: 'application/javascript;charset=utf-8',
      },
      {
        name: 'package.json',
        subtitle: 'Node 18+ CommonJS dependencies (express, dotenv)',
        content: generateWispbytePackageJson(),
        mime: 'application/json;charset=utf-8',
      },
      {
        name: '.env.example',
        subtitle: 'Environment variable template for Wispbyte startup settings',
        content: generateWispbyteEnvExample(),
        mime: 'text/plain;charset=utf-8',
      },
      {
        name: 'config.json',
        subtitle: 'Your current Rich Presence fields synced from the Control Panel',
        content: JSON.stringify(config, null, 2),
        mime: 'application/json;charset=utf-8',
      },
    ],
    [config],
  );

  const activeFile = files.find((f) => f.name === selected) ?? files[0];
  const lines = activeFile.content.split('\n');

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback ignored in restricted clipboard contexts
    }
  };

  const handleDownloadAll = () => {
    files.forEach((file, idx) => {
      window.setTimeout(() => triggerDownload(file.name, file.content, file.mime), idx * 140);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#242938] pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-xl font-semibold text-[#f1f3f8]">Wispbyte Deployment Bundle</h2>
          <p className="mt-1 text-sm text-[#98a2b8]">
            Production-ready CommonJS files with zero placeholders. Your edits from the Control
            Panel are automatically embedded as defaults.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadAll}
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#5865f2] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4752c4] whitespace-nowrap"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Download All Files
        </button>
      </div>

      {/* File Selector Segmented Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#151821] p-1.5">
        {files.map((file) => {
          const isActive = file.name === selected;
          return (
            <button
              key={file.name}
              type="button"
              onClick={() => setSelected(file.name)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3.5 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#242938] text-[#f1f3f8]'
                  : 'text-[#98a2b8] hover:bg-[#1b1f2b] hover:text-[#f1f3f8]'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{file.name}</span>
            </button>
          );
        })}
      </div>

      {/* Code Viewer */}
      <div className="overflow-hidden rounded-xl border border-[#242938] bg-[#111319]">
        <div className="flex flex-col justify-between gap-3 border-b border-[#242938] bg-[#151821] px-4 py-3 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="font-mono text-sm font-semibold text-[#f1f3f8]">{activeFile.name}</p>
            <p className="truncate text-xs text-[#98a2b8]">
              {activeFile.subtitle} · {lines.length} lines
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy(activeFile.name, activeFile.content)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2f3649] bg-[#1b1f2b] px-3 py-1.5 text-xs font-medium text-[#f1f3f8] transition-colors hover:bg-[#242938] whitespace-nowrap"
            >
              {copiedKey === activeFile.name ? (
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
            <button
              type="button"
              onClick={() =>
                triggerDownload(activeFile.name, activeFile.content, activeFile.mime)
              }
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2f3649] bg-[#1b1f2b] px-3 py-1.5 text-xs font-medium text-[#f1f3f8] transition-colors hover:bg-[#242938] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download</span>
            </button>
          </div>
        </div>

        <div className="max-h-[600px] overflow-auto p-4">
          <pre className="font-mono text-xs leading-relaxed text-[#d4d9e6] tabular-nums">
            <code>
              {lines.map((line, i) => (
                <div key={i} className="flex">
                  <span className="mr-4 inline-block w-9 shrink-0 select-none text-right text-[#4e576c]">
                    {i + 1}
                  </span>
                  <span className="whitespace-pre">{line || ' '}</span>
                </div>
              ))}
            </code>
          </pre>
        </div>
      </div>
    </div>
  );
}
