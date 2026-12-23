import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({ limit: '1mb' }));

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getApiErrorStatus(err: unknown): number {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('API_KEY') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
    return 403;
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return 429;
  }
  if (message.includes('not configured')) {
    return 503;
  }
  return 500;
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/ai/sbar', async (req, res) => {
  try {
    const body = req.body ?? {};
    const patient = body.patient ?? {};
    const alerts = Array.isArray(body.alerts) ? body.alerts.slice(0, 15) : [];
    const tasks = Array.isArray(body.tasks) ? body.tasks.slice(0, 20) : [];
    const shiftFrom = sanitizeText(body.shiftFrom, 20) || 'day';
    const shiftTo = sanitizeText(body.shiftTo, 20) || 'evening';

    const clinicalContext = JSON.stringify({
      patient: {
        name: sanitizeText(patient.fullName, 100),
        roomBed: sanitizeText(patient.roomBed, 32),
        age: Number(patient.age) || 0,
        sex: sanitizeText(patient.sex, 4),
        diagnosis: sanitizeText(patient.diagnosis, 200),
        allergies: sanitizeText(patient.allergies, 160),
        codeStatus: sanitizeText(patient.codeStatus, 40),
        news2Score: Number(patient.news2Score) || 0,
        acuityTier: sanitizeText(patient.acuityTier, 20),
        vitals: patient.vitals ?? {},
        assignedDoctor: sanitizeText(patient.assignedDoctorName, 100),
        assignedNurse: sanitizeText(patient.assignedNurseName, 100),
        shiftNotes: sanitizeText(patient.shiftNotes, 1500),
      },
      shiftTransition: `${shiftFrom} -> ${shiftTo}`,
      activeAlerts: alerts.map((a: Record<string, unknown>) => ({
        severity: sanitizeText(a.severity, 20),
        category: sanitizeText(a.category, 40),
        title: sanitizeText(a.title, 160),
        details: sanitizeText(a.details, 400),
        status: sanitizeText(a.status, 30),
        escalationLevel: Number(a.escalationLevel) || 0,
      })),
      pendingTasks: tasks.map((t: Record<string, unknown>) => ({
        title: sanitizeText(t.title, 180),
        category: sanitizeText(t.category, 30),
        priority: sanitizeText(t.priority, 20),
        ownerRole: sanitizeText(t.ownerRole, 20),
        dueTimeLabel: sanitizeText(t.dueTimeLabel, 40),
        carryoverCount: Number(t.carryoverCount) || 0,
        status: sanitizeText(t.status, 30),
      })),
    });

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a clinical handover assistant supporting inpatient physicians and nurses during shift change. ' +
        'Produce concise, evidence-based SBAR (Situation, Background, Assessment, Recommendation) handover text strictly grounded in the provided patient facts. ' +
        'Never invent lab values, medications, or events not present in the input. ' +
        'Use objective, direct clinical phrasing designed to minimize reading time. Keep each field under 750 characters.',
      input: `Draft a structured SBAR shift handover and concise keyRisks summary from this inpatient snapshot:\n${clinicalContext}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            situation: { type: 'string', description: 'Current acute issue, bedside identity, NEWS2 urgency, and reason for heightened attention.' },
            background: { type: 'string', description: 'Primary diagnosis, pertinent allergies, code status, key shift trajectory, and prior context.' },
            assessment: { type: 'string', description: 'Clinical interpretation of current vitals, NEWS2 score, unresolved alerts, and stability trend.' },
            recommendation: { type: 'string', description: 'Specific prioritized actions, monitoring cadence, escalation triggers, and pending tasks for incoming team.' },
            keyRisks: { type: 'string', description: 'One concise line listing the top 2-3 immediate deterioration or handover-failure risks.' },
          },
          required: ['situation', 'background', 'assessment', 'recommendation', 'keyRisks'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.status(502).json({ error: 'The model returned an empty SBAR response. Please try again.' });
      return;
    }
    const parsed = JSON.parse(raw);
    res.json({
      situation: sanitizeText(parsed.situation, 1400),
      background: sanitizeText(parsed.background, 1400),
      assessment: sanitizeText(parsed.assessment, 1400),
      recommendation: sanitizeText(parsed.recommendation, 1400),
      keyRisks: sanitizeText(parsed.keyRisks, 900),
    });
  } catch (err) {
    console.error('SBAR generation failed:', err);
    const status = getApiErrorStatus(err);
    const msg =
      status === 403
        ? 'Gemini API key issue. Verify your configured key in Settings > Secrets.'
        : status === 429
          ? 'Rate limit reached while generating the SBAR handover. Wait briefly and retry.'
          : err instanceof Error
            ? err.message
            : 'Unable to generate SBAR handover.';
    res.status(status).json({ error: msg });
  }
});

app.post('/api/ai/risk-summary', async (req, res) => {
  try {
    const body = req.body ?? {};
    const patient = body.patient ?? {};
    const alerts = Array.isArray(body.alerts) ? body.alerts.slice(0, 15) : [];
    const tasks = Array.isArray(body.tasks) ? body.tasks.slice(0, 20) : [];

    const payload = JSON.stringify({
      patient: {
        roomBed: sanitizeText(patient.roomBed, 32),
        diagnosis: sanitizeText(patient.diagnosis, 200),
        news2Score: Number(patient.news2Score) || 0,
        vitals: patient.vitals ?? {},
        shiftNotes: sanitizeText(patient.shiftNotes, 1200),
      },
      alerts: alerts.map((a: Record<string, unknown>) => ({
        severity: sanitizeText(a.severity, 20),
        title: sanitizeText(a.title, 160),
        status: sanitizeText(a.status, 30),
        escalationLevel: Number(a.escalationLevel) || 0,
      })),
      pendingTasks: tasks.map((t: Record<string, unknown>) => ({
        title: sanitizeText(t.title, 180),
        priority: sanitizeText(t.priority, 20),
        carryoverCount: Number(t.carryoverCount) || 0,
        dueTimeLabel: sanitizeText(t.dueTimeLabel, 40),
      })),
    });

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a clinical safety briefing assistant. Summarize the patient risk profile, active changes in condition, and top immediate watch items in plain, scannable prose (2-4 crisp sentences, under 450 characters). Never fabricate data.',
      input: `Summarize immediate risks, changes in condition, and overdue/pending handover priorities:\n${payload}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
          },
          required: ['summary'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.status(502).json({ error: 'Empty risk summary response.' });
      return;
    }
    const parsed = JSON.parse(raw);
    res.json({ summary: sanitizeText(parsed.summary, 1800) });
  } catch (err) {
    console.error('Risk summary failed:', err);
    const status = getApiErrorStatus(err);
    res.status(status).json({
      error: err instanceof Error ? err.message : 'Unable to summarize patient risks.',
    });
  }
});

