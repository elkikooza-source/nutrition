import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AppStatePayload,
  ChatMessage,
  FoodItem,
  MealCategory,
  MealEntry,
  NutritionTargets,
  UserProfile,
  WaterLog,
  WeightEntry,
} from '../src/types/nutrition.ts';
import type { IncomingMessage } from 'node:http';
import {
  createSessionToken,
  getRawSessionCookie,
  hashPassword,
  hashSessionToken,
  validateUsername,
  verifyPassword,
  verifySessionToken,
  type SessionPayload,
} from './auth.ts';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STORAGE_BUCKET = 'meal-photos';

// Use /tmp on read-only serverless filesystems (Vercel/Lambda) when Supabase env vars are not set
const IS_SERVERLESS = Boolean(
  process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.AWS_LAMBDA_FUNCTION_NAME
);
const CLIENTS_DIR = IS_SERVERLESS
  ? path.resolve(os.tmpdir(), 'nutrisnap-data', 'clients')
  : path.resolve(process.cwd(), 'data', 'clients');
const writeQueues = new Map<string, Promise<unknown>>();

function enqueueLocalOp<T>(clientId: string, fn: () => Promise<T>): Promise<T> {
  const prev = writeQueues.get(clientId) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  writeQueues.set(
    clientId,
    next.catch(() => undefined)
  );
  return next;
}

export function isValidUuid(id: string | null | undefined): id is string {
  return Boolean(id && UUID_REGEX.test(id.trim()));
}

function cleanEnvValue(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/^["']|["']$/g, '');
}

function normalizeSupabaseUrl(rawUrl: string | undefined): string {
  return cleanEnvValue(rawUrl)
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

function getSupabaseEnv(): { url: string; key: string } {
  const url = normalizeSupabaseUrl(
    process.env.SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.SUPABASE_PROJECT_URL
  );
  const key = cleanEnvValue(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_KEY ||
      process.env.SUPABASE_KEY
  );
  return { url, key };
}

let cachedSupabase: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  const { url, key } = getSupabaseEnv();
  return Boolean(url && key);
}

export function getStorageDiagnostics(): {
  storage: 'supabase' | 'local' | 'missing-supabase-env';
  hasUrl: boolean;
  hasKey: boolean;
} {
  const { url, key } = getSupabaseEnv();
  if (url && key) {
    return { storage: 'supabase', hasUrl: true, hasKey: true };
  }
  if (IS_SERVERLESS) {
    return {
      storage: 'missing-supabase-env',
      hasUrl: Boolean(url),
      hasKey: Boolean(key),
    };
  }
  return {
    storage: 'local',
    hasUrl: Boolean(url),
    hasKey: Boolean(key),
  };
}

function assertPersistentStorageForServerless(): void {
  if (!IS_SERVERLESS || isSupabaseConfigured()) return;
  const { hasUrl, hasKey } = getStorageDiagnostics();
  const missing: string[] = [];
  if (!hasUrl) missing.push('SUPABASE_URL');
  if (!hasKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  throw new Error(
    `Database not connected on Vercel (missing ${missing.join(
      ' and '
    )}). Add them in Vercel → Settings → Environment Variables and Redeploy so accounts are saved.`
  );
}

function getSupabase(): SupabaseClient {
  if (!cachedSupabase) {
    const { url, key } = getSupabaseEnv();
    if (!url || !key) {
      throw new Error(
        'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not configured.'
      );
    }
    cachedSupabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedSupabase;
}

export function getUtcTodayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function normalizeCategory(value: unknown): MealCategory {
  if (
    value === 'breakfast' ||
    value === 'lunch' ||
    value === 'dinner' ||
    value === 'snacks'
  ) {
    return value;
  }
  return 'snacks';
}

export function sanitizeNumber(val: unknown, min = 0, max = 50000): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, num));
}

function sanitizeItems(rawItems: unknown[]): FoodItem[] {
  return rawItems.map((raw) => {
    const item = (raw ?? {}) as Partial<FoodItem>;
    return {
      id: item.id || crypto.randomUUID(),
      name: String(item.name || 'Food item').slice(0, 120),
      grams: sanitizeNumber(item.grams, 1, 5000),
      calories: Math.round(sanitizeNumber(item.calories, 0, 10000)),
      protein: Math.round(sanitizeNumber(item.protein, 0, 1000) * 10) / 10,
      carbs: Math.round(sanitizeNumber(item.carbs, 0, 1000) * 10) / 10,
      fats: Math.round(sanitizeNumber(item.fats, 0, 1000) * 10) / 10,
      confidence: item.confidence,
      notes: item.notes ? String(item.notes).slice(0, 200) : undefined,
    };
  });
}

