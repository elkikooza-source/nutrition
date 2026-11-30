import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  MealEntry,
  UserProfile,
  WaterLog,
  WeightEntry,
} from '../src/types/nutrition.ts';
import {
  appendChatTurn,
  clearClientChat,
  createClientMeal,
  deleteClientMeal,
  getClientState,
  isSupabaseConfigured,
  isValidUuid,
  removeWeightEntry,
  resetClientState,
  saveClientProfile,
  updateClientMeal,
  upsertWaterLog,
  upsertWeightEntry,
} from '../server/supabaseStore.ts';
import {
  analyzeFoodWithGemini,
  formatGeminiError,
  generateNutritionReply,
} from '../server/geminiService.ts';

type VercelRequest = IncomingMessage & {
  body?: unknown;
  query?: Record<string, string | string[]>;
};

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T>(req: VercelRequest): Promise<T> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return (req.body ? JSON.parse(req.body) : {}) as T;
    }
    return req.body as T;
  }

  if (req.readableEnded) {
    return {} as T;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

function getHeader(req: IncomingMessage, name: string): string | undefined {
  const val = req.headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0];
  return val;
}

function extractClientId(req: IncomingMessage): string | null {
  const headerVal = getHeader(req, 'x-client-id');
  if (!isValidUuid(headerVal)) return null;
  return headerVal.trim().toLowerCase();
}

export default async function handler(
  req: VercelRequest,
  res: ServerResponse
): Promise<void> {
  const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  const queryPath = parsedUrl.searchParams.get('__path');
  const subPath = queryPath
    ? `/${queryPath.replace(/^\/+/, '')}`
    : parsedUrl.pathname.replace(/^\/api/, '') || '/';
  const method = (req.method ?? 'GET').toUpperCase();

  if (method === 'GET' && subPath === '/health') {
    sendJson(res, 200, {
      ok: true,
      service: 'NutriSnap AI',
      runtime: 'vercel',
      storage: isSupabaseConfigured() ? 'supabase' : 'unconfigured',
    });
    return;
  }

  if (method === 'POST' && subPath === '/analyze-food') {
    try {
      const body = await readJsonBody<{
        imageBase64?: string;
        mimeType?: string;
      }>(req);
      if (!body.imageBase64 || typeof body.imageBase64 !== 'string') {
        sendJson(res, 400, { error: 'An image is required for analysis.' });
        return;
      }
      const result = await analyzeFoodWithGemini(body.imageBase64, body.mimeType);
      sendJson(res, 200, result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      sendJson(res, formatted.status, { error: formatted.message });
    }
    return;
  }

  const clientId = extractClientId(req);
  if (!clientId) {
    sendJson(res, 400, { error: 'Valid x-client-id header is required.' });
    return;
  }

  try {
    if (subPath === '/state' && method === 'GET') {
      const today = parsedUrl.searchParams.get('today') ?? undefined;
      const state = await getClientState(clientId, today);
      sendJson(res, 200, state);
      return;
    }

    if (subPath === '/state' && method === 'DELETE') {
      await resetClientState(clientId);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (subPath === '/profile' && method === 'PUT') {
      const profile = await readJsonBody<UserProfile>(req);
      if (
        !profile ||
        typeof profile.age !== 'number' ||
        typeof profile.heightCm !== 'number' ||
        typeof profile.currentWeightKg !== 'number' ||
        !profile.targets
      ) {
        sendJson(res, 400, { error: 'Invalid profile payload.' });
        return;
      }
      const saved = await saveClientProfile(clientId, profile);
      sendJson(res, 200, saved);
      return;
    }

    if (subPath === '/meals' && method === 'POST') {
      const body = await readJsonBody<Partial<MealEntry>>(req);
      const meal = await createClientMeal(clientId, body);
      sendJson(res, 201, meal);
      return;
    }

    if (subPath.startsWith('/meals/')) {
      const mealId = decodeURIComponent(subPath.slice('/meals/'.length));
      if (method === 'PUT') {
        const body = await readJsonBody<Partial<MealEntry>>(req);
        const updated = await updateClientMeal(clientId, mealId, body);
        if (!updated) {
          sendJson(res, 404, { error: 'Meal not found.' });
          return;
        }
        sendJson(res, 200, updated);
        return;
      }
      if (method === 'DELETE') {
        await deleteClientMeal(clientId, mealId);
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    if (subPath === '/water' && method === 'POST') {
      const body = await readJsonBody<Partial<WaterLog>>(req);
      if (!body?.date) {
        sendJson(res, 400, { error: 'Date is required.' });
        return;
      }
      const saved = await upsertWaterLog(clientId, {
        date: body.date,
        amountMl: Number(body.amountMl) || 0,
      });
      sendJson(res, 200, saved);
      return;
    }

    if (subPath === '/weights' && method === 'POST') {
      const body = await readJsonBody<Partial<WeightEntry>>(req);
      const saved = await upsertWeightEntry(clientId, body);
      sendJson(res, 200, saved);
      return;
    }

    if (subPath.startsWith('/weights/') && method === 'DELETE') {
      const weightId = decodeURIComponent(subPath.slice('/weights/'.length));
      await removeWeightEntry(clientId, weightId);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (subPath === '/assistant/chat') {
      if (method === 'DELETE') {
        await clearClientChat(clientId);
        sendJson(res, 200, { ok: true });
        return;
      }
      if (method === 'POST') {
        const body = await readJsonBody<{
          message?: string;
          todayDate?: string;
        }>(req);
        if (!body.message || !body.message.trim()) {
          sendJson(res, 400, { error: 'A message is required.' });
          return;
        }
        const cleanMessage = body.message.trim().slice(0, 2000);
        const activeDate =
          typeof body.todayDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(body.todayDate)
            ? body.todayDate
            : new Date().toISOString().slice(0, 10);

        const state = await getClientState(clientId, activeDate);
        const { userMsg, assistantMsg } = await generateNutritionReply({
          state,
          message: cleanMessage,
          activeDate,
        });
        const chatHistory = await appendChatTurn(
          clientId,
          userMsg,
          assistantMsg
        );
        sendJson(res, 200, { reply: assistantMsg, chatHistory });
        return;
      }
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error('Vercel API error:', err);
    const formatted = formatGeminiError(err);
    sendJson(res, formatted.status, { error: formatted.message });
  }
}
