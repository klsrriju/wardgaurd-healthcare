import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  ACUITY_META,
  AcuityTier,
  ClinicalAlertRecord,
  ClinicalTaskRecord,
  PatientRecord,
  SHIFT_META,
  ShiftName,
  WARD_STAFF_DIRECTORY,
} from '../lib/clinical';
import { DOCTOR_SAMPLE_DATASETS, DoctorDatasetKey } from '../lib/doctorDatasets';
import { ClinicianAvatar } from './ClinicianAvatar';

interface WardOverviewViewProps {
  patients: PatientRecord[];
  alerts: ClinicalAlertRecord[];
  tasks: ClinicalTaskRecord[];
  currentShift: ShiftName;
  loading: boolean;
  onSelectPatient: (patient: PatientRecord, initialTab?: 'overview' | 'sbar' | 'alerts' | 'tasks') => void;
  onAdmitPatient: (data: {
    mrn: string;
    fullName: string;
    roomBed: string;
    age: number;
    sex: 'F' | 'M' | 'O';
    diagnosis: string;
    allergies: string;
    codeStatus: 'Full Code' | 'DNR' | 'DNR/DNI' | 'Comfort Care';
    assignedDoctorName: string;
    assignedNurseName: string;
    shiftNotes: string;
    rr: number;
    spo2: number;
    sbp: number;
    hr: number;
    temp: number;
    onOxygen: boolean;
  }) => Promise<void>;
  onSeedDoctorDataset: (key: DoctorDatasetKey | 'all') => Promise<void>;
  onRotateShift: () => Promise<void>;
  onNavigateTab: (tab: 'ward' | 'handovers' | 'alerts' | 'tasks' | 'audit') => void;
}

const HANDOVER_LABEL: Record<PatientRecord['handoverStatus'], { text: string; color: string }> = {
  verified: { text: 'Verified', color: 'text-emerald-700' },
  pending_acceptance: { text: 'Awaiting acceptance', color: 'text-amber-800' },
  draft: { text: 'Draft SBAR', color: 'text-slate-600' },
  unassigned: { text: 'Unassigned', color: 'text-red-700' },
};

