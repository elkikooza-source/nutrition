export type Gender = 'male' | 'female' | 'other';

export type ActivityLevel =
  | 'sedentary'
  | 'lightly_active'
  | 'moderately_active'
  | 'very_active';

export type GoalType = 'lose' | 'maintain' | 'gain';

export type GoalPace = 'gentle' | 'steady' | 'focused';

export type MealCategory = 'breakfast' | 'lunch' | 'dinner' | 'snacks';

export type NavTab = 'home' | 'diary' | 'progress' | 'profile';

export interface NutritionTargets {
  bmi: number;
  bmiCategory: 'Underweight' | 'Normal weight' | 'Overweight' | 'Obesity';
  bmr: number;
  tdee: number;
  dailyCalories: number;
  proteinTarget: number;
  carbsTarget: number;
  fatsTarget: number;
  waterTargetMl: number;
  safetyClamped: boolean;
  safetyNote?: string;
}

export interface UserProfile {
  gender: Gender;
  age: number;
  heightCm: number;
  currentWeightKg: number;
  startWeightKg: number;
  targetWeightKg: number;
  activityLevel: ActivityLevel;
  goal: GoalType;
  goalPace: GoalPace;
  mealsPerDay: number;
  targets: NutritionTargets;
  createdAt: string;
  updatedAt: string;
}

export interface FoodItem {
  id: string;
  name: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  confidence?: 'high' | 'medium' | 'low';
  notes?: string;
}

export interface MealEntry {
  id: string;
  date: string; // YYYY-MM-DD
  category: MealCategory;
  title: string;
  imageDataUrl?: string;
  items: FoodItem[];
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFats: number;
  isAiEstimate: boolean;
  createdAt: string;
}

export interface WeightEntry {
  id: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
  note?: string;
  createdAt: string;
}

export interface WaterLog {
  date: string; // YYYY-MM-DD
  amountMl: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface FoodAnalysisResult {
  recognized: boolean;
  mealTitle: string;
  suggestedCategory: MealCategory;
  uncertaintyNote?: string;
  items: FoodItem[];
}

export interface AuthUser {
  id: string;
  username: string;
}

export interface AppStatePayload {
  profile: UserProfile | null;
  meals: MealEntry[];
  weights: WeightEntry[];
  waterLogs: WaterLog[];
  chatHistory: ChatMessage[];
}
