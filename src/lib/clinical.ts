export type ClinicalRole =
  | 'attending_doctor'
  | 'resident_doctor'
  | 'charge_nurse'
  | 'bedside_nurse'
  | 'safety_officer';

export type ShiftName = 'day' | 'evening' | 'night';

export type AcuityTier = 'high' | 'medium' | 'low_medium' | 'low';

export type AvpuState = 'A' | 'C' | 'V' | 'P' | 'U';

export type HandoverStatus = 'verified' | 'pending_acceptance' | 'draft' | 'unassigned';

export type HandoverDocStatus = 'draft' | 'pending_acceptance' | 'accepted' | 'rejected';

export type AlertSeverity = 'critical' | 'urgent' | 'advisory';

export type AlertCategory =
  | 'critical_lab'
  | 'deterioration'
  | 'urgent_order'
  | 'overdue_medication'
  | 'diagnostic_pending';

export type AlertStatus = 'open' | 'acknowledged' | 'escalated' | 'closed';

export type TaskCategory = 'lab' | 'medication' | 'imaging' | 'assessment' | 'consult' | 'order';

export type TaskPriority = 'stat' | 'urgent' | 'routine';

export type TaskStatus = 'pending' | 'in_progress' | 'carried_forward' | 'completed';

export type AuditEventType =
  | 'ownership_assigned'
  | 'ownership_verified'
  | 'handover_created'
  | 'handover_submitted'
  | 'handover_accepted'
  | 'handover_rejected'
  | 'alert_raised'
  | 'alert_acknowledged'
  | 'alert_escalated'
  | 'alert_closed'
  | 'task_created'
  | 'task_completed'
  | 'task_carried_forward'
  | 'vitals_updated'
  | 'ai_sbar_generated'
  | 'ai_incident_reconstructed'
  | 'shift_rotated';

export interface PatientVitals {
  rr: number;
  spo2: number;
  sbp: number;
  hr: number;
  temp: number;
  avpu: AvpuState;
  onOxygen: boolean;
  recordedAtLabel: string;
}

