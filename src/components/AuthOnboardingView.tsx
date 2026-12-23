import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { ArrowRight, Building2, Check, ShieldCheck } from 'lucide-react';
import {
  ClinicalRole,
  ROLE_LABELS,
  SHIFT_META,
  ShiftName,
  WARD_SIGNIN_HERO,
} from '../lib/clinical';

interface AuthOnboardingViewProps {
  user: User | null;
  authLoading: boolean;
  onSignIn: () => Promise<void>;
  onCompleteOnboarding: (params: {
    displayName: string;
    role: ClinicalRole;
    credentials: string;
    shift: ShiftName;
  }) => Promise<void>;
  errorMessage: string;
}

const ROLE_OPTIONS: Array<{ value: ClinicalRole; defaultCreds: string }> = [
  { value: 'attending_doctor', defaultCreds: 'MD' },
  { value: 'resident_doctor', defaultCreds: 'MD' },
  { value: 'charge_nurse', defaultCreds: 'RN' },
  { value: 'bedside_nurse', defaultCreds: 'BSN, RN' },
  { value: 'safety_officer', defaultCreds: 'MSN, CPPS' },
];

export const AuthOnboardingView: React.FC<AuthOnboardingViewProps> = ({
  user,
  authLoading,
  onSignIn,
  onCompleteOnboarding,
  errorMessage,
}) => {
  const [heroError, setHeroError] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [role, setRole] = useState<ClinicalRole>('attending_doctor');
  const [credentials, setCredentials] = useState('MD');
  const [shift, setShift] = useState<ShiftName>('day');

  const handleRoleSelect = (nextRole: ClinicalRole) => {
    setRole(nextRole);
    const match = ROLE_OPTIONS.find((r) => r.value === nextRole);
    if (match) setCredentials(match.defaultCreds);
  };

  const handleSignInClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSubmitting(true);
    try {
      await onCompleteOnboarding({
        displayName: displayName.trim(),
        role,
        credentials: credentials.trim() || 'MD',
        shift,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Visual Panel */}
      <div className="relative lg:col-span-7 bg-slate-900 min-h-[260px] lg:min-h-screen overflow-hidden flex flex-col justify-between">
        {!heroError ? (
          <img
            src={WARD_SIGNIN_HERO}
            alt="Modern inpatient hospital ward nursing station at morning light"
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-teal-950 flex items-center justify-center">
            <Building2 className="w-16 h-16 text-teal-400/30" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/45 to-slate-900/35" />

        <div className="relative z-10 p-8 lg:p-12">
          <div className="inline-flex items-center gap-2.5 text-white">
            <ShieldCheck className="w-6 h-6 text-teal-300" />
            <span className="text-lg font-semibold tracking-tight whitespace-nowrap">WardGuard</span>
          </div>
        </div>

        <div className="relative z-10 p-8 lg:p-12 max-w-xl">
          <h1
            className="text-3xl lg:text-4xl font-semibold tracking-tight text-white leading-tight mb-4"
            style={{ textWrap: 'balance' }}
          >
            Verifiable patient ownership across every hospital shift
          </h1>
          <p className="text-sm lg:text-base text-slate-200 leading-relaxed mb-8">
            Keep named doctor and nurse responsibility, structured SBAR handovers, direct alert
            routing with SLA escalation, and pending clinical tasks synchronized in one auditable
            record.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 border-t border-white/20 pt-6 text-white">
            <div>
              <p className="text-xs text-teal-200 font-medium mb-1">Ownership</p>
              <p className="text-sm text-slate-100 leading-snug">
                Named physician and nurse verified per bed each shift
              </p>
            </div>
            <div>
              <p className="text-xs text-teal-200 font-medium mb-1">Escalation</p>
              <p className="text-sm text-slate-100 leading-snug">
                Direct critical alerts with live SLA countdown timers
              </p>
            </div>
            <div>
              <p className="text-xs text-teal-200 font-medium mb-1">Audit Trail</p>
              <p className="text-sm text-slate-100 leading-snug">
                Append-only log for objective safety reconstruction
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Action Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-8 lg:p-14 bg-white border-l border-slate-200">
        <div className="w-full max-w-sm">
          {authLoading ? (
            <div className="space-y-4">
              <div className="h-6 w-40 bg-slate-100 rounded animate-pulse" />
              <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-11 w-full bg-slate-100 rounded-lg animate-pulse" />
            </div>
          ) : !user ? (
            <div>
              <p className="text-xs font-medium text-teal-700 mb-2">Ward 4B · Acute Internal Medicine</p>
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900 mb-2">
                Clinician sign-in
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed mb-8">
                Sign in with your verified Google account to record ownership, accept shift
                handovers, and acknowledge critical patient alerts.
              </p>

              {errorMessage && (
                <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
                  {errorMessage}
                </div>
              )}

              <button
                type="button"
                onClick={handleSignInClick}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap"
              >
                {signingIn ? 'Opening Google sign-in…' : 'Continue with Google'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <p className="mt-6 text-xs text-slate-500 leading-relaxed">
                All actions taken inside Ward 4B are permanently timestamped and attributed to your
                authenticated clinician identity for shift accountability and incident review.
              </p>
            </div>
          ) : (
            <form onSubmit={handleOnboardingSubmit} className="space-y-5">
              <div>
                <p className="text-xs font-medium text-teal-700 mb-2">Shift verification</p>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900 mb-1">
                  Confirm your clinical role
                </h2>
                <p className="text-sm text-slate-600">
                  Join Ward 4B roster so handovers, alerts, and audit entries display your name and
                  discipline.
                </p>
              </div>

              {errorMessage && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {errorMessage}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="onboard-name">
                  Display name
                </label>
                <input
                  id="onboard-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Dr. Aisha Khan"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="onboard-role">
                    Clinical role
                  </label>
                  <select
                    id="onboard-role"
                    value={role}
                    onChange={(e) => handleRoleSelect(e.target.value as ClinicalRole)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {ROLE_LABELS[opt.value]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="onboard-creds">
                    Credentials
                  </label>
                  <input
                    id="onboard-creds"
                    type="text"
                    maxLength={40}
                    value={credentials}
                    onChange={(e) => setCredentials(e.target.value)}
                    placeholder="MD / RN"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">Active shift</span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['day', 'evening', 'night'] as ShiftName[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setShift(s)}
                      className={`px-2 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        shift === s
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {SHIFT_META[s].label.replace(' Shift', '')}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                  Window: {SHIFT_META[shift].window}
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting || !displayName.trim()}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                {submitting ? 'Entering Ward 4B…' : 'Enter Ward 4B workspace'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
