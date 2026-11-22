import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { CriterionItem, ExamMeta, KeyQuestion, QuestionType } from '../types/assessment';
import { createDefaultAnswerKey, validateAnswerKey } from '../utils/scoring';
import { dataUrlToInlinePayload, generateId, processUploadedFile } from '../utils/fileProcessing';

interface Step1AnswerKeyProps {
  examMeta: ExamMeta;
  onChangeMeta: (meta: ExamMeta) => void;
  answerKey: KeyQuestion[];
  onChangeAnswerKey: (key: KeyQuestion[]) => void;
  keyConfirmed: boolean;
  onConfirmKey: (confirmed: boolean) => void;
  validationOverride: boolean;
  onChangeValidationOverride: (override: boolean) => void;
  onNextStep: () => void;
}

export const Step1AnswerKey: React.FC<Step1AnswerKeyProps> = ({
  examMeta,
  onChangeMeta,
  answerKey,
  onChangeAnswerKey,
  keyConfirmed,
  onConfirmKey,
  validationOverride,
  onChangeValidationOverride,
  onNextStep,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractSuccessMsg, setExtractSuccessMsg] = useState<string | null>(null);
  const [showOverridePrompt, setShowOverridePrompt] = useState(false);

  const validation = useMemo(() => validateAnswerKey(answerKey), [answerKey]);

  const updateQuestion = (index: number, patch: Partial<KeyQuestion>) => {
    const next = answerKey.map((q, i) => (i === index ? { ...q, ...patch } : q));
    onChangeAnswerKey(next);
    onConfirmKey(false);
    onChangeValidationOverride(false);
  };

  const handleTypeChange = (index: number, tip: QuestionType) => {
    const current = answerKey[index];
    const nextMeyarlar: CriterionItem[] =
      tip === 'aciq' && current.meyarlar.length === 0
        ? [{ id: generateId('crit'), tesvir: 'Düzgün həll və əsaslandırma', bal: current.max }]
        : tip === 'qapali'
        ? []
        : current.meyarlar;
    updateQuestion(index, { tip, meyarlar: nextMeyarlar });
  };

  const addCriterion = (qIndex: number) => {
    const q = answerKey[qIndex];
    const nextMeyarlar = [
      ...q.meyarlar,
      { id: generateId('crit'), tesvir: '', bal: 1 },
    ];
    updateQuestion(qIndex, { meyarlar: nextMeyarlar });
  };

  const updateCriterion = (qIndex: number, cIndex: number, patch: Partial<CriterionItem>) => {
    const q = answerKey[qIndex];
    const nextMeyarlar = q.meyarlar.map((m, i) => (i === cIndex ? { ...m, ...patch } : m));
    updateQuestion(qIndex, { meyarlar: nextMeyarlar });
  };

  const removeCriterion = (qIndex: number, cIndex: number) => {
    const q = answerKey[qIndex];
    const nextMeyarlar = q.meyarlar.filter((_, i) => i !== cIndex);
    updateQuestion(qIndex, { meyarlar: nextMeyarlar });
  };

  const addQuestionRow = () => {
    const nextNo = answerKey.length + 1;
    onChangeAnswerKey([
      ...answerKey,
      {
        no: nextNo,
        tip: 'qapali',
        max: 5,
        duzgun_cavab: '',
        meyarlar: [],
      },
    ]);
    onConfirmKey(false);
    onChangeValidationOverride(false);
  };

  const removeQuestionRow = (index: number) => {
    const filtered = answerKey
      .filter((_, i) => i !== index)
      .map((q, idx) => ({ ...q, no: idx + 1 }));
    onChangeAnswerKey(filtered);
    onConfirmKey(false);
    onChangeValidationOverride(false);
  };

  const handleResetTemplate = () => {
    onChangeAnswerKey(createDefaultAnswerKey(16));
    onConfirmKey(false);
    onChangeValidationOverride(false);
    setExtractError(null);
    setExtractSuccessMsg(null);
  };

  const handleExtractFromFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setExtracting(true);
    setExtractError(null);
    setExtractSuccessMsg(null);

    try {
      const allImages: { mimeType: string; data: string }[] = [];
      for (const file of Array.from(files)) {
        const processed = await processUploadedFile(file);
        for (const p of processed) {
          allImages.push(dataUrlToInlinePayload(p.dataUrl));
        }
      }

      const resp = await fetch('/api/extract-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ images: allImages }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Cavab açarı oxunarkən xəta baş verdi.');
      }

      const rawSuallar = Array.isArray(data.suallar) ? data.suallar : [];
      if (rawSuallar.length === 0) {
        throw new Error('Şəkildən heç bir sual çıxarıla bilmədi. Zəhmət olmasa daha aydın şəkil yükləyin və ya əl ilə doldurun.');
      }

      const mapped: KeyQuestion[] = rawSuallar.map((q: Record<string, unknown>, idx: number) => {
        const tip: QuestionType = String(q.tip).toLowerCase() === 'aciq' ? 'aciq' : 'qapali';
        const rawMeyarlar = Array.isArray(q.meyarlar) ? q.meyarlar : [];
        return {
          no: Number(q.no) || idx + 1,
          tip,
          max: Number(q.max) || 0,
          duzgun_cavab: String(q.duzgun_cavab ?? ''),
          meyarlar:
            tip === 'aciq'
              ? rawMeyarlar.map((m: Record<string, unknown>) => ({
                  id: generateId('crit'),
                  tesvir: String(m.tesvir ?? ''),
                  bal: Number(m.bal) || 0,
                }))
              : [],
        };
      });

      onChangeAnswerKey(mapped);
      onConfirmKey(false);
      onChangeValidationOverride(false);

      if (data.fenn || data.sinif) {
        onChangeMeta({
          ...examMeta,
          fenn: data.fenn ? String(data.fenn) : examMeta.fenn,
          sinif: data.sinif ? String(data.sinif) : examMeta.sinif,
        });
      }

      setExtractSuccessMsg(
        `Gemini açardan ${mapped.length} sual oxudu. Zəhmət olmasa cədvəli yoxlayıb düzəliş edin və təsdiqləyin.`
      );
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Naməlum xəta baş verdi.');
    } finally {
      setExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmClick = () => {
    if (validation.hasBlockingIssues && !validationOverride) {
      setShowOverridePrompt(true);
      return;
    }
    onConfirmKey(true);
    setShowOverridePrompt(false);
  };

  return (
    <div className="space-y-6">
      {/* Page Title & Quick Upload */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Addım 1: Cavab açarı və meyarlar
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Cavab açarının fotosunu/PDF-ini yükləyib avtomatik oxudun və ya aşağıdakı cədvəli əl ilə doldurun.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              multiple
              className="hidden"
              onChange={(e) => handleExtractFromFiles(e.target.files)}
            />
            <button
              type="button"
              disabled={extracting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {extracting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileUp className="w-4 h-4" />
              )}
              <span>{extracting ? 'Açar oxunur...' : 'Foto / PDF açar yüklə'}</span>
            </button>
            <button
              type="button"
              onClick={handleResetTemplate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>16 suallı şablon</span>
            </button>
          </div>
        </div>

        {/* Exam Metadata */}
        <div className="mt-5 pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Fənn
            </label>
            <input
              type="text"
              value={examMeta.fenn}
              onChange={(e) => onChangeMeta({ ...examMeta, fenn: e.target.value })}
              placeholder="Məs: Riyaziyyat"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Sinif (5–11)
            </label>
            <input
              type="text"
              value={examMeta.sinif}
              onChange={(e) => onChangeMeta({ ...examMeta, sinif: e.target.value })}
              placeholder="Məs: 7a"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Summativ növü
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              {(['KSQ', 'BSQ'] as const).map((nov) => (
                <button
                  key={nov}
                  type="button"
                  onClick={() => onChangeMeta({ ...examMeta, nov })}
                  className={`py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    examMeta.nov === nov
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {nov}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Tarix
            </label>
            <input
              type="date"
              value={examMeta.tarix}
              onChange={(e) => onChangeMeta({ ...examMeta, tarix: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {extractError && (
          <div className="mt-4 p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-sm text-red-800">
            <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <span>{extractError}</span>
          </div>
        )}

        {extractSuccessMsg && (
          <div className="mt-4 p-3.5 bg-blue-50 border border-blue-200 rounded-lg flex items-start gap-2.5 text-sm text-blue-900">
            <CheckCircle2 className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
            <span>{extractSuccessMsg}</span>
          </div>
        )}
      </div>

      {/* Automatic Validation Summary */}
      <div
        className={`rounded-xl border p-4 sm:p-5 ${
          validation.hasBlockingIssues
            ? 'bg-red-50 border-red-300 text-red-900'
            : 'bg-white border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-slate-600 font-medium">Sualların sayı:</span>
              <span
                className={`font-mono-tabular font-bold text-base ${
                  validation.isQuestionCount16 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {answerKey.length} / 16
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-600 font-medium">Maksimum balların cəmi:</span>
              <span
                className={`font-mono-tabular font-bold text-base ${
                  validation.isTotal100 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {validation.totalMax} / 100
              </span>
            </div>
          </div>

          {!validation.hasBlockingIssues && (
            <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>16 sual və 100 bal tələbi ödənilib</span>
            </div>
          )}
        </div>

        {validation.hasBlockingIssues && (
          <div className="mt-3 pt-3 border-t border-red-200 space-y-2 text-sm">
            <div className="flex items-start gap-2 font-semibold text-red-800">
              <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
              <div>
                <p>Diqqət: Standart summativ strukturunda uyğunsuzluq aşkarlandı:</p>
                <ul className="list-disc list-inside font-normal mt-1 space-y-0.5">
                  {!validation.isQuestionCount16 && (
                    <li>Sualların sayı 16 olmalıdır (hazırda {answerKey.length} sualdır).</li>
                  )}
                  {!validation.isTotal100 && (
                    <li>Maksimum balların cəmi 100 olmalıdır (hazırda {validation.totalMax} baldır).</li>
                  )}
                </ul>
              </div>
            </div>

            {showOverridePrompt && (
              <div className="mt-3 p-3 bg-white border border-red-300 rounded-lg flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-medium text-slate-800">
                  Bu uyğunsuzluğa baxmayaraq davam etmək istəyirsiniz, yoxsa cədvəli düzəltmək istəyirsiniz?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowOverridePrompt(false);
                      tableRef.current?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="px-3.5 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    Düzəlt
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeValidationOverride(true);
                      onConfirmKey(true);
                      setShowOverridePrompt(false);
                    }}
                    className="px-3.5 py-1.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                  >
                    Yenə də təsdiqlə və davam et
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {(validation.missingAnswers.length > 0 || validation.criteriaMismatches.length > 0) && (
          <div className="mt-3 pt-3 border-t border-slate-200/80 text-xs text-amber-800 space-y-1">
            {validation.missingAnswers.length > 0 && (
              <p>
                Cavabı və ya meyarı boş olan suallar: {validation.missingAnswers.join(', ')}.
              </p>
            )}
            {validation.criteriaMismatches.map((m) => (
              <p key={m.no}>
                Sual {m.no}: Meyarların bal cəmi ({m.sum}) sualın maksimum balına ({m.max}) bərabər deyil.
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Editable Answer Key Table */}
      <div ref={tableRef} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">
            Suallar və qiymətləndirmə meyarları
          </h2>
          <button
            type="button"
            onClick={addQuestionRow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Sual əlavə et</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 w-20">Sual №</th>
                <th className="py-3 px-4 w-36">Tip</th>
                <th className="py-3 px-4 w-28">Max bal</th>
                <th className="py-3 px-4">Düzgün cavab (qapalı) və ya Meyarlar (açıq)</th>
                <th className="py-3 px-4 w-14 text-right">Sil</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {answerKey.map((q, qIdx) => {
                const critSum = q.meyarlar.reduce((s, m) => s + (Number(m.bal) || 0), 0);
                return (
                  <tr key={q.no} className="align-top hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-900">
                      {q.no}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={q.tip}
                        onChange={(e) => handleTypeChange(qIdx, e.target.value as QuestionType)}
                        className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="qapali">Qapalı</option>
                        <option value="aciq">Açıq</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={q.max}
                        onChange={(e) =>
                          updateQuestion(qIdx, { max: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-20 px-2.5 py-1.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </td>
                    <td className="py-3 px-4">
                      {q.tip === 'qapali' ? (
                        <input
                          type="text"
                          value={q.duzgun_cavab}
                          onChange={(e) => updateQuestion(qIdx, { duzgun_cavab: e.target.value })}
                          placeholder="Məs: B (və ya 24)"
                          className="w-full max-w-md px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      ) : (
                        <div className="space-y-2">
                          {q.meyarlar.map((m, cIdx) => (
                            <div key={m.id} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                              <span className="text-xs font-mono-tabular text-slate-500 w-8 shrink-0">
                                M{cIdx + 1}:
                              </span>
                              <input
                                type="text"
                                value={m.tesvir}
                                onChange={(e) =>
                                  updateCriterion(qIdx, cIdx, { tesvir: e.target.value })
                                }
                                placeholder="Meyarın təsviri (məs: Düsturu düzgün yazır)"
                                className="flex-1 min-w-[180px] px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                              <div className="flex items-center gap-1.5 shrink-0">
                                <input
                                  type="number"
                                  min={0}
                                  step="0.5"
                                  value={m.bal}
                                  onChange={(e) =>
                                    updateCriterion(qIdx, cIdx, {
                                      bal: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="w-16 px-2 py-1.5 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                                />
                                <span className="text-xs text-slate-500">bal</span>
                                <button
                                  type="button"
                                  onClick={() => removeCriterion(qIdx, cIdx)}
                                  aria-label="Meyarı sil"
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ))}
                          <div className="flex items-center justify-between pt-1">
                            <button
                              type="button"
                              onClick={() => addCriterion(qIdx)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Meyar əlavə et</span>
                            </button>
                            <span
                              className={`text-xs font-mono-tabular ${
                                Math.abs(critSum - q.max) < 0.001
                                  ? 'text-slate-500'
                                  : 'text-amber-700 font-semibold'
                              }`}
                            >
                              Meyar cəmi: {critSum} / {q.max} bal
                            </span>
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => removeQuestionRow(qIdx)}
                        aria-label={`Sual ${q.no} sil`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Gate */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            Açarı belə başa düşdüm, düzdürmü?
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            Növbəti addıma keçmək üçün cədvəli yoxlayıb təsdiq düyməsini sıxın.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!keyConfirmed ? (
            <button
              type="button"
              onClick={handleConfirmClick}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Təsdiqlə</span>
            </button>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                <span>Açar təsdiqləndi</span>
              </span>
              <button
                type="button"
                onClick={onNextStep}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Şagird işlərinə keç</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
