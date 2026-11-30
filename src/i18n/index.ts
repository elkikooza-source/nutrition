export type SupportedLocale = 'en' | 'fr' | 'ar';

export interface TranslationDictionary {
  locale: SupportedLocale;
  isRTL: boolean;
  appName: string;
  nav: {
    home: string;
    diary: string;
    scan: string;
    progress: string;
    profile: string;
    coach: string;
  };
  categories: {
    breakfast: string;
    lunch: string;
    dinner: string;
    snacks: string;
  };
  dashboard: {
    dailyGoal: string;
    consumed: string;
    remaining: string;
    overTarget: string;
    protein: string;
    carbs: string;
    fats: string;
    hydration: string;
    todaysMeals: string;
    noMealsYet: string;
    scanFirstMeal: string;
    askCoachCta: string;
  };
  scanner: {
    title: string;
    takePhoto: string;
    uploadGallery: string;
    trySample: string;
    analyzing: string;
    estimateDisclaimer: string;
    editItems: string;
    doneEditing: string;
    addToDiary: string;
    addItem: string;
  };
  diary: {
    title: string;
    addManual: string;
    emptyCategory: string;
  };
  progress: {
    title: string;
    logWeight: string;
    weightHistory: string;
    calorieHistory: string;
    proteinHistory: string;
    targetWeightProgress: string;
  };
  profile: {
    title: string;
    editProfile: string;
    recalculate: string;
    resetData: string;
  };
  coach: {
    title: string;
    placeholder: string;
    clearChat: string;
  };
}

export const en: TranslationDictionary = {
  locale: 'en',
  isRTL: false,
  appName: 'NutriSnap AI',
  nav: {
    home: 'Home',
    diary: 'Diary',
    scan: 'Scan',
    progress: 'Progress',
    profile: 'Profile',
    coach: 'AI Coach',
  },
  categories: {
    breakfast: 'Breakfast',
    lunch: 'Lunch',
    dinner: 'Dinner',
    snacks: 'Snacks',
  },
  dashboard: {
    dailyGoal: 'Daily Goal',
    consumed: 'Consumed',
    remaining: 'Remaining',
    overTarget: 'Over Target',
    protein: 'Protein',
    carbs: 'Carbs',
    fats: 'Fats',
    hydration: 'Water Intake',
    todaysMeals: "Today's Meals",
    noMealsYet: 'No meals logged for today yet.',
    scanFirstMeal: 'Scan a Meal',
    askCoachCta: 'Ask Nutrition Coach',
  },
  scanner: {
    title: 'AI Food Scanner',
    takePhoto: 'Take Photo',
    uploadGallery: 'Upload from Gallery',
    trySample: 'Try Sample Meal',
    analyzing: 'Identifying foods and estimating portions...',
    estimateDisclaimer: 'Nutritional values are AI estimates based on visual portion analysis.',
    editItems: 'Edit',
    doneEditing: 'Done',
    addToDiary: 'Add to Diary',
    addItem: 'Add Food Item',
  },
  diary: {
    title: 'Food Diary',
    addManual: 'Add Manually',
    emptyCategory: 'No entries logged',
  },
  progress: {
    title: 'Progress',
    logWeight: 'Log Weight',
    weightHistory: 'Weight History',
    calorieHistory: 'Daily Calorie History',
    proteinHistory: 'Protein Consumption History',
    targetWeightProgress: 'Goal Weight Progress',
  },
  profile: {
    title: 'Profile',
    editProfile: 'Edit Profile',
    recalculate: 'Save & Recalculate',
    resetData: 'Reset All Data',
  },
  coach: {
    title: 'Nutrition Coach',
    placeholder: 'Ask about meals, protein, or your daily habits...',
    clearChat: 'Clear Chat',
  },
};

/**
 * Registry structured to plug in French ('fr') and Arabic ('ar', with isRTL: true)
 * translations without changing any component logic.
 */
export const dictionaries: Partial<Record<SupportedLocale, TranslationDictionary>> = {
  en,
};

export function getDictionary(locale: SupportedLocale = 'en'): TranslationDictionary {
  return dictionaries[locale] ?? en;
}
