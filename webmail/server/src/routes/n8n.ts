import { Router } from 'express';
import type { Request, Response } from 'express';
import { config } from '../config.ts';
import { detectMeetingLocally } from '../meetingDetect.ts';

export const n8nRouter = Router();

/** Erreur normalisée renvoyée par le workflow n8n. */
class N8nWebhookError extends Error {
  readonly code?: string;
  readonly status: number;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'N8nWebhookError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Lit une réponse d'erreur n8n au format `{ success:false, error, code }`
 * et conserve le message métier plutôt qu'un simple code HTTP.
 */
async function readN8nError(response: Awaited<ReturnType<typeof fetch>>): Promise<N8nWebhookError> {
  let message = `Le webhook n8n a renvoyé l'erreur ${response.status}`;
  let code: string | undefined;

  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const payload = (await response.json()) as { error?: unknown; message?: unknown; code?: unknown };
      if (typeof payload.error === 'string' && payload.error.trim()) {
        message = payload.error.trim();
      } else if (typeof payload.message === 'string' && payload.message.trim()) {
        message = payload.message.trim();
      }
      if (typeof payload.code === 'string' && payload.code.trim()) {
        code = payload.code.trim();
      }
    } else {
      const text = (await response.text()).trim();
      if (text && !text.startsWith('<')) message = text.slice(0, 300);
    }
  } catch {
    // Réponse illisible : on garde le message générique.
  }

  return new N8nWebhookError(message, response.status, code);
}

interface GenerateReplyPayload {
  webhookUrl?: string;
  message: {
    uid: number;
    from: { name?: string; address?: string };
    to?: Array<{ name?: string; address?: string }>;
    subject: string;
    date: string;
    text?: string;
    html?: string | null;
  };
  tone?: string;
  instructions?: string;
}

/**
 * Route POST /api/n8n/generate-reply
 * Transmet le message sélectionné au webhook n8n pour générer une réponse intelligente.
 */
n8nRouter.post('/generate-reply', async (req: Request, res: Response) => {
  const { webhookUrl, message, tone = 'professionnel', instructions = '' } = req.body as GenerateReplyPayload;

  if (!message || !message.from) {
    res.status(400).json({ error: 'Données du message incomplètes.' });
    return;
  }

  const targetUrl = (webhookUrl || config.n8nWebhookUrl || '').trim();

  // Si aucune URL n'est configurée, on renvoie une réponse guidée + simulation
  if (!targetUrl) {
    const senderName = message.from?.name || message.from?.address || 'Madame, Monsieur';
    const simulated = generateFallbackReply(senderName, message.subject, tone, instructions);
    res.json({
      success: true,
      reply: simulated,
      source: 'preview',
      warning: "Aucune URL de webhook n8n n'a été configurée. Vous pouvez renseigner votre webhook n8n dans les paramètres ou directement dans la modale.",
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);

    // Si le texte brut est vide mais qu'il y a du HTML, on extrait le texte du HTML.
    const rawText = message.text?.trim() || '';
    const htmlText = message.html
      ? message.html
          .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
          .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim()
      : '';
    const emailBody = rawText || htmlText;

    const payload = {
      event: 'email_reply_generation',
      message: {
        uid: message.uid,
        from: message.from,
        to: message.to,
        subject: message.subject || '(aucun objet)',
        date: message.date,
        text: emailBody,
        snippet: emailBody.slice(0, 600),
      },
      tone,
      instructions,
      timestamp: new Date().toISOString(),
    };

    const n8nResponse = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!n8nResponse.ok) {
      throw await readN8nError(n8nResponse);
    }

    const contentType = n8nResponse.headers.get('content-type') || '';
    let generatedReply = '';

    if (contentType.includes('application/json')) {
      const json = await n8nResponse.json();
      generatedReply = extractReplyFromJson(json);
    } else {
      generatedReply = await n8nResponse.text();
    }

    if (!generatedReply || !generatedReply.trim()) {
      // Si n8n a répondu un succès 200 vide, générer une réponse de repli
      const senderName = message.from?.name || message.from?.address || 'Bonjour';
      generatedReply = generateFallbackReply(senderName, message.subject, tone, instructions);
    }

    res.json({
      success: true,
      reply: generatedReply.trim(),
      source: 'n8n',
    });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error('[n8n webhook error]', errorMessage);

    // En cas d'erreur de connexion à n8n, renvoyer une réponse de secours utile avec l'erreur
    const senderName = message.from?.name || message.from?.address || 'Bonjour';
    const fallback = generateFallbackReply(senderName, message.subject, tone, instructions);
    const isWebhookError = err instanceof N8nWebhookError;

    res.json({
      success: false,
      error: isWebhookError ? errorMessage : `Impossible de contacter le workflow n8n (${errorMessage}).`,
      code: err instanceof N8nWebhookError ? err.code : undefined,
      reply: fallback,
      source: 'fallback',
    });
  }
});

