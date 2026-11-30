import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import type {
  MealEntry,
  UserProfile,
  WaterLog,
  WeightEntry,
} from './src/types/nutrition.ts';
import {
  appendChatTurn,
  authenticateUser,
  cleanupPreviousDaysPhotos,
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
} from './server/supabaseStore.ts';
import {
  analyzeFoodWithGemini,
  formatGeminiError,
  generateNutritionReply,
} from './server/geminiService.ts';
import {
  buildLogoutCookieHeader,
  buildSessionCookieHeader,
  verifyCsrfProtection,
} from './server/auth.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();

function scheduleMidnightPhotoCleanup() {
  const runCleanup = async () => {
    try {
      const { deletedCount } = await cleanupPreviousDaysPhotos();
      if (deletedCount > 0) {
        console.log(
          `[00:00 Photo Cleanup] Removed ${deletedCount} previous-day meal photo(s).`
        );
      }
    } catch (err) {
      console.error('[00:00 Photo Cleanup] Error:', err);
    }
  };

  void runCleanup();
  const now = new Date();
  const nextMidnight = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      0,
      0,
      5
    )
  );
  const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

  setTimeout(() => {
    void runCleanup();
    setInterval(() => {
      void runCleanup();
    }, 24 * 60 * 60 * 1000);
  }, msUntilMidnight);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    const diag = getStorageDiagnostics();
    res.json({
      ok: true,
      service: 'Kiko AI (Nutrition Assistant)',
      ...diag,
    });
  });

  // CSRF check for all state-changing API routes
  app.use('/api', (req, res, next) => {
    if (!verifyCsrfProtection(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    next();
  });

  // Check current signed-in session + load state
  app.get('/api/auth/session', async (req, res) => {
    try {
      const session = await resolveSessionFromRequest(req);
      if (!session) {
        res.json({ user: null, state: null });
        return;
      }
      const todayParam =
        typeof req.query.today === 'string' ? req.query.today : undefined;
      const state = await getClientState(session.uid, todayParam);
      res.json({
        user: { id: session.uid, username: session.username },
        state,
      });
    } catch (err) {
      console.error('GET /api/auth/session error:', err);
      res.status(500).json({ error: 'Failed to load account data.' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    const { username, password, today, rememberMe } = req.body as {
      username?: string;
      password?: string;
      today?: string;
      rememberMe?: boolean;
    };
    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }
    const persistLogin = rememberMe !== false;
    try {
      const user = await registerUser(username, password);
      const { token } = await createPersistentSession(user, persistLogin);
      res.setHeader(
        'Set-Cookie',
        buildSessionCookieHeader(req, token, persistLogin)
      );
      const state = await getClientState(user.id, today);
      res.status(201).json({ user, state });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to create account.';
      const status =
        msg.includes('already taken') || msg.includes('must be') ? 400 : 500;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const { username, password, today, rememberMe } = req.body as {
      username?: string;
      password?: string;
      today?: string;
      rememberMe?: boolean;
    };
    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }
    const persistLogin = rememberMe !== false;
    try {
      const user = await authenticateUser(username, password);
      if (!user) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }
      const { token } = await createPersistentSession(user, persistLogin);
      res.setHeader(
        'Set-Cookie',
        buildSessionCookieHeader(req, token, persistLogin)
      );
      const state = await getClientState(user.id, today);
      res.json({ user, state });
    } catch (err) {
      console.error('POST /api/auth/login error:', err);
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    try {
      await revokeSessionFromRequest(req);
    } catch (err) {
      console.error('POST /api/auth/logout warning:', err);
    }
    res.setHeader('Set-Cookie', buildLogoutCookieHeader(req));
    res.json({ ok: true });
  });

  // Require authenticated session for all protected API endpoints below
  async function requireUserId(
    req: express.Request,
    res: express.Response
  ): Promise<string | null> {
    try {
      const session = await resolveSessionFromRequest(req);
      if (!session) {
        res.status(401).json({ error: 'Please sign in to continue.' });
        return null;
      }
      return session.uid;
    } catch (err) {
      console.error('Session verification error:', err);
      res.status(500).json({ error: 'Failed to verify session.' });
      return null;
    }
  }

  app.get('/api/state', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;
    const todayParam =
      typeof req.query.today === 'string' ? req.query.today : undefined;
    try {
      const state = await getClientState(userId, todayParam);
      res.json(state);
    } catch (err) {
      console.error('GET /api/state error:', err);
      res.status(500).json({ error: 'Failed to load user data.' });
    }
  });

  app.delete('/api/state', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;
    try {
      await resetClientState(userId);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/state error:', err);
      res.status(500).json({ error: 'Failed to reset user data.' });
    }
  });

  app.put('/api/profile', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;
    const profile = req.body as UserProfile;
    if (
      !profile ||
      typeof profile.age !== 'number' ||
      typeof profile.heightCm !== 'number' ||
      typeof profile.currentWeightKg !== 'number' ||
      !profile.targets
    ) {
      res.status(400).json({ error: 'Invalid profile payload.' });
      return;
    }

    try {
      const saved = await saveClientProfile(userId, profile);
      res.json(saved);
    } catch (err) {
      console.error('PUT /api/profile error:', err);
      res.status(500).json({ error: 'Failed to save profile.' });
    }
  });

  app.post('/api/meals', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;
    try {
      const meal = await createClientMeal(
        userId,
        req.body as Partial<MealEntry>
      );
      res.status(201).json(meal);
    } catch (err) {
      console.error('POST /api/meals error:', err);
      const msg = err instanceof Error ? err.message : 'Failed to save meal.';
      res.status(msg.includes('Invalid') ? 400 : 500).json({ error: msg });
    }
  });

  app.put('/api/meals/:id', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;
    try {
      const updated = await updateClientMeal(
        userId,
        req.params.id,
        req.body as Partial<MealEntry>
      );
      if (!updated) {
        res.status(404).json({ error: 'Meal not found.' });
        return;
      }
      res.json(updated);
    } catch (err) {
      console.error('PUT /api/meals/:id error:', err);
      res.status(500).json({ error: 'Failed to update meal.' });
    }
  });

  app.delete('/api/meals/:id', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;
    try {
      await deleteClientMeal(userId, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/meals/:id error:', err);
      res.status(500).json({ error: 'Failed to delete meal.' });
    }
  });

  app.post('/api/water', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;
    const body = req.body as Partial<WaterLog>;
    if (!body?.date) {
      res.status(400).json({ error: 'Date is required.' });
      return;
    }
    try {
      const saved = await upsertWaterLog(userId, {
        date: body.date,
        amountMl: Number(body.amountMl) || 0,
      });
      res.json(saved);
    } catch (err) {
      console.error('POST /api/water error:', err);
      res.status(500).json({ error: 'Failed to update water log.' });
    }
  });

  app.post('/api/weights', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;
    try {
      const entry = await upsertWeightEntry(
        userId,
        req.body as Partial<WeightEntry>
      );
      res.json(entry);
    } catch (err) {
      console.error('POST /api/weights error:', err);
      const msg =
        err instanceof Error ? err.message : 'Failed to save weight entry.';
      res.status(msg.includes('required') ? 400 : 500).json({ error: msg });
    }
  });

  app.delete('/api/weights/:id', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;
    try {
      await removeWeightEntry(userId, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/weights/:id error:', err);
      res.status(500).json({ error: 'Failed to delete weight entry.' });
    }
  });

  app.post('/api/analyze-food', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;
    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'An image is required for analysis.' });
      return;
    }

    try {
      const result = await analyzeFoodWithGemini(imageBase64, mimeType);
      res.json(result);
    } catch (err) {
      console.error('POST /api/analyze-food error:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/assistant/chat', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;

    const { message, todayDate } = req.body as {
      message?: string;
      todayDate?: string;
    };

    if (!message || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'A message is required.' });
      return;
    }

    const cleanMessage = message.trim().slice(0, 2000);
    const activeDate =
      typeof todayDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayDate)
        ? todayDate
        : new Date().toISOString().slice(0, 10);

    try {
      const state = await getClientState(userId, activeDate);
      const { userMsg, assistantMsg } = await generateNutritionReply({
        state,
        message: cleanMessage,
        activeDate,
      });
      const updatedHistory = await appendChatTurn(
        userId,
        userMsg,
        assistantMsg
      );
      res.json({ reply: assistantMsg, chatHistory: updatedHistory });
    } catch (err) {
      console.error('POST /api/assistant/chat error:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.delete('/api/assistant/chat', async (req, res) => {
    const userId = await requireUserId(req, res);
    if (!userId) return;
    try {
      await clearClientChat(userId);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/assistant/chat error:', err);
      res.status(500).json({ error: 'Failed to clear chat history.' });
    }
  });

  scheduleMidnightPhotoCleanup();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `NutriSnap AI server running on http://0.0.0.0:${PORT} (${
        isSupabaseConfigured() ? 'Supabase' : 'Local'
      } storage)`
    );
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
