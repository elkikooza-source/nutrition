import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Edit3,
  ImagePlus,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FoodAnalysisResult,
  FoodItem,
  MealCategory,
  MealEntry,
} from '../types/nutrition';
import { analyzeFoodImage } from '../services/api';
import {
  scaleFoodItemByGrams,
  suggestMealCategoryByHour,
  sumMealItems,
} from '../utils/nutritionMath';

interface FoodScannerModalProps {
  isOpen: boolean;
  targetDate: string;
  onClose: () => void;
  onSaveMeal: (meal: MealEntry) => Promise<void>;
  onSwitchToManual: (category: MealCategory) => void;
}

const SAMPLE_MEALS = [
  {
    label: 'Salmon Rice Bowl',
    src: '/src/assets/images/sample_salmon_bowl_1796033548569.jpg',
  },
  {
    label: 'Chicken & Sweet Potato',
    src: '/src/assets/images/sample_chicken_salad_1796033548729.jpg',
  },
];

async function compressImageSource(
  source: HTMLImageElement | HTMLVideoElement,
  naturalWidth: number,
  naturalHeight: number
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  const maxDim = 1024;
  let width = naturalWidth;
  let height = naturalHeight;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height / width) * maxDim);
      width = maxDim;
    } else {
      width = Math.round((width / height) * maxDim);
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  const base64 = dataUrl.split(',')[1] ?? '';
  return { dataUrl, base64, mimeType: 'image/jpeg' };
}

function fileToCompressedData(
  file: Blob
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        const result = await compressImageSource(
          img,
          img.naturalWidth,
          img.naturalHeight
        );
        URL.revokeObjectURL(url);
        resolve(result);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = url;
  });
}

