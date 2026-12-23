import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  AlertCategory,
  AlertSeverity,
  AuditEventType,
  ClinicalAlertRecord,
  ClinicalRole,
  ClinicalTaskRecord,
  ClinicianProfile,
  HandoverRecord,
  PatientRecord,
  PatientVitals,
  ROLE_LABELS,
  SHIFT_META,
  ShiftName,
  TaskCategory,
  TaskPriority,
  WARD_ID,
  calculateNews2,
} from './clinical';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export async function loadOrCreateUserProfile(user: User): Promise<ClinicianProfile | null> {
  const profileRef = doc(db, 'clinicians', user.uid);
  const memberRef = doc(db, 'wards', WARD_ID, 'members', user.uid);
  try {
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      return null;
    }
    const memberSnap = await getDoc(memberRef);
    if (!memberSnap.exists() || memberSnap.data()?.active !== true) {
      return null;
    }
    return snap.data() as ClinicianProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `clinicians/${user.uid}`);
  }
}

export async function ensureWardJoined(params: {
  user: User;
  displayName: string;
  role: ClinicalRole;
  credentials: string;
  shift: ShiftName;
}): Promise<ClinicianProfile> {
  const { user, displayName, role, credentials, shift } = params;
  const cleanName = displayName.trim().slice(0, 100) || user.displayName || 'Clinician';
  const cleanCreds = credentials.trim().slice(0, 40) || 'MD';
  const safePhoto =
    user.photoURL && user.photoURL.startsWith('https://') && user.photoURL.length <= 300
      ? user.photoURL
      : undefined;

  const wardRef = doc(db, 'wards', WARD_ID);
  let wardExists = false;
  try {
    const wardSnap = await getDoc(wardRef);
    wardExists = wardSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `wards/${WARD_ID}`);
  }

  // Ensure isolated private email record exists (immutable create)
  const privRef = doc(db, 'usersPrivate', user.uid);
  try {
    const privSnap = await getDoc(privRef);
    if (!privSnap.exists() && user.email) {
      await setDoc(privRef, {
        uid: user.uid,
        email: user.email.slice(0, 160),
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `usersPrivate/${user.uid}`);
  }

  // Create ward if first time
  if (!wardExists) {
    try {
      await setDoc(wardRef, {
        name: 'Acute Internal Medicine',
        code: 'WARD-4B',
        specialty: 'Internal Medicine & Telemetry',
        floor: '4th Floor East Wing',
        currentShift: shift,
        shiftDate: new Date().toISOString().slice(0, 10),
        isActive: true,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `wards/${WARD_ID}`);
    }
  }

  const profilePayload: Record<string, unknown> = {
    uid: user.uid,
    displayName: cleanName,
    role,
    credentials: cleanCreds,
    wardId: WARD_ID,
    activeShift: shift,
    ...(safePhoto ? { photoUrl: safePhoto } : {}),
  };

  const memberPayload: Record<string, unknown> = {
    uid: user.uid,
    displayName: cleanName,
    role,
    credentials: cleanCreds,
    shift,
    active: true,
    ...(safePhoto ? { photoUrl: safePhoto } : {}),
  };

  try {
    const existingProfile = await getDoc(doc(db, 'clinicians', user.uid));
    if (existingProfile.exists()) {
      await updateDoc(doc(db, 'clinicians', user.uid), {
        displayName: cleanName,
        role,
        credentials: cleanCreds,
        wardId: WARD_ID,
        activeShift: shift,
        ...(safePhoto ? { photoUrl: safePhoto } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'clinicians', user.uid), {
        ...profilePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const existingMember = await getDoc(doc(db, 'wards', WARD_ID, 'members', user.uid));
    if (existingMember.exists()) {
      await updateDoc(doc(db, 'wards', WARD_ID, 'members', user.uid), {
        displayName: cleanName,
        role,
        credentials: cleanCreds,
        shift,
        active: true,
        ...(safePhoto ? { photoUrl: safePhoto } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'wards', WARD_ID, 'members', user.uid), {
        ...memberPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `wards/${WARD_ID}/members/${user.uid}`);
  }

  return {
    uid: user.uid,
    displayName: cleanName,
    role,
    credentials: cleanCreds,
    wardId: WARD_ID,
    activeShift: shift,
    ...(safePhoto ? { photoUrl: safePhoto } : {}),
  };
}

function buildAuditDoc(params: {
  actor: ClinicianProfile;
  patientId: string;
  patientLabel: string;
  eventType: AuditEventType;
  severity: 'info' | 'warning' | 'critical';
  summary: string;
  details: string;
  shift: ShiftName;
  refId?: string;
}) {
  return {
    patientId: params.patientId.slice(0, 128),
    patientLabel: params.patientLabel.slice(0, 120),
    eventType: params.eventType,
    severity: params.severity,
    summary: params.summary.slice(0, 240),
    details: params.details.slice(0, 1200),
    shift: params.shift,
    actorUid: params.actor.uid,
    actorName: params.actor.displayName.slice(0, 100),
    actorRole: ROLE_LABELS[params.actor.role].slice(0, 40),
    refId: (params.refId ?? '').slice(0, 128),
    ownerId: params.actor.uid,
    createdAt: serverTimestamp(),
  };
}

export async function seedSampleWardCensus(actor: ClinicianProfile, currentShift: ShiftName): Promise<void> {
  const batch = writeBatch(db);
  const nowMs = Date.now();
  const timeLabel = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });

  const patientsSeed: Array<Omit<PatientRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'acuityTier' | 'news2Score'>> = [
    {
      mrn: 'MRN-482910',
      fullName: 'Elena Rostova',
      roomBed: '401-A',
      age: 68,
      sex: 'F',
      diagnosis: 'Acute decompensated heart failure with hypoxia',
      allergies: 'Penicillin (rash)',
      codeStatus: 'Full Code',
      admittedLabel: 'Day 3',
      vitals: { rr: 26, spo2: 91, sbp: 96, hr: 118, temp: 37.9, avpu: 'A', onOxygen: true, recordedAtLabel: timeLabel },
      assignedDoctorId: 'staff-dr-khan',
      assignedDoctorName: 'Dr. Aisha Khan',
      assignedNurseId: 'staff-rn-jennings',
      assignedNurseName: 'Sarah Jennings, RN',
      ownershipVerified: true,
      ownershipVerifiedBy: actor.displayName,
      currentShift,
      handoverStatus: 'pending_acceptance',
      shiftNotes: 'IV furosemide 40 mg given at 05:30 with 320 mL urine output. Oxygen weaned to 4L NC briefly but desaturated to 89%, returned to 6L high-flow. Repeat lactate and troponin pending.',
      aiRiskSummary: '',
      status: 'admitted',
    },
    {
      mrn: 'MRN-483044',
      fullName: 'Marcus Holloway',
      roomBed: '402-B',
      age: 54,
      sex: 'M',
      diagnosis: 'Sepsis secondary to community-acquired pneumonia',
      allergies: 'NKDA',
      codeStatus: 'Full Code',
      admittedLabel: 'Day 2',
      vitals: { rr: 23, spo2: 94, sbp: 102, hr: 108, temp: 38.8, avpu: 'A', onOxygen: true, recordedAtLabel: timeLabel },
      assignedDoctorId: 'staff-dr-tanaka',
      assignedDoctorName: 'Dr. Kevin Tanaka',
      assignedNurseId: 'staff-rn-morales',
      assignedNurseName: 'Javier Morales, BSN, RN',
      ownershipVerified: true,
      ownershipVerifiedBy: actor.displayName,
      currentShift,
      handoverStatus: 'verified',
      shiftNotes: 'Blood cultures x2 drawn prior to ceftriaxone + azithromycin. Lactate trended from 3.4 down to 2.1 mmol/L. Next vancomycin trough due prior to evening dose.',
      aiRiskSummary: '',
      status: 'admitted',
    },
    {
      mrn: 'MRN-482177',
      fullName: 'Priya Nair',
      roomBed: '403-A',
      age: 72,
      sex: 'F',
      diagnosis: 'Post-operative hip arthroplasty with new AKI',
      allergies: 'Sulfa drugs',
      codeStatus: 'DNR',
      admittedLabel: 'Day 4',
      vitals: { rr: 18, spo2: 96, sbp: 118, hr: 88, temp: 36.8, avpu: 'A', onOxygen: false, recordedAtLabel: timeLabel },
      assignedDoctorId: 'staff-dr-khan',
      assignedDoctorName: 'Dr. Aisha Khan',
      assignedNurseId: 'staff-rn-jennings',
      assignedNurseName: 'Sarah Jennings, RN',
      ownershipVerified: false,
      currentShift,
      handoverStatus: 'draft',
      shiftNotes: 'Creatinine rose from 1.1 to 2.0 mg/dL overnight. NSAIDs held; gentle isotonic crystalloid maintenance started. Watch serum potassium closely after last BMP.',
      aiRiskSummary: '',
      status: 'admitted',
    },
    {
      mrn: 'MRN-483502',
      fullName: 'David Kowalski',
      roomBed: '405-A',
      age: 61,
      sex: 'M',
      diagnosis: 'Upper GI bleed — post-endoscopic banding',
      allergies: 'Aspirin (bronchospasm)',
      codeStatus: 'Full Code',
      admittedLabel: 'Day 1',
      vitals: { rr: 20, spo2: 95, sbp: 108, hr: 101, temp: 36.9, avpu: 'A', onOxygen: false, recordedAtLabel: timeLabel },
      assignedDoctorId: 'staff-dr-tanaka',
      assignedDoctorName: 'Dr. Kevin Tanaka',
      assignedNurseId: 'staff-rn-morales',
      assignedNurseName: 'Javier Morales, BSN, RN',
      ownershipVerified: true,
      ownershipVerifiedBy: actor.displayName,
      currentShift,
      handoverStatus: 'verified',
      shiftNotes: 'Strict NPO until GI re-evaluation. Hemoglobin 8.2 g/dL post 1U PRBC. Two large-bore IVs patent; type and screen active.',
      aiRiskSummary: '',
      status: 'admitted',
    },
    {
      mrn: 'MRN-481995',
      fullName: 'Grace Osei',
      roomBed: '406-B',
      age: 46,
      sex: 'F',
      diagnosis: 'DKA resolving on insulin transition protocol',
      allergies: 'Latex',
      codeStatus: 'Full Code',
      admittedLabel: 'Day 2',
      vitals: { rr: 16, spo2: 98, sbp: 124, hr: 82, temp: 36.7, avpu: 'A', onOxygen: false, recordedAtLabel: timeLabel },
      assignedDoctorId: 'staff-dr-khan',
      assignedDoctorName: 'Dr. Aisha Khan',
      assignedNurseId: 'staff-rn-morales',
      assignedNurseName: 'Javier Morales, BSN, RN',
      ownershipVerified: true,
      ownershipVerifiedBy: actor.displayName,
      currentShift,
      handoverStatus: 'verified',
      shiftNotes: 'Anion gap closed at 10. Basal glargine given; ready to discontinue insulin infusion in 2 hours pending BMP check.',
      aiRiskSummary: '',
      status: 'admitted',
    },
  ];

  const patientBatch = writeBatch(db);
  const ids = ['pt-rostova', 'pt-holloway', 'pt-nair', 'pt-kowalski', 'pt-osei'];
  patientsSeed.forEach((p, idx) => {
    const { score, acuity } = calculateNews2(p.vitals);
    const ref = doc(db, 'wards', WARD_ID, 'patients', ids[idx]);
    patientBatch.set(ref, {
      ...p,
      news2Score: score,
      acuityTier: acuity,
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await patientBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `wards/${WARD_ID}/patients`);
  }

  // Alerts (routed directly to responsible doctor & nurse)
  const alertsSeed = [
    {
      id: 'alt-rostova-k',
      patientId: 'pt-rostova',
      patientLabel: 'Elena Rostova',
      roomBed: '401-A',
      severity: 'critical' as AlertSeverity,
      category: 'deterioration' as AlertCategory,
      title: 'NEWS2 reached 13 — acute hypoxia & hypotension',
      details: 'SpO2 91% on 6L O2, RR 26/min, HR 118 bpm, SBP 96 mmHg. Immediate bedside reassessment required.',
      source: 'Early Warning Engine',
      targetDoctorName: 'Dr. Aisha Khan',
      targetNurseName: 'Sarah Jennings, RN',
      status: 'open' as const,
      escalationLevel: 1,
      escalatedTo: 'Charge Nurse & Resident On-Call (Tier 1)',
      ackDeadlineMs: nowMs - 4 * 60 * 1000, // already breached SLA to demonstrate escalation clearly
      actionTaken: '',
    },
    {
      id: 'alt-nair-lab',
      patientId: 'pt-nair',
      patientLabel: 'Priya Nair',
      roomBed: '403-A',
      severity: 'critical' as AlertSeverity,
      category: 'critical_lab' as AlertCategory,
      title: 'Critical Potassium: 6.1 mmol/L',
      details: 'Morning BMP returned elevated serum potassium in context of rising creatinine (2.0 mg/dL). Request urgent ECG and stabilization order.',
      source: 'Core Laboratory',
      targetDoctorName: 'Dr. Aisha Khan',
      targetNurseName: 'Sarah Jennings, RN',
      status: 'open' as const,
      escalationLevel: 0,
      escalatedTo: 'Assigned Clinicians (Tier 0)',
      ackDeadlineMs: nowMs + 11 * 60 * 1000,
      actionTaken: '',
    },
    {
      id: 'alt-holloway-med',
      patientId: 'pt-holloway',
      patientLabel: 'Marcus Holloway',
      roomBed: '402-B',
      severity: 'urgent' as AlertSeverity,
      category: 'overdue_medication' as AlertCategory,
      title: 'Overdue IV antibiotic reassessment (vancomycin trough)',
      details: 'Scheduled trough draw window passed 25 minutes ago. Pharmacy awaiting level before authorizing next scheduled dose.',
      source: 'Medication Administration Record',
      targetDoctorName: 'Dr. Kevin Tanaka',
      targetNurseName: 'Javier Morales, BSN, RN',
      status: 'acknowledged' as const,
      escalationLevel: 0,
      escalatedTo: 'Assigned Clinicians (Tier 0)',
      ackDeadlineMs: nowMs + 22 * 60 * 1000,
      acknowledgedByUid: actor.uid,
      acknowledgedByName: actor.displayName,
      acknowledgedAtMs: nowMs - 6 * 60 * 1000,
      actionTaken: 'Phlebotomy paged; bedside draw ordered within 10 minutes.',
    },
  ];

  alertsSeed.forEach((a) => {
    const { id, ...rest } = a;
    batch.set(doc(db, 'wards', WARD_ID, 'alerts', id), {
      ...rest,
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  // Pending tasks (including carried-forward tasks across shifts)
  const tasksSeed = [
    {
      id: 'tsk-rostova-lactate',
      patientId: 'pt-rostova',
      patientLabel: 'Elena Rostova',
      roomBed: '401-A',
      title: 'Follow up repeat arterial blood gas & lactate',
      category: 'lab' as TaskCategory,
      priority: 'stat' as TaskPriority,
      ownerRole: 'doctor' as const,
      assignedToName: 'Dr. Aisha Khan',
      dueTimeLabel: 'Due 08:30',
      shiftCreated: 'night' as ShiftName,
      shiftCurrent: currentShift,
      carryoverCount: 1,
      status: 'carried_forward' as const,
      completionNote: '',
    },
    {
      id: 'tsk-rostova-io',
      patientId: 'pt-rostova',
      patientLabel: 'Elena Rostova',
      roomBed: '401-A',
      title: 'Strict hourly urine output check post-furosemide',
      category: 'assessment' as TaskCategory,
      priority: 'urgent' as TaskPriority,
      ownerRole: 'nurse' as const,
      assignedToName: 'Sarah Jennings, RN',
      dueTimeLabel: 'Every 1h',
      shiftCreated: currentShift,
      shiftCurrent: currentShift,
      carryoverCount: 0,
      status: 'in_progress' as const,
      completionNote: '',
    },
    {
      id: 'tsk-nair-ecg',
      patientId: 'pt-nair',
      patientLabel: 'Priya Nair',
      roomBed: '403-A',
      title: 'Obtain STAT 12-lead ECG for K+ 6.1 mmol/L',
      category: 'imaging' as TaskCategory,
      priority: 'stat' as TaskPriority,
      ownerRole: 'nurse' as const,
      assignedToName: 'Sarah Jennings, RN',
      dueTimeLabel: 'STAT',
      shiftCreated: currentShift,
      shiftCurrent: currentShift,
      carryoverCount: 0,
      status: 'pending' as const,
      completionNote: '',
    },
    {
      id: 'tsk-kowalski-hgb',
      patientId: 'pt-kowalski',
      patientLabel: 'David Kowalski',
      roomBed: '405-A',
      title: 'Repeat CBC / hemoglobin 6 hours post-transfusion',
      category: 'lab' as TaskCategory,
      priority: 'urgent' as TaskPriority,
      ownerRole: 'doctor' as const,
      assignedToName: 'Dr. Kevin Tanaka',
      dueTimeLabel: 'Due 13:00',
      shiftCreated: 'night' as ShiftName,
      shiftCurrent: currentShift,
      carryoverCount: 1,
      status: 'carried_forward' as const,
      completionNote: '',
    },
    {
      id: 'tsk-holloway-cxr',
      patientId: 'pt-holloway',
      patientLabel: 'Marcus Holloway',
      roomBed: '402-B',
      title: 'Review portable chest X-ray wet read with radiology',
      category: 'imaging' as TaskCategory,
      priority: 'routine' as TaskPriority,
      ownerRole: 'doctor' as const,
      assignedToName: 'Dr. Kevin Tanaka',
      dueTimeLabel: 'Due 14:00',
      shiftCreated: currentShift,
      shiftCurrent: currentShift,
      carryoverCount: 0,
      status: 'pending' as const,
      completionNote: '',
    },
    {
      id: 'tsk-osei-gap',
      patientId: 'pt-osei',
      patientLabel: 'Grace Osei',
      roomBed: '406-B',
      title: 'Stop insulin drip 2h after basal glargine if BMP stable',
      category: 'medication' as TaskCategory,
      priority: 'urgent' as TaskPriority,
      ownerRole: 'nurse' as const,
      assignedToName: 'Javier Morales, BSN, RN',
      dueTimeLabel: 'Due 10:00',
      shiftCreated: currentShift,
      shiftCurrent: currentShift,
      carryoverCount: 0,
      status: 'pending' as const,
      completionNote: '',
    },
  ];

  tasksSeed.forEach((t) => {
    const { id, ...rest } = t;
    batch.set(doc(db, 'wards', WARD_ID, 'tasks', id), {
      ...rest,
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  // One pending SBAR handover ready for incoming acceptance demonstration
  batch.set(doc(db, 'wards', WARD_ID, 'handovers', 'ho-rostova-current'), {
    patientId: 'pt-rostova',
    patientLabel: 'Elena Rostova',
    roomBed: '401-A',
    shiftFrom: 'night',
    shiftTo: currentShift,
    outgoingUid: actor.uid,
    outgoingName: 'Dr. Kevin Tanaka',
    outgoingRole: 'Resident Physician',
    incomingUid: '',
    incomingName: 'Dr. Aisha Khan',
    incomingRole: 'Attending Physician',
    situation: '68F in 401-A with acute decompensated heart failure and worsening hypoxia (SpO2 91% on 6L O2, NEWS2 13). Requires immediate bedside reassessment.',
    background: 'Admitted 3 days ago; penicillin allergy (rash), Full Code. Received IV furosemide 40 mg at 05:30 with 320 mL urine output. Failed trial weaning to 4L NC.',
    assessment: 'Borderline hemodynamics with SBP 96 mmHg and HR 118 bpm. Escalating oxygen demand suggests persistent pulmonary edema or evolving secondary insult.',
    recommendation: 'Confirm ABG and repeat lactate immediately; maintain high-flow nasal cannula target SpO2 >= 94%; consider ICU step-up consult if no improvement within 60 minutes.',
    keyRisks: 'Hypoxemic respiratory failure, hypotension on loop diuretic, unreviewed pending lactate.',
    carriedTaskCount: 2,
    activeAlertCount: 1,
    aiAssisted: false,
    readBackConfirmed: false,
    status: 'pending_acceptance',
    acceptanceNote: '',
    ownerId: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Seed initial immutable audit trail entries
  const auditSeeds = [
    {
      id: 'aud-seed-1',
      patientId: 'pt-rostova',
      patientLabel: 'Elena Rostova',
      eventType: 'handover_submitted' as AuditEventType,
      severity: 'warning' as const,
      summary: 'Night-to-day SBAR handover submitted awaiting acceptance',
      details: 'Outgoing resident submitted SBAR with 2 open tasks and escalating oxygen requirement.',
    },
    {
      id: 'aud-seed-2',
      patientId: 'pt-rostova',
      patientLabel: 'Elena Rostova',
      eventType: 'alert_escalated' as AuditEventType,
      severity: 'critical' as const,
      summary: 'NEWS2 deterioration alert escalated to Tier 1',
      details: 'No acknowledgement within initial SLA window. Routed to Charge Nurse & Resident On-Call.',
    },
    {
      id: 'aud-seed-3',
      patientId: 'pt-nair',
      patientLabel: 'Priya Nair',
      eventType: 'alert_raised' as AuditEventType,
      severity: 'critical' as const,
      summary: 'Critical potassium 6.1 mmol/L routed to Dr. Aisha Khan & Sarah Jennings, RN',
      details: 'Direct clinician routing bypassed central ward phone.',
    },
    {
      id: 'aud-seed-4',
      patientId: 'pt-holloway',
      patientLabel: 'Marcus Holloway',
      eventType: 'alert_acknowledged' as AuditEventType,
      severity: 'info' as const,
      summary: 'Overdue vancomycin trough alert acknowledged',
      details: 'Phlebotomy paged for urgent bedside blood draw.',
    },
  ];

  auditSeeds.forEach((ev) => {
    const { id, ...rest } = ev;
    batch.set(
      doc(db, 'wards', WARD_ID, 'auditEvents', id),
      buildAuditDoc({
        actor,
        ...rest,
        shift: currentShift,
      })
    );
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `wards/${WARD_ID}`);
  }
}

export async function createPatientRecord(
  actor: ClinicianProfile,
  data: {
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
    vitals: PatientVitals;
    shift: ShiftName;
  }
): Promise<string> {
  const patientId = makeId('pt');
  const { score, acuity } = calculateNews2(data.vitals);
  const batch = writeBatch(db);

  batch.set(doc(db, 'wards', WARD_ID, 'patients', patientId), {
    mrn: data.mrn.trim().slice(0, 32),
    fullName: data.fullName.trim().slice(0, 100),
    roomBed: data.roomBed.trim().slice(0, 32),
    age: Math.max(0, Math.min(130, Number(data.age) || 0)),
    sex: data.sex,
    diagnosis: data.diagnosis.trim().slice(0, 200),
    allergies: data.allergies.trim().slice(0, 160) || 'NKDA',
    codeStatus: data.codeStatus,
    admittedLabel: 'Day 1',
    acuityTier: acuity,
    news2Score: score,
    vitals: data.vitals,
    assignedDoctorId: '',
    assignedDoctorName: data.assignedDoctorName.trim().slice(0, 100),
    assignedNurseId: '',
    assignedNurseName: data.assignedNurseName.trim().slice(0, 100),
    ownershipVerified: true,
    ownershipVerifiedBy: actor.displayName,
    currentShift: data.shift,
    handoverStatus: 'verified',
    shiftNotes: data.shiftNotes.trim().slice(0, 2000),
    aiRiskSummary: '',
    status: 'admitted',
    ownerId: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor,
      patientId,
      patientLabel: data.fullName,
      eventType: 'ownership_assigned',
      severity: 'info',
      summary: `Initial ownership assigned: ${data.assignedDoctorName} & ${data.assignedNurseName}`,
      details: `Bed ${data.roomBed} admitted under ${SHIFT_META[data.shift].label}. Baseline NEWS2 ${score}.`,
      shift: data.shift,
      refId: patientId,
    })
  );

  try {
    await batch.commit();
    return patientId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `wards/${WARD_ID}/patients/${patientId}`);
  }
}

export async function updatePatientOwnership(
  actor: ClinicianProfile,
  patient: PatientRecord,
  nextDoctorName: string,
  nextNurseName: string,
  verify: boolean
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'wards', WARD_ID, 'patients', patient.id), {
    assignedDoctorId: patient.assignedDoctorId || '',
    assignedDoctorName: nextDoctorName.trim().slice(0, 100),
    assignedNurseId: patient.assignedNurseId || '',
    assignedNurseName: nextNurseName.trim().slice(0, 100),
    ownershipVerified: verify,
    ownershipVerifiedBy: verify ? actor.displayName : '',
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor,
      patientId: patient.id,
      patientLabel: patient.fullName,
      eventType: verify ? 'ownership_verified' : 'ownership_assigned',
      severity: 'info',
      summary: verify
        ? `Ownership verified by ${actor.displayName}: ${nextDoctorName} / ${nextNurseName}`
        : `Ownership reassigned to ${nextDoctorName} / ${nextNurseName}`,
      details: `Room ${patient.roomBed} responsibility updated for ${SHIFT_META[patient.currentShift].label}.`,
      shift: patient.currentShift,
      refId: patient.id,
    })
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `wards/${WARD_ID}/patients/${patient.id}`);
  }
}

export async function updatePatientVitalsAndCheckDeterioration(
  actor: ClinicianProfile,
  patient: PatientRecord,
  vitals: PatientVitals
): Promise<{ news2: number; autoAlertRaised: boolean }> {
  const { score, acuity } = calculateNews2(vitals);
  const delta = score - patient.news2Score;
  const shouldAlert = score >= 7 || delta >= 2;
  const batch = writeBatch(db);

  batch.update(doc(db, 'wards', WARD_ID, 'patients', patient.id), {
    vitals,
    news2Score: score,
    acuityTier: acuity,
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor,
      patientId: patient.id,
      patientLabel: patient.fullName,
      eventType: 'vitals_updated',
      severity: score >= 7 ? 'critical' : delta >= 2 ? 'warning' : 'info',
      summary: `Vitals recorded — NEWS2 ${score} (${delta >= 0 ? `+${delta}` : delta} vs prior)`,
      details: `RR ${vitals.rr}, SpO2 ${vitals.spo2}%${vitals.onOxygen ? ' (O2)' : ''}, SBP ${vitals.sbp}, HR ${vitals.hr}, Temp ${vitals.temp}°C, AVPU ${vitals.avpu}.`,
      shift: patient.currentShift,
      refId: patient.id,
    })
  );

  if (shouldAlert) {
    const alertId = makeId('alt');
    const severity: AlertSeverity = score >= 7 ? 'critical' : 'urgent';
    batch.set(doc(db, 'wards', WARD_ID, 'alerts', alertId), {
      patientId: patient.id,
      patientLabel: patient.fullName,
      roomBed: patient.roomBed,
      severity,
      category: 'deterioration',
      title:
        score >= 7
          ? `NEWS2 reached ${score} — urgent deterioration review`
          : `NEWS2 rose by +${delta} points (now ${score})`,
      details: `Triggered automatically from vitals entry: RR ${vitals.rr}, SpO2 ${vitals.spo2}%, SBP ${vitals.sbp}, HR ${vitals.hr}, Temp ${vitals.temp}°C.`,
      source: 'Early Warning Engine',
      targetDoctorName: patient.assignedDoctorName,
      targetNurseName: patient.assignedNurseName,
      status: 'open',
      escalationLevel: 0,
      escalatedTo: 'Assigned Clinicians (Tier 0)',
      ackDeadlineMs: Date.now() + (severity === 'critical' ? 15 : 30) * 60 * 1000,
      actionTaken: '',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(
      doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
      buildAuditDoc({
        actor,
        patientId: patient.id,
        patientLabel: patient.fullName,
        eventType: 'alert_raised',
        severity: severity === 'critical' ? 'critical' : 'warning',
        summary: `Deterioration alert routed to ${patient.assignedDoctorName} & ${patient.assignedNurseName}`,
        details: `Auto-generated from NEWS2 ${score} threshold breach.`,
        shift: patient.currentShift,
        refId: alertId,
      })
    );
  }

  try {
    await batch.commit();
    return { news2: score, autoAlertRaised: shouldAlert };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `wards/${WARD_ID}/patients/${patient.id}`);
  }
}

export async function savePatientNotesAndSummary(
  patientId: string,
  shiftNotes: string,
  aiRiskSummary: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'wards', WARD_ID, 'patients', patientId), {
      shiftNotes: shiftNotes.slice(0, 2000),
      aiRiskSummary: aiRiskSummary.slice(0, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `wards/${WARD_ID}/patients/${patientId}`);
  }
}

export async function createOrSubmitHandover(params: {
  actor: ClinicianProfile;
  patient: PatientRecord;
  shiftFrom: ShiftName;
  shiftTo: ShiftName;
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
  submit: boolean;
  existingHandoverId?: string;
}): Promise<string> {
  const { actor, patient, submit } = params;
  const handoverId = params.existingHandoverId ?? makeId('ho');
  const nextStatus = submit ? 'pending_acceptance' : 'draft';
  const batch = writeBatch(db);

  if (params.existingHandoverId) {
    batch.update(doc(db, 'wards', WARD_ID, 'handovers', handoverId), {
      incomingName: params.incomingName.trim().slice(0, 100),
      incomingRole: params.incomingRole.trim().slice(0, 40),
      situation: params.situation.trim().slice(0, 1500),
      background: params.background.trim().slice(0, 1500),
      assessment: params.assessment.trim().slice(0, 1500),
      recommendation: params.recommendation.trim().slice(0, 1500),
      keyRisks: params.keyRisks.trim().slice(0, 1000),
      carriedTaskCount: params.carriedTaskCount,
      activeAlertCount: params.activeAlertCount,
      aiAssisted: params.aiAssisted,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(doc(db, 'wards', WARD_ID, 'handovers', handoverId), {
      patientId: patient.id,
      patientLabel: patient.fullName,
      roomBed: patient.roomBed,
      shiftFrom: params.shiftFrom,
      shiftTo: params.shiftTo,
      outgoingUid: actor.uid,
      outgoingName: actor.displayName,
      outgoingRole: ROLE_LABELS[actor.role],
      incomingUid: '',
      incomingName: params.incomingName.trim().slice(0, 100),
      incomingRole: params.incomingRole.trim().slice(0, 40),
      situation: params.situation.trim().slice(0, 1500),
      background: params.background.trim().slice(0, 1500),
      assessment: params.assessment.trim().slice(0, 1500),
      recommendation: params.recommendation.trim().slice(0, 1500),
      keyRisks: params.keyRisks.trim().slice(0, 1000),
      carriedTaskCount: params.carriedTaskCount,
      activeAlertCount: params.activeAlertCount,
      aiAssisted: params.aiAssisted,
      readBackConfirmed: false,
      status: nextStatus,
      acceptanceNote: '',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'wards', WARD_ID, 'patients', patient.id), {
    handoverStatus: nextStatus,
    currentShift: params.shiftFrom,
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor,
      patientId: patient.id,
      patientLabel: patient.fullName,
      eventType: submit ? 'handover_submitted' : 'handover_created',
      severity: submit ? 'warning' : 'info',
      summary: submit
        ? `SBAR handover sent to ${params.incomingName} (${SHIFT_META[params.shiftTo].label})`
        : `SBAR handover draft saved (${SHIFT_META[params.shiftFrom].label})`,
      details: `${params.carriedTaskCount} pending tasks & ${params.activeAlertCount} active alerts attached.${params.aiAssisted ? ' Drafted with AI assistance and reviewed.' : ''}`,
      shift: params.shiftFrom,
      refId: handoverId,
    })
  );

  try {
    await batch.commit();
    return handoverId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `wards/${WARD_ID}/handovers/${handoverId}`);
  }
}

export async function acceptHandoverAndCarryTasks(params: {
  actor: ClinicianProfile;
  handover: HandoverRecord;
  patient: PatientRecord;
  openTasks: ClinicalTaskRecord[];
  acceptanceNote: string;
}): Promise<void> {
  const { actor, handover, patient, openTasks, acceptanceNote } = params;
  const batch = writeBatch(db);

  batch.update(doc(db, 'wards', WARD_ID, 'handovers', handover.id), {
    status: 'accepted',
    readBackConfirmed: true,
    incomingUid: actor.uid,
    incomingName: actor.displayName,
    incomingRole: ROLE_LABELS[actor.role],
    acceptanceNote: acceptanceNote.trim().slice(0, 500) || 'Read-back confirmed; care responsibility accepted.',
    acceptedByUid: actor.uid,
    acceptedByName: actor.displayName,
    updatedAt: serverTimestamp(),
  });

  const isDoctor = actor.role === 'attending_doctor' || actor.role === 'resident_doctor';
  batch.update(doc(db, 'wards', WARD_ID, 'patients', patient.id), {
    handoverStatus: 'verified',
    currentShift: handover.shiftTo,
    ownershipVerified: true,
    ownershipVerifiedBy: actor.displayName,
    ...(isDoctor
      ? { assignedDoctorId: actor.uid, assignedDoctorName: actor.displayName }
      : { assignedNurseId: actor.uid, assignedNurseName: actor.displayName }),
    updatedAt: serverTimestamp(),
  });

  // Safely carry forward every unresolved task into incoming shift
  openTasks.forEach((task) => {
    batch.update(doc(db, 'wards', WARD_ID, 'tasks', task.id), {
      status: 'carried_forward',
      shiftCurrent: handover.shiftTo,
      carryoverCount: (task.carryoverCount || 0) + 1,
      assignedToName:
        (isDoctor && task.ownerRole === 'doctor') || (!isDoctor && task.ownerRole === 'nurse')
          ? actor.displayName
          : task.assignedToName,
      updatedAt: serverTimestamp(),
    });
  });

  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor,
      patientId: patient.id,
      patientLabel: patient.fullName,
      eventType: 'handover_accepted',
      severity: 'info',
      summary: `Responsibility accepted by ${actor.displayName} (${SHIFT_META[handover.shiftTo].label})`,
      details: `Read-back confirmed from ${handover.outgoingName}. ${openTasks.length} open task(s) transferred forward.`,
      shift: handover.shiftTo,
      refId: handover.id,
    })
  );

  if (openTasks.length > 0) {
    batch.set(
      doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
      buildAuditDoc({
        actor,
        patientId: patient.id,
        patientLabel: patient.fullName,
        eventType: 'task_carried_forward',
        severity: 'warning',
        summary: `${openTasks.length} open clinical task(s) carried into ${SHIFT_META[handover.shiftTo].label}`,
        details: openTasks.map((t) => t.title).join('; ').slice(0, 1000),
        shift: handover.shiftTo,
        refId: handover.id,
      })
    );
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `wards/${WARD_ID}/handovers/${handover.id}`);
  }
}

export async function rejectHandover(
  actor: ClinicianProfile,
  handover: HandoverRecord,
  note: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'wards', WARD_ID, 'handovers', handover.id), {
    status: 'rejected',
    readBackConfirmed: false,
    acceptanceNote: note.trim().slice(0, 500) || 'Returned for clarification prior to acceptance.',
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'wards', WARD_ID, 'patients', handover.patientId), {
    handoverStatus: 'draft',
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor,
      patientId: handover.patientId,
      patientLabel: handover.patientLabel,
      eventType: 'handover_rejected',
      severity: 'warning',
      summary: `Handover returned for clarification by ${actor.displayName}`,
      details: note.trim().slice(0, 500) || 'Clarification requested on pending risks or orders.',
      shift: handover.shiftTo,
      refId: handover.id,
    })
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `wards/${WARD_ID}/handovers/${handover.id}`);
  }
}

export async function raiseClinicalAlert(params: {
  actor: ClinicianProfile;
  patient: PatientRecord;
  severity: AlertSeverity;
  category: AlertCategory;
  title: string;
  details: string;
  source: string;
  slaMinutes: number;
}): Promise<string> {
  const alertId = makeId('alt');
  const batch = writeBatch(db);

  batch.set(doc(db, 'wards', WARD_ID, 'alerts', alertId), {
    patientId: params.patient.id,
    patientLabel: params.patient.fullName,
    roomBed: params.patient.roomBed,
    severity: params.severity,
    category: params.category,
    title: params.title.trim().slice(0, 160),
    details: params.details.trim().slice(0, 1000),
    source: params.source.trim().slice(0, 80) || 'Manual Clinical Routing',
    targetDoctorName: params.patient.assignedDoctorName,
    targetNurseName: params.patient.assignedNurseName,
    status: 'open',
    escalationLevel: 0,
    escalatedTo: 'Assigned Clinicians (Tier 0)',
    ackDeadlineMs: Date.now() + Math.max(1, params.slaMinutes) * 60 * 1000,
    actionTaken: '',
    ownerId: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor: params.actor,
      patientId: params.patient.id,
      patientLabel: params.patient.fullName,
      eventType: 'alert_raised',
      severity: params.severity === 'critical' ? 'critical' : params.severity === 'urgent' ? 'warning' : 'info',
      summary: `${params.title} (routed to ${params.patient.assignedDoctorName} & ${params.patient.assignedNurseName})`,
      details: params.details || `Source: ${params.source}. SLA ${params.slaMinutes} min.`,
      shift: params.patient.currentShift,
      refId: alertId,
    })
  );

  try {
    await batch.commit();
    return alertId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `wards/${WARD_ID}/alerts/${alertId}`);
  }
}

export async function acknowledgeAlert(actor: ClinicianProfile, alert: ClinicalAlertRecord): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'wards', WARD_ID, 'alerts', alert.id), {
    status: 'acknowledged',
    acknowledgedByUid: actor.uid,
    acknowledgedByName: actor.displayName,
    acknowledgedAtMs: Date.now(),
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor,
      patientId: alert.patientId,
      patientLabel: alert.patientLabel,
      eventType: 'alert_acknowledged',
      severity: 'info',
      summary: `Alert acknowledged by ${actor.displayName}`,
      details: alert.title,
      shift: actor.activeShift,
      refId: alert.id,
    })
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `wards/${WARD_ID}/alerts/${alert.id}`);
  }
}