/**
 * Route POST /api/n8n/summarize
 * Transmet le message sélectionné au webhook n8n pour générer un résumé en 3 points clés.
 */
n8nRouter.post('/summarize', async (req: Request, res: Response) => {
  const { webhookUrl, message } = req.body as {
    webhookUrl?: string;
    message: {
      uid: number;
      from: { name?: string; address?: string };
      to?: Array<{ name?: string; address?: string }>;
      subject: string;
      date: string;
      text?: string;
      html?: string | null;
    };
  };

  if (!message) {
    res.status(400).json({ error: 'Message manquant.' });
    return;
  }

  const targetUrl = (webhookUrl || config.n8nWebhookUrl || '').trim();

  // Corps de l'email extrait
  const rawText = message.text?.trim() || '';
  const htmlText = message.html
    ? message.html
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim()
    : '';
  const emailBody = rawText || htmlText;

  if (!targetUrl) {
    // Résumé intelligent de secours si webhook non connecté
    const fallbackBullets = [
      `Objet principal : "${message.subject || 'Sans objet'}" envoyé par ${message.from?.name || message.from?.address}.`,
      `Contenu clé : ${emailBody.slice(0, 150) || 'Aucun corps textuel détecté.'}...`,
      `Action suggérée : Prendre connaissance et formuler un retour si nécessaire.`,
    ];
    res.json({
      success: true,
      summary: fallbackBullets.map((b) => `• ${b}`).join('\n'),
      bullets: fallbackBullets,
      source: 'preview',
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);

    const payload = {
      event: 'summarize_email',
      message: {
        uid: message.uid,
        from: message.from,
        to: message.to,
        subject: message.subject || '(aucun objet)',
        date: message.date,
        text: emailBody,
        snippet: emailBody.slice(0, 1000),
      },
      task: 'Résume cet email de manière claire et percutante en exactement 3 points clés (tirets).',
      timestamp: new Date().toISOString(),
    };

    const n8nResponse = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!n8nResponse.ok) {
      throw await readN8nError(n8nResponse);
    }

    const contentType = n8nResponse.headers.get('content-type') || '';
    let resultText = '';

    if (contentType.includes('application/json')) {
      const json = await n8nResponse.json();
      resultText = extractReplyFromJson(json);
    } else {
      resultText = await n8nResponse.text();
    }

    res.json({
      success: true,
      summary: resultText.trim(),
      source: 'n8n',
    });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error('[n8n summarize error]', errorMessage);

    const fallbackBullets = [
      `Objet : ${message.subject || '(sans objet)'} (de ${message.from?.name || message.from?.address})`,
      `Extrait : ${emailBody.slice(0, 140)}...`,
      `Action : Vérifier le message et répondre si nécessaire.`,
    ];

    res.json({
      success: false,
      error: err instanceof N8nWebhookError ? errorMessage : `Erreur webhook (${errorMessage})`,
      code: err instanceof N8nWebhookError ? err.code : undefined,
      summary: fallbackBullets.map((b) => `• ${b}`).join('\n'),
      bullets: fallbackBullets,
      source: 'fallback',
    });
  }
});

