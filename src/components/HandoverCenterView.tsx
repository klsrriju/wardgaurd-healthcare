import React, { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Printer, Sparkles } from 'lucide-react';
import {
  ClinicalTaskRecord,
  ClinicianProfile,
  HandoverRecord,
  PatientRecord,
  SHIFT_META,
  formatTimestamp,
} from '../lib/clinical';

interface HandoverCenterViewProps {
  actor: ClinicianProfile;
  handovers: HandoverRecord[];
  patients: PatientRecord[];
  tasks: ClinicalTaskRecord[];
  onAcceptHandover: (handover: HandoverRecord, note: string) => Promise<void>;
  onRejectHandover: (handover: HandoverRecord, note: string) => Promise<void>;
  onOpenPatientSbar: (patientId: string) => void;
}

export const HandoverCenterView: React.FC<HandoverCenterViewProps> = ({
  actor,
  handovers,
  patients,
  tasks,
  onAcceptHandover,
  onRejectHandover,
  onOpenPatientSbar,
}) => {
  const [filter, setFilter] = useState<'pending' | 'accepted' | 'draft'>('pending');
  const [confirmedMap, setConfirmedMap] = useState<Record<string, boolean>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});

  const visible = useMemo(() => {
    return handovers.filter((h) => {
      if (filter === 'pending') return h.status === 'pending_acceptance';
      if (filter === 'accepted') return h.status === 'accepted';
      return h.status === 'draft' || h.status === 'rejected';
    });
  }, [handovers, filter]);

  const counts = useMemo(
    () => ({
      pending: handovers.filter((h) => h.status === 'pending_acceptance').length,
      accepted: handovers.filter((h) => h.status === 'accepted').length,
      draft: handovers.filter((h) => h.status === 'draft' || h.status === 'rejected').length,
    }),
    [handovers]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 font-mono mb-1">
            Structured SBAR transfer · Digital read-back acceptance
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Shift handover center
          </h1>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
        >
          <Printer className="w-3.5 h-3.5" />
          Print shift sheet
        </button>
      </div>

      <div className="no-print flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(
          [
            { id: 'pending', label: `Awaiting Acceptance (${counts.pending})` },
            { id: 'accepted', label: `Accepted Archive (${counts.accepted})` },
            { id: 'draft', label: `Drafts / Returned (${counts.draft})` },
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

      {visible.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center max-w-md mx-auto">
          <ClipboardCheck className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-900">
            {filter === 'pending'
              ? 'No handovers awaiting acceptance'
              : filter === 'accepted'
                ? 'No accepted handovers archived yet'
                : 'No draft or returned handovers'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Open any patient row from Ward Census to draft an AI-assisted SBAR handover and send it
            to the incoming shift team.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((ho) => {
            const patientOpenTasks = tasks.filter(
              (t) => t.patientId === ho.patientId && t.status !== 'completed'
            );
            const ptExists = patients.some((p) => p.id === ho.patientId);
            const isChecked = !!confirmedMap[ho.id];
            const isAccepted = ho.status === 'accepted';

            return (
              <div
                key={ho.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                      <button
                        type="button"
                        onClick={() => onOpenPatientSbar(ho.patientId)}
                        className="font-mono font-semibold text-teal-800 hover:underline tabular-nums"
                      >
                        {ho.roomBed} {ho.patientLabel}
                      </button>
                      <span>·</span>
                      <span>
                        {SHIFT_META[ho.shiftFrom].label} → {SHIFT_META[ho.shiftTo].label}
                      </span>
                      {ho.aiAssisted && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-teal-800">
                            <Sparkles className="w-3 h-3" />
                            AI-assisted
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">
                      Outgoing: <span className="font-medium text-slate-900">{ho.outgoingName}</span> ({ho.outgoingRole})
                      <span className="mx-2 text-slate-300">→</span>
                      Incoming: <span className="font-medium text-slate-900">{ho.acceptedByName || ho.incomingName}</span>
                    </p>
                  </div>
                  <div className="text-xs sm:text-right shrink-0">
                    {isAccepted ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Accepted &amp; locked
                      </span>
                    ) : (
                      <span className="font-medium text-amber-800">
                        {ho.status === 'pending_acceptance' ? 'Awaiting sign-off' : ho.status}
                      </span>
                    )}
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                      {formatTimestamp(ho.updatedAt)}
                    </p>
                  </div>
                </div>

                {/* SBAR Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 mb-1">S — Situation</p>
                    <p className="text-slate-700 leading-relaxed">{ho.situation}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 mb-1">B — Background</p>
                    <p className="text-slate-700 leading-relaxed">{ho.background}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 mb-1">A — Assessment</p>
                    <p className="text-slate-700 leading-relaxed">{ho.assessment}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 mb-1">R — Recommendation</p>
                    <p className="text-slate-700 leading-relaxed">{ho.recommendation}</p>
                  </div>
                </div>

                {ho.keyRisks && (
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    <span className="font-semibold text-slate-900">Key risks: </span>
                    {ho.keyRisks}
                  </p>
                )}

                {isAccepted && ho.acceptanceNote && (
                  <p className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                    <span className="font-semibold">Acceptance note: </span>
                    {ho.acceptanceNote}
                  </p>
                )}

                {ho.status === 'pending_acceptance' && ptExists && (
                  <div className="no-print pt-3 border-t border-slate-100 space-y-3">
                    <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) =>
                          setConfirmedMap((prev) => ({ ...prev, [ho.id]: e.target.checked }))
                        }
                        className="mt-0.5 rounded border-slate-300 text-teal-700"
                      />
                      <span>
                        Confirm read-back and accept responsibility as{' '}
                        <span className="font-semibold text-slate-900">{actor.displayName}</span> (
                        {patientOpenTasks.length} pending task(s) will carry forward into{' '}
                        {SHIFT_META[ho.shiftTo].label}).
                      </span>
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={noteMap[ho.id] || ''}
                        onChange={(e) =>
                          setNoteMap((prev) => ({ ...prev, [ho.id]: e.target.value }))
                        }
                        placeholder="Optional read-back note…"
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={!isChecked}
                        onClick={() => onAcceptHandover(ho, noteMap[ho.id] || '')}
                        className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                      >
                        Accept responsibility
                      </button>
                      <button
                        type="button"
                        onClick={() => onRejectHandover(ho, noteMap[ho.id] || '')}
                        className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                      >
                        Return
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
