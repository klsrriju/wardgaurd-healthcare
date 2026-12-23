import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  AlertCategory,
  AlertSeverity,
  AuditEventType,
  ClinicianProfile,
  PatientVitals,
  ROLE_LABELS,
  ShiftName,
  TaskCategory,
  TaskPriority,
  WARD_ID,
  calculateNews2,
} from './clinical';

export type DoctorDatasetKey = 'khan' | 'tanaka' | 'alvarez';

export interface DoctorDatasetMeta {
  key: DoctorDatasetKey;
  doctorName: string;
  credentials: string;
  specialty: string;
  bedCount: number;
  alertCount: number;
  taskCount: number;
  summary: string;
}

export const DOCTOR_SAMPLE_DATASETS: DoctorDatasetMeta[] = [
  {
    key: 'khan',
    doctorName: 'Dr. Aisha Khan',
    credentials: 'MD · Attending',
    specialty: 'Cardiology & Acute Medicine',
    bedCount: 4,
    alertCount: 2,
    taskCount: 3,
    summary: 'Acute HF with hypoxia, AKI with hyperkalemia (K+ 6.1), NSTEMI telemetry watch, and DKA transition.',
  },
  {
    key: 'tanaka',
    doctorName: 'Dr. Kevin Tanaka',
    credentials: 'MD · Resident',
    specialty: 'Pulmonology, Sepsis & GI',
    bedCount: 4,
    alertCount: 2,
    taskCount: 3,
    summary: 'Sepsis CAP on vancomycin trough watch, upper GI bleed post-banding, COPD flare, and acute pancreatitis.',
  },
  {
    key: 'alvarez',
    doctorName: 'Dr. Sofia Alvarez',
    credentials: 'MD · Attending',
    specialty: 'Neurology & Post-Op Care',
    bedCount: 3,
    alertCount: 2,
    taskCount: 3,
    summary: 'Ischemic stroke neuro-check watch, post-op delirium with fall risk, and status epilepticus step-down.',
  },
];

interface SeedPatient {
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
  vitals: PatientVitals;
  assignedDoctorId: string;
  assignedDoctorName: string;
  assignedNurseId: string;
  assignedNurseName: string;
  ownershipVerified: boolean;
  handoverStatus: 'verified' | 'pending_acceptance' | 'draft' | 'unassigned';
  shiftNotes: string;
}

interface SeedAlert {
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
  status: 'open' | 'acknowledged';
  escalationLevel: number;
  escalatedTo: string;
  slaOffsetMin: number;
  actionTaken: string;
}

interface SeedTask {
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
  carryoverCount: number;
  status: 'pending' | 'in_progress' | 'carried_forward';
}

interface SeedHandover {
  id: string;
  patientId: string;
  patientLabel: string;
  roomBed: string;
  outgoingName: string;
  outgoingRole: string;
  incomingName: string;
  incomingRole: string;
  situation: string;
  background: string;
  assessment: string;
  recommendation: string;
  keyRisks: string;
  carriedTaskCount: number;
  activeAlertCount: number;
}

interface SeedAudit {
  id: string;
  patientId: string;
  patientLabel: string;
  eventType: AuditEventType;
  severity: 'info' | 'warning' | 'critical';
  summary: string;
  details: string;
}

