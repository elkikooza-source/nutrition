import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AppStatePayload,
  ChatMessage,
  FoodAnalysisResult,
} from '../src/types/nutrition.ts';
import { normalizeCategory } from './supabaseStore.ts';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY ?? '')
    .trim()
    .replace(/^["']|["']$/g, '');
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      process.env.VERCEL
        ? 'GEMINI_API_KEY is not configured in Vercel Environment Variables.'
        : 'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function formatGeminiError(err: unknown): {
  status: number;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err);
  // Strip any accidental key-like strings before surfacing details
  const safeDetail = raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .slice(0, 260);

  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 503, message: raw };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: process.env.VERCEL
        ? `Gemini API rejected GEMINI_API_KEY (${safeDetail}). Overwrite GEMINI_API_KEY in Vercel with a valid key from aistudio.google.com/apikey (no HTTP-referrer restriction) and Redeploy.`
        : 'Your Gemini API key could not be verified. Please check it in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'AI request limit reached right now. Please wait a moment and try again.',
    };
  }
  if (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.toLowerCase().includes('high demand')
  ) {
    return {
      status: 503,
      message:
        'The AI vision service is temporarily busy. Please wait a few seconds and try again.',
    };
  }
  return {
    status: 500,
    message: safeDetail || 'Unable to complete AI request. Please try again.',
  };
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.toLowerCase().includes('high demand') ||
    msg.toLowerCase().includes('overloaded') ||
    msg.includes('500')
  );
}

async function runWithModelFallback<T>(
  runner: (model: string) => Promise<T>
): Promise<T> {
  const models = [
    'gemini-4-hydrogen',
    'gemini-3.1-flash-lite',
    'gemini-3.1-flash-lite',
  ];
  let lastError: unknown;

  for (let i = 0; i < models.length; i++) {
    try {
      return await runner(models[i]);
    } catch (err) {
      lastError = err;
      if (!isTransientError(err) || i === models.length - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw lastError;
}

export async function analyzeFoodWithGemini(
  imageBase64: string,
  mimeType?: string
): Promise<FoodAnalysisResult> {
  const cleanMime =
    mimeType && ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())
      ? mimeType.toLowerCase() === 'image/jpg'
        ? 'image/jpeg'
        : mimeType.toLowerCase()
      : 'image/jpeg';

  const cleanBase64 = imageBase64.replace(
    /^data:image\/[a-zA-Z0-9+.-]+;base64,/,
    ''
  );
  if (cleanBase64.length > 10_000_000) {
    throw new Error(
      'Image file is too large. Please choose a smaller photo.'
    );
  }

  const ai = getGeminiClient();
  const response = await runWithModelFallback((model) =>
    ai.models.generateContent({
      model,
      contents: {
      parts: [
        {
          inlineData: {
            mimeType: cleanMime,
            data: cleanBase64,
          },
        },
        {
          text: [
            'Analyze this food image carefully for nutrition tracking.',
            'Identify every visible food item, sauce, dressing, or beverage.',
            'Estimate realistic portion sizes in grams based on visual cues (plate size, utensils, thickness, density).',
            'Calculate estimated calories (kcal), protein (g), carbohydrates (g), and fats (g) for each item using standard USDA nutritional reference values.',
            'If the image does NOT show food or is too blurry/obscured to identify reliably, set recognized to false and explain why in uncertaintyNote.',
            'Be honest about uncertainty (e.g., hidden cooking oils or sauces) in uncertaintyNote when applicable.',
          ].join(' '),
        },
      ],
    },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      systemInstruction:
        'You are a clinical nutritionist and food portion estimation specialist. Provide accurate, realistic calorie and macronutrient estimates for visible foods. Always return valid JSON matching the requested schema.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recognized: {
            type: Type.BOOLEAN,
            description:
              'True if edible food or drink is clearly visible and identifiable; false otherwise.',
          },
          mealTitle: {
            type: Type.STRING,
            description:
              'Short descriptive meal name, e.g. "Grilled Salmon Rice Bowl".',
          },
          suggestedCategory: {
            type: Type.STRING,
            description: 'One of: breakfast, lunch, dinner, snacks.',
          },
          uncertaintyNote: {
            type: Type.STRING,
            description:
              'Brief transparent note about portion assumptions or unclear items, or empty string if clear.',
          },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: {
                  type: Type.STRING,
                  description: 'Name of the individual food item.',
                },
                grams: {
                  type: Type.NUMBER,
                  description: 'Estimated portion weight in grams.',
                },
                calories: {
                  type: Type.NUMBER,
                  description: 'Estimated energy in kcal.',
                },
                protein: {
                  type: Type.NUMBER,
                  description: 'Estimated protein in grams.',
                },
                carbs: {
                  type: Type.NUMBER,
                  description: 'Estimated carbohydrates in grams.',
                },
                fats: {
                  type: Type.NUMBER,
                  description: 'Estimated fats in grams.',
                },
                confidence: {
                  type: Type.STRING,
                  description: 'Confidence level: high, medium, or low.',
                },
              },
              required: [
                'name',
                'grams',
                'calories',
                'protein',
                'carbs',
                'fats',
                'confidence',
              ],
            },
          },
        },
        required: ['recognized', 'mealTitle', 'suggestedCategory', 'items'],
      },
    },
    })
  );

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('AI returned an empty analysis response.');
  }

  const parsed = JSON.parse(rawText) as Partial<FoodAnalysisResult>;
  const items = Array.isArray(parsed.items)
    ? parsed.items.map((item) => ({
        id: crypto.randomUUID(),
        name: String(item.name || 'Food item'),
        grams: Math.max(1, Math.round(Number(item.grams) || 100)),
        calories: Math.max(0, Math.round(Number(item.calories) || 0)),
        protein: Math.max(0, Math.round((Number(item.protein) || 0) * 10) / 10),
        carbs: Math.max(0, Math.round((Number(item.carbs) || 0) * 10) / 10),
        fats: Math.max(0, Math.round((Number(item.fats) || 0) * 10) / 10),
        confidence:
          item.confidence === 'high' ||
          item.confidence === 'medium' ||
          item.confidence === 'low'
            ? item.confidence
            : ('medium' as const),
      }))
    : [];

  return {
    recognized: Boolean(parsed.recognized) && items.length > 0,
    mealTitle: parsed.mealTitle || 'Scanned Meal',
    suggestedCategory: normalizeCategory(parsed.suggestedCategory),
    uncertaintyNote: parsed.uncertaintyNote || undefined,
    items,
  };
}

