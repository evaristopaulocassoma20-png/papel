import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  message: string;
  variant: 'success' | 'error' | 'info';
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({ toast, onDismiss }) => {
  return (
    <div className="fixed bottom-6 right-6 z-[110] flex flex-col gap-2 max-w-sm pointer-events-none">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.2 }}
            className={`pointer-events-auto px-4 py-3 rounded-xl shadow-xl font-semibold text-sm flex items-center gap-2.5 border ${
              toast.variant === 'success'
                ? 'bg-market-green text-market-bg border-market-green'
                : toast.variant === 'error'
                ? 'bg-market-red text-white border-market-red'
                : 'bg-market-card text-white border-market-border'
            }`}
            role="status"
            aria-live="polite"
          >
            {toast.variant === 'success' && (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            {toast.variant === 'error' && (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            {toast.variant === 'info' && (
              <Info className="w-4 h-4 text-market-green shrink-0" />
            )}
            <p className="text-xs sm:text-sm font-semibold flex-1 leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={onDismiss}
              className="p-1 opacity-75 hover:opacity-100 rounded-lg"
              aria-label="Fechar notificação"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
