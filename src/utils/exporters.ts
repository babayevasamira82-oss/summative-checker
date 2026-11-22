import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import {
  ExamMeta,
  GradingScaleConfig,
  KeyQuestion,
  StudentGroup,
  StudentResult,
  UploadedPage,
} from '../types/assessment';
import { renderAnnotatedPageToDataUrl } from './canvasAnnotations';
import { STATUS_LABELS, calculateStudentMetrics } from './scoring';

function safeFileName(name: string): string {
  return (name || 'Sagird')
    .replace(/[<>:"/\\|?*]+/g, '')
    .trim()
    .replace(/\s+/g, '_');
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildClassWorkbook(
  groups: StudentGroup[],
  results: Record<string, StudentResult>,
  answerKey: KeyQuestion[],
  scale: GradingScaleConfig,
  examMeta: ExamMeta
): XLSX.WorkBook {
  const headers = [
    '№',
    'Şagird',
    'Sinif',
    ...answerKey.map((q) => `S${q.no} (${q.max})`),
    'Cəm Bal',
    'Max Bal',
    'Faiz (%)',
    'Qiymət',
    'Status',
    'Rəy (Mövzu/Bacarıq)',
  ];

  const rows = groups.map((group, idx) => {
    const res = results[group.id];
    if (!res || res.gradingState !== 'done') {
      return [
        idx + 1,
        group.sagird,
        group.sinif || examMeta.sinif,
        ...answerKey.map(() => ''),
        0,
        answerKey.reduce((a, b) => a + b.max, 0),
        0,
        '',
        'Yoxlanılmayıb',
        '',
      ];
    }

    const metrics = calculateStudentMetrics(res, scale);
    const qScores = answerKey.map((kq) => {
      const found = res.suallar.find((sq) => sq.no === kq.no);
      return found ? found.bal : 0;
    });

    const statusLabel = metrics.isIlkin
      ? 'İLKİN (oxunmur var)'
      : res.confirmed
      ? 'Təsdiqlənib'
      : 'Müəllim baxışı gözləyir';

    return [
      idx + 1,
      res.sagird || group.sagird,
      res.sinif || group.sinif || examMeta.sinif,
      ...qScores,
      metrics.cemBal,
      metrics.maxBal,
      metrics.faiz,
      metrics.qiymet,
      statusLabel,
      res.rey,
    ];
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    [`Summativ Yoxla — ${examMeta.nov} Nəticə Cədvəli`, `Fənn: ${examMeta.fenn || '-'}`, `Sinif: ${examMeta.sinif || '-'}`, `Tarix: ${examMeta.tarix || '-'}`],
    [],
    headers,
    ...rows,
  ]);

  ws['!cols'] = [
    { wch: 4 },
    { wch: 24 },
    { wch: 8 },
    ...answerKey.map(() => ({ wch: 8 })),
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 8 },
    { wch: 22 },
    { wch: 45 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Sinif Nəticələri');

  const keyHeaders = ['Sual №', 'Tip', 'Max bal', 'Düzgün cavab / Meyarlar'];
  const keyRows = answerKey.map((q) => [
    q.no,
    q.tip === 'qapali' ? 'Qapalı' : 'Açıq',
    q.max,
    q.tip === 'qapali'
      ? q.duzgun_cavab
      : q.meyarlar.map((m, i) => `M${i + 1}: ${m.tesvir} (${m.bal} bal)`).join(' | '),
  ]);
  const wsKey = XLSX.utils.aoa_to_sheet([keyHeaders, ...keyRows]);
  wsKey['!cols'] = [{ wch: 8 }, { wch: 10 }, { wch: 10 }, { wch: 60 }];
  XLSX.utils.book_append_sheet(wb, wsKey, 'Cavab Açarı');

  return wb;
}

export function exportClassExcel(
  groups: StudentGroup[],
  results: Record<string, StudentResult>,
  answerKey: KeyQuestion[],
  scale: GradingScaleConfig,
  examMeta: ExamMeta
) {
  const wb = buildClassWorkbook(groups, results, answerKey, scale, examMeta);
  const fileName = `Sinif_Neticeleri_${safeFileName(examMeta.sinif || 'Sinif')}_${safeFileName(examMeta.fenn || 'Fenn')}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

export async function generateAnnotatedWorkPdfBlob(
  studentGroup: StudentGroup,
  result: StudentResult,
  allPages: UploadedPage[],
  scale: GradingScaleConfig
): Promise<Blob> {
  const studentPages = studentGroup.pageIds
    .map((id) => allPages.find((p) => p.id === id))
    .filter((p): p is UploadedPage => Boolean(p));

  const metrics = calculateStudentMetrics(result, scale);
  let doc: jsPDF | null = null;

  for (let idx = 0; idx < studentPages.length; idx++) {
    const page = studentPages[idx];
    const rendered = await renderAnnotatedPageToDataUrl(
      page.dataUrl,
      idx + 1,
      result.suallar,
      metrics
    );

    const orientation = rendered.width > rendered.height ? 'landscape' : 'portrait';
    if (!doc) {
      doc = new jsPDF({
        orientation,
        unit: 'px',
        format: [rendered.width, rendered.height],
      });
    } else {
      doc.addPage([rendered.width, rendered.height], orientation);
    }

    doc.addImage(rendered.dataUrl, 'JPEG', 0, 0, rendered.width, rendered.height);
  }

  if (!doc) {
    doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.text('Səhifə tapılmadı.', 20, 20);
  }

  return doc.output('blob');
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (!text) return ['—'];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      // Break extremely long tokens if needed
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['—'];
}

// Render Azerbaijani-safe high-DPI report pages onto canvas -> jsPDF
export async function generateStudentReportPdfBlob(
  studentGroup: StudentGroup,
  result: StudentResult,
  answerKey: KeyQuestion[],
  scale: GradingScaleConfig,
  examMeta: ExamMeta
): Promise<Blob> {
  const metrics = calculateStudentMetrics(result, scale);

  // A4 at ~150 DPI: 1240 x 1754 px
  const PAGE_W = 1240;
  const PAGE_H = 1754;
  const MARGIN = 64;
  const CONTENT_W = PAGE_W - MARGIN * 2;

  const canvases: HTMLCanvasElement[] = [];

  function createPageCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
    const c = document.createElement('canvas');
    c.width = PAGE_W;
    c.height = PAGE_H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    canvases.push(c);
    return { canvas: c, ctx };
  }

  let { ctx } = createPageCanvas();
  let y = MARGIN;

  // Header Banner
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText('Summativ Yoxla — Şagird Qiymətləndirmə Hesabatı', MARGIN, y);
  y += 46;

  ctx.fillStyle = '#475569';
  ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  const metaLine = `${examMeta.nov}  ·  Fənn: ${result.fenn || examMeta.fenn || '—'}  ·  Sinif: ${result.sinif || studentGroup.sinif || examMeta.sinif || '—'}  ·  Tarix: ${examMeta.tarix || '—'}`;
  ctx.fillText(metaLine, MARGIN, y);
  y += 38;

  // Divider
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(MARGIN, y);
  ctx.lineTo(PAGE_W - MARGIN, y);
  ctx.stroke();
  y += 24;

  // Student Summary Box
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.fillRect(MARGIN, y, CONTENT_W, 118);
  ctx.strokeRect(MARGIN, y, CONTENT_W, 118);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Şagird: ${result.sagird || studentGroup.sagird}`, MARGIN + 24, y + 20);

  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#1E40AF';
  ctx.fillText(
    `Yekun Bal: ${metrics.cemBal} / ${metrics.maxBal} (${metrics.faiz}%)   |   Qiymət: ${metrics.qiymet}${metrics.isIlkin ? '  [İLKİN]' : ''}`,
    MARGIN + 24,
    y + 64
  );
  y += 140;

  // Topic/Skill Feedback ("rey")
  ctx.fillStyle = '#334155';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Mövzu və bacarıq səviyyəsində rəy:', MARGIN, y);
  y += 28;

  ctx.font = '400 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#1E293B';
  const reyLines = wrapTextLines(ctx, result.rey || 'Rəy əlavə edilməyib.', CONTENT_W);
  for (const line of reyLines) {
    ctx.fillText(line, MARGIN, y);
    y += 26;
  }
  y += 20;

  // Table Columns
  const cols = [
    { label: '№', w: 54 },
    { label: 'Şagirdin cavabı', w: 205 },
    { label: 'Düzgün cavab / Meyar', w: 300 },
    { label: 'Bal', w: 105 },
    { label: 'Status', w: 120 },
    { label: 'Qeyd', w: CONTENT_W - (54 + 205 + 300 + 105 + 120) },
  ];

  function drawTableHeader(targetCtx: CanvasRenderingContext2D, startY: number): number {
    targetCtx.fillStyle = '#1E293B';
    targetCtx.fillRect(MARGIN, startY, CONTENT_W, 42);
    targetCtx.fillStyle = '#FFFFFF';
    targetCtx.font = '600 16px "Plus Jakarta Sans", sans-serif';
    targetCtx.textBaseline = 'middle';
    let cx = MARGIN;
    for (const col of cols) {
      targetCtx.fillText(col.label, cx + 10, startY + 21);
      cx += col.w;
    }
    targetCtx.textBaseline = 'top';
    return startY + 42;
  }

  y = drawTableHeader(ctx, y);

  for (let i = 0; i < result.suallar.length; i++) {
    const q = result.suallar[i];
    const keyQ = answerKey.find((k) => k.no === q.no);
    const keyText =
      keyQ?.tip === 'aciq' && keyQ.meyarlar.length > 0
        ? keyQ.meyarlar.map((m, idx) => `M${idx + 1}: ${m.tesvir} (${m.bal})`).join('; ')
        : q.duzgun_cavab || keyQ?.duzgun_cavab || '—';

    ctx.font = '400 15px "Plus Jakarta Sans", sans-serif';
    const c1Lines = wrapTextLines(ctx, q.shagird_cavabi || '—', cols[1].w - 18);
    const c2Lines = wrapTextLines(ctx, keyText, cols[2].w - 18);
    const c5Lines = wrapTextLines(
      ctx,
      q.acarda_yoxdur_flag ? `[Açarda yoxdur] ${q.qeyd}` : q.qeyd || '—',
      cols[5].w - 18
    );

    const maxLines = Math.max(1, c1Lines.length, c2Lines.length, c5Lines.length);
    const rowH = Math.max(40, maxLines * 21 + 16);

    if (y + rowH > PAGE_H - MARGIN - 40) {
      const next = createPageCanvas();
      ctx = next.ctx;
      y = MARGIN;
      y = drawTableHeader(ctx, y);
    }

    ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(MARGIN, y, CONTENT_W, rowH);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.strokeRect(MARGIN, y, CONTENT_W, rowH);

    let cx = MARGIN;
    // №
    ctx.fillStyle = '#0F172A';
    ctx.font = '600 15px "IBM Plex Mono", monospace';
    ctx.fillText(String(q.no), cx + 12, y + 10);
    cx += cols[0].w;

    // Student answer
    ctx.font = '400 15px "Plus Jakarta Sans", sans-serif';
    c1Lines.forEach((ln, li) => ctx.fillText(ln, cx + 10, y + 10 + li * 21));
    cx += cols[1].w;

    // Correct / Criteria
    ctx.fillStyle = '#334155';
    c2Lines.forEach((ln, li) => ctx.fillText(ln, cx + 10, y + 10 + li * 21));
    cx += cols[2].w;

    // Bal
    ctx.fillStyle = '#0F172A';
    ctx.font = '600 15px "IBM Plex Mono", monospace';
    ctx.fillText(`${q.bal} / ${q.max}`, cx + 10, y + 10);
    cx += cols[3].w;

    // Status
    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle =
      q.status === 'sehv' || q.status === 'qismen'
        ? '#DC2626'
        : q.status === 'oxunmur'
        ? '#EA580C'
        : q.status === 'duzgun'
        ? '#15803D'
        : '#64748B';
    ctx.fillText(STATUS_LABELS[q.status], cx + 10, y + 10);
    cx += cols[4].w;

    // Note
    ctx.fillStyle = '#334155';
    ctx.font = '400 14px "Plus Jakarta Sans", sans-serif';
    c5Lines.forEach((ln, li) => ctx.fillText(ln, cx + 10, y + 10 + li * 21));

    y += rowH;
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'px',
    format: [PAGE_W, PAGE_H],
  });

  canvases.forEach((canvas, idx) => {
    if (idx > 0) doc.addPage([PAGE_W, PAGE_H], 'portrait');
    doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, PAGE_W, PAGE_H);
  });

  return doc.output('blob');
}

export async function downloadAnnotatedWorkPdf(
  studentGroup: StudentGroup,
  result: StudentResult,
  allPages: UploadedPage[],
  scale: GradingScaleConfig
) {
  const blob = await generateAnnotatedWorkPdfBlob(studentGroup, result, allPages, scale);
  triggerDownload(blob, `${safeFileName(result.sagird || studentGroup.sagird)}_Yoxlanmis_Is.pdf`);
}

export async function downloadStudentReportPdf(
  studentGroup: StudentGroup,
  result: StudentResult,
  answerKey: KeyQuestion[],
  scale: GradingScaleConfig,
  examMeta: ExamMeta
) {
  const blob = await generateStudentReportPdfBlob(studentGroup, result, answerKey, scale, examMeta);
  triggerDownload(blob, `${safeFileName(result.sagird || studentGroup.sagird)}_Hesabat.pdf`);
}

export async function exportAllAsZip(
  groups: StudentGroup[],
  results: Record<string, StudentResult>,
  allPages: UploadedPage[],
  answerKey: KeyQuestion[],
  scale: GradingScaleConfig,
  examMeta: ExamMeta,
  onProgress?: (done: number, total: number) => void
) {
  const zip = new JSZip();

  // 1. Excel workbook
  const wb = buildClassWorkbook(groups, results, answerKey, scale, examMeta);
  const xlsxBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  zip.file(
    `Sinif_Neticeleri_${safeFileName(examMeta.sinif || 'Sinif')}_${safeFileName(examMeta.fenn || 'Fenn')}.xlsx`,
    xlsxBuffer
  );

  // 2. Per-student PDFs
  const doneStudents = groups.filter((g) => results[g.id]?.gradingState === 'done');
  const folder = zip.folder('Sagirdler');
  let completed = 0;

  for (const group of doneStudents) {
    const res = results[group.id];
    const baseName = safeFileName(res.sagird || group.sagird);

    const [workBlob, reportBlob] = await Promise.all([
      generateAnnotatedWorkPdfBlob(group, res, allPages, scale),
      generateStudentReportPdfBlob(group, res, answerKey, scale, examMeta),
    ]);

    folder?.file(`${baseName}_Yoxlanmis_Is.pdf`, workBlob);
    folder?.file(`${baseName}_Hesabat.pdf`, reportBlob);

    completed++;
    onProgress?.(completed, doneStudents.length);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(
    zipBlob,
    `Summativ_Yoxla_${safeFileName(examMeta.sinif || 'Sinif')}_${safeFileName(examMeta.nov)}.zip`
  );
}
