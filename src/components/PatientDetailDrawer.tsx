import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ACUITY_META,
  ALERT_CATEGORY_LABELS,
  AlertCategory,
  AlertSeverity,
  AvpuState,
  ClinicalAlertRecord,
  ClinicalTaskRecord,
  ClinicianProfile,
  ESCALATION_LADDER,
  HandoverRecord,
  PatientRecord,
  PatientVitals,
  ROLE_LABELS,
  SHIFT_META,
  ShiftName,
  TASK_CATEGORY_LABELS,
  TaskCategory,
  TaskPriority,
  WARD_STAFF_DIRECTORY,
  calculateNews2,
  formatCountdown,
  formatTimestamp,
} from '../lib/clinical';
import { ClinicianAvatar } from './ClinicianAvatar';

interface PatientDetailDrawerProps {
  patient: PatientRecord;
  actor: ClinicianProfile;
  alerts: ClinicalAlertRecord[];
  tasks: ClinicalTaskRecord[];
  handovers: HandoverRecord[];
  initialTab: 'overview' | 'sbar' | 'alerts' | 'tasks';
  nowMs: number;
  onClose: () => void;
  onUpdateOwnership: (doctor: string, nurse: string, verify: boolean) => Promise<void>;
  onUpdateVitals: (vitals: PatientVitals) => Promise<{ news2: number; autoAlertRaised: boolean }>;
  onSaveNotes: (notes: string, aiSummary: string) => Promise<void>;
  onSaveHandover: (params: {
    shiftFrom: ShiftName;
    shiftTo: ShiftName;
    incomingName: string;
    incomingRole: string;
    situation: string;
    background: string;
    assessment: string;
    recommendation: string;
    keyRisks: string;
    aiAssisted: boolean;
    submit: boolean;
    existingHandoverId?: string;
  }) => Promise<void>;
  onAcceptHandover: (handover: HandoverRecord, note: string) => Promise<void>;
  onRejectHandover: (handover: HandoverRecord, note: string) => Promise<void>;
  onRaiseAlert: (params: {
    severity: AlertSeverity;
    category: AlertCategory;
    title: string;
    details: string;
    source: string;
    slaMinutes: number;
  }) => Promise<void>;
  onAckAlert: (alert: ClinicalAlertRecord) => Promise<void>;
  onEscalateAlert: (alert: ClinicalAlertRecord) => Promise<void>;
  onCloseAlert: (alert: ClinicalAlertRecord, actionTaken: string) => Promise<void>;
  onCreateTask: (params: {
    title: string;
    category: TaskCategory;
    priority: TaskPriority;
    ownerRole: 'doctor' | 'nurse';
    dueTimeLabel: string;
  }) => Promise<void>;
  onCompleteTask: (task: ClinicalTaskRecord, note: string) => Promise<void>;
}

