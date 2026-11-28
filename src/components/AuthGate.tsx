import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { signInWithGoogleAccount } from '../firebase';

function formatAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('popup-closed-by-user')) {
    return 'Giriş pəncərəsi bağlandı. Davam etmək üçün Google hesabınızı seçin.';
  }
  if (raw.includes('popup-blocked')) {
    return 'Brauzer açılan pəncərəni (popup) blokladı. Zəhmət olmasa popup icazəsi verib təkrar cəhd edin.';
  }
  if (raw.includes('network-request-failed')) {
    return 'İnternet bağlantısında xəta var. Şəbəkəni yoxlayıb təkrar cəhd edin.';
  }
  if (raw.includes('unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return `Bu domen (${host}) Firebase konsolunda icazəli domenlər siyahısında deyil. Firebase Console → Authentication → Settings → Authorized domains bölməsinə "${host}" domenini əlavə edin.`;
  }
  return `Giriş zamanı xəta baş verdi: ${raw}`;
}

export const AuthGate: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithGoogleAccount();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between px-4 py-8">
      <div className="max-w-4xl w-full mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Info Column */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="text-xs font-semibold text-blue-700 tracking-wide">
              Müəllimlər üçün süni intellekt köməkçisi
            </div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
              Summativ Yoxla
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
              5–11-ci siniflər üçün 16 suallı, 100 ballıq KSQ və BSQ işlərini cavab açarı və meyarlar əsasında yoxlayın, səhvləri iş vərəqinin üzərində qırmızı ilə işarələyin və sinif hesabatlarını bir kliklə ixrac edin.
            </p>

            <ul className="mt-6 space-y-3 text-sm text-slate-700">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                <span>Foto və PDF cavab açarının avtomatik oxunması və təsdiqi</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                <span>Çoxsəhifəli şagird işlərinin tanınması və drag-and-drop qruplaşdırma</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                <span>İnteraktiv qırmızı işarə redaktoru, Excel (.xlsx), PDF və ZIP ixracı</span>
              </li>
            </ul>
          </div>

          <div className="mt-8 pt-4 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
            <span>
              Məxfilik zəmanəti: Müəllim hesabınız Google ilə təsdiqlənir. Şagird adları və imtahan vərəqləri yalnız sizin brauzerinizdə saxlanılır.
            </span>
          </div>
        </div>

        {/* Right Sign-in Card */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-center">
          <h2 className="text-xl font-bold text-slate-900">
            Qeydiyyat və giriş
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Davam etmək üçün Google hesabınızla qeydiyyatdan keçin və ya mövcud hesabınıza daxil olun.
          </p>

          <div className="mt-6">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-white hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60 border border-slate-300 rounded-lg shadow-xs text-sm font-semibold text-slate-800 transition-colors cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
              ) : (
                <svg
                  className="w-5 h-5 shrink-0"
                  viewBox="0 0 48 48"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              )}
              <span>
                {loading
                  ? 'Google hesabı yoxlanılır...'
                  : 'Google hesabı ilə daxil ol / qeydiyyatdan keç'}
              </span>
            </button>
          </div>

          {errorMsg && (
            <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <p className="mt-5 text-xs text-slate-500 leading-relaxed">
            İlk dəfə daxil olduqda müəllim profiliniz avtomatik yaradılır. Növbəti girişlərdə eyni Google hesabı ilə davam edə bilərsiniz.
          </p>
        </div>
      </div>
    </div>
  );
};
