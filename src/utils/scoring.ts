import {
  ComputedStudentMetrics,
  GradedQuestion,
  GradingScaleConfig,
  KeyQuestion,
  QuestionStatus,
  StudentResult,
} from '../types/assessment';

// Təlimatın 6.16-cı bəndi üzrə standart qiymətləndirmə şkalası
export const DEFAULT_GRADING_SCALE: GradingScaleConfig = {
  g2: 10, // 10% - <20% -> 2 (10% daxildir)
  g3: 20, // 20% - <50% -> 3 (20% daxildir)
  g4: 50, // 50% - <80% -> 4 (50% daxildir)
  g5: 80, // 80% - 100% -> 5 (80% daxildir)
};

export function createDefaultAnswerKey(count = 16): KeyQuestion[] {
  // Default 16 questions summing to 100 points:
  // e.g. Q1-Q10 = 5 pts each (50), Q11-Q14 = 7 pts each (28), Q15-Q16 = 11 pts each (22) => 100
  const defaultWeights = [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 7, 7, 7, 7, 11, 11];
  return Array.from({ length: count }, (_, idx) => {
    const no = idx + 1;
    const isClosed = no <= 12;
    const max = defaultWeights[idx] ?? 5;
    return {
      no,
      tip: isClosed ? 'qapali' : 'aciq',
      max,
      duzgun_cavab: '',
      meyarlar: isClosed
        ? []
        : [
            {
              id: `crit-${no}-1`,
              tesvir: 'Əsas həll yolu və düzgün nəticə',
              bal: max,
            },
          ],
    };
  });
}

export function validateAnswerKey(answerKey: KeyQuestion[]): {
  isQuestionCount16: boolean;
  totalMax: number;
  isTotal100: boolean;
  missingAnswers: number[];
  criteriaMismatches: { no: number; sum: number; max: number }[];
  hasBlockingIssues: boolean;
} {
  const isQuestionCount16 = answerKey.length === 16;
  const totalMax = Math.round(answerKey.reduce((acc, q) => acc + (Number(q.max) || 0), 0) * 100) / 100;
  const isTotal100 = Math.abs(totalMax - 100) < 0.001;

  const missingAnswers: number[] = [];
  const criteriaMismatches: { no: number; sum: number; max: number }[] = [];

  for (const q of answerKey) {
    if (q.tip === 'qapali') {
      if (!q.duzgun_cavab.trim()) {
        missingAnswers.push(q.no);
      }
    } else {
      const critSum =
        Math.round((q.meyarlar || []).reduce((acc, m) => acc + (Number(m.bal) || 0), 0) * 100) / 100;
      if (q.meyarlar.length === 0 && !q.duzgun_cavab.trim()) {
        missingAnswers.push(q.no);
      } else if (q.meyarlar.length > 0 && Math.abs(critSum - q.max) > 0.001) {
        criteriaMismatches.push({ no: q.no, sum: critSum, max: q.max });
      }
    }
  }

  return {
    isQuestionCount16,
    totalMax,
    isTotal100,
    missingAnswers,
    criteriaMismatches,
    hasBlockingIssues: !isQuestionCount16 || !isTotal100,
  };
}

export function computeGradeFromPercent(
  faiz: number,
  scale: GradingScaleConfig
): 1 | 2 | 3 | 4 | 5 {
  if (faiz >= scale.g5) return 5;
  if (faiz >= scale.g4) return 4;
  if (faiz >= scale.g3) return 3;
  if (faiz >= scale.g2) return 2;
  return 1;
}

