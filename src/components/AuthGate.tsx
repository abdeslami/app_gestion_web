import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Lock } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import { TRANSLATIONS, type Language } from '../i18n/translations';
import type { UserRole } from '../engine/types';

export interface LoggedInUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  companyIds: string[];
}

export interface DemoAccountOption {
  email: string;
  fullName: string;
  role: UserRole;
}

interface AuthGateProps {
  needsSetup: boolean;
  demoAvailable: boolean;
  demoAccounts: DemoAccountOption[];
  lang: Language;
  onChangeLang: (l: Language) => void;
  onAuthenticated: (user: LoggedInUser) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  needsSetup,
  demoAvailable,
  demoAccounts,
  lang,
  onChangeLang,
  onAuthenticated,
}) => {
  const t = TRANSLATIONS[lang];
  const [setupMode, setSetupMode] = useState(needsSetup);
  const loginPasswordRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSetupMode(needsSetup);
  }, [needsSetup]);

  // Setup state
  const [fullName, setFullName] = useState('Youssef El Mansouri');
  const [email, setEmail] = useState('owner@demo.local');
  const [password, setPassword] = useState('');
  const [groupName, setGroupName] = useState('Groupe Horizon Industriel');
  const [includeDemoData, setIncludeDemoData] = useState(true);
  const [demoClientPassword, setDemoClientPassword] = useState('');

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSelectRoleAccount = (acc: DemoAccountOption) => {
    setLoginEmail(acc.email);
    setError(null);
    loginPasswordRef.current?.focus();
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!fullName.trim() || !email.trim() || password.length < 8) {
      setError('Veuillez renseigner un nom, un e-mail valide et un mot de passe (8 caractères minimum).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: LoggedInUser }>('/auth/setup', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          groupName: groupName.trim(),
          includeDemoData,
          demoClientPassword: demoClientPassword.trim() || password,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de configuration.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!loginEmail.trim() || !loginPassword) {
      setError('E-mail et mot de passe requis.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: LoggedInUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Identifiants invalides.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickRoleTitle =
    lang === 'en'
      ? 'Quick sign-in by role (DEMO DATA)'
      : lang === 'ar'
      ? 'تسجيل دخول سريع حسب الدور (بيانات تجريبية)'
      : 'Sélection rapide par rôle (DEMO DATA)';

  const quickRoleHint =
    lang === 'en'
      ? 'Sign in with the short username shown or its full email. Use the administrator password from setup unless you set a separate demo password for non-owner accounts.'
      : lang === 'ar'
      ? 'سجّل الدخول باسم المستخدم المختصر أو عنوان بريده الكامل. استخدم كلمة مرور المسؤول المحددة عند الإعداد، إلا إذا عيّنت كلمة مرور اختبار منفصلة للحسابات الأخرى.'
      : 'Connectez-vous avec le nom court affiché ou son adresse e-mail complète. Utilisez le mot de passe administrateur défini à l’initialisation, sauf mot de passe de test distinct pour les autres comptes.';

  const loginIdentifierLabel =
    lang === 'en' ? 'Email or test username' : lang === 'ar' ? 'البريد الإلكتروني أو اسم مستخدم الاختبار' : 'E-mail ou identifiant de test';
  const loginIdentifierPlaceholder = lang === 'en' ? 'manager or name@company.com' : lang === 'ar' ? 'manager أو name@company.com' : 'manager ou nom@entreprise.ma';

  return (
    <div className="min-h-screen bg-white text-[#171717] flex flex-col justify-between">
      <header className="border-b border-[#E5E5E5] px-6 py-4 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <div className="w-6 h-6 bg-[#000000] text-white flex items-center justify-center text-xs font-mono font-semibold">
            S
          </div>
          <span className="text-base font-bold tracking-tight text-[#000000]">{t.brand}</span>
        </div>

        <div className="flex items-center gap-1 border border-[#E5E5E5] p-0.5">
          {(['fr', 'en', 'ar'] as Language[]).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => onChangeLang(l)}
              className={`px-2.5 py-1 text-xs font-medium uppercase whitespace-nowrap shrink-0 ${
                lang === l ? 'bg-[#000000] text-white' : 'text-[#525252] hover:text-[#000000]'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-xl border border-[#E5E5E5] bg-white p-8">
          <div className="flex items-center gap-2 text-xs text-[#737373] mb-3">
            {setupMode ? <ShieldCheck className="w-4 h-4 text-[#000000]" /> : <Lock className="w-4 h-4 text-[#000000]" />}
            <span>{t.subtitle}</span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-[#000000]">
            {setupMode ? t.setupTitle : t.loginTitle}
          </h1>
          <p className="mt-1.5 text-sm text-[#525252]">
            {setupMode ? t.setupSubtitle : t.loginSubtitle}
          </p>

          {error && (
            <div role="alert" className="mt-4 border border-[#000000] bg-[#F7F7F7] px-3.5 py-2.5 text-xs text-[#000000]">
              {error}
            </div>
          )}

          {setupMode ? (
            <form onSubmit={handleSetup} className="mt-6 space-y-4">
              <div>
                <label htmlFor="setup-fullname" className="block text-xs font-medium text-[#171717] mb-1">
                  {t.fullName}
                </label>
                <input
                  id="setup-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Youssef El Mansouri"
                  className="w-full border border-[#E5E5E5] px-3 py-2 text-sm text-[#171717] focus:border-[#000000] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="setup-email" className="block text-xs font-medium text-[#171717] mb-1">
                  {t.email}
                </label>
                <input
                  id="setup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@demo.local"
                  className="w-full border border-[#E5E5E5] px-3 py-2 text-sm text-[#171717] focus:border-[#000000] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="setup-password" className="block text-xs font-medium text-[#171717] mb-1">
                  {t.password}
                </label>
                <input
                  id="setup-password"
                  type="password"
                  required
                  autoFocus
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full border border-[#E5E5E5] px-3 py-2 text-sm text-[#171717] focus:border-[#000000] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="setup-group" className="block text-xs font-medium text-[#171717] mb-1">
                  {t.groupName}
                </label>
                <input
                  id="setup-group"
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  className="w-full border border-[#E5E5E5] px-3 py-2 text-sm text-[#171717] focus:border-[#000000] focus:outline-none"
                />
              </div>

              <div className="border border-[#E5E5E5] bg-[#F7F7F7] p-3.5 space-y-3">
                <label className="flex items-start gap-2.5 text-xs text-[#171717] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDemoData}
                    onChange={(e) => setIncludeDemoData(e.target.checked)}
                    className="mt-0.5 accent-[#000000]"
                  />
                  <span>{t.includeDemo}</span>
                </label>
                {includeDemoData && (
                  <div className="space-y-2">
                    <div className="text-[11px] text-[#525252] leading-relaxed">
                      Crée un utilisateur par défaut pour chaque rôle :{' '}
                      <span className="font-mono text-[#171717]">owner@demo.local</span> (SYSTEM_OWNER) ·{' '}
                      <span className="font-mono text-[#171717]">manager@demo.local</span> (MANAGER) ·{' '}
                      <span className="font-mono text-[#171717]">client.atlas@demo.local</span> (CLIENT_ADMIN) ·{' '}
                      <span className="font-mono text-[#171717]">viewer.atlas@demo.local</span> (CLIENT_VIEWER) ·{' '}
                      <span className="font-mono text-[#171717]">auditor@demo.local</span> (AUDITOR)
                    </div>
                    <div>
                      <label htmlFor="setup-demo-pwd" className="block text-xs text-[#525252] mb-1">
                        {t.demoClientPasswordLabel}
                      </label>
                      <input
                        id="setup-demo-pwd"
                        type="password"
                        value={demoClientPassword}
                        onChange={(e) => setDemoClientPassword(e.target.value)}
                        placeholder="Laissez vide pour utiliser le même mot de passe"
                        className="w-full border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs text-[#171717] focus:border-[#000000] focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#000000] py-2.5 px-4 text-sm font-medium text-white hover:bg-[#171717] disabled:opacity-50 transition-colors"
              >
                {submitting ? t.common.loading : t.createAdminBtn}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              {(demoAvailable || demoAccounts.length > 0) && demoAccounts.length > 0 && (
                <div className="border border-[#E5E5E5] bg-[#F7F7F7] p-3.5 space-y-2.5">
                  <div className="text-xs font-semibold text-[#000000]">{quickRoleTitle}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {demoAccounts.map((acc) => {
                      const active = loginEmail.trim().toLowerCase() === acc.email.toLowerCase();
                      return (
                        <button
                          key={acc.email}
                          type="button"
                          onClick={() => handleSelectRoleAccount(acc)}
                          className={`border px-3 py-2 text-start ${
                            active
                              ? 'border-[#000000] bg-[#000000] text-white'
                              : 'border-[#E5E5E5] bg-white text-[#171717] hover:border-[#000000]'
                          }`}
                        >
                          <div className="text-[11px] font-mono font-semibold">{acc.role}</div>
                          <div className="text-[11px] font-mono font-medium">{acc.email.split('@')[0]}</div>
                          <div className="text-[11px] font-medium truncate">{acc.fullName}</div>
                          <div className={`text-[11px] font-mono truncate ${active ? 'text-[#E5E5E5]' : 'text-[#525252]'}`}>
                            {acc.email}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-[#525252]">{quickRoleHint}</p>
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-[#171717] mb-1">
                  {loginIdentifierLabel}
                </label>
                <input
                  id="login-email"
                  type="text"
                  required
                  autoComplete="username"
                  placeholder={loginIdentifierPlaceholder}
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full border border-[#E5E5E5] px-3 py-2 text-sm text-[#171717] focus:border-[#000000] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-[#171717] mb-1">
                  {t.password}
                </label>
                <input
                  ref={loginPasswordRef}
                  id="login-password"
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full border border-[#E5E5E5] px-3 py-2 text-sm text-[#171717] focus:border-[#000000] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#000000] py-2.5 px-4 text-sm font-medium text-white hover:bg-[#171717] disabled:opacity-50 transition-colors"
              >
                {submitting ? t.common.loading : t.signInBtn}
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="border-t border-[#E5E5E5] px-6 py-3 text-xs text-[#737373] flex items-center justify-between">
        <span>{t.brand} · Offline-First Architecture</span>
        <span>SQLite WAL · Local Processing</span>
      </footer>
    </div>
  );
};
