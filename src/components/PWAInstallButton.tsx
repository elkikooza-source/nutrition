import React, { useState } from 'react';
import {
  Download,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Automatically hide once installed and launched from Home Screen
  if (isInstalled) {
    return null;
  }

  // Only show compact button when installable (Android/Desktop) or on iOS
  if (!isInstallable && !isIOS && variant === 'compact') {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowIOSGuide(true);
  };

  return (
    <>
      {variant === 'card' ? (
        <section className="bg-[#171A17] border border-white/[0.08] rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#B6F28B]/15 border border-[#B6F28B]/25 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-[#B6F28B]" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#F4F6F3]">
                Use as an iPhone / Mobile App
              </h3>
              <p className="text-xs text-[#A0A89E] mt-0.5">
                {isIOS
                  ? 'Add Kiko AI to your iPhone Home Screen for full-screen app mode with your saved account.'
                  : 'Install Kiko AI directly to your home screen for quick full-screen launch.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClick}
            className="min-h-[42px] px-4 rounded-xl bg-[#B6F28B] text-[#101210] text-xs font-semibold hover:brightness-105 flex items-center justify-center gap-1.5 shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>{isIOS ? 'Add to iPhone' : 'Install App'}</span>
          </button>
        </section>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[40px] px-3 rounded-xl bg-[#1F241F] border border-[#B6F28B]/30 text-xs font-medium text-[#B6F28B] hover:bg-[#B6F28B]/10 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isIOS ? 'Add App' : 'Install'}</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm bg-[#171A17] border border-white/[0.1] rounded-3xl p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#F4F6F3]">
                  Add to iPhone Home Screen
                </h3>
                <p className="text-xs text-[#A0A89E] mt-1">
                  Launch Kiko AI like a native iOS app without browser bars.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close guide"
                className="w-8 h-8 rounded-full bg-white/[0.06] text-[#A0A89E] hover:text-[#F4F6F3] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-[#F4F6F3]">
              <li className="flex items-start gap-3 bg-[#101210] border border-white/[0.06] rounded-2xl p-3.5">
                <span className="w-6 h-6 rounded-full bg-[#B6F28B] text-[#101210] text-xs font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div className="text-xs leading-relaxed text-[#D2D8D0]">
                  Open this site in <strong className="text-[#F4F6F3]">Safari</strong> on your iPhone (or tap the Share menu in Chrome/Brave on iOS 16.4+).
                </div>
              </li>

              <li className="flex items-start gap-3 bg-[#101210] border border-white/[0.06] rounded-2xl p-3.5">
                <span className="w-6 h-6 rounded-full bg-[#B6F28B] text-[#101210] text-xs font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div className="text-xs leading-relaxed text-[#D2D8D0] flex items-center flex-wrap gap-1">
                  <span>Tap the</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 text-[#F4F6F3] font-medium">
                    <Share className="w-3.5 h-3.5 text-[#7DD3FC]" /> Share
                  </span>
                  <span>button at the bottom of your screen.</span>
                </div>
              </li>

              <li className="flex items-start gap-3 bg-[#101210] border border-white/[0.06] rounded-2xl p-3.5">
                <span className="w-6 h-6 rounded-full bg-[#B6F28B] text-[#101210] text-xs font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <div className="text-xs leading-relaxed text-[#D2D8D0] flex items-center flex-wrap gap-1">
                  <span>Scroll down and tap</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 text-[#F4F6F3] font-medium">
                    <PlusSquare className="w-3.5 h-3.5 text-[#B6F28B]" /> Add to Home Screen
                  </span>
                  <span>then tap <strong className="text-[#F4F6F3]">Add</strong>.</span>
                </div>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[46px] rounded-2xl bg-[#B6F28B] text-[#101210] text-sm font-semibold hover:brightness-105"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-4 left-4 right-4 sm:right-auto z-50 flex items-center justify-center sm:justify-start gap-2 rounded-2xl bg-amber-500/95 px-3.5 py-2 text-xs font-semibold text-[#101210] shadow-xl">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline — Cached view active. Reconnect to sync changes.</span>
    </div>
  );
};
