import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
} from 'lucide-react';
import {
  ExamMeta,
  GradingScaleConfig,
  KeyQuestion,
  StudentGroup,
  StudentResult,
  UploadedPage,
} from '../types/assessment';
import {
  downloadAnnotatedWorkPdf,
  downloadStudentReportPdf,
  exportAllAsZip,
  exportClassExcel,
} from '../utils/exporters';
import { calculateStudentMetrics } from '../utils/scoring';

interface Step6ResultsExportProps {
  examMeta: ExamMeta;
  answerKey: KeyQuestion[];
  pages: UploadedPage[];
  studentGroups: StudentGroup[];
  results: Record<string, StudentResult>;
  gradingScale: GradingScaleConfig;
  onPrevStep: () => void;
}

export const Step6ResultsExport: React.FC<Step6ResultsExportProps> = ({
  examMeta,
  answerKey,
  pages,
  studentGroups,
  results,
  gradingScale,
  onPrevStep,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState<{ done: number; total: number } | null>(null);

  const gradedRows = useMemo(() => {
    return studentGroups
      .filter((g) => results[g.id]?.gradingState === 'done')
      .map((group) => {
        const result = results[group.id];
        const metrics = calculateStudentMetrics(result, gradingScale);
        return { group, result, metrics };
      });
  }, [studentGroups, results, gradingScale]);

  const summary = useMemo(() => {
    const count = gradedRows.length;
    const avgScore =
      count > 0
        ? Math.round((gradedRows.reduce((s, r) => s + r.metrics.cemBal, 0) / count) * 10) / 10
        : 0;
    const avgPercent =
      count > 0
        ? Math.round((gradedRows.reduce((s, r) => s + r.metrics.faiz, 0) / count) * 10) / 10
        : 0;

    const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
      5: 0,
      4: 0,
      3: 0,
      2: 0,
      1: 0,
    };
    const attentionStudents: { name: string; reasons: string[] }[] = [];

    for (const row of gradedRows) {
      distribution[row.metrics.qiymet]++;
      const reasons: string[] = [];
      if (row.metrics.isIlkin) reasons.push('Oxunmayan cavab var (İLKİN)');
      if (row.metrics.hasFlagged) reasons.push('Açarda olmayan cavab bayrağı var');
      if (row.metrics.warnings.length > 0) reasons.push('Bal/sual xəbərdarlığı var');
      if (reasons.length > 0) {
        attentionStudents.push({ name: row.result.sagird, reasons });
      }
    }

    const maxDist = Math.max(1, ...Object.values(distribution));

    return { count, avgScore, avgPercent, distribution, maxDist, attentionStudents };
  }, [gradedRows]);

  const handleDownloadWorkPdf = async (
    group: StudentGroup,
    result: StudentResult
  ) => {
    setBusyId(`work-${group.id}`);
    try {
      await downloadAnnotatedWorkPdf(group, result, pages, gradingScale);
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadReportPdf = async (
    group: StudentGroup,
    result: StudentResult
  ) => {
    setBusyId(`report-${group.id}`);
    try {
      await downloadStudentReportPdf(group, result, answerKey, gradingScale, examMeta);
    } finally {
      setBusyId(null);
    }
  };

  const handleExportZip = async () => {
    setBusyId('zip');
    setZipProgress({ done: 0, total: gradedRows.length });
    try {
      await exportAllAsZip(
        studentGroups,
        results,
        pages,
        answerKey,
        gradingScale,
        examMeta,
        (done, total) => setZipProgress({ done, total })
      );
    } finally {
      setBusyId(null);
      setZipProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Main Export Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Addım 5: Sinif nəticələri və ixrac
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {examMeta.nov}
              {examMeta.fenn ? ` · ${examMeta.fenn}` : ''}
              {examMeta.sinif ? ` · ${examMeta.sinif}` : ''}
              {examMeta.tarix ? ` · ${examMeta.tarix}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={gradedRows.length === 0}
              onClick={() =>
                exportClassExcel(studentGroups, results, answerKey, gradingScale, examMeta)
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Excel (.xlsx) yüklə</span>
            </button>

            <button
              type="button"
              disabled={gradedRows.length === 0 || busyId === 'zip'}
              onClick={handleExportZip}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {busyId === 'zip' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Archive className="w-4 h-4" />
              )}
              <span>
                {zipProgress
                  ? `ZIP hazırlanır (${zipProgress.done}/${zipProgress.total})...`
                  : 'Hamısını ZIP kimi yüklə'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Summary KPIs + Grade Distribution Chart + Attention Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-5">
          <div className="grid grid-cols-3 gap-4 pb-4 border-b border-slate-100">
            <div>
              <div className="text-xs font-medium text-slate-500">Şagird sayı</div>
              <div className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
                {summary.count}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">Orta bal</div>
              <div className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
                {summary.avgScore}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">Orta faiz</div>
              <div className="mt-1 text-2xl font-bold font-mono-tabular text-blue-800">
                {summary.avgPercent}%
              </div>
            </div>
          </div>

          {/* Grade Distribution Bar Chart */}
          <div>
            <h2 className="text-sm font-semibold text-slate-900 mb-3">
              Qiymətlərin paylanması (1–5 ballıq şkala)
            </h2>
            <div className="grid grid-cols-5 gap-3 items-end h-36 pt-4">
              {([5, 4, 3, 2, 1] as const).map((grade) => {
                const count = summary.distribution[grade];
                const heightPct = Math.round((count / summary.maxDist) * 100);
                const barColor =
                  grade >= 4
                    ? 'bg-blue-700'
                    : grade === 3
                    ? 'bg-slate-600'
                    : 'bg-amber-600';
                return (
                  <div key={grade} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-xs font-mono-tabular font-semibold text-slate-700">
                      {count} nəfər
                    </span>
                    <div className="w-full max-w-[56px] bg-slate-100 rounded-t-md h-24 flex items-end overflow-hidden">
                      <div
                        className={`w-full ${barColor} rounded-t-md transition-all duration-300`}
                        style={{ height: `${count > 0 ? Math.max(10, heightPct) : 0}%` }}
                      />
                    </div>
                    <span className="text-xs font-semibold text-slate-800">
                      Qiymət {grade}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Teacher Attention Summary */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Müəllimin nəzərinə — xülasə</span>
          </h2>
          {summary.attentionStudents.length === 0 ? (
            <div className="mt-4 p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                Bütün şagird işlərində oxunmayan və ya mübahisəli cavab qalmayıb.
              </span>
            </div>
          ) : (
            <ul className="mt-3 space-y-2 max-h-56 overflow-y-auto">
              {summary.attentionStudents.map((item, idx) => (
                <li
                  key={idx}
                  className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs"
                >
                  <div className="font-semibold text-slate-900">{item.name}</div>
                  <div className="text-amber-800 mt-0.5">{item.reasons.join(' · ')}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Full Class Results Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Sinif üzrə nəticə cədvəli
          </h2>
          <span className="text-xs text-slate-500">
            Hər şagird üçün işarələnmiş iş və sual-sual hesabat PDF-ləri
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <th className="py-3 px-3 sticky left-0 bg-slate-50 z-10 min-w-[160px]">
                  Şagird
                </th>
                {answerKey.map((q) => (
                  <th key={q.no} className="py-3 px-2 text-center font-mono-tabular">
                    S{q.no}
                    <div className="text-[10px] font-normal text-slate-400">/{q.max}</div>
                  </th>
                ))}
                <th className="py-3 px-3 text-right font-mono-tabular">Cəm</th>
                <th className="py-3 px-3 text-right font-mono-tabular">Faiz</th>
                <th className="py-3 px-3 text-center font-mono-tabular">Qiymət</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right min-w-[210px]">PDF İxrac</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {gradedRows.map(({ group, result, metrics }) => (
                <tr key={group.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-semibold text-slate-900 sticky left-0 bg-white">
                    <div>{result.sagird}</div>
                    {result.sinif && (
                      <div className="text-[11px] font-normal text-slate-500">
                        {result.sinif}
                      </div>
                    )}
                  </td>
                  {answerKey.map((kq) => {
                    const sq = result.suallar.find((item) => item.no === kq.no);
                    const val = sq ? sq.bal : 0;
                    const colorClass =
                      sq?.status === 'sehv'
                        ? 'text-red-700'
                        : sq?.status === 'oxunmur'
                        ? 'text-amber-700 font-bold'
                        : sq?.status === 'duzgun'
                        ? 'text-slate-900'
                        : 'text-slate-600';
                    return (
                      <td
                        key={kq.no}
                        className={`py-2.5 px-2 text-center font-mono-tabular ${colorClass}`}
                      >
                        {val}
                      </td>
                    );
                  })}
                  <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-slate-900">
                    {metrics.cemBal}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700">
                    {metrics.faiz}%
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono-tabular font-bold text-sm text-blue-800">
                    {metrics.qiymet}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {metrics.isIlkin ? (
                      <span className="text-amber-700 font-semibold">İLKİN</span>
                    ) : result.confirmed ? (
                      <span className="text-emerald-700 font-semibold">Təsdiqlənib</span>
                    ) : (
                      <span className="text-slate-500">Baxış gözləyir</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === `work-${group.id}`}
                        onClick={() => handleDownloadWorkPdf(group, result)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer"
                      >
                        {busyId === `work-${group.id}` ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Printer className="w-3 h-3" />
                        )}
                        <span>İşarəli iş</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `report-${group.id}`}
                        onClick={() => handleDownloadReportPdf(group, result)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md cursor-pointer"
                      >
                        {busyId === `report-${group.id}` ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <FileText className="w-3 h-3" />
                        )}
                        <span>Hesabat</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer Nav */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between">
        <button
          type="button"
          onClick={onPrevStep}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Müəllim yoxlamasına qayıt</span>
        </button>
      </div>
    </div>
  );
};
