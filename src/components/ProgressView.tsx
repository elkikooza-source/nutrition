import React, { useMemo, useState } from 'react';
import { Check, Scale, Trash2 } from 'lucide-react';
import type { MealEntry, UserProfile, WeightEntry } from '../types/nutrition';
import {
  formatShortDay,
  getPastDateStrings,
  getTodayDateString,
  sumMealsForDate,
} from '../utils/nutritionMath';

interface ProgressViewProps {
  profile: UserProfile;
  meals: MealEntry[];
  weights: WeightEntry[];
  onSaveWeight: (entry: WeightEntry) => Promise<void>;
  onDeleteWeight: (id: string) => Promise<void>;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  profile,
  meals,
  weights,
  onSaveWeight,
  onDeleteWeight,
}) => {
  const [weightInput, setWeightInput] = useState(
    String(profile.currentWeightKg)
  );
  const [weightDate, setWeightDate] = useState(getTodayDateString());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const sortedWeights = useMemo(
    () => [...weights].sort((a, b) => a.date.localeCompare(b.date)),
    [weights]
  );

  const latestWeight =
    sortedWeights.length > 0
      ? sortedWeights[sortedWeights.length - 1].weightKg
      : profile.currentWeightKg;

  const startWeight = profile.startWeightKg || latestWeight;
  const targetWeight = profile.targetWeightKg;

  // Compute progress percentage toward target weight
  const totalDelta = Math.abs(targetWeight - startWeight);
  let goalPct = 100;
  if (totalDelta > 0.1) {
    const achieved =
      targetWeight < startWeight
        ? startWeight - latestWeight
        : latestWeight - startWeight;
    goalPct = Math.max(0, Math.min(100, Math.round((achieved / totalDelta) * 100)));
  }

  const remainingToGoal = Math.abs(
    Math.round((latestWeight - targetWeight) * 10) / 10
  );

  const past14Dates = useMemo(() => getPastDateStrings(14), []);
  const dailySeries = useMemo(() => {
    return past14Dates.map((d) => {
      const s = sumMealsForDate(meals, d);
      const { dow, dayNum } = formatShortDay(d);
      return {
        date: d,
        label: `${dow} ${dayNum}`,
        shortLabel: dayNum,
        calories: s.calories,
        protein: s.protein,
      };
    });
  }, [meals, past14Dates]);

  const handleLogWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const num = Number(weightInput);
    if (!Number.isFinite(num) || num < 20 || num > 400) {
      setError('Please enter a valid weight between 20 and 400 kg.');
      return;
    }

    setSaving(true);
    try {
      await onSaveWeight({
        id: crypto.randomUUID(),
        date: weightDate || getTodayDateString(),
        weightKg: Math.round(num * 10) / 10,
        createdAt: new Date().toISOString(),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save weight entry.'
      );
    } finally {
      setSaving(false);
    }
  };

  // Weight SVG Chart geometry
  const weightChartData = sortedWeights.slice(-14);
  const wValues = weightChartData.map((w) => w.weightKg);
  const allYValues = [...wValues, targetWeight];
  const minW = Math.floor(Math.min(...allYValues) - 2);
  const maxW = Math.ceil(Math.max(...allYValues) + 2);
  const wSpan = Math.max(1, maxW - minW);

  const chartW = 600;
  const chartH = 190;
  const padX = 36;
  const padY = 20;
  const plotW = chartW - padX * 2;
  const plotH = chartH - padY * 2;

  const weightPoints = weightChartData.map((pt, idx) => {
    const x =
      weightChartData.length === 1
        ? padX + plotW / 2
        : padX + (idx / (weightChartData.length - 1)) * plotW;
    const y = padY + (1 - (pt.weightKg - minW) / wSpan) * plotH;
    return { ...pt, x, y };
  });

  const targetY = padY + (1 - (targetWeight - minW) / wSpan) * plotH;
  const linePath =
    weightPoints.length > 0
      ? weightPoints
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' ')
      : '';

  const areaPath =
    weightPoints.length > 1
      ? `${linePath} L ${weightPoints[weightPoints.length - 1].x.toFixed(1)} ${padY + plotH} L ${weightPoints[0].x.toFixed(1)} ${padY + plotH} Z`
      : '';

  const maxCalorieScale = Math.max(
    profile.targets.dailyCalories * 1.25,
    ...dailySeries.map((d) => d.calories),
    500
  );

  const maxProteinScale = Math.max(
    profile.targets.proteinTarget * 1.25,
    ...dailySeries.map((d) => d.protein),
    50
  );

  return (
    <div className="space-y-5">
      {/* Top Row: Weight Logger + Target Weight Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Log Weight Card */}
        <section className="lg:col-span-5 bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="w-9 h-9 rounded-xl bg-[#B6F28B]/15 flex items-center justify-center text-[#B6F28B]">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F4F6F3]">
                Log Weight
              </h2>
              <p className="text-xs text-[#A0A89E]">
                Track regular weigh-ins over time
              </p>
            </div>
          </div>

          <form onSubmit={handleLogWeight} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="weight-input"
                  className="block text-xs text-[#A0A89E] mb-1"
                >
                  Weight (kg)
                </label>
                <input
                  id="weight-input"
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  className="w-full bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2.5 text-base font-mono font-semibold text-[#F4F6F3] tabular-nums focus:outline-none focus:border-[#B6F28B]"
                />
              </div>
              <div>
                <label
                  htmlFor="weight-date"
                  className="block text-xs text-[#A0A89E] mb-1"
                >
                  Date
                </label>
                <input
                  id="weight-date"
                  type="date"
                  value={weightDate}
                  onChange={(e) => setWeightDate(e.target.value)}
                  className="w-full bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2.5 text-sm text-[#F4F6F3] focus:outline-none focus:border-[#B6F28B]"
                />
              </div>
            </div>

            {error && <p className="text-xs text-red-300">{error}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[46px] rounded-2xl bg-[#B6F28B] text-[#101210] text-sm font-semibold hover:brightness-105 disabled:opacity-60 flex items-center justify-center gap-2 transition-all"
            >
              {savedNotice ? (
                <>
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>Saved</span>
                </>
              ) : (
                <span>{saving ? 'Saving...' : 'Save Weight Entry'}</span>
              )}
            </button>
          </form>
        </section>

        {/* Target Weight Progress */}
        <section className="lg:col-span-7 bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#F4F6F3]">
                Goal Weight Progress
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#B6F28B]">
                {goalPct}% complete
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 mt-4">
              <div className="bg-[#1F241F] rounded-2xl p-3.5">
                <div className="text-xs text-[#A0A89E]">Start</div>
                <div className="text-lg font-mono font-semibold text-[#F4F6F3] tabular-nums mt-1">
                  {startWeight} kg
                </div>
              </div>
              <div className="bg-[#1F241F] rounded-2xl p-3.5">
                <div className="text-xs text-[#A0A89E]">Current</div>
                <div className="text-lg font-mono font-semibold text-[#B6F28B] tabular-nums mt-1">
                  {latestWeight} kg
                </div>
              </div>
              <div className="bg-[#1F241F] rounded-2xl p-3.5">
                <div className="text-xs text-[#A0A89E]">Target</div>
                <div className="text-lg font-mono font-semibold text-[#F4F6F3] tabular-nums mt-1">
                  {targetWeight} kg
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-2">
            <div className="h-3 w-full rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#B6F28B] transition-all duration-300"
                style={{ width: `${goalPct}%` }}
              />
            </div>
            <p className="text-xs text-[#A0A89E] tabular-nums">
              {remainingToGoal <= 0.2
                ? 'You are right at your target weight.'
                : `${remainingToGoal} kg remaining to reach ${targetWeight} kg`}
            </p>
          </div>
        </section>
      </div>

      {/* Weight Progress Chart */}
      <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#F4F6F3]">
              Weight Trend
            </h2>
            <p className="text-xs text-[#A0A89E] mt-0.5">
              Solid line: logged weight · Dashed line: {targetWeight} kg goal
            </p>
          </div>
        </div>

        {weightPoints.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#A0A89E]">
            Log your weight above to start charting your trend.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full min-w-[320px] h-48"
              role="img"
              aria-label="Weight progress chart"
            >
              <defs>
                <linearGradient id="weightAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#B6F28B" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#B6F28B" stopOpacity="0" />
                </linearGradient>
              </defs>

              {/* Y-axis min/max labels */}
              <text
                x={4}
                y={padY + 4}
                fill="#6E766C"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {maxW}kg
              </text>
              <text
                x={4}
                y={padY + plotH}
                fill="#6E766C"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {minW}kg
              </text>

              {/* Target weight reference line */}
              <line
                x1={padX}
                x2={padX + plotW}
                y1={targetY}
                y2={targetY}
                stroke="rgba(182, 242, 139, 0.35)"
                strokeDasharray="5 5"
                strokeWidth="1.5"
              />

              {areaPath && (
                <path d={areaPath} fill="url(#weightAreaGrad)" />
              )}

              {weightPoints.length > 1 && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="#B6F28B"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {weightPoints.map((pt) => (
                <g key={pt.id}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="4.5"
                    fill="#101210"
                    stroke="#B6F28B"
                    strokeWidth="2.5"
                  />
                  <text
                    x={pt.x}
                    y={pt.y - 10}
                    textAnchor="middle"
                    fill="#F4F6F3"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {pt.weightKg}
                  </text>
                  <text
                    x={pt.x}
                    y={chartH - 4}
                    textAnchor="middle"
                    fill="#6E766C"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {pt.date.slice(5)}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        )}
      </section>

      {/* Calorie & Protein 14-Day History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Daily Calorie History */}
        <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#F4F6F3]">
                Daily Calorie History
              </h2>
              <p className="text-xs text-[#A0A89E] mt-0.5 tabular-nums">
                Last 14 days · Target: {profile.targets.dailyCalories} kcal
              </p>
            </div>
          </div>

          <div className="relative h-44 flex items-end gap-1.5 pt-6">
            {/* Target Line */}
            <div
              className="absolute left-0 right-0 border-t border-dashed border-[#B6F28B]/40 pointer-events-none"
              style={{
                bottom: `${Math.min(
                  92,
                  (profile.targets.dailyCalories / maxCalorieScale) * 100
                )}%`,
              }}
            />
            {dailySeries.map((day) => {
              const heightPct = Math.round(
                (day.calories / maxCalorieScale) * 100
              );
              const isOver = day.calories > profile.targets.dailyCalories * 1.1;
              return (
                <div
                  key={day.date}
                  className="flex-1 flex flex-col items-center justify-end h-full gap-1.5 group"
                  title={`${day.date}: ${day.calories} kcal`}
                >
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className="w-full max-w-[20px] rounded-t-md transition-all duration-300"
                      style={{
                        height: `${day.calories > 0 ? Math.max(6, heightPct) : 2}%`,
                        backgroundColor:
                          day.calories === 0
                            ? 'rgba(255,255,255,0.06)'
                            : isOver
                              ? '#F87171'
                              : '#B6F28B',
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-[#6E766C] tabular-nums">
                    {day.shortLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Protein Consumption History */}
        <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#F4F6F3]">
                Protein Consumption History
              </h2>
              <p className="text-xs text-[#A0A89E] mt-0.5 tabular-nums">
                Last 14 days · Target: {profile.targets.proteinTarget}g
              </p>
            </div>
          </div>

          <div className="relative h-44 flex items-end gap-1.5 pt-6">
            {/* Target Line */}
            <div
              className="absolute left-0 right-0 border-t border-dashed border-sky-300/40 pointer-events-none"
              style={{
                bottom: `${Math.min(
                  92,
                  (profile.targets.proteinTarget / maxProteinScale) * 100
                )}%`,
              }}
            />
            {dailySeries.map((day) => {
              const heightPct = Math.round(
                (day.protein / maxProteinScale) * 100
              );
              const metGoal = day.protein >= profile.targets.proteinTarget * 0.9;
              return (
                <div
                  key={day.date}
                  className="flex-1 flex flex-col items-center justify-end h-full gap-1.5"
                  title={`${day.date}: ${day.protein}g protein`}
                >
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className="w-full max-w-[20px] rounded-t-md transition-all duration-300"
                      style={{
                        height: `${day.protein > 0 ? Math.max(6, heightPct) : 2}%`,
                        backgroundColor:
                          day.protein === 0
                            ? 'rgba(255,255,255,0.06)'
                            : metGoal
                              ? '#B6F28B'
                              : '#7DD3FC',
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-[#6E766C] tabular-nums">
                    {day.shortLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Weight History Table */}
      <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6">
        <h2 className="text-base font-semibold text-[#F4F6F3] mb-3">
          Weight History
        </h2>
        {sortedWeights.length === 0 ? (
          <p className="text-xs text-[#A0A89E]">No weight entries recorded yet.</p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {[...sortedWeights].reverse().map((entry) => (
              <div
                key={entry.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-mono font-semibold text-[#F4F6F3] tabular-nums">
                    {entry.weightKg} kg
                  </div>
                  <div className="text-xs text-[#A0A89E]">
                    {entry.date}
                    {entry.note ? ` · ${entry.note}` : ''}
                  </div>
                </div>
                {sortedWeights.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteWeight(entry.id)}
                    aria-label={`Delete weight entry ${entry.date}`}
                    className="min-h-[40px] min-w-[40px] rounded-xl text-[#A0A89E] hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
