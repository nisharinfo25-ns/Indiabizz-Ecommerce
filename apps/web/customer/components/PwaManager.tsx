'use client';

import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);
  return null;
}

export function InstallAppButton({
  className = '',
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as { standalone?: boolean }).standalone);
    setIsStandalone(standalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
      setShowInstructions(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Hide Install App option when already running in standalone installed PWA mode
  if (isStandalone) return null;

  async function handleClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const res = await deferredPrompt.userChoice;
      if (res.outcome === 'accepted') setDeferredPrompt(null);
    } else {
      setShowInstructions(true);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          className ||
          'inline-flex items-center gap-2 rounded-lg border border-ibz-gold/50 bg-ibz-card px-3 py-1.5 text-xs font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>

      {showInstructions && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-2xl border border-ibz-border bg-ibz-card p-6 text-left">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-ibz-gold">
                <Smartphone className="h-5 w-5" />
                <h3 className="text-base font-bold text-white">Install INDIABIZZ App</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="rounded p-1 text-ibz-muted hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs text-ibz-muted">
              <p><strong className="text-white">Android (Chrome / Edge):</strong> Open browser menu (&vellip;) and tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
              <p><strong className="text-white">iPhone / iPad (Safari):</strong> Tap the <strong>Share</strong> icon and choose <strong>Add to Home Screen</strong>.</p>
              <p><strong className="text-white">Desktop (Chrome / Edge):</strong> Click the install icon in the right side of the address bar.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowInstructions(false)}
              className="mt-5 w-full rounded-lg bg-ibz-gold py-2 text-xs font-semibold text-black"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
