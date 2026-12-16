import React, { useState } from 'react';
import { motion } from 'motion/react';
import { X, Copy, Check } from 'lucide-react';
import rootGradleRaw from '../../android-app/build.gradle.kts?raw';
import settingsGradleRaw from '../../android-app/settings.gradle.kts?raw';
import gradlePropsRaw from '../../android-app/gradle.properties?raw';
import appGradleRaw from '../../android-app/app/build.gradle.kts?raw';
import proguardRaw from '../../android-app/app/proguard-rules.pro?raw';
import manifestRaw from '../../android-app/app/src/main/AndroidManifest.xml?raw';
import colorKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/ui/theme/Color.kt?raw';
import themeKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/ui/theme/Theme.kt?raw';
import modelsKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/model/Models.kt?raw';
import ammKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/domain/AmmEngine.kt?raw';
import repoKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/data/LocalRepository.kt?raw';
import vmKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/viewmodel/BlochenViewModel.kt?raw';
import animKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/ui/components/AnimationsAndNav.kt?raw';
import exploreKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/ui/screens/ExploreScreen.kt?raw';
import marketsKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/ui/screens/MarketsScreen.kt?raw';
import createKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/ui/screens/CreateMissionSheet.kt?raw';
import depositKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/ui/screens/DepositSheet.kt?raw';
import profileKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/ui/screens/ProfileScreen.kt?raw';
import mainKtRaw from '../../android-app/app/src/main/java/ao/blochenmissao/app/MainActivity.kt?raw';

interface AndroidCodeModalProps {
  onClose: () => void;
}

const ANDROID_FILES = [
  { path: 'app/build.gradle.kts', code: appGradleRaw },
  { path: 'build.gradle.kts', code: rootGradleRaw },
  { path: 'settings.gradle.kts', code: settingsGradleRaw },
  { path: 'gradle.properties', code: gradlePropsRaw },
  { path: 'app/proguard-rules.pro', code: proguardRaw },
  { path: 'app/src/main/AndroidManifest.xml', code: manifestRaw },
  { path: 'ui/theme/Color.kt', code: colorKtRaw },
  { path: 'ui/theme/Theme.kt', code: themeKtRaw },
  { path: 'model/Models.kt', code: modelsKtRaw },
  { path: 'domain/AmmEngine.kt', code: ammKtRaw },
  { path: 'data/LocalRepository.kt', code: repoKtRaw },
  { path: 'viewmodel/BlochenViewModel.kt', code: vmKtRaw },
  { path: 'ui/components/AnimationsAndNav.kt', code: animKtRaw },
  { path: 'ui/screens/ExploreScreen.kt', code: exploreKtRaw },
  { path: 'ui/screens/MarketsScreen.kt', code: marketsKtRaw },
  { path: 'ui/screens/CreateMissionSheet.kt', code: createKtRaw },
  { path: 'ui/screens/DepositSheet.kt', code: depositKtRaw },
  { path: 'ui/screens/ProfileScreen.kt', code: profileKtRaw },
  { path: 'MainActivity.kt', code: mainKtRaw },
];

export const AndroidCodeModal: React.FC<AndroidCodeModalProps> = ({ onClose }) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  const activeFile = ANDROID_FILES[selectedIndex];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6"
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl h-[86vh] rounded-2xl market-card flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-market-border flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
              Projeto Android Studio — Kotlin + Jetpack Compose + Material 3
            </h2>
            <p className="text-xs text-market-text-muted">
              Ficheiros também disponíveis na pasta /android-app do workspace
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-market-bg border border-market-border text-market-text-muted hover:text-white transition-colors"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          <div className="md:w-64 border-b md:border-b-0 md:border-r border-market-border overflow-x-auto md:overflow-y-auto flex md:flex-col p-2 gap-1 shrink-0 bg-market-bg">
            {ANDROID_FILES.map((file, idx) => (
              <button
                key={file.path}
                type="button"
                onClick={() => {
                  setSelectedIndex(idx);
                  setCopied(false);
                }}
                className={`px-3 py-2 rounded-lg text-left text-xs font-mono-kz whitespace-nowrap transition-colors ${
                  idx === selectedIndex
                    ? 'bg-market-green/10 text-market-green border border-market-green/30'
                    : 'text-market-text-muted hover:text-white hover:bg-market-card-lighter'
                }`}
              >
                {file.path}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 flex flex-col bg-market-bg">
            <div className="px-4 py-2.5 border-b border-market-border flex items-center justify-between">
              <span className="font-mono-kz text-xs text-market-text-main">{activeFile.path}</span>
              <button
                type="button"
                onClick={handleCopy}
                className="h-8 px-3 rounded-lg bg-market-card border border-market-border hover:bg-market-card-lighter text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-market-green" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copied ? 'Copiado' : 'Copiar Código'}</span>
              </button>
            </div>
            <pre className="flex-1 overflow-auto p-4 text-xs font-mono-kz text-market-text-main leading-relaxed">
              <code>{activeFile.code}</code>
            </pre>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
