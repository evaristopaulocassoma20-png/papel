import React, { useState } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';

interface AuthModalProps {
  onClose: () => void;
  onLogin: (name: string, email: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ onClose, onLogin }) => {
  const [name, setName] = useState('Evaristo Cassoma');
  const [email, setEmail] = useState('evaristo.cassoma@gmail.com');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    onLogin(name.trim(), email.trim());
    onClose();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <motion.form
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl market-card p-5 sm:p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white tracking-tight">Entrar com Google</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-market-bg border border-market-border text-market-text-muted hover:text-white transition-colors"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-market-text-muted leading-relaxed">
          Autenticação local rápida para criar missões, gerir provas e negociar cotas nos mercados
          preditivos.
        </p>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-market-text-muted mb-1">
              Nome Completo
            </label>
            <input
              required
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="market-input h-11"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-market-text-muted mb-1">
              Email Google
            </label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="market-input h-11"
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full h-12 rounded-xl market-button-primary text-sm flex items-center justify-center gap-2"
        >
          <span>Continuar com Google</span>
        </button>
      </motion.form>
    </motion.div>
  );
};