/**
 * Interface pour l'envoi d'email via n8n
 */
interface SendEmailPayload {
  sendWebhookUrl?: string;
  to: string;
  subject: string;
  body: string;
  messageUid?: number;
}

/**
 * Route POST /api/n8n/send-email
 * Transmet l'email à envoyer au webhook d'envoi n8n
 */
n8nRouter.post('/send-email', async (req: Request, res: Response) => {
  const { sendWebhookUrl, to, subject, body, messageUid } = req.body as SendEmailPayload;

  if (!to || !to.trim()) {
    res.status(400).json({ success: false, error: 'Destinataire manquant.' });
    return;
  }

  if (!body || !body.trim()) {
    res.status(400).json({ success: false, error: 'Contenu du message vide.' });
    return;
  }

  const targetUrl = (sendWebhookUrl || config.n8nSendWebhookUrl || config.n8nWebhookUrl || '').trim();

  if (!targetUrl) {
    res.status(400).json({
      success: false,
      error: "Aucune URL de webhook n8n n'a été configurée.",
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    const payload = {
      event: 'send_email',
      to: to.trim(),
      subject: (subject || '').trim(),
      body: body.trim(),
      messageUid,
      sentAt: new Date().toISOString(),
    };

    const n8nResponse = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!n8nResponse.ok) {
      throw await readN8nError(n8nResponse);
    }

    let responseData: any = null;
    const contentType = n8nResponse.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        responseData = await n8nResponse.json();
      } catch {
        responseData = null;
      }
    } else {
      responseData = await n8nResponse.text().catch(() => '');
    }

    res.json({
      success: true,
      message: 'Email envoyé avec succès via le workflow n8n.',
      details: responseData,
    });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error('[n8n send-email error]', errorMessage);

    res.json({
      success: false,
      error: err instanceof N8nWebhookError ? errorMessage : `Erreur workflow n8n : ${errorMessage}`,
      code: err instanceof N8nWebhookError ? err.code : undefined,
    });
  }
});

/**
 * Route POST /api/n8n/cancel-reply
 * Informe le workflow n8n que l'utilisateur a annulé la réponse générée.
 */
n8nRouter.post('/cancel-reply', async (req: Request, res: Response) => {
  const { webhookUrl, messageUid } = req.body;
  const targetUrl = (webhookUrl || config.n8nWebhookUrl || '').trim();

  if (!targetUrl) {
    res.json({ success: true, ignored: true });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'cancel_reply',
        messageUid,
        canceledAt: new Date().toISOString(),
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);
    res.json({ success: true });
  } catch (err) {
    console.error('[n8n cancel-reply notice]', err);
    res.json({ success: false });
  }
});

/**
 * Route GET /api/n8n/config
 * Renvoyer la configuration par défaut (ex. webhooks configurés dans .env)
 */
n8nRouter.get('/config', (_req: Request, res: Response) => {
  res.json({
    hasDefaultWebhook: Boolean(config.n8nWebhookUrl),
    hasDefaultSendWebhook: Boolean(config.n8nSendWebhookUrl),
    defaultWebhookUrl: config.n8nWebhookUrl ? 'Configuré sur le serveur' : null,
    defaultSendWebhookUrl: config.n8nSendWebhookUrl ? 'Configuré sur le serveur' : null,
  });
});

/**
 * Analyse la structure JSON renvoyée par un node n8n (Respond to Webhook, AI Agent, OpenAI, etc.)
 */
