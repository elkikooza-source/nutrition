import type {
  ActivityLevel,
  FoodItem,
  Gender,
  GoalPace,
  GoalType,
  MealCategory,
  MealEntry,
  NutritionTargets,
} from '../types/nutrition';

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  lightly_active: 1.375,
  moderately_active: 1.55,
  very_active: 1.725,
};

const LOSS_PACE_DEFICIT: Record<GoalPace, number> = {
  gentle: 275, // ~0.25 kg/week
  steady: 550, // ~0.5 kg/week
  focused: 750, // ~0.7 kg/week (moderate ceiling)
};

const GAIN_PACE_SURPLUS: Record<GoalPace, number> = {
  gentle: 250,
  steady: 400,
  focused: 550,
};

export interface ProfileCalculationInput {
  gender: Gender;
  age: number;
  heightCm: number;
  currentWeightKg: number;
  targetWeightKg: number;
  activityLevel: ActivityLevel;
  goal: GoalType;
  goalPace: GoalPace;
}

export function getBmiCategory(
  bmi: number
): NutritionTargets['bmiCategory'] {
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Normal weight';
  if (bmi < 30) return 'Overweight';
  return 'Obesity';
}

/**
 * Computes BMI, Mifflin-St Jeor BMR, TDEE, safe daily calorie target,
 * and evidence-based macronutrient targets.
 */
export function calculateNutritionTargets(
  input: ProfileCalculationInput
): NutritionTargets {
  const heightM = Math.max(1.0, input.heightCm / 100);
  const bmi = Number((input.currentWeightKg / (heightM * heightM)).toFixed(1));
  const bmiCategory = getBmiCategory(bmi);

  // Mifflin-St Jeor equation
  const genderOffset =
    input.gender === 'male' ? 5 : input.gender === 'female' ? -161 : -78;
  const rawBmr =
    10 * input.currentWeightKg +
    6.25 * input.heightCm -
    5 * input.age +
    genderOffset;
  const bmr = Math.round(Math.max(900, rawBmr));

  const multiplier = ACTIVITY_MULTIPLIERS[input.activityLevel] ?? 1.375;
  const tdee = Math.round(bmr * multiplier);

  let targetCalories = tdee;
  if (input.goal === 'lose') {
    const deficit = LOSS_PACE_DEFICIT[input.goalPace] ?? 550;
    targetCalories = tdee - deficit;
  } else if (input.goal === 'gain') {
    const surplus = GAIN_PACE_SURPLUS[input.goalPace] ?? 350;
    targetCalories = tdee + surplus;
  }

  // Safe minimum calorie floors (avoid extreme/unsafe diets)
  const minimumSafeCalories =
    input.gender === 'male'
      ? Math.max(1500, Math.round(bmr * 0.95))
      : Math.max(1200, Math.round(bmr * 0.95));

  let safetyClamped = false;
  let safetyNote: string | undefined;

  if (input.goal === 'lose' && targetCalories < minimumSafeCalories) {
    targetCalories = minimumSafeCalories;
    safetyClamped = true;
    safetyNote = `Adjusted to ${minimumSafeCalories} kcal/day to stay above a safe minimum energy intake for your body.`;
  }

  if (input.goal === 'lose' && bmi < 18.5) {
    targetCalories = tdee;
    safetyClamped = true;
    safetyNote =
      'Your BMI is currently in the underweight range, so your target is set to maintenance calories for safety.';
  }

  const dailyCalories = Math.round(targetCalories / 10) * 10;

  // Protein: 1.8g/kg reference weight for loss/gain, 1.5g/kg for maintain
  // Use adjusted weight if obese to avoid excessive protein recommendation
  const referenceWeight =
    bmi > 30 ? input.targetWeightKg * 0.5 + input.currentWeightKg * 0.5 : input.currentWeightKg;
  const proteinPerKg = input.goal === 'maintain' ? 1.5 : 1.8;
  let proteinTarget = Math.round(referenceWeight * proteinPerKg);

  // Keep protein within sensible 18%–35% of total calories
  const minProtein = Math.round((dailyCalories * 0.18) / 4);
  const maxProtein = Math.round((dailyCalories * 0.35) / 4);
  proteinTarget = Math.max(minProtein, Math.min(maxProtein, proteinTarget));

  // Fat: 27% of daily calories, minimum 40g for hormonal health
  const fatsTarget = Math.max(40, Math.round((dailyCalories * 0.27) / 9));

  // Remaining calories go to carbohydrates
  const remainingForCarbs = Math.max(
    80 * 4,
    dailyCalories - proteinTarget * 4 - fatsTarget * 9
  );
  const carbsTarget = Math.round(remainingForCarbs / 4);

  // Hydration: ~33 ml per kg body weight, rounded to nearest 100 ml
  const waterTargetMl = Math.max(
    1800,
    Math.min(4000, Math.round((input.currentWeightKg * 33) / 100) * 100)
  );

  return {
    bmi,
    bmiCategory,
    bmr,
    tdee,
    dailyCalories,
    proteinTarget,
    carbsTarget,
    fatsTarget,
    waterTargetMl,
    safetyClamped,
    safetyNote,
  };
}