function computeTotals(items: FoodItem[]) {
  return items.reduce(
    (acc, i) => ({
      totalCalories: acc.totalCalories + i.calories,
      totalProtein: Math.round((acc.totalProtein + i.protein) * 10) / 10,
      totalCarbs: Math.round((acc.totalCarbs + i.carbs) * 10) / 10,
      totalFats: Math.round((acc.totalFats + i.fats) * 10) / 10,
    }),
    { totalCalories: 0, totalProtein: 0, totalCarbs: 0, totalFats: 0 }
  );
}

function decodeImageDataUrl(
  dataUrl: string
): { buffer: Buffer; mimeType: string; ext: string } | null {
  const match = dataUrl.match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i
  );
  if (!match) return null;
  const mimeType =
    match[1].toLowerCase() === 'image/jpg'
      ? 'image/jpeg'
      : match[1].toLowerCase();
  const ext =
    mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.byteLength > 4_000_000) {
    throw new Error('Meal photo exceeds 4 MB limit.');
  }
  return { buffer, mimeType, ext };
}

/* ---------------- LOCAL FILE FALLBACK ---------------- */

function emptyState(): AppStatePayload {
  return {
    profile: null,
    meals: [],
    weights: [],
    waterLogs: [],
    chatHistory: [],
  };
}

