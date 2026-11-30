import React from 'react';
import {
  Camera,
  ChevronRight,
  Droplets,
  MessageSquare,
  Minus,
  Plus,
  Utensils,
} from 'lucide-react';
import type { MealEntry, UserProfile } from '../types/nutrition';
import { sumMealsForDate } from '../utils/nutritionMath';

interface DashboardViewProps {
  profile: UserProfile;
  meals: MealEntry[];
  todayDate: string;
  waterMl: number;
  onUpdateWater: (newAmountMl: number) => void;
  onOpenScanner: () => void;
  onOpenCoach: () => void;
  onOpenDiary: () => void;
}

interface MacroBarProps {
  label: string;
  consumed: number;
  target: number;
  color: string;
}

const MacroBar: React.FC<MacroBarProps> = ({
  label,
  consumed,
  target,
  color,
}) => {
  const safeTarget = Math.max(1, target);
  const pct = Math.min(100, Math.round((consumed / safeTarget) * 100));
  const over = consumed > target;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-[#F4F6F3]">{label}</span>
        <span className="text-xs font-mono tabular-nums text-[#A0A89E]">
          <strong className="text-[#F4F6F3] font-semibold">
            {Math.round(consumed)}g
          </strong>{' '}
          / {target}g
        </span>
      </div>
      <div className="h-2.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${pct}%`,
            backgroundColor: over ? '#F87171' : color,
          }}
        />
      </div>
    </div>
  );
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  meals,
  todayDate,
  waterMl,
  onUpdateWater,
  onOpenScanner,
  onOpenCoach,
  onOpenDiary,
}) => {
  const { targets } = profile;
  const totals = sumMealsForDate(meals, todayDate);
  const todayMeals = meals.filter((m) => m.date === todayDate);

  const remaining = targets.dailyCalories - totals.calories;
  const isOver = remaining < 0;
  const progressRatio = Math.min(
    1,
    Math.max(0, totals.calories / Math.max(1, targets.dailyCalories))
  );

  // SVG Calorie Ring Geometry
  const radius = 78;
  const strokeWidth = 12;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progressRatio);

  const waterTarget = targets.waterTargetMl || 2500;
  const waterPct = Math.min(100, Math.round((waterMl / waterTarget) * 100));

  const proteinRemaining = Math.max(0, targets.proteinTarget - totals.protein);

  return (
    <div className="space-y-5">
      {/* Main Responsive Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Focal Anchor: Daily Calorie Ring & Macros */}
        <section className="lg:col-span-7 bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-[#F4F6F3]">
                Daily Nutrition
              </h2>
              <p className="text-xs text-[#A0A89E] mt-0.5 tabular-nums">
                Daily goal: {targets.dailyCalories} kcal · {totals.count}{' '}
                {totals.count === 1 ? 'meal' : 'meals'} logged
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenScanner}
              className="hidden sm:inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-[#B6F28B] text-[#101210] text-xs font-semibold hover:brightness-105 transition-all whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4" />
              <span>Scan Meal</span>
            </button>
          </div>

          {/* Ring + Remaining Stats */}
          <div className="my-6 flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
            <div className="relative w-48 h-48 flex items-center justify-center shrink-0">
              <svg
                className="w-full h-full -rotate-90"
                viewBox="0 0 184 184"
                aria-label={`Calories consumed ${totals.calories} of ${targets.dailyCalories}`}
              >
                <circle
                  cx="92"
                  cy="92"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth={strokeWidth}
                />
                <circle
                  cx="92"
                  cy="92"
                  r={radius}
                  fill="none"
                  stroke={isOver ? '#F87171' : '#B6F28B'}
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-500 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                <span className="text-xs text-[#A0A89E]">
                  {isOver ? 'Over target' : 'Remaining'}
                </span>
                <span
                  className={`text-3xl sm:text-4xl font-mono font-bold tabular-nums mt-0.5 ${
                    isOver ? 'text-red-400' : 'text-[#F4F6F3]'
                  }`}
                >
                  {Math.abs(remaining)}
                </span>
                <span className="text-xs text-[#A0A89E] mt-0.5">kcal</span>
              </div>
            </div>

            <div className="w-full grid grid-cols-2 sm:grid-cols-1 gap-3">
              <div className="bg-[#1F241F] rounded-2xl p-4">
                <div className="text-xs text-[#A0A89E]">Daily Goal</div>
                <div className="text-xl font-mono font-semibold text-[#F4F6F3] tabular-nums mt-1">
                  {targets.dailyCalories}{' '}
                  <span className="text-xs font-sans font-normal text-[#A0A89E]">
                    kcal
                  </span>
                </div>
              </div>
              <div className="bg-[#1F241F] rounded-2xl p-4">
                <div className="text-xs text-[#A0A89E]">Consumed</div>
                <div className="text-xl font-mono font-semibold text-[#B6F28B] tabular-nums mt-1">
                  {totals.calories}{' '}
                  <span className="text-xs font-sans font-normal text-[#A0A89E]">
                    kcal
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Macro Progress Bars */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-white/[0.08]">
            <MacroBar
              label="Protein"
              consumed={totals.protein}
              target={targets.proteinTarget}
              color="#B6F28B"
            />
            <MacroBar
              label="Carbs"
              consumed={totals.carbs}
              target={targets.carbsTarget}
              color="#7DD3FC"
            />
            <MacroBar
              label="Fats"
              consumed={totals.fats}
              target={targets.fatsTarget}
              color="#FCD34D"
            />
          </div>
        </section>

        {/* Right Column: Water Intake + AI Coach Card */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Water Intake Card */}
          <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-400/12 flex items-center justify-center text-sky-400">
                  <Droplets className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[#F4F6F3]">
                    Water Intake
                  </h2>
                  <p className="text-xs font-mono tabular-nums text-[#A0A89E]">
                    {waterMl} / {waterTarget} ml ({waterPct}%)
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 h-2.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full bg-sky-400 transition-all duration-300"
                style={{ width: `${waterPct}%` }}
              />
            </div>

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onUpdateWater(Math.max(0, waterMl - 250))}
                disabled={waterMl <= 0}
                aria-label="Remove 250 ml water"
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[#1F241F] border border-white/[0.08] text-[#F4F6F3] disabled:opacity-40 hover:bg-white/[0.08] flex items-center justify-center transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onUpdateWater(waterMl + 250)}
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#1F241F] border border-white/[0.08] text-xs font-medium text-[#F4F6F3] hover:bg-white/[0.08] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 text-sky-400" />
                <span>250 ml</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateWater(waterMl + 500)}
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#1F241F] border border-white/[0.08] text-xs font-medium text-[#F4F6F3] hover:bg-white/[0.08] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 text-sky-400" />
                <span>500 ml</span>
              </button>
            </div>
          </section>

          {/* AI Nutrition Coach Card */}
          <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#B6F28B]/15 flex items-center justify-center text-[#B6F28B]">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[#F4F6F3]">
                    AI Nutrition Assistant
                  </h2>
                  <p className="text-xs text-[#A0A89E]">
                    Personalized guidance from your real log
                  </p>
                </div>
              </div>

              <p className="mt-4 text-sm text-[#D5DDD2] leading-relaxed">
                {totals.count === 0
                  ? `You have ${targets.dailyCalories} kcal and ${targets.proteinTarget}g protein planned today. Scan your first meal or ask for balanced meal ideas.`
                  : proteinRemaining > 15
                    ? `You still need ${Math.round(proteinRemaining)}g of protein today with ${Math.max(0, remaining)} kcal remaining. Ask for high-protein meal suggestions.`
                    : `Great protein pacing today. Ask your assistant to review your daily eating habits or plan your next meal.`}
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenCoach}
              className="mt-5 w-full min-h-[46px] px-4 rounded-2xl bg-[#1F241F] border border-[#B6F28B]/30 text-sm font-semibold text-[#B6F28B] hover:bg-[#B6F28B]/12 flex items-center justify-between transition-colors"
            >
              <span>Ask Nutrition Coach</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </section>
        </div>
      </div>

      {/* Today's Logged Meals List */}
      <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="text-base font-semibold text-[#F4F6F3]">
            Today's Meals
          </h2>
          <button
            type="button"
            onClick={onOpenDiary}
            className="min-h-[36px] px-2 text-xs font-medium text-[#B6F28B] hover:underline flex items-center gap-1"
          >
            <span>Open Diary</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {todayMeals.length === 0 ? (
          <div className="py-8 text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-2xl bg-[#1F241F] flex items-center justify-center text-[#A0A89E] mb-3">
              <Utensils className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-[#F4F6F3]">
              No meals logged yet today
            </p>
            <p className="text-xs text-[#A0A89E] mt-1 max-w-xs">
              Snap a photo of your plate or add an item manually to update your
              calories and macros.
            </p>
            <button
              type="button"
              onClick={onOpenScanner}
              className="mt-4 min-h-[44px] px-5 rounded-2xl bg-[#B6F28B] text-[#101210] text-sm font-semibold hover:brightness-105 transition-all inline-flex items-center gap-2"
            >
              <Camera className="w-4 h-4" />
              <span>Scan Your Meal</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {todayMeals.map((meal) => (
              <button
                key={meal.id}
                type="button"
                onClick={onOpenDiary}
                className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] rounded-xl px-2 -mx-2 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {meal.imageDataUrl ? (
                    <img
                      src={meal.imageDataUrl}
                      alt={meal.title}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover shrink-0 bg-[#1F241F]"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-[#1F241F] flex items-center justify-center text-[#B6F28B] shrink-0">
                      <Utensils className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F4F6F3] truncate">
                      {meal.title}
                    </div>
                    <div className="text-xs text-[#A0A89E] mt-0.5 capitalize truncate">
                      {meal.category} · {meal.items.length}{' '}
                      {meal.items.length === 1 ? 'item' : 'items'}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-sm font-mono font-semibold text-[#F4F6F3] tabular-nums">
                    {meal.totalCalories} kcal
                  </div>
                  <div className="text-xs font-mono text-[#A0A89E] tabular-nums mt-0.5">
                    P {Math.round(meal.totalProtein)}g · C{' '}
                    {Math.round(meal.totalCarbs)}g · F{' '}
                    {Math.round(meal.totalFats)}g
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