export function sumMealItems(items: FoodItem[]) {
  return items.reduce(
    (acc, item) => ({
      totalCalories: Math.round(acc.totalCalories + (Number(item.calories) || 0)),
      totalProtein: Math.round((acc.totalProtein + (Number(item.protein) || 0)) * 10) / 10,
      totalCarbs: Math.round((acc.totalCarbs + (Number(item.carbs) || 0)) * 10) / 10,
      totalFats: Math.round((acc.totalFats + (Number(item.fats) || 0)) * 10) / 10,
    }),
    { totalCalories: 0, totalProtein: 0, totalCarbs: 0, totalFats: 0 }
  );
}

export function scaleFoodItemByGrams(item: FoodItem, newGrams: number): FoodItem {
  const safeGrams = Math.max(1, Math.round(newGrams));
  if (!item.grams || item.grams <= 0) {
    return { ...item, grams: safeGrams };
  }
  const ratio = safeGrams / item.grams;
  return {
    ...item,
    grams: safeGrams,
    calories: Math.round(item.calories * ratio),
    protein: Math.round(item.protein * ratio * 10) / 10,
    carbs: Math.round(item.carbs * ratio * 10) / 10,
    fats: Math.round(item.fats * ratio * 10) / 10,
  };
}

export function sumMealsForDate(meals: MealEntry[], date: string) {
  const dayMeals = meals.filter((m) => m.date === date);
  return dayMeals.reduce(
    (acc, m) => ({
      calories: Math.round(acc.calories + (Number(m.totalCalories) || 0)),
      protein: Math.round(acc.protein + (Number(m.totalProtein) || 0)),
      carbs: Math.round(acc.carbs + (Number(m.totalCarbs) || 0)),
      fats: Math.round(acc.fats + (Number(m.totalFats) || 0)),
      count: acc.count + 1,
    }),
    { calories: 0, protein: 0, carbs: 0, fats: 0, count: 0 }
  );
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPastDateStrings(days: number, anchorDate?: string): string[] {
  const base = anchorDate ? new Date(`${anchorDate}T12:00:00`) : new Date();
  const list: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(base);
    dt.setDate(base.getDate() - i);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    list.push(`${y}-${m}-${d}`);
  }
  return list;
}

export function formatShortDay(dateStr: string): { dow: string; dayNum: string } {
  const dt = new Date(`${dateStr}T12:00:00`);
  const dow = dt.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2);
  const dayNum = String(dt.getDate());
  return { dow, dayNum };
}

export function formatDisplayDate(dateStr: string): string {
  const today = getTodayDateString();
  if (dateStr === today) return 'Today';
  const dt = new Date(`${dateStr}T12:00:00`);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function suggestMealCategoryByHour(): MealCategory {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 17 && hour < 22) return 'dinner';
  return 'snacks';
}