function extractReplyFromJson(data: unknown): string {
  if (typeof data === 'string') return data;
  if (!data || typeof data !== 'object') return '';

  if (Array.isArray(data) && data.length > 0) {
    return extractReplyFromJson(data[0]);
  }

  const obj = data as Record<string, unknown>;

  // Champs standards des nodes n8n AI / Webhook
  const possibleFields = [
    'reply',
    'response',
    'text',
    'output',
    'content',
    'message',
    'generated_text',
    'result',
    'answer',
  ];

  for (const field of possibleFields) {
    if (typeof obj[field] === 'string' && obj[field].trim()) {
      return obj[field] as string;
    }
  }

  // Si imbriqué sous output / data
  if (obj.data) return extractReplyFromJson(obj.data);
  if (obj.output) return extractReplyFromJson(obj.output);

  return JSON.stringify(data, null, 2);
}

/**
 * Générateur intelligent de secours selon le ton choisi
 */
function generateFallbackReply(
  senderName: string,
  subject: string,
  tone: string,
  instructions: string,
): string {
  const cleanSubject = (subject || '(aucun objet)').replace(/^re:\s*/i, '');

  if (tone === 'concis') {
    return `Bonjour ${senderName},

Merci pour votre message concernant "${cleanSubject}".

Bien reçu, je m'en occupe et reviens vers vous rapidement.

Cordialement,
Haytam Najim`;
  }

  if (tone === 'positif') {
    return `Bonjour ${senderName},

Merci beaucoup pour votre retour concernant "${cleanSubject}".

C'est parfait, je confirme mon accord. N'hésitez pas si vous avez besoin d'éléments complémentaires de mon côté.

Très bonne journée,
Haytam Najim`;
  }

  if (tone === 'decline') {
    return `Bonjour ${senderName},

Je vous remercie pour votre message concernant "${cleanSubject}".

Après examen, je ne serai malheureusement pas en mesure de donner une suite favorable à cette demande pour le moment.

Je vous remercie pour votre compréhension et vous souhaite une excellente continuation.

Bien cordialement,
Haytam Najim`;
  }

  // Défaut : professionnel
  const customNote = instructions ? `\n(Précision : ${instructions})\n` : '';

  return `Bonjour ${senderName},

J'accuse bonne réception de votre email relatif à "${cleanSubject}".
${customNote}
Je vous remercie pour ces précisions. Je prends note des éléments partagés et reste à votre entière disposition pour tout échange complémentaire.

Bien cordialement,
Haytam Najim`;
}

// ─────────────────────────────────────────────────────────────────
// Route POST /api/n8n/detect-meeting
// Envoie le contenu de l'email au pipeline IA n8n pour détecter
// si l'email contient une demande de réunion / rendez-vous.
// Réponse attendue du webhook n8n :
//   { isMeeting: boolean, confidence: number, reason: string, suggestedTitle?: string }
// ─────────────────────────────────────────────────────────────────

interface DetectMeetingPayload {
  webhookUrl?: string;
  message: {
    uid: number;
    from: { name?: string; address?: string };
    subject: string;
    date: string;
    text?: string;
    html?: string | null;
  };
}

interface DetectMeetingResult {
  isMeeting: boolean;
  confidence: number;   // 0.0 – 1.0
  reason: string;
  suggestedTitle?: string;
  /** Créneau proposé, format AAAA-MM-JJ / HH:MM (compatible champs HTML). */
  suggestedDate?: string;
  suggestedTime?: string;
  source: 'n8n' | 'fallback';
}

