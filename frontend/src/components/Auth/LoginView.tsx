import React, { useState } from 'react';
import { useERP } from '../../context/ERPContext';
import { Lock, User, Eye, EyeClosed, WarningTriangle, CheckCircle, Bank, Coins, Network } from 'iconoir-react';
import { NinaBrandLogo } from '../Common/NinaBrandLogo';

export const LoginView: React.FC = () => {
  const { login, isBackendConnected, systemScope } = useERP();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);

    try {
      const success = await login(username, password);
      if (!success) {
        setErrorMessage('Invalid username or password.');
      }
    } catch (err: any) {
      const msg = err.message || 'Authentication error.';
      if (
        msg.toLowerCase().includes('access denied') || 
        msg.toLowerCase().includes('restricted') || 
        msg.toLowerCase().includes('forbidden') ||
        msg.toLowerCase().includes('403')
      ) {
        setErrorMessage('Access denied.');
      } else {
        setErrorMessage(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-between items-center p-6 sm:p-10 select-none">
      {/* Top Branding Header */}
      <div className="w-full max-w-sm flex items-center justify-between pt-6 pb-2">
        <div>
          <NinaBrandLogo variant="white" className="h-8 w-auto object-contain mb-1" />
          <p className="text-xs text-slate-400">
            Manufacturing & Sales Management System
          </p>
        </div>

        <div className={`px-2.5 py-0.5 rounded text-[11px] font-mono font-medium border flex items-center gap-1.5 ${
          isBackendConnected 
            ? 'bg-emerald-950/40 border-emerald-800 text-emerald-400' 
            : 'bg-amber-950/40 border-amber-800 text-amber-400'
        }`}>
          <span className={`w-1.5 h-1.5 rounded-full ${isBackendConnected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          {isBackendConnected ? 'Connected' : 'Offline Mode'}
        </div>
      </div>

      {/* Main Login Card */}
      <div className={`w-full max-w-sm bg-slate-800/90 border border-slate-700 rounded-lg p-6 space-y-5 my-auto shadow-md ${
        systemScope === 'cash' 
          ? 'border-t-4 border-t-amber-500' 
          : systemScope === 'merged' 
          ? 'border-t-4 border-t-indigo-500' 
          : ''
      }`}>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-white tracking-tight">
            Sign In
          </h2>
          <p className="text-xs text-slate-400">
            Enter your employee credentials to access your terminal
          </p>
        </div>

        {errorMessage && (
          <div className="bg-rose-950/50 border border-rose-800 rounded p-3 text-xs text-rose-300 flex items-start gap-2">
            <WarningTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">
              Username or Email
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Username or email"
                className="w-full bg-slate-900 border border-slate-700 rounded py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-slate-400 transition-colors"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full bg-slate-900 border border-slate-700 rounded py-2 pl-9 pr-9 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-slate-400 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-200 transition-colors"
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeClosed className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className={`w-full font-semibold py-2 px-4 rounded text-xs transition-colors cursor-pointer disabled:opacity-50 ${
              systemScope === 'cash'
                ? 'bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold'
                : systemScope === 'merged'
                ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                : 'bg-slate-100 hover:bg-white text-slate-900 font-semibold'
            }`}
          >
            {loading ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>
      </div>

      {/* Footer copyright */}
      <div className="text-xs text-slate-500 text-center pb-2">
        Nina Plast Manufacturing ERP • Authorized Access Only
      </div>
    </div>
  );
};
