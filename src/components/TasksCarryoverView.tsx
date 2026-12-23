import React, { useMemo, useState } from 'react';
import { Check, CheckSquare, Plus, X } from 'lucide-react';
import {
  ClinicalTaskRecord,
  PatientRecord,
  SHIFT_META,
  TASK_CATEGORY_LABELS,
  TaskCategory,
  TaskPriority,
} from '../lib/clinical';

interface TasksCarryoverViewProps {
  tasks: ClinicalTaskRecord[];
  patients: PatientRecord[];
  onCompleteTask: (task: ClinicalTaskRecord, note: string) => Promise<void>;
  onCreateTask: (params: {
    patient: PatientRecord;
    title: string;
    category: TaskCategory;
    priority: TaskPriority;
    ownerRole: 'doctor' | 'nurse';
    dueTimeLabel: string;
  }) => Promise<void>;
  onOpenPatient: (patientId: string) => void;
}

export const TasksCarryoverView: React.FC<TasksCarryoverViewProps> = ({
  tasks,
  patients,
  onCompleteTask,
  onCreateTask,
  onOpenPatient,
}) => {
  const [filter, setFilter] = useState<'open' | 'carried' | 'doctor' | 'nurse' | 'completed'>('open');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    patientId: patients[0]?.id || '',
    title: '',
    category: 'lab' as TaskCategory,
    priority: 'urgent' as TaskPriority,
    ownerRole: 'doctor' as 'doctor' | 'nurse',
    dueTimeLabel: 'This shift',
  });

  const filteredTasks = useMemo(() => {
    const priorityRank: Record<TaskPriority, number> = { stat: 0, urgent: 1, routine: 2 };
    return tasks
      .filter((t) => {
        if (filter === 'open') return t.status !== 'completed';
        if (filter === 'carried') return t.status === 'carried_forward';
        if (filter === 'doctor') return t.status !== 'completed' && t.ownerRole === 'doctor';
        if (filter === 'nurse') return t.status !== 'completed' && t.ownerRole === 'nurse';
        return t.status === 'completed';
      })
      .sort((a, b) => {
        if (b.carryoverCount !== a.carryoverCount) return b.carryoverCount - a.carryoverCount;
        return priorityRank[a.priority] - priorityRank[b.priority];
      });
  }, [tasks, filter]);

  const counts = useMemo(
    () => ({
      open: tasks.filter((t) => t.status !== 'completed').length,
      carried: tasks.filter((t) => t.status === 'carried_forward').length,
      doctor: tasks.filter((t) => t.status !== 'completed' && t.ownerRole === 'doctor').length,
      nurse: tasks.filter((t) => t.status !== 'completed' && t.ownerRole === 'nurse').length,
      completed: tasks.filter((t) => t.status === 'completed').length,
    }),
    [tasks]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = patients.find((p) => p.id === (form.patientId || patients[0]?.id));
    if (!target || !form.title.trim()) return;
    await onCreateTask({
      patient: target,
      title: form.title,
      category: form.category,
      priority: form.priority,
      ownerRole: form.ownerRole,
      dueTimeLabel: form.dueTimeLabel,
    });
    setForm({ ...form, title: '' });
    setShowCreate(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 font-mono mb-1">
            Live clinical task list · Automatic shift carryover tracking
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Tasks &amp; shift carryover
          </h1>
        </div>
        <button
          type="button"
          disabled={patients.length === 0}
          onClick={() => {
            setForm((prev) => ({ ...prev, patientId: prev.patientId || patients[0]?.id || '' }));
            setShowCreate(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Add task
        </button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto">
        {(
          [
            { id: 'open', label: `All Open (${counts.open})` },
            { id: 'carried', label: `Carried Forward (${counts.carried})` },
            { id: 'doctor', label: `Doctor (${counts.doctor})` },
            { id: 'nurse', label: `Nurse (${counts.nurse})` },
            { id: 'completed', label: `Completed (${counts.completed})` },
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

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredTasks.length === 0 ? (
          <div className="px-6 py-16 text-center max-w-sm mx-auto">
            <CheckSquare className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900">No tasks in this category</p>
            <p className="text-xs text-slate-500 mt-1">
              Pending labs, overdue medications, imaging follow-ups, and consults carry forward
              across shift handovers until completed.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 tracking-wide">
                  <th className="py-3 pl-5 pr-3">Task &amp; Priority</th>
                  <th className="py-3 px-3">Patient</th>
                  <th className="py-3 px-3">Assigned Owner</th>
                  <th className="py-3 px-3">Due / Shift</th>
                  <th className="py-3 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredTasks.map((t) => {
                  const done = t.status === 'completed';
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 pl-5 pr-3 align-top">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] mb-0.5">
                          <span
                            className={`font-semibold ${
                              t.priority === 'stat'
                                ? 'text-red-700'
                                : t.priority === 'urgent'
                                  ? 'text-amber-800'
                                  : 'text-slate-600'
                            }`}
                          >
                            {t.priority.toUpperCase()}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-500">{TASK_CATEGORY_LABELS[t.category]}</span>
                          {t.carryoverCount > 0 && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="font-medium text-amber-800">
                                Carried forward ×{t.carryoverCount}
                              </span>
                            </>
                          )}
                        </div>
                        <p className={`text-sm font-medium ${done ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                          {t.title}
                        </p>
                      </td>

                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenPatient(t.patientId)}
                          className="font-mono font-semibold text-teal-800 hover:underline tabular-nums"
                        >
                          {t.roomBed}
                        </button>
                        <p className="text-slate-600 mt-0.5">{t.patientLabel}</p>
                      </td>

                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <p className="font-medium text-slate-900">{t.assignedToName}</p>
                        <p className="text-slate-500 capitalize mt-0.5">{t.ownerRole}</p>
                      </td>

                      <td className="py-3.5 px-3 align-top whitespace-nowrap font-mono tabular-nums text-slate-600">
                        <p>{t.dueTimeLabel}</p>
                        <p className="text-[11px] text-slate-500 font-sans mt-0.5">
                          {SHIFT_META[t.shiftCurrent].label}
                        </p>
                      </td>

                      <td className="py-3.5 pl-3 pr-5 align-top text-right whitespace-nowrap">
                        {done ? (
                          <span className="text-emerald-700 font-medium">
                            Done · {t.completedByName || 'Clinician'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onCompleteTask(t, 'Completed during shift.')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Complete
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Add clinical task</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Patient</label>
                <select value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.roomBed} — {p.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Task description</label>
                <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Repeat troponin I at 16:00" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as TaskCategory })} className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                  {Object.entries(TASK_CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })} className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                  <option value="stat">STAT</option>
                  <option value="urgent">Urgent</option>
                  <option value="routine">Routine</option>
                </select>
                <select value={form.ownerRole} onChange={(e) => setForm({ ...form, ownerRole: e.target.value as 'doctor' | 'nurse' })} className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                  <option value="doctor">Doctor</option>
                  <option value="nurse">Nurse</option>
                </select>
                <input value={form.dueTimeLabel} onChange={(e) => setForm({ ...form, dueTimeLabel: e.target.value })} placeholder="Due time" className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg">
                  Create task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