export async function escalateAlert(
  actor: ClinicianProfile,
  alert: ClinicalAlertRecord,
  nextLevel: number,
  escalatedTo: string,
  reason: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'wards', WARD_ID, 'alerts', alert.id), {
    status: 'escalated',
    escalationLevel: Math.min(5, nextLevel),
    escalatedTo: escalatedTo.slice(0, 120),
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor,
      patientId: alert.patientId,
      patientLabel: alert.patientLabel,
      eventType: 'alert_escalated',
      severity: 'critical',
      summary: `Escalated to ${escalatedTo}`,
      details: `${alert.title} — ${reason}`,
      shift: actor.activeShift,
      refId: alert.id,
    })
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `wards/${WARD_ID}/alerts/${alert.id}`);
  }
}

export async function closeAlertWithAction(
  actor: ClinicianProfile,
  alert: ClinicalAlertRecord,
  actionTaken: string
): Promise<void> {
  const nowMs = Date.now();
  const batch = writeBatch(db);
  batch.update(doc(db, 'wards', WARD_ID, 'alerts', alert.id), {
    status: 'closed',
    actionTaken: actionTaken.trim().slice(0, 1000) || 'Evaluated at bedside and resolved.',
    closedByUid: actor.uid,
    closedByName: actor.displayName,
    closedAtMs: nowMs,
    acknowledgedByUid: alert.acknowledgedByUid || actor.uid,
    acknowledgedByName: alert.acknowledgedByName || actor.displayName,
    acknowledgedAtMs: alert.acknowledgedAtMs || nowMs,
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor,
      patientId: alert.patientId,
      patientLabel: alert.patientLabel,
      eventType: 'alert_closed',
      severity: 'info',
      summary: `Alert closed with documented action by ${actor.displayName}`,
      details: `${alert.title} — Action: ${actionTaken.trim()}`,
      shift: actor.activeShift,
      refId: alert.id,
    })
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `wards/${WARD_ID}/alerts/${alert.id}`);
  }
}

