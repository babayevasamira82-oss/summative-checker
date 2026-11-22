import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  FileUp,
  GripVertical,
  Loader2,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { ExamMeta, StudentGroup, UploadedPage } from '../types/assessment';
import { dataUrlToInlinePayload, generateId, processUploadedFile } from '../utils/fileProcessing';

interface Step2StudentUploadProps {
  examMeta: ExamMeta;
  pages: UploadedPage[];
  onChangePages: (pages: UploadedPage[]) => void;
  studentGroups: StudentGroup[];
  onChangeGroups: (groups: StudentGroup[]) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
}

export const Step2StudentUpload: React.FC<Step2StudentUploadProps> = ({
  examMeta,
  pages,
  onChangePages,
  studentGroups,
  onChangeGroups,
  onPrevStep,
  onNextStep,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [processingFiles, setProcessingFiles] = useState(false);
  const [identifying, setIdentifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [previewPage, setPreviewPage] = useState<UploadedPage | null>(null);
  const [draggedPageId, setDraggedPageId] = useState<string | null>(null);
  const [quickNameMap, setQuickNameMap] = useState<Record<string, string>>({});

  const assignedPageIds = useMemo(() => {
    const set = new Set<string>();
    studentGroups.forEach((g) => g.pageIds.forEach((id) => set.add(id)));
    return set;
  }, [studentGroups]);

  const unassignedPages = useMemo(
    () => pages.filter((p) => !assignedPageIds.has(p.id)),
    [pages, assignedPageIds]
  );

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setProcessingFiles(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const newlyProcessed: UploadedPage[] = [];
      for (const file of Array.from(fileList)) {
        const renderedPages = await processUploadedFile(file);
        for (const rp of renderedPages) {
          newlyProcessed.push({
            id: generateId('page'),
            fileName: file.name,
            pageIndexInFile: rp.pageIndexInFile,
            dataUrl: rp.dataUrl,
            width: rp.width,
            height: rp.height,
          });
        }
      }

      onChangePages([...pages, ...newlyProcessed]);
      setInfoMsg(
        `${newlyProcessed.length} səhifə yükləndi və 2000px ölçüyə uyğunlaşdırıldı. İndi "Səhifələri avtomatik analiz et" düyməsini sıxın və ya əl ilə şagirdlərə qruplaşdırın.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Fayllar oxunarkən xəta baş verdi.');
    } finally {
      setProcessingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const handleAutoIdentify = async () => {
    if (pages.length === 0) return;
    setIdentifying(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      // Analyze pages that aren't assigned yet, or all pages if no groups exist
      const targetPages = studentGroups.length === 0 ? pages : unassignedPages;
      if (targetPages.length === 0) {
        setInfoMsg('Bütün səhifələr artıq şagirdlərə qruplaşdırılıb.');
        setIdentifying(false);
        return;
      }

      const payloadPages = targetPages.map((p) => {
        const inline = dataUrlToInlinePayload(p.dataUrl);
        return {
          id: p.id,
          mimeType: inline.mimeType,
          data: inline.data,
        };
      });

      const resp = await fetch('/api/identify-pages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pages: payloadPages }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Səhifələr analiz edilərkən xəta baş verdi.');
      }

      const results = (data.results || []) as Array<{
        pageId: string;
        sagird: string | null;
        sinif: string | null;
        isContinuation: boolean;
      }>;

      // Update detected metadata on pages
      const updatedPages = pages.map((p) => {
        const found = results.find((r) => r.pageId === p.id);
        if (!found) return p;
        return {
          ...p,
          detectedName: found.sagird,
          detectedClass: found.sinif,
        };
      });
      onChangePages(updatedPages);

      // Group identified pages into existing or new StudentGroups
      const nextGroups: StudentGroup[] = studentGroups.map((g) => ({
        ...g,
        pageIds: [...g.pageIds],
      }));

      let lastActiveGroup: StudentGroup | null = null;
      let identifiedCount = 0;
      let unreadCount = 0;

      for (const r of results) {
        if (r.sagird) {
          identifiedCount++;
          const normalized = r.sagird.trim().toLowerCase();
          let existing = nextGroups.find(
            (g) => g.sagird.trim().toLowerCase() === normalized
          );
          if (!existing) {
            existing = {
              id: generateId('stu'),
              sagird: r.sagird.trim(),
              sinif: r.sinif?.trim() || examMeta.sinif || '',
              pageIds: [],
            };
            nextGroups.push(existing);
          }
          if (!existing.pageIds.includes(r.pageId)) {
            existing.pageIds.push(r.pageId);
          }
          lastActiveGroup = existing;
        } else if (r.isContinuation && lastActiveGroup) {
          // Continuation page right after a named page
          if (!lastActiveGroup.pageIds.includes(r.pageId)) {
            lastActiveGroup.pageIds.push(r.pageId);
          }
        } else {
          unreadCount++;
        }
      }

      onChangeGroups(nextGroups);
      if (unreadCount > 0) {
        setInfoMsg(
          `${identifiedCount} səhifədə şagird adı oxundu. ${unreadCount} səhifədə isə ad oxunmadı — zəhmət olmasa aşağıdakı "Adı oxunmayan səhifələr" bölməsindən müvafiq şagirdə əlavə edin və ya adını yazın.`
        );
      } else {
        setInfoMsg(`Bütün səhifələr (${identifiedCount}) uğurla şagirdlər üzrə qruplaşdırıldı.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Analiz zamanı xəta baş verdi.');
    } finally {
      setIdentifying(false);
    }
  };

  const addNewStudentGroup = (initialName = '', pageIds: string[] = []) => {
    const newGroup: StudentGroup = {
      id: generateId('stu'),
      sagird: initialName || `Şagird ${studentGroups.length + 1}`,
      sinif: examMeta.sinif || '',
      pageIds,
    };
    onChangeGroups([...studentGroups, newGroup]);
  };

  const updateGroup = (groupId: string, patch: Partial<StudentGroup>) => {
    onChangeGroups(
      studentGroups.map((g) => (g.id === groupId ? { ...g, ...patch } : g))
    );
  };

  const deleteGroup = (groupId: string) => {
    onChangeGroups(studentGroups.filter((g) => g.id !== groupId));
  };

  const movePageToGroup = (pageId: string, targetGroupId: string | null) => {
    const cleaned = studentGroups.map((g) => ({
      ...g,
      pageIds: g.pageIds.filter((id) => id !== pageId),
    }));
    if (!targetGroupId) {
      onChangeGroups(cleaned);
      return;
    }
    onChangeGroups(
      cleaned.map((g) =>
        g.id === targetGroupId ? { ...g, pageIds: [...g.pageIds, pageId] } : g
      )
    );
  };

  const reorderPageInGroup = (groupId: string, pageId: string, dir: -1 | 1) => {
    onChangeGroups(
      studentGroups.map((g) => {
        if (g.id !== groupId) return g;
        const idx = g.pageIds.indexOf(pageId);
        const target = idx + dir;
        if (idx < 0 || target < 0 || target >= g.pageIds.length) return g;
        const copy = [...g.pageIds];
        [copy[idx], copy[target]] = [copy[target], copy[idx]];
        return { ...g, pageIds: copy };
      })
    );
  };

  const removePageCompletely = (pageId: string) => {
    onChangePages(pages.filter((p) => p.id !== pageId));
    onChangeGroups(
      studentGroups.map((g) => ({
        ...g,
        pageIds: g.pageIds.filter((id) => id !== pageId),
      }))
    );
  };

  const assignQuickNewStudent = (pageId: string) => {
    const name = (quickNameMap[pageId] || '').trim();
    if (!name) return;
    const existing = studentGroups.find(
      (g) => g.sagird.trim().toLowerCase() === name.toLowerCase()
    );
    if (existing) {
      movePageToGroup(pageId, existing.id);
    } else {
      addNewStudentGroup(name, [pageId]);
    }
    setQuickNameMap((prev) => ({ ...prev, [pageId]: '' }));
  };

  const validStudents = studentGroups.filter(
    (g) => g.pageIds.length > 0 && g.sagird.trim().length > 0
  );
  const canProceed = validStudents.length > 0 && unassignedPages.length === 0;

  return (
    <div className="space-y-6">
      {/* Upload Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Addım 2: Şagird işlərini yüklə və qruplaşdır
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              JPG, PNG fotoları və ya çoxsəhifəli PDF-ləri yükləyin. Bir faylda bir neçə şagird və ya bir şagirdin işi bir neçə fotoda ola bilər.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              multiple
              className="hidden"
              onChange={(e) => handleFilesSelected(e.target.files)}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFilesSelected(e.target.files)}
            />
            <button
              type="button"
              disabled={processingFiles}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {processingFiles ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileUp className="w-4 h-4" />
              )}
              <span>{processingFiles ? 'Hazırlanır...' : 'Foto / PDF yüklə'}</span>
            </button>
            <button
              type="button"
              disabled={processingFiles}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>Kamera ilə çək</span>
            </button>
          </div>
        </div>

        {/* Action Strip */}
        {pages.length > 0 && (
          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-slate-600 flex flex-wrap items-center gap-4">
              <span>
                Cəmi səhifə: <strong className="font-mono-tabular text-slate-900">{pages.length}</strong>
              </span>
              <span>
                Şagird qrupu: <strong className="font-mono-tabular text-slate-900">{studentGroups.length}</strong>
              </span>
              <span>
                Qruplaşdırılmamış:{' '}
                <strong
                  className={`font-mono-tabular ${
                    unassignedPages.length > 0 ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {unassignedPages.length}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={identifying}
                onClick={handleAutoIdentify}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {identifying ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {identifying ? 'Səhifələr oxunur...' : 'Adları Gemini ilə oxu və qruplaşdır'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => addNewStudentGroup()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Yeni şagird əlavə et</span>
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-sm text-red-800">
            <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mt-4 p-3.5 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-900">
            {infoMsg}
          </div>
        )}
      </div>

      {/* Empty State */}
      {pages.length === 0 && (
        <div
          onClick={() => fileInputRef.current?.click()}
          className="bg-white border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-10 text-center cursor-pointer transition-colors"
        >
          <Users className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            Hələ şagird işi yüklənməyib
          </h3>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            Şagirdlərin yazı işlərinin fotolarını (JPG, PNG) və ya skan edilmiş PDF faylını seçin. Bütün PDF səhifələri avtomatik şəkilə çevriləcək.
          </p>
        </div>
      )}

      {/* Unassigned / Unreadable-name Pages */}
      {unassignedPages.length > 0 && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (draggedPageId) {
              movePageToGroup(draggedPageId, null);
              setDraggedPageId(null);
            }
          }}
          className="bg-amber-50/70 border border-amber-300 rounded-xl p-5"
        >
          <div className="flex items-start gap-2.5 mb-4">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Qruplaşdırılmamış / Adı oxunmayan səhifələr ({unassignedPages.length})
              </h2>
              <p className="text-xs text-slate-700 mt-0.5">
                Hər səhifəni aşağıdakı şagird qutularından birinə sürükləyin (drag & drop), mövcud şagirdə köçürün və ya adını yazıb yeni şagird yaradın.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {unassignedPages.map((page) => (
              <div
                key={page.id}
                draggable
                onDragStart={() => setDraggedPageId(page.id)}
                onDragEnd={() => setDraggedPageId(null)}
                className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col gap-2.5"
              >
                <div className="relative group aspect-[3/4] bg-slate-100 rounded-md overflow-hidden border border-slate-200">
                  <img
                    src={page.dataUrl}
                    alt={`${page.fileName} səhifə ${page.pageIndexInFile}`}
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute top-2 left-2 bg-slate-900/75 text-white text-[11px] px-2 py-0.5 rounded flex items-center gap-1">
                    <GripVertical className="w-3 h-3" />
                    <span>Sürüşdür</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewPage(page)}
                    aria-label="Böyüt"
                    className="absolute top-2 right-2 p-1.5 bg-white/90 hover:bg-white text-slate-700 rounded-md shadow-sm cursor-pointer"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>

                <div className="text-xs text-slate-500 truncate">
                  {page.fileName} · Səhifə {page.pageIndexInFile}
                </div>

                {studentGroups.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) movePageToGroup(page.id, e.target.value);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md"
                  >
                    <option value="">Mövcud şagirdə əlavə et...</option>
                    {studentGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.sagird} {g.sinif ? `(${g.sinif})` : ''}
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={quickNameMap[page.id] || ''}
                    onChange={(e) =>
                      setQuickNameMap((prev) => ({ ...prev, [page.id]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') assignQuickNewStudent(page.id);
                    }}
                    placeholder="Şagirdin Ad Soyadı"
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() => assignQuickNewStudent(page.id)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md shrink-0 cursor-pointer"
                  >
                    Yarat
                  </button>
                  <button
                    type="button"
                    onClick={() => removePageCompletely(page.id)}
                    aria-label="Səhifəni sil"
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Student Groups Grid */}
      {studentGroups.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {studentGroups.map((group) => {
            const groupPages = group.pageIds
              .map((id) => pages.find((p) => p.id === id))
              .filter((p): p is UploadedPage => Boolean(p));

            return (
              <div
                key={group.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedPageId) {
                    movePageToGroup(draggedPageId, group.id);
                    setDraggedPageId(null);
                  }
                }}
                className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    value={group.sagird}
                    onChange={(e) => updateGroup(group.id, { sagird: e.target.value })}
                    placeholder="Şagirdin Adı Soyadı"
                    className="flex-1 min-w-[160px] px-3 py-1.5 text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <input
                    type="text"
                    value={group.sinif}
                    onChange={(e) => updateGroup(group.id, { sinif: e.target.value })}
                    placeholder="Sinif"
                    className="w-20 px-2.5 py-1.5 text-sm text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <span className="text-xs font-mono-tabular text-slate-500">
                    {groupPages.length} səhifə
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteGroup(group.id)}
                    aria-label="Şagirdi sil"
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {groupPages.length === 0 ? (
                  <div className="py-6 border border-dashed border-slate-300 rounded-lg text-center text-xs text-slate-500">
                    Səhifə əlavə etmək üçün şəkli buraya sürükləyin
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {groupPages.map((page, pIdx) => (
                      <div
                        key={page.id}
                        draggable
                        onDragStart={() => setDraggedPageId(page.id)}
                        onDragEnd={() => setDraggedPageId(null)}
                        className="border border-slate-200 rounded-lg p-2 bg-slate-50 flex flex-col gap-1.5"
                      >
                        <div className="relative aspect-[3/4] bg-white rounded overflow-hidden border border-slate-200">
                          <img
                            src={page.dataUrl}
                            alt={`${group.sagird} səhifə ${pIdx + 1}`}
                            className="w-full h-full object-contain"
                            referrerPolicy="no-referrer"
                          />
                          <span className="absolute top-1.5 left-1.5 bg-slate-900/80 text-white text-[10px] font-mono-tabular px-1.5 py-0.5 rounded">
                            Səh. {pIdx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => setPreviewPage(page)}
                            aria-label="Böyüt"
                            className="absolute top-1.5 right-1.5 p-1 bg-white/90 hover:bg-white text-slate-700 rounded shadow-sm cursor-pointer"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={pIdx === 0}
                              onClick={() => reorderPageInGroup(group.id, page.id, -1)}
                              aria-label="Yuxarı"
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={pIdx === groupPages.length - 1}
                              onClick={() => reorderPageInGroup(group.id, page.id, 1)}
                              aria-label="Aşağı"
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => movePageToGroup(page.id, null)}
                            className="text-[11px] text-slate-600 hover:text-red-700 px-1.5 py-0.5 rounded hover:bg-red-50 cursor-pointer"
                          >
                            Çıxar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Navigation Footer */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onPrevStep}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Cavab açarına qayıt</span>
        </button>

        <div className="flex flex-wrap items-center gap-3">
          {unassignedPages.length > 0 && (
            <span className="text-xs font-medium text-amber-700">
              Davam etmək üçün bütün səhifələri şagirdlərə təyin edin ({unassignedPages.length} qalıb).
            </span>
          )}
          <button
            type="button"
            disabled={!canProceed}
            onClick={onNextStep}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Yoxlamaya keç ({validStudents.length} şagird)</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Image Preview Modal */}
      {previewPage && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setPreviewPage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-white rounded-xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-4">
              <span className="text-sm font-medium text-slate-800 truncate">
                {previewPage.fileName} — Səhifə {previewPage.pageIndexInFile}
              </span>
              <button
                type="button"
                onClick={() => setPreviewPage(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-auto p-4 bg-slate-100">
              <img
                src={previewPage.dataUrl}
                alt="Önizləmə"
                className="max-w-full h-auto mx-auto rounded"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
