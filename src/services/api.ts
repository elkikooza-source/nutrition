import type {
  AppStatePayload,
  AuthUser,
  ChatMessage,
  FoodAnalysisResult,
  MealEntry,
  UserProfile,
  WaterLog,
  WeightEntry,
} from '../types/nutrition';

function getLocalToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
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

export interface HealthResponse {
  ok: boolean;
  storage?: 'supabase' | 'local' | 'missing-supabase-env';
  hasUrl?: boolean;
  hasKey?: boolean;
}

export async function fetchHealthStatus(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/api/health');
}

export interface SessionResponse {
  user: AuthUser | null;
  state: AppStatePayload | null;
}

export async function fetchAuthSession(): Promise<SessionResponse> {
  const today = encodeURIComponent(getLocalToday());
  return apiRequest<SessionResponse>(`/api/auth/session?today=${today}`);
}

export async function registerAccount(
  username: string,
  password: string,
  rememberMe = true
): Promise<{ user: AuthUser; state: AppStatePayload }> {
  return apiRequest<{ user: AuthUser; state: AppStatePayload }>(
    '/api/auth/register',
    {
      method: 'POST',
      body: JSON.stringify({
        username,
        password,
        rememberMe,
        today: getLocalToday(),
      }),
    }
  );
}

export async function loginAccount(
  username: string,
  password: string,
  rememberMe = true
): Promise<{ user: AuthUser; state: AppStatePayload }> {
  return apiRequest<{ user: AuthUser; state: AppStatePayload }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({
        username,
        password,
        rememberMe,
        today: getLocalToday(),
      }),
    }
  );
}

export async function logoutAccount(): Promise<void> {
  await apiRequest<{ ok: boolean }>('/api/auth/logout', {
    method: 'POST',
  });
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
}
