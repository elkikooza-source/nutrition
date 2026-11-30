import React, { useState } from 'react';
import { Check, Edit3, Info, LogOut, RotateCcw } from 'lucide-react';
import type {
  ActivityLevel,
  Gender,
  GoalPace,
  GoalType,
  UserProfile,
} from '../types/nutrition';
import { calculateNutritionTargets } from '../utils/nutritionMath';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  username: string;
  profile: UserProfile;
  onUpdateProfile: (profile: UserProfile) => Promise<void>;
  onResetAllData: () => Promise<void>;
  onLogout: () => Promise<void>;
}

const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'Sedentary',
  lightly_active: 'Lightly active',
  moderately_active: 'Moderately active',
  very_active: 'Very active',
};

const GOAL_LABELS: Record<GoalType, string> = {
  lose: 'Lose weight',
  maintain: 'Maintain weight',
  gain: 'Gain weight / Build muscle',
};

export const ProfileView: React.FC<ProfileViewProps> = ({
  username,
  profile,
  onUpdateProfile,
  onResetAllData,
  onLogout,
}) => {
  const [editing, setEditing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  const [gender, setGender] = useState<Gender>(profile.gender);
  const [age, setAge] = useState(String(profile.age));
  const [heightCm, setHeightCm] = useState(String(profile.heightCm));
  const [currentWeightKg, setCurrentWeightKg] = useState(
    String(profile.currentWeightKg)
  );
  const [targetWeightKg, setTargetWeightKg] = useState(
    String(profile.targetWeightKg)
  );
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(
    profile.activityLevel
  );
  const [goal, setGoal] = useState<GoalType>(profile.goal);
  const [goalPace, setGoalPace] = useState<GoalPace>(profile.goalPace);
  const [mealsPerDay, setMealsPerDay] = useState(profile.mealsPerDay);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const a = Math.max(13, Math.min(100, Number(age) || profile.age));
      const h = Math.max(
        100,
        Math.min(240, Number(heightCm) || profile.heightCm)
      );
      const cw = Math.max(
        30,
        Math.min(300, Number(currentWeightKg) || profile.currentWeightKg)
      );
      const tw = Math.max(
        30,
        Math.min(300, Number(targetWeightKg) || profile.targetWeightKg)
      );

      const targets = calculateNutritionTargets({
        gender,
        age: a,
        heightCm: h,
        currentWeightKg: cw,
        targetWeightKg: tw,
        activityLevel,
        goal,
        goalPace,
      });

      await onUpdateProfile({
        ...profile,
        gender,
        age: a,
        heightCm: h,
        currentWeightKg: Math.round(cw * 10) / 10,
        targetWeightKg: Math.round(tw * 10) / 10,
        activityLevel,
        goal,
        goalPace,
        mealsPerDay,
        targets,
        updatedAt: new Date().toISOString(),
      });
      setEditing(false);
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Targets & Physiological Summary */}
      <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#F4F6F3]">
              Nutrition Profile & Targets
            </h2>
            <p className="text-xs text-[#A0A89E] mt-0.5">
              {GOAL_LABELS[profile.goal]} · {ACTIVITY_LABELS[profile.activityLevel]}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#1F241F] border border-white/[0.08] text-xs font-medium text-[#B6F28B] hover:bg-[#B6F28B]/10 flex items-center gap-1.5"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{editing ? 'Cancel' : 'Edit Profile'}</span>
          </button>
        </div>

        {savedFeedback && (
          <div className="p-3 rounded-xl bg-[#B6F28B]/15 border border-[#B6F28B]/30 text-xs text-[#B6F28B] flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>Profile saved and nutrition targets recalculated.</span>
          </div>
        )}

        {!editing ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[#1F241F] rounded-2xl p-4">
                <div className="text-xs text-[#A0A89E]">Daily Target</div>
                <div className="text-xl font-mono font-bold text-[#B6F28B] tabular-nums mt-1">
                  {profile.targets.dailyCalories}{' '}
                  <span className="text-xs font-sans font-normal text-[#A0A89E]">
                    kcal
                  </span>
                </div>
              </div>
              <div className="bg-[#1F241F] rounded-2xl p-4">
                <div className="text-xs text-[#A0A89E]">BMI</div>
                <div className="text-xl font-mono font-semibold text-[#F4F6F3] tabular-nums mt-1">
                  {profile.targets.bmi}
                </div>
                <div className="text-[11px] text-[#A0A89E] mt-0.5">
                  {profile.targets.bmiCategory}
                </div>
              </div>
              <div className="bg-[#1F241F] rounded-2xl p-4">
                <div className="text-xs text-[#A0A89E]">Est. BMR</div>
                <div className="text-xl font-mono font-semibold text-[#F4F6F3] tabular-nums mt-1">
                  {profile.targets.bmr}{' '}
                  <span className="text-xs font-sans font-normal text-[#A0A89E]">
                    kcal
                  </span>
                </div>
              </div>
              <div className="bg-[#1F241F] rounded-2xl p-4">
                <div className="text-xs text-[#A0A89E]">Est. TDEE</div>
                <div className="text-xl font-mono font-semibold text-[#F4F6F3] tabular-nums mt-1">
                  {profile.targets.tdee}{' '}
                  <span className="text-xs font-sans font-normal text-[#A0A89E]">
                    kcal
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1">
              <div className="bg-[#101210] border border-white/[0.06] rounded-2xl p-3.5">
                <div className="text-xs text-[#A0A89E]">Protein Goal</div>
                <div className="text-lg font-mono font-semibold text-[#B6F28B] tabular-nums mt-0.5">
                  {profile.targets.proteinTarget}g
                </div>
              </div>
              <div className="bg-[#101210] border border-white/[0.06] rounded-2xl p-3.5">
                <div className="text-xs text-[#A0A89E]">Carbs Goal</div>
                <div className="text-lg font-mono font-semibold text-[#7DD3FC] tabular-nums mt-0.5">
                  {profile.targets.carbsTarget}g
                </div>
              </div>
              <div className="bg-[#101210] border border-white/[0.06] rounded-2xl p-3.5">
                <div className="text-xs text-[#A0A89E]">Fats Goal</div>
                <div className="text-lg font-mono font-semibold text-[#FCD34D] tabular-nums mt-0.5">
                  {profile.targets.fatsTarget}g
                </div>
              </div>
            </div>

            <div className="divide-y divide-white/[0.06] text-sm">
              <div className="py-3 flex items-center justify-between">
                <span className="text-[#A0A89E]">Body Measurements</span>
                <span className="font-mono tabular-nums text-[#F4F6F3]">
                  {profile.age} yrs · {profile.heightCm} cm ·{' '}
                  {profile.currentWeightKg} kg
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-[#A0A89E]">Target Weight</span>
                <span className="font-mono tabular-nums text-[#F4F6F3]">
                  {profile.targetWeightKg} kg
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-[#A0A89E]">Meal Rhythm & Hydration</span>
                <span className="font-mono tabular-nums text-[#F4F6F3]">
                  {profile.mealsPerDay} meals/day ·{' '}
                  {profile.targets.waterTargetMl} ml water
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-[#A0A89E]">Interface Language</span>
                <span className="text-[#F4F6F3]">English</span>
              </div>
            </div>

            {profile.targets.safetyClamped && profile.targets.safetyNote && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#B6F28B]/10 border border-[#B6F28B]/30 text-xs text-[#F4F6F3]">
                <Info className="w-4 h-4 text-[#B6F28B] shrink-0 mt-0.5" />
                <span>{profile.targets.safetyNote}</span>
              </div>
            )}
          </>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(['male', 'female', 'other'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGender(g)}
                  className={`min-h-[44px] rounded-xl text-xs font-medium capitalize border ${
                    gender === g
                      ? 'bg-[#B6F28B] text-[#101210] border-[#B6F28B]'
                      : 'bg-[#101210] text-[#F4F6F3] border-white/[0.08]'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-xs text-[#A0A89E]">Age</label>
                <input
                  type="number"
                  min={13}
                  max={100}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs text-[#A0A89E]">Height (cm)</label>
                <input
                  type="number"
                  min={100}
                  max={240}
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs text-[#A0A89E]">Weight (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  min={30}
                  max={300}
                  value={currentWeightKg}
                  onChange={(e) => setCurrentWeightKg(e.target.value)}
                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-xs text-[#A0A89E]">Target (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  min={30}
                  max={300}
                  value={targetWeightKg}
                  onChange={(e) => setTargetWeightKg(e.target.value)}
                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[#A0A89E]">Activity Level</label>
                <select
                  value={activityLevel}
                  onChange={(e) =>
                    setActivityLevel(e.target.value as ActivityLevel)
                  }
                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2.5 text-sm text-[#F4F6F3]"
                >
                  <option value="sedentary">Sedentary</option>
                  <option value="lightly_active">Lightly active</option>
                  <option value="moderately_active">Moderately active</option>
                  <option value="very_active">Very active</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-[#A0A89E]">Main Goal</label>
                <select
                  value={goal}
                  onChange={(e) => setGoal(e.target.value as GoalType)}
                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2.5 text-sm text-[#F4F6F3]"
                >
                  <option value="lose">Lose weight</option>
                  <option value="maintain">Maintain weight</option>
                  <option value="gain">Gain weight / Build muscle</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {goal !== 'maintain' && (
                <div>
                  <label className="text-xs text-[#A0A89E]">Goal Pace</label>
                  <select
                    value={goalPace}
                    onChange={(e) => setGoalPace(e.target.value as GoalPace)}
                    className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2.5 text-sm text-[#F4F6F3]"
                  >
                    <option value="gentle">Gentle (~0.25 kg/week)</option>
                    <option value="steady">Balanced (~0.5 kg/week)</option>
                    <option value="focused">Focused</option>
                  </select>
                </div>
              )}
              <div>
                <label className="text-xs text-[#A0A89E]">Meals per day</label>
                <select
                  value={mealsPerDay}
                  onChange={(e) => setMealsPerDay(Number(e.target.value))}
                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2.5 text-sm text-[#F4F6F3]"
                >
                  {[2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} meals / day
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[48px] rounded-2xl bg-[#B6F28B] text-[#101210] text-sm font-semibold hover:brightness-105 disabled:opacity-60"
            >
              {saving ? 'Recalculating...' : 'Save & Recalculate Targets'}
            </button>
          </form>
        )}
      </section>

      {/* Add to iPhone / Install App */}
      <PWAInstallButton variant="card" />

      {/* Account & Sign Out */}
      <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-[#F4F6F3]">
            Signed in as {username}
          </h3>
          <p className="text-xs text-[#A0A89E] mt-0.5">
            Your profile, meals, and progress are synced to your account.
          </p>
        </div>

        <button
          type="button"
          disabled={loggingOut}
          onClick={async () => {
            setLoggingOut(true);
            try {
              await onLogout();
            } finally {
              setLoggingOut(false);
            }
          }}
          className="min-h-[42px] px-4 rounded-xl bg-[#1F241F] border border-white/[0.08] text-xs font-medium text-[#F4F6F3] hover:bg-white/[0.08] flex items-center gap-1.5 shrink-0 disabled:opacity-60"
        >
          <LogOut className="w-3.5 h-3.5 text-[#A0A89E]" />
          <span>{loggingOut ? 'Signing out...' : 'Sign Out'}</span>
        </button>
      </section>

      {/* Data Reset Section */}
      <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-[#F4F6F3]">
            Reset Nutrition Profile
          </h3>
          <p className="text-xs text-[#A0A89E] mt-0.5">
            Clear your logged meals, weight history, and restart onboarding.
          </p>
        </div>

        {confirmReset ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onResetAllData}
              className="min-h-[42px] px-4 rounded-xl bg-red-500 text-white text-xs font-semibold"
            >
              Confirm Reset
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="min-h-[42px] px-3 rounded-xl bg-[#1F241F] text-xs text-[#A0A89E]"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="min-h-[42px] px-4 rounded-xl bg-red-500/10 border border-red-400/25 text-xs font-medium text-red-300 hover:bg-red-500/20 flex items-center gap-1.5 shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Data</span>
          </button>
        )}
      </section>
    </div>
  );
};
