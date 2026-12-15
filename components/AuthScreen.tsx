import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { auth } from '../src/firebase/client';
import Logo from './Logo';
import PWAInstallButton from './PWAInstallButton';
import PWAInstallBanner from './PWAInstallBanner';
import { Language, Theme } from '../types';
import { Mail, Lock, User as UserIcon, Sun, Moon, RefreshCw, LogOut, CheckCircle } from 'lucide-react';

interface AuthScreenProps {
  unverifiedUser: User | null;
  pendingInviteNotice?: boolean;
  language: Language;
  setLanguage: (lang: Language) => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  t: any;
}

const AuthScreen: React.FC<AuthScreenProps> = ({
  unverifiedUser,
  pendingInviteNotice = false,
  language,
  setLanguage,
  theme,
  setTheme,
  t,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      setErrorMsg(err?.message || t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim() });
        }
        await sendEmailVerification(cred.user);
        setInfoMsg(t.verificationSentNotice);
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err: any) {
      if (err?.code === 'auth/operation-not-allowed') {
        setErrorMsg(t.emailAuthNotEnabledHint);
      } else {
        setErrorMsg(err?.message || t.errorGeneric);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedUser) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      await sendEmailVerification(unverifiedUser);
      setInfoMsg(t.verificationSentNotice);
    } catch (err: any) {
      setErrorMsg(err?.message || t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const handleReloadUser = async () => {
    if (!unverifiedUser) return;
    setLoading(true);
    try {
      await unverifiedUser.reload();
      window.location.reload();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 flex flex-col justify-between p-3.5 sm:p-8">
      <div className="max-w-5xl w-full mx-auto flex flex-wrap justify-between items-center gap-2 sm:gap-3">
        <Logo size="sm" className="sm:hidden" />
        <Logo size="md" className="hidden sm:inline-flex" />
        <div className="flex items-center gap-1.5 sm:gap-3">
          <PWAInstallButton t={t} compactOnMobile />
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`p-2 sm:p-1.5 rounded-md ${theme === 'light' ? 'bg-white shadow text-slate-900' : 'text-slate-500'}`}
              aria-label={t.lightTheme}
            >
              <Sun size={16} />
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`p-2 sm:p-1.5 rounded-md ${theme === 'dark' ? 'bg-slate-700 shadow text-white' : 'text-slate-500'}`}
              aria-label={t.darkTheme}
            >
              <Moon size={16} />
            </button>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs font-medium">
            <button
              type="button"
              onClick={() => setLanguage('fr')}
              className={`px-2.5 py-1.5 sm:px-2 sm:py-1 rounded-md ${language === 'fr' ? 'bg-white dark:bg-slate-700 shadow text-blue-600 dark:text-blue-400' : 'text-slate-500'}`}
            >
              FR
            </button>
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2.5 py-1.5 sm:px-2 sm:py-1 rounded-md ${language === 'en' ? 'bg-white dark:bg-slate-700 shadow text-blue-600 dark:text-blue-400' : 'text-slate-500'}`}
            >
              EN
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-md w-full mx-auto my-6 sm:my-8 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 sm:p-8">
        {unverifiedUser ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-300 flex items-center justify-center">
              <Mail size={24} />
            </div>
            <h1 className="text-xl font-bold">{t.emailVerificationTitle}</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">{t.emailVerificationDesc}</p>
            <p className="text-xs font-mono text-slate-500">{unverifiedUser.email}</p>
            {infoMsg && <p className="text-xs text-green-600 dark:text-green-400 flex items-center justify-center gap-1"><CheckCircle size={14} />{infoMsg}</p>}
            {errorMsg && <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>}
            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={handleReloadUser}
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
              >
                <RefreshCw size={16} />
                {t.refreshVerification}
              </button>
              <button
                onClick={handleResendVerification}
                disabled={loading}
                className="w-full py-2 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
              >
                {t.resendVerification}
              </button>
              <button
                onClick={() => signOut(auth)}
                className="w-full py-2 px-4 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 flex items-center justify-center gap-1"
              >
                <LogOut size={14} />
                {t.signOut}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="text-center space-y-1">
              <h1 className="text-2xl font-bold tracking-tight">TRIMO</h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">{t.authSubtitle}</p>
            </div>

            {pendingInviteNotice && (
              <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/30 text-xs text-indigo-800 dark:text-indigo-200 font-medium leading-relaxed">
                {t.pendingInviteAuthBanner}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 hover:bg-slate-50 dark:hover:bg-slate-600 font-semibold text-sm flex items-center justify-center gap-3 transition-colors"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
              </svg>
              <span>{t.signInWithGoogle}</span>
            </button>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-slate-200 dark:border-slate-700 w-full" />
              <span className="bg-white dark:bg-slate-800 px-3 text-xs text-slate-400 whitespace-nowrap">
                {t.orWithEmail}
              </span>
              <div className="border-t border-slate-200 dark:border-slate-700 w-full" />
            </div>

            <div className="flex p-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-sm">
              <button
                type="button"
                onClick={() => { setMode('signin'); setErrorMsg(null); }}
                className={`flex-1 py-1.5 rounded-md font-medium transition-colors ${mode === 'signin' ? 'bg-white dark:bg-slate-800 shadow text-blue-600 dark:text-blue-400' : 'text-slate-600 dark:text-slate-300'}`}
              >
                {t.signInTab}
              </button>
              <button
                type="button"
                onClick={() => { setMode('signup'); setErrorMsg(null); }}
                className={`flex-1 py-1.5 rounded-md font-medium transition-colors ${mode === 'signup' ? 'bg-white dark:bg-slate-800 shadow text-blue-600 dark:text-blue-400' : 'text-slate-600 dark:text-slate-300'}`}
              >
                {t.signUpTab}
              </button>
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-3">
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium mb-1 text-slate-600 dark:text-slate-300">
                    {t.displayNameLabel}
                  </label>
                  <div className="relative">
                    <UserIcon size={16} className="absolute left-3 top-3 text-slate-400" />
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                      className="w-full pl-9 pr-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium mb-1 text-slate-600 dark:text-slate-300">
                  {t.emailLabel}
                </label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3 top-3 text-slate-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1 text-slate-600 dark:text-slate-300">
                  {t.passwordLabel}
                </label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3 top-3 text-slate-400" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                  />
                </div>
              </div>

              {errorMsg && (
                <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 p-2 rounded-md">
                  {errorMsg}
                </p>
              )}
              {infoMsg && (
                <p className="text-xs text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20 p-2 rounded-md">
                  {infoMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                {mode === 'signin' ? t.signInButton : t.signUpButton}
              </button>
            </form>
          </div>
        )}
      </div>

      <div className="max-w-2xl w-full mx-auto mb-6">
        <PWAInstallBanner t={t} />
      </div>

      <p className="text-center text-xs text-slate-400">TRIMO · École · Parent · Élève</p>
    </div>
  );
};

export default AuthScreen;
