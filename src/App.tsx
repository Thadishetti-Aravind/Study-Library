import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import {
  clearAccessToken,
  getConfiguredOAuthClientId,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import { SignedOutLanding } from './components/SignedOutLanding';
import { AuthenticatedWorkspace } from './components/AuthenticatedWorkspace';

export default function App() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const handleSignIn = useCallback(async (selectAccount = false) => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn({ selectAccount });
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-blocked') {
        setAuthNotice(
          'Your browser blocked the Google sign-in pop-up. Please allow pop-ups for this site and try again.'
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthNotice('Sign-in was cancelled before finishing. Click Sign in with Google when ready.');
      } else {
        setAuthNotice(
          err?.message || 'Google sign-in could not be completed. Please try again.'
        );
      }
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const handleDisconnect = useCallback(async () => {
    try {
      await logout();
    } finally {
      clearAccessToken();
      setUser(null);
      setToken(null);
      setNeedsAuth(true);
      setAuthNotice(null);
    }
  }, []);

  const handleAuthExpired = useCallback((message?: string) => {
    clearAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setAuthNotice(
      message ||
        'Your Google Drive session expired. Please sign in again to continue managing your Study Library.'
    );
  }, []);

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] text-slate-600">
        <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
        <p className="mt-3 text-sm font-medium">Checking Google Drive connection…</p>
      </div>
    );
  }

  if (needsAuth || !user || !token) {
    return (
      <SignedOutLanding
        onSignIn={() => handleSignIn(false)}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        oauthClientId={getConfiguredOAuthClientId()}
      />
    );
  }

  return (
    <AuthenticatedWorkspace
      user={user}
      token={token}
      onDisconnect={handleDisconnect}
      onReconnect={() => handleSignIn(true)}
      onAuthExpired={handleAuthExpired}
    />
  );
}
