import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Maximize2,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BoundingBox,
  GradedQuestion,
  GradingScaleConfig,
  KeyQuestion,
  QuestionStatus,
  StudentGroup,
  StudentResult,
  UploadedPage,
} from '../types/assessment';
import { drawAnnotationsOnContext } from '../utils/canvasAnnotations';
import {
  DEFAULT_GRADING_SCALE,
  STATUS_LABELS,
  calculateStudentMetrics,
} from '../utils/scoring';

interface Step4And5ReviewProps {
  answerKey: KeyQuestion[];
  pages: UploadedPage[];
  studentGroups: StudentGroup[];
  results: Record<string, StudentResult>;
  onUpdateResult: (studentId: string, result: StudentResult) => void;
  gradingScale: GradingScaleConfig;
  onChangeScale: (scale: GradingScaleConfig) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
}

type DragMode =
  | { type: 'move'; questionNo: number; startX: number; startY: number; origBox: BoundingBox }
  | { type: 'resize'; questionNo: number; startX: number; startY: number; origBox: BoundingBox }
  | { type: 'pan'; startClientX: number; startClientY: number; origPanX: number; origPanY: number };

export const Step4And5Review: React.FC<Step4And5ReviewProps> = ({
  answerKey,
  pages,
  studentGroups,
  results,
  onUpdateResult,
  gradingScale,
  onChangeScale,
  onPrevStep,
  onNextStep,
}) => {
  const gradedGroups = useMemo(
    () => studentGroups.filter((g) => results[g.id]?.gradingState === 'done'),
    [studentGroups, results]
  );

  const [activeStudentId, setActiveStudentId] = useState<string>(
    gradedGroups[0]?.id || ''
  );
  const [activePageNum, setActivePageNum] = useState<number>(1);
  const [selectedQuestionNo, setSelectedQuestionNo] = useState<number | null>(null);
  const [showCorrectMarks, setShowCorrectMarks] = useState<boolean>(true);
  const [showScaleConfig, setShowScaleConfig] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragMode | null>(null);

  useEffect(() => {
    if (!activeStudentId && gradedGroups.length > 0) {
      setActiveStudentId(gradedGroups[0].id);
    }
  }, [gradedGroups, activeStudentId]);

  const activeGroup = gradedGroups.find((g) => g.id === activeStudentId) || gradedGroups[0];
  const activeResult = activeGroup ? results[activeGroup.id] : undefined;

  const studentPages = useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.pageIds
      .map((id) => pages.find((p) => p.id === id))
      .filter((p): p is UploadedPage => Boolean(p));
  }, [activeGroup, pages]);

  useEffect(() => {
    setActivePageNum(1);
    setSelectedQuestionNo(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [activeStudentId]);

  const currentPage = studentPages[activePageNum - 1] || studentPages[0];

  useEffect(() => {
    if (!currentPage) {
      setLoadedImg(null);
      return;
    }
    const img = new Image();
    img.src = currentPage.dataUrl;
    img.onload = () => setLoadedImg(img);
  }, [currentPage]);

  const metrics = useMemo(
    () => (activeResult ? calculateStudentMetrics(activeResult, gradingScale) : null),
    [activeResult, gradingScale]
  );

  // Redraw canvas whenever image, questions, selection, or metrics change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedImg || !activeResult || !metrics) return;
    const w = loadedImg.naturalWidth || loadedImg.width;
    const h = loadedImg.naturalHeight || loadedImg.height;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(loadedImg, 0, 0, w, h);
    drawAnnotationsOnContext(ctx, w, h, {
      pageNumber: activePageNum,
      questions: activeResult.suallar,
      metrics,
      selectedQuestionNo,
      showCorrectMarks,
    });
  }, [loadedImg, activeResult, metrics, activePageNum, selectedQuestionNo, showCorrectMarks]);

  const updateQuestion = (qNo: number, patch: Partial<GradedQuestion>) => {
    if (!activeResult) return;
    const nextSuallar = activeResult.suallar.map((q) =>
      q.no === qNo ? { ...q, ...patch } : q
    );
    onUpdateResult(activeResult.studentId, {
      ...activeResult,
      suallar: nextSuallar,
      confirmed: false,
    });
  };

  const handleStatusChange = (q: GradedQuestion, nextStatus: QuestionStatus) => {
    let nextBal = q.bal;
    if (nextStatus === 'duzgun') nextBal = q.max;
    else if (nextStatus === 'sehv' || nextStatus === 'bos' || nextStatus === 'oxunmur') {
      nextBal = 0;
    }
    updateQuestion(q.no, { status: nextStatus, bal: nextBal });
  };

  const placeDefaultBboxOnCurrentPage = (q: GradedQuestion) => {
    const offset = ((q.no - 1) % 8) * 0.08;
    updateQuestion(q.no, {
      sehife: activePageNum,
      bbox: [0.12, 0.14 + offset, 0.45, 0.21 + offset],
    });
    setSelectedQuestionNo(q.no);
  };

  // Canvas pointer coordinates in normalized [0..1] image space
  const getNormalizedCoords = (e: React.MouseEvent<HTMLCanvasElement>): { nx: number; ny: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      nx: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      ny: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!activeResult) return;
    const coords = getNormalizedCoords(e);
    if (!coords) return;

    const pageQs = activeResult.suallar.filter(
      (q) => q.sehife === activePageNum && q.bbox
    );

    // Check resize handle of currently selected question first
    if (selectedQuestionNo !== null) {
      const sel = pageQs.find((q) => q.no === selectedQuestionNo);
      if (sel?.bbox) {
        const [, , x1, y1] = sel.bbox;
        if (Math.abs(coords.nx - x1) < 0.025 && Math.abs(coords.ny - y1) < 0.025) {
          dragRef.current = {
            type: 'resize',
            questionNo: sel.no,
            startX: coords.nx,
            startY: coords.ny,
            origBox: [...sel.bbox] as BoundingBox,
          };
          return;
        }
      }
    }

    // Check hit on any bbox (prioritize visible ones)
    for (let i = pageQs.length - 1; i >= 0; i--) {
      const q = pageQs[i];
      if (!q.bbox) continue;
      if (q.status === 'duzgun' && !showCorrectMarks && selectedQuestionNo !== q.no) {
        continue;
      }
      const [x0, y0, x1, y1] = q.bbox;
      if (coords.nx >= x0 && coords.nx <= x1 && coords.ny >= y0 && coords.ny <= y1) {
        setSelectedQuestionNo(q.no);
        dragRef.current = {
          type: 'move',
          questionNo: q.no,
          startX: coords.nx,
          startY: coords.ny,
          origBox: [...q.bbox] as BoundingBox,
        };
        return;
      }
    }

    // Otherwise start pan
    setSelectedQuestionNo(null);
    dragRef.current = {
      type: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;

    if (drag.type === 'pan') {
      setPan({
        x: drag.origPanX + (e.clientX - drag.startClientX),
        y: drag.origPanY + (e.clientY - drag.startClientY),
      });
      return;
    }

    const coords = getNormalizedCoords(e);
    if (!coords) return;

    const dx = coords.nx - drag.startX;
    const dy = coords.ny - drag.startY;
    const [ox0, oy0, ox1, oy1] = drag.origBox;

    if (drag.type === 'move') {
      const bw = ox1 - ox0;
      const bh = oy1 - oy0;
      const nx0 = Math.max(0, Math.min(1 - bw, ox0 + dx));
      const ny0 = Math.max(0, Math.min(1 - bh, oy0 + dy));
      updateQuestion(drag.questionNo, {
        bbox: [nx0, ny0, nx0 + bw, ny0 + bh],
      });
    } else if (drag.type === 'resize') {
      const nx1 = Math.max(ox0 + 0.03, Math.min(1, ox1 + dx));
      const ny1 = Math.max(oy0 + 0.02, Math.min(1, oy1 + dy));
      updateQuestion(drag.questionNo, {
        bbox: [ox0, oy0, nx1, ny1],
      });
    }
  };

  const handleCanvasMouseUp = () => {
    dragRef.current = null;
  };

  if (!activeGroup || !activeResult || !metrics) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-slate-600">Yoxlanılmış şagird işi tapılmadı.</p>
        <button
          type="button"
          onClick={onPrevStep}
          className="mt-4 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg cursor-pointer"
        >
          Yoxlamaya qayıt
        </button>
      </div>
    );
  }

  const attentionItems = activeResult.suallar.filter(
    (q) => q.acarda_yoxdur_flag || q.status === 'oxunmur' || q.bal > q.max || q.bal < 0
  );

  const activeIndex = gradedGroups.findIndex((g) => g.id === activeGroup.id);

  return (
    <div className="space-y-4">
      {/* Top Bar: Student Switcher + Scale Settings */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {gradedGroups.map((g) => {
              const r = results[g.id];
              const m = calculateStudentMetrics(r, gradingScale);
              const isActive = g.id === activeGroup.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveStudentId(g.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${
                    isActive
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>{g.sagird}</span>
                  <span
                    className={`font-mono-tabular ${
                      isActive ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    {m.cemBal} ({m.qiymet})
                  </span>
                  {r.confirmed && (
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${
                        isActive ? 'text-emerald-200' : 'text-emerald-600'
                      }`}
                    />
                  )}
                  {m.isIlkin && !r.confirmed && (
                    <AlertTriangle
                      className={`w-3.5 h-3.5 ${
                        isActive ? 'text-amber-200' : 'text-amber-600'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowScaleConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Qiymət şkalası (Təlimat 6.16)</span>
          </button>
        </div>

        {/* Configurable Grading Scale Drawer */}
        {showScaleConfig && (
          <div className="pt-3 border-t border-slate-200 bg-slate-50 -mx-4 -mb-4 p-4 rounded-b-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Qiymətləndirmə şkalası tənzimləməsi (Faiz sərhədləri)
                </h3>
                <p className="text-xs text-slate-600">
                  Sərhəd faizləri yuxarı qiymətə daxildir (məsələn: 10% → 2, 20% → 3, 50% → 4, 80% → 5).
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeScale(DEFAULT_GRADING_SCALE)}
                className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
              >
                Standart şkalaya sıfırla
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                <div className="font-semibold text-slate-800">Qiymət 1</div>
                <div className="text-slate-500 mt-1 font-mono-tabular">
                  0% – &lt;{gradingScale.g2}%
                </div>
              </div>
              {(
                [
                  { key: 'g2', grade: 2, next: `${gradingScale.g3}%` },
                  { key: 'g3', grade: 3, next: `${gradingScale.g4}%` },
                  { key: 'g4', grade: 4, next: `${gradingScale.g5}%` },
                  { key: 'g5', grade: 5, next: '100% (daxil)' },
                ] as const
              ).map((item) => (
                <div key={item.key} className="bg-white border border-slate-200 rounded-lg p-2.5">
                  <label className="block font-semibold text-slate-800">
                    Qiymət {item.grade} (min %)
                  </label>
                  <div className="flex items-center gap-1.5 mt-1">
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={gradingScale[item.key]}
                      onChange={(e) =>
                        onChangeScale({
                          ...gradingScale,
                          [item.key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-16 px-2 py-1 font-mono-tabular border border-slate-300 rounded"
                    />
                    <span className="text-slate-500 font-mono-tabular">
                      – {item.grade === 5 ? '100%' : `<${item.next}`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Split-View Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT: Interactive Annotated Canvas */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
            <div className="flex items-center gap-1.5">
              {studentPages.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setActivePageNum(idx + 1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    activePageNum === idx + 1
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Səhifə {idx + 1}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowCorrectMarks((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
                title="Düzgün cavab işarələrini göstər/gizlət"
              >
                {showCorrectMarks ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
                <span>Düzgünlər</span>
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.2) * 10) / 10))}
                aria-label="Kiçilt"
                className="p-1.5 bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-mono-tabular text-slate-600 w-11 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.6, Math.round((z + 0.2) * 10) / 10))}
                aria-label="Böyüt"
                className="p-1.5 bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                aria-label="Sıfırla"
                className="p-1.5 bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="relative bg-slate-100 overflow-hidden h-[560px] sm:h-[680px] flex items-center justify-center select-none">
            <div
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
              className="max-w-full max-h-full"
            >
              <canvas
                ref={canvasRef}
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                onMouseLeave={handleCanvasMouseUp}
                className="max-w-full max-h-[650px] w-auto h-auto shadow-md bg-white cursor-grab active:cursor-grabbing"
              />
            </div>
          </div>

          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">
            İpucu: Səhv/qismən/oxunmur çərçivəsinin üzərinə klikləyib sürüşdürərək yerini düzəldə, sağ alt küncündən ölçüsünü dəyişə bilərsiniz.
          </div>
        </div>

        {/* RIGHT: Attention Panel + Score Summary + Question Table */}
        <div className="xl:col-span-6 space-y-4">
          {/* Student Score Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {activeResult.sagird}
                  {activeResult.sinif ? (
                    <span className="ml-2 text-sm font-normal text-slate-500">
                      ({activeResult.sinif})
                    </span>
                  ) : null}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
                  <span>
                    Cəm bal:{' '}
                    <strong className="font-mono-tabular text-slate-900">
                      {metrics.cemBal} / {metrics.maxBal}
                    </strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>
                    Faiz:{' '}
                    <strong className="font-mono-tabular text-slate-900">
                      {metrics.faiz}%
                    </strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>
                    Qiymət:{' '}
                    <strong className="font-mono-tabular text-lg text-blue-800">
                      {metrics.qiymet}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {metrics.isIlkin && (
                  <span className="px-2.5 py-1 text-xs font-bold text-amber-800 bg-amber-100 rounded-md">
                    İLKİN
                  </span>
                )}
                <button
                  type="button"
                  disabled={!metrics.canConfirm}
                  onClick={() =>
                    onUpdateResult(activeResult.studentId, {
                      ...activeResult,
                      confirmed: !activeResult.confirmed,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeResult.confirmed
                      ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                      : metrics.canConfirm
                      ? 'bg-blue-700 text-white hover:bg-blue-800'
                      : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{activeResult.confirmed ? 'Təsdiqlənib' : 'Nəticəni təsdiqlə'}</span>
                </button>
              </div>
            </div>

            {/* Automatic Validation Errors */}
            {metrics.warnings.length > 0 && (
              <div className="mt-4 p-3.5 bg-red-50 border border-red-300 rounded-lg text-xs text-red-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-red-800">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Təsdiqləmədən əvvəl düzəldilməli xətalar var:</span>
                </div>
                <ul className="list-disc list-inside space-y-0.5">
                  {metrics.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Preliminary Yellow Warning */}
            {metrics.isIlkin && (
              <div className="mt-3 p-3 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <span>
                  Bu işdə <strong>"Oxunmur"</strong> statuslu sual(lar) olduğu üçün nəticə{' '}
                  <strong>İLKİN</strong> olaraq işarələnib. Zəhmət olmasa orijinal işə baxıb bal və statusu yeniləyin.
                </span>
              </div>
            )}
          </div>

          {/* "Müəllimin nəzərinə" Panel */}
          {attentionItems.length > 0 && (
            <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-4">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700" />
                <span>Müəllimin nəzərinə ({attentionItems.length} məsələ)</span>
              </h3>
              <div className="mt-2.5 space-y-2">
                {attentionItems.map((q) => (
                  <button
                    key={q.no}
                    type="button"
                    onClick={() => {
                      setActivePageNum(q.sehife || 1);
                      setSelectedQuestionNo(q.no);
                    }}
                    className="w-full text-left p-2.5 bg-white border border-amber-200 hover:border-amber-400 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <span className="font-bold text-slate-900">Sual {q.no}</span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="text-amber-800 font-medium">
                        {q.acarda_yoxdur_flag
                          ? 'Açarda yoxdur — müəllim qərar versin'
                          : q.status === 'oxunmur'
                          ? 'Oxunmur — əl yazısı yoxlanmalıdır'
                          : 'Bal limiti xətası'}
                      </span>
                      {q.qeyd && <p className="text-slate-600 mt-0.5">{q.qeyd}</p>}
                    </div>
                    <span className="text-blue-700 font-semibold shrink-0">
                      Səhifə {q.sehife} →
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Question-by-Question Editable Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Sual-sual qiymətləndirmə cədvəli ({activeResult.suallar.length} sual)
              </h3>
            </div>

            <div className="max-h-[460px] overflow-y-auto divide-y divide-slate-200">
              {activeResult.suallar.map((q) => {
                const keyQ = answerKey.find((k) => k.no === q.no);
                const isSelected = selectedQuestionNo === q.no;
                return (
                  <div
                    key={q.no}
                    onClick={() => {
                      setSelectedQuestionNo(q.no);
                      if (q.sehife && q.sehife !== activePageNum) {
                        setActivePageNum(q.sehife);
                      }
                    }}
                    className={`p-3.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular font-bold text-sm text-slate-900">
                          S{q.no}
                        </span>
                        <span className="text-xs text-slate-500">
                          {q.tip === 'qapali' ? 'Qapalı' : 'Açıq'} · Max: {q.max}
                        </span>
                        {q.acarda_yoxdur_flag && (
                          <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                            Açarda yoxdur
                          </span>
                        )}
                      </div>

                      <div
                        className="flex flex-wrap items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={q.status}
                          onChange={(e) =>
                            handleStatusChange(q, e.target.value as QuestionStatus)
                          }
                          className={`px-2 py-1 text-xs font-semibold rounded-md border ${
                            q.status === 'sehv' || q.status === 'qismen'
                              ? 'border-red-300 text-red-700 bg-red-50'
                              : q.status === 'oxunmur'
                              ? 'border-amber-300 text-amber-800 bg-amber-50'
                              : q.status === 'duzgun'
                              ? 'border-emerald-300 text-emerald-800 bg-emerald-50'
                              : 'border-slate-300 text-slate-700 bg-white'
                          }`}
                        >
                          {(Object.keys(STATUS_LABELS) as QuestionStatus[]).map((st) => (
                            <option key={st} value={st}>
                              {STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            max={q.max}
                            step="0.5"
                            value={q.bal}
                            onChange={(e) =>
                              updateQuestion(q.no, {
                                bal: Number(e.target.value) || 0,
                                acarda_yoxdur_flag: false,
                              })
                            }
                            className={`w-16 px-2 py-1 text-xs font-mono-tabular font-semibold border rounded-md ${
                              q.bal > q.max || q.bal < 0
                                ? 'border-red-500 bg-red-50 text-red-700'
                                : 'border-slate-300 bg-white text-slate-900'
                            }`}
                          />
                          <span className="text-xs font-mono-tabular text-slate-500">
                            /{q.max}
                          </span>
                        </div>

                        <select
                          value={q.sehife}
                          onChange={(e) => {
                            const nextP = Number(e.target.value) || 1;
                            updateQuestion(q.no, { sehife: nextP });
                            setActivePageNum(nextP);
                          }}
                          className="px-1.5 py-1 text-xs bg-white border border-slate-300 rounded-md"
                          title="Cavabın yerləşdiyi səhifə"
                        >
                          {studentPages.map((_, pIdx) => (
                            <option key={pIdx + 1} value={pIdx + 1}>
                              Səh {pIdx + 1}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => placeDefaultBboxOnCurrentPage(q)}
                          title="İşarə çərçivəsini hazırkı səhifəyə qoy / sıfırla"
                          className="p-1 text-slate-500 hover:text-blue-700 rounded hover:bg-blue-50 cursor-pointer"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div
                      className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div>
                        <span className="text-slate-500 block mb-0.5">Şagirdin cavabı:</span>
                        <input
                          type="text"
                          value={q.shagird_cavabi}
                          onChange={(e) =>
                            updateQuestion(q.no, { shagird_cavabi: e.target.value })
                          }
                          placeholder="Boş"
                          className="w-full px-2 py-1 bg-white border border-slate-200 rounded text-slate-800"
                        />
                      </div>
                      <div>
                        <span className="text-slate-500 block mb-0.5">
                          {keyQ?.tip === 'aciq' ? 'Meyarlar:' : 'Düzgün cavab:'}
                        </span>
                        <div className="px-2 py-1 bg-slate-50 border border-slate-200 rounded text-slate-700 truncate">
                          {q.duzgun_cavab || '—'}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        value={q.qeyd}
                        onChange={(e) => updateQuestion(q.no, { qeyd: e.target.value })}
                        placeholder="Müəllim / meyar qeydi..."
                        className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded text-slate-700"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Topic/Skill Feedback ("rey") */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Mövzu və bacarıq səviyyəsində rəy (2–3 cümlə)
            </label>
            <textarea
              rows={3}
              value={activeResult.rey}
              onChange={(e) =>
                onUpdateResult(activeResult.studentId, {
                  ...activeResult,
                  rey: e.target.value,
                })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Footer Navigation */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPrevStep}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Yoxlamaya qayıt</span>
          </button>

          {gradedGroups.length > 1 && (
            <div className="flex items-center gap-1 ml-2">
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => setActiveStudentId(gradedGroups[activeIndex - 1].id)}
                className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg cursor-pointer"
                title="Əvvəlki şagird"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={activeIndex >= gradedGroups.length - 1}
                onClick={() => setActiveStudentId(gradedGroups[activeIndex + 1].id)}
                className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg cursor-pointer"
                title="Növbəti şagird"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onNextStep}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Nəticələr və ixraca keç</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
