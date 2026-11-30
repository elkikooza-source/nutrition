import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Loader2,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatMessage, MealEntry, UserProfile } from '../types/nutrition';
import { sumMealsForDate } from '../utils/nutritionMath';

interface AssistantViewProps {
  isOpen: boolean;
  profile: UserProfile;
  meals: MealEntry[];
  todayDate: string;
  chatHistory: ChatMessage[];
  onClose: () => void;
  onSendMessage: (message: string) => Promise<void>;
  onClearChat: () => Promise<void>;
}

const SUGGESTED_PROMPTS = [
  'How much protein do I still need today and what should I eat?',
  'Analyze my daily eating habits so far',
  'Suggest a balanced meal that fits my remaining calories',
  'Give me 3 high-protein snack ideas',
];

export const AssistantView: React.FC<AssistantViewProps> = ({
  isOpen,
  profile,
  meals,
  todayDate,
  chatHistory,
  onClose,
  onSendMessage,
  onClearChat,
}) => {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, chatHistory.length]);

  if (!isOpen) return null;

  const totals = sumMealsForDate(meals, todayDate);
  const caloriesLeft = profile.targets.dailyCalories - totals.calories;
  const proteinLeft = Math.max(0, profile.targets.proteinTarget - totals.protein);

  const handleSend = async (textToSend?: string) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || sending) return;

    setError(null);
    if (!textToSend) setInput('');
    setSending(true);
    try {
      await onSendMessage(trimmed);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach your nutrition assistant right now.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AI Nutrition Assistant"
    >
      <div className="w-full max-w-2xl h-[92vh] sm:h-[85vh] bg-[#101210] border border-white/[0.1] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="min-h-[44px] min-w-[44px] -ml-2 rounded-xl text-[#A0A89E] hover:text-[#F4F6F3] flex items-center justify-center sm:hidden"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#F4F6F3] truncate">
                AI Nutrition Assistant
              </h2>
              <p className="text-xs font-mono tabular-nums text-[#A0A89E] truncate">
                {caloriesLeft >= 0
                  ? `${caloriesLeft} kcal left`
                  : `${Math.abs(caloriesLeft)} kcal over`}{' '}
                · {Math.round(proteinLeft)}g protein left today
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {chatHistory.length > 0 && (
              <button
                type="button"
                onClick={onClearChat}
                aria-label="Clear chat history"
                className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-[#A0A89E] hover:text-[#F4F6F3] hover:bg-white/[0.06] flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close assistant"
              className="hidden sm:flex min-h-[44px] min-w-[44px] -mr-2 rounded-xl text-[#A0A89E] hover:text-[#F4F6F3] hover:bg-white/[0.06] items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Messages Thread */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {chatHistory.length === 0 ? (
            <div className="space-y-5 py-4">
              <div className="bg-[#171A17] border border-white/[0.08] rounded-2xl p-4 space-y-2">
                <div className="text-sm font-semibold text-[#F4F6F3]">
                  Personal Nutrition Coach
                </div>
                <p className="text-sm text-[#A0A89E] leading-relaxed">
                  I can see your daily calorie target ({profile.targets.dailyCalories}{' '}
                  kcal), macro goals ({profile.targets.proteinTarget}g protein),
                  and the meals you have logged today. Ask me anything about meal
                  ideas, hitting your macros, or reviewing your habits.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[#A0A89E]">
                  Try asking:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="text-left p-3.5 rounded-2xl bg-[#171A17] border border-white/[0.08] text-xs sm:text-sm text-[#F4F6F3] hover:border-[#B6F28B]/50 hover:bg-[#1F241F] transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            chatHistory.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'bg-[#B6F28B] text-[#101210] font-medium'
                        : 'bg-[#171A17] border border-white/[0.08] text-[#F4F6F3]'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="bg-[#171A17] border border-white/[0.08] rounded-2xl px-4 py-3 flex items-center gap-2 text-xs text-[#A0A89E]">
                <Loader2 className="w-4 h-4 animate-spin text-[#B6F28B]" />
                <span>Thinking...</span>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-2xl bg-red-500/10 border border-red-400/30 text-xs text-red-200">
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="p-3.5 sm:p-4 border-t border-white/[0.08] bg-[#101210] flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about meals, protein, or your goals..."
            className="flex-1 min-h-[46px] bg-[#171A17] border border-white/[0.08] rounded-2xl px-4 text-sm text-[#F4F6F3] placeholder:text-[#6E766C] focus:outline-none focus:border-[#B6F28B]"
          />
          <button
            type="submit"
            disabled={!input.trim() || sending}
            aria-label="Send message"
            className="min-h-[46px] min-w-[46px] rounded-2xl bg-[#B6F28B] text-[#101210] disabled:opacity-40 flex items-center justify-center hover:brightness-105 transition-all shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
