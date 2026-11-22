export type QuestionType = 'qapali' | 'aciq';

export type QuestionStatus = 'duzgun' | 'sehv' | 'qismen' | 'bos' | 'oxunmur';

export interface CriterionItem {
  id: string;
  tesvir: string;
  bal: number;
}

export interface KeyQuestion {
  no: number;
  tip: QuestionType;
  max: number;
  duzgun_cavab: string;
  meyarlar: CriterionItem[];
}

export interface ExamMeta {
  fenn: string;
  sinif: string;
  nov: 'KSQ' | 'BSQ';
  tarix: string;
}

export interface UploadedPage {
  id: string;
  fileName: string;
  pageIndexInFile: number;
  dataUrl: string;
  width: number;
  height: number;
  detectedName?: string | null;
  detectedClass?: string | null;
}

export interface StudentGroup {
  id: string;
  sagird: string;
  sinif: string;
  pageIds: string[];
}

export type BoundingBox = [number, number, number, number]; // [x0, y0, x1, y1] normalized 0..1

export interface GradedQuestion {
  no: number;
  tip: QuestionType;
  max: number;
  bal: number;
  status: QuestionStatus;
  shagird_cavabi: string;
  duzgun_cavab: string;
  qeyd: string;
  acarda_yoxdur_flag: boolean;
  sehife: number;
  bbox: BoundingBox | null;
}

export interface StudentResult {
  studentId: string;
  sagird: string;
  sinif: string;
  fenn: string;
  rey: string;
  suallar: GradedQuestion[];
  gradingState: 'idle' | 'grading' | 'done' | 'error';
  errorMessage?: string;
  confirmed: boolean;
}

export interface GradingScaleConfig {
  // Threshold percentages (inclusive lower bound for upper grade per Instruction 6.16)
  // 0 - <g2 => 1; g2 - <g3 => 2; g3 - <g4 => 3; g4 - <g5 => 4; g5 - 100 => 5
  g2: number;
  g3: number;
  g4: number;
  g5: number;
}

export interface ComputedStudentMetrics {
  cemBal: number;
  maxBal: number;
  faiz: number;
  qiymet: 1 | 2 | 3 | 4 | 5;
  hasOxunmur: boolean;
  hasFlagged: boolean;
  isIlkin: boolean;
  warnings: string[];
  canConfirm: boolean;
}

export type WizardStep = 1 | 2 | 3 | 4 | 5;

export interface SessionData {
  version: number;
  savedAt: string;
  currentStep: WizardStep;
  examMeta: ExamMeta;
  answerKey: KeyQuestion[];
  keyConfirmed: boolean;
  keyValidationOverride: boolean;
  pages: UploadedPage[];
  studentGroups: StudentGroup[];
  results: Record<string, StudentResult>;
  gradingScale: GradingScaleConfig;
}
