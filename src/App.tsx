import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { Step1AnswerKey } from './components/Step1AnswerKey';
import { Step2StudentUpload } from './components/Step2StudentUpload';
import { Step3Grading } from './components/Step3Grading';
import { Step4And5Review } from './components/Step4And5Review';
import { Step6ResultsExport } from './components/Step6ResultsExport';
import { StepperHeader } from './components/StepperHeader';
import { signOutAccount, subscribeToAuth, syncTeacherProfile } from './firebase';
import {
  ExamMeta,
  GradingScaleConfig,
  KeyQuestion,
  SessionData,
  StudentGroup,
  StudentResult,
  UploadedPage,
  WizardStep,
} from './types/assessment';
import { DEFAULT_GRADING_SCALE, createDefaultAnswerKey } from './utils/scoring';

const STORAGE_KEY_PREFIX = 'summativ_yoxla_session_v1';

function createInitialMeta(): ExamMeta {
  return {
    fenn: '',
    sinif: '',
    nov: 'KSQ',
    tarix: new Date().toISOString().slice(0, 10),
  };
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [currentStep, setCurrentStep] = useState<WizardStep>(1);
  const [examMeta, setExamMeta] = useState<ExamMeta>(createInitialMeta);
  const [answerKey, setAnswerKey] = useState<KeyQuestion[]>(() => createDefaultAnswerKey(16));
  const [keyConfirmed, setKeyConfirmed] = useState<boolean>(false);
  const [keyValidationOverride, setKeyValidationOverride] = useState<boolean>(false);
  const [pages, setPages] = useState<UploadedPage[]>([]);
  const [studentGroups, setStudentGroups] = useState<StudentGroup[]>([]);
  const [results, setResults] = useState<Record<string, StudentResult>>({});
  const [gradingScale, setGradingScale] = useState<GradingScaleConfig>(DEFAULT_GRADING_SCALE);

  const [banner, setBanner] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);

  const sessionFileInputRef = useRef<HTMLInputElement>(null);

  // Subscribe to Firebase Auth state and sync teacher registration in Firestore
  useEffect(() => {
    const unsubscribe = subscribeToAuth(async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        try {
          const { isNewRegistration } = await syncTeacherProfile(nextUser);
          if (isNewRegistration) {
            setBanner({
              type: 'info',
              text: `Qeydiyyat tamamlandı! Xoş gəlmisiniz, ${nextUser.displayName || nextUser.email || 'Müəllim'}.`,
            });
          }
        } catch (err) {
          setBanner({
            type: 'error',
            text:
              err instanceof Error
                ? `Profil məlumatı sinxronizasiya olunarkən xəta baş verdi: ${err.message}`
                : 'Profil sinxronizasiyasında xəta baş verdi.',
          });
        }
      }
    });
    return () => unsubscribe();
  }, []);

  const storageKey = user ? `${STORAGE_KEY_PREFIX}_${user.uid}` : STORAGE_KEY_PREFIX;

  // Restore saved browser session for the active user
  useEffect(() => {
    if (!user) return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as SessionData;
      if (parsed && parsed.version === 1) {
        setCurrentStep(parsed.currentStep || 1);
        setExamMeta(parsed.examMeta || createInitialMeta());
        setAnswerKey(parsed.answerKey || createDefaultAnswerKey(16));
        setKeyConfirmed(Boolean(parsed.keyConfirmed));
        setKeyValidationOverride(Boolean(parsed.keyValidationOverride));
        setPages(parsed.pages || []);
        setStudentGroups(parsed.studentGroups || []);
        setResults(parsed.results || {});
        setGradingScale(parsed.gradingScale || DEFAULT_GRADING_SCALE);
      }
    } catch {
      // Ignore corrupted local draft
    }
  }, [user, storageKey]);

  // Auto-save browser-local session (no server storage)
  useEffect(() => {
    if (!user) return;
    try {
      const payload: SessionData = {
        version: 1,
        savedAt: new Date().toISOString(),
        currentStep,
        examMeta,
        answerKey,
        keyConfirmed,
        keyValidationOverride,
        pages,
        studentGroups,
        results,
        gradingScale,
      };
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignore quota exceeded on large image batches; user can still export JSON file
    }
  }, [
    user,
    storageKey,
    currentStep,
    examMeta,
    answerKey,
    keyConfirmed,
    keyValidationOverride,
    pages,
    studentGroups,
    results,
    gradingScale,
  ]);

  const maxReachedStep: WizardStep = useMemo(() => {
    if (!keyConfirmed) return 1;
    const hasGraded = Object.values(results).some((r) => r.gradingState === 'done');
    if (hasGraded) return 5;
    const hasReadyStudents = studentGroups.some((g) => g.pageIds.length > 0);
    if (hasReadyStudents) return 3;
    return 2;
  }, [keyConfirmed, studentGroups, results]);

  const handleUpdateResult = (studentId: string, nextResult: StudentResult) => {
    setResults((prev) => ({ ...prev, [studentId]: nextResult }));
  };

  const handleSaveSessionJson = () => {
    const session: SessionData = {
      version: 1,
      savedAt: new Date().toISOString(),
      currentStep,
      examMeta,
      answerKey,
      keyConfirmed,
      keyValidationOverride,
      pages,
      studentGroups,
      results,
      gradingScale,
    };
    const blob = new Blob([JSON.stringify(session, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const label = `${examMeta.sinif || 'Sinif'}_${examMeta.nov}_${examMeta.tarix}`.replace(
      /\s+/g,
      '_'
    );
    a.href = url;
    a.download = `Summativ_Yoxla_Sessiya_${label}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBanner({ type: 'info', text: 'Sessiya JSON faylı kimi kompüterinizə yükləndi.' });
  };

  const handleLoadSessionJson = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const text = await files[0].text();
      const parsed = JSON.parse(text) as SessionData;
      if (!parsed || !Array.isArray(parsed.answerKey)) {
        throw new Error('Fayl düzgün Summativ Yoxla sessiya formatında deyil.');
      }
      setExamMeta(parsed.examMeta || createInitialMeta());
      setAnswerKey(parsed.answerKey);
      setKeyConfirmed(Boolean(parsed.keyConfirmed));
      setKeyValidationOverride(Boolean(parsed.keyValidationOverride));
      setPages(parsed.pages || []);
      setStudentGroups(parsed.studentGroups || []);
      setResults(parsed.results || {});
      setGradingScale(parsed.gradingScale || DEFAULT_GRADING_SCALE);
      setCurrentStep(parsed.currentStep || 1);
      setBanner({ type: 'info', text: 'Sessiya uğurla bərpa edildi.' });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'JSON sessiya faylı oxuna bilmədi.',
      });
    } finally {
      if (sessionFileInputRef.current) sessionFileInputRef.current.value = '';
    }
  };

  const handleConfirmReset = () => {
    setCurrentStep(1);
    setExamMeta(createInitialMeta());
    setAnswerKey(createDefaultAnswerKey(16));
    setKeyConfirmed(false);
    setKeyValidationOverride(false);
    setPages([]);
    setStudentGroups([]);
    setResults({});
    setGradingScale(DEFAULT_GRADING_SCALE);
    localStorage.removeItem(storageKey);
    setShowResetModal(false);
    setBanner({ type: 'info', text: 'Yeni summativ yoxlama sessiyası başladıldı.' });
  };

  const handleSignOut = async () => {
    try {
      await signOutAccount();
      setBanner(null);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Hesabdan çıxış zamanı xəta baş verdi.',
      });
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
        <p className="text-sm font-medium">Hesab yoxlanılır...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <input
        ref={sessionFileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => handleLoadSessionJson(e.target.files)}
      />

      <StepperHeader
        currentStep={currentStep}
        maxReachedStep={maxReachedStep}
        onSelectStep={setCurrentStep}
        onSaveSession={handleSaveSessionJson}
        onLoadSessionClick={() => sessionFileInputRef.current?.click()}
        onResetSession={() => setShowResetModal(true)}
        teacherName={user.displayName || 'Müəllim'}
        teacherEmail={user.email || ''}
        teacherPhoto={user.photoURL || undefined}
        onSignOut={handleSignOut}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        {banner && (
          <div
            className={`mb-5 px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-sm ${
              banner.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-blue-50 border-blue-200 text-blue-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="p-1 rounded hover:bg-black/5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {currentStep === 1 && (
          <Step1AnswerKey
            examMeta={examMeta}
            onChangeMeta={setExamMeta}
            answerKey={answerKey}
            onChangeAnswerKey={setAnswerKey}
            keyConfirmed={keyConfirmed}
            onConfirmKey={setKeyConfirmed}
            validationOverride={keyValidationOverride}
            onChangeValidationOverride={setKeyValidationOverride}
            onNextStep={() => setCurrentStep(2)}
          />
        )}

        {currentStep === 2 && (
          <Step2StudentUpload
            examMeta={examMeta}
            pages={pages}
            onChangePages={setPages}
            studentGroups={studentGroups}
            onChangeGroups={(nextGroups) => {
              setStudentGroups(nextGroups);
              // Keep existing result names/classes synced if edited in Step 2
              setResults((prev) => {
                const copy = { ...prev };
                for (const g of nextGroups) {
                  if (copy[g.id]) {
                    copy[g.id] = {
                      ...copy[g.id],
                      sagird: g.sagird,
                      sinif: g.sinif || examMeta.sinif,
                    };
                  }
                }
                return copy;
              });
            }}
            onPrevStep={() => setCurrentStep(1)}
            onNextStep={() => setCurrentStep(3)}
          />
        )}

        {currentStep === 3 && (
          <Step3Grading
            examMeta={examMeta}
            answerKey={answerKey}
            pages={pages}
            studentGroups={studentGroups}
            results={results}
            onUpdateResult={handleUpdateResult}
            gradingScale={gradingScale}
            onPrevStep={() => setCurrentStep(2)}
            onNextStep={() => setCurrentStep(4)}
          />
        )}

        {currentStep === 4 && (
          <Step4And5Review
            answerKey={answerKey}
            pages={pages}
            studentGroups={studentGroups}
            results={results}
            onUpdateResult={handleUpdateResult}
            gradingScale={gradingScale}
            onChangeScale={setGradingScale}
            onPrevStep={() => setCurrentStep(3)}
            onNextStep={() => setCurrentStep(5)}
          />
        )}

        {currentStep === 5 && (
          <Step6ResultsExport
            examMeta={examMeta}
            answerKey={answerKey}
            pages={pages}
            studentGroups={studentGroups}
            results={results}
            gradingScale={gradingScale}
            onPrevStep={() => setCurrentStep(4)}
          />
        )}
      </main>

      {/* Reset Confirmation Modal */}
      {showResetModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowResetModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-slate-900">
              Yeni yoxlama sessiyası başlatsın?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Hazırkı cavab açarı, yüklənmiş şagird işləri və yoxlama nəticələri təmizlənəcək. Əgər lazım ola bilərsə, əvvəlcə "Sessiyanı saxla" düyməsi ilə JSON faylını yükləyin.
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Ləğv et
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                Təmizlə və yenidən başla
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