app.post('/api/ai/incident-reconstruction', async (req, res) => {
  try {
    const body = req.body ?? {};
    const patientLabel = sanitizeText(body.patientLabel, 120) || 'Selected Inpatient';
    const events = Array.isArray(body.events) ? body.events.slice(0, 60) : [];
    const alerts = Array.isArray(body.alerts) ? body.alerts.slice(0, 20) : [];

    if (events.length === 0) {
      res.status(400).json({ error: 'At least one audit event is required to reconstruct an incident timeline.' });
      return;
    }

    const payload = JSON.stringify({
      patientLabel,
      events: events.map((e: Record<string, unknown>) => ({
        timestampLabel: sanitizeText(e.timestampLabel, 40),
        eventType: sanitizeText(e.eventType, 40),
        severity: sanitizeText(e.severity, 20),
        actorName: sanitizeText(e.actorName, 100),
        actorRole: sanitizeText(e.actorRole, 40),
        shift: sanitizeText(e.shift, 20),
        summary: sanitizeText(e.summary, 240),
        details: sanitizeText(e.details, 400),
      })),
      alertLatencyFacts: alerts.map((a: Record<string, unknown>) => ({
        title: sanitizeText(a.title, 160),
        severity: sanitizeText(a.severity, 20),
        status: sanitizeText(a.status, 30),
        escalationLevel: Number(a.escalationLevel) || 0,
        targetDoctorName: sanitizeText(a.targetDoctorName, 100),
        targetNurseName: sanitizeText(a.targetNurseName, 100),
        acknowledgedByName: sanitizeText(a.acknowledgedByName, 100),
        actionTaken: sanitizeText(a.actionTaken, 300),
      })),
    });

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are an objective hospital patient-safety reviewer reconstructing a chronological event record from verifiable digital audit logs. ' +
        'Use neutral, non-blaming, factual clinical governance language. Strictly cite only events present in the input. ' +
        'Identify ownership transitions, alert acknowledgements/escalations, unclosed tasks carried across shifts, and concrete system-level safeguards.',
      input: `Reconstruct an objective patient-safety review from these immutable audit records:\n${payload}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Short neutral title for the safety reconstruction.' },
            summary: { type: 'string', description: 'Objective 2-4 sentence executive timeline summary.' },
            timelineHighlights: {
              type: 'array',
              items: { type: 'string' },
              description: 'Up to 8 chronological factual milestones with actor, role, and timestamp.',
            },
            ownershipGaps: {
              type: 'array',
              items: { type: 'string' },
              description: 'Up to 4 observed handover, verification, or carryover gaps (or state none observed).',
            },
            escalationFindings: {
              type: 'array',
              items: { type: 'string' },
              description: 'Up to 4 observations on alert routing, acknowledgement, and SLA escalations.',
            },
            recommendations: {
              type: 'array',
              items: { type: 'string' },
              description: 'Up to 4 actionable workflow safeguards to reduce future risk.',
            },
          },
          required: ['title', 'summary', 'timelineHighlights', 'ownershipGaps', 'escalationFindings', 'recommendations'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.status(502).json({ error: 'Model returned an empty reconstruction.' });
      return;
    }
    const parsed = JSON.parse(raw);
    const cleanArr = (arr: unknown, limit: number) =>
      Array.isArray(arr) ? arr.slice(0, limit).map((x) => sanitizeText(String(x), 450)).filter(Boolean) : [];

    res.json({
      title: sanitizeText(parsed.title, 150) || `Safety Review — ${patientLabel}`,
      summary: sanitizeText(parsed.summary, 1800),
      timelineHighlights: cleanArr(parsed.timelineHighlights, 12),
      ownershipGaps: cleanArr(parsed.ownershipGaps, 6),
      escalationFindings: cleanArr(parsed.escalationFindings, 6),
      recommendations: cleanArr(parsed.recommendations, 6),
    });
  } catch (err) {
    console.error('Incident reconstruction failed:', err);
    const status = getApiErrorStatus(err);
    res.status(status).json({
      error: err instanceof Error ? err.message : 'Unable to reconstruct incident timeline.',
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WardGuard server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start WardGuard server:', err);
  process.exit(1);
});