export async function createClinicalTask(params: {
  actor: ClinicianProfile;
  patient: PatientRecord;
  title: string;
  category: TaskCategory;
  priority: TaskPriority;
  ownerRole: 'doctor' | 'nurse';
  dueTimeLabel: string;
}): Promise<string> {
  const taskId = makeId('tsk');
  const assignedToName =
    params.ownerRole === 'doctor' ? params.patient.assignedDoctorName : params.patient.assignedNurseName;
  const batch = writeBatch(db);

  batch.set(doc(db, 'wards', WARD_ID, 'tasks', taskId), {
    patientId: params.patient.id,
    patientLabel: params.patient.fullName,
    roomBed: params.patient.roomBed,
    title: params.title.trim().slice(0, 180),
    category: params.category,
    priority: params.priority,
    ownerRole: params.ownerRole,
    assignedToName: assignedToName.slice(0, 100),
    dueTimeLabel: params.dueTimeLabel.trim().slice(0, 40) || 'This shift',
    shiftCreated: params.patient.currentShift,
    shiftCurrent: params.patient.currentShift,
    carryoverCount: 0,
    status: 'pending',
    completionNote: '',
    ownerId: params.actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor: params.actor,
      patientId: params.patient.id,
      patientLabel: params.patient.fullName,
      eventType: 'task_created',
      severity: params.priority === 'stat' ? 'warning' : 'info',
      summary: `Task added (${params.priority.toUpperCase()}): ${params.title}`,
      details: `Assigned to ${assignedToName} (${params.ownerRole}). Due: ${params.dueTimeLabel || 'This shift'}.`,
      shift: params.patient.currentShift,
      refId: taskId,
    })
  );

  try {
    await batch.commit();
    return taskId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `wards/${WARD_ID}/tasks/${taskId}`);
  }
}