n8nRouter.post('/detect-meeting', async (req: Request, res: Response) => {
  const { webhookUrl, message } = req.body as DetectMeetingPayload;

  if (!message || !message.uid) {
    res.status(400).json({ error: 'Message manquant ou invalide.' });
    return;
  }

  const targetUrl = (webhookUrl || config.n8nDetectMeetingWebhookUrl || config.n8nWebhookUrl || '').trim();

  // ── Repli immédiat si aucun webhook n'est configuré ──
  if (!targetUrl) {
    const result: DetectMeetingResult = {
      ...detectMeetingLocally(message),
      source: 'fallback',
    };
    res.json({ success: true, ...result });
    return;
  }

  // ── Appel au pipeline n8n ──
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);

    // Extraction du corps texte brut
    const rawText = message.text?.trim() || '';
    const htmlText = message.html
      ? message.html
          .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
          .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim()
      : '';
    const emailBody = (rawText || htmlText).slice(0, 2000);

    const payload = {
      event: 'detect_meeting',
      message: {
        uid: message.uid,
        from: message.from,
        subject: message.subject || '(sans objet)',
        date: message.date,
        body: emailBody,
      },
      task: `Analyse cet email et détermine s'il contient une demande, une proposition ou une confirmation de réunion, rendez-vous, appel, ou entretien.
Réponds UNIQUEMENT avec ce JSON (pas de markdown) :
{
  "isMeeting": true ou false,
  "confidence": 0.0 à 1.0,
  "reason": "explication courte",
  "suggestedTitle": "titre suggéré pour l'événement si isMeeting est true"
}`,
      timestamp: new Date().toISOString(),
    };

    const n8nResponse = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/plain, */*' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!n8nResponse.ok) {
      const webhookError = await readN8nError(n8nResponse);
      if (n8nResponse.status === 404) {
        // n8n renvoie 404 quand le workflow n'est pas actif : le webhook
        // n'est alors tout simplement pas enregistré.
        throw new N8nWebhookError(
          "Workflow n8n introuvable (404) : activez-le dans n8n (interrupteur « Active ») et vérifiez que le nœud Webhook est en mode production.",
          404,
          webhookError.code,
        );
      }
      throw webhookError;
    }

    const contentType = n8nResponse.headers.get('content-type') || '';
    let parsed: Record<string, unknown> = {};

    if (contentType.includes('application/json')) {
      const raw = await n8nResponse.json();
      // Le node n8n peut renvoyer un tableau [ { isMeeting: ... } ] ou un objet direct
      parsed = Array.isArray(raw) ? (raw[0] as Record<string, unknown>) : (raw as Record<string, unknown>);
      // Parfois le résultat est emballé dans .output ou .text (AI Agent node)
      if (typeof parsed.output === 'string') {
        try { parsed = JSON.parse(parsed.output as string); } catch { /* keep as-is */ }
      }
      if (typeof parsed.text === 'string') {
        try { parsed = JSON.parse((parsed.text as string).replace(/```json?/gi, '').replace(/```/g, '').trim()); } catch { /* keep as-is */ }
      }
    } else {
      // Réponse texte brut : l'IA a renvoyé du JSON en texte
      const raw = await n8nResponse.text();
      const cleaned = raw.replace(/```json?/gi, '').replace(/```/g, '').trim();
      try { parsed = JSON.parse(cleaned); } catch { /* fallback */ }
    }

    const localDetection = detectMeetingLocally(message);
    const isMeeting = Boolean(parsed.isMeeting ?? parsed.is_meeting ?? false);

    // Si l'IA tranche pour l'absence de réunion, aucun créneau n'est renvoyé :
    // un créneau sans réunion n'a rien à préremplir dans l'interface.
    const dateFromAi = parsed.suggestedDate ?? parsed.suggested_date;
    const timeFromAi = parsed.suggestedTime ?? parsed.suggested_time;

    const result: DetectMeetingResult = {
      isMeeting,
      confidence: Number(parsed.confidence ?? 0.7),
      reason: String(parsed.reason ?? 'Analyse IA n8n effectuée.'),
      suggestedTitle: parsed.suggestedTitle
        ? String(parsed.suggestedTitle)
        : parsed.suggested_title
        ? String(parsed.suggested_title)
        : message.subject,
      // L'IA ne renvoie pas toujours le créneau : on le complète par
      // l'extraction locale, sans écraser ce qu'elle a explicitement fourni.
      suggestedDate: isMeeting
        ? dateFromAi
          ? String(dateFromAi)
          : localDetection.suggestedDate
        : undefined,
      suggestedTime: isMeeting
        ? timeFromAi
          ? String(timeFromAi)
          : localDetection.suggestedTime
        : undefined,
      source: 'n8n',
    };

    res.json({ success: true, ...result });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('[detect-meeting error]', errorMsg);

    // Le workflow n8n est injoignable ou inactif : on répond quand même,
    // avec l'analyse locale enrichie du créneau détecté.
    const cause = errorMsg.includes('404')
      ? 'n8n : workflow inactif (404)'
      : `n8n : ${errorMsg.slice(0, 90)}`;

    const result: DetectMeetingResult = {
      ...detectMeetingLocally(message, cause),
      source: 'fallback',
    };
    res.json({
      success: false,
      ...result,
      error: errorMsg,
      code: err instanceof N8nWebhookError ? err.code : undefined,
    });
  }
});

