import type {
  AppStatePayload,
  ChatMessage,
  FoodAnalysisResult,
  MealEntry,
  UserProfile,
  WaterLog,
  WeightEntry,
} from '../types/nutrition';

const CLIENT_ID_KEY = 'nutrisnap_client_id_v1';
const CACHE_KEY = 'nutrisnap_state_cache_v1';

export function getClientId(): string {
  let id = localStorage.getItem(CLIENT_ID_KEY);
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(CLIENT_ID_KEY, id);
  }
  return id;
}

function getLocalToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function pruneOldMealPhotos(state: AppStatePayload): AppStatePayload {
  const today = getLocalToday();
  return {
    ...state,
    meals: state.meals.map((m) =>
      m.date < today && m.imageDataUrl ? { ...m, imageDataUrl: undefined } : m
    ),
  };
}

export function loadCachedState(): AppStatePayload | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppStatePayload;
    return pruneOldMealPhotos(parsed);
  } catch {
    return null;
  }
}

export function saveCachedState(state: AppStatePayload): void {
  try {
    const leanState = pruneOldMealPhotos(state);
    localStorage.setItem(CACHE_KEY, JSON.stringify(leanState));
  } catch {
    // Ignore storage quota errors; Supabase/server still persists cleanly
  }
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('x-client-id', getClientId());
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let errorMessage = `Request failed (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson.error) errorMessage = errJson.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(errorMessage);
  }

  return (await res.json()) as T;
}

export async function fetchAppState(): Promise<AppStatePayload> {
  const today = encodeURIComponent(getLocalToday());
  return apiRequest<AppStatePayload>(`/api/state?today=${today}`);
}

export async function saveProfile(profile: UserProfile): Promise<UserProfile> {
  return apiRequest<UserProfile>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(profile),
  });
}

export async function createMeal(meal: MealEntry): Promise<MealEntry> {
  return apiRequest<MealEntry>('/api/meals', {
    method: 'POST',
    body: JSON.stringify(meal),
  });
}

export async function updateMeal(meal: MealEntry): Promise<MealEntry> {
  return apiRequest<MealEntry>(`/api/meals/${encodeURIComponent(meal.id)}`, {
    method: 'PUT',
    body: JSON.stringify(meal),
  });
}

export async function deleteMeal(mealId: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/meals/${encodeURIComponent(mealId)}`, {
    method: 'DELETE',
  });
}

export async function updateWaterLog(log: WaterLog): Promise<WaterLog> {
  return apiRequest<WaterLog>('/api/water', {
    method: 'POST',
    body: JSON.stringify(log),
  });
}

export async function saveWeightEntry(entry: WeightEntry): Promise<WeightEntry> {
  return apiRequest<WeightEntry>('/api/weights', {
    method: 'POST',
    body: JSON.stringify(entry),
  });
}

export async function deleteWeightEntry(id: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/weights/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function analyzeFoodImage(
  imageBase64: string,
  mimeType: string
): Promise<FoodAnalysisResult> {
  return apiRequest<FoodAnalysisResult>('/api/analyze-food', {
    method: 'POST',
    body: JSON.stringify({ imageBase64, mimeType }),
  });
}

export async function sendAssistantMessage(params: {
  message: string;
  todayDate: string;
}): Promise<{ reply: ChatMessage; chatHistory: ChatMessage[] }> {
  return apiRequest<{ reply: ChatMessage; chatHistory: ChatMessage[] }>(
    '/api/assistant/chat',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
}

export async function clearAssistantChat(): Promise<void> {
  await apiRequest<{ ok: boolean }>('/api/assistant/chat', {
    method: 'DELETE',
  });
}

export async function resetAllServerData(): Promise<void> {
  await apiRequest<{ ok: boolean }>('/api/state', {
    method: 'DELETE',
  });
  localStorage.removeItem(CACHE_KEY);
}