export async function completeClinicalTask(
  actor: ClinicianProfile,
  task: ClinicalTaskRecord,
  note: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'wards', WARD_ID, 'tasks', task.id), {
    status: 'completed',
    completionNote: note.trim().slice(0, 500) || 'Completed and verified.',
    completedByUid: actor.uid,
    completedByName: actor.displayName,
    updatedAt: serverTimestamp(),
  });
  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor,
      patientId: task.patientId,
      patientLabel: task.patientLabel,
      eventType: 'task_completed',
      severity: 'info',
      summary: `Task completed: ${task.title}`,
      details: note.trim() || 'Completed during active shift.',
      shift: task.shiftCurrent,
      refId: task.id,
    })
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `wards/${WARD_ID}/tasks/${task.id}`);
  }
}

export async function rotateWardShift(
  actor: ClinicianProfile,
  currentShift: ShiftName,
  openTasks: ClinicalTaskRecord[]
): Promise<ShiftName> {
  const nextShift = SHIFT_META[currentShift].next;
  const batch = writeBatch(db);

  batch.update(doc(db, 'wards', WARD_ID), {
    currentShift: nextShift,
    shiftDate: new Date().toISOString().slice(0, 10),
    updatedAt: serverTimestamp(),
  });

  openTasks.forEach((task) => {
    batch.update(doc(db, 'wards', WARD_ID, 'tasks', task.id), {
      status: 'carried_forward',
      shiftCurrent: nextShift,
      carryoverCount: (task.carryoverCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
  });

  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor,
      patientId: 'ward-4b',
      patientLabel: 'Ward 4B',
      eventType: 'shift_rotated',
      severity: 'info',
      summary: `Ward rotated from ${SHIFT_META[currentShift].label} to ${SHIFT_META[nextShift].label}`,
      details: `${openTasks.length} unresolved task(s) automatically flagged as carried forward.`,
      shift: nextShift,
    })
  );

  try {
    await batch.commit();
    return nextShift;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `wards/${WARD_ID}`);
  }
}

