# WardGuard Clinical Handover

WardGuard is a full-stack inpatient clinical handover, patient ownership, and critical-alert management web application built for hospital ward teams. It replaces fragmented verbal handovers and shared ward-phone notifications with digitally verified clinician responsibility, structured **SBAR** (Situation, Background, Assessment, Recommendation) transfers, SLA-tracked alert escalations, live task carryover across shifts, and an append-only audit timeline for objective patient-safety reviews.

---

## Core Capabilities

- **Named Shift Ownership**: Assigns and verifies a specific responsible doctor and nurse for every inpatient bed across Day (`07:00–15:00`), Evening (`15:00–23:00`), and Night (`23:00–07:00`) shifts.
- **NEWS2 Acuity Prioritization**: Automatically calculates the Royal College of Physicians **NEWS2** score from adult vital signs (RR, SpO2, supplemental O2, SBP, HR, Temp, AVPU) to surface high-risk patients first. Raising NEWS2 by ≥ 2 points or reaching ≥ 7 automatically routes a deterioration alert to the named doctor and nurse.
- **Structured SBAR Handover & Digital Acceptance**: Supports drafting, submitting, returning for clarification, and digitally accepting shift handovers with read-back confirmation. Accepted handovers are **terminally locked** in Firestore, ownership updates to the incoming clinician, and unresolved clinical tasks carry forward automatically.
- **AI-Assisted Clinical Synthesis** (server-side via `/api/ai/*` using `@google/genai` Interactions API):
  - **Draft SBAR**: Synthesizes current vitals, NEWS2 score, diagnosis, active alerts, pending tasks, and shift notes into a concise structured SBAR draft.
  - **Risk Briefing**: Summarizes immediate deterioration risks, clinical changes, and top watch items.
  - **Incident Reconstruction**: Builds an objective, non-blaming chronological safety review directly from the immutable audit timeline.
- **Critical Alert Routing & SLA Escalation**: Routes critical labs, deterioration triggers, urgent orders, and overdue medications directly to assigned clinicians with live countdown timers, one-click acknowledgement, tiered escalation (`Tier 0 → Tier 3`), and documented action closure.
- **Live Clinical Tasks & Shift Carryover**: Tracks pending labs, medications, imaging, assessments, consults, and orders by owner role (`doctor` / `nurse`) and priority (`STAT`, `Urgent`, `Routine`), carrying unresolved tasks forward with carryover counts when handovers are accepted or the ward rotates shifts.
- **Append-Only Safety Audit & CSV Export**: Every ownership change, handover transition, alert action, escalation, task update, and shift rotation writes an immutable record to `auditEvents`. Reviews can be filtered by patient or severity, exported to CSV, or archived as structured `incidentReviews`.
- **Specialty-Based Sample Doctor Databases**: Includes one-click sample panels for rapid exploration:
  - **Dr. Aisha Khan** (`MD` · Cardiology & Acute Medicine — 4 beds)
  - **Dr. Kevin Tanaka** (`MD` · Pulmonology, Sepsis & GI — 4 beds)
  - **Dr. Sofia Alvarez** (`MD` · Neurology & Post-Op Care — 3 beds)

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons |
| Typography | Plus Jakarta Sans, IBM Plex Mono (`tabular-nums`) |
| Server / API | Node.js, Express (`server.ts`), `tsx` in development |
| AI Integration | `@google/genai` Interactions API (`gemini-helium`) via server-side routes |
| Database & Auth | Firebase Firestore (Enterprise rules) & Firebase Authentication (Google Sign-In) |

---

## Project Structure