function getDatasetContent(key: DoctorDatasetKey, currentShift: ShiftName, timeLabel: string): {
  patients: SeedPatient[];
  alerts: SeedAlert[];
  tasks: SeedTask[];
  handover: SeedHandover;
  audits: SeedAudit[];
} {
  if (key === 'khan') {
    return {
      patients: [
        {
          id: 'pt-khan-rostova',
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
          handoverStatus: 'pending_acceptance',
          shiftNotes: 'IV furosemide 40 mg given at 05:30 with 320 mL urine output. Oxygen weaned briefly to 4L NC but desaturated to 89%, returned to 6L high-flow. Repeat lactate and troponin pending.',
        },
        {
          id: 'pt-khan-nair',
          mrn: 'MRN-482177',
          fullName: 'Priya Nair',
          roomBed: '403-A',
          age: 72,
          sex: 'F',
          diagnosis: 'Post-operative hip arthroplasty with acute kidney injury',
          allergies: 'Sulfa drugs',
          codeStatus: 'DNR',
          admittedLabel: 'Day 4',
          vitals: { rr: 18, spo2: 96, sbp: 118, hr: 88, temp: 36.8, avpu: 'A', onOxygen: false, recordedAtLabel: timeLabel },
          assignedDoctorId: 'staff-dr-khan',
          assignedDoctorName: 'Dr. Aisha Khan',
          assignedNurseId: 'staff-rn-jennings',
          assignedNurseName: 'Sarah Jennings, RN',
          ownershipVerified: false,
          handoverStatus: 'draft',
          shiftNotes: 'Creatinine rose from 1.1 to 2.0 mg/dL overnight. NSAIDs held; gentle isotonic crystalloid maintenance started. Watch serum potassium closely after last BMP.',
        },
        {
          id: 'pt-khan-osei',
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
          handoverStatus: 'verified',
          shiftNotes: 'Anion gap closed at 10. Basal glargine given; ready to discontinue insulin infusion in 2 hours pending BMP check.',
        },
        {
          id: 'pt-khan-bhatt',
          mrn: 'MRN-483812',
          fullName: 'Arjun Bhatt',
          roomBed: '408-A',
          age: 59,
          sex: 'M',
          diagnosis: 'NSTEMI on telemetry and heparin infusion',
          allergies: 'NKDA',
          codeStatus: 'Full Code',
          admittedLabel: 'Day 1',
          vitals: { rr: 19, spo2: 95, sbp: 112, hr: 94, temp: 36.6, avpu: 'A', onOxygen: false, recordedAtLabel: timeLabel },
          assignedDoctorId: 'staff-dr-khan',
          assignedDoctorName: 'Dr. Aisha Khan',
          assignedNurseId: 'staff-rn-jennings',
          assignedNurseName: 'Sarah Jennings, RN',
          ownershipVerified: true,
          handoverStatus: 'verified',
          shiftNotes: 'High-sensitivity troponin trended 142 -> 288 ng/L. Chest-pain free on IV nitroglycerin 10 mcg/min. Cath lab scheduled tomorrow morning.',
        },
      ],
      alerts: [
        {
          id: 'alt-khan-rostova',
          patientId: 'pt-khan-rostova',
          patientLabel: 'Elena Rostova',
          roomBed: '401-A',
          severity: 'critical',
          category: 'deterioration',
          title: 'NEWS2 reached 13 — acute hypoxia & hypotension',
          details: 'SpO2 91% on 6L O2, RR 26/min, HR 118 bpm, SBP 96 mmHg. Immediate bedside reassessment required.',
          source: 'Early Warning Engine',
          targetDoctorName: 'Dr. Aisha Khan',
          targetNurseName: 'Sarah Jennings, RN',
          status: 'open',
          escalationLevel: 1,
          escalatedTo: 'Charge Nurse & Resident On-Call (Tier 1)',
          slaOffsetMin: -4,
          actionTaken: '',
        },
        {
          id: 'alt-khan-nair',
          patientId: 'pt-khan-nair',
          patientLabel: 'Priya Nair',
          roomBed: '403-A',
          severity: 'critical',
          category: 'critical_lab',
          title: 'Critical Potassium: 6.1 mmol/L',
          details: 'Morning BMP returned elevated serum potassium in context of rising creatinine (2.0 mg/dL). Request urgent ECG and stabilization order.',
          source: 'Core Laboratory',
          targetDoctorName: 'Dr. Aisha Khan',
          targetNurseName: 'Sarah Jennings, RN',
          status: 'open',
          escalationLevel: 0,
          escalatedTo: 'Assigned Clinicians (Tier 0)',
          slaOffsetMin: 12,
          actionTaken: '',
        },
      ],
      tasks: [
        {
          id: 'tsk-khan-lactate',
          patientId: 'pt-khan-rostova',
          patientLabel: 'Elena Rostova',
          roomBed: '401-A',
          title: 'Follow up repeat arterial blood gas & lactate',
          category: 'lab',
          priority: 'stat',
          ownerRole: 'doctor',
          assignedToName: 'Dr. Aisha Khan',
          dueTimeLabel: 'Due 08:30',
          shiftCreated: 'night',
          carryoverCount: 1,
          status: 'carried_forward',
        },
        {
          id: 'tsk-khan-ecg',
          patientId: 'pt-khan-nair',
          patientLabel: 'Priya Nair',
          roomBed: '403-A',
          title: 'Obtain STAT 12-lead ECG for K+ 6.1 mmol/L',
          category: 'imaging',
          priority: 'stat',
          ownerRole: 'nurse',
          assignedToName: 'Sarah Jennings, RN',
          dueTimeLabel: 'STAT',
          shiftCreated: currentShift,
          carryoverCount: 0,
          status: 'pending',
        },
        {
          id: 'tsk-khan-heparin',
          patientId: 'pt-khan-bhatt',
          patientLabel: 'Arjun Bhatt',
          roomBed: '408-A',
          title: 'Check anti-Xa level for heparin titration protocol',
          category: 'lab',
          priority: 'urgent',
          ownerRole: 'nurse',
          assignedToName: 'Sarah Jennings, RN',
          dueTimeLabel: 'Due 12:00',
          shiftCreated: currentShift,
          carryoverCount: 0,
          status: 'in_progress',
        },
      ],
      handover: {
        id: 'ho-khan-rostova',
        patientId: 'pt-khan-rostova',
        patientLabel: 'Elena Rostova',
        roomBed: '401-A',
        outgoingName: 'Dr. Kevin Tanaka',
        outgoingRole: 'Resident Physician',
        incomingName: 'Dr. Aisha Khan',
        incomingRole: 'Attending Physician',
        situation: '68F in 401-A with acute decompensated heart failure and worsening hypoxia (SpO2 91% on 6L O2, NEWS2 13). Requires immediate bedside reassessment.',
        background: 'Admitted 3 days ago; penicillin allergy (rash), Full Code. Received IV furosemide 40 mg at 05:30 with 320 mL urine output. Failed trial weaning to 4L NC.',
        assessment: 'Borderline hemodynamics with SBP 96 mmHg and HR 118 bpm. Escalating oxygen demand suggests persistent pulmonary edema or evolving secondary insult.',
        recommendation: 'Confirm ABG and repeat lactate immediately; maintain high-flow nasal cannula target SpO2 >= 94%; consider ICU step-up consult if no improvement within 60 minutes.',
        keyRisks: 'Hypoxemic respiratory failure, hypotension on loop diuretic, unreviewed pending lactate.',
        carriedTaskCount: 1,
        activeAlertCount: 1,
      },
      audits: [
        {
          id: 'aud-khan-1',
          patientId: 'pt-khan-rostova',
          patientLabel: 'Elena Rostova',
          eventType: 'alert_escalated',
          severity: 'critical',
          summary: 'NEWS2 deterioration alert escalated to Tier 1',
          details: 'No acknowledgement within initial SLA window. Routed to Charge Nurse & Resident On-Call.',
        },
        {
          id: 'aud-khan-2',
          patientId: 'pt-khan-nair',
          patientLabel: 'Priya Nair',
          eventType: 'alert_raised',
          severity: 'critical',
          summary: 'Critical potassium 6.1 mmol/L routed to Dr. Aisha Khan & Sarah Jennings, RN',
          details: 'Direct clinician routing bypassed central ward phone.',
        },
      ],
    };
  }

  if (key === 'tanaka') {
    return {
      patients: [
        {
          id: 'pt-tanaka-holloway',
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
          handoverStatus: 'pending_acceptance',
          shiftNotes: 'Blood cultures x2 drawn prior to ceftriaxone + azithromycin. Lactate trended from 3.4 down to 2.1 mmol/L. Vancomycin trough draw overdue by 25 minutes.',
        },
        {
          id: 'pt-tanaka-kowalski',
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
          handoverStatus: 'verified',
          shiftNotes: 'Strict NPO until GI re-evaluation. Hemoglobin 8.2 g/dL post 1U PRBC. Two large-bore IVs patent; type and screen active.',
        },
        {
          id: 'pt-tanaka-okafor',
          mrn: 'MRN-483901',
          fullName: 'Samuel Okafor',
          roomBed: '409-A',
          age: 66,
          sex: 'M',
          diagnosis: 'COPD exacerbation with hypercapnic risk',
          allergies: 'Codeine',
          codeStatus: 'Full Code',
          admittedLabel: 'Day 2',
          vitals: { rr: 24, spo2: 90, sbp: 128, hr: 104, temp: 37.3, avpu: 'A', onOxygen: true, recordedAtLabel: timeLabel },
          assignedDoctorId: 'staff-dr-tanaka',
          assignedDoctorName: 'Dr. Kevin Tanaka',
          assignedNurseId: 'staff-rn-morales',
          assignedNurseName: 'Javier Morales, BSN, RN',
          ownershipVerified: true,
          handoverStatus: 'verified',
          shiftNotes: 'Target SpO2 88–92% strictly. Scheduled DuoNeb q4h and oral prednisone 40 mg daily. Monitor mental status for CO2 retention.',
        },
        {
          id: 'pt-tanaka-chen',
          mrn: 'MRN-484015',
          fullName: 'Lina Chen',
          roomBed: '410-B',
          age: 42,
          sex: 'F',
          diagnosis: 'Acute gallstone pancreatitis',
          allergies: 'NKDA',
          codeStatus: 'Full Code',
          admittedLabel: 'Day 1',
          vitals: { rr: 18, spo2: 97, sbp: 118, hr: 96, temp: 37.6, avpu: 'A', onOxygen: false, recordedAtLabel: timeLabel },
          assignedDoctorId: 'staff-dr-tanaka',
          assignedDoctorName: 'Dr. Kevin Tanaka',
          assignedNurseId: 'staff-rn-jennings',
          assignedNurseName: 'Sarah Jennings, RN',
          ownershipVerified: false,
          handoverStatus: 'draft',
          shiftNotes: 'Aggressive LR hydration running at 150 mL/hr. Lipase 1,420 U/L on admission. General surgery consult placed for cholecystectomy timing.',
        },
      ],
      alerts: [
        {
          id: 'alt-tanaka-vanco',
          patientId: 'pt-tanaka-holloway',
          patientLabel: 'Marcus Holloway',
          roomBed: '402-B',
          severity: 'urgent',
          category: 'overdue_medication',
          title: 'Overdue vancomycin trough draw — dose held',
          details: 'Scheduled trough draw window passed 25 minutes ago. Pharmacy awaiting level before releasing next scheduled antibiotic dose.',
          source: 'Medication Administration Record',
          targetDoctorName: 'Dr. Kevin Tanaka',
          targetNurseName: 'Javier Morales, BSN, RN',
          status: 'acknowledged',
          escalationLevel: 0,
          escalatedTo: 'Assigned Clinicians (Tier 0)',
          slaOffsetMin: 20,
          actionTaken: 'Phlebotomy paged; bedside draw scheduled within 10 minutes.',
        },
        {
          id: 'alt-tanaka-hgb',
          patientId: 'pt-tanaka-kowalski',
          patientLabel: 'David Kowalski',
          roomBed: '405-A',
          severity: 'critical',
          category: 'critical_lab',
          title: 'Hemoglobin drop to 7.1 g/dL post-banding',
          details: 'Repeat CBC dropped 1.1 g/dL over 4 hours with resting tachycardia (HR 101). Evaluate for recurrent upper GI bleed.',
          source: 'Core Laboratory',
          targetDoctorName: 'Dr. Kevin Tanaka',
          targetNurseName: 'Javier Morales, BSN, RN',
          status: 'open',
          escalationLevel: 0,
          escalatedTo: 'Assigned Clinicians (Tier 0)',
          slaOffsetMin: 8,
          actionTaken: '',
        },
      ],
      tasks: [
        {
          id: 'tsk-tanaka-cxr',
          patientId: 'pt-tanaka-holloway',
          patientLabel: 'Marcus Holloway',
          roomBed: '402-B',
          title: 'Review portable chest X-ray wet read with radiology',
          category: 'imaging',
          priority: 'routine',
          ownerRole: 'doctor',
          assignedToName: 'Dr. Kevin Tanaka',
          dueTimeLabel: 'Due 14:00',
          shiftCreated: currentShift,
          carryoverCount: 0,
          status: 'pending',
        },
        {
          id: 'tsk-tanaka-hgb',
          patientId: 'pt-tanaka-kowalski',
          patientLabel: 'David Kowalski',
          roomBed: '405-A',
          title: 'Confirm active type & screen + transfuse 1U PRBC if <7',
          category: 'order',
          priority: 'stat',
          ownerRole: 'doctor',
          assignedToName: 'Dr. Kevin Tanaka',
          dueTimeLabel: 'STAT',
          shiftCreated: 'night',
          carryoverCount: 1,
          status: 'carried_forward',
        },
        {
          id: 'tsk-tanaka-abg',
          patientId: 'pt-tanaka-okafor',
          patientLabel: 'Samuel Okafor',
          roomBed: '409-A',
          title: 'Check repeat VBG if respiratory rate exceeds 26/min',
          category: 'assessment',
          priority: 'urgent',
          ownerRole: 'nurse',
          assignedToName: 'Javier Morales, BSN, RN',
          dueTimeLabel: 'Every 4h',
          shiftCreated: currentShift,
          carryoverCount: 0,
          status: 'in_progress',
        },
      ],
      handover: {
        id: 'ho-tanaka-holloway',
        patientId: 'pt-tanaka-holloway',
        patientLabel: 'Marcus Holloway',
        roomBed: '402-B',
        outgoingName: 'Dr. Aisha Khan',
        outgoingRole: 'Attending Physician',
        incomingName: 'Dr. Kevin Tanaka',
        incomingRole: 'Resident Physician',
        situation: '54M in 402-B with sepsis secondary to CAP; persistent fever 38.8°C and borderline SBP 102 mmHg. Overdue vancomycin trough awaiting draw.',
        background: 'Day 2 admission, NKDA, Full Code. Blood cultures pending (no growth at 24h). Lactate improving from 3.4 to 2.1 mmol/L.',
        assessment: 'Hemodynamically compensated sepsis with ongoing oxygen requirement (SpO2 94% on O2). Antibiotic delay risk if trough not resulted.',
        recommendation: 'Expedite vancomycin trough draw immediately, review chest X-ray wet read, and repeat lactate at 16:00. Escalate if SBP < 95 mmHg.',
        keyRisks: 'Delayed broad-spectrum antibiotic dosing, evolving septic shock.',
        carriedTaskCount: 1,
        activeAlertCount: 1,
      },
      audits: [
        {
          id: 'aud-tanaka-1',
          patientId: 'pt-tanaka-kowalski',
          patientLabel: 'David Kowalski',
          eventType: 'alert_raised',
          severity: 'critical',
          summary: 'Hemoglobin 7.1 g/dL routed to Dr. Kevin Tanaka & Javier Morales, RN',
          details: 'Automatic core lab critical result feed.',
        },
        {
          id: 'aud-tanaka-2',
          patientId: 'pt-tanaka-holloway',
          patientLabel: 'Marcus Holloway',
          eventType: 'alert_acknowledged',
          severity: 'info',
          summary: 'Overdue vancomycin trough alert acknowledged',
          details: 'Phlebotomy paged for urgent bedside blood draw.',
        },
      ],
    };
  }

  return {
    patients: [
      {
        id: 'pt-alvarez-mendes',
        mrn: 'MRN-484210',
        fullName: 'Carlos Mendes',
        roomBed: '411-A',
        age: 71,
        sex: 'M',
        diagnosis: 'Acute ischemic stroke (post-tPA step-down watch)',
        allergies: 'Iodine contrast',
        codeStatus: 'Full Code',
        admittedLabel: 'Day 1',
        vitals: { rr: 19, spo2: 96, sbp: 168, hr: 76, temp: 36.8, avpu: 'A', onOxygen: false, recordedAtLabel: timeLabel },
        assignedDoctorId: 'staff-dr-alvarez',
        assignedDoctorName: 'Dr. Sofia Alvarez',
        assignedNurseId: 'staff-rn-jennings',
        assignedNurseName: 'Sarah Jennings, RN',
        ownershipVerified: true,
        handoverStatus: 'pending_acceptance',
        shiftNotes: 'NIHSS score 6 (stable from 8 post-tPA). Permissive hypertension cap <180/105 mmHg. Repeat non-contrast head CT due at 15:00 before starting antiplatelet.',
      },
      {
        id: 'pt-alvarez-weber',
        mrn: 'MRN-484309',
        fullName: 'Hannah Weber',
        roomBed: '412-B',
        age: 79,
        sex: 'F',
        diagnosis: 'Post-operative delirium & urinary sepsis workup',
        allergies: 'Morphine (severe nausea)',
        codeStatus: 'DNR/DNI',
        admittedLabel: 'Day 3',
        vitals: { rr: 21, spo2: 95, sbp: 132, hr: 98, temp: 38.2, avpu: 'C', onOxygen: false, recordedAtLabel: timeLabel },
        assignedDoctorId: 'staff-dr-alvarez',
        assignedDoctorName: 'Dr. Sofia Alvarez',
        assignedNurseId: 'staff-rn-morales',
        assignedNurseName: 'Javier Morales, BSN, RN',
        ownershipVerified: false,
        handoverStatus: 'draft',
        shiftNotes: 'New acute confusion starting overnight (CAM positive). High fall risk; bedside sitter requested. Urinalysis & urine culture sent.',
      },
      {
        id: 'pt-alvarez-kim',
        mrn: 'MRN-484418',
        fullName: 'Daniel Kim',
        roomBed: '414-A',
        age: 38,
        sex: 'M',
        diagnosis: 'Status epilepticus recovery — continuous EEG monitoring',
        allergies: 'Lamotrigine (rash)',
        codeStatus: 'Full Code',
        admittedLabel: 'Day 2',
        vitals: { rr: 16, spo2: 98, sbp: 118, hr: 80, temp: 36.7, avpu: 'A', onOxygen: false, recordedAtLabel: timeLabel },
        assignedDoctorId: 'staff-dr-alvarez',
        assignedDoctorName: 'Dr. Sofia Alvarez',
        assignedNurseId: 'staff-rn-jennings',
        assignedNurseName: 'Sarah Jennings, RN',
        ownershipVerified: true,
        handoverStatus: 'verified',
        shiftNotes: 'Seizure-free 20 hours on IV levetiracetam 1000 mg q12h. Neurologist reviewing overnight cEEG tracings; transition to PO regimen planned tomorrow.',
      },
    ],
    alerts: [
      {
        id: 'alt-alvarez-bp',
        patientId: 'pt-alvarez-mendes',
        patientLabel: 'Carlos Mendes',
        roomBed: '411-A',
        severity: 'urgent',
        category: 'deterioration',
        title: 'SBP trending toward 180 mmHg cap post-tPA',
        details: 'Two consecutive readings at 168–174 mmHg. Review PRN labetalol order and perform q1h neuro check.',
        source: 'Bedside Telemetry',
        targetDoctorName: 'Dr. Sofia Alvarez',
        targetNurseName: 'Sarah Jennings, RN',
        status: 'open',
        escalationLevel: 0,
        escalatedTo: 'Assigned Clinicians (Tier 0)',
        slaOffsetMin: 15,
        actionTaken: '',
      },
      {
        id: 'alt-alvarez-delirium',
        patientId: 'pt-alvarez-weber',
        patientLabel: 'Hannah Weber',
        roomBed: '412-B',
        severity: 'critical',
        category: 'deterioration',
        title: 'Acute change in mental status (AVPU: C) & fever 38.2°C',
        details: 'CAM-positive delirium with new febrile spike. Elevated fall risk; urgent bedside reassessment requested.',
        source: 'Early Warning Engine',
        targetDoctorName: 'Dr. Sofia Alvarez',
        targetNurseName: 'Javier Morales, BSN, RN',
        status: 'open',
        escalationLevel: 1,
        escalatedTo: 'Charge Nurse & Resident On-Call (Tier 1)',
        slaOffsetMin: -2,
        actionTaken: '',
      },
    ],
    tasks: [
      {
        id: 'tsk-alvarez-ct',
        patientId: 'pt-alvarez-mendes',
        patientLabel: 'Carlos Mendes',
        roomBed: '411-A',
        title: 'Escort & review 24h non-contrast head CT post-tPA',
        category: 'imaging',
        priority: 'stat',
        ownerRole: 'doctor',
        assignedToName: 'Dr. Sofia Alvarez',
        dueTimeLabel: 'Due 15:00',
        shiftCreated: 'night',
        carryoverCount: 1,
        status: 'carried_forward',
      },
      {
        id: 'tsk-alvarez-ua',
        patientId: 'pt-alvarez-weber',
        patientLabel: 'Hannah Weber',
        roomBed: '412-B',
        title: 'Follow up pending urine culture & hold anticholinergics',
        category: 'lab',
        priority: 'urgent',
        ownerRole: 'doctor',
        assignedToName: 'Dr. Sofia Alvarez',
        dueTimeLabel: 'Due 13:30',
        shiftCreated: currentShift,
        carryoverCount: 0,
        status: 'pending',
      },
      {
        id: 'tsk-alvarez-eeg',
        patientId: 'pt-alvarez-kim',
        patientLabel: 'Daniel Kim',
        roomBed: '414-A',
        title: 'Verify seizure pads & confirm levetiracetam level draw',
        category: 'medication',
        priority: 'routine',
        ownerRole: 'nurse',
        assignedToName: 'Sarah Jennings, RN',
        dueTimeLabel: 'Due 16:00',
        shiftCreated: currentShift,
        carryoverCount: 0,
        status: 'pending',
      },
    ],
    handover: {
      id: 'ho-alvarez-mendes',
      patientId: 'pt-alvarez-mendes',
      patientLabel: 'Carlos Mendes',
      roomBed: '411-A',
      outgoingName: 'Dr. Kevin Tanaka',
      outgoingRole: 'Resident Physician',
      incomingName: 'Dr. Sofia Alvarez',
      incomingRole: 'Attending Physician',
      situation: '71M in 411-A post-tPA for acute ischemic stroke (NIHSS 6). Repeat head CT due at 15:00 before antiplatelet initiation.',
      background: 'Iodine contrast allergy, Full Code. Presented with right-sided weakness that partially improved after thrombolysis.',
      assessment: 'Stable neuro exam but SBP creeping toward 180 mmHg limit. Bleeding risk remains elevated during initial 24-hour window.',
      recommendation: 'Continue q1h neuro checks, treat SBP >= 180 mmHg per stroke protocol, and keep NPO until swallow screen cleared.',
      keyRisks: 'Hemorrhagic transformation, aspiration risk, delayed 24h CT review.',
      carriedTaskCount: 1,
      activeAlertCount: 1,
    },
    audits: [
      {
        id: 'aud-alvarez-1',
        patientId: 'pt-alvarez-weber',
        patientLabel: 'Hannah Weber',
        eventType: 'alert_escalated',
        severity: 'critical',
        summary: 'Acute delirium & fever alert escalated to Tier 1',
        details: 'Routed to Charge Nurse & Resident On-Call after initial SLA breach.',
      },
      {
        id: 'aud-alvarez-2',
        patientId: 'pt-alvarez-mendes',
        patientLabel: 'Carlos Mendes',
        eventType: 'handover_submitted',
        severity: 'warning',
        summary: 'Post-tPA stroke SBAR handover awaiting acceptance',
        details: 'Includes pending 24h head CT and BP cap monitoring instructions.',
      },
    ],
  };
}

