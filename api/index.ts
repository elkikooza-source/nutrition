import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  MealEntry,
  UserProfile,
  WaterLog,
  WeightEntry,
} from '../src/types/nutrition.ts';
import {
  appendChatTurn,
  authenticateUser,
  clearClientChat,
  createClientMeal,
  createPersistentSession,
  deleteClientMeal,
  getClientState,
  getStorageDiagnostics,
  isSupabaseConfigured,
  registerUser,
  removeWeightEntry,
  resetClientState,
  resolveSessionFromRequest,
  revokeSessionFromRequest,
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
import {
  buildLogoutCookieHeader,
  buildSessionCookieHeader,
  verifyCsrfProtection,
} from '../server/auth.ts';

type VercelRequest = IncomingMessage & {
  body?: unknown;
  query?: Record<string, string | string[]>;
};

function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
  extraHeaders?: Record<string, string>
): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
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
    const diag = getStorageDiagnostics();
    sendJson(res, 200, {
      ok: true,
      service: 'Kiko AI (Nutrition Assistant)',
      runtime: 'vercel',
      ...diag,
    });
    return;
  }

  if (!verifyCsrfProtection(req)) {
    sendJson(res, 403, { error: 'Invalid request origin.' });
    return;
  }

  try {
    if (subPath === '/auth/session' && method === 'GET') {
      const session = await resolveSessionFromRequest(req);
      if (!session) {
        sendJson(res, 200, { user: null, state: null });
        return;
      }
      const today = parsedUrl.searchParams.get('today') ?? undefined;
      const state = await getClientState(session.uid, today);
      sendJson(res, 200, {
        user: { id: session.uid, username: session.username },
        state,
      });
      return;
    }

    if (subPath === '/auth/register' && method === 'POST') {
      const body = await readJsonBody<{
        username?: string;
        password?: string;
        today?: string;
        rememberMe?: boolean;
      }>(req);
      if (!body.username || !body.password) {
        sendJson(res, 400, { error: 'Username and password are required.' });
        return;
      }
      const persistLogin = body.rememberMe !== false;
      try {
        const user = await registerUser(body.username, body.password);
        const { token } = await createPersistentSession(user, persistLogin);
        const state = await getClientState(user.id, body.today);
        sendJson(
          res,
          201,
          { user, state },
          { 'Set-Cookie': buildSessionCookieHeader(req, token, persistLogin) }
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to create account.';
        const status =
          msg.includes('already taken') || msg.includes('must be') ? 400 : 500;
        sendJson(res, status, { error: msg });
      }
      return;
    }

    if (subPath === '/auth/login' && method === 'POST') {
      const body = await readJsonBody<{
        username?: string;
        password?: string;
        today?: string;
        rememberMe?: boolean;
      }>(req);
      if (!body.username || !body.password) {
        sendJson(res, 400, { error: 'Username and password are required.' });
        return;
      }
      const persistLogin = body.rememberMe !== false;
      try {
        const user = await authenticateUser(body.username, body.password);
        if (!user) {
          sendJson(res, 401, { error: 'Invalid username or password.' });
          return;
        }
        const { token } = await createPersistentSession(user, persistLogin);
        const state = await getClientState(user.id, body.today);
        sendJson(
          res,
          200,
          { user, state },
          { 'Set-Cookie': buildSessionCookieHeader(req, token, persistLogin) }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sign-in failed.';
        const status = msg.includes('Database not connected') ? 503 : 500;
        sendJson(res, status, { error: msg });
      }
      return;
    }

    if (subPath === '/auth/logout' && method === 'POST') {
      await revokeSessionFromRequest(req);
      sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': buildLogoutCookieHeader(req) }
      );
      return;
    }

    // Protected routes require authenticated database-backed session
    const session = await resolveSessionFromRequest(req);
    if (!session) {
      sendJson(res, 401, { error: 'Please sign in to continue.' });
      return;
    }
    const userId = session.uid;

    if (method === 'POST' && subPath === '/analyze-food') {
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
      return;
    }

    if (subPath === '/state' && method === 'GET') {
      const today = parsedUrl.searchParams.get('today') ?? undefined;
      const state = await getClientState(userId, today);
      sendJson(res, 200, state);
      return;
    }

    if (subPath === '/state' && method === 'DELETE') {
      await resetClientState(userId);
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
      const saved = await saveClientProfile(userId, profile);
      sendJson(res, 200, saved);
      return;
    }

    if (subPath === '/meals' && method === 'POST') {
      const body = await readJsonBody<Partial<MealEntry>>(req);
      const meal = await createClientMeal(userId, body);
      sendJson(res, 201, meal);
      return;
    }

    if (subPath.startsWith('/meals/')) {
      const mealId = decodeURIComponent(subPath.slice('/meals/'.length));
      if (method === 'PUT') {
        const body = await readJsonBody<Partial<MealEntry>>(req);
        const updated = await updateClientMeal(userId, mealId, body);
        if (!updated) {
          sendJson(res, 404, { error: 'Meal not found.' });
          return;
        }
        sendJson(res, 200, updated);
        return;
      }
      if (method === 'DELETE') {
        await deleteClientMeal(userId, mealId);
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
      const saved = await upsertWaterLog(userId, {
        date: body.date,
        amountMl: Number(body.amountMl) || 0,
      });
      sendJson(res, 200, saved);
      return;
    }

    if (subPath === '/weights' && method === 'POST') {
      const body = await readJsonBody<Partial<WeightEntry>>(req);
      const saved = await upsertWeightEntry(userId, body);
      sendJson(res, 200, saved);
      return;
    }

    if (subPath.startsWith('/weights/') && method === 'DELETE') {
      const weightId = decodeURIComponent(subPath.slice('/weights/'.length));
      await removeWeightEntry(userId, weightId);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (subPath === '/assistant/chat') {
      if (method === 'DELETE') {
        await clearClientChat(userId);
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

        const state = await getClientState(userId, activeDate);
        const { userMsg, assistantMsg } = await generateNutritionReply({
          state,
          message: cleanMessage,
          activeDate,
        });
        const chatHistory = await appendChatTurn(
          userId,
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
