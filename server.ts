import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ECOSYSTEM_SECRET =
  process.env.ECOSYSTEM_SHARED_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const ECOSYSTEM_HAS_CONFIGURED_SECRET = Boolean(process.env.ECOSYSTEM_SHARED_SECRET?.trim());
const ECOSYSTEM_TOKEN_TTL_MS = 15 * 60 * 1000;
const SOUKAK_PUBLIC_URL =
  process.env.APP_URL?.trim() ||
  'https://ais-pre-irja7qhslx6iwlvtoixvbp-654815552869.europe-west3.run.app';

const DEFAULT_REHEARSING_AUDIO_URI =
  'https://storage.googleapis.com/generativeai-downloads/audio/rehearsing.wav';

const DELIVERY_CRITERIA = [
  'Hesitant, searching for notes, or self-correcting.',
  'Mostly steady with minor pauses.',
  'Polished, fluent, and confident throughout.',
];

interface AnalyzeAudioRequestBody {
  audioUri?: string;
  audioBase64?: string;
  mimeType?: string;
}

function getDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface EcosystemTokenPayload {
  iss: string;
  aud: string;
  uid: string;
  displayName?: string;
  phone?: string;
  email?: string;
  companionUid?: string;
  verified?: boolean;
  iat: number;
  exp: number;
}

function signEcosystemToken(payload: Omit<EcosystemTokenPayload, 'iat' | 'exp'>): {
  token: string;
  expiresAt: number;
} {
  const now = Date.now();
  const fullPayload: EcosystemTokenPayload = {
    ...payload,
    iat: now,
    exp: now + ECOSYSTEM_TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', ECOSYSTEM_SECRET).update(encoded).digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresAt: fullPayload.exp,
  };
}