export const WardOverviewView: React.FC<WardOverviewViewProps> = ({
  patients,
  alerts,
  tasks,
  currentShift,
  loading,
  onSelectPatient,
  onAdmitPatient,
  onSeedDoctorDataset,
  onRotateShift,
  onNavigateTab,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [doctorFilter, setDoctorFilter] = useState<string>('all');
  const [acuityFilter, setAcuityFilter] = useState<'all' | AcuityTier | 'unverified'>('all');
  const [showAdmitModal, setShowAdmitModal] = useState(false);
  const [showDatasetModal, setShowDatasetModal] = useState(false);
  const [seedingKey, setSeedingKey] = useState<DoctorDatasetKey | 'all' | null>(null);
  const [rotating, setRotating] = useState(false);
  const [admitting, setAdmitting] = useState(false);

  const [form, setForm] = useState({
    mrn: 'MRN-484102',
    fullName: '',
    roomBed: '407-A',
    age: 58,
    sex: 'F' as 'F' | 'M' | 'O',
    diagnosis: '',
    allergies: 'NKDA',
    codeStatus: 'Full Code' as 'Full Code' | 'DNR' | 'DNR/DNI' | 'Comfort Care',
    assignedDoctorName: WARD_STAFF_DIRECTORY[0].name,
    assignedNurseName: `${WARD_STAFF_DIRECTORY[3].name}, ${WARD_STAFF_DIRECTORY[3].credentials}`,
    shiftNotes: '',
    rr: 18,
    spo2: 96,
    sbp: 122,
    hr: 84,
    temp: 37.0,
    onOxygen: false,
  });

  const doctors = useMemo(
    () => WARD_STAFF_DIRECTORY.filter((s) => s.discipline === 'doctor'),
    []
  );

  const scopedPatients = useMemo(() => {
    if (doctorFilter === 'all') return patients;
    return patients.filter((p) => p.assignedDoctorName === doctorFilter);
  }, [patients, doctorFilter]);

  const scopedPatientIds = useMemo(
    () => new Set(scopedPatients.map((p) => p.id)),
    [scopedPatients]
  );

  const activeAlertsByPatient = useMemo(() => {
    const map = new Map<string, number>();
    alerts
      .filter((a) => a.status !== 'closed')
      .forEach((a) => map.set(a.patientId, (map.get(a.patientId) || 0) + 1));
    return map;
  }, [alerts]);

  const openTasksByPatient = useMemo(() => {
    const map = new Map<string, number>();
    tasks
      .filter((t) => t.status !== 'completed')
      .forEach((t) => map.set(t.patientId, (map.get(t.patientId) || 0) + 1));
    return map;
  }, [tasks]);

  const doctorCounts = useMemo(() => {
    const map = new Map<string, { beds: number; alerts: number }>();
    patients.forEach((p) => {
      const prev = map.get(p.assignedDoctorName) || { beds: 0, alerts: 0 };
      map.set(p.assignedDoctorName, {
        beds: prev.beds + 1,
        alerts: prev.alerts + (activeAlertsByPatient.get(p.id) || 0),
      });
    });
    return map;
  }, [patients, activeAlertsByPatient]);

  const stats = useMemo(() => {
    const highRisk = scopedPatients.filter(
      (p) => p.acuityTier === 'high' || p.acuityTier === 'medium'
    ).length;
    const unverified = scopedPatients.filter(
      (p) => !p.ownershipVerified || p.handoverStatus === 'pending_acceptance'
    ).length;
    const scopedAlerts = alerts.filter(
      (a) => a.status !== 'closed' && scopedPatientIds.has(a.patientId)
    );
    const openAlerts = scopedAlerts.length;
    const criticalAlerts = scopedAlerts.filter((a) => a.severity === 'critical').length;
    const scopedTasks = tasks.filter(
      (t) => t.status !== 'completed' && scopedPatientIds.has(t.patientId)
    );
    const openTasks = scopedTasks.length;
    const carriedTasks = scopedTasks.filter((t) => t.status === 'carried_forward').length;
    return { highRisk, unverified, openAlerts, criticalAlerts, openTasks, carriedTasks };
  }, [scopedPatients, scopedPatientIds, alerts, tasks]);

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...scopedPatients]
      .filter((p) => {
        if (acuityFilter === 'unverified') {
          if (p.ownershipVerified && p.handoverStatus !== 'pending_acceptance') return false;
        } else if (acuityFilter !== 'all' && p.acuityTier !== acuityFilter) {
          return false;
        }
        if (!q) return true;
        return (
          p.fullName.toLowerCase().includes(q) ||
          p.roomBed.toLowerCase().includes(q) ||
          p.mrn.toLowerCase().includes(q) ||
          p.diagnosis.toLowerCase().includes(q) ||
          p.assignedDoctorName.toLowerCase().includes(q) ||
          p.assignedNurseName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.news2Score - a.news2Score || a.roomBed.localeCompare(b.roomBed));
  }, [scopedPatients, searchQuery, acuityFilter]);

  const handleSeedDataset = async (key: DoctorDatasetKey | 'all') => {
    setSeedingKey(key);
    try {
      await onSeedDoctorDataset(key);
      if (key !== 'all') {
        const meta = DOCTOR_SAMPLE_DATASETS.find((d) => d.key === key);
        if (meta) setDoctorFilter(meta.doctorName);
      } else {
        setDoctorFilter('all');
      }
      setShowDatasetModal(false);
    } finally {
      setSeedingKey(null);
    }
  };

  const handleRotate = async () => {
    setRotating(true);
    try {
      await onRotateShift();
    } finally {
      setRotating(false);
    }
  };

  const handleAdmitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.diagnosis.trim()) return;
    setAdmitting(true);
    try {
      await onAdmitPatient(form);
      setShowAdmitModal(false);
      setForm((prev) => ({
        ...prev,
        mrn: `MRN-${Math.floor(484000 + Math.random() * 5000)}`,
        fullName: '',
        diagnosis: '',
        shiftNotes: '',
      }));
    } finally {
      setAdmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact Header & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 font-mono tabular-nums mb-1">
            Ward 4B · {SHIFT_META[currentShift].label} · {SHIFT_META[currentShift].window}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Inpatient census &amp; ownership
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowDatasetModal(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5" />
            Doctor datasets
          </button>
          {patients.length > 0 && (
            <button
              type="button"
              onClick={handleRotate}
              disabled={rotating}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} />
              {rotating
                ? 'Rotating…'
                : `Rotate to ${SHIFT_META[SHIFT_META[currentShift].next].label.replace(' Shift', '')}`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAdmitModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Admit patient
          </button>
        </div>
      </div>

      {/* Doctor Caseload Switcher */}
      {patients.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setDoctorFilter('all')}
            className={`text-left px-4 py-3 rounded-xl border transition-colors ${
              doctorFilter === 'all'
                ? 'bg-teal-50/70 border-teal-300 text-teal-950'
                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-900'
            }`}
          >
            <p className="text-xs font-semibold truncate">All Ward Doctors</p>
            <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
              {patients.length} beds · {alerts.filter((a) => a.status !== 'closed').length} alerts
            </p>
          </button>

          {doctors.map((doc) => {
            const count = doctorCounts.get(doc.name) || { beds: 0, alerts: 0 };
            const active = doctorFilter === doc.name;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => setDoctorFilter(doc.name)}
                className={`text-left px-4 py-3 rounded-xl border transition-colors flex items-center gap-3 ${
                  active
                    ? 'bg-teal-50/70 border-teal-300 text-teal-950'
                    : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-900'
                }`}
              >
                <ClinicianAvatar name={doc.name} src={doc.photoUrl} size="sm" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{doc.name}</p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {count.beds} {count.beds === 1 ? 'bed' : 'beds'} ·{' '}
                    <span className={count.alerts > 0 ? 'text-red-700 font-medium' : ''}>
                      {count.alerts} {count.alerts === 1 ? 'alert' : 'alerts'}
                    </span>
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Single-Row Divided Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <button
          type="button"
          onClick={() => setAcuityFilter(acuityFilter === 'high' ? 'all' : 'high')}
          className="text-left px-5 py-4 hover:bg-slate-50 transition-colors"
        >
          <p className="text-xs text-slate-500 mb-1">Watch &amp; high risk</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.highRisk}
            <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">
              of {scopedPatients.length} beds
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('handovers')}
          className="text-left px-5 py-4 hover:bg-slate-50 transition-colors"
        >
          <p className="text-xs text-slate-500 mb-1">Pending handover / verification</p>
          <p className="text-2xl font-semibold text-amber-800 font-mono tabular-nums">
            {stats.unverified}
            <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">
              awaiting sign-off
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('alerts')}
          className="text-left px-5 py-4 hover:bg-slate-50 transition-colors"
        >
          <p className="text-xs text-slate-500 mb-1">Active routed alerts</p>
          <p className="text-2xl font-semibold text-red-700 font-mono tabular-nums">
            {stats.openAlerts}
            <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">
              {stats.criticalAlerts} critical
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('tasks')}
          className="text-left px-5 py-4 hover:bg-slate-50 transition-colors"
        >
          <p className="text-xs text-slate-500 mb-1">Outstanding tasks</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.openTasks}
            <span className="text-xs font-sans font-normal text-slate-500 ml-1.5">
              {stats.carriedTasks} carried forward
            </span>
          </p>
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: 'All Beds' },
              { id: 'high', label: 'High Risk' },
              { id: 'medium', label: 'Elevated' },
              { id: 'unverified', label: 'Needs Sign-off' },
              { id: 'low', label: 'Stable' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAcuityFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                acuityFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search bed, patient, doctor, nurse…"
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
          />
        </div>
      </div>

      {/* Main Ward Census Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-100">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="px-5 py-4 flex items-center justify-between gap-4">
                <div className="h-4 w-48 bg-slate-100 rounded animate-pulse" />
                <div className="h-4 w-36 bg-slate-100 rounded animate-pulse" />
                <div className="h-4 w-24 bg-slate-100 rounded animate-pulse" />
              </div>
            ))}
          </div>
        ) : patients.length === 0 ? (
          <div className="px-6 py-12 space-y-6">
            <div className="text-center max-w-lg mx-auto">
              <Database className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
              <h2 className="text-base font-semibold text-slate-900 mb-1">
                Load a sample database by doctor
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Choose an individual physician panel below or load all three together to populate
                realistic beds, vitals, routed alerts, pending SBAR handovers, and carried tasks.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-4xl mx-auto">
              {DOCTOR_SAMPLE_DATASETS.map((ds) => {
                const staff = WARD_STAFF_DIRECTORY.find((s) => s.name === ds.doctorName);
                const busy = seedingKey === ds.key;
                return (
                  <div
                    key={ds.key}
                    className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4 bg-slate-50/40"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2.5">
                        <ClinicianAvatar name={ds.doctorName} src={staff?.photoUrl} size="md" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {ds.doctorName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{ds.specialty}</p>
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{ds.summary}</p>
                      <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {ds.bedCount} beds · {ds.alertCount} alerts · {ds.taskCount} tasks
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={seedingKey !== null}
                      onClick={() => handleSeedDataset(ds.key)}
                      className="w-full px-3 py-2 text-xs font-medium text-teal-800 bg-white border border-teal-300 hover:bg-teal-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {busy ? 'Loading panel…' : `Load ${ds.doctorName.split(' ').slice(-1)[0]} panel`}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                disabled={seedingKey !== null}
                onClick={() => handleSeedDataset('all')}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
              >
                {seedingKey === 'all' ? 'Loading all panels…' : 'Load all 3 doctor panels (11 beds)'}
              </button>
              <button
                type="button"
                onClick={() => setShowAdmitModal(true)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                Admit patient manually
              </button>
            </div>
          </div>
        ) : filteredPatients.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <p className="text-sm text-slate-600">
              No patients match your current doctor, search, or acuity filter.
            </p>
            {doctorFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setShowDatasetModal(true)}
                className="px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg"
              >
                Load sample database for {doctorFilter}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 tracking-wide">
                  <th className="py-3 pl-5 pr-3">Bed &amp; Patient</th>
                  <th className="py-3 px-3">NEWS2 &amp; Risk</th>
                  <th className="py-3 px-3">Responsible Doctor</th>
                  <th className="py-3 px-3">Responsible Nurse</th>
                  <th className="py-3 px-3">Handover State</th>
                  <th className="py-3 px-3 text-right">Alerts / Tasks</th>
                  <th className="py-3 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredPatients.map((pt) => {
                  const acuity = ACUITY_META[pt.acuityTier];
                  const ho = HANDOVER_LABEL[pt.handoverStatus];
                  const ptAlerts = activeAlertsByPatient.get(pt.id) || 0;
                  const ptTasks = openTasksByPatient.get(pt.id) || 0;

                  return (
                    <tr
                      key={pt.id}
                      onClick={() => onSelectPatient(pt, 'overview')}
                      className="hover:bg-slate-50/90 cursor-pointer transition-colors group"
                    >
                      <td className="py-3.5 pl-5 pr-3 align-top">
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {pt.roomBed}
                          </span>
                          <span className="font-medium text-slate-900 group-hover:text-teal-800 transition-colors">
                            {pt.fullName}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-1 max-w-xs">
                          {pt.age}
                          {pt.sex} · {pt.mrn} · {pt.diagnosis}
                        </p>
                      </td>

                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div className="flex items-baseline gap-2">
                          <span className={`font-mono text-sm font-semibold tabular-nums ${acuity.textClass}`}>
                            {pt.news2Score}
                          </span>
                          <span className={`text-xs font-medium ${acuity.textClass}`}>
                            {acuity.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                          SpO2 {pt.vitals.spo2}% · HR {pt.vitals.hr} · BP {pt.vitals.sbp}
                        </p>
                      </td>

                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <ClinicianAvatar name={pt.assignedDoctorName} size="sm" />
                          <span className="text-xs font-medium text-slate-800">
                            {pt.assignedDoctorName}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <ClinicianAvatar name={pt.assignedNurseName} size="sm" />
                          <span className="text-xs font-medium text-slate-800">
                            {pt.assignedNurseName}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div className={`inline-flex items-center gap-1.5 text-xs font-medium ${ho.color}`}>
                          {pt.handoverStatus === 'verified' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : pt.handoverStatus === 'pending_acceptance' ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          ) : null}
                          <span>{ho.text}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {pt.ownershipVerified ? 'Ownership verified' : 'Verification pending'}
                        </p>
                      </td>

                      <td className="py-3.5 px-3 align-top text-right whitespace-nowrap font-mono text-xs tabular-nums">
                        <span className={ptAlerts > 0 ? 'font-semibold text-red-700' : 'text-slate-400'}>
                          {ptAlerts} {ptAlerts === 1 ? 'alert' : 'alerts'}
                        </span>
                        <span className="text-slate-300 mx-1.5">·</span>
                        <span className={ptTasks > 0 ? 'font-medium text-slate-800' : 'text-slate-400'}>
                          {ptTasks} {ptTasks === 1 ? 'task' : 'tasks'}
                        </span>
                      </td>

                      <td className="py-3.5 pl-3 pr-5 align-top text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectPatient(pt, 'sbar');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded-md transition-colors whitespace-nowrap"
                        >
                          SBAR
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Doctor Sample Datasets Modal */}
      {showDatasetModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Sample databases by doctor</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Load or refresh specialty-specific inpatient caseloads in Firestore. Existing records outside the selected panel stay intact.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDatasetModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
                aria-label="Close sample datasets dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {DOCTOR_SAMPLE_DATASETS.map((ds) => {
                const staff = WARD_STAFF_DIRECTORY.find((s) => s.name === ds.doctorName);
                const busy = seedingKey === ds.key;
                return (
                  <div
                    key={ds.key}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <ClinicianAvatar name={ds.doctorName} src={staff?.photoUrl} size="md" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900">{ds.doctorName}</p>
                          <span className="text-xs text-slate-400">·</span>
                          <span className="text-xs text-teal-800 font-medium">{ds.specialty}</span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{ds.summary}</p>
                        <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
                          {ds.bedCount} beds · {ds.alertCount} alerts · {ds.taskCount} tasks · 1 pending SBAR
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={seedingKey !== null}
                      onClick={() => handleSeedDataset(ds.key)}
                      className="px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0"
                    >
                      {busy ? 'Loading…' : 'Load panel'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-500">
                Uses deterministic bed IDs so reloading a doctor panel refreshes cleanly without duplicate rows.
              </p>
              <button
                type="button"
                disabled={seedingKey !== null}
                onClick={() => handleSeedDataset('all')}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
              >
                {seedingKey === 'all' ? 'Loading all…' : 'Load all 3 panels (11 beds)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admit Patient Modal */}
      {showAdmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Admit inpatient to Ward 4B</h2>
                <p className="text-xs text-slate-500">Assign named physician and nurse ownership at admission.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdmitModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100"
                aria-label="Close admit form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdmitSubmit} className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full name</label>
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Patient full name"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Room / Bed</label>
                  <input
                    required
                    value={form.roomBed}
                    onChange={(e) => setForm({ ...form, roomBed: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">MRN</label>
                  <input
                    required
                    value={form.mrn}
                    onChange={(e) => setForm({ ...form, mrn: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Age</label>
                  <input
                    type="number"
                    min={0}
                    max={125}
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Sex</label>
                  <select
                    value={form.sex}
                    onChange={(e) => setForm({ ...form, sex: e.target.value as 'F' | 'M' | 'O' })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="F">Female</option>
                    <option value="M">Male</option>
                    <option value="O">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Code status</label>
                  <select
                    value={form.codeStatus}
                    onChange={(e) => setForm({ ...form, codeStatus: e.target.value as typeof form.codeStatus })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Full Code">Full Code</option>
                    <option value="DNR">DNR</option>
                    <option value="DNR/DNI">DNR/DNI</option>
                    <option value="Comfort Care">Comfort Care</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Primary diagnosis</label>
                  <input
                    required
                    value={form.diagnosis}
                    onChange={(e) => setForm({ ...form, diagnosis: e.target.value })}
                    placeholder="e.g. Community-acquired pneumonia"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Allergies</label>
                  <input
                    value={form.allergies}
                    onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Responsible doctor</label>
                  <select
                    value={form.assignedDoctorName}
                    onChange={(e) => setForm({ ...form, assignedDoctorName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {WARD_STAFF_DIRECTORY.filter((s) => s.discipline === 'doctor').map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name} ({s.credentials})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Responsible nurse</label>
                  <select
                    value={form.assignedNurseName}
                    onChange={(e) => setForm({ ...form, assignedNurseName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {WARD_STAFF_DIRECTORY.filter((s) => s.discipline === 'nurse').map((s) => (
                      <option key={s.id} value={`${s.name}, ${s.credentials}`}>
                        {s.name}, {s.credentials}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <p className="text-xs font-medium text-slate-700 mb-2">Baseline vitals (auto-computes NEWS2)</p>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-500">RR</label>
                    <input type="number" value={form.rr} onChange={(e) => setForm({ ...form, rr: Number(e.target.value) })} className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500">SpO2 %</label>
                    <input type="number" value={form.spo2} onChange={(e) => setForm({ ...form, spo2: Number(e.target.value) })} className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500">SBP</label>
                    <input type="number" value={form.sbp} onChange={(e) => setForm({ ...form, sbp: Number(e.target.value) })} className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500">HR</label>
                    <input type="number" value={form.hr} onChange={(e) => setForm({ ...form, hr: Number(e.target.value) })} className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500">Temp °C</label>
                    <input type="number" step="0.1" value={form.temp} onChange={(e) => setForm({ ...form, temp: Number(e.target.value) })} className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md" />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                      <input type="checkbox" checked={form.onOxygen} onChange={(e) => setForm({ ...form, onOxygen: e.target.checked })} className="rounded border-slate-300 text-teal-700" />
                      On O2
                    </label>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Initial shift notes</label>
                <textarea
                  rows={2}
                  value={form.shiftNotes}
                  onChange={(e) => setForm({ ...form, shiftNotes: e.target.value })}
                  placeholder="Key clinical context or immediate orders…"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdmitModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={admitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
                >
                  {admitting ? 'Admitting…' : 'Confirm admission'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
