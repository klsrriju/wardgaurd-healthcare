import React, { useMemo, useState } from 'react';
import { ArrowUpRight, BellRing, Check, Plus, X } from 'lucide-react';
import {
  ALERT_CATEGORY_LABELS,
  AlertCategory,
  AlertSeverity,
  ClinicalAlertRecord,
  ESCALATION_LADDER,
  PatientRecord,
  formatClockMs,
  formatCountdown,
} from '../lib/clinical';

interface AlertsQueueViewProps {
  alerts: ClinicalAlertRecord[];
  patients: PatientRecord[];
  nowMs: number;
  onAckAlert: (alert: ClinicalAlertRecord) => Promise<void>;
  onEscalateAlert: (alert: ClinicalAlertRecord) => Promise<void>;
  onCloseAlert: (alert: ClinicalAlertRecord, actionTaken: string) => Promise<void>;
  onRaiseAlert: (params: {
    patient: PatientRecord;
    severity: AlertSeverity;
    category: AlertCategory;
    title: string;
    details: string;
    source: string;
    slaMinutes: number;
  }) => Promise<void>;
  onOpenPatient: (patientId: string) => void;
}

export const AlertsQueueView: React.FC<AlertsQueueViewProps> = ({
  alerts,
  patients,
  nowMs,
  onAckAlert,
  onEscalateAlert,
  onCloseAlert,
  onRaiseAlert,
  onOpenPatient,
}) => {
  const [filter, setFilter] = useState<'active' | 'overdue' | 'critical' | 'closed'>('active');
  const [closingId, setClosingId] = useState<string | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [form, setForm] = useState({
    patientId: patients[0]?.id || '',
    severity: 'critical' as AlertSeverity,
    category: 'critical_lab' as AlertCategory,
    title: '',
    details: '',
    slaMinutes: 15,
  });

  const sortedAlerts = useMemo(() => {
    const filtered = alerts.filter((a) => {
      const overdue = a.status !== 'closed' && a.ackDeadlineMs <= nowMs;
      if (filter === 'active') return a.status !== 'closed';
      if (filter === 'overdue') return overdue;
      if (filter === 'critical') return a.status !== 'closed' && a.severity === 'critical';
      return a.status === 'closed';
    });
    return filtered.sort((a, b) => {
      const aOverdue = a.status !== 'closed' && a.ackDeadlineMs <= nowMs ? 1 : 0;
      const bOverdue = b.status !== 'closed' && b.ackDeadlineMs <= nowMs ? 1 : 0;
      if (bOverdue !== aOverdue) return bOverdue - aOverdue;
      return a.ackDeadlineMs - b.ackDeadlineMs;
    });
  }, [alerts, filter, nowMs]);

  const counts = useMemo(() => {
    const active = alerts.filter((a) => a.status !== 'closed').length;
    const overdue = alerts.filter((a) => a.status !== 'closed' && a.ackDeadlineMs <= nowMs).length;
    const critical = alerts.filter((a) => a.status !== 'closed' && a.severity === 'critical').length;
    const closed = alerts.filter((a) => a.status === 'closed').length;
    return { active, overdue, critical, closed };
  }, [alerts, nowMs]);

  const handleRaiseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = patients.find((p) => p.id === (form.patientId || patients[0]?.id));
    if (!target || !form.title.trim()) return;
    await onRaiseAlert({
      patient: target,
      severity: form.severity,
      category: form.category,
      title: form.title,
      details: form.details,
      source: form.category === 'critical_lab' ? 'Core Laboratory' : 'Ward Direct Routing',
      slaMinutes: form.slaMinutes,
    });
    setForm({ ...form, title: '', details: '' });
    setShowCreate(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 font-mono mb-1">
            Direct clinician routing · SLA escalation ladder
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Critical alerts &amp; escalations
          </h1>
        </div>
        <button
          type="button"
          disabled={patients.length === 0}
          onClick={() => {
            setForm((prev) => ({ ...prev, patientId: prev.patientId || patients[0]?.id || '' }));
            setShowCreate(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Raise alert
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto">
        {(
          [
            { id: 'active', label: `Active (${counts.active})` },
            { id: 'overdue', label: `SLA Breached (${counts.overdue})` },
            { id: 'critical', label: `Critical (${counts.critical})` },
            { id: 'closed', label: `Closed (${counts.closed})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              filter === t.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Alerts List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {sortedAlerts.length === 0 ? (
          <div className="px-6 py-16 text-center max-w-sm mx-auto">
            <BellRing className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900">No alerts in this view</p>
            <p className="text-xs text-slate-500 mt-1">
              Critical lab values, deterioration triggers, and overdue medications routed to named
              owners appear here with SLA timers.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {sortedAlerts.map((al) => {
              const sla = formatCountdown(al.ackDeadlineMs, nowMs);
              const isClosed = al.status === 'closed';
              return (
                <div key={al.id} className="p-5 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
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
                        <button
                          type="button"
                          onClick={() => onOpenPatient(al.patientId)}
                          className="font-mono font-semibold text-teal-800 hover:underline tabular-nums"
                        >
                          {al.roomBed} {al.patientLabel}
                        </button>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500">{al.source}</span>
                      </div>

                      <h3 className="text-base font-semibold text-slate-900">{al.title}</h3>
                      <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">{al.details}</p>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 pt-1">
                        <span>
                          Routed to <span className="font-medium text-slate-800">{al.targetDoctorName}</span> &amp;{' '}
                          <span className="font-medium text-slate-800">{al.targetNurseName}</span>
                        </span>
                        <span className="text-slate-300">·</span>
                        <span>
                          {al.escalatedTo || ESCALATION_LADDER[al.escalationLevel] || 'Tier 0'}
                        </span>
                        {al.acknowledgedByName && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="text-emerald-800">
                              Ack by {al.acknowledgedByName} at {formatClockMs(al.acknowledgedAtMs || 0)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col lg:items-end gap-2 shrink-0">
                      {!isClosed ? (
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            sla.overdue ? 'text-red-700' : 'text-slate-700'
                          }`}
                        >
                          {sla.label}
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-emerald-700">
                          Closed by {al.closedByName || 'Clinician'}
                        </span>
                      )}

                      {!isClosed && (
                        <div className="flex flex-wrap items-center gap-2">
                          {(al.status === 'open' || al.status === 'escalated') && (
                            <button
                              type="button"
                              onClick={() => onAckAlert(al)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Acknowledge
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEscalateAlert(al)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg whitespace-nowrap"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                            Escalate
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setClosingId(al.id);
                              setActionNote(al.actionTaken || '');
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                          >
                            Close with action
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {al.actionTaken && (
                    <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                      <span className="font-semibold">Documented action: </span>
                      {al.actionTaken}
                    </div>
                  )}

                  {closingId === al.id && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        value={actionNote}
                        onChange={(e) => setActionNote(e.target.value)}
                        placeholder="Describe clinical assessment or intervention completed…"
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await onCloseAlert(al, actionNote);
                          setClosingId(null);
                          setActionNote('');
                        }}
                        className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                      >
                        Confirm closure
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Alert Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Route clinical alert</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRaiseSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Patient</label>
                <select
                  value={form.patientId}
                  onChange={(e) => setForm({ ...form, patientId: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.roomBed} — {p.fullName} (Dr: {p.assignedDoctorName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Severity</label>
                  <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value as AlertSeverity })} className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                    <option value="critical">Critical</option>
                    <option value="urgent">Urgent</option>
                    <option value="advisory">Advisory</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as AlertCategory })} className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                    {Object.entries(ALERT_CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">SLA (min)</label>
                  <input type="number" min={1} max={240} value={form.slaMinutes} onChange={(e) => setForm({ ...form, slaMinutes: Number(e.target.value) })} className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Alert headline</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Critical lactate 4.8 mmol/L"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Clinical details</label>
                <textarea
                  rows={2}
                  value={form.details}
                  onChange={(e) => setForm({ ...form, details: e.target.value })}
                  placeholder="Specify value, trend, and recommended immediate action…"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg">
                  Route alert to owners
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