function verifyEcosystemToken(token: string): EcosystemTokenPayload | null {
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', ECOSYSTEM_SECRET)
    .update(encoded)
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as EcosystemTokenPayload;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid.trim()) {
      return null;
    }
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  const resolveRequestOrigin = (req: Request): string => {
    const forwardedHost = req.headers['x-forwarded-host'];
    const hostHeader = Array.isArray(forwardedHost)
      ? forwardedHost[0]
      : forwardedHost || req.get('host');
    if (hostHeader && typeof hostHeader === 'string') {
      const forwardedProto = req.headers['x-forwarded-proto'];
      const proto = Array.isArray(forwardedProto)
        ? forwardedProto[0]
        : forwardedProto || req.protocol || 'https';
      return `${proto}://${hostHeader}`.replace(/\/$/, '');
    }
    return SOUKAK_PUBLIC_URL.replace(/\/$/, '');
  };

  const applyEcosystemCors = (res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  };

  const buildManifest = (req: Request) => {
    const liveUrl = resolveRequestOrigin(req);
    return {
      ecosystem: 'soukak-accounts-center',
      version: '1.1',
      app: {
        id: 'soukak',
        name: 'سوقك | Soukak',
        url: liveUrl,
        publicUrl: SOUKAK_PUBLIC_URL,
        icon: `${liveUrl}/pwa-512x512.png`,
      },
      handoff: {
        entryUrl: liveUrl,
        supportedQueryParams: [
          'from',
          'app_name',
          'companion_uid',
          'uid',
          'name',
          'phone',
          'email',
          'return_url',
          'ecosystem_token',
        ],
        postMessageType: 'SOUKAK_ECOSYSTEM_HANDOFF',
        verifyEndpoint: '/api/ecosystem/verify-handoff',
        issueEndpoint: '/api/ecosystem/handoff-token',
        signedTokensConfigured: ECOSYSTEM_HAS_CONFIGURED_SECRET,
      },
      privacyMode: {
        locationMode: 'private',
        citiesAndWilayasHidden: true,
      },
    };
  };

  app.options('/.well-known/soukak-ecosystem.json', (_req: Request, res: Response) => {
    applyEcosystemCors(res);
    return res.status(204).end();
  });

  app.get('/.well-known/soukak-ecosystem.json', (req: Request, res: Response) => {
    applyEcosystemCors(res);
    return res.json(buildManifest(req));
  });

  app.options('/api/ecosystem/*', (_req: Request, res: Response) => {
    applyEcosystemCors(res);
    return res.status(204).end();
  });

  app.get('/api/ecosystem/manifest', (req: Request, res: Response) => {
    applyEcosystemCors(res);
    return res.json(buildManifest(req));
  });

  app.post('/api/ecosystem/handoff-token', (req: Request, res: Response) => {
    applyEcosystemCors(res);
    const body = (req.body || {}) as {
      uid?: string;
      displayName?: string;
      phone?: string;
      email?: string;
      targetAppId?: string;
      companionUid?: string;
    };

    const uid = typeof body.uid === 'string' ? body.uid.trim().slice(0, 128) : '';
    if (!uid) {
      return res.status(400).json({ error: 'uid is required.' });
    }

    const { token, expiresAt } = signEcosystemToken({
      iss: 'soukak',
      aud:
        typeof body.targetAppId === 'string' && body.targetAppId.trim()
          ? body.targetAppId.trim().slice(0, 64)
          : 'mauri_live',
      uid,
      displayName:
        typeof body.displayName === 'string' && body.displayName.trim()
          ? body.displayName.trim().slice(0, 80)
          : undefined,
      phone:
        typeof body.phone === 'string' && /^[234][0-9]{7}$/.test(body.phone.trim())
          ? body.phone.trim()
          : undefined,
      email:
        typeof body.email === 'string' && body.email.includes('@')
          ? body.email.trim().slice(0, 120)
          : undefined,
      companionUid:
        typeof body.companionUid === 'string' && body.companionUid.trim()
          ? body.companionUid.trim().slice(0, 128)
          : undefined,
      verified: true,
    });

    return res.json({
      token,
      expiresAt,
      signatureMode: ECOSYSTEM_HAS_CONFIGURED_SECRET ? 'shared-secret' : 'runtime-ephemeral',
    });
  });

  app.post('/api/ecosystem/verify-handoff', (req: Request, res: Response) => {
    applyEcosystemCors(res);
    const body = (req.body || {}) as { token?: string };
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (!token) {
      return res.status(400).json({ valid: false, error: 'token is required.' });
    }

    const verified = verifyEcosystemToken(token);
    if (!verified) {
      return res.json({ valid: false });
    }

    return res.json({
      valid: true,
      payload: {
        iss: verified.iss,
        aud: verified.aud,
        uid: verified.uid,
        displayName: verified.displayName,
        phone: verified.phone,
        email: verified.email,
        companionUid: verified.companionUid,
        verified: true,
      },
    });
  });

  app.post('/api/fcm/send', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        recipientId?: string;
        title?: string;
        body?: string;
        conversationId?: string;
        adId?: string;
        kind?: string;
        tokens?: string[];
      };

      const recipientId = typeof body.recipientId === 'string' ? body.recipientId.trim() : '';
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
      const messageBody = typeof body.body === 'string' ? body.body.trim().slice(0, 400) : '';

      if (!recipientId || !title || !messageBody) {
        return res.status(400).json({ error: 'recipientId, title, and body are required.' });
      }

      const tokens = Array.isArray(body.tokens)
        ? body.tokens.filter((t) => typeof t === 'string' && t.trim().length > 0).slice(0, 20)
        : [];

      const fcmServerKey = process.env.FCM_SERVER_KEY;
      if (fcmServerKey && tokens.length > 0) {
        const fcmRes = await fetch('https://fcm.googleapis.com/fcm/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `key=${fcmServerKey}`,
          },
          body: JSON.stringify({
            registration_ids: tokens,
            notification: {
              title,
              body: messageBody,
              icon: '/pwa-192x192.png',
            },
            data: {
              title,
              body: messageBody,
              conversationId: typeof body.conversationId === 'string' ? body.conversationId : '',
              adId: typeof body.adId === 'string' ? body.adId : '',
              kind: typeof body.kind === 'string' ? body.kind : 'message',
            },
          }),
        });

        const fcmResult = await fcmRes.json().catch(() => ({}));
        return res.json({ ok: fcmRes.ok, mode: 'fcm-legacy-http', result: fcmResult });
      }

      return res.json({
        ok: true,
        mode: 'realtime-and-fcm-client',
        queuedFor: recipientId,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to process FCM notification.';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/decisions/analyze-audio', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as AnalyzeAudioRequestBody;
      const mimeType =
        typeof body.mimeType === 'string' && body.mimeType.trim().startsWith('audio/')
          ? body.mimeType.trim()
          : 'audio/wav';

      const audioBlock =
        typeof body.audioBase64 === 'string' && body.audioBase64.trim().length > 0
          ? {
              type: 'audio' as const,
              data: body.audioBase64.trim(),
              mime_type: mimeType,
            }
          : {
              type: 'audio' as const,
              uri:
                typeof body.audioUri === 'string' && body.audioUri.startsWith('https://')
                  ? body.audioUri.trim()
                  : DEFAULT_REHEARSING_AUDIO_URI,
              mime_type: mimeType,
            };

      const decisionsAi = getDecisionsClient();
      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input: [audioBlock],
        questions: {
          mentions_launch: {
            type: 'noul',
            instructions: 'Is the speaker talking about a product campaign launch?',
          },
          delivery: {
            type: 'score',
            instructions: 'How fluent and prepared does the speaker sound?',
            criteria: DELIVERY_CRITERIA,
          },
        },
      });

      if (!result.answers) {
        return res.status(400).json({
          error: 'No decision answers returned for the provided audio input.',
          promptFeedback: result.prompt_feedback ?? null,
        });
      }

      const mentionsLaunch = result.answers.mentions_launch;
      const delivery = result.answers.delivery;

      return res.json({
        model: 'gemini-decision-1',
        mentions_launch:
          mentionsLaunch?.type === 'noul'
            ? {
                noul: mentionsLaunch.noul,
                confidence: mentionsLaunch.confidence,
              }
            : null,
        delivery:
          delivery?.type === 'score'
            ? {
                score: delivery.score,
                confidence: delivery.confidence,
                probabilities: delivery.probabilities,
                legend: delivery.legend,
              }
            : null,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to analyze audio.';
      const statusCode =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      return res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: message,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      plugins: [
        {
          name: 'disable-hmr-websocket-connect',
          enforce: 'post',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs') || id.includes('vite\\dist\\client\\client.mjs')) {
              return code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket connection disabled */'
                )
                .replace(
                  'else throw new SendBeforeConnectError("send was called before connect");',
                  'else return;'
                )
                .replace(
                  'else throw new SendBeforeConnectError("invoke was called before connect");',
                  'else return;'
                );
            }
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Soukak server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