/** Interface pour extract-tasks */
interface ExtractTasksPayload {
  webhookUrl?: string;
  message: {
    uid: number;
    from: { name?: string; address?: string };
    subject: string;
    date: string;
    text?: string;
    html?: string | null;
  };
}

/** Route POST /api/n8n/extract-tasks */
n8nRouter.post('/extract-tasks', async (req: Request, res: Response) => {
  const { webhookUrl, message } = req.body as ExtractTasksPayload;

  if (!message || !message.uid) {
    res.status(400).json({ error: 'Message manquant ou invalide.' });
    return;
  }

  const targetUrl = (webhookUrl || config.n8nWebhookUrl || '').trim();

  if (!targetUrl) {
    const tasks = extractTasksLocally(message);
    res.json({ success: true, tasks, source: 'fallback' });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);

    const rawText = message.text?.trim() || '';
    const htmlText = message.html
      ? message.html
          .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
          .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim()
      : '';
    const emailBody = rawText || htmlText;

    const payload = {
      event: 'extract_tasks',
      message: {
        uid: message.uid,
        from: message.from,
        subject: message.subject || '(aucun objet)',
        date: message.date,
        body: emailBody.slice(0, 3000),
      },
      task: `Extrais les tâches, actions et échéances de cet email.
Réponds UNIQUEMENT avec un JSON de ce format (pas de markdown) :
[
  {
    "title": "titre de la tâche",
    "deadline": "AAAA-MM-JJ" ou null,
    "priority": "low" | "medium" | "high",
    "description": "optionnel, max 100 caractères"
  }
]
`,
      timestamp: new Date().toISOString(),
    };

    const n8nResponse = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!n8nResponse.ok) {
      throw await readN8nError(n8nResponse);
    }

    const contentType = n8nResponse.headers.get('content-type') || '';
    let result: unknown = null;

    if (contentType.includes('application/json')) {
      result = await n8nResponse.json();
    } else {
      const text = await n8nResponse.text();
      result = JSON.parse(text);
    }

    let tasks: Array<{ title: string; deadline?: string; priority?: string; description?: string }>;
    const tasksResult = (result ?? {}) as { tasks?: unknown };
    if (Array.isArray(result)) {
      tasks = result;
    } else if (Array.isArray(tasksResult.tasks)) {
      tasks = tasksResult.tasks as Array<{ title: string; deadline?: string; priority?: string; description?: string }>;
    } else {
      tasks = [];
    }

    // Nettoyer les deadlines non valides
    const cleanedTasks = tasks.map((t: any) => ({
      title: String(t.title || '').slice(0, 120) || 'Tâche sans titre',
      deadline: t.deadline ? String(t.deadline) : undefined,
      priority: t.priority === 'high' || t.priority === 'medium' || t.priority === 'low' ? t.priority : 'medium',
      description: typeof t.description === 'string' ? t.description.slice(0, 100) : undefined,
    })).filter((t: any) => t.title.trim().length > 0);

    res.json({ success: true, tasks: cleanedTasks, source: 'n8n' });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error('[extract-tasks error]', errorMessage);
    const tasks = extractTasksLocally(message);
    res.json({
      success: false,
      tasks,
      source: 'fallback',
      error: errorMessage,
      code: err instanceof N8nWebhookError ? err.code : undefined,
    });
  }
});