export interface ClinicianProfile {
  uid: string;
  displayName: string;
  role: ClinicalRole;
  credentials: string;
  wardId: string;
  activeShift: ShiftName;
  photoUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WardRecord {
  id: string;
  name: string;
  code: string;
  specialty: string;
  floor: string;
  currentShift: ShiftName;
  shiftDate: string;
  isActive: boolean;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WardMemberRecord {
  uid: string;
  displayName: string;
  role: ClinicalRole;
  credentials: string;
  shift: ShiftName;
  active: boolean;
  photoUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PatientRecord {
  id: string;
  mrn: string;
  fullName: string;
  roomBed: string;
  age: number;
  sex: 'F' | 'M' | 'O';
  diagnosis: string;
  allergies: string;
  codeStatus: 'Full Code' | 'DNR' | 'DNR/DNI' | 'Comfort Care';
  admittedLabel: string;
  acuityTier: AcuityTier;
  news2Score: number;
  vitals: PatientVitals;
  assignedDoctorId: string;
  assignedDoctorName: string;
  assignedNurseId: string;
  assignedNurseName: string;
  ownershipVerified: boolean;
  ownershipVerifiedBy?: string;
  currentShift: ShiftName;
  handoverStatus: HandoverStatus;
  shiftNotes: string;
  aiRiskSummary: string;
  status: 'admitted' | 'discharged';
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HandoverRecord {
  id: string;
  patientId: string;
  patientLabel: string;
  roomBed: string;
  shiftFrom: ShiftName;
  shiftTo: ShiftName;
  outgoingUid: string;
  outgoingName: string;
  outgoingRole: string;
  incomingUid: string;
  incomingName: string;
  incomingRole: string;
  situation: string;
  background: string;
  assessment: string;
  recommendation: string;
  keyRisks: string;
  carriedTaskCount: number;
  activeAlertCount: number;
  aiAssisted: boolean;
  readBackConfirmed: boolean;
  status: HandoverDocStatus;
  acceptanceNote: string;
  acceptedByUid?: string;
  acceptedByName?: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClinicalAlertRecord {
  id: string;
  patientId: string;
  patientLabel: string;
  roomBed: string;
  severity: AlertSeverity;
  category: AlertCategory;
  title: string;
  details: string;
  source: string;
  targetDoctorName: string;
  targetNurseName: string;
  status: AlertStatus;
  escalationLevel: number;
  escalatedTo: string;
  ackDeadlineMs: number;
  acknowledgedByUid?: string;
  acknowledgedByName?: string;
  acknowledgedAtMs?: number;
  actionTaken: string;
  closedByUid?: string;
  closedByName?: string;
  closedAtMs?: number;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClinicalTaskRecord {
  id: string;
  patientId: string;
  patientLabel: string;
  roomBed: string;
  title: string;
  category: TaskCategory;
  priority: TaskPriority;
  ownerRole: 'doctor' | 'nurse';
  assignedToName: string;
  dueTimeLabel: string;
  shiftCreated: ShiftName;
  shiftCurrent: ShiftName;
  carryoverCount: number;
  status: TaskStatus;
  completionNote: string;
  completedByUid?: string;
  completedByName?: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditEventRecord {
  id: string;
  patientId: string;
  patientLabel: string;
  eventType: AuditEventType;
  severity: 'info' | 'warning' | 'critical';
  summary: string;
  details: string;
  shift: ShiftName;
  actorUid: string;
  actorName: string;
  actorRole: string;
  refId: string;
  ownerId: string;
  createdAt?: unknown;
}

export interface IncidentReviewRecord {
  id: string;
  patientId: string;
  patientLabel: string;
  title: string;
  eventCount: number;
  summary: string;
  timelineHighlights: string[];
  ownershipGaps: string[];
  escalationFindings: string[];
  recommendations: string[];
  createdByName: string;
  ownerId: string;
  createdAt?: unknown;
}

export const WARD_ID = 'ward-4b';

export const WARD_SIGNIN_HERO = '/src/assets/images/ward_signin_hero_1798023199774.jpg';

export interface StaffDirectoryEntry {
  id: string;
  name: string;
  credentials: string;
  role: ClinicalRole;
  discipline: 'doctor' | 'nurse';
  specialty?: string;
  photoUrl: string;
}

export const WARD_STAFF_DIRECTORY: StaffDirectoryEntry[] = [
  {
    id: 'staff-dr-khan',
    name: 'Dr. Aisha Khan',
    credentials: 'MD',
    role: 'attending_doctor',
    discipline: 'doctor',
    specialty: 'Cardiology & Acute Medicine',
    photoUrl: '/src/assets/images/clinician_doctor_mehta_1798023201393.jpg',
  },
  {
    id: 'staff-dr-tanaka',
    name: 'Dr. Kevin Tanaka',
    credentials: 'MD',
    role: 'resident_doctor',
    discipline: 'doctor',
    specialty: 'Pulmonology, Sepsis & GI',
    photoUrl: '/src/assets/images/clinician_doctor_chen_1798023199750.jpg',
  },
  {
    id: 'staff-dr-alvarez',
    name: 'Dr. Sofia Alvarez',
    credentials: 'MD',
    role: 'attending_doctor',
    discipline: 'doctor',
    specialty: 'Neurology & Post-Op Care',
    photoUrl: '',
  },
  {
    id: 'staff-rn-jennings',
    name: 'Sarah Jennings',
    credentials: 'RN',
    role: 'charge_nurse',
    discipline: 'nurse',
    photoUrl: '/src/assets/images/clinician_nurse_okafor_1798023200531.jpg',
  },
  {
    id: 'staff-rn-morales',
    name: 'Javier Morales',
    credentials: 'BSN, RN',
    role: 'bedside_nurse',
    discipline: 'nurse',
    photoUrl: '/src/assets/images/clinician_nurse_martinez_1798023201120.jpg',
  },
];

export const SHIFT_META: Record<ShiftName, { label: string; window: string; next: ShiftName }> = {
  day: { label: 'Day Shift', window: '07:00 – 15:00', next: 'evening' },
  evening: { label: 'Evening Shift', window: '15:00 – 23:00', next: 'night' },
  night: { label: 'Night Shift', window: '23:00 – 07:00', next: 'day' },
};

export const ROLE_LABELS: Record<ClinicalRole, string> = {
  attending_doctor: 'Attending Physician',
  resident_doctor: 'Resident Physician',
  charge_nurse: 'Charge Nurse',
  bedside_nurse: 'Bedside Nurse',
  safety_officer: 'Patient Safety Officer',
};

export const ACUITY_META: Record<
  AcuityTier,
  { label: string; textClass: string; surfaceClass: string; borderClass: string }
> = {
  high: {
    label: 'High Risk',
    textClass: 'text-red-700',
    surfaceClass: 'bg-red-50',
    borderClass: 'border-red-200',
  },
  medium: {
    label: 'Elevated',
    textClass: 'text-amber-800',
    surfaceClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
  },
  low_medium: {
    label: 'Watch',
    textClass: 'text-sky-800',
    surfaceClass: 'bg-sky-50',
    borderClass: 'border-sky-200',
  },
  low: {
    label: 'Stable',
    textClass: 'text-emerald-800',
    surfaceClass: 'bg-emerald-50',
    borderClass: 'border-emerald-200',
  },
};

export const ALERT_CATEGORY_LABELS: Record<AlertCategory, string> = {
  critical_lab: 'Critical Lab',
  deterioration: 'Deterioration',
  urgent_order: 'Urgent Order',
  overdue_medication: 'Overdue Med',
  diagnostic_pending: 'Diagnostic Pending',
};

export const TASK_CATEGORY_LABELS: Record<TaskCategory, string> = {
  lab: 'Lab',
  medication: 'Medication',
  imaging: 'Imaging',
  assessment: 'Assessment',
  consult: 'Consult',
  order: 'Order',
};

export const EVENT_TYPE_LABELS: Record<AuditEventType, string> = {
  ownership_assigned: 'Ownership assigned',
  ownership_verified: 'Ownership verified',
  handover_created: 'Handover drafted',
  handover_submitted: 'Handover sent',
  handover_accepted: 'Handover accepted',
  handover_rejected: 'Handover returned',
  alert_raised: 'Alert raised',
  alert_acknowledged: 'Alert acknowledged',
  alert_escalated: 'Alert escalated',
  alert_closed: 'Alert closed',
  task_created: 'Task created',
  task_completed: 'Task completed',
  task_carried_forward: 'Task carried forward',
  vitals_updated: 'Vitals updated',
  ai_sbar_generated: 'AI SBAR drafted',
  ai_incident_reconstructed: 'Safety review generated',
  shift_rotated: 'Shift rotated',
};

export const ESCALATION_LADDER = [
  'Assigned Clinicians (Tier 0)',
  'Charge Nurse & Resident On-Call (Tier 1)',
  'Attending Physician (Tier 2)',
  'Rapid Response Team / Medical Director (Tier 3)',
];

/**
 * Computes Royal College of Physicians NEWS2 score from adult inpatient vitals.
 */
export function calculateNews2(vitals: PatientVitals): { score: number; acuity: AcuityTier } {
  let score = 0;

  // Respiratory rate
  if (vitals.rr <= 8 || vitals.rr >= 25) score += 3;
  else if (vitals.rr >= 21) score += 2;
  else if (vitals.rr <= 11) score += 1;

  // SpO2 Scale 1
  if (vitals.spo2 <= 91) score += 3;
  else if (vitals.spo2 <= 93) score += 2;
  else if (vitals.spo2 <= 95) score += 1;

  // Supplemental oxygen
  if (vitals.onOxygen) score += 2;

  // Systolic BP
  if (vitals.sbp <= 90 || vitals.sbp >= 220) score += 3;
  else if (vitals.sbp <= 100) score += 2;
  else if (vitals.sbp <= 110) score += 1;

  // Heart rate
  if (vitals.hr <= 40 || vitals.hr >= 131) score += 3;
  else if (vitals.hr >= 111) score += 2;
  else if (vitals.hr <= 50 || vitals.hr >= 91) score += 1;

  // Consciousness (ACVPU)
  if (vitals.avpu !== 'A') score += 3;

  // Temperature (C)
  if (vitals.temp <= 35.0) score += 3;
  else if (vitals.temp >= 39.1) score += 2;
  else if (vitals.temp <= 36.0 || vitals.temp >= 38.1) score += 1;

  let acuity: AcuityTier = 'low';
  if (score >= 7) acuity = 'high';
  else if (score >= 5) acuity = 'medium';
  else if (score >= 3) acuity = 'low_medium';

  return { score: Math.min(20, score), acuity };
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Pending sync';
  try {
    let date: Date;
    if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      date = (ts as { toDate: () => Date }).toDate();
    } else if (typeof ts === 'number') {
      date = new Date(ts);
    } else if (ts instanceof Date) {
      date = ts;
    } else {
      return 'Pending sync';
    }
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return 'Pending sync';
  }
}

export function formatClockMs(ms: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatCountdown(deadlineMs: number, nowMs: number): { label: string; overdue: boolean } {
  const diffSec = Math.floor((deadlineMs - nowMs) / 1000);
  if (diffSec <= 0) {
    const absMin = Math.floor(Math.abs(diffSec) / 60);
    const absSec = Math.abs(diffSec) % 60;
    return {
      label: `Overdue ${absMin}m ${String(absSec).padStart(2, '0')}s`,
      overdue: true,
    };
  }
  const min = Math.floor(diffSec / 60);
  const sec = diffSec % 60;
  return {
    label: `SLA ${min}m ${String(sec).padStart(2, '0')}s`,
    overdue: false,
  };
}

export function getInitials(name: string): string {
  return name
    .replace(/^Dr\.\s*/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function findStaffPhoto(name: string): string | undefined {
  const norm = name.toLowerCase();
  const match = WARD_STAFF_DIRECTORY.find(
    (s) => norm.includes(s.name.toLowerCase().replace(/^dr\.\s*/i, '').split(' ')[1] ?? '___')
  );
  return match?.photoUrl;
}