export function calculateStudentMetrics(
  result: StudentResult,
  scale: GradingScaleConfig
): ComputedStudentMetrics {
  const suallar = result.suallar || [];
  const cemBal = Math.round(suallar.reduce((acc, q) => acc + (Number(q.bal) || 0), 0) * 100) / 100;
  const maxBal = Math.round(suallar.reduce((acc, q) => acc + (Number(q.max) || 0), 0) * 100) / 100;
  // Standard formula: Faiz = cəm bal / 100 * 100 (or normalized by maxBal if non-100 override was used)
  const denominator = maxBal > 0 ? maxBal : 100;
  const faiz = Math.round((cemBal / denominator) * 1000) / 10;
  const qiymet = computeGradeFromPercent(faiz, scale);

  const hasOxunmur = suallar.some((q) => q.status === 'oxunmur');
  const hasFlagged = suallar.some((q) => q.acarda_yoxdur_flag);
  const warnings: string[] = [];

  if (suallar.length !== 16) {
    warnings.push(`Sualların sayı 16 deyil (hazırda: ${suallar.length}).`);
  }
  if (Math.abs(maxBal - 100) > 0.001) {
    warnings.push(`Maksimum balların cəmi 100 deyil (hazırda: ${maxBal}).`);
  }
  for (const q of suallar) {
    if (q.bal > q.max) {
      warnings.push(`Sual ${q.no}: verilən bal (${q.bal}) maksimum baldan (${q.max}) böyükdür.`);
    }
    if (q.bal < 0) {
      warnings.push(`Sual ${q.no}: bal mənfi ola bilməz (${q.bal}).`);
    }
  }

  return {
    cemBal,
    maxBal,
    faiz,
    qiymet,
    hasOxunmur,
    hasFlagged,
    isIlkin: hasOxunmur,
    warnings,
    canConfirm: warnings.length === 0,
  };
}

export function sanitizeBbox(raw: unknown): [number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length < 4) return null;
  const nums = raw.slice(0, 4).map((n) => Number(n));
  if (nums.some((n) => Number.isNaN(n))) return null;
  // Handle case where model might return 0..1000 instead of 0..1
  const maxVal = Math.max(...nums);
  const normalized = maxVal > 1.5 ? nums.map((n) => n / 1000) : nums;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  let x0 = clamp(normalized[0]);
  let y0 = clamp(normalized[1]);
  let x1 = clamp(normalized[2]);
  let y1 = clamp(normalized[3]);
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (y1 < y0) [y0, y1] = [y1, y0];
  if (x1 - x0 < 0.015) x1 = Math.min(1, x0 + 0.05);
  if (y1 - y0 < 0.015) y1 = Math.min(1, y0 + 0.03);
  return [x0, y0, x1, y1];
}

export function normalizeGradedQuestions(
  rawSuallar: unknown,
  answerKey: KeyQuestion[],
  pageCount: number
): GradedQuestion[] {
  const rawList = Array.isArray(rawSuallar) ? rawSuallar : [];
  const validStatuses: QuestionStatus[] = ['duzgun', 'sehv', 'qismen', 'bos', 'oxunmur'];

  return answerKey.map((keyQ) => {
    const match = rawList.find((item: Record<string, unknown>) => Number(item?.no) === keyQ.no) as
      | Record<string, unknown>
      | undefined;

    const rawStatus = String(match?.status ?? 'bos').toLowerCase() as QuestionStatus;
    const status: QuestionStatus = validStatuses.includes(rawStatus) ? rawStatus : 'bos';
    const rawBal = Number(match?.bal ?? 0);
    const safeBal = Number.isNaN(rawBal) ? 0 : Math.round(rawBal * 100) / 100;
    const rawPage = Number(match?.sehife ?? 1);
    const sehife = Number.isNaN(rawPage)
      ? 1
      : Math.max(1, Math.min(Math.max(1, pageCount), Math.round(rawPage)));

    const duzgunFallback =
      keyQ.tip === 'qapali'
        ? keyQ.duzgun_cavab
        : keyQ.meyarlar.map((m, idx) => `M${idx + 1}: ${m.tesvir} (${m.bal})`).join('; ') ||
          keyQ.duzgun_cavab;

    return {
      no: keyQ.no,
      tip: keyQ.tip,
      max: keyQ.max,
      bal: safeBal,
      status,
      shagird_cavabi: String(match?.shagird_cavabi ?? ''),
      duzgun_cavab: String(match?.duzgun_cavab ?? duzgunFallback) || duzgunFallback,
      qeyd: String(match?.qeyd ?? ''),
      acarda_yoxdur_flag: Boolean(match?.acarda_yoxdur_flag),
      sehife,
      bbox: sanitizeBbox(match?.bbox),
    };
  });
}

export const STATUS_LABELS: Record<QuestionStatus, string> = {
  duzgun: 'Düzgün',
  sehv: 'Səhv',
  qismen: 'Qismən',
  bos: 'Boş',
  oxunmur: 'Oxunmur',
};
