import React, { useMemo, useState } from 'react';
import { Download, FileClock, Sparkles } from 'lucide-react';
import {
  AuditEventRecord,
  ClinicalAlertRecord,
  EVENT_TYPE_LABELS,
  IncidentReviewRecord,
  PatientRecord,
  SHIFT_META,
  formatTimestamp,
} from '../lib/clinical';

interface SafetyAuditViewProps {
  events: AuditEventRecord[];
  patients: PatientRecord[];
  alerts: ClinicalAlertRecord[];
  reviews: IncidentReviewRecord[];
  onSaveIncidentReview: (params: {
    patientId: string;
    patientLabel: string;
    title: string;
    eventCount: number;
    summary: string;
    timelineHighlights: string[];
    ownershipGaps: string[];
    escalationFindings: string[];
    recommendations: string[];
  }) => Promise<void>;
}

export const SafetyAuditView: React.FC<SafetyAuditViewProps> = ({
  events,
  patients,
  alerts,
  reviews,
  onSaveIncidentReview,
}) => {
  const [patientFilter, setPatientFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'warning' | 'info'>('all');
  const [reconstructing, setReconstructing] = useState(false);
  const [errorText, setErrorText] = useState('');

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (patientFilter !== 'all' && ev.patientId !== patientFilter) return false;
      if (severityFilter !== 'all' && ev.severity !== severityFilter) return false;
      return true;
    });
  }, [events, patientFilter, severityFilter]);

  const handleExportCsv = () => {
    const header = ['Timestamp', 'Patient', 'EventType', 'Severity', 'Shift', 'Actor', 'Role', 'Summary', 'Details'];
    const rows = filteredEvents.map((e) => [
      formatTimestamp(e.createdAt),
      e.patientLabel,
      EVENT_TYPE_LABELS[e.eventType] || e.eventType,
      e.severity,
      SHIFT_META[e.shift].label,
      e.actorName,
      e.actorRole,
      e.summary,
      e.details,
    ]);
    const escapeCell = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
    const csv = [header.join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `wardguard-audit-${patientFilter}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleReconstruct = async () => {
    setErrorText('');
    const targetPatient =
      patientFilter !== 'all' ? patients.find((p) => p.id === patientFilter) : undefined;
    const relevantEvents = filteredEvents.slice(0, 50);
    if (relevantEvents.length === 0) {
      setErrorText('Select a scope containing at least one recorded event.');
      return;
    }

    setReconstructing(true);
    try {
      const resp = await fetch('/api/ai/incident-reconstruction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientLabel: targetPatient
            ? `${targetPatient.roomBed} ${targetPatient.fullName}`
            : 'Ward 4B (All Beds)',
          events: relevantEvents.map((e) => ({
            timestampLabel: formatTimestamp(e.createdAt),
            eventType: e.eventType,
            severity: e.severity,
            actorName: e.actorName,
            actorRole: e.actorRole,
            shift: e.shift,
            summary: e.summary,
            details: e.details,
          })),
          alerts: alerts
            .filter((a) => patientFilter === 'all' || a.patientId === patientFilter)
            .slice(0, 20),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Incident reconstruction failed');

      await onSaveIncidentReview({
        patientId: targetPatient?.id || 'ward-4b',
        patientLabel: targetPatient ? targetPatient.fullName : 'Ward 4B',
        title: data.title,
        eventCount: relevantEvents.length,
        summary: data.summary,
        timelineHighlights: data.timelineHighlights || [],
        ownershipGaps: data.ownershipGaps || [],
        escalationFindings: data.escalationFindings || [],
        recommendations: data.recommendations || [],
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to generate safety review.');
    } finally {
      setReconstructing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 font-mono mb-1">
            Append-only ledger · Objective patient-safety reconstruction
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Audit timeline &amp; incident review
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={filteredEvents.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={reconstructing || filteredEvents.length === 0}
            onClick={handleReconstruct}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {reconstructing ? 'Reconstructing…' : 'Reconstruct incident (AI)'}
          </button>
        </div>
      </div>

      {errorText && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          {errorText}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <select
          value={patientFilter}
          onChange={(e) => setPatientFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="all">All Ward 4B patients &amp; shifts</option>
          {patients.map((p) => (
            <option key={p.id} value={p.id}>
              {p.roomBed} — {p.fullName}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {(['all', 'critical', 'warning', 'info'] as const).map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => setSeverityFilter(sev)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                severityFilter === sev
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {sev === 'all' ? 'All Events' : sev}
            </button>
          ))}
        </div>
      </div>

      {/* Archived Incident Reconstructions */}
      {reviews.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Saved objective reconstructions</h2>
          <div className="space-y-4">
            {reviews.map((rev) => (
              <div key={rev.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500 font-mono mb-1">
                      {rev.patientLabel} · {rev.eventCount} event(s) analyzed · {formatTimestamp(rev.createdAt)}
                    </p>
                    <h3 className="text-base font-semibold text-slate-900">{rev.title}</h3>
                  </div>
                  <span className="text-xs text-slate-500">Reviewed by {rev.createdByName}</span>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">{rev.summary}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 mb-1.5">Chronological milestones</p>
                    <ul className="space-y-1 text-slate-700 list-disc pl-4">
                      {rev.timelineHighlights.map((item, i) => (
                        <li key={i} className="leading-relaxed">{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <p className="font-semibold text-slate-900 mb-1">Ownership &amp; handover findings</p>
                      <ul className="space-y-1 text-slate-700 list-disc pl-4">
                        {rev.ownershipGaps.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 mb-1">Alert &amp; escalation findings</p>
                      <ul className="space-y-1 text-slate-700 list-disc pl-4">
                        {rev.escalationFindings.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 mb-1">System recommendations</p>
                      <ul className="space-y-1 text-teal-900 list-disc pl-4">
                        {rev.recommendations.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Immutable Audit Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredEvents.length === 0 ? (
          <div className="px-6 py-14 text-center max-w-sm mx-auto">
            <FileClock className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900">No audit events recorded yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Every ownership assignment, handover acceptance, alert escalation, and task closure
              writes an immutable record here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 tracking-wide">
                  <th className="py-3 pl-5 pr-3">Timestamp</th>
                  <th className="py-3 px-3">Event</th>
                  <th className="py-3 px-3">Patient</th>
                  <th className="py-3 px-3">Summary &amp; Context</th>
                  <th className="py-3 pl-3 pr-5">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/60">
                    <td className="py-3 pl-5 pr-3 align-top font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                      {formatTimestamp(ev.createdAt)}
                      <div className="font-sans text-slate-400 mt-0.5">
                        {SHIFT_META[ev.shift].label}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          ev.severity === 'critical'
                            ? 'text-red-700'
                            : ev.severity === 'warning'
                              ? 'text-amber-800'
                              : 'text-slate-700'
                        }`}
                      >
                        {EVENT_TYPE_LABELS[ev.eventType] || ev.eventType}
                      </span>
                    </td>
                    <td className="py-3 px-3 align-top whitespace-nowrap font-medium text-slate-900">
                      {ev.patientLabel}
                    </td>
                    <td className="py-3 px-3 align-top max-w-md">
                      <p className="font-medium text-slate-900">{ev.summary}</p>
                      {ev.details && <p className="text-slate-500 mt-0.5 leading-relaxed">{ev.details}</p>}
                    </td>
                    <td className="py-3 pl-3 pr-5 align-top whitespace-nowrap">
                      <p className="font-medium text-slate-800">{ev.actorName}</p>
                      <p className="text-slate-500 mt-0.5">{ev.actorRole}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
