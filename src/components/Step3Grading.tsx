import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Play,
  RefreshCw,
} from 'lucide-react';
import {
  ExamMeta,
  GradingScaleConfig,
  KeyQuestion,
  StudentGroup,
  StudentResult,
  UploadedPage,
} from '../types/assessment';
import { dataUrlToInlinePayload } from '../utils/fileProcessing';
import { calculateStudentMetrics, normalizeGradedQuestions } from '../utils/scoring';

interface Step3GradingProps {
  examMeta: ExamMeta;
  answerKey: KeyQuestion[];
  pages: UploadedPage[];
  studentGroups: StudentGroup[];
  results: Record<string, StudentResult>;
  onUpdateResult: (studentId: string, result: StudentResult) => void;
  gradingScale: GradingScaleConfig;
  onPrevStep: () => void;
  onNextStep: () => void;
}

export const Step3Grading: React.FC<Step3GradingProps> = ({
  examMeta,
  answerKey,
  pages,
  studentGroups,
  results,
  onUpdateResult,
  gradingScale,
  onPrevStep,
  onNextStep,
}) => {
  const [isRunningBatch, setIsRunningBatch] = useState(false);
  const abortRef = useRef(false);

  const validGroups = useMemo(
    () => studentGroups.filter((g) => g.pageIds.length > 0),
    [studentGroups]
  );

  const stats = useMemo(() => {
    let done = 0;
    let error = 0;
    let grading = 0;
    for (const g of validGroups) {
      const r = results[g.id];
      if (r?.gradingState === 'done') done++;
      else if (r?.gradingState === 'error') error++;
      else if (r?.gradingState === 'grading') grading++;
    }
    return { total: validGroups.length, done, error, grading };
  }, [validGroups, results]);

  const gradeSingleStudent = async (group: StudentGroup) => {
    const studentPages = group.pageIds
      .map((id) => pages.find((p) => p.id === id))
      .filter((p): p is UploadedPage => Boolean(p));

    if (studentPages.length === 0) {
      onUpdateResult(group.id, {
        studentId: group.id,
        sagird: group.sagird,
        sinif: group.sinif || examMeta.sinif,
        fenn: examMeta.fenn,
        rey: '',
        suallar: [],
        gradingState: 'error',
        errorMessage: 'Şagird üçün səhifə tapılmadı.',
        confirmed: false,
      });
      return;
    }

    onUpdateResult(group.id, {
      studentId: group.id,
      sagird: group.sagird,
      sinif: group.sinif || examMeta.sinif,
      fenn: examMeta.fenn,
      rey: results[group.id]?.rey || '',
      suallar: results[group.id]?.suallar || [],
      gradingState: 'grading',
      confirmed: false,
    });

    try {
      const payloadPages = studentPages.map((p, idx) => {
        const inline = dataUrlToInlinePayload(p.dataUrl);
        return {
          pageNumber: idx + 1,
          mimeType: inline.mimeType,
          data: inline.data,
        };
      });

      const resp = await fetch('/api/grade-student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sagird: group.sagird,
          sinif: group.sinif || examMeta.sinif,
          fenn: examMeta.fenn,
          answerKey: answerKey.map((q) => ({
            no: q.no,
            tip: q.tip,
            max: q.max,
            duzgun_cavab: q.duzgun_cavab,
            meyarlar: q.meyarlar.map((m) => ({ tesvir: m.tesvir, bal: m.bal })),
          })),
          pages: payloadPages,
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Yoxlama zamanı xəta baş verdi.');
      }

      const normalizedSuallar = normalizeGradedQuestions(
        data.suallar,
        answerKey,
        studentPages.length
      );

      onUpdateResult(group.id, {
        studentId: group.id,
        sagird: group.sagird || String(data.sagird || 'Şagird'),
        sinif: group.sinif || String(data.sinif || examMeta.sinif || ''),
        fenn: examMeta.fenn || String(data.fenn || ''),
        rey: String(data.rey || ''),
        suallar: normalizedSuallar,
        gradingState: 'done',
        confirmed: false,
      });
    } catch (err) {
      onUpdateResult(group.id, {
        studentId: group.id,
        sagird: group.sagird,
        sinif: group.sinif || examMeta.sinif,
        fenn: examMeta.fenn,
        rey: '',
        suallar: [],
        gradingState: 'error',
        errorMessage: err instanceof Error ? err.message : 'Naməlum xəta.',
        confirmed: false,
      });
    }
  };

  const handleGradeAllPending = async (forceAll = false) => {
    abortRef.current = false;
    setIsRunningBatch(true);

    for (const group of validGroups) {
      if (abortRef.current) break;
      const current = results[group.id];
      if (!forceAll && current?.gradingState === 'done') continue;
      await gradeSingleStudent(group);
    }

    setIsRunningBatch(false);
  };

  const progressPct = stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Control & Progress Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Addım 3: Süni intellektlə yoxlama
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Hər şagirdin işi təsdiqlənmiş açar və meyarlar əsasında ayrıca sorğu ilə yoxlanılır. Xəta olarsa həmin şagird üçün təkrar cəhd edə bilərsiniz.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={isRunningBatch || validGroups.length === 0}
              onClick={() => handleGradeAllPending(false)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isRunningBatch ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span>
                {isRunningBatch
                  ? 'Yoxlanılır...'
                  : stats.done > 0 && stats.done < stats.total
                  ? 'Qalanları yoxla'
                  : 'Yoxlamanı başlat'}
              </span>
            </button>

            {stats.done > 0 && !isRunningBatch && (
              <button
                type="button"
                onClick={() => handleGradeAllPending(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Hamısını yenidən yoxla</span>
              </button>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-6">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 mb-2">
            <span>
              İrəliləyiş: <strong className="font-mono-tabular text-slate-900">{stats.done} / {stats.total}</strong> şagird yoxlanıldı
              {stats.error > 0 ? ` · ${stats.error} xəta` : ''}
            </span>
            <span className="font-mono-tabular font-semibold text-slate-900">{progressPct}%</span>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-700 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Per-student status list */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="divide-y divide-slate-200">
          {validGroups.map((group, idx) => {
            const res = results[group.id];
            const state = res?.gradingState || 'idle';
            const metrics =
              state === 'done' && res ? calculateStudentMetrics(res, gradingScale) : null;

            return (
              <div
                key={group.id}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <span className="text-xs font-mono-tabular font-semibold text-slate-400 w-6 shrink-0">
                    {idx + 1}.
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {group.sagird}
                      {group.sinif ? (
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          {group.sinif}
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {group.pageIds.length} səhifə
                      {state === 'done' && metrics && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-mono-tabular font-semibold text-slate-800">
                            {metrics.cemBal} / {metrics.maxBal} bal ({metrics.faiz}%)
                          </span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-semibold text-blue-800">
                            Qiymət: {metrics.qiymet}
                          </span>
                          {metrics.isIlkin && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span className="font-semibold text-amber-700">
                                İLKİN (oxunmayan var)
                              </span>
                            </>
                          )}
                        </>
                      )}
                    </div>
                    {state === 'error' && res?.errorMessage && (
                      <p className="text-xs text-red-700 mt-1">{res.errorMessage}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {state === 'idle' && (
                    <span className="text-xs font-medium text-slate-500">Gözləyir</span>
                  )}
                  {state === 'grading' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Yoxlanır...</span>
                    </span>
                  )}
                  {state === 'done' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Yoxlandı</span>
                    </span>
                  )}
                  {state === 'error' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                      <AlertTriangle className="w-4 h-4" />
                      <span>Xəta</span>
                    </span>
                  )}

                  {!isRunningBatch && (
                    <button
                      type="button"
                      onClick={() => gradeSingleStudent(group)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        state === 'error'
                          ? 'text-white bg-red-600 hover:bg-red-700'
                          : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        {state === 'error'
                          ? 'Təkrar cəhd et'
                          : state === 'done'
                          ? 'Yenidən yoxla'
                          : 'Yoxla'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer Nav */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          disabled={isRunningBatch}
          onClick={onPrevStep}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Şagird qruplaşdırmasına qayıt</span>
        </button>

        <button
          type="button"
          disabled={stats.done === 0 || isRunningBatch}
          onClick={onNextStep}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Müəllim yoxlamasına keç ({stats.done} şagird)</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
