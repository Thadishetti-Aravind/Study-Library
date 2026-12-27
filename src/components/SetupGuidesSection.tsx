import { useEffect, useState } from 'react';
import { Copy, Check, Laptop, Smartphone, ShieldCheck, Cloud, LifeBuoy } from 'lucide-react';

interface SetupGuidesSectionProps {
  oauthClientId?: string;
}

export function SetupGuidesSection({ oauthClientId }: SetupGuidesSectionProps) {
  const [networkInfo, setNetworkInfo] = useState<{ port: number; localIps: string[] } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setNetworkInfo(data);
      })
      .catch(() => {
        // Silent fallback if unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard blocked in some embedded contexts
    }
  };

  const port = networkInfo?.port ?? 3000;
  const primaryIp = networkInfo?.localIps?.[0];

  return (
    <div className="space-y-8">
      {/* Privacy & Storage Guarantee */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">Storage and privacy model</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Every uploaded file goes straight from your browser to a dedicated{' '}
              <strong className="font-semibold text-slate-900">Study Library</strong> folder inside
              your personal Google Drive. No permanent copies are written to your laptop, phone,
              local database, or server disk.
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
          <div>
            <p className="text-xs font-semibold text-slate-900">Single limited permission</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Requests <code className="font-mono text-[11px] text-blue-700">drive.file</code> only,
              so Study Library can access files it creates without reading your private Drive files.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-900">In-memory session tokens</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Access tokens stay strictly in browser memory during your visit and are cleared on
              sign-out or tab refresh.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-900">Safe Trash-first deletion</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Deleting inside Study Library asks for confirmation and moves items to Google Drive
              Trash so you can restore them anytime.
            </p>
          </div>
        </div>
      </section>

      {/* Mobile Hotspot & Laptop Guide */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
            <Smartphone className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold text-slate-900">
              Access from laptop and mobile phone
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Connect both devices with the same Google account so both show your exact same Google
              Drive library.
            </p>

            <ol className="mt-4 space-y-2.5 text-sm text-slate-700">
              <li>
                <span className="font-semibold text-slate-900">1. Start on Windows:</span> Double-click{' '}
                <code className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
                  start-study-library.bat
                </code>{' '}
                in the project folder (or run{' '}
                <code className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
                  npm run dev
                </code>
                ).
              </li>
              <li>
                <span className="font-semibold text-slate-900">2. Share network:</span> Turn on your
                laptop&apos;s Mobile Hotspot (or connect both devices to the same Wi-Fi).
              </li>
              <li>
                <span className="font-semibold text-slate-900">3. Open on your phone:</span> Visit
                your laptop&apos;s local address in Chrome, Edge, or Safari:
                {primaryIp ? (
                  <span className="mt-2 flex flex-wrap items-center gap-2">
                    <code className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-blue-800 tabular-nums">
                      http://{primaryIp}:{port}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(`http://${primaryIp}:${port}`, 'lan')}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                    >
                      {copiedKey === 'lan' ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </span>
                ) : (
                  <span className="ml-1 font-mono text-xs text-slate-600">
                    http://&lt;your-laptop-ip&gt;:{port}
                  </span>
                )}
              </li>
              <li>
                <span className="font-semibold text-slate-900">4. Sign in with Google:</span> Note
                that Google OAuth on non-localhost IPs requires HTTPS when deployed to a public host
                or adding the origin in Google Cloud Console. For instant phone access without extra
                setup, open the deployed HTTPS app link directly on your phone.
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* Google Cloud Setup */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
            <Cloud className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold text-slate-900">
              Google Cloud &amp; OAuth Client ID setup
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              This hosted copy is already wired for Google Drive. Follow these steps if you run your
              own self-hosted copy from the project README:
            </p>
            <ol className="mt-4 space-y-2 text-sm text-slate-700">
              <li>1. Create a project in Google Cloud Console and enable the Google Drive API.</li>
              <li>
                2. Configure the OAuth consent screen with the single scope{' '}
                <code className="font-mono text-xs text-blue-700">
                  https://www.googleapis.com/auth/drive.file
                </code>
                .
              </li>
              <li>
                3. Create a Web Application OAuth Client ID and add your app origin under Authorized
                JavaScript origins (for example,{' '}
                <code className="font-mono text-xs text-slate-800">http://localhost:3000</code>).
              </li>
              <li>
                4. Update <code className="font-mono text-xs text-slate-800">firebase-applet-config.json</code>{' '}
                with your Firebase project credentials and OAuth Client ID (full guide in{' '}
                <code className="font-mono text-xs text-slate-800">README.md</code>).
              </li>
            </ol>
            {oauthClientId && (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                <Laptop className="h-4 w-4 text-slate-400 shrink-0" />
                <span>Active OAuth Client ID:</span>
                <code className="truncate font-mono text-[11px] text-slate-900 max-w-xs">
                  {oauthClientId}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(oauthClientId, 'client')}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-100/70"
                >
                  {copiedKey === 'client' ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Troubleshooting */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
            <LifeBuoy className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">Troubleshooting</h3>
            <dl className="mt-3 space-y-3 text-sm">
              <div>
                <dt className="font-semibold text-slate-900">Pop-up blocked during Google sign-in</dt>
                <dd className="mt-0.5 text-slate-600">
                  Allow pop-ups for this site in your browser address bar, then click Sign in with
                  Google again.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900">Moodle URL import says sign-in required</dt>
                <dd className="mt-0.5 text-slate-600">
                  Most college Moodle portals protect links behind your student login session. Open
                  the document in Moodle, download it once, then upload it directly in Study Library
                  to preserve a permanent copy in Google Drive.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-slate-900">DOCX / PPTX embedded preview is blank</dt>
                <dd className="mt-0.5 text-slate-600">
                  Some browsers block third-party Google Drive preview cookies inside embedded
                  frames. Use the Open in Google Drive button or Download button in the preview bar.
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>
    </div>
  );
}
