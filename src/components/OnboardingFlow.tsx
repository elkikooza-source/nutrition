import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Info } from 'lucide-react';
import type {
  ActivityLevel,
  Gender,
  GoalPace,
  GoalType,
  UserProfile,
} from '../types/nutrition';
import { calculateNutritionTargets } from '../utils/nutritionMath';
import { BrandMark } from './BrandMark';

interface OnboardingFlowProps {
  initialProfile?: UserProfile | null;
  onComplete: (profile: UserProfile) => Promise<void>;
}

const TOTAL_STEPS = 4;

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  initialProfile,
  onComplete,
}) => {
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [gender, setGender] = useState<Gender>(
    initialProfile?.gender ?? 'male'
  );
  const [age, setAge] = useState<string>(
    String(initialProfile?.age ?? 28)
  );
  const [heightCm, setHeightCm] = useState<string>(
    String(initialProfile?.heightCm ?? 175)
  );
  const [currentWeightKg, setCurrentWeightKg] = useState<string>(
    String(initialProfile?.currentWeightKg ?? 75)
  );
  const [targetWeightKg, setTargetWeightKg] = useState<string>(
    String(initialProfile?.targetWeightKg ?? 70)
  );
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(
    initialProfile?.activityLevel ?? 'moderately_active'
  );
  const [goal, setGoal] = useState<GoalType>(initialProfile?.goal ?? 'lose');
  const [goalPace, setGoalPace] = useState<GoalPace>(
    initialProfile?.goalPace ?? 'steady'
  );
  const [mealsPerDay, setMealsPerDay] = useState<number>(
    initialProfile?.mealsPerDay ?? 3
  );

  const numericAge = Math.max(13, Math.min(100, Number(age) || 28));
  const numericHeight = Math.max(100, Math.min(240, Number(heightCm) || 175));
  const numericCurrentWeight = Math.max(
    30,
    Math.min(300, Number(currentWeightKg) || 75)
  );
  const numericTargetWeight = Math.max(
    30,
    Math.min(300, Number(targetWeightKg) || numericCurrentWeight)
  );

  const computedTargets = useMemo(() => {
    return calculateNutritionTargets({
      gender,
      age: numericAge,
      heightCm: numericHeight,
      currentWeightKg: numericCurrentWeight,
      targetWeightKg: numericTargetWeight,
      activityLevel,
      goal,
      goalPace,
    });
  }, [
    gender,
    numericAge,
    numericHeight,
    numericCurrentWeight,
    numericTargetWeight,
    activityLevel,
    goal,
    goalPace,
  ]);

  const validateCurrentStep = (): boolean => {
    setError(null);
    if (step === 1) {
      const a = Number(age);
      const h = Number(heightCm);
      if (!Number.isFinite(a) || a < 13 || a > 100) {
        setError('Please enter an age between 13 and 100 years.');
        return false;
      }
      if (!Number.isFinite(h) || h < 100 || h > 240) {
        setError('Please enter a height between 100 and 240 cm.');
        return false;
      }
    }
    if (step === 2) {
      const cw = Number(currentWeightKg);
      const tw = Number(targetWeightKg);
      if (!Number.isFinite(cw) || cw < 30 || cw > 300) {
        setError('Please enter a current weight between 30 and 300 kg.');
        return false;
      }
      if (!Number.isFinite(tw) || tw < 30 || tw > 300) {
        setError('Please enter a target weight between 30 and 300 kg.');
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (!validateCurrentStep()) return;
    if (step === 2) {
      // Auto-suggest goal direction from current vs target weight
      const cw = Number(currentWeightKg);
      const tw = Number(targetWeightKg);
      if (tw < cw - 0.5) setGoal('lose');
      else if (tw > cw + 0.5) setGoal('gain');
      else setGoal('maintain');
    }
    setStep((s) => Math.min(TOTAL_STEPS, s + 1));
  };

  const handleFinish = async () => {
    setError(null);
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const profile: UserProfile = {
        gender,
        age: numericAge,
        heightCm: numericHeight,
        currentWeightKg: Math.round(numericCurrentWeight * 10) / 10,
        startWeightKg:
          initialProfile?.startWeightKg ??
          Math.round(numericCurrentWeight * 10) / 10,
        targetWeightKg: Math.round(numericTargetWeight * 10) / 10,
        activityLevel,
        goal,
        goalPace,
        mealsPerDay,
        targets: computedTargets,
        createdAt: initialProfile?.createdAt ?? now,
        updatedAt: now,
      };
      await onComplete(profile);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save your profile. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#101210] text-[#F4F6F3] flex flex-col justify-between px-4 py-6 sm:py-10">
      <div className="w-full max-w-xl mx-auto">
        {/* Top Brand + Step Indicator */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <BrandMark size={30} />
            <span className="font-display text-lg font-bold tracking-tight">
              NutriSnap AI
            </span>
          </div>
          <span className="text-xs text-[#A0A89E] tabular-nums">
            Step {step} of {TOTAL_STEPS}
          </span>
        </div>

        {/* Step Progress Bar */}
        <div className="w-full h-1.5 bg-white/[0.08] rounded-full overflow-hidden mb-8">
          <div
            className="h-full bg-[#B6F28B] rounded-full transition-all duration-300"
            style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
          />
        </div>

        {/* Step 1: Gender, Age, Height */}
        {step === 1 && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                Let's build your nutrition plan
              </h1>
              <p className="mt-2 text-sm sm:text-base text-[#A0A89E]">
                A few quick measurements help calculate your exact calorie and
                macro targets.
              </p>
            </div>

            <div className="space-y-2.5">
              <label className="block text-sm font-medium text-[#F4F6F3]">
                What's your gender?
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {(
                  [
                    { id: 'male', label: 'Male' },
                    { id: 'female', label: 'Female' },
                    { id: 'other', label: 'Other' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGender(opt.id)}
                    className={`min-h-[48px] px-3 py-3 rounded-2xl text-sm font-medium border transition-colors ${
                      gender === opt.id
                        ? 'bg-[#B6F28B] text-[#101210] border-[#B6F28B]'
                        : 'bg-[#171A17] text-[#F4F6F3] border-white/[0.08] hover:border-white/20'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#171A17] border border-white/[0.08] rounded-2xl p-4">
                <label
                  htmlFor="onboard-age"
                  className="block text-sm font-medium text-[#A0A89E] mb-2"
                >
                  How old are you?
                </label>
                <div className="flex items-baseline gap-2">
                  <input
                    id="onboard-age"
                    type="number"
                    inputMode="numeric"
                    min={13}
                    max={100}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full bg-transparent text-3xl font-mono font-semibold text-[#F4F6F3] focus:outline-none tabular-nums"
                  />
                  <span className="text-sm text-[#A0A89E]">years</span>
                </div>
              </div>

              <div className="bg-[#171A17] border border-white/[0.08] rounded-2xl p-4">
                <label
                  htmlFor="onboard-height"
                  className="block text-sm font-medium text-[#A0A89E] mb-2"
                >
                  What's your height?
                </label>
                <div className="flex items-baseline gap-2">
                  <input
                    id="onboard-height"
                    type="number"
                    inputMode="numeric"
                    min={100}
                    max={240}
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    className="w-full bg-transparent text-3xl font-mono font-semibold text-[#F4F6F3] focus:outline-none tabular-nums"
                  />
                  <span className="text-sm text-[#A0A89E]">cm</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Current Weight, Target Weight, Activity Level */}
        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                Weight & daily movement
              </h1>
              <p className="mt-2 text-sm sm:text-base text-[#A0A89E]">
                Used to estimate your daily energy expenditure accurately.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#171A17] border border-white/[0.08] rounded-2xl p-4">
                <label
                  htmlFor="onboard-current-weight"
                  className="block text-sm font-medium text-[#A0A89E] mb-2"
                >
                  Current weight
                </label>
                <div className="flex items-baseline gap-2">
                  <input
                    id="onboard-current-weight"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min={30}
                    max={300}
                    value={currentWeightKg}
                    onChange={(e) => setCurrentWeightKg(e.target.value)}
                    className="w-full bg-transparent text-3xl font-mono font-semibold text-[#F4F6F3] focus:outline-none tabular-nums"
                  />
                  <span className="text-sm text-[#A0A89E]">kg</span>
                </div>
              </div>

              <div className="bg-[#171A17] border border-white/[0.08] rounded-2xl p-4">
                <label
                  htmlFor="onboard-target-weight"
                  className="block text-sm font-medium text-[#A0A89E] mb-2"
                >
                  Target weight
                </label>
                <div className="flex items-baseline gap-2">
                  <input
                    id="onboard-target-weight"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min={30}
                    max={300}
                    value={targetWeightKg}
                    onChange={(e) => setTargetWeightKg(e.target.value)}
                    className="w-full bg-transparent text-3xl font-mono font-semibold text-[#F4F6F3] focus:outline-none tabular-nums"
                  />
                  <span className="text-sm text-[#A0A89E]">kg</span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <label className="block text-sm font-medium text-[#F4F6F3]">
                What's your activity level?
              </label>
              <div className="space-y-2.5">
                {(
                  [
                    {
                      id: 'sedentary',
                      title: 'Sedentary',
                      desc: 'Desk job with little or no structured exercise',
                    },
                    {
                      id: 'lightly_active',
                      title: 'Lightly active',
                      desc: 'Light walks or exercise 1–3 days per week',
                    },
                    {
                      id: 'moderately_active',
                      title: 'Moderately active',
                      desc: 'Moderate training or sports 3–5 days per week',
                    },
                    {
                      id: 'very_active',
                      title: 'Very active',
                      desc: 'Hard workouts 6–7 days/week or physical job',
                    },
                  ] as const
                ).map((item) => {
                  const selected = activityLevel === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActivityLevel(item.id)}
                      className={`w-full text-left p-4 rounded-2xl border transition-colors flex items-center justify-between gap-3 ${
                        selected
                          ? 'bg-[#B6F28B]/12 border-[#B6F28B] text-[#F4F6F3]'
                          : 'bg-[#171A17] border-white/[0.08] text-[#F4F6F3] hover:border-white/20'
                      }`}
                    >
                      <div>
                        <div className="text-sm font-semibold">{item.title}</div>
                        <div className="text-xs text-[#A0A89E] mt-0.5">
                          {item.desc}
                        </div>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                          selected
                            ? 'bg-[#B6F28B] border-[#B6F28B] text-[#101210]'
                            : 'border-white/25'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Goal, Pace, Meals Per Day */}
        {step === 3 && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                Your main goal & rhythm
              </h1>
              <p className="mt-2 text-sm sm:text-base text-[#A0A89E]">
                We keep calorie adjustments sustainable and realistic.
              </p>
            </div>

            <div className="space-y-2.5">
              <label className="block text-sm font-medium text-[#F4F6F3]">
                What's your main goal?
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    { id: 'lose', label: 'Lose weight' },
                    { id: 'maintain', label: 'Maintain weight' },
                    { id: 'gain', label: 'Gain / Build muscle' },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGoal(g.id)}
                    className={`min-h-[48px] px-4 py-3 rounded-2xl text-sm font-medium border transition-colors ${
                      goal === g.id
                        ? 'bg-[#B6F28B] text-[#101210] border-[#B6F28B]'
                        : 'bg-[#171A17] text-[#F4F6F3] border-white/[0.08] hover:border-white/20'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            {goal !== 'maintain' && (
              <div className="space-y-2.5">
                <label className="block text-sm font-medium text-[#F4F6F3]">
                  How fast do you want to reach your goal?
                </label>
                <div className="space-y-2.5">
                  {(
                    [
                      {
                        id: 'gentle',
                        title: 'Gentle & steady',
                        desc:
                          goal === 'lose'
                            ? '~0.25 kg/week · Easy to sustain'
                            : '~0.25 kg/week · Lean minimal fat gain',
                      },
                      {
                        id: 'steady',
                        title: 'Balanced (Recommended)',
                        desc:
                          goal === 'lose'
                            ? '~0.5 kg/week · Proven sustainable pace'
                            : '~0.35 kg/week · Consistent muscle support',
                      },
                      {
                        id: 'focused',
                        title: 'Focused',
                        desc:
                          goal === 'lose'
                            ? '~0.7 kg/week · Structured deficit within safe bounds'
                            : '~0.5 kg/week · Higher surplus for strength',
                      },
                    ] as const
                  ).map((p) => {
                    const selected = goalPace === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setGoalPace(p.id)}
                        className={`w-full text-left p-4 rounded-2xl border transition-colors flex items-center justify-between gap-3 ${
                          selected
                            ? 'bg-[#B6F28B]/12 border-[#B6F28B]'
                            : 'bg-[#171A17] border-white/[0.08] hover:border-white/20'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-semibold">{p.title}</div>
                          <div className="text-xs text-[#A0A89E] mt-0.5">
                            {p.desc}
                          </div>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                            selected
                              ? 'bg-[#B6F28B] border-[#B6F28B] text-[#101210]'
                              : 'border-white/25'
                          }`}
                        >
                          {selected && (
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <label className="block text-sm font-medium text-[#F4F6F3]">
                How many meals do you usually eat per day?
              </label>
              <div className="grid grid-cols-5 gap-2">
                {[2, 3, 4, 5, 6].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setMealsPerDay(count)}
                    className={`min-h-[48px] rounded-2xl font-mono text-base font-semibold border transition-colors tabular-nums ${
                      mealsPerDay === count
                        ? 'bg-[#B6F28B] text-[#101210] border-[#B6F28B]'
                        : 'bg-[#171A17] text-[#F4F6F3] border-white/[0.08] hover:border-white/20'
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Step 4: Personalized Summary */}
        {step === 4 && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                Your personalized daily targets
              </h1>
              <p className="mt-2 text-sm sm:text-base text-[#A0A89E]">
                Calculated with the Mifflin-St Jeor equation from your body
                metrics and activity level.
              </p>
            </div>

            {/* Hero Calorie Card */}
            <div className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-6">
              <div className="text-xs font-medium text-[#A0A89E]">
                Recommended Daily Target
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl sm:text-5xl font-mono font-bold text-[#B6F28B] tabular-nums">
                  {computedTargets.dailyCalories}
                </span>
                <span className="text-base text-[#A0A89E]">kcal / day</span>
              </div>

              {/* Macros Row */}
              <div className="grid grid-cols-3 gap-3 mt-6 pt-5 border-t border-white/[0.08]">
                <div>
                  <div className="text-xs text-[#A0A89E]">Protein</div>
                  <div className="text-xl font-mono font-semibold text-[#B6F28B] tabular-nums mt-0.5">
                    {computedTargets.proteinTarget}g
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#A0A89E]">Carbs</div>
                  <div className="text-xl font-mono font-semibold text-[#7DD3FC] tabular-nums mt-0.5">
                    {computedTargets.carbsTarget}g
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#A0A89E]">Fats</div>
                  <div className="text-xl font-mono font-semibold text-[#FCD34D] tabular-nums mt-0.5">
                    {computedTargets.fatsTarget}g
                  </div>
                </div>
              </div>
            </div>

            {/* Physiological Metrics */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-[#171A17] border border-white/[0.08] rounded-2xl p-4">
                <div className="text-xs text-[#A0A89E]">BMI</div>
                <div className="text-xl font-mono font-semibold mt-1 tabular-nums">
                  {computedTargets.bmi}
                </div>
                <div className="text-xs text-[#A0A89E] mt-0.5 truncate">
                  {computedTargets.bmiCategory}
                </div>
              </div>
              <div className="bg-[#171A17] border border-white/[0.08] rounded-2xl p-4">
                <div className="text-xs text-[#A0A89E]">Est. BMR</div>
                <div className="text-xl font-mono font-semibold mt-1 tabular-nums">
                  {computedTargets.bmr}
                </div>
                <div className="text-xs text-[#A0A89E] mt-0.5">kcal/day</div>
              </div>
              <div className="bg-[#171A17] border border-white/[0.08] rounded-2xl p-4">
                <div className="text-xs text-[#A0A89E]">Est. TDEE</div>
                <div className="text-xl font-mono font-semibold mt-1 tabular-nums">
                  {computedTargets.tdee}
                </div>
                <div className="text-xs text-[#A0A89E] mt-0.5">kcal/day</div>
              </div>
            </div>

            {computedTargets.safetyClamped && computedTargets.safetyNote && (
              <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#B6F28B]/10 border border-[#B6F28B]/30 text-sm text-[#F4F6F3]">
                <Info className="w-5 h-5 text-[#B6F28B] shrink-0 mt-0.5" />
                <span>{computedTargets.safetyNote}</span>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="mt-4 p-3.5 rounded-2xl bg-red-500/10 border border-red-400/30 text-sm text-red-200">
            {error}
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="w-full max-w-xl mx-auto mt-8 pt-4 border-t border-white/[0.08] flex items-center gap-3">
        {step > 1 && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setStep((s) => Math.max(1, s - 1));
            }}
            className="min-h-[48px] px-5 rounded-2xl bg-[#171A17] border border-white/[0.08] text-sm font-medium text-[#F4F6F3] hover:bg-[#1F241F] flex items-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        )}

        {step < TOTAL_STEPS ? (
          <button
            type="button"
            onClick={handleNext}
            className="flex-1 min-h-[48px] px-6 rounded-2xl bg-[#B6F28B] text-[#101210] text-sm font-semibold hover:brightness-105 active:scale-[0.99] flex items-center justify-center gap-2 transition-all"
          >
            <span>Continue</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={handleFinish}
            className="flex-1 min-h-[48px] px-6 rounded-2xl bg-[#B6F28B] text-[#101210] text-sm font-semibold hover:brightness-105 active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2 transition-all"
          >
            <span>{saving ? 'Saving plan...' : 'Start Tracking'}</span>
            {!saving && <Check className="w-4 h-4 stroke-[2.5]" />}
          </button>
        )}
      </div>
    </div>
  );
};