/** Fonction de repli locale : extraction sommaire de tâches/échéances */
function extractTasksLocally(message: {
  subject: string;
  text?: string;
  html?: string | null;
}): Array<{
  title: string;
  deadline?: string;
  priority?: 'low' | 'medium' | 'high';
  description?: string;
}> {
  const tasks: Array<{
    title: string;
    deadline?: string;
    priority?: 'low' | 'medium' | 'high';
    description?: string;
  }> = [];
  const body = (message.text || message.html || '').replace(/<[^>]+>/g, ' ');

  // Regex simple pour les dates au format AA/MM/AAAA ou AA-MM-AAAA
  const dateRegex = /\\b(\\d{1,2}[\\/\\-\\.]\\d{1,2}[\\/\\-\\.]\\d{2,4})\\b/g;
  const dates = body.match(dateRegex) || [];

  // On considère chaque paragraphe d'au moins 5 caractères comme une tâche potentielle
  const paragraphs = body.split(/[.!?]+/).filter((l: string) => l.trim().length > 5);

  for (const line of paragraphs) {
    const trimmed = line.trim();
    if (trimmed.length < 5) continue;

    // Détection sommaire de priorité
    let priority: 'low' | 'medium' | 'high' = 'medium';
    if (/urgent|ASAP|critical|prioritaire/i.test(trimmed)) priority = 'high';
    else if (/à faire|next|soon|délai/i.test(trimmed)) priority = 'medium';

    tasks.push({
      title: trimmed.substring(0, 120),
      deadline: dates.length ? dates[0] : undefined,
      priority,
    });
  }

  // On ne garde que les 5 premières tâches max et on filtre les doublons
  const seen = new Set<string>();
  return tasks
    .slice(0, 5)
    .filter((t: any) => {
      const key = t.title.toLowerCase().trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Interface pour translate-email */
interface TranslateEmailPayload {
  webhookUrl?: string;
  message: {
    uid: number;
    from: { name?: string; address?: string };
    subject: string;
    date: string;
    text?: string;
    html?: string | null;
  };
}

/** Route POST /api/n8n/translate-email */
n8nRouter.post('/translate-email', async (req: Request, res: Response) => {
  const { webhookUrl, message } = req.body as TranslateEmailPayload;

  if (!message || !message.uid) {
    res.status(400).json({ error: 'Message manquant ou invalide.' });
    return;
  }

  const targetUrl = (webhookUrl || config.n8nWebhookUrl || '').trim();

  if (!targetUrl) {
    // Fallback : retourne le sujet tel quel (pas de traduction réelle)
    res.json({
      success: true,
      translated: message.subject,
      source: 'fallback',
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);

    const rawText = message.text?.trim() || '';
    const htmlText = message.html
      ? message.html
          .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
          .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim()
      : '';
    const emailBody = rawText || htmlText;

    const payload = {
      event: 'translate_email',
      message: {
        uid: message.uid,
        from: message.from,
        subject: message.subject || '(aucun objet)',
        date: message.date,
        body: emailBody.slice(0, 3000),
      },
      task: `Traduis cet email en français (ou vers la langue cible demandée). Garde le style professionnel. Renvoie UNIQUEMENT le texte traduit, pas de markdown, pas de commentaire.`,
      timestamp: new Date().toISOString(),
    };

    const n8nResponse = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!n8nResponse.ok) {
      throw await readN8nError(n8nResponse);
    }

    const contentType = n8nResponse.headers.get('content-type') || '';
    let result: unknown = null;

    if (contentType.includes('application/json')) {
      result = await n8nResponse.json();
    } else {
      const text = await n8nResponse.text();
      result = JSON.parse(text);
    }

    // Le résultat peut être un string direct ou un objet { translated: "..." }
    const translateResult = (result ?? {}) as { translated?: unknown; text?: unknown };
    let translated: string | undefined;
    if (typeof result === 'string') {
      translated = result;
    } else if (typeof translateResult.translated === 'string') {
      translated = translateResult.translated;
    } else if (typeof translateResult.text === 'string') {
      translated = translateResult.text;
    } else {
      translated = String(result);
    }

    res.json({ success: true, translated, source: 'n8n' });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error('[translate-email error]', errorMessage);
    res.json({
      success: false,
      translated: message.subject,
      source: 'fallback',
      error: errorMessage,
      code: err instanceof N8nWebhookError ? err.code : undefined,
    });
  }
});

/** Interface pour rewrite-draft */
interface RewriteDraftPayload {
  webhookUrl?: string;
  body: string;
  tone?: 'professionnel' | 'concise' | 'positif' | 'decline';
  instructions?: string;
}

/** Route POST /api/n8n/rewrite-draft */
n8nRouter.post('/rewrite-draft', async (req: Request, res: Response) => {
  const { webhookUrl, body, tone = 'professionnel', instructions } = req.body as RewriteDraftPayload;

  if (!body || !body.trim()) {
    res.status(400).json({ error: 'Contenu du brouillon vide.' });
    return;
  }

  const targetUrl = (webhookUrl || config.n8nWebhookUrl || '').trim();

  if (!targetUrl) {
    // Fallback : applique un style basique selon le ton
    const cleaned = body.trim().replace(/\s+/g, ' ');
    let result = cleaned;
    if (tone === 'concise') {
      result = cleaned.split('.').filter((s: string) => s.trim().length > 0).join('. ').slice(0, 300);
    } else if (tone === 'positif') {
      result = `Merci pour votre message.\\n${cleaned.slice(0, 200)}...`;
    } else if (tone === 'decline') {
      result = `Je vous remercie pour votre message.\\nAprès examen, je ne pourrai pas donner suite pour le moment.`;
    }
    res.json({ success: true, rewritten: result, source: 'fallback' });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);

    const payload = {
      event: 'rewrite_draft',
      body: body.trim(),
      tone,
      instructions: instructions || '',
      timestamp: new Date().toISOString(),
    };

    const n8nResponse = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!n8nResponse.ok) {
      throw await readN8nError(n8nResponse);
    }

    const contentType = n8nResponse.headers.get('content-type') || '';
    let result: unknown = null;

    if (contentType.includes('application/json')) {
      result = await n8nResponse.json();
    } else {
      result = await n8nResponse.text();
    }

    let rewritten: string | undefined;
    const rewriteResult = (result ?? {}) as { rewritten?: unknown; text?: unknown };
    if (typeof result === 'string') {
      rewritten = result;
    } else if (typeof rewriteResult.rewritten === 'string') {
      rewritten = rewriteResult.rewritten;
    } else if (typeof rewriteResult.text === 'string') {
      rewritten = rewriteResult.text;
    } else {
      rewritten = String(result);
    }

    res.json({ success: true, rewritten, source: 'n8n' });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error('[rewrite-draft error]', errorMessage);
    const cleaned = (body || '').trim().replace(/\s+/g, ' ');
    let fallback = cleaned;
    if (tone === 'concise') {
      fallback = cleaned.split('.').filter((s: string) => s.trim().length > 0).join('. ').slice(0, 300);
    } else if (tone === 'positif') {
      fallback = `Merci pour votre message.\\n${cleaned.slice(0, 200)}...`;
    } else if (tone === 'decline') {
      fallback = `Je vous remercie pour votre message.\\nAprès examen, je ne pourrai pas donner suite pour le moment.`;
    }
    res.json({
      success: false,
      rewritten: fallback,
      source: 'fallback',
      error: errorMessage,
      code: err instanceof N8nWebhookError ? err.code : undefined,
    });
  }
});

/** Analyse la structure JSON renvoyée par un node n8n (Respond to Webhook, AI Agent, OpenAI, etc.) */