```text
├── server.ts                         # Express server + Vite middleware + /api/ai/* endpoints
├── index.html                        # HTML entry point & Google Fonts configuration
├── firestore.rules                   # Hardened Firestore security rules (Master Gate, terminal locks, append-only audit)
├── firebase-blueprint.json           # Intermediate schema blueprint for Firestore collections
├── security_spec.md                  # Data invariants & rejected payload specification
├── src/
│   ├── App.tsx                       # Auth gate, live Firestore listeners, navigation shell, SLA ticker
│   ├── index.css                     # Tailwind CSS v4 theme & print styling
│   ├── lib/
│   │   ├── clinical.ts               # Shared types, NEWS2 calculator, staff directory, SLA/date helpers
│   │   ├── firebase.ts               # Firebase SDK initialization & structured error handler
│   │   ├── wardService.ts            # Atomic writeBatch clinical mutations & immutable audit logging
│   │   └── doctorDatasets.ts         # Sample databases organized by doctor specialty
│   └── components/
│       ├── AuthOnboardingView.tsx    # Google Sign-In & clinician role/shift verification
│       ├── WardOverviewView.tsx      # Census table, doctor caseload switcher, admit modal, sample loader
│       ├── PatientDetailDrawer.tsx   # Per-patient ownership, vitals, SBAR editor, alerts & tasks
│       ├── HandoverCenterView.tsx    # Pending SBAR sign-off queue, accepted archive & print view
│       ├── AlertsQueueView.tsx       # Ward-wide routed alerts, SLA timers, escalation & closure
│       ├── TasksCarryoverView.tsx    # Outstanding tasks, carryover counters & discipline filters
│       ├── SafetyAuditView.tsx       # Immutable audit ledger, CSV export & AI incident reviews
│       ├── ClinicianAvatar.tsx       # Portrait component with initials fallback
│       └── ErrorBoundary.tsx         # Structured runtime & Firestore error boundary
```

---

## Firestore Data Model & Security

All clinical records are scoped under `/wards/{wardId}/` and protected by `firestore.rules`:

- `/clinicians/{uid}` — Non-PII clinician shift identity (display name, role, credentials, shift).
- `/usersPrivate/{uid}` — Isolated owner-only email record.
- `/wards/{wardId}` — Ward metadata and active shift state.
- `/wards/{wardId}/members/{uid}` — Active ward membership **Master Gate** required for subcollection access.
- `/wards/{wardId}/patients/{patientId}` — Inpatient demographics, vitals, NEWS2 score, named doctor/nurse ownership, handover status.
- `/wards/{wardId}/handovers/{handoverId}` — Structured SBAR transfers (**locked once `accepted`**).
- `/wards/{wardId}/alerts/{alertId}` — Routed alerts with SLA deadlines & escalation tier (**locked once `closed`**).
- `/wards/{wardId}/tasks/{taskId}` — Live tasks with shift carryover counters.
- `/wards/{wardId}/auditEvents/{eventId}` — **Append-only** immutable timeline (`allow update, delete: if false`).
- `/wards/{wardId}/incidentReviews/{reviewId}` — **Append-only** archived incident reconstructions.

All writes require verified Google authentication (`email_verified == true`), strict key/type/size validation, `ownerId == request.auth.uid`, and server timestamps (`request.time`). Please review and further harden `firestore.rules` before deploying to any real clinical environment.

---

## API Endpoints

All AI calls run exclusively on the server via `server.ts` so credentials are never exposed to the browser:

- `GET /api/health` — Server health check.
- `POST /api/ai/sbar` — Generates structured JSON `{ situation, background, assessment, recommendation, keyRisks }`.
- `POST /api/ai/risk-summary` — Generates a concise risk briefing `{ summary }`.
- `POST /api/ai/incident-reconstruction` — Produces an objective governance review `{ title, summary, timelineHighlights, ownershipGaps, escalationFindings, recommendations }`.

---

## Getting Started Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env` and supply:
   ```env
   GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
   APP_URL="http://localhost:3000"
   ```

3. **Run Firebase configuration**:
   Ensure `firebase-applet-config.json` points to your Firebase project with Google Sign-In and Firestore enabled, and deploy `firestore.rules`.

4. **Start the development server** (port `3000`):
   ```bash
   npm run dev
   ```

5. **Type-check and build for production**:
   ```bash
   npm run lint
   npm run build
   npm start
   ```

---

## Disclaimer

This project is a demonstration prototype using **fictional, synthetic patient records** and is not certified as a medical device or cleared for production clinical use with real Protected Health Information (PHI).
