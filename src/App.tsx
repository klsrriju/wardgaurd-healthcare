import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  BellRing,
  CheckSquare,
  ClipboardCheck,
  FileClock,
  LayoutGrid,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import {
  AuditEventRecord,
  ClinicalAlertRecord,
  ClinicalRole,
  ClinicalTaskRecord,
  ClinicianProfile,
  ESCALATION_LADDER,
  HandoverRecord,
  IncidentReviewRecord,
  PatientRecord,
  ROLE_LABELS,
  SHIFT_META,
  ShiftName,
  WARD_ID,
  WardRecord,
} from './lib/clinical';
import {
  acceptHandoverAndCarryTasks,
  acknowledgeAlert,
  closeAlertWithAction,
  completeClinicalTask,
  createClinicalTask,
  createOrSubmitHandover,
  createPatientRecord,
  ensureWardJoined,
  escalateAlert,
  loadOrCreateUserProfile,
  raiseClinicalAlert,
  rejectHandover,
  rotateWardShift,
  saveIncidentReviewRecord,
  savePatientNotesAndSummary,
  updatePatientOwnership,
  updatePatientVitalsAndCheckDeterioration,
} from './lib/wardService';
import { DOCTOR_SAMPLE_DATASETS, seedDoctorDatabase } from './lib/doctorDatasets';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthOnboardingView } from './components/AuthOnboardingView';
import { ClinicianAvatar } from './components/ClinicianAvatar';
import { WardOverviewView } from './components/WardOverviewView';
import { PatientDetailDrawer } from './components/PatientDetailDrawer';
import { AlertsQueueView } from './components/AlertsQueueView';
import { HandoverCenterView } from './components/HandoverCenterView';
import { TasksCarryoverView } from './components/TasksCarryoverView';
import { SafetyAuditView } from './components/SafetyAuditView';

type NavTab = 'ward' | 'handovers' | 'alerts' | 'tasks' | 'audit';

function sortByTimestampDesc<T extends { createdAt?: unknown }>(list: T[]): T[] {
  const toMs = (v: unknown): number => {
    if (!v) return 0;
    if (typeof v === 'object' && v !== null && 'toMillis' in v && typeof (v as { toMillis: () => number }).toMillis === 'function') {
      return (v as { toMillis: () => number }).toMillis();
    }
    if (typeof v === 'number') return v;
    return 0;
  };
  return [...list].sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}

function WardGuardApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ClinicianProfile | null>(null);
  const [authError, setAuthError] = useState('');

  const [ward, setWard] = useState<WardRecord | null>(null);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [handovers, setHandovers] = useState<HandoverRecord[]>([]);
  const [alerts, setAlerts] = useState<ClinicalAlertRecord[]>([]);
  const [tasks, setTasks] = useState<ClinicalTaskRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [incidentReviews, setIncidentReviews] = useState<IncidentReviewRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<NavTab>('ward');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [patientInitialTab, setPatientInitialTab] = useState<'overview' | 'sbar' | 'alerts' | 'tasks'>('overview');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // 1-second local clock tick for SLA countdowns (no DB writes)
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4500);
  };

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError('');
      if (!nextUser) {
        setProfile(null);
        setWard(null);
        setPatients([]);
        setHandovers([]);
        setAlerts([]);
        setTasks([]);
        setAuditEvents([]);
        setIncidentReviews([]);
        setAuthReady(true);
        return;
      }

      try {
        const existing = await loadOrCreateUserProfile(nextUser);
        if (existing) {
          setProfile(existing);
        } else {
          setProfile(null);
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load clinician profile.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Firestore real-time subscriptions gated on authenticated + onboarded ward member
  const activeUid = profile?.uid;
  useEffect(() => {
    if (!authReady || !activeUid) return;
    setDataLoading(true);

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'wards', WARD_ID),
        (snap) => {
          if (snap.exists()) {
            setWard({ id: snap.id, ...(snap.data() as Omit<WardRecord, 'id'>) });
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `wards/${WARD_ID}`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'wards', WARD_ID, 'patients'),
          where('status', 'in', ['admitted', 'discharged']),
          limit(60)
        ),
        (snap) => {
          const rows = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<PatientRecord, 'id'>) }))
            .filter((p) => p.status === 'admitted');
          setPatients(rows);
          setDataLoading(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `wards/${WARD_ID}/patients`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'wards', WARD_ID, 'handovers'),
          where('status', 'in', ['draft', 'pending_acceptance', 'accepted', 'rejected']),
          limit(80)
        ),
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HandoverRecord, 'id'>) }));
          setHandovers(sortByTimestampDesc(rows));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `wards/${WARD_ID}/handovers`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'wards', WARD_ID, 'alerts'),
          where('status', 'in', ['open', 'acknowledged', 'escalated', 'closed']),
          limit(80)
        ),
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClinicalAlertRecord, 'id'>) }));
          setAlerts(sortByTimestampDesc(rows));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `wards/${WARD_ID}/alerts`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'wards', WARD_ID, 'tasks'),
          where('status', 'in', ['pending', 'in_progress', 'carried_forward', 'completed']),
          limit(100)
        ),
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClinicalTaskRecord, 'id'>) }));
          setTasks(sortByTimestampDesc(rows));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `wards/${WARD_ID}/tasks`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'wards', WARD_ID, 'auditEvents'),
          where('severity', 'in', ['info', 'warning', 'critical']),
          limit(120)
        ),
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditEventRecord, 'id'>) }));
          setAuditEvents(sortByTimestampDesc(rows));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `wards/${WARD_ID}/auditEvents`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'wards', WARD_ID, 'incidentReviews'),
          where('eventCount', '>=', 0),
          limit(30)
        ),
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<IncidentReviewRecord, 'id'>) }));
          setIncidentReviews(sortByTimestampDesc(rows));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `wards/${WARD_ID}/incidentReviews`)
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, activeUid]);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in could not be completed.');
    }
  };

  const handleOnboarding = async (params: {
    displayName: string;
    role: ClinicalRole;
    credentials: string;
    shift: ShiftName;
  }) => {
    if (!user) return;
    setAuthError('');
    try {
      const joined = await ensureWardJoined({ user, ...params });
      setProfile(joined);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to complete ward onboarding.');
    }
  };

  const handleSignOut = async () => {
    setSelectedPatientId(null);
    await signOut(auth);
  };

  const currentShift: ShiftName = ward?.currentShift || profile?.activeShift || 'day';
  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId]
  );

  const openAlertsCount = useMemo(
    () => alerts.filter((a) => a.status !== 'closed').length,
    [alerts]
  );
  const breachedAlertsCount = useMemo(
    () => alerts.filter((a) => a.status !== 'closed' && a.ackDeadlineMs <= nowMs).length,
    [alerts, nowMs]
  );
  const pendingHandoversCount = useMemo(
    () => handovers.filter((h) => h.status === 'pending_acceptance').length,
    [handovers]
  );
  const openTasksCount = useMemo(
    () => tasks.filter((t) => t.status !== 'completed').length,
    [tasks]
  );

  if (!authReady || !user || !profile) {
    return (
      <AuthOnboardingView
        user={user}
        authLoading={!authReady}
        onSignIn={handleGoogleSignIn}
        onCompleteOnboarding={handleOnboarding}
        errorMessage={authError}
      />
    );
  }

  const navItems: Array<{ id: NavTab; label: string; count?: number; icon: React.ReactNode }> = [
    { id: 'ward', label: 'Ward Census', count: patients.length || undefined, icon: <LayoutGrid className="w-4 h-4" /> },
    { id: 'handovers', label: 'Shift Handovers', count: pendingHandoversCount || undefined, icon: <ClipboardCheck className="w-4 h-4" /> },
    { id: 'alerts', label: 'Critical Alerts', count: openAlertsCount || undefined, icon: <BellRing className="w-4 h-4" /> },
    { id: 'tasks', label: 'Tasks & Carryover', count: openTasksCount || undefined, icon: <CheckSquare className="w-4 h-4" /> },
    { id: 'audit', label: 'Safety Audit', icon: <FileClock className="w-4 h-4" /> },
  ];

  const handleOpenPatient = (patientId: string, tab: 'overview' | 'sbar' | 'alerts' | 'tasks' = 'overview') => {
    setPatientInitialTab(tab);
    setSelectedPatientId(patientId);
  };

  const handleEscalate = async (al: ClinicalAlertRecord) => {
    const nextLevel = Math.min(3, al.escalationLevel + 1);
    const target = ESCALATION_LADDER[nextLevel] || 'Rapid Response Team / Medical Director (Tier 3)';
    await escalateAlert(
      profile,
      al,
      nextLevel,
      target,
      al.ackDeadlineMs <= nowMs ? 'SLA deadline breached without resolution.' : 'Manual clinical escalation requested.'
    );
    showToast('ok', `Escalated to ${target}.`);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-20">
        <div className="px-5 py-5 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-teal-700 shrink-0" />
            <span className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap">
              WardGuard
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5 font-mono">
            Ward 4B · {SHIFT_META[currentShift].label}
          </p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  {item.icon}
                  {item.label}
                </span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      item.id === 'alerts' && breachedAlertsCount > 0
                        ? 'font-semibold text-red-700'
                        : active
                          ? 'text-teal-800 font-semibold'
                          : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ClinicianAvatar name={profile.displayName} src={profile.photoUrl} size="md" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">{profile.displayName}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {ROLE_LABELS[profile.role]} · {profile.credentials}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="no-print lg:hidden sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-teal-700" />
          <span className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            WardGuard
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-2 text-slate-700 hover:bg-slate-100 rounded-lg"
          aria-label="Toggle navigation menu"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Mobile Menu Overlay */}
      {mobileMenuOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-40 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)}>
          <div className="w-72 max-w-[85vw] bg-white h-full p-4 flex flex-col justify-between" onClick={(e) => e.stopPropagation()}>
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <span className="text-sm font-semibold text-slate-900">Ward 4B Navigation</span>
                <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-slate-500">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="space-y-1">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium ${
                      activeTab === item.id ? 'bg-teal-50 text-teal-900' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      {item.icon}
                      {item.label}
                    </span>
                    {item.count !== undefined && (
                      <span className="font-mono text-[11px] tabular-nums">{item.count}</span>
                    )}
                  </button>
                ))}
              </nav>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Subtle Contextual Top Bar (desktop) */}
        <header className="no-print hidden lg:flex items-center justify-between gap-8 px-8 py-3.5 bg-white border-b border-slate-200 sticky top-0 z-10">
          <div className="text-xs text-slate-500 flex items-center gap-2 whitespace-nowrap">
            <span>Ward 4B</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-900 font-medium">
              {navItems.find((n) => n.id === activeTab)?.label}
            </span>
          </div>
          <div className="flex items-center gap-5 text-xs text-slate-600 shrink-0 whitespace-nowrap">
            {breachedAlertsCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('alerts')}
                className="font-medium text-red-700 hover:underline whitespace-nowrap"
              >
                {breachedAlertsCount} alert SLA breached
              </button>
            )}
            <span className="font-mono tabular-nums text-slate-500">
              {SHIFT_META[currentShift].label} · {SHIFT_META[currentShift].window}
            </span>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1320px] w-full mx-auto">
          {toast && (
            <div
              className={`no-print mb-5 px-4 py-2.5 rounded-lg text-xs border flex items-center justify-between gap-4 ${
                toast.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <span>{toast.text}</span>
              <button type="button" onClick={() => setToast(null)} className="text-current opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'ward' && (
            <WardOverviewView
              patients={patients}
              alerts={alerts}
              tasks={tasks}
              currentShift={currentShift}
              loading={dataLoading}
              onSelectPatient={(pt, tab = 'overview') => handleOpenPatient(pt.id, tab)}
              onAdmitPatient={async (data) => {
                await createPatientRecord(profile, {
                  mrn: data.mrn,
                  fullName: data.fullName,
                  roomBed: data.roomBed,
                  age: data.age,
                  sex: data.sex,
                  diagnosis: data.diagnosis,
                  allergies: data.allergies,
                  codeStatus: data.codeStatus,
                  assignedDoctorName: data.assignedDoctorName,
                  assignedNurseName: data.assignedNurseName,
                  shiftNotes: data.shiftNotes,
                  vitals: {
                    rr: data.rr,
                    spo2: data.spo2,
                    sbp: data.sbp,
                    hr: data.hr,
                    temp: data.temp,
                    avpu: 'A',
                    onOxygen: data.onOxygen,
                    recordedAtLabel: new Date().toLocaleTimeString('en-US', {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    }),
                  },
                  shift: currentShift,
                });
                showToast('ok', `${data.fullName} admitted to ${data.roomBed} with verified ownership.`);
              }}
              onSeedDoctorDataset={async (key) => {
                const res = await seedDoctorDatabase(profile, currentShift, key);
                const label =
                  key === 'all'
                    ? 'All 3 doctor panels'
                    : DOCTOR_SAMPLE_DATASETS.find((d) => d.key === key)?.doctorName || 'Doctor panel';
                showToast('ok', `${label} loaded (${res.patientCount} beds with alerts, tasks, and pending SBAR).`);
              }}
              onRotateShift={async () => {
                const open = tasks.filter((t) => t.status !== 'completed');
                const next = await rotateWardShift(profile, currentShift, open);
                showToast(
                  'ok',
                  `Ward rotated to ${SHIFT_META[next].label}. ${open.length} open task(s) carried forward.`
                );
              }}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'handovers' && (
            <HandoverCenterView
              actor={profile}
              handovers={handovers}
              patients={patients}
              tasks={tasks}
              onAcceptHandover={async (ho, note) => {
                const pt = patients.find((p) => p.id === ho.patientId);
                if (!pt) return;
                const open = tasks.filter((t) => t.patientId === ho.patientId && t.status !== 'completed');
                await acceptHandoverAndCarryTasks({
                  actor: profile,
                  handover: ho,
                  patient: pt,
                  openTasks: open,
                  acceptanceNote: note,
                });
                showToast('ok', `Accepted responsibility for ${ho.patientLabel}. Record locked.`);
              }}
              onRejectHandover={async (ho, note) => {
                await rejectHandover(profile, ho, note);
                showToast('ok', `Handover for ${ho.patientLabel} returned for clarification.`);
              }}
              onOpenPatientSbar={(patientId) => handleOpenPatient(patientId, 'sbar')}
            />
          )}

          {activeTab === 'alerts' && (
            <AlertsQueueView
              alerts={alerts}
              patients={patients}
              nowMs={nowMs}
              onAckAlert={async (al) => {
                await acknowledgeAlert(profile, al);
                showToast('ok', `Alert acknowledged by ${profile.displayName}.`);
              }}
              onEscalateAlert={handleEscalate}
              onCloseAlert={async (al, actionTaken) => {
                await closeAlertWithAction(profile, al, actionTaken);
                showToast('ok', 'Alert closed with documented action.');
              }}
              onRaiseAlert={async (params) => {
                await raiseClinicalAlert({ actor: profile, ...params });
                showToast('ok', `Alert routed to ${params.patient.assignedDoctorName} & ${params.patient.assignedNurseName}.`);
              }}
              onOpenPatient={(patientId) => handleOpenPatient(patientId, 'alerts')}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksCarryoverView
              tasks={tasks}
              patients={patients}
              onCompleteTask={async (task, note) => {
                await completeClinicalTask(profile, task, note);
                showToast('ok', `Task completed: ${task.title}`);
              }}
              onCreateTask={async (params) => {
                await createClinicalTask({ actor: profile, ...params });
                showToast('ok', 'Task added to live ward checklist.');
              }}
              onOpenPatient={(patientId) => handleOpenPatient(patientId, 'tasks')}
            />
          )}

          {activeTab === 'audit' && (
            <SafetyAuditView
              events={auditEvents}
              patients={patients}
              alerts={alerts}
              reviews={incidentReviews}
              onSaveIncidentReview={async (params) => {
                await saveIncidentReviewRecord({ actor: profile, ...params });
                showToast('ok', 'Objective safety reconstruction archived.');
              }}
            />
          )}
        </main>
      </div>

      {/* Patient Focus Drawer */}
      {selectedPatient && (
        <PatientDetailDrawer
          patient={selectedPatient}
          actor={profile}
          alerts={alerts.filter((a) => a.patientId === selectedPatient.id)}
          tasks={tasks.filter((t) => t.patientId === selectedPatient.id)}
          handovers={handovers.filter((h) => h.patientId === selectedPatient.id)}
          initialTab={patientInitialTab}
          nowMs={nowMs}
          onClose={() => setSelectedPatientId(null)}
          onUpdateOwnership={async (docName, nurseName, verify) => {
            await updatePatientOwnership(profile, selectedPatient, docName, nurseName, verify);
          }}
          onUpdateVitals={async (nextVitals) => {
            return updatePatientVitalsAndCheckDeterioration(profile, selectedPatient, nextVitals);
          }}
          onSaveNotes={async (notes, summary) => {
            await savePatientNotesAndSummary(selectedPatient.id, notes, summary);
          }}
          onSaveHandover={async (params) => {
            const ptOpenTasks = tasks.filter(
              (t) => t.patientId === selectedPatient.id && t.status !== 'completed'
            );
            const ptOpenAlerts = alerts.filter(
              (a) => a.patientId === selectedPatient.id && a.status !== 'closed'
            );
            await createOrSubmitHandover({
              actor: profile,
              patient: selectedPatient,
              carriedTaskCount: ptOpenTasks.length,
              activeAlertCount: ptOpenAlerts.length,
              ...params,
            });
          }}
          onAcceptHandover={async (ho, note) => {
            const ptOpenTasks = tasks.filter(
              (t) => t.patientId === selectedPatient.id && t.status !== 'completed'
            );
            await acceptHandoverAndCarryTasks({
              actor: profile,
              handover: ho,
              patient: selectedPatient,
              openTasks: ptOpenTasks,
              acceptanceNote: note,
            });
          }}
          onRejectHandover={async (ho, note) => {
            await rejectHandover(profile, ho, note);
          }}
          onRaiseAlert={async (params) => {
            await raiseClinicalAlert({ actor: profile, patient: selectedPatient, ...params });
          }}
          onAckAlert={async (al) => {
            await acknowledgeAlert(profile, al);
          }}
          onEscalateAlert={handleEscalate}
          onCloseAlert={async (al, actionTaken) => {
            await closeAlertWithAction(profile, al, actionTaken);
          }}
          onCreateTask={async (params) => {
            await createClinicalTask({ actor: profile, patient: selectedPatient, ...params });
          }}
          onCompleteTask={async (t, note) => {
            await completeClinicalTask(profile, t, note);
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WardGuardApp />
    </ErrorBoundary>
  );
}
