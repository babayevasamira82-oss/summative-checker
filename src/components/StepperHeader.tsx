import React from 'react';
import { Download, FolderOpen, LogOut, RotateCcw, ShieldCheck } from 'lucide-react';
import { WizardStep } from '../types/assessment';

interface StepperHeaderProps {
  currentStep: WizardStep;
  maxReachedStep: WizardStep;
  onSelectStep: (step: WizardStep) => void;
  onSaveSession: () => void;
  onLoadSessionClick: () => void;
  onResetSession: () => void;
  teacherName: string;
  teacherEmail: string;
  teacherPhoto?: string;
  onSignOut: () => void;
}

const STEPS: { id: WizardStep; shortLabel: string; fullLabel: string }[] = [
  { id: 1, shortLabel: '1. Cavab açarı', fullLabel: '1. Cavab açarı və meyarlar' },
  { id: 2, shortLabel: '2. Şagird işləri', fullLabel: '2. Şagird işlərini yüklə' },
  { id: 3, shortLabel: '3. Yoxlama', fullLabel: '3. Süni intellekt yoxlaması' },
  { id: 4, shortLabel: '4. Müəllim baxışı', fullLabel: '4. Müəllim yoxlaması' },
  { id: 5, shortLabel: '5. Nəticə və ixrac', fullLabel: '5. Nəticələr və ixrac' },
];

export const StepperHeader: React.FC<StepperHeaderProps> = ({
  currentStep,
  maxReachedStep,
  onSelectStep,
  onSaveSession,
  onLoadSessionClick,
  onResetSession,
  teacherName,
  teacherEmail,
  teacherPhoto,
  onSignOut,
}) => {
  return (
    <div className="bg-white border-b border-slate-200">
      {/* Top Bar Contract: Zone 1 (Wordmark) — Zone 2 (Single-line Step Links) — Zone 3 (1 Primary Action) */}
      <header className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectStep(1);
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          Summativ Yoxla
        </a>

        <nav
          aria-label="Addımlar"
          className="hidden lg:flex items-center gap-6 text-sm font-medium"
        >
          {STEPS.map((step) => {
            const isActive = currentStep === step.id;
            const isAccessible = step.id <= maxReachedStep;
            return (
              <button
                key={step.id}
                type="button"
                disabled={!isAccessible}
                onClick={() => isAccessible && onSelectStep(step.id)}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors ${
                  isActive
                    ? 'border-blue-700 text-blue-800 font-semibold'
                    : isAccessible
                    ? 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300 cursor-pointer'
                    : 'border-transparent text-slate-300 cursor-not-allowed'
                }`}
              >
                {step.shortLabel}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onSaveSession}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Sessiyanı saxla</span>
          </button>
        </div>
      </header>

      {/* Mobile & Tablet Stepper */}
      <div className="lg:hidden border-t border-slate-100 px-4 py-2 overflow-x-auto">
        <div className="flex items-center gap-2 min-w-max">
          {STEPS.map((step) => {
            const isActive = currentStep === step.id;
            const isAccessible = step.id <= maxReachedStep;
            return (
              <button
                key={step.id}
                type="button"
                disabled={!isAccessible}
                onClick={() => isAccessible && onSelectStep(step.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'bg-blue-700 text-white'
                    : isAccessible
                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    : 'bg-slate-50 text-slate-300 cursor-not-allowed'
                }`}
              >
                {step.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Workspace Toolbar: Privacy notice + Account + JSON Load / Reset */}
      <div className="bg-slate-50 border-t border-slate-200/80">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              Məxfilik: Şagird adları və işləri yalnız brauzerdə qalır, heç bir serverdə saxlanılmır (yalnız süni intellekt yoxlama sorğusu istisnadır).
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-2 pr-2.5 border-r border-slate-200 text-slate-700">
              {teacherPhoto ? (
                <img
                  src={teacherPhoto}
                  alt={teacherName}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover border border-slate-200"
                />
              ) : null}
              <span className="font-medium text-slate-800 max-w-[140px] truncate">
                {teacherName}
              </span>
              {teacherEmail ? (
                <>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="hidden sm:inline text-slate-500 max-w-[160px] truncate">
                    {teacherEmail}
                  </span>
                </>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onLoadSessionClick}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>JSON sessiya yüklə</span>
            </button>
            <button
              type="button"
              onClick={onResetSession}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 bg-white border border-slate-200 rounded-md hover:border-red-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Yeni yoxlama</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-red-700 bg-white border border-slate-200 rounded-md hover:border-red-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Çıxış</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
