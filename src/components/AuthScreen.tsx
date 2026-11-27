import { useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  UserPlus,
} from 'lucide-react';
import {
  loginAccount,
  registerAccount,
  startGuestSession,
  type AuthSessionClient,
} from '../lib/authClient';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onAuthenticated: (session: AuthSessionClient) => void;
}

export function AuthScreen({
  darkMode,
  onToggleDarkMode,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('register');

  // Shared fields
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Login fields
  const [identifier, setIdentifier] = useState('');

  // Register fields
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [about, setAbout] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        const session = await registerAccount({
          name,
          username,
          email,
          password,
          about,
        });
        onAuthenticated(session);
      } else {
        const session = await loginAccount({
          identifier,
          password,
        });
        onAuthenticated(session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuest = async () => {
    setError(null);
    setGuestLoading(true);
    try {
      const session = await startGuestSession();
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open demo session.');
    } finally {
      setGuestLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full flex flex-col bg-[#F6F8FA] dark:bg-[#0B1117] text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 pt-[max(1rem,env(safe-area-inset-top))] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            aria-hidden="true"
            className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
              <path d="M5 4h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7.2L7.2 21.2A.75.75 0 0 1 6 20.6V18H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z" />
              <circle cx="8.5" cy="11" r="1.35" fill="#059669" />
              <circle cx="12" cy="11" r="1.35" fill="#059669" />
              <circle cx="15.5" cy="11" r="1.35" fill="#059669" />
            </svg>
          </div>
          <div>
            <span className="text-base font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
              ChatOn
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <PWAInstallButton label="Install App" />
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Auth Container */}
      <main className="flex-1 flex items-center justify-center px-4 py-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="w-full max-w-md space-y-6">
          {/* Heading */}
          <div className="text-center space-y-2">
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {mode === 'register' ? 'Create your ChatOn account' : 'Sign in to ChatOn'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              End-to-end encrypted chats, disappearing messages, burn-after-listening voice notes, and calls.
            </p>
          </div>

          {/* Auth Card */}
          <div className="rounded-2xl bg-white dark:bg-[#111922] border border-slate-200 dark:border-slate-800 shadow-xl p-5 sm:p-6 space-y-5">
            {/* Segmented Mode Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#18222E]">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-[#111922] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white dark:bg-[#111922] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' ? (
                <>
                  <div className="space-y-1">
                    <label
                      htmlFor="chaton-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Full Name
                    </label>
                    <input
                      id="chaton-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={50}
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Rahul Verma"
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-100 dark:bg-[#18222E] border border-transparent focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="chaton-username"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Username
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 font-mono">
                          @
                        </span>
                        <input
                          id="chaton-username"
                          type="text"
                          required
                          minLength={3}
                          maxLength={24}
                          autoComplete="username"
                          value={username}
                          onChange={(e) => setUsername(e.target.value.replace(/^@+/, ''))}
                          placeholder="rahul.v"
                          className="w-full h-11 pl-7 pr-3.5 rounded-xl bg-slate-100 dark:bg-[#18222E] border border-transparent focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="chaton-email"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Email
                      </label>
                      <input
                        id="chaton-email"
                        type="email"
                        required
                        maxLength={120}
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="rahul@example.com"
                        className="w-full h-11 px-3.5 rounded-xl bg-slate-100 dark:bg-[#18222E] border border-transparent focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="chaton-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="chaton-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        maxLength={128}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-slate-100 dark:bg-[#18222E] border border-transparent focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="chaton-about"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Status / About <span className="text-slate-400 font-normal">(optional)</span>
                    </label>
                    <input
                      id="chaton-about"
                      type="text"
                      maxLength={120}
                      value={about}
                      onChange={(e) => setAbout(e.target.value)}
                      placeholder="Available on ChatOn"
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-100 dark:bg-[#18222E] border border-transparent focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1">
                    <label
                      htmlFor="chaton-identifier"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Email or Username
                    </label>
                    <input
                      id="chaton-identifier"
                      type="text"
                      required
                      maxLength={120}
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="rahul@example.com or @rahul.v"
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-100 dark:bg-[#18222E] border border-transparent focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="chaton-login-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="chaton-login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        maxLength={128}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-slate-100 dark:bg-[#18222E] border border-transparent focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting || guestLoading}
                className="w-full min-h-[44px] mt-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {mode === 'register' ? (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>{submitting ? 'Creating encrypted account...' : 'Create Account'}</span>
                  </>
                ) : (
                  <>
                    <span>{submitting ? 'Verifying credentials...' : 'Sign In'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="relative flex items-center py-0.5">
              <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
              <span className="px-3 text-[11px] text-slate-400 dark:text-slate-500">or</span>
              <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
            </div>

            <button
              type="button"
              onClick={handleGuest}
              disabled={submitting || guestLoading}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-100 dark:bg-[#18222E] hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
            >
              <span>{guestLoading ? 'Opening demo workspace...' : 'Continue with Demo Guest Profile'}</span>
            </button>
          </div>

          {/* Quiet E2EE Footnote */}
          <div className="flex items-center justify-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-emerald-500" />
              AES-256-GCM Encryption
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Salted Password Hashing
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
