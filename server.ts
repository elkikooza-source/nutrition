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
  cleanupPreviousDaysPhotos,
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
} from './server/supabaseStore.ts';
import {
  analyzeFoodWithGemini,
  formatGeminiError,
  generateNutritionReply,
} from './server/geminiService.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();

function extractClientId(req: express.Request): string | null {
  const headerVal = req.header('x-client-id');
  if (!isValidUuid(headerVal)) {
    return null;
  }
  return headerVal.trim().toLowerCase();
}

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

  // Run once on startup and then every midnight UTC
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
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'NutriSnap AI',
      storage: isSupabaseConfigured() ? 'supabase' : 'local',
    });
  });

  app.get('/api/state', async (req, res) => {
    const clientId = extractClientId(req);
    if (!clientId) {
      res.status(400).json({ error: 'Valid x-client-id header is required.' });
      return;
    }
    const todayParam =
      typeof req.query.today === 'string' ? req.query.today : undefined;
    try {
      const state = await getClientState(clientId, todayParam);
      res.json(state);
    } catch (err) {
      console.error('GET /api/state error:', err);
      res.status(500).json({ error: 'Failed to load user data.' });
    }
  });

  app.delete('/api/state', async (req, res) => {
    const clientId = extractClientId(req);
    if (!clientId) {
      res.status(400).json({ error: 'Valid x-client-id header is required.' });
      return;
    }
    try {
      await resetClientState(clientId);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/state error:', err);
      res.status(500).json({ error: 'Failed to reset user data.' });
    }
  });

  app.put('/api/profile', async (req, res) => {
    const clientId = extractClientId(req);
    if (!clientId) {
      res.status(400).json({ error: 'Valid x-client-id header is required.' });
      return;
    }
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
      const saved = await saveClientProfile(clientId, profile);
      res.json(saved);
    } catch (err) {
      console.error('PUT /api/profile error:', err);
      res.status(500).json({ error: 'Failed to save profile.' });
    }
  });

  app.post('/api/meals', async (req, res) => {
    const clientId = extractClientId(req);
    if (!clientId) {
      res.status(400).json({ error: 'Valid x-client-id header is required.' });
      return;
    }
    try {
      const meal = await createClientMeal(
        clientId,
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
    const clientId = extractClientId(req);
    if (!clientId) {
      res.status(400).json({ error: 'Valid x-client-id header is required.' });
      return;
    }
    try {
      const updated = await updateClientMeal(
        clientId,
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
    const clientId = extractClientId(req);
    if (!clientId) {
      res.status(400).json({ error: 'Valid x-client-id header is required.' });
      return;
    }
    try {
      await deleteClientMeal(clientId, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/meals/:id error:', err);
      res.status(500).json({ error: 'Failed to delete meal.' });
    }
  });

  app.post('/api/water', async (req, res) => {
    const clientId = extractClientId(req);
    if (!clientId) {
      res.status(400).json({ error: 'Valid x-client-id header is required.' });
      return;
    }
    const body = req.body as Partial<WaterLog>;
    if (!body?.date) {
      res.status(400).json({ error: 'Date is required.' });
      return;
    }
    try {
      const saved = await upsertWaterLog(clientId, {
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
    const clientId = extractClientId(req);
    if (!clientId) {
      res.status(400).json({ error: 'Valid x-client-id header is required.' });
      return;
    }
    try {
      const entry = await upsertWeightEntry(
        clientId,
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
    const clientId = extractClientId(req);
    if (!clientId) {
      res.status(400).json({ error: 'Valid x-client-id header is required.' });
      return;
    }
    try {
      await removeWeightEntry(clientId, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/weights/:id error:', err);
      res.status(500).json({ error: 'Failed to delete weight entry.' });
    }
  });

  app.post('/api/analyze-food', async (req, res) => {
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
    const clientId = extractClientId(req);
    if (!clientId) {
      res.status(400).json({ error: 'Valid x-client-id header is required.' });
      return;
    }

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
      const state = await getClientState(clientId, activeDate);
      const { userMsg, assistantMsg } = await generateNutritionReply({
        state,
        message: cleanMessage,
        activeDate,
      });
      const updatedHistory = await appendChatTurn(
        clientId,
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
    const clientId = extractClientId(req);
    if (!clientId) {
      res.status(400).json({ error: 'Valid x-client-id header is required.' });
      return;
    }
    try {
      await clearClientChat(clientId);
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