export const FoodScannerModal: React.FC<FoodScannerModalProps> = ({
  isOpen,
  targetDate,
  onClose,
  onSaveMeal,
  onSwitchToManual,
}) => {
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [mode, setMode] = useState<'picker' | 'camera' | 'analyzing' | 'result'>(
    'picker'
  );
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<FoodAnalysisResult | null>(null);
  const [mealTitle, setMealTitle] = useState('');
  const [category, setCategory] = useState<MealCategory>(
    suggestMealCategoryByHour()
  );
  const [items, setItems] = useState<FoodItem[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setMode('picker');
      setImageDataUrl(null);
      setAnalysis(null);
      setItems([]);
      setIsEditing(false);
      setError(null);
    }
    return () => {
      stopCamera();
    };
  }, [isOpen]);

  useEffect(() => {
    if (mode === 'camera' && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [mode]);

  if (!isOpen) return null;

  const runAnalysis = async (
    compressed: { dataUrl: string; base64: string; mimeType: string }
  ) => {
    setError(null);
    setImageDataUrl(compressed.dataUrl);
    setMode('analyzing');
    try {
      const result = await analyzeFoodImage(
        compressed.base64,
        compressed.mimeType
      );
      setAnalysis(result);
      setMealTitle(result.mealTitle || 'Scanned Meal');
      setCategory(result.suggestedCategory || suggestMealCategoryByHour());
      setItems(result.items ?? []);
      setIsEditing(false);
      setMode('result');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to analyze this image. Please try again.'
      );
      setMode('picker');
    }
  };

  const handleOpenLiveCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      nativeCameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setMode('camera');
    } catch {
      // Fallback gracefully to native mobile camera file input
      nativeCameraInputRef.current?.click();
    }
  };

  const handleCaptureFrame = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    try {
      const compressed = await compressImageSource(video, w, h);
      stopCamera();
      await runAnalysis(compressed);
    } catch (err) {
      stopCamera();
      setError(
        err instanceof Error ? err.message : 'Unable to capture camera frame.'
      );
      setMode('picker');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await fileToCompressedData(file);
      await runAnalysis(compressed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to process selected image.'
      );
    }
  };

  const handleTestSample = async (src: string) => {
    setError(null);
    setMode('analyzing');
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error('Could not load sample meal image.');
      const blob = await res.blob();
      const compressed = await fileToCompressedData(blob);
      await runAnalysis(compressed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to analyze sample photo.'
      );
      setMode('picker');
    }
  };

  const handleGramsChange = (itemId: string, newGramsStr: string) => {
    const num = Number(newGramsStr);
    if (!Number.isFinite(num)) return;
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? scaleFoodItemByGrams(item, num) : item
      )
    );
  };

  const handleItemFieldChange = (
    itemId: string,
    field: 'name' | 'calories' | 'protein' | 'carbs' | 'fats',
    value: string
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        if (field === 'name') {
          return { ...item, name: value };
        }
        const num = Math.max(0, Number(value) || 0);
        return { ...item, [field]: num };
      })
    );
  };

  const handleRemoveItem = (itemId: string) => {
    setItems((prev) => prev.filter((i) => i.id !== itemId));
  };

  const handleAddEmptyItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: 'Custom food item',
        grams: 100,
        calories: 120,
        protein: 5,
        carbs: 15,
        fats: 4,
        confidence: 'medium',
      },
    ]);
    setIsEditing(true);
  };

  const totals = sumMealItems(items);

  const handleSaveToDiary = async () => {
    if (items.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const meal: MealEntry = {
        id: crypto.randomUUID(),
        date: targetDate,
        category,
        title: mealTitle.trim() || items[0]?.name || 'Scanned Meal',
        imageDataUrl: imageDataUrl ?? undefined,
        items,
        ...totals,
        isAiEstimate: true,
        createdAt: new Date().toISOString(),
      };
      await onSaveMeal(meal);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save meal to diary.'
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
      aria-label="AI Food Scanner"
    >
      <div className="w-full max-w-2xl bg-[#101210] border border-white/[0.1] rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <h2 className="text-base sm:text-lg font-semibold text-[#F4F6F3]">
            AI Food Scanner
          </h2>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close scanner"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl text-[#A0A89E] hover:text-[#F4F6F3] hover:bg-white/[0.06] flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-4 rounded-2xl bg-red-500/10 border border-red-400/30 flex items-start gap-3 text-sm text-red-200">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1">{error}</div>
            </div>
          )}

          {/* Hidden file inputs */}
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={nativeCameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />

          {/* PICKER MODE */}
          {mode === 'picker' && (
            <div className="space-y-5">
              <div className="text-center py-3">
                <p className="text-sm text-[#A0A89E] max-w-md mx-auto">
                  Snap a photo of your plate or pick one from your gallery.
                  NutriSnap AI identifies each item, estimates portion grams, and
                  calculates calories & macros.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleOpenLiveCamera}
                  className="min-h-[120px] p-5 rounded-3xl bg-[#B6F28B] text-[#101210] flex flex-col items-center justify-center gap-2.5 font-semibold hover:brightness-105 active:scale-[0.99] transition-all"
                >
                  <Camera className="w-7 h-7" />
                  <span className="text-base">Take Photo</span>
                  <span className="text-xs font-normal opacity-80">
                    Use device camera
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[120px] p-5 rounded-3xl bg-[#171A17] border border-white/[0.1] text-[#F4F6F3] flex flex-col items-center justify-center gap-2.5 font-semibold hover:bg-[#1F241F] active:scale-[0.99] transition-all"
                >
                  <ImagePlus className="w-7 h-7 text-[#B6F28B]" />
                  <span className="text-base">Upload from Gallery</span>
                  <span className="text-xs font-normal text-[#A0A89E]">
                    JPG, PNG, WEBP, HEIC
                  </span>
                </button>
              </div>

              {/* Sample Meal Quick Test */}
              <div className="pt-2 border-t border-white/[0.08]">
                <div className="text-xs font-medium text-[#A0A89E] mb-3">
                  Or test the AI vision scanner with a sample meal photo:
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {SAMPLE_MEALS.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => handleTestSample(sample.src)}
                      className="group relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#171A17] text-left hover:border-[#B6F28B]/50 transition-colors"
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden bg-[#1F241F]">
                        <img
                          src={sample.src}
                          alt={sample.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <div className="p-2.5 text-xs font-medium text-[#F4F6F3] truncate">
                        {sample.label}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSwitchToManual(category);
                  }}
                  className="min-h-[44px] px-4 text-xs font-medium text-[#A0A89E] hover:text-[#B6F28B] transition-colors"
                >
                  Prefer typing? Log food manually instead
                </button>
              </div>
            </div>
          )}

          {/* LIVE CAMERA MODE */}
          {mode === 'camera' && (
            <div className="space-y-4">
              <div className="relative rounded-3xl overflow-hidden bg-black aspect-[4/3] border border-white/[0.1]">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setMode('picker');
                  }}
                  className="min-h-[48px] px-5 rounded-2xl bg-[#171A17] border border-white/[0.08] text-sm font-medium text-[#F4F6F3]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCaptureFrame}
                  className="flex-1 min-h-[52px] px-6 rounded-2xl bg-[#B6F28B] text-[#101210] text-sm font-semibold flex items-center justify-center gap-2 hover:brightness-105"
                >
                  <Camera className="w-5 h-5" />
                  <span>Capture & Analyze</span>
                </button>
              </div>
            </div>
          )}

          {/* ANALYZING MODE */}
          {mode === 'analyzing' && (
            <div className="py-10 flex flex-col items-center text-center space-y-4">
              {imageDataUrl && (
                <img
                  src={imageDataUrl}
                  alt="Meal being analyzed"
                  referrerPolicy="no-referrer"
                  className="w-40 h-32 object-cover rounded-2xl border border-white/[0.1] opacity-80"
                />
              )}
              <Loader2 className="w-8 h-8 text-[#B6F28B] animate-spin" />
              <div>
                <p className="text-base font-semibold text-[#F4F6F3]">
                  Analyzing your meal...
                </p>
                <p className="text-xs text-[#A0A89E] mt-1">
                  Identifying food items, portion sizes in grams, calories, and
                  macros.
                </p>
              </div>
            </div>
          )}

          {/* RESULT MODE */}
          {mode === 'result' && analysis && (
            <div className="space-y-5">
              {/* Food Image + Title */}
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                {imageDataUrl && (
                  <img
                    src={imageDataUrl}
                    alt={mealTitle}
                    referrerPolicy="no-referrer"
                    className="w-full sm:w-36 aspect-[4/3] sm:aspect-square object-cover rounded-2xl border border-white/[0.1] shrink-0"
                  />
                )}
                <div className="flex-1 w-full space-y-3">
                  <div>
                    <label
                      htmlFor="scanned-meal-title"
                      className="text-xs text-[#A0A89E]"
                    >
                      Meal Name
                    </label>
                    <input
                      id="scanned-meal-title"
                      type="text"
                      value={mealTitle}
                      onChange={(e) => setMealTitle(e.target.value)}
                      className="mt-1 w-full bg-[#171A17] border border-white/[0.08] rounded-xl px-3 py-2 text-base font-semibold text-[#F4F6F3] focus:outline-none focus:border-[#B6F28B]"
                    />
                  </div>

                  {/* Category Selector */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      ['breakfast', 'lunch', 'dinner', 'snacks'] as const
                    ).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`min-h-[38px] px-2 rounded-xl text-xs font-medium capitalize border transition-colors ${
                          category === cat
                            ? 'bg-[#B6F28B] text-[#101210] border-[#B6F28B]'
                            : 'bg-[#171A17] text-[#A0A89E] border-white/[0.08] hover:text-[#F4F6F3]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Unrecognized food state */}
              {!analysis.recognized && items.length === 0 ? (
                <div className="p-5 rounded-2xl bg-[#171A17] border border-amber-400/30 space-y-3">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-semibold text-[#F4F6F3]">
                        Food could not be clearly identified
                      </div>
                      <p className="text-xs text-[#A0A89E] mt-1">
                        {analysis.uncertaintyNote ||
                          'Try taking a brighter, clearer photo from slightly above, or enter your meal items manually.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setMode('picker')}
                      className="min-h-[42px] px-4 rounded-xl bg-[#B6F28B] text-[#101210] text-xs font-semibold flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retake / Re-upload</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddEmptyItem}
                      className="min-h-[42px] px-4 rounded-xl bg-[#1F241F] border border-white/[0.08] text-xs font-medium text-[#F4F6F3]"
                    >
                      Add Items Manually
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Estimate Disclaimer */}
                  <div className="text-xs text-[#A0A89E] bg-[#171A17] border border-white/[0.06] rounded-xl px-3.5 py-2.5">
                    AI Estimate · Values are approximate based on visual portion
                    sizing.{' '}
                    {analysis.uncertaintyNote && (
                      <span className="text-[#D5DDD2]">
                        {analysis.uncertaintyNote}
                      </span>
                    )}
                  </div>

                  {/* Total Summary */}
                  <div className="grid grid-cols-4 gap-2 bg-[#171A17] border border-white/[0.08] rounded-2xl p-4 text-center">
                    <div>
                      <div className="text-xs text-[#A0A89E]">Calories</div>
                      <div className="text-lg sm:text-xl font-mono font-bold text-[#B6F28B] tabular-nums mt-0.5">
                        {totals.totalCalories}
                      </div>
                      <div className="text-[11px] text-[#A0A89E]">kcal</div>
                    </div>
                    <div>
                      <div className="text-xs text-[#A0A89E]">Protein</div>
                      <div className="text-lg sm:text-xl font-mono font-semibold text-[#F4F6F3] tabular-nums mt-0.5">
                        {totals.totalProtein}g
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#A0A89E]">Carbs</div>
                      <div className="text-lg sm:text-xl font-mono font-semibold text-[#7DD3FC] tabular-nums mt-0.5">
                        {totals.totalCarbs}g
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#A0A89E]">Fats</div>
                      <div className="text-lg sm:text-xl font-mono font-semibold text-[#FCD34D] tabular-nums mt-0.5">
                        {totals.totalFats}g
                      </div>
                    </div>
                  </div>

                  {/* Identified Food Items Header */}
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#F4F6F3]">
                      Identified Foods ({items.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => setIsEditing((v) => !v)}
                      className="min-h-[38px] px-3 rounded-xl bg-[#171A17] border border-white/[0.08] text-xs font-medium text-[#B6F28B] hover:bg-[#1F241F] flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{isEditing ? 'Done Editing' : 'Edit Portions'}</span>
                    </button>
                  </div>

                  {/* Items Breakdown */}
                  <div className="space-y-2.5">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className="bg-[#171A17] border border-white/[0.08] rounded-2xl p-3.5"
                      >
                        {isEditing ? (
                          <div className="space-y-3">
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={item.name}
                                onChange={(e) =>
                                  handleItemFieldChange(
                                    item.id,
                                    'name',
                                    e.target.value
                                  )
                                }
                                aria-label="Food item name"
                                className="flex-1 bg-[#101210] border border-white/[0.1] rounded-xl px-3 py-2 text-sm font-medium text-[#F4F6F3] focus:outline-none focus:border-[#B6F28B]"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(item.id)}
                                aria-label={`Remove ${item.name}`}
                                className="min-h-[40px] min-w-[40px] rounded-xl bg-red-500/10 text-red-400 hover:bg-red-500/20 flex items-center justify-center"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>

                            <div className="grid grid-cols-5 gap-2">
                              <div>
                                <label className="text-[11px] text-[#A0A89E]">
                                  Grams
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  value={item.grams}
                                  onChange={(e) =>
                                    handleGramsChange(item.id, e.target.value)
                                  }
                                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-lg px-2 py-1.5 text-xs font-mono text-[#F4F6F3] tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#A0A89E]">
                                  kcal
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={item.calories}
                                  onChange={(e) =>
                                    handleItemFieldChange(
                                      item.id,
                                      'calories',
                                      e.target.value
                                    )
                                  }
                                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-lg px-2 py-1.5 text-xs font-mono text-[#B6F28B] tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#A0A89E]">
                                  Prot (g)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="0.5"
                                  value={item.protein}
                                  onChange={(e) =>
                                    handleItemFieldChange(
                                      item.id,
                                      'protein',
                                      e.target.value
                                    )
                                  }
                                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-lg px-2 py-1.5 text-xs font-mono text-[#F4F6F3] tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#A0A89E]">
                                  Carb (g)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="0.5"
                                  value={item.carbs}
                                  onChange={(e) =>
                                    handleItemFieldChange(
                                      item.id,
                                      'carbs',
                                      e.target.value
                                    )
                                  }
                                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-lg px-2 py-1.5 text-xs font-mono text-[#F4F6F3] tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-[#A0A89E]">
                                  Fat (g)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="0.5"
                                  value={item.fats}
                                  onChange={(e) =>
                                    handleItemFieldChange(
                                      item.id,
                                      'fats',
                                      e.target.value
                                    )
                                  }
                                  className="mt-1 w-full bg-[#101210] border border-white/[0.1] rounded-lg px-2 py-1.5 text-xs font-mono text-[#F4F6F3] tabular-nums"
                                />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[#F4F6F3] truncate">
                                {item.name}
                              </div>
                              <div className="text-xs text-[#A0A89E] font-mono tabular-nums mt-0.5">
                                {item.grams}g · P {item.protein}g · C{' '}
                                {item.carbs}g · F {item.fats}g
                              </div>
                            </div>
                            <div className="text-sm font-mono font-semibold text-[#B6F28B] tabular-nums shrink-0">
                              {item.calories} kcal
                            </div>
                          </div>
                        )}
                      </div>
                    ))}

                    {isEditing && (
                      <button
                        type="button"
                        onClick={handleAddEmptyItem}
                        className="w-full min-h-[44px] rounded-2xl border border-dashed border-white/20 text-xs font-medium text-[#A0A89E] hover:text-[#B6F28B] hover:border-[#B6F28B]/50 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add Missing Food Item</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer Actions in Result Mode */}
        {mode === 'result' && items.length > 0 && (
          <div className="p-4 border-t border-white/[0.08] bg-[#101210] flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMode('picker')}
              className="min-h-[48px] px-4 rounded-2xl bg-[#171A17] border border-white/[0.08] text-xs font-medium text-[#F4F6F3] hover:bg-[#1F241F] flex items-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Rescan</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveToDiary}
              className="flex-1 min-h-[48px] px-5 rounded-2xl bg-[#B6F28B] text-[#101210] text-sm font-semibold hover:brightness-105 disabled:opacity-60 flex items-center justify-center gap-2 transition-all"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>
                {saving
                  ? 'Adding...'
                  : `Add to Diary (${totals.totalCalories} kcal)`}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
