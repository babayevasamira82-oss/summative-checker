import { ComputedStudentMetrics, GradedQuestion } from '../types/assessment';

export interface DrawAnnotationsOptions {
  pageNumber: number;
  questions: GradedQuestion[];
  metrics: ComputedStudentMetrics;
  selectedQuestionNo?: number | null;
  showCorrectMarks?: boolean;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawAnnotationsOnContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: DrawAnnotationsOptions
) {
  const { pageNumber, questions, metrics, selectedQuestionNo, showCorrectMarks = true } = options;
  const pageQuestions = questions.filter((q) => q.sehife === pageNumber && q.bbox);

  const scaleFactor = Math.max(0.7, Math.min(2.2, width / 1100));
  const lineW = Math.max(2.5, 3 * scaleFactor);
  const fontSize = Math.round(15 * scaleFactor);
  const smallFont = Math.round(13 * scaleFactor);

  for (const q of pageQuestions) {
    if (!q.bbox) continue;
    const [x0, y0, x1, y1] = q.bbox;
    const bx = x0 * width;
    const by = y0 * height;
    const bw = Math.max(24 * scaleFactor, (x1 - x0) * width);
    const bh = Math.max(18 * scaleFactor, (y1 - y0) * height);
    const isSelected = selectedQuestionNo === q.no;

    if (q.status === 'duzgun' && !showCorrectMarks && !isSelected) {
      continue;
    }

    ctx.save();

    if (isSelected) {
      ctx.strokeStyle = '#1D4ED8';
      ctx.lineWidth = lineW + 3;
      drawRoundedRect(ctx, bx - 4, by - 4, bw + 8, bh + 8, 6);
      ctx.stroke();
    }

    if (q.status === 'sehv') {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.08)';
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = lineW;
      drawRoundedRect(ctx, bx, by, bw, bh, 5);
      ctx.fill();
      ctx.stroke();

      // Red cross badge at top-left of bbox
      const badgeR = Math.round(12 * scaleFactor);
      const cx = bx;
      const cy = by;
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.arc(cx, cy, badgeR, 0, Math.PI * 2);
      ctx.fill();

      // Draw crisp cross X
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(2, 2.2 * scaleFactor);
      const d = badgeR * 0.42;
      ctx.beginPath();
      ctx.moveTo(cx - d, cy - d);
      ctx.lineTo(cx + d, cy + d);
      ctx.moveTo(cx + d, cy - d);
      ctx.lineTo(cx - d, cy + d);
      ctx.stroke();

      // Label: Q# and for closed questions also show correct answer
      const labelText =
        q.tip === 'qapali' && q.duzgun_cavab
          ? `S${q.no} ✗  Düz: ${q.duzgun_cavab}`
          : `S${q.no} ✗  0/${q.max}`;
      ctx.font = `600 ${smallFont}px "Plus Jakarta Sans", sans-serif`;
      const tw = ctx.measureText(labelText).width;
      const padX = 8 * scaleFactor;
      const pillH = 22 * scaleFactor;
      const lx = Math.min(width - tw - padX * 2 - 4, bx + badgeR + 4);
      const ly = by - pillH - 4 > 4 ? by - pillH - 4 : by + bh + 4;

      ctx.fillStyle = '#DC2626';
      drawRoundedRect(ctx, lx, ly, tw + padX * 2, pillH, 4);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, lx + padX, ly + pillH / 2 + 1);
    } else if (q.status === 'qismen') {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.06)';
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = lineW;
      drawRoundedRect(ctx, bx, by, bw, bh, 5);
      ctx.stroke();
      ctx.fill();

      const labelText = `S${q.no} · ${q.bal}/${q.max} bal`;
      ctx.font = `600 ${smallFont}px "Plus Jakarta Sans", sans-serif`;
      const tw = ctx.measureText(labelText).width;
      const padX = 8 * scaleFactor;
      const pillH = 22 * scaleFactor;
      const lx = Math.min(width - tw - padX * 2 - 4, bx);
      const ly = by - pillH - 4 > 4 ? by - pillH - 4 : by + bh + 4;

      ctx.fillStyle = '#DC2626';
      drawRoundedRect(ctx, lx, ly, tw + padX * 2, pillH, 4);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, lx + padX, ly + pillH / 2 + 1);
    } else if (q.status === 'oxunmur') {
      ctx.fillStyle = 'rgba(234, 88, 12, 0.1)';
      ctx.strokeStyle = '#EA580C';
      ctx.lineWidth = lineW;
      drawRoundedRect(ctx, bx, by, bw, bh, 5);
      ctx.fill();
      ctx.stroke();

      const labelText = `S${q.no} · Oxunmur`;
      ctx.font = `600 ${smallFont}px "Plus Jakarta Sans", sans-serif`;
      const tw = ctx.measureText(labelText).width;
      const padX = 8 * scaleFactor;
      const pillH = 22 * scaleFactor;
      const lx = Math.min(width - tw - padX * 2 - 4, bx);
      const ly = by - pillH - 4 > 4 ? by - pillH - 4 : by + bh + 4;

      ctx.fillStyle = '#EA580C';
      drawRoundedRect(ctx, lx, ly, tw + padX * 2, pillH, 4);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, lx + padX, ly + pillH / 2 + 1);
    } else if (q.status === 'bos') {
      ctx.strokeStyle = '#64748B';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = Math.max(2, lineW * 0.8);
      drawRoundedRect(ctx, bx, by, bw, bh, 5);
      ctx.stroke();
      ctx.setLineDash([]);

      const labelText = `S${q.no} · Boş (0/${q.max})`;
      ctx.font = `600 ${smallFont}px "Plus Jakarta Sans", sans-serif`;
      const tw = ctx.measureText(labelText).width;
      const padX = 8 * scaleFactor;
      const pillH = 20 * scaleFactor;
      const lx = Math.min(width - tw - padX * 2 - 4, bx);
      const ly = by - pillH - 4 > 4 ? by - pillH - 4 : by + bh + 4;

      ctx.fillStyle = '#475569';
      drawRoundedRect(ctx, lx, ly, tw + padX * 2, pillH, 4);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, lx + padX, ly + pillH / 2 + 1);
    } else if (q.status === 'duzgun') {
      ctx.strokeStyle = 'rgba(22, 163, 74, 0.75)';
      ctx.lineWidth = Math.max(1.8, lineW * 0.7);
      drawRoundedRect(ctx, bx, by, bw, bh, 5);
      ctx.stroke();

      const labelText = `S${q.no} ✓ ${q.bal}`;
      ctx.font = `600 ${Math.max(11, smallFont - 1)}px "Plus Jakarta Sans", sans-serif`;
      const tw = ctx.measureText(labelText).width;
      const padX = 6 * scaleFactor;
      const pillH = 19 * scaleFactor;
      const lx = Math.min(width - tw - padX * 2 - 4, bx);
      const ly = by - pillH - 3 > 4 ? by - pillH - 3 : by;

      ctx.fillStyle = 'rgba(22, 163, 74, 0.92)';
      drawRoundedRect(ctx, lx, ly, tw + padX * 2, pillH, 4);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, lx + padX, ly + pillH / 2 + 1);
    }

    // Resize handle on selected box
    if (isSelected) {
      const handleSize = Math.round(12 * scaleFactor);
      ctx.fillStyle = '#1D4ED8';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.fillRect(bx + bw - handleSize / 2, by + bh - handleSize / 2, handleSize, handleSize);
      ctx.strokeRect(bx + bw - handleSize / 2, by + bh - handleSize / 2, handleSize, handleSize);
    }

    ctx.restore();
  }

  // Top-right corner Stamp on Page 1: "Bal / Qiymət"
  if (pageNumber === 1) {
    ctx.save();
    const boxW = Math.round(230 * scaleFactor);
    const boxH = Math.round((metrics.isIlkin ? 94 : 74) * scaleFactor);
    const margin = Math.round(18 * scaleFactor);
    const sx = Math.max(margin, width - boxW - margin);
    const sy = margin;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = Math.max(2.5, 2.5 * scaleFactor);
    drawRoundedRect(ctx, sx, sy, boxW, boxH, 8 * scaleFactor);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#DC2626';
    ctx.font = `700 ${Math.round(fontSize * 1.15)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(`Bal: ${metrics.cemBal} / ${metrics.maxBal} (${metrics.faiz}%)`, sx + 14 * scaleFactor, sy + 12 * scaleFactor);

    ctx.font = `700 ${Math.round(fontSize * 1.25)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(`Qiymət: ${metrics.qiymet}`, sx + 14 * scaleFactor, sy + 40 * scaleFactor);

    if (metrics.isIlkin) {
      ctx.fillStyle = '#D97706';
      ctx.font = `700 ${Math.round(smallFont * 0.95)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText('STATUS: İLKİN (oxunmayan var)', sx + 14 * scaleFactor, sy + 68 * scaleFactor);
    }
    ctx.restore();
  }
}

export async function renderAnnotatedPageToDataUrl(
  imageDataUrl: string,
  pageNumber: number,
  questions: GradedQuestion[],
  metrics: ComputedStudentMetrics
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = new Image();
  img.src = imageDataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Şəkil yüklənə bilmədi.'));
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas konteksti yaradıla bilmədi.');
  }

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  drawAnnotationsOnContext(ctx, canvas.width, canvas.height, {
    pageNumber,
    questions,
    metrics,
    showCorrectMarks: true,
  });

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.9),
    width: canvas.width,
    height: canvas.height,
  };
}
