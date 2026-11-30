import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Camera,
  Home,
  Loader2,
  MessageSquare,
  TrendingUp,
  User,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  AppStatePayload,
  AuthUser,
  MealCategory,
  MealEntry,
  NavTab,
  UserProfile,
  WeightEntry,
} from './types/nutrition';
import {
  clearAssistantChat,
  createMeal,
  deleteMeal,
  deleteWeightEntry,
  fetchAuthSession,
  logoutAccount,
  resetAllServerData,
  saveProfile,
  saveWeightEntry,
  sendAssistantMessage,
  updateMeal,
  updateWaterLog,
} from './services/api';
import { getDictionary } from './i18n';
import { getTodayDateString } from './utils/nutritionMath';
import { BrandMark } from './components/BrandMark';
import { AuthScreen } from './components/AuthScreen';
import { OnboardingFlow } from './components/OnboardingFlow';
import { DashboardView } from './components/DashboardView';
import { DiaryView } from './components/DiaryView';
import { ProgressView } from './components/ProgressView';
import { ProfileView } from './components/ProfileView';
import { FoodScannerModal } from './components/FoodScannerModal';
import { MealEditorModal } from './components/MealEditorModal';
import { AssistantView } from './components/AssistantView';
import {
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallButton';

const EMPTY_STATE: AppStatePayload = {
  profile: null,
  meals: [],
  weights: [],
  waterLogs: [],
  chatHistory: [],
};

export default function App() {
  const dict = getDictionary('en');
  const todayDate = getTodayDateString();

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [state, setState] = useState<AppStatePayload>(EMPTY_STATE);
  const [initializing, setInitializing] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [selectedDiaryDate, setSelectedDiaryDate] = useState<string>(todayDate);

  // Modals & Overlays
  const [scannerOpen, setScannerOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [editorState, setEditorState] = useState<{
    open: boolean;
    category: MealCategory;
    meal: MealEntry | null;
  }>({ open: false, category: 'lunch', meal: null });

  const updateState = useCallback(
    (updater: (prev: AppStatePayload) => AppStatePayload) => {
      setState((prev) => updater(prev));
    },
    []
  );

  useEffect(() => {
    let active = true;
    fetchAuthSession()
      .then((res) => {
        if (!active) return;
        setAuthUser(res.user);
        setState(res.state ?? EMPTY_STATE);
      })
      .catch((err) => {
        console.error('Failed to restore session:', err);
      })
      .finally(() => {
        if (active) setInitializing(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = (
    user: AuthUser,
    loadedState: AppStatePayload
  ) => {
    setAuthUser(user);
    setState(loadedState);
    setActiveTab('home');
  };

  const handleLogout = async () => {
    await logoutAccount();
    setAuthUser(null);
    setState(EMPTY_STATE);
    setActiveTab('home');
  };

  const handleSaveProfile = async (profile: UserProfile) => {
    const saved = await saveProfile(profile);
    updateState((prev) => {
      const hasWeights = prev.weights.length > 0;
      const weights = hasWeights
        ? prev.weights
        : [
            {
              id: crypto.randomUUID(),
              date: todayDate,
              weightKg: saved.currentWeightKg,
              note: 'Starting weight',
              createdAt: new Date().toISOString(),
            },
          ];
      return {
        ...prev,
        profile: saved,
        weights,
      };
    });
  };

  const handleAddMeal = async (meal: MealEntry) => {
    const saved = await createMeal(meal);
    updateState((prev) => ({
      ...prev,
      meals: [saved, ...prev.meals],
    }));
  };

  const handleSaveEditorMeal = async (meal: MealEntry, isUpdate: boolean) => {
    if (isUpdate) {
      const updated = await updateMeal(meal);
      updateState((prev) => ({
        ...prev,
        meals: prev.meals.map((m) => (m.id === updated.id ? updated : m)),
      }));
    } else {
      await handleAddMeal(meal);
    }
  };

  const handleDeleteMeal = async (mealId: string) => {
    await deleteMeal(mealId);
    updateState((prev) => ({
      ...prev,
      meals: prev.meals.filter((m) => m.id !== mealId),
    }));
  };

  const handleUpdateWater = async (newAmountMl: number) => {
    const log = { date: todayDate, amountMl: Math.max(0, newAmountMl) };
    updateState((prev) => {
      const exists = prev.waterLogs.some((w) => w.date === todayDate);
      const waterLogs = exists
        ? prev.waterLogs.map((w) => (w.date === todayDate ? log : w))
        : [...prev.waterLogs, log];
      return { ...prev, waterLogs };
    });
    await updateWaterLog(log);
  };

  const handleSaveWeight = async (entry: WeightEntry) => {
    const saved = await saveWeightEntry(entry);
    updateState((prev) => {
      const exists = prev.weights.some((w) => w.date === saved.date);
      const weights = (
        exists
          ? prev.weights.map((w) => (w.date === saved.date ? saved : w))
          : [...prev.weights, saved]
      ).sort((a, b) => a.date.localeCompare(b.date));

      const latestWeight = weights[weights.length - 1]?.weightKg;
      const profile =
        prev.profile && latestWeight
          ? { ...prev.profile, currentWeightKg: latestWeight }
          : prev.profile;

      return { ...prev, weights, profile };
    });
  };

  const handleDeleteWeight = async (id: string) => {
    await deleteWeightEntry(id);
    updateState((prev) => ({
      ...prev,
      weights: prev.weights.filter((w) => w.id !== id),
    }));
  };

  const handleSendAssistant = async (message: string) => {
    const { chatHistory } = await sendAssistantMessage({
      message,
      todayDate,
    });
    updateState((prev) => ({
      ...prev,
      chatHistory,
    }));
  };

  const handleClearChat = async () => {
    await clearAssistantChat();
    updateState((prev) => ({
      ...prev,
      chatHistory: [],
    }));
  };

  const handleResetAllData = async () => {
    await resetAllServerData();
    setState(EMPTY_STATE);
    setActiveTab('home');
  };

  if (initializing) {
    return (
      <div className="min-h-screen bg-[#101210] flex flex-col items-center justify-center gap-3">
        <BrandMark size={40} />
        <Loader2 className="w-6 h-6 text-[#B6F28B] animate-spin" />
      </div>
    );
  }

  if (!authUser) {
    return (
      <div dir={dict.isRTL ? 'rtl' : 'ltr'}>
        <AuthScreen onAuthenticated={handleAuthenticated} />
        <OfflineIndicator />
      </div>
    );
  }

  if (!state.profile) {
    return (
      <div dir={dict.isRTL ? 'rtl' : 'ltr'}>
        <OnboardingFlow onComplete={handleSaveProfile} />
        <OfflineIndicator />
      </div>
    );
  }

  const todayWaterMl =
    state.waterLogs.find((w) => w.date === todayDate)?.amountMl ?? 0;

  const tabTitles: Record<NavTab, string> = {
    home: dict.appName,
    diary: dict.diary.title,
    progress: dict.progress.title,
    profile: dict.profile.title,
  };

  return (
    <div
      dir={dict.isRTL ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#101210] text-[#F4F6F3] flex flex-col"
    >
      {/* Desktop Top Navigation Bar */}
      <header className="hidden lg:block border-b border-white/[0.08] bg-[#101210]/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <BrandMark size={28} />
            <span className="font-display text-lg font-bold tracking-tight">
              {dict.appName}
            </span>
          </button>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-7 text-sm font-medium"
          >
            {(
              [
                { id: 'home', label: dict.nav.home },
                { id: 'diary', label: dict.nav.diary },
                { id: 'progress', label: dict.nav.progress },
                { id: 'profile', label: dict.nav.profile },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                  activeTab === item.id
                    ? 'text-[#B6F28B] border-b-2 border-[#B6F28B]'
                    : 'text-[#A0A89E] hover:text-[#F4F6F3]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              onClick={() => setCoachOpen(true)}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#171A17] border border-white/[0.08] text-xs font-medium text-[#F4F6F3] hover:border-white/20 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#B6F28B]" />
              <span>{dict.nav.coach}</span>
            </button>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="min-h-[40px] px-4 rounded-xl bg-[#B6F28B] text-[#101210] text-xs font-semibold hover:brightness-105 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4" />
              <span>Scan Meal</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact Header */}
      <header className="lg:hidden px-4 pt-safe pb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark size={28} />
          <h1 className="font-display text-lg font-bold tracking-tight truncate">
            {tabTitles[activeTab]}
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="compact" />
          <button
            type="button"
            onClick={() => setCoachOpen(true)}
            className="min-h-[40px] px-3 rounded-xl bg-[#171A17] border border-white/[0.08] text-xs font-medium text-[#B6F28B] flex items-center gap-1.5 shrink-0"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{dict.nav.coach}</span>
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-3 pb-28 lg:py-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeTab === 'home' && (
              <DashboardView
                profile={state.profile}
                meals={state.meals}
                todayDate={todayDate}
                waterMl={todayWaterMl}
                onUpdateWater={handleUpdateWater}
                onOpenScanner={() => setScannerOpen(true)}
                onOpenCoach={() => setCoachOpen(true)}
                onOpenDiary={() => {
                  setSelectedDiaryDate(todayDate);
                  setActiveTab('diary');
                }}
              />
            )}

            {activeTab === 'diary' && (
              <DiaryView
                profile={state.profile}
                meals={state.meals}
                selectedDate={selectedDiaryDate}
                onSelectDate={setSelectedDiaryDate}
                onAddManual={(category) =>
                  setEditorState({ open: true, category, meal: null })
                }
                onEditMeal={(meal) =>
                  setEditorState({
                    open: true,
                    category: meal.category,
                    meal,
                  })
                }
                onDeleteMeal={handleDeleteMeal}
                onOpenScanner={() => setScannerOpen(true)}
              />
            )}

            {activeTab === 'progress' && (
              <ProgressView
                profile={state.profile}
                meals={state.meals}
                weights={state.weights}
                onSaveWeight={handleSaveWeight}
                onDeleteWeight={handleDeleteWeight}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileView
                username={authUser.username}
                profile={state.profile}
                onUpdateProfile={handleSaveProfile}
                onResetAllData={handleResetAllData}
                onLogout={handleLogout}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#141714]/95 backdrop-blur-md border-t border-white/[0.08] pb-safe"
      >
        <div className="max-w-lg mx-auto grid grid-cols-5 items-center h-16 px-2">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'home' ? 'text-[#B6F28B]' : 'text-[#A0A89E]'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-medium tracking-tight">
              {dict.nav.home}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('diary')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'diary' ? 'text-[#B6F28B]' : 'text-[#A0A89E]'
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span className="text-[10px] font-medium tracking-tight">
              {dict.nav.diary}
            </span>
          </button>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="Scan food photo"
              className="-mt-6 w-14 h-14 rounded-full bg-[#B6F28B] text-[#101210] shadow-lg shadow-black/50 border-4 border-[#101210] flex items-center justify-center active:scale-95 transition-transform"
            >
              <Camera className="w-6 h-6 stroke-[2.2]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('progress')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'progress' ? 'text-[#B6F28B]' : 'text-[#A0A89E]'
            }`}
          >
            <TrendingUp className="w-5 h-5" />
            <span className="text-[10px] font-medium tracking-tight">
              {dict.nav.progress}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'profile' ? 'text-[#B6F28B]' : 'text-[#A0A89E]'
            }`}
          >
            <User className="w-5 h-5" />
            <span className="text-[10px] font-medium tracking-tight">
              {dict.nav.profile}
            </span>
          </button>
        </div>
      </nav>

      {/* AI Food Scanner Modal */}
      <FoodScannerModal
        isOpen={scannerOpen}
        targetDate={activeTab === 'diary' ? selectedDiaryDate : todayDate}
        onClose={() => setScannerOpen(false)}
        onSaveMeal={handleAddMeal}
        onSwitchToManual={(cat) =>
          setEditorState({ open: true, category: cat, meal: null })
        }
      />

      {/* Manual Entry / Meal Edit Modal */}
      <MealEditorModal
        isOpen={editorState.open}
        date={activeTab === 'diary' ? selectedDiaryDate : todayDate}
        initialCategory={editorState.category}
        editingMeal={editorState.meal}
        onClose={() =>
          setEditorState({ open: false, category: 'lunch', meal: null })
        }
        onSave={handleSaveEditorMeal}
      />

      {/* Conversational AI Nutrition Assistant */}
      <AssistantView
        isOpen={coachOpen}
        profile={state.profile}
        meals={state.meals}
        todayDate={todayDate}
        chatHistory={state.chatHistory}
        onClose={() => setCoachOpen(false)}
        onSendMessage={handleSendAssistant}
        onClearChat={handleClearChat}
      />

      <OfflineIndicator />
    </div>
  );
}