export const PatientDetailDrawer: React.FC<PatientDetailDrawerProps> = ({
  patient,
  actor,
  alerts,
  tasks,
  handovers,
  initialTab,
  nowMs,
  onClose,
  onUpdateOwnership,
  onUpdateVitals,
  onSaveNotes,
  onSaveHandover,
  onAcceptHandover,
  onRejectHandover,
  onRaiseAlert,
  onAckAlert,
  onEscalateAlert,
  onCloseAlert,
  onCreateTask,
  onCompleteTask,
}) => {
  const [tab, setTab] = useState<'overview' | 'sbar' | 'alerts' | 'tasks'>(initialTab);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Ownership editor
  const [docOwner, setDocOwner] = useState(patient.assignedDoctorName);
  const [nurseOwner, setNurseOwner] = useState(patient.assignedNurseName);
  const [savingOwner, setSavingOwner] = useState(false);

  // Vitals editor
  const [vitals, setVitals] = useState<PatientVitals>(patient.vitals);
  const [savingVitals, setSavingVitals] = useState(false);
  const previewNews2 = calculateNews2(vitals);

  // Notes & AI risk summary
  const [shiftNotes, setShiftNotes] = useState(patient.shiftNotes);
  const [aiRiskSummary, setAiRiskSummary] = useState(patient.aiRiskSummary);
  const [summarizing, setSummarizing] = useState(false);

  // SBAR editor
  const activeHandover = useMemo(
    () => handovers.find((h) => h.status === 'pending_acceptance' || h.status === 'draft'),
    [handovers]
  );
  const [shiftTo, setShiftTo] = useState<ShiftName>(SHIFT_META[patient.currentShift].next);
  const [incomingName, setIncomingName] = useState(
    activeHandover?.incomingName ||
      WARD_STAFF_DIRECTORY.find((s) => s.name !== patient.assignedDoctorName && s.discipline === 'doctor')?.name ||
      'Dr. Kevin Tanaka'
  );
  const [situation, setSituation] = useState(activeHandover?.situation || '');
  const [background, setBackground] = useState(activeHandover?.background || '');
  const [assessment, setAssessment] = useState(activeHandover?.assessment || '');
  const [recommendation, setRecommendation] = useState(activeHandover?.recommendation || '');
  const [keyRisks, setKeyRisks] = useState(activeHandover?.keyRisks || '');
  const [aiAssisted, setAiAssisted] = useState(activeHandover?.aiAssisted || false);
  const [draftingSbar, setDraftingSbar] = useState(false);
  const [submittingHo, setSubmittingHo] = useState(false);
  const [readBackChecked, setReadBackChecked] = useState(false);
  const [acceptNote, setAcceptNote] = useState('');

  // Raise alert state
  const [newAlertTitle, setNewAlertTitle] = useState('');
  const [newAlertDetails, setNewAlertDetails] = useState('');
  const [newAlertSeverity, setNewAlertSeverity] = useState<AlertSeverity>('critical');
  const [newAlertCat, setNewAlertCat] = useState<AlertCategory>('critical_lab');
  const [newAlertSla, setNewAlertSla] = useState(15);
  const [closingAlertId, setClosingAlertId] = useState<string | null>(null);
  const [closeActionNote, setCloseActionNote] = useState('');

  // New task state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskCat, setTaskCat] = useState<TaskCategory>('lab');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('urgent');
  const [taskRole, setTaskRole] = useState<'doctor' | 'nurse'>('doctor');
  const [taskDue, setTaskDue] = useState('This shift');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, patient.id]);

  useEffect(() => {
    setDocOwner(patient.assignedDoctorName);
    setNurseOwner(patient.assignedNurseName);
    setVitals(patient.vitals);
    setShiftNotes(patient.shiftNotes);
    setAiRiskSummary(patient.aiRiskSummary);
  }, [patient]);

  useEffect(() => {
    if (activeHandover) {
      setSituation(activeHandover.situation);
      setBackground(activeHandover.background);
      setAssessment(activeHandover.assessment);
      setRecommendation(activeHandover.recommendation);
      setKeyRisks(activeHandover.keyRisks);
      setIncomingName(activeHandover.incomingName);
      setAiAssisted(activeHandover.aiAssisted);
    }
  }, [activeHandover?.id]);

  const openAlerts = alerts.filter((a) => a.status !== 'closed');
  const openTasks = tasks.filter((t) => t.status !== 'completed');
  const acuity = ACUITY_META[patient.acuityTier];

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 5000);
  };

  const handleSaveOwner = async (verify: boolean) => {
    setSavingOwner(true);
    try {
      await onUpdateOwnership(docOwner, nurseOwner, verify);
      notify('ok', verify ? 'Ownership updated and verified in audit log.' : 'Ownership reassigned.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to update ownership.');
    } finally {
      setSavingOwner(false);
    }
  };

  const handleSaveVitals = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingVitals(true);
    try {
      const timeLabel = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      const result = await onUpdateVitals({ ...vitals, recordedAtLabel: timeLabel });
      notify(
        'ok',
        result.autoAlertRaised
          ? `Vitals saved (NEWS2 ${result.news2}). Deterioration alert routed automatically.`
          : `Vitals saved. NEWS2 updated to ${result.news2}.`
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to save vitals.');
    } finally {
      setSavingVitals(false);
    }
  };

  const handleSummarizeRisk = async () => {
    setSummarizing(true);
    try {
      const resp = await fetch('/api/ai/risk-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient: { ...patient, shiftNotes },
          alerts: openAlerts,
          tasks: openTasks,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Risk summary failed');
      setAiRiskSummary(data.summary);
      await onSaveNotes(shiftNotes, data.summary);
      notify('ok', 'AI risk briefing refreshed and saved.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to generate risk summary.');
    } finally {
      setSummarizing(false);
    }
  };

  const handleDraftSbar = async () => {
    setDraftingSbar(true);
    try {
      const resp = await fetch('/api/ai/sbar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient: { ...patient, shiftNotes },
          alerts: openAlerts,
          tasks: openTasks,
          shiftFrom: patient.currentShift,
          shiftTo,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to draft SBAR');
      setSituation(data.situation || '');
      setBackground(data.background || '');
      setAssessment(data.assessment || '');
      setRecommendation(data.recommendation || '');
      setKeyRisks(data.keyRisks || '');
      setAiAssisted(true);
      notify('ok', 'Structured SBAR drafted from live patient record. Review before sending.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to draft SBAR handover.');
    } finally {
      setDraftingSbar(false);
    }
  };

  const handleHandoverSave = async (submit: boolean) => {
    if (!situation.trim() || !background.trim() || !assessment.trim() || !recommendation.trim()) {
      notify('err', 'Complete all four SBAR fields before saving or submitting.');
      return;
    }
    setSubmittingHo(true);
    try {
      const incomingMatch = WARD_STAFF_DIRECTORY.find((s) => s.name === incomingName);
      await onSaveHandover({
        shiftFrom: patient.currentShift,
        shiftTo,
        incomingName,
        incomingRole: incomingMatch ? ROLE_LABELS[incomingMatch.role] : 'Attending Physician',
        situation,
        background,
        assessment,
        recommendation,
        keyRisks,
        aiAssisted,
        submit,
        existingHandoverId: activeHandover?.status === 'draft' ? activeHandover.id : undefined,
      });
      notify(
        'ok',
        submit
          ? `Handover sent to ${incomingName} with ${openTasks.length} pending task(s).`
          : 'SBAR draft saved.'
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to save handover.');
    } finally {
      setSubmittingHo(false);
    }
  };

  const handleAlertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAlertTitle.trim()) return;
    try {
      await onRaiseAlert({
        severity: newAlertSeverity,
        category: newAlertCat,
        title: newAlertTitle,
        details: newAlertDetails,
        source: newAlertCat === 'critical_lab' ? 'Core Laboratory' : 'Clinician Direct Routing',
        slaMinutes: newAlertSla,
      });
      setNewAlertTitle('');
      setNewAlertDetails('');
      notify('ok', 'Alert routed directly to responsible doctor and nurse.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to raise alert.');
    }
  };

  const handleTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    try {
      await onCreateTask({
        title: taskTitle,
        category: taskCat,
        priority: taskPriority,
        ownerRole: taskRole,
        dueTimeLabel: taskDue,
      });
      setTaskTitle('');
      notify('ok', 'Task added to live patient checklist.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to create task.');
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-slate-900/35 flex justify-end">
      <div className="w-full max-w-3xl bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums mb-1">
              <span className="font-semibold text-slate-900">{patient.roomBed}</span>
              <span>·</span>
              <span>{patient.mrn}</span>
              <span>·</span>
              <span>{patient.age}{patient.sex}</span>
              <span>·</span>
              <span>{patient.codeStatus}</span>
              <span>·</span>
              <span className={`font-sans font-medium ${acuity.textClass}`}>
                NEWS2 {patient.news2Score} ({acuity.label})
              </span>
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 truncate">
              {patient.fullName}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">{patient.diagnosis} · Allergies: {patient.allergies}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg shrink-0"
            aria-label="Close patient workspace"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-nav segmented bar */}
        <div className="px-6 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-4 shrink-0 overflow-x-auto">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'overview', label: 'Ownership & Vitals' },
                { id: 'sbar', label: 'SBAR Handover' },
                { id: 'alerts', label: `Alerts (${openAlerts.length})` },
                { id: 'tasks', label: `Tasks (${openTasks.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  tab === t.id
                    ? 'bg-white text-slate-900 shadow-sm border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
            {SHIFT_META[patient.currentShift].label}
          </span>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {feedback && (
            <div
              className={`px-4 py-2.5 rounded-lg text-xs border ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-6">
              {/* Ownership Verification */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">Named shift ownership</h3>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-medium ${
                      patient.ownershipVerified ? 'text-emerald-700' : 'text-amber-800'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {patient.ownershipVerified
                      ? `Verified${patient.ownershipVerifiedBy ? ` by ${patient.ownershipVerifiedBy}` : ''}`
                      : 'Pending verification'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Responsible Doctor</label>
                    <div className="flex items-center gap-2">
                      <ClinicianAvatar name={docOwner} size="sm" />
                      <select
                        value={docOwner}
                        onChange={(e) => setDocOwner(e.target.value)}
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {WARD_STAFF_DIRECTORY.filter((s) => s.discipline === 'doctor').map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name} ({s.credentials})
                          </option>
                        ))}
                        {!WARD_STAFF_DIRECTORY.some((s) => s.name === docOwner) && (
                          <option value={docOwner}>{docOwner}</option>
                        )}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Responsible Nurse</label>
                    <div className="flex items-center gap-2">
                      <ClinicianAvatar name={nurseOwner} size="sm" />
                      <select
                        value={nurseOwner}
                        onChange={(e) => setNurseOwner(e.target.value)}
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {WARD_STAFF_DIRECTORY.filter((s) => s.discipline === 'nurse').map((s) => (
                          <option key={s.id} value={`${s.name}, ${s.credentials}`}>
                            {s.name}, {s.credentials}
                          </option>
                        ))}
                        {!WARD_STAFF_DIRECTORY.some((s) => `${s.name}, ${s.credentials}` === nurseOwner) && (
                          <option value={nurseOwner}>{nurseOwner}</option>
                        )}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={savingOwner}
                    onClick={() => handleSaveOwner(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verify &amp; save ownership
                  </button>
                  <button
                    type="button"
                    disabled={savingOwner}
                    onClick={() => handleSaveOwner(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                  >
                    Reassign without verify
                  </button>
                </div>
              </section>

              <hr className="border-slate-200" />

              {/* Vitals & Live NEWS2 */}
              <form onSubmit={handleSaveVitals} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">Vital signs &amp; NEWS2 scoring</h3>
                  <span className={`text-xs font-mono font-semibold tabular-nums ${ACUITY_META[previewNews2.acuity].textClass}`}>
                    Projected NEWS2: {previewNews2.score} ({ACUITY_META[previewNews2.acuity].label})
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">RR (/min)</label>
                    <input type="number" min={0} max={80} value={vitals.rr} onChange={(e) => setVitals({ ...vitals, rr: Number(e.target.value) })} className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">SpO2 (%)</label>
                    <input type="number" min={40} max={100} value={vitals.spo2} onChange={(e) => setVitals({ ...vitals, spo2: Number(e.target.value) })} className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">SBP (mmHg)</label>
                    <input type="number" min={30} max={300} value={vitals.sbp} onChange={(e) => setVitals({ ...vitals, sbp: Number(e.target.value) })} className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">HR (bpm)</label>
                    <input type="number" min={20} max={260} value={vitals.hr} onChange={(e) => setVitals({ ...vitals, hr: Number(e.target.value) })} className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Temp (°C)</label>
                    <input type="number" step="0.1" min={30} max={45} value={vitals.temp} onChange={(e) => setVitals({ ...vitals, temp: Number(e.target.value) })} className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">AVPU</label>
                    <select value={vitals.avpu} onChange={(e) => setVitals({ ...vitals, avpu: e.target.value as AvpuState })} className="w-full px-2 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white">
                      <option value="A">A - Alert</option>
                      <option value="C">C - Confusion</option>
                      <option value="V">V - Voice</option>
                      <option value="P">P - Pain</option>
                      <option value="U">U - Unresp</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={vitals.onOxygen}
                      onChange={(e) => setVitals({ ...vitals, onOxygen: e.target.checked })}
                      className="rounded border-slate-300 text-teal-700"
                    />
                    Receiving supplemental oxygen (+2 NEWS2)
                  </label>
                  <button
                    type="submit"
                    disabled={savingVitals}
                    className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                  >
                    {savingVitals ? 'Recording…' : 'Record vitals'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Entering vitals that raise NEWS2 by ≥2 points or reach ≥7 automatically routes a deterioration alert to the named doctor and nurse.
                </p>
              </form>

              <hr className="border-slate-200" />

              {/* Shift notes + AI risk briefing */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900">Shift clinical notes &amp; risk summary</h3>
                  <button
                    type="button"
                    disabled={summarizing}
                    onClick={handleSummarizeRisk}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {summarizing ? 'Summarizing…' : 'Summarize risks (AI)'}
                  </button>
                </div>

                {aiRiskSummary && (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 leading-relaxed">
                    <span className="font-semibold text-slate-900 block mb-1">Clinical risk briefing</span>
                    {aiRiskSummary}
                  </div>
                )}

                <textarea
                  rows={3}
                  value={shiftNotes}
                  onChange={(e) => setShiftNotes(e.target.value)}
                  placeholder="Document concise clinical updates, response to treatment, and pending investigations…"
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveNotes(shiftNotes, aiRiskSummary);
                    notify('ok', 'Shift notes saved.');
                  }}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Save notes
                </button>
              </section>
            </div>
          )}

          {tab === 'sbar' && (
            <div className="space-y-6">
              {/* Pending incoming acceptance banner */}
              {activeHandover && activeHandover.status === 'pending_acceptance' && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-amber-900">
                        Incoming handover awaiting digital acceptance
                      </p>
                      <p className="text-xs text-amber-800 mt-0.5">
                        From {activeHandover.outgoingName} ({SHIFT_META[activeHandover.shiftFrom].label}) to{' '}
                        {activeHandover.incomingName} ({SHIFT_META[activeHandover.shiftTo].label}) ·{' '}
                        {openTasks.length} open task(s) will carry forward automatically.
                      </p>
                    </div>
                  </div>

                  <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={readBackChecked}
                      onChange={(e) => setReadBackChecked(e.target.checked)}
                      className="mt-0.5 rounded border-slate-400 text-teal-700"
                    />
                    <span>
                      I have reviewed the SBAR summary, active alerts, and open clinical tasks and confirm read-back responsibility as{' '}
                      <span className="font-semibold">{actor.displayName}</span>.
                    </span>
                  </label>

                  <input
                    type="text"
                    value={acceptNote}
                    onChange={(e) => setAcceptNote(e.target.value)}
                    placeholder="Optional acceptance / clarification note…"
                    className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg"
                  />

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={!readBackChecked}
                      onClick={async () => {
                        await onAcceptHandover(activeHandover, acceptNote);
                        notify('ok', 'Responsibility accepted and locked. Open tasks carried forward.');
                        setReadBackChecked(false);
                        setAcceptNote('');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      Accept responsibility
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onRejectHandover(activeHandover, acceptNote);
                        notify('ok', 'Handover returned for clarification.');
                        setAcceptNote('');
                      }}
                      className="px-3.5 py-2 text-xs font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap"
                    >
                      Return for clarification
                    </button>
                  </div>
                </div>
              )}

              {/* SBAR Composer */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Structured SBAR handover</h3>
                    <p className="text-xs text-slate-500">
                      Attaches {openTasks.length} open task(s) and {openAlerts.length} active alert(s) to the transfer record.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={draftingSbar}
                    onClick={handleDraftSbar}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {draftingSbar ? 'Drafting SBAR…' : 'Draft SBAR (AI)'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Handing over to shift</label>
                    <select
                      value={shiftTo}
                      onChange={(e) => setShiftTo(e.target.value as ShiftName)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="day">{SHIFT_META.day.label} ({SHIFT_META.day.window})</option>
                      <option value="evening">{SHIFT_META.evening.label} ({SHIFT_META.evening.window})</option>
                      <option value="night">{SHIFT_META.night.label} ({SHIFT_META.night.window})</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Incoming responsible clinician</label>
                    <select
                      value={incomingName}
                      onChange={(e) => setIncomingName(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {WARD_STAFF_DIRECTORY.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name} — {ROLE_LABELS[s.role]}
                        </option>
                      ))}
                      <option value={actor.displayName}>{actor.displayName} (You)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-3">
                  {[
                    { key: 'S', title: 'Situation', val: situation, set: setSituation, placeholder: 'Bed, patient status, acute issue, NEWS2 urgency…' },
                    { key: 'B', title: 'Background', val: background, set: setBackground, placeholder: 'Primary diagnosis, allergies, code status, relevant overnight history…' },
                    { key: 'A', title: 'Assessment', val: assessment, set: setAssessment, placeholder: 'Current stability trend, active alerts, key diagnostic concerns…' },
                    { key: 'R', title: 'Recommendation', val: recommendation, set: setRecommendation, placeholder: 'Prioritized next-shift actions, monitoring cadence, escalation triggers…' },
                  ].map((field) => (
                    <div key={field.key}>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {field.key} — {field.title}
                      </label>
                      <textarea
                        rows={2}
                        value={field.val}
                        onChange={(e) => field.set(e.target.value)}
                        placeholder={field.placeholder}
                        className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  ))}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Key risks to watch</label>
                    <input
                      type="text"
                      value={keyRisks}
                      onChange={(e) => setKeyRisks(e.target.value)}
                      placeholder="Concise immediate risk cues for the incoming team…"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={submittingHo}
                    onClick={() => handleHandoverSave(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {submittingHo ? 'Sending…' : 'Send handover for acceptance'}
                  </button>
                  <button
                    type="button"
                    disabled={submittingHo}
                    onClick={() => handleHandoverSave(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                  >
                    Save draft
                  </button>
                  {aiAssisted && (
                    <span className="text-[11px] text-teal-800">AI-assisted draft — review clinically</span>
                  )}
                </div>
              </div>

              {/* Prior accepted handovers */}
              {handovers.filter((h) => h.status === 'accepted').length > 0 && (
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700">Verified handover archive (immutable)</h4>
                  {handovers
                    .filter((h) => h.status === 'accepted')
                    .map((ho) => (
                      <div key={ho.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                          <span className="font-semibold text-slate-900">
                            {SHIFT_META[ho.shiftFrom].label} → {SHIFT_META[ho.shiftTo].label}
                          </span>
                          <span className="font-mono text-[11px]">{formatTimestamp(ho.updatedAt)}</span>
                        </div>
                        <p className="text-slate-600">
                          From {ho.outgoingName} · Accepted by <span className="font-medium text-slate-900">{ho.acceptedByName || ho.incomingName}</span>
                        </p>
                        <p className="text-slate-700 leading-relaxed">{ho.assessment}</p>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {tab === 'alerts' && (
            <div className="space-y-5">
              {/* Alert List */}
              {alerts.length === 0 ? (
                <p className="text-xs text-slate-500">No alerts recorded for this patient.</p>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                  {alerts.map((al) => {
                    const sla = formatCountdown(al.ackDeadlineMs, nowMs);
                    const isClosed = al.status === 'closed';
                    return (
                      <div key={al.id} className="p-4 space-y-2.5 bg-white">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] mb-1">
                              <span
                                className={`font-semibold ${
                                  al.severity === 'critical'
                                    ? 'text-red-700'
                                    : al.severity === 'urgent'
                                      ? 'text-amber-800'
                                      : 'text-slate-600'
                                }`}
                              >
                                {al.severity === 'critical' ? 'Critical' : al.severity === 'urgent' ? 'Urgent' : 'Advisory'}
                              </span>
                              <span className="text-slate-300">·</span>
                              <span className="text-slate-600">{ALERT_CATEGORY_LABELS[al.category]}</span>
                              <span className="text-slate-300">·</span>
                              <span className="text-slate-600">Status: {al.status}</span>
                              {!isClosed && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className={`font-mono tabular-nums font-medium ${sla.overdue ? 'text-red-700' : 'text-slate-600'}`}>
                                    {sla.label}
                                  </span>
                                </>
                              )}
                            </div>
                            <h4 className="text-sm font-semibold text-slate-900">{al.title}</h4>
                            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{al.details}</p>
                            <p className="text-[11px] text-slate-500 mt-1.5">
                              Routed to: {al.targetDoctorName} &amp; {al.targetNurseName} ·{' '}
                              {al.escalatedTo || ESCALATION_LADDER[al.escalationLevel] || 'Tier 0'}
                            </p>
                          </div>
                        </div>

                        {al.actionTaken && (
                          <p className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                            Action documented: {al.actionTaken}
                          </p>
                        )}

                        {!isClosed && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {al.status === 'open' || al.status === 'escalated' ? (
                              <button
                                type="button"
                                onClick={() => onAckAlert(al)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Acknowledge
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => onEscalateAlert(al)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                              Escalate tier
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setClosingAlertId(al.id);
                                setCloseActionNote(al.actionTaken || '');
                              }}
                              className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
                            >
                              Record action &amp; close
                            </button>
                          </div>
                        )}

                        {closingAlertId === al.id && (
                          <div className="flex flex-col sm:flex-row gap-2 pt-2">
                            <input
                              type="text"
                              value={closeActionNote}
                              onChange={(e) => setCloseActionNote(e.target.value)}
                              placeholder="Document bedside action taken before closing…"
                              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await onCloseAlert(al, closeActionNote);
                                setClosingAlertId(null);
                                setCloseActionNote('');
                              }}
                              className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                            >
                              Confirm close
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Raise New Routed Alert */}
              <form onSubmit={handleAlertSubmit} className="pt-4 border-t border-slate-200 space-y-3">
                <h4 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                  Route new critical alert directly to owners
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select value={newAlertSeverity} onChange={(e) => setNewAlertSeverity(e.target.value as AlertSeverity)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                    <option value="critical">Critical</option>
                    <option value="urgent">Urgent</option>
                    <option value="advisory">Advisory</option>
                  </select>
                  <select value={newAlertCat} onChange={(e) => setNewAlertCat(e.target.value as AlertCategory)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                    {Object.entries(ALERT_CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={newAlertSla}
                    onChange={(e) => setNewAlertSla(Number(e.target.value))}
                    className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    placeholder="SLA (min)"
                  />
                </div>
                <input
                  required
                  value={newAlertTitle}
                  onChange={(e) => setNewAlertTitle(e.target.value)}
                  placeholder="Alert headline (e.g. Troponin I critical: 1.84 ng/mL)"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  value={newAlertDetails}
                  onChange={(e) => setNewAlertDetails(e.target.value)}
                  placeholder="Clinical context or required immediate action…"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg"
                >
                  Raise &amp; route alert
                </button>
              </form>
            </div>
          )}

          {tab === 'tasks' && (
            <div className="space-y-5">
              {tasks.length === 0 ? (
                <p className="text-xs text-slate-500">No tasks assigned for this patient yet.</p>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                  {tasks.map((t) => {
                    const done = t.status === 'completed';
                    return (
                      <div key={t.id} className="p-3.5 flex items-start justify-between gap-3 bg-white">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mb-0.5">
                            <span className={`font-semibold ${t.priority === 'stat' ? 'text-red-700' : t.priority === 'urgent' ? 'text-amber-800' : 'text-slate-600'}`}>
                              {t.priority.toUpperCase()}
                            </span>
                            <span>·</span>
                            <span>{TASK_CATEGORY_LABELS[t.category]}</span>
                            <span>·</span>
                            <span>{t.dueTimeLabel}</span>
                            {t.carryoverCount > 0 && (
                              <>
                                <span>·</span>
                                <span className="font-medium text-amber-800">
                                  Carried ×{t.carryoverCount}
                                </span>
                              </>
                            )}
                          </div>
                          <p className={`text-sm font-medium ${done ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                            {t.title}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Owner: {t.assignedToName} ({t.ownerRole})
                            {done && t.completedByName ? ` · Completed by ${t.completedByName}` : ''}
                          </p>
                        </div>
                        {!done && (
                          <button
                            type="button"
                            onClick={() => onCompleteTask(t, 'Completed and verified at bedside.')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg whitespace-nowrap shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Complete
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <form onSubmit={handleTaskSubmit} className="pt-4 border-t border-slate-200 space-y-3">
                <h4 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-teal-700" />
                  Add pending clinical task
                </h4>
                <input
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Task description (e.g. Repeat BMP at 18:00 to recheck potassium)"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <select value={taskCat} onChange={(e) => setTaskCat(e.target.value as TaskCategory)} className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                    {Object.entries(TASK_CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as TaskPriority)} className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                    <option value="stat">STAT</option>
                    <option value="urgent">Urgent</option>
                    <option value="routine">Routine</option>
                  </select>
                  <select value={taskRole} onChange={(e) => setTaskRole(e.target.value as 'doctor' | 'nurse')} className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                    <option value="doctor">Doctor ({patient.assignedDoctorName.split(' ').slice(-1)[0]})</option>
                    <option value="nurse">Nurse ({patient.assignedNurseName.split(' ')[0]})</option>
                  </select>
                  <input
                    value={taskDue}
                    onChange={(e) => setTaskDue(e.target.value)}
                    placeholder="Due time"
                    className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                >
                  Add task
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
