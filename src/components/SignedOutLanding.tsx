import { useState } from 'react';
import { Eye, FolderTree, Globe, Loader2, ShieldCheck, X } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { SetupGuidesSection } from './SetupGuidesSection';
import studyDeskImg from '../assets/images/study_library_desk_1798363162084.jpg';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  oauthClientId?: string;
}

export function SignedOutLanding({
  onSignIn,
  isSigningIn,
  notice,
  oauthClientId,
}: SignedOutLandingProps) {
  const [showGuide, setShowGuide] = useState(false);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Clean 3-zone top bar */}
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-5 py-4 sm:px-8">
          <BrandMark />
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <button
              type="button"
              onClick={() => {
                document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 hover:underline underline-offset-4"
            >
              How it works
            </button>
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 hover:underline underline-offset-4"
            >
              Setup guide
            </button>
          </nav>
          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="whitespace-nowrap shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
          >
            {isSigningIn ? 'Connecting…' : 'Connect Drive'}
          </button>
        </div>
      </header>

      {/* Main split hero */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-12 sm:px-8 lg:py-16">
        <div className="grid items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-sm font-semibold text-blue-700">
              Personal cloud archive for college notes
            </p>
            <h1 className="mt-3 text-balance text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.1]">
              Keep every lecture, slide deck, and PDF in your Google Drive.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
              Study Library organizes your coursework into Semesters, Subjects, Units, and custom
              folders. Upload once directly to your dedicated Google Drive folder, delete the local
              copy from your laptop or phone, and preview documents inside the app anytime.
            </p>

            {notice && (
              <div
                role="alert"
                className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {notice}
              </div>
            )}

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="gsi-material-button"
              >
                <span className="gsi-material-button-content-wrapper">
                  <span className="gsi-material-button-icon" aria-hidden="true">
                    {isSigningIn ? (
                      <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
                    ) : (
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        className="block h-5 w-5"
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                    )}
                  </span>
                  <span>{isSigningIn ? 'Signing in with Google…' : 'Sign in with Google'}</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowGuide(true)}
                className="rounded-lg py-2 text-sm font-medium text-blue-700 transition-colors hover:underline underline-offset-4 whitespace-nowrap shrink-0 sm:px-2"
              >
                Read setup &amp; mobile guide
              </button>
            </div>

            <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-slate-500">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
              <span>
                Connects only to Google Drive using limited file permission so Study Library manages
                its own dedicated folder without reading unrelated files or storing copies locally.
              </span>
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[300px] overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-blue-50 via-white to-slate-100">
              <img
                src={studyDeskImg}
                alt="Clean minimalist student desk with pale blue binders and laptop in morning sunlight"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Clean feature strip below hero */}
        <section
          id="how-it-works"
          className="mt-14 grid gap-8 border-t border-slate-200 pt-10 md:grid-cols-3"
        >
          <div>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <Eye className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              Preview documents inside the app
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Open multi-page PDFs with zoom, page navigation, and text search, plus slide decks,
              Word files, spreadsheets, images, and text notes before downloading.
            </p>
          </div>

          <div>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <FolderTree className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              Semester, subject, and unit folders
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Mirror your syllabus structure, add any number of custom nested folders, rename files
              freely, move notes between subjects, and star favourites.
            </p>
          </div>

          <div>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <Globe className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              Save Moodle links before exams
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Import direct document links straight into Google Drive so study materials remain
              available on your laptop and phone even when college portals go down.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs text-slate-500 sm:px-8">
          <span>Study Library — Direct Google Drive academic document storage</span>
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="font-medium text-blue-700 hover:underline underline-offset-2"
          >
            Setup, mobile hotspot &amp; privacy
          </button>
        </div>
      </footer>

      {/* Setup guide modal */}
      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="setup-guide-modal-title"
        >
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#F8FAFC] shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
              <h2 id="setup-guide-modal-title" className="text-base font-semibold text-slate-900">
                Setup, Mobile Access &amp; Privacy Guide
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                aria-label="Close setup guide"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-6">
              <SetupGuidesSection oauthClientId={oauthClientId} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