export async function seedDoctorDatabase(
  actor: ClinicianProfile,
  currentShift: ShiftName,
  target: DoctorDatasetKey | 'all'
): Promise<{ patientCount: number; doctorCount: number }> {
  const keys: DoctorDatasetKey[] = target === 'all' ? ['khan', 'tanaka', 'alvarez'] : [target];
  const nowMs = Date.now();
  const timeLabel = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  let totalPatients = 0;

  for (const key of keys) {
    const content = getDatasetContent(key, currentShift, timeLabel);
    totalPatients += content.patients.length;

    // Batch 1: commit patients first so parent existence checks succeed deterministically
    const patientBatch = writeBatch(db);
    content.patients.forEach((p) => {
      const { score, acuity } = calculateNews2(p.vitals);
      patientBatch.set(doc(db, 'wards', WARD_ID, 'patients', p.id), {
        mrn: p.mrn,
        fullName: p.fullName,
        roomBed: p.roomBed,
        age: p.age,
        sex: p.sex,
        diagnosis: p.diagnosis,
        allergies: p.allergies,
        codeStatus: p.codeStatus,
        admittedLabel: p.admittedLabel,
        acuityTier: acuity,
        news2Score: score,
        vitals: p.vitals,
        assignedDoctorId: p.assignedDoctorId,
        assignedDoctorName: p.assignedDoctorName,
        assignedNurseId: p.assignedNurseId,
        assignedNurseName: p.assignedNurseName,
        ownershipVerified: p.ownershipVerified,
        ...(p.ownershipVerified ? { ownershipVerifiedBy: actor.displayName } : {}),
        currentShift,
        handoverStatus: p.handoverStatus,
        shiftNotes: p.shiftNotes,
        aiRiskSummary: '',
        status: 'admitted',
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

    // Batch 2: child alerts, tasks, handover, and audit events (<= 10 docs per batch)
    const childBatch = writeBatch(db);
    content.alerts.forEach((a) => {
      childBatch.set(doc(db, 'wards', WARD_ID, 'alerts', a.id), {
        patientId: a.patientId,
        patientLabel: a.patientLabel,
        roomBed: a.roomBed,
        severity: a.severity,
        category: a.category,
        title: a.title,
        details: a.details,
        source: a.source,
        targetDoctorName: a.targetDoctorName,
        targetNurseName: a.targetNurseName,
        status: a.status,
        escalationLevel: a.escalationLevel,
        escalatedTo: a.escalatedTo,
        ackDeadlineMs: nowMs + a.slaOffsetMin * 60 * 1000,
        ...(a.status === 'acknowledged'
          ? {
              acknowledgedByUid: actor.uid,
              acknowledgedByName: actor.displayName,
              acknowledgedAtMs: nowMs - 5 * 60 * 1000,
            }
          : {}),
        actionTaken: a.actionTaken,
        ownerId: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    content.tasks.forEach((t) => {
      childBatch.set(doc(db, 'wards', WARD_ID, 'tasks', t.id), {
        patientId: t.patientId,
        patientLabel: t.patientLabel,
        roomBed: t.roomBed,
        title: t.title,
        category: t.category,
        priority: t.priority,
        ownerRole: t.ownerRole,
        assignedToName: t.assignedToName,
        dueTimeLabel: t.dueTimeLabel,
        shiftCreated: t.shiftCreated,
        shiftCurrent: currentShift,
        carryoverCount: t.carryoverCount,
        status: t.status,
        completionNote: '',
        ownerId: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const ho = content.handover;
    childBatch.set(doc(db, 'wards', WARD_ID, 'handovers', ho.id), {
      patientId: ho.patientId,
      patientLabel: ho.patientLabel,
      roomBed: ho.roomBed,
      shiftFrom: 'night',
      shiftTo: currentShift,
      outgoingUid: actor.uid,
      outgoingName: ho.outgoingName,
      outgoingRole: ho.outgoingRole,
      incomingUid: '',
      incomingName: ho.incomingName,
      incomingRole: ho.incomingRole,
      situation: ho.situation,
      background: ho.background,
      assessment: ho.assessment,
      recommendation: ho.recommendation,
      keyRisks: ho.keyRisks,
      carriedTaskCount: ho.carriedTaskCount,
      activeAlertCount: ho.activeAlertCount,
      aiAssisted: false,
      readBackConfirmed: false,
      status: 'pending_acceptance',
      acceptanceNote: '',
      ownerId: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    content.audits.forEach((ev) => {
      childBatch.set(doc(db, 'wards', WARD_ID, 'auditEvents', ev.id), {
        patientId: ev.patientId,
        patientLabel: ev.patientLabel,
        eventType: ev.eventType,
        severity: ev.severity,
        summary: ev.summary,
        details: ev.details,
        shift: currentShift,
        actorUid: actor.uid,
        actorName: actor.displayName.slice(0, 100),
        actorRole: ROLE_LABELS[actor.role].slice(0, 40),
        refId: '',
        ownerId: actor.uid,
        createdAt: serverTimestamp(),
      });
    });

    try {
      await childBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `wards/${WARD_ID}`);
    }
  }

  return { patientCount: totalPatients, doctorCount: keys.length };
}
