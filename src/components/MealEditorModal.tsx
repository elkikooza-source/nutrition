import React, { useEffect, useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import type { FoodItem, MealCategory, MealEntry } from '../types/nutrition';
import { scaleFoodItemByGrams, sumMealItems } from '../utils/nutritionMath';

interface MealEditorModalProps {
  isOpen: boolean;
  date: string;
  initialCategory: MealCategory;
  editingMeal: MealEntry | null;
  onClose: () => void;
  onSave: (meal: MealEntry, isUpdate: boolean) => Promise<void>;
}

const createEmptyItem = (): FoodItem => ({
  id: crypto.randomUUID(),
  name: '',
  grams: 100,
  calories: 0,
  protein: 0,
  carbs: 0,
  fats: 0,
});

export const MealEditorModal: React.FC<MealEditorModalProps> = ({
  isOpen,
  date,
  initialCategory,
  editingMeal,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MealCategory>(initialCategory);
  const [items, setItems] = useState<FoodItem[]>([createEmptyItem()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingMeal) {
      setTitle(editingMeal.title);
      setCategory(editingMeal.category);
      setItems(
        editingMeal.items.length > 0
          ? editingMeal.items.map((i) => ({ ...i }))
          : [createEmptyItem()]
      );
    } else {
      setTitle('');
      setCategory(initialCategory);
      setItems([createEmptyItem()]);
    }
  }, [isOpen, editingMeal, initialCategory]);

  if (!isOpen) return null;

  const totals = sumMealItems(items);

  const handleGramsChange = (id: string, val: string) => {
    const grams = Number(val);
    if (!Number.isFinite(grams)) return;
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? scaleFoodItemByGrams(item, grams) : item
      )
    );
  };

  const handleFieldChange = (
    id: string,
    field: 'name' | 'calories' | 'protein' | 'carbs' | 'fats',
    val: string
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (field === 'name') return { ...item, name: val };
        return { ...item, [field]: Math.max(0, Number(val) || 0) };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items
      .map((i) => ({ ...i, name: i.name.trim() || 'Food item' }))
      .filter((i) => i.grams > 0);

    if (validItems.length === 0) {
      setError('Please include at least one food item.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const nextTotals = sumMealItems(validItems);
      const meal: MealEntry = {
        id: editingMeal?.id ?? crypto.randomUUID(),
        date: editingMeal?.date ?? date,
        category,
        title: title.trim() || validItems[0].name || 'Logged Meal',
        imageDataUrl: editingMeal?.imageDataUrl,
        items: validItems,
        ...nextTotals,
        isAiEstimate: editingMeal?.isAiEstimate ?? false,
        createdAt: editingMeal?.createdAt ?? new Date().toISOString(),
      };
      await onSave(meal, Boolean(editingMeal));
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save meal changes.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingMeal ? 'Edit Meal' : 'Log Food Manually'}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl bg-[#101210] border border-white/[0.1] rounded-t-3xl sm:rounded-3xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-semibold text-[#F4F6F3]">
            {editingMeal ? 'Edit Meal' : 'Log Food Manually'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl text-[#A0A89E] hover:text-[#F4F6F3] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-400/30 text-xs text-red-200">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="manual-meal-title"
              className="block text-xs text-[#A0A89E] mb-1.5"
            >
              Meal Name
            </label>
            <input
              id="manual-meal-title"
              type="text"
              placeholder="e.g., Greek Yogurt & Berries"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#171A17] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm text-[#F4F6F3] focus:outline-none focus:border-[#B6F28B]"
            />
          </div>

          <div>
            <span className="block text-xs text-[#A0A89E] mb-1.5">
              Category
            </span>
            <div className="grid grid-cols-4 gap-2">
              {(['breakfast', 'lunch', 'dinner', 'snacks'] as const).map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`min-h-[40px] rounded-xl text-xs font-medium capitalize border transition-colors ${
                      category === cat
                        ? 'bg-[#B6F28B] text-[#101210] border-[#B6F28B]'
                        : 'bg-[#171A17] text-[#A0A89E] border-white/[0.08]'
                    }`}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#F4F6F3]">
                Food Items ({items.length})
              </span>
              <span className="text-xs font-mono text-[#B6F28B] tabular-nums">
                Total: {totals.totalCalories} kcal
              </span>
            </div>

            {items.map((item) => (
              <div
                key={item.id}
                className="bg-[#171A17] border border-white/[0.08] rounded-2xl p-3.5 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Food name (e.g., Chicken breast)"
                    value={item.name}
                    onChange={(e) =>
                      handleFieldChange(item.id, 'name', e.target.value)
                    }
                    className="flex-1 bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2 text-sm text-[#F4F6F3] focus:outline-none focus:border-[#B6F28B]"
                  />
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => prev.filter((i) => i.id !== item.id))
                      }
                      aria-label="Remove item"
                      className="min-h-[40px] min-w-[40px] rounded-xl bg-red-500/10 text-red-400 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-2">
                  <div>
                    <label className="text-[11px] text-[#A0A89E]">Grams</label>
                    <input
                      type="number"
                      min={1}
                      value={item.grams}
                      onChange={(e) => handleGramsChange(item.id, e.target.value)}
                      className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-lg px-2 py-1.5 text-xs font-mono text-[#F4F6F3] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#A0A89E]">kcal</label>
                    <input
                      type="number"
                      min={0}
                      value={item.calories}
                      onChange={(e) =>
                        handleFieldChange(item.id, 'calories', e.target.value)
                      }
                      className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-lg px-2 py-1.5 text-xs font-mono text-[#B6F28B] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#A0A89E]">Prot (g)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={item.protein}
                      onChange={(e) =>
                        handleFieldChange(item.id, 'protein', e.target.value)
                      }
                      className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-lg px-2 py-1.5 text-xs font-mono text-[#F4F6F3] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#A0A89E]">Carb (g)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={item.carbs}
                      onChange={(e) =>
                        handleFieldChange(item.id, 'carbs', e.target.value)
                      }
                      className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-lg px-2 py-1.5 text-xs font-mono text-[#F4F6F3] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#A0A89E]">Fat (g)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={item.fats}
                      onChange={(e) =>
                        handleFieldChange(item.id, 'fats', e.target.value)
                      }
                      className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-lg px-2 py-1.5 text-xs font-mono text-[#F4F6F3] tabular-nums"
                    />
                  </div>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, createEmptyItem()])}
              className="w-full min-h-[44px] rounded-2xl border border-dashed border-white/20 text-xs font-medium text-[#A0A89E] hover:text-[#B6F28B] hover:border-[#B6F28B]/50 flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Another Item</span>
            </button>
          </div>
        </div>

        <div className="p-4 border-t border-white/[0.08] flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-5 rounded-2xl bg-[#171A17] border border-white/[0.08] text-sm font-medium text-[#F4F6F3]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 min-h-[48px] px-5 rounded-2xl bg-[#B6F28B] text-[#101210] text-sm font-semibold flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-60"
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>{saving ? 'Saving...' : 'Save Meal'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
