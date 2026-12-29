import { useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import type { UserProfile } from '../types/smartfarm';
import { SmartFarmLogo } from './SmartFarmLogo';

const HERO_IMAGE_URL = '/src/assets/images/hero_smartfarm_orchard_1797391615492.jpg';

type AuthScreen = 'welcome' | 'login' | 'register' | 'forgot';

interface AuthViewProps {
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthView({ onAuthenticated }: AuthViewProps) {
  const [screen, setScreen] = useState<AuthScreen>('welcome');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Forgot password state
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetCode, setResetCode] = useState('');
  const [previewResetCode, setPreviewResetCode] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const resetMessages = () => {
    setError(null);
    setNotice(null);
  };

  const handleDemoLaunch = async () => {
    resetMessages();
    setLoading(true);
    try {
      const res = await api.loginDemo();
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch demo workspace');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      const res = await api.login({ email, password });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      const res = await api.register({ name, organization, email, password });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotRequest = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      const res = await api.forgotPassword(email);
      setNotice(res.message);
      setPreviewResetCode(res.previewCode ?? null);
      setResetStep('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process request');
    } finally {
      setLoading(false);
    }
  };

  const handleResetConfirm = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      const res = await api.resetPassword({ email, code: resetCode, newPassword });
      setNotice(res.message);
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setPreviewResetCode(null);
      setResetStep('request');
      setScreen('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F5] grid lg:grid-cols-12 items-stretch">
      {/* Left Visual Column */}
      <div className="relative lg:col-span-7 bg-[#0F2F1D] text-white flex flex-col justify-between overflow-hidden min-h-[280px] lg:min-h-screen">
        {!heroImgFailed ? (
          <img
            src={HERO_IMAGE_URL}
            alt="Precision irrigated commercial orchard and vineyard rows at morning sunlight"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-70"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#14532D] via-[#0F2F1D] to-[#0C4A6E]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#091F13]/95 via-[#091F13]/45 to-[#091F13]/30" />

        <div className="relative z-10 p-6 sm:p-10 flex items-center justify-between">
          <SmartFarmLogo size="md" light />
          <span className="text-xs font-medium text-emerald-100/90 tracking-tight">
            Commercial Irrigation Operations
          </span>
        </div>

        <div className="relative z-10 p-6 sm:p-10 lg:p-14 max-w-2xl">
          <p className="text-sm font-medium text-sky-300 mb-3">
            Deterministic Agronomy · ESP32 Controller Network
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white leading-[1.12] mb-5">
            Precision irrigation control across every field and valve.
          </h1>
          <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl mb-8">
            Monitor live soil moisture, automate threshold-based watering with hardware failsafes, map agricultural plots, and export seasonal water-use reports from one unified operations console.
          </p>

          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/15">
            <div>
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-white">100%</div>
              <div className="text-xs text-slate-300 mt-0.5">Rule-based deterministic control</div>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-white">ESP32</div>
              <div className="text-xs text-slate-300 mt-0.5">HTTPS telemetry & failsafes</div>
            </div>
            <div>
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-white">Live</div>
              <div className="text-xs text-slate-300 mt-0.5">Open-Meteo ET0 & rain forecast</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Interactive Auth Column */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-14 bg-white">
        <div className="w-full max-w-md mx-auto">
          {screen === 'welcome' && (
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Welcome to SmartFarm
              </h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Sign in to manage your private farms and ESP32 controllers, or launch the pre-populated California Valley demo workspace.
              </p>

              {error && (
                <div className="mt-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
                  {error}
                </div>
              )}

              <div className="mt-8 space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    setScreen('login');
                  }}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white font-semibold text-sm flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span>Sign In to Account</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    setScreen('register');
                  }}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 font-semibold text-sm flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span>Create Grower Account</span>
                  <ArrowRight className="w-4 h-4 text-slate-500" />
                </button>

                <div className="relative py-3">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-xs text-slate-500">
                    <span className="bg-white px-3">Hardware not connected yet?</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleDemoLaunch}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>{loading ? 'Preparing Demo Workspace…' : 'Open Interactive Demo Workspace'}</span>
                </button>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200 space-y-3 text-xs text-slate-600">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
                  <span>Each account is strictly isolated—your farms, zones, telemetry, and device keys are never visible to other accounts.</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
                  <span>Demo mode is clearly tagged throughout the dashboard and never mixed with verified physical ESP32 readings.</span>
                </div>
              </div>
            </div>
          )}

          {screen === 'login' && (
            <div>
              <button
                type="button"
                onClick={() => {
                  resetMessages();
                  setScreen('welcome');
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 mb-6 inline-block cursor-pointer"
              >
                ← Back to Welcome
              </button>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Sign In</h2>
              <p className="text-sm text-slate-600 mt-1">
                Access your farms, controllers, and live irrigation schedules.
              </p>

              {notice && (
                <div className="mt-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
                  {notice}
                </div>
              )}
              {error && (
                <div className="mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
                  {error}
                </div>
              )}

              <form onSubmit={handleLogin} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="grower@example.com"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        setResetStep('request');
                        setScreen('forgot');
                      }}
                      className="text-xs font-medium text-[#0284C7] hover:text-[#0369A1] cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full h-11 pl-3.5 pr-11 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-1.5 w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] rounded-xl bg-[#14532D] hover:bg-[#166534] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
                >
                  {loading ? 'Signing In…' : 'Sign In'}
                </button>
              </form>

              <div className="mt-6 flex items-center justify-between text-xs text-slate-600 pt-5 border-t border-slate-200">
                <span>New to SmartFarm?</span>
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    setScreen('register');
                  }}
                  className="font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </div>
            </div>
          )}

          {screen === 'register' && (
            <div>
              <button
                type="button"
                onClick={() => {
                  resetMessages();
                  setScreen('welcome');
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 mb-6 inline-block cursor-pointer"
              >
                ← Back to Welcome
              </button>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Create Grower Account</h2>
              <p className="text-sm text-slate-600 mt-1">
                Start with a clean, private workspace ready for your farms and ESP32 hardware.
              </p>

              {error && (
                <div className="mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
                  {error}
                </div>
              )}

              <form onSubmit={handleRegister} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jordan Alvarez"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Farm / Agricultural Organization
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="Highland Citrus & Orchards LLC"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="operations@highlandorchards.com"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Password (minimum 8 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] rounded-xl bg-[#14532D] hover:bg-[#166534] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
                >
                  {loading ? 'Creating Account…' : 'Create Account'}
                </button>
              </form>

              <div className="mt-6 flex items-center justify-between text-xs text-slate-600 pt-5 border-t border-slate-200">
                <span>Already have an account?</span>
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    setScreen('login');
                  }}
                  className="font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            </div>
          )}

          {screen === 'forgot' && (
            <div>
              <button
                type="button"
                onClick={() => {
                  resetMessages();
                  setScreen('login');
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 mb-6 inline-block cursor-pointer"
              >
                ← Back to Sign In
              </button>
              <div className="flex items-center gap-2.5 mb-2">
                <KeyRound className="w-5 h-5 text-[#14532D]" />
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Reset Password</h2>
              </div>
              <p className="text-sm text-slate-600">
                {resetStep === 'request'
                  ? 'Enter your account email to generate a 6-digit verification code.'
                  : 'Enter your verification code and choose a new password.'}
              </p>

              {notice && (
                <div className="mt-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
                  <div>{notice}</div>
                  {previewResetCode && (
                    <div className="mt-2 font-mono text-xs font-semibold">
                      Dev Preview Verification Code: {previewResetCode}
                    </div>
                  )}
                </div>
              )}
              {error && (
                <div className="mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
                  {error}
                </div>
              )}

              {resetStep === 'request' ? (
                <form onSubmit={handleForgotRequest} className="mt-6 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="grower@example.com"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[46px] rounded-xl bg-[#14532D] hover:bg-[#166534] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
                  >
                    {loading ? 'Generating Code…' : 'Send Reset Code'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetConfirm} className="mt-6 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Verification Code</label>
                    <input
                      type="text"
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="6-digit code"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">New Password</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[46px] rounded-xl bg-[#14532D] hover:bg-[#166534] disabled:opacity-60 text-white font-semibold text-sm transition-colors cursor-pointer"
                  >
                    {loading ? 'Updating Password…' : 'Update Password'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