function getLocalFilePath(clientId: string): string {
  if (!isValidUuid(clientId)) throw new Error('Invalid client identifier');
  const resolved = path.resolve(CLIENTS_DIR, `${clientId.toLowerCase()}.json`);
  if (!resolved.startsWith(CLIENTS_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return resolved;
}

async function readLocalState(clientId: string): Promise<AppStatePayload> {
  const filePath = getLocalFilePath(clientId);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppStatePayload>;
    const today = getUtcTodayDate();
    // Automatically strip photos from previous days to keep storage lean
    const meals = Array.isArray(parsed.meals)
      ? parsed.meals.map((m) =>
          m.date < today && m.imageDataUrl
            ? { ...m, imageDataUrl: undefined }
            : m
        )
      : [];
    return {
      profile: parsed.profile ?? null,
      meals,
      weights: Array.isArray(parsed.weights) ? parsed.weights : [],
      waterLogs: Array.isArray(parsed.waterLogs) ? parsed.waterLogs : [],
      chatHistory: Array.isArray(parsed.chatHistory) ? parsed.chatHistory : [],
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? (err as { code?: string }).code
        : undefined;
    if (code === 'ENOENT') return emptyState();
    throw err;
  }
}

async function writeLocalState(
  clientId: string,
  state: AppStatePayload
): Promise<void> {
  await fs.mkdir(CLIENTS_DIR, { recursive: true });
  const filePath = getLocalFilePath(clientId);
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
}

/* ---------------- SUPABASE + UNIFIED STORE API ---------------- */

interface ProfileRow {
  client_id: string;
  gender: UserProfile['gender'];
  age: number;
  height_cm: number;
  current_weight_kg: number;
  start_weight_kg: number;
  target_weight_kg: number;
  activity_level: UserProfile['activityLevel'];
  goal: UserProfile['goal'];
  goal_pace: UserProfile['goalPace'];
  meals_per_day: number;
  targets: NutritionTargets;
  created_at: string;
  updated_at: string;
}

interface MealRow {
  id: string;
  client_id: string;
  date: string;
  category: MealCategory;
  title: string;
  image_path: string | null;
  image_url: string | null;
  items: FoodItem[];
  total_calories: number;
  total_protein: number;
  total_carbs: number;
  total_fats: number;
  is_ai_estimate: boolean;
  created_at: string;
}

function mapProfileRow(row: ProfileRow): UserProfile {
  return {
    gender: row.gender,
    age: Number(row.age),
    heightCm: Number(row.height_cm),
    currentWeightKg: Number(row.current_weight_kg),
    startWeightKg: Number(row.start_weight_kg),
    targetWeightKg: Number(row.target_weight_kg),
    activityLevel: row.activity_level,
    goal: row.goal,
    goalPace: row.goal_pace,
    mealsPerDay: Number(row.meals_per_day),
    targets: row.targets,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function cleanupPreviousDaysPhotos(
  cutoffDate?: string
): Promise<{ deletedCount: number }> {
  const today = cutoffDate || getUtcTodayDate();
  if (!isSupabaseConfigured()) {
    return { deletedCount: 0 };
  }

  const supabase = getSupabase();
  let deletedCount = 0;

  // Process in batches of 100
  for (let i = 0; i < 20; i++) {
    const { data: oldMeals, error: selectErr } = await supabase
      .from('meals')
      .select('id, image_path')
      .lt('date', today)
      .not('image_path', 'is', null)
      .limit(100);

    if (selectErr) throw new Error(selectErr.message);
    if (!oldMeals || oldMeals.length === 0) break;

    const paths = oldMeals
      .map((m) => m.image_path)
      .filter((p): p is string => Boolean(p));

    if (paths.length > 0) {
      const { error: storageErr } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove(paths);
      if (storageErr) {
        console.error('Supabase storage photo cleanup warning:', storageErr.message);
      }
    }

    const ids = oldMeals.map((m) => m.id);
    const { error: updateErr } = await supabase
      .from('meals')
      .update({ image_path: null, image_url: null })
      .in('id', ids);

    if (updateErr) throw new Error(updateErr.message);
    deletedCount += oldMeals.length;

    if (oldMeals.length < 100) break;
  }

  return { deletedCount };
}

export async function getClientState(
  clientId: string,
  clientTodayDate?: string
): Promise<AppStatePayload> {
  if (!isSupabaseConfigured()) {
    return enqueueLocalOp(clientId, () => readLocalState(clientId));
  }

  const supabase = getSupabase();
  const today = clientTodayDate && /^\d{4}-\d{2}-\d{2}$/.test(clientTodayDate)
    ? clientTodayDate
    : getUtcTodayDate();

  // Opportunistic cleanup for this client's old photos on day rollover
  const { data: expiredClientMeals } = await supabase
    .from('meals')
    .select('id, image_path')
    .eq('client_id', clientId)
    .lt('date', today)
    .not('image_path', 'is', null)
    .limit(50);

  if (expiredClientMeals && expiredClientMeals.length > 0) {
    const paths = expiredClientMeals
      .map((m) => m.image_path)
      .filter((p): p is string => Boolean(p));
    if (paths.length > 0) {
      await supabase.storage.from(STORAGE_BUCKET).remove(paths);
    }
    await supabase
      .from('meals')
      .update({ image_path: null, image_url: null })
      .in(
        'id',
        expiredClientMeals.map((m) => m.id)
      );
  }

  const [profileRes, mealsRes, weightsRes, waterRes, chatRes] =
    await Promise.all([
      supabase
        .from('profiles')
        .select('*')
        .eq('client_id', clientId)
        .maybeSingle(),
      supabase
        .from('meals')
        .select('*')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false })
        .limit(300),
      supabase
        .from('weight_entries')
        .select('*')
        .eq('client_id', clientId)
        .order('date', { ascending: true }),
      supabase
        .from('water_logs')
        .select('*')
        .eq('client_id', clientId),
      supabase
        .from('chat_messages')
        .select('*')
        .eq('client_id', clientId)
        .order('created_at', { ascending: true })
        .limit(60),
    ]);

  if (profileRes.error) throw new Error(profileRes.error.message);
  if (mealsRes.error) throw new Error(mealsRes.error.message);
  if (weightsRes.error) throw new Error(weightsRes.error.message);
  if (waterRes.error) throw new Error(waterRes.error.message);
  if (chatRes.error) throw new Error(chatRes.error.message);

  const mealRows = (mealsRes.data ?? []) as MealRow[];

  // Generate fresh signed URLs for active photos
  const pathsToSign = mealRows
    .map((m) => m.image_path)
    .filter((p): p is string => Boolean(p));

  const signedUrlMap = new Map<string, string>();
  if (pathsToSign.length > 0) {
    const { data: signedData } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrls(pathsToSign, 60 * 60 * 6);
    if (signedData) {
      for (const item of signedData) {
        if (item.path && item.signedUrl) {
          signedUrlMap.set(item.path, item.signedUrl);
        }
      }
    }
  }

  const meals: MealEntry[] = mealRows.map((row) => ({
    id: row.id,
    date: row.date,
    category: row.category,
    title: row.title,
    imageDataUrl: row.image_path
      ? signedUrlMap.get(row.image_path) ?? row.image_url ?? undefined
      : undefined,
    items: Array.isArray(row.items) ? row.items : [],
    totalCalories: Number(row.total_calories),
    totalProtein: Number(row.total_protein),
    totalCarbs: Number(row.total_carbs),
    totalFats: Number(row.total_fats),
    isAiEstimate: Boolean(row.is_ai_estimate),
    createdAt: row.created_at,
  }));

  const weights: WeightEntry[] = (weightsRes.data ?? []).map((w) => ({
    id: w.id,
    date: w.date,
    weightKg: Number(w.weight_kg),
    note: w.note ?? undefined,
    createdAt: w.created_at,
  }));

  const waterLogs: WaterLog[] = (waterRes.data ?? []).map((w) => ({
    date: w.date,
    amountMl: Number(w.amount_ml),
  }));

  const chatHistory: ChatMessage[] = (chatRes.data ?? []).map((c) => ({
    id: c.id,
    role: c.role as 'user' | 'assistant',
    content: c.content,
    timestamp: c.created_at,
  }));

  return {
    profile: profileRes.data
      ? mapProfileRow(profileRes.data as ProfileRow)
      : null,
    meals,
    weights,
    waterLogs,
    chatHistory,
  };
}

export async function resetClientState(clientId: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    await enqueueLocalOp(clientId, () => writeLocalState(clientId, emptyState()));
    return;
  }

  const supabase = getSupabase();
  // Remove all storage photos for this client first
  const { data: mealPhotos } = await supabase
    .from('meals')
    .select('image_path')
    .eq('client_id', clientId)
    .not('image_path', 'is', null);

  const paths = (mealPhotos ?? [])
    .map((m) => m.image_path)
    .filter((p): p is string => Boolean(p));
  if (paths.length > 0) {
    await supabase.storage.from(STORAGE_BUCKET).remove(paths);
  }

  const { error } = await supabase
    .from('profiles')
    .delete()
    .eq('client_id', clientId);
  if (error) throw new Error(error.message);
}

export async function saveClientProfile(
  clientId: string,
  profile: UserProfile
): Promise<UserProfile> {
  if (!isSupabaseConfigured()) {
    return enqueueLocalOp(clientId, async () => {
      const state = await readLocalState(clientId);
      const isFirst = !state.profile;
      state.profile = profile;
      if (isFirst && state.weights.length === 0) {
        state.weights.push({
          id: crypto.randomUUID(),
          date: getUtcTodayDate(),
          weightKg: profile.currentWeightKg,
          note: 'Starting weight',
          createdAt: new Date().toISOString(),
        });
      }
      await writeLocalState(clientId, state);
      return profile;
    });
  }

  const supabase = getSupabase();
  const { data: existing } = await supabase
    .from('profiles')
    .select('client_id')
    .eq('client_id', clientId)
    .maybeSingle();

  const { error } = await supabase.from('profiles').upsert(
    {
      client_id: clientId,
      gender: profile.gender,
      age: profile.age,
      height_cm: profile.heightCm,
      current_weight_kg: profile.currentWeightKg,
      start_weight_kg: profile.startWeightKg,
      target_weight_kg: profile.targetWeightKg,
      activity_level: profile.activityLevel,
      goal: profile.goal,
      goal_pace: profile.goalPace,
      meals_per_day: profile.mealsPerDay,
      targets: profile.targets,
      created_at: profile.createdAt || new Date().toISOString(),
      updated_at: profile.updatedAt || new Date().toISOString(),
    },
    { onConflict: 'client_id' }
  );
  if (error) throw new Error(error.message);

  if (!existing) {
    const today = getUtcTodayDate();
    await supabase.from('weight_entries').upsert(
      {
        id: crypto.randomUUID(),
        client_id: clientId,
        date: today,
        weight_kg: profile.currentWeightKg,
        note: 'Starting weight',
      },
      { onConflict: 'client_id,date' }
    );
  }

  return profile;
}

export async function createClientMeal(
  clientId: string,
  body: Partial<MealEntry>
): Promise<MealEntry> {
  if (!body || !body.date || !Array.isArray(body.items)) {
    throw new Error('Invalid meal payload.');
  }

  const items = sanitizeItems(body.items);
  const totals = computeTotals(items);
  const mealId = body.id && isValidUuid(body.id) ? body.id : crypto.randomUUID();
  const dateStr = String(body.date).slice(0, 10);
  const category = normalizeCategory(body.category);
  const title = String(body.title || items[0]?.name || 'Logged Meal').slice(
    0,
    120
  );
  const createdAt = body.createdAt || new Date().toISOString();

  if (!isSupabaseConfigured()) {
    const imageDataUrl =
      typeof body.imageDataUrl === 'string' &&
      body.imageDataUrl.startsWith('data:image/')
        ? body.imageDataUrl.slice(0, 3_000_000)
        : undefined;

    const meal: MealEntry = {
      id: mealId,
      date: dateStr,
      category,
      title,
      imageDataUrl,
      items,
      ...totals,
      isAiEstimate: Boolean(body.isAiEstimate),
      createdAt,
    };

    await enqueueLocalOp(clientId, async () => {
      const state = await readLocalState(clientId);
      state.meals.unshift(meal);
      await writeLocalState(clientId, state);
    });
    return meal;
  }

  const supabase = getSupabase();
  let imagePath: string | null = null;
  let signedImageUrl: string | undefined;

  if (
    typeof body.imageDataUrl === 'string' &&
    body.imageDataUrl.startsWith('data:image/')
  ) {
    const decoded = decodeImageDataUrl(body.imageDataUrl);
    if (decoded) {
      imagePath = `${clientId}/${mealId}.${decoded.ext}`;
      const { error: uploadErr } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(imagePath, decoded.buffer, {
          contentType: decoded.mimeType,
          upsert: true,
        });
      if (uploadErr) {
        throw new Error(`Photo upload failed: ${uploadErr.message}`);
      }
      const { data: signed } = await supabase.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(imagePath, 60 * 60 * 6);
      signedImageUrl = signed?.signedUrl;
    }
  }

  const { error: insertErr } = await supabase.from('meals').insert({
    id: mealId,
    client_id: clientId,
    date: dateStr,
    category,
    title,
    image_path: imagePath,
    image_url: signedImageUrl ?? null,
    items,
    total_calories: totals.totalCalories,
    total_protein: totals.totalProtein,
    total_carbs: totals.totalCarbs,
    total_fats: totals.totalFats,
    is_ai_estimate: Boolean(body.isAiEstimate),
    created_at: createdAt,
  });

  if (insertErr) throw new Error(insertErr.message);

  return {
    id: mealId,
    date: dateStr,
    category,
    title,
    imageDataUrl: signedImageUrl,
    items,
    ...totals,
    isAiEstimate: Boolean(body.isAiEstimate),
    createdAt,
  };
}

export async function updateClientMeal(
  clientId: string,
  mealId: string,
  body: Partial<MealEntry>
): Promise<MealEntry | null> {
  if (!body || !Array.isArray(body.items)) {
    throw new Error('Invalid meal update payload.');
  }
  const items = sanitizeItems(body.items);
  const totals = computeTotals(items);

  if (!isSupabaseConfigured()) {
    return enqueueLocalOp(clientId, async () => {
      const state = await readLocalState(clientId);
      const idx = state.meals.findIndex((m) => m.id === mealId);
      if (idx === -1) return null;
      const existing = state.meals[idx];
      const nextMeal: MealEntry = {
        ...existing,
        date: body.date ? String(body.date).slice(0, 10) : existing.date,
        category: body.category
          ? normalizeCategory(body.category)
          : existing.category,
        title: body.title ? String(body.title).slice(0, 120) : existing.title,
        items,
        ...totals,
      };
      state.meals[idx] = nextMeal;
      await writeLocalState(clientId, state);
      return nextMeal;
    });
  }

  const supabase = getSupabase();
  const { data: existing, error: fetchErr } = await supabase
    .from('meals')
    .select('*')
    .eq('id', mealId)
    .eq('client_id', clientId)
    .maybeSingle();

  if (fetchErr) throw new Error(fetchErr.message);
  if (!existing) return null;

  const row = existing as MealRow;
  const nextDate = body.date ? String(body.date).slice(0, 10) : row.date;
  const nextCategory = body.category
    ? normalizeCategory(body.category)
    : row.category;
  const nextTitle = body.title
    ? String(body.title).slice(0, 120)
    : row.title;

  const { error: updateErr } = await supabase
    .from('meals')
    .update({
      date: nextDate,
      category: nextCategory,
      title: nextTitle,
      items,
      total_calories: totals.totalCalories,
      total_protein: totals.totalProtein,
      total_carbs: totals.totalCarbs,
      total_fats: totals.totalFats,
    })
    .eq('id', mealId)
    .eq('client_id', clientId);

  if (updateErr) throw new Error(updateErr.message);

  let signedUrl = row.image_url ?? undefined;
  if (row.image_path) {
    const { data: signed } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(row.image_path, 60 * 60 * 6);
    if (signed?.signedUrl) signedUrl = signed.signedUrl;
  }

  return {
    id: row.id,
    date: nextDate,
    category: nextCategory,
    title: nextTitle,
    imageDataUrl: signedUrl,
    items,
    ...totals,
    isAiEstimate: Boolean(row.is_ai_estimate),
    createdAt: row.created_at,
  };
}

export async function deleteClientMeal(
  clientId: string,
  mealId: string
): Promise<void> {
  if (!isSupabaseConfigured()) {
    await enqueueLocalOp(clientId, async () => {
      const state = await readLocalState(clientId);
      state.meals = state.meals.filter((m) => m.id !== mealId);
      await writeLocalState(clientId, state);
    });
    return;
  }

  const supabase = getSupabase();
  const { data: existing } = await supabase
    .from('meals')
    .select('image_path')
    .eq('id', mealId)
    .eq('client_id', clientId)
    .maybeSingle();

  if (existing?.image_path) {
    await supabase.storage.from(STORAGE_BUCKET).remove([existing.image_path]);
  }

  const { error } = await supabase
    .from('meals')
    .delete()
    .eq('id', mealId)
    .eq('client_id', clientId);
  if (error) throw new Error(error.message);
}

export async function upsertWaterLog(
  clientId: string,
  log: WaterLog
): Promise<WaterLog> {
  const cleanLog: WaterLog = {
    date: String(log.date).slice(0, 10),
    amountMl: Math.round(sanitizeNumber(log.amountMl, 0, 15000)),
  };

  if (!isSupabaseConfigured()) {
    await enqueueLocalOp(clientId, async () => {
      const state = await readLocalState(clientId);
      const idx = state.waterLogs.findIndex((w) => w.date === cleanLog.date);
      if (idx === -1) state.waterLogs.push(cleanLog);
      else state.waterLogs[idx] = cleanLog;
      await writeLocalState(clientId, state);
    });
    return cleanLog;
  }

  const supabase = getSupabase();
  const { error } = await supabase.from('water_logs').upsert(
    {
      client_id: clientId,
      date: cleanLog.date,
      amount_ml: cleanLog.amountMl,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'client_id,date' }
  );
  if (error) throw new Error(error.message);
  return cleanLog;
}

export async function upsertWeightEntry(
  clientId: string,
  body: Partial<WeightEntry>
): Promise<WeightEntry> {
  if (!body?.date || typeof body.weightKg !== 'number') {
    throw new Error('Date and weightKg are required.');
  }

  const entry: WeightEntry = {
    id: body.id && isValidUuid(body.id) ? body.id : crypto.randomUUID(),
    date: String(body.date).slice(0, 10),
    weightKg: Math.round(sanitizeNumber(body.weightKg, 20, 400) * 10) / 10,
    note: body.note ? String(body.note).slice(0, 140) : undefined,
    createdAt: new Date().toISOString(),
  };

  if (!isSupabaseConfigured()) {
    await enqueueLocalOp(clientId, async () => {
      const state = await readLocalState(clientId);
      const existingIdx = state.weights.findIndex((w) => w.date === entry.date);
      if (existingIdx !== -1) {
        entry.id = state.weights[existingIdx].id;
        state.weights[existingIdx] = entry;
      } else {
        state.weights.push(entry);
      }
      state.weights.sort((a, b) => a.date.localeCompare(b.date));
      if (state.profile && state.weights.length > 0) {
        state.profile.currentWeightKg =
          state.weights[state.weights.length - 1].weightKg;
      }
      await writeLocalState(clientId, state);
    });
    return entry;
  }

  const supabase = getSupabase();
  const { data: upserted, error } = await supabase
    .from('weight_entries')
    .upsert(
      {
        id: entry.id,
        client_id: clientId,
        date: entry.date,
        weight_kg: entry.weightKg,
        note: entry.note ?? null,
      },
      { onConflict: 'client_id,date' }
    )
    .select('*')
    .single();

  if (error) throw new Error(error.message);

  // Sync latest weight into profile
  const { data: latestRow } = await supabase
    .from('weight_entries')
    .select('weight_kg')
    .eq('client_id', clientId)
    .order('date', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (latestRow) {
    await supabase
      .from('profiles')
      .update({
        current_weight_kg: Number(latestRow.weight_kg),
        updated_at: new Date().toISOString(),
      })
      .eq('client_id', clientId);
  }

  return {
    id: upserted.id,
    date: upserted.date,
    weightKg: Number(upserted.weight_kg),
    note: upserted.note ?? undefined,
    createdAt: upserted.created_at,
  };
}

export async function removeWeightEntry(
  clientId: string,
  weightId: string
): Promise<void> {
  if (!isSupabaseConfigured()) {
    await enqueueLocalOp(clientId, async () => {
      const state = await readLocalState(clientId);
      state.weights = state.weights.filter((w) => w.id !== weightId);
      await writeLocalState(clientId, state);
    });
    return;
  }

  const supabase = getSupabase();
  const { error } = await supabase
    .from('weight_entries')
    .delete()
    .eq('id', weightId)
    .eq('client_id', clientId);
  if (error) throw new Error(error.message);
}

export async function appendChatTurn(
  clientId: string,
  userMsg: ChatMessage,
  assistantMsg: ChatMessage
): Promise<ChatMessage[]> {
  if (!isSupabaseConfigured()) {
    return enqueueLocalOp(clientId, async () => {
      const state = await readLocalState(clientId);
      state.chatHistory.push(userMsg, assistantMsg);
      if (state.chatHistory.length > 60) {
        state.chatHistory = state.chatHistory.slice(-60);
      }
      await writeLocalState(clientId, state);
      return state.chatHistory;
    });
  }

  const supabase = getSupabase();
  const { error } = await supabase.from('chat_messages').insert([
    {
      id: userMsg.id,
      client_id: clientId,
      role: userMsg.role,
      content: userMsg.content,
      created_at: userMsg.timestamp,
    },
    {
      id: assistantMsg.id,
      client_id: clientId,
      role: assistantMsg.role,
      content: assistantMsg.content,
      created_at: assistantMsg.timestamp,
    },
  ]);
  if (error) throw new Error(error.message);

  const { data: rows, error: listErr } = await supabase
    .from('chat_messages')
    .select('*')
    .eq('client_id', clientId)
    .order('created_at', { ascending: true })
    .limit(60);

  if (listErr) throw new Error(listErr.message);

  return (rows ?? []).map((c) => ({
    id: c.id,
    role: c.role as 'user' | 'assistant',
    content: c.content,
    timestamp: c.created_at,
  }));
}

export async function clearClientChat(clientId: string): Promise<void> {
  if (!isSupabaseConfigured()) {
    await enqueueLocalOp(clientId, async () => {
      const state = await readLocalState(clientId);
      state.chatHistory = [];
      await writeLocalState(clientId, state);
    });
    return;
  }

  const supabase = getSupabase();
  const { error } = await supabase
    .from('chat_messages')
    .delete()
    .eq('client_id', clientId);
  if (error) throw new Error(error.message);
}

/* ---------------- USER ACCOUNTS (USERNAME + PASSWORD) ---------------- */

export interface AuthUserRecord {
  id: string;
  username: string;
}

interface LocalUserRecord {
  id: string;
  username: string;
  passwordHash: string;
  createdAt: string;
}

const USERS_FILE = path.resolve(path.dirname(CLIENTS_DIR), 'users.json');

async function readLocalUsers(): Promise<LocalUserRecord[]> {
  try {
    const raw = await fs.readFile(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalUserRecord[]) : [];
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? (err as { code?: string }).code
        : undefined;
    if (code === 'ENOENT') return [];
    throw err;
  }
}

async function writeLocalUsers(users: LocalUserRecord[]): Promise<void> {
  await fs.mkdir(path.dirname(USERS_FILE), { recursive: true });
  const tmpPath = `${USERS_FILE}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(users, null, 2), 'utf8');
  await fs.rename(tmpPath, USERS_FILE);
}

export async function registerUser(
  rawUsername: string,
  password: string
): Promise<AuthUserRecord> {
  const username = validateUsername(rawUsername);
  if (!username) {
    throw new Error(
      'Username must be 3–32 characters using letters, numbers, dots, hyphens, or underscores.'
    );
  }
  if (typeof password !== 'string' || password.length < 4 || password.length > 128) {
    throw new Error('Password must be between 4 and 128 characters.');
  }

  const passwordHash = hashPassword(password);

  assertPersistentStorageForServerless();

  if (!isSupabaseConfigured()) {
    return enqueueLocalOp('__users__', async () => {
      const users = await readLocalUsers();
      if (users.some((u) => u.username === username)) {
        throw new Error('This username is already taken. Try signing in instead.');
      }
      const user: LocalUserRecord = {
        id: crypto.randomUUID(),
        username,
        passwordHash,
        createdAt: new Date().toISOString(),
      };
      users.push(user);
      await writeLocalUsers(users);
      return { id: user.id, username: user.username };
    });
  }

  const supabase = getSupabase();
  const { data: existing, error: lookupErr } = await supabase
    .from('app_users')
    .select('id')
    .eq('username', username)
    .maybeSingle();

  if (lookupErr) {
    if (
      lookupErr.code === 'PGRST205' ||
      lookupErr.code === '42P01' ||
      lookupErr.message.includes('app_users')
    ) {
      throw new Error(
        'Database setup needed: run the app_users and app_sessions SQL in Supabase SQL Editor.'
      );
    }
    throw new Error(lookupErr.message);
  }

  if (existing) {
    throw new Error('This username is already taken. Try signing in instead.');
  }

  const id = crypto.randomUUID();
  const { error: insertErr } = await supabase.from('app_users').insert({
    id,
    username,
    password_hash: passwordHash,
  });

  if (insertErr) {
    if (insertErr.message.toLowerCase().includes('duplicate')) {
      throw new Error('This username is already taken. Try signing in instead.');
    }
    throw new Error(insertErr.message);
  }

  return { id, username };
}

export async function authenticateUser(
  rawUsername: string,
  password: string
): Promise<AuthUserRecord | null> {
  const username = validateUsername(rawUsername);
  if (!username || typeof password !== 'string' || !password) {
    return null;
  }

  assertPersistentStorageForServerless();

  if (!isSupabaseConfigured()) {
    const users = await readLocalUsers();
    const found = users.find((u) => u.username === username);
    if (!found || !verifyPassword(password, found.passwordHash)) {
      return null;
    }
    return { id: found.id, username: found.username };
  }

  const supabase = getSupabase();
  const { data: row, error } = await supabase
    .from('app_users')
    .select('id, username, password_hash')
    .eq('username', username)
    .maybeSingle();

  if (error) {
    if (
      error.code === 'PGRST205' ||
      error.code === '42P01' ||
      error.message.includes('app_users')
    ) {
      throw new Error(
        'Database setup needed: run the app_users and app_sessions SQL in Supabase SQL Editor.'
      );
    }
    throw new Error(error.message);
  }

  if (!row || !verifyPassword(password, row.password_hash)) {
    return null;
  }

  return { id: row.id, username: row.username };
}

/* ---------------- DATABASE-BACKED REMEMBER-ME SESSIONS ---------------- */

interface LocalSessionRecord {
  id: string;
  userId: string;
  username: string;
  tokenHash: string;
  rememberMe: boolean;
  expiresAt: string;
  createdAt: string;
}

const SESSIONS_FILE = path.resolve(path.dirname(CLIENTS_DIR), 'sessions.json');

function isMissingSessionsTableError(
  err: { code?: string; message?: string } | null | undefined
): boolean {
  if (!err) return false;
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    Boolean(err.message?.includes('app_sessions'))
  );
}

async function readLocalSessions(): Promise<LocalSessionRecord[]> {
  try {
    const raw = await fs.readFile(SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalSessionRecord[]) : [];
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? (err as { code?: string }).code
        : undefined;
    if (code === 'ENOENT') return [];
    throw err;
  }
}

async function writeLocalSessions(
  sessions: LocalSessionRecord[]
): Promise<void> {
  await fs.mkdir(path.dirname(SESSIONS_FILE), { recursive: true });
  const tmpPath = `${SESSIONS_FILE}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(sessions, null, 2), 'utf8');
  await fs.rename(tmpPath, SESSIONS_FILE);
}

export async function createPersistentSession(
  user: AuthUserRecord,
  rememberMe = true
): Promise<{ token: string; expiresAt: string }> {
  const { token, sid, expiresAt } = createSessionToken(
    user.id,
    user.username,
    rememberMe
  );
  const tokenHash = hashSessionToken(token);

  assertPersistentStorageForServerless();

  if (!isSupabaseConfigured()) {
    await enqueueLocalOp('__sessions__', async () => {
      const now = Date.now();
      const sessions = (await readLocalSessions()).filter(
        (s) => new Date(s.expiresAt).getTime() > now
      );
      sessions.push({
        id: sid,
        userId: user.id,
        username: user.username,
        tokenHash,
        rememberMe,
        expiresAt,
        createdAt: new Date().toISOString(),
      });
      await writeLocalSessions(sessions);
    });
    return { token, expiresAt };
  }

  const supabase = getSupabase();
  const { error } = await supabase.from('app_sessions').insert({
    id: sid,
    user_id: user.id,
    token_hash: tokenHash,
    remember_me: rememberMe,
    expires_at: expiresAt,
  });

  if (error && !isMissingSessionsTableError(error)) {
    throw new Error(error.message);
  }

  return { token, expiresAt };
}

export async function resolveSessionFromRequest(
  req: IncomingMessage
): Promise<SessionPayload | null> {
  const rawToken = getRawSessionCookie(req);
  if (!rawToken) return null;

  const verified = verifySessionToken(rawToken);
  if (!verified) return null;

  const tokenHash = hashSessionToken(rawToken);

  if (!isSupabaseConfigured()) {
    const sessions = await readLocalSessions();
    const record = sessions.find((s) => s.tokenHash === tokenHash);
    if (!record) return null;
    if (new Date(record.expiresAt).getTime() <= Date.now()) {
      return null;
    }
    return verified;
  }

  const supabase = getSupabase();
  const { data: sessionRow, error } = await supabase
    .from('app_sessions')
    .select('id, user_id, expires_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error) {
    // Allow signed cookie fallback if user hasn't run app_sessions SQL yet
    if (isMissingSessionsTableError(error)) {
      return verified;
    }
    throw new Error(error.message);
  }

  if (!sessionRow) {
    return null;
  }

  if (new Date(sessionRow.expires_at).getTime() <= Date.now()) {
    await supabase.from('app_sessions').delete().eq('id', sessionRow.id);
    return null;
  }

  return verified;
}

export async function revokeSessionFromRequest(
  req: IncomingMessage
): Promise<void> {
  const rawToken = getRawSessionCookie(req);
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);

  if (!isSupabaseConfigured()) {
    await enqueueLocalOp('__sessions__', async () => {
      const sessions = await readLocalSessions();
      const filtered = sessions.filter((s) => s.tokenHash !== tokenHash);
      if (filtered.length !== sessions.length) {
        await writeLocalSessions(filtered);
      }
    });
    return;
  }

  const supabase = getSupabase();
  const { error } = await supabase
    .from('app_sessions')
    .delete()
    .eq('token_hash', tokenHash);

  if (error && !isMissingSessionsTableError(error)) {
    console.error('Session revoke warning:', error.message);
  }
}

