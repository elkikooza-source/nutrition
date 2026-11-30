import React, { useState } from 'react';
import {
  Calendar,
  Camera,
  Edit3,
  Plus,
  Trash2,
  Utensils,
} from 'lucide-react';
import type { MealCategory, MealEntry, UserProfile } from '../types/nutrition';
import {
  formatDisplayDate,
  formatShortDay,
  getPastDateStrings,
  sumMealsForDate,
} from '../utils/nutritionMath';

interface DiaryViewProps {
  profile: UserProfile;
  meals: MealEntry[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onAddManual: (category: MealCategory) => void;
  onEditMeal: (meal: MealEntry) => void;
  onDeleteMeal: (mealId: string) => Promise<void>;
  onOpenScanner: () => void;
}

const CATEGORIES: { id: MealCategory; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snacks', label: 'Snacks' },
];

export const DiaryView: React.FC<DiaryViewProps> = ({
  profile,
  meals,
  selectedDate,
  onSelectDate,
  onAddManual,
  onEditMeal,
  onDeleteMeal,
  onOpenScanner,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const recentDates = getPastDateStrings(10);
  const dayMeals = meals.filter((m) => m.date === selectedDate);
  const totals = sumMealsForDate(meals, selectedDate);

  const handleConfirmDelete = async (mealId: string) => {
    setDeletingId(mealId);
    try {
      await onDeleteMeal(mealId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Date Selector Bar */}
      <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#F4F6F3]">
              {formatDisplayDate(selectedDate)}
            </h2>
            <p className="text-xs font-mono tabular-nums text-[#A0A89E] mt-0.5">
              {totals.calories} / {profile.targets.dailyCalories} kcal · P{' '}
              {totals.protein}g · C {totals.carbs}g · F {totals.fats}g
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label className="relative inline-flex items-center gap-2 min-h-[40px] px-3 rounded-xl bg-[#1F241F] border border-white/[0.08] text-xs font-medium text-[#F4F6F3] cursor-pointer hover:border-white/20">
              <Calendar className="w-4 h-4 text-[#B6F28B]" />
              <span>Pick Date</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) onSelectDate(e.target.value);
                }}
                aria-label="Select diary date"
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
            </label>
            <button
              type="button"
              onClick={onOpenScanner}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#B6F28B] text-[#101210] text-xs font-semibold flex items-center gap-1.5 hover:brightness-105"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Scan</span>
            </button>
          </div>
        </div>

        {/* Horizontal Day Scroller */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {recentDates.map((d) => {
            const { dow, dayNum } = formatShortDay(d);
            const active = d === selectedDate;
            const hasMeals = meals.some((m) => m.date === d);
            return (
              <button
                key={d}
                type="button"
                onClick={() => onSelectDate(d)}
                className={`min-w-[48px] min-h-[58px] px-2.5 py-2 rounded-2xl flex flex-col items-center justify-center transition-colors shrink-0 border ${
                  active
                    ? 'bg-[#B6F28B] text-[#101210] border-[#B6F28B] font-semibold'
                    : 'bg-[#1F241F] text-[#F4F6F3] border-white/[0.06] hover:border-white/20'
                }`}
              >
                <span
                  className={`text-[10px] ${
                    active ? 'text-[#101210]/80' : 'text-[#A0A89E]'
                  }`}
                >
                  {dow}
                </span>
                <span className="text-sm font-mono tabular-nums mt-0.5">
                  {dayNum}
                </span>
                {hasMeals && !active && (
                  <span className="w-1 h-1 rounded-full bg-[#B6F28B] mt-1" />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Meal Category Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {CATEGORIES.map((cat) => {
          const catMeals = dayMeals.filter((m) => m.category === cat.id);
          const catCalories = catMeals.reduce(
            (sum, m) => sum + m.totalCalories,
            0
          );

          return (
            <section
              key={cat.id}
              className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
                  <div>
                    <h3 className="text-base font-semibold text-[#F4F6F3]">
                      {cat.label}
                    </h3>
                    <p className="text-xs font-mono tabular-nums text-[#A0A89E] mt-0.5">
                      {catCalories} kcal · {catMeals.length}{' '}
                      {catMeals.length === 1 ? 'entry' : 'entries'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddManual(cat.id)}
                    className="min-h-[40px] px-3 rounded-xl bg-[#1F241F] border border-white/[0.08] text-xs font-medium text-[#B6F28B] hover:bg-[#B6F28B]/10 flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Food</span>
                  </button>
                </div>

                {catMeals.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#6E766C]">
                    No {cat.label.toLowerCase()} logged for this day.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06] mt-1">
                    {catMeals.map((meal) => (
                      <div key={meal.id} className="py-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            {meal.imageDataUrl ? (
                              <img
                                src={meal.imageDataUrl}
                                alt={meal.title}
                                referrerPolicy="no-referrer"
                                className="w-14 h-14 rounded-xl object-cover shrink-0 bg-[#1F241F]"
                              />
                            ) : (
                              <div className="w-14 h-14 rounded-xl bg-[#1F241F] flex items-center justify-center text-[#B6F28B] shrink-0">
                                <Utensils className="w-5 h-5" />
                              </div>
                            )}

                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#F4F6F3] truncate">
                                {meal.title}
                              </div>
                              <div className="text-xs font-mono text-[#B6F28B] tabular-nums mt-0.5">
                                {meal.totalCalories} kcal · P{' '}
                                {Math.round(meal.totalProtein)}g · C{' '}
                                {Math.round(meal.totalCarbs)}g · F{' '}
                                {Math.round(meal.totalFats)}g
                              </div>
                              <div className="text-xs text-[#A0A89E] mt-1 line-clamp-2">
                                {meal.items
                                  .map((i) => `${i.name} (${i.grams}g)`)
                                  .join(', ')}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Actions Row */}
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onEditMeal(meal)}
                            className="min-h-[38px] px-3 rounded-xl bg-[#1F241F] text-xs font-medium text-[#F4F6F3] hover:bg-white/[0.08] flex items-center gap-1.5"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#A0A89E]" />
                            <span>Edit</span>
                          </button>

                          {confirmDeleteId === meal.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingId === meal.id}
                                onClick={() => handleConfirmDelete(meal.id)}
                                className="min-h-[38px] px-3 rounded-xl bg-red-500 text-white text-xs font-semibold"
                              >
                                {deletingId === meal.id
                                  ? 'Deleting...'
                                  : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[38px] px-2.5 rounded-xl bg-[#1F241F] text-xs text-[#A0A89E]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(meal.id)}
                              aria-label={`Delete ${meal.title}`}
                              className="min-h-[38px] px-3 rounded-xl bg-red-500/10 text-xs font-medium text-red-300 hover:bg-red-500/20 flex items-center gap-1.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