export async function saveIncidentReviewRecord(params: {
  actor: ClinicianProfile;
  patientId: string;
  patientLabel: string;
  title: string;
  eventCount: number;
  summary: string;
  timelineHighlights: string[];
  ownershipGaps: string[];
  escalationFindings: string[];
  recommendations: string[];
}): Promise<string> {
  const reviewId = makeId('rev');
  const batch = writeBatch(db);
  batch.set(doc(db, 'wards', WARD_ID, 'incidentReviews', reviewId), {
    patientId: params.patientId,
    patientLabel: params.patientLabel.slice(0, 120),
    title: params.title.slice(0, 160),
    eventCount: params.eventCount,
    summary: params.summary.slice(0, 2000),
    timelineHighlights: params.timelineHighlights.slice(0, 20).map((s) => s.slice(0, 480)),
    ownershipGaps: params.ownershipGaps.slice(0, 10).map((s) => s.slice(0, 480)),
    escalationFindings: params.escalationFindings.slice(0, 10).map((s) => s.slice(0, 480)),
    recommendations: params.recommendations.slice(0, 10).map((s) => s.slice(0, 480)),
    createdByName: params.actor.displayName.slice(0, 100),
    ownerId: params.actor.uid,
    createdAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'wards', WARD_ID, 'auditEvents', makeId('aud')),
    buildAuditDoc({
      actor: params.actor,
      patientId: params.patientId,
      patientLabel: params.patientLabel,
      eventType: 'ai_incident_reconstructed',
      severity: 'info',
      summary: `Objective safety reconstruction archived: ${params.title}`,
      details: `Compiled from ${params.eventCount} immutable timeline event(s).`,
      shift: params.actor.activeShift,
      refId: reviewId,
    })
  );

  try {
    await batch.commit();
    return reviewId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `wards/${WARD_ID}/incidentReviews/${reviewId}`);
  }
}

export async function logAuditOnly(params: {
  actor: ClinicianProfile;
  patientId: string;
  patientLabel: string;
  eventType: AuditEventType;
  severity: 'info' | 'warning' | 'critical';
  summary: string;
  details: string;
  shift: ShiftName;
}): Promise<void> {
  const id = makeId('aud');
  try {
    await setDoc(doc(db, 'wards', WARD_ID, 'auditEvents', id), buildAuditDoc(params));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `wards/${WARD_ID}/auditEvents/${id}`);
  }
}

export { collection };