export async function generateNutritionReply(params: {
  state: AppStatePayload;
  message: string;
  activeDate: string;
}): Promise<{ userMsg: ChatMessage; assistantMsg: ChatMessage }> {
  const { state, message, activeDate } = params;
  const profile = state.profile;
  const todayMeals = state.meals.filter((m) => m.date === activeDate);
  const todayWater =
    state.waterLogs.find((w) => w.date === activeDate)?.amountMl ?? 0;

  const consumed = todayMeals.reduce(
    (acc, m) => ({
      calories: acc.calories + m.totalCalories,
      protein: acc.protein + m.totalProtein,
      carbs: acc.carbs + m.totalCarbs,
      fats: acc.fats + m.totalFats,
    }),
    { calories: 0, protein: 0, carbs: 0, fats: 0 }
  );

  const recentMealsText =
    todayMeals.length > 0
      ? todayMeals
          .map(
            (m) =>
              `- [${m.category}] ${m.title}: ${m.totalCalories} kcal (${m.totalProtein}g P, ${m.totalCarbs}g C, ${m.totalFats}g F)`
          )
          .join('\n')
      : 'No meals logged yet today.';

  const profileContext = profile
    ? `User Profile:
- Goal: ${profile.goal} (${profile.goalPace} pace), Activity: ${profile.activityLevel}
- Current Weight: ${profile.currentWeightKg} kg, Target Weight: ${profile.targetWeightKg} kg, Height: ${profile.heightCm} cm, Age: ${profile.age}, Gender: ${profile.gender}
- BMI: ${profile.targets.bmi} (${profile.targets.bmiCategory}), BMR: ${profile.targets.bmr} kcal, TDEE: ${profile.targets.tdee} kcal
- Daily Targets: ${profile.targets.dailyCalories} kcal | Protein: ${profile.targets.proteinTarget}g | Carbs: ${profile.targets.carbsTarget}g | Fats: ${profile.targets.fatsTarget}g | Water: ${profile.targets.waterTargetMl} ml
- Preferred meals/day: ${profile.mealsPerDay}

Today (${activeDate}) Summary:
- Consumed: ${Math.round(consumed.calories)} kcal | Protein: ${Math.round(consumed.protein)}g | Carbs: ${Math.round(consumed.carbs)}g | Fats: ${Math.round(consumed.fats)}g | Water: ${todayWater} ml
- Remaining: ${Math.round(profile.targets.dailyCalories - consumed.calories)} kcal | Protein left: ${Math.round(profile.targets.proteinTarget - consumed.protein)}g | Carbs left: ${Math.round(profile.targets.carbsTarget - consumed.carbs)}g | Fats left: ${Math.round(profile.targets.fatsTarget - consumed.fats)}g
- Today's logged meals:
${recentMealsText}`
    : `User has not completed their profile yet. Today (${activeDate}) logged meals:\n${recentMealsText}`;

  const systemInstruction = `You are NutriSnap AI's personal nutrition assistant. You are encouraging, scientifically grounded, practical, and concise.
Always tailor your advice to the user's actual targets, remaining calories/macros, and logged meals below.
Never recommend extreme calorie deficits or unsafe crash diets.
Format responses cleanly in short paragraphs and simple bullet points without heavy markdown clutter.

${profileContext}`;

  const historyParts = state.chatHistory.slice(-12).map((msg) => ({
    role: msg.role === 'user' ? ('user' as const) : ('model' as const),
    parts: [{ text: msg.content }],
  }));

  const ai = getGeminiClient();
  const aiResponse = await runWithModelFallback(async (model) => {
    const chat = ai.chats.create({
      model,
      history: historyParts,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction,
      },
    });
    return chat.sendMessage({
      message,
    });
  });

  const replyText =
    (aiResponse.text ?? '').trim() ||
    'I had trouble formulating a response. Please try asking again.';

  const userMsg: ChatMessage = {
    id: crypto.randomUUID(),
    role: 'user',
    content: message,
    timestamp: new Date().toISOString(),
  };
  const assistantMsg: ChatMessage = {
    id: crypto.randomUUID(),
    role: 'assistant',
    content: replyText,
    timestamp: new Date().toISOString(),
  };

  return { userMsg, assistantMsg };
}
