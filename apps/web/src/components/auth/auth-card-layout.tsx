import { CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import Image from 'next/image';
import logo from '@/assets/brand/toolcare-logo.png';
import mark from '@/assets/brand/toolcare-mark.png';
import { t } from '@/i18n';

/**
 * Enterprise SaaS split authentication layout:
 * - Left showcase highlights laboratory quality & metrological governance with lightweight CSS accents.
 * - Right container centers the accessible high-contrast authentication form card.
 */
export function AuthCardLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="bg-bg grid min-h-dvh lg:grid-cols-[1.08fr_1fr]">
      <section
        aria-label="Platform capabilities"
        className="bg-navy relative hidden overflow-hidden px-12 py-12 text-white lg:flex lg:flex-col lg:justify-between"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, rgba(0, 191, 234, 0.25), transparent 55%), radial-gradient(circle at 80% 80%, rgba(65, 105, 245, 0.35), transparent 55%), linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: 'auto, auto, 48px 48px, 48px 48px',
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 items-center rounded-xl bg-white px-3.5">
            <Image src={logo} alt={t('app.name')} priority sizes="180px" className="h-7 w-auto" />
          </div>
          <span className="border-white/20 bg-white/10 rounded-full border px-3 py-1 text-xs font-medium tracking-wide text-cyan">
            ISO/IEC 17025:2017 Edition
          </span>
        </div>

        <div className="relative z-10 max-w-lg">
          <h2 className="text-3xl font-semibold tracking-tight text-white">
            Equipment Governance, Calibration Control &amp; Metrological Traceability
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-white/80">
            Centralize instrument master registers, 12-stage calibration workflows, GUM measurement
            uncertainty budgets, nonconformity containment, and clause-level evidence trails in one
            auditable enterprise system.
          </p>

          <ul className="mt-8 flex flex-col gap-4 text-sm">
            <li className="flex items-start gap-3">
              <CheckCircle2 size={18} aria-hidden="true" className="text-cyan mt-0.5 shrink-0" />
              <span>
                <strong className="block font-medium text-white">Metrological Traceability</strong>
                <span className="text-white/75">
                  Automated checks against supplier accreditation scopes and reference standard
                  expiration dates.
                </span>
              </span>
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheck size={18} aria-hidden="true" className="text-cyan mt-0.5 shrink-0" />
              <span>
                <strong className="block font-medium text-white">
                  Append-Only Technical Records
                </strong>
                <span className="text-white/75">
                  Database-protected audit trails, controlled document revisions, and SHA-256 file
                  verification.
                </span>
              </span>
            </li>
            <li className="flex items-start gap-3">
              <Lock size={18} aria-hidden="true" className="text-cyan mt-0.5 shrink-0" />
              <span>
                <strong className="block font-medium text-white">
                  Least-Privilege &amp; TOTP Security
                </strong>
                <span className="text-white/75">
                  Server-verified RBAC, step-up re-authentication, and phishing-resilient sessions.
                </span>
              </span>
            </li>
          </ul>
        </div>

        <p className="relative z-10 text-xs text-white/60">{t('app.tagline')}</p>
      </section>

      <div className="flex flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="border-border w-full max-w-md rounded-(--radius-card) border bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 flex flex-col items-center text-center lg:hidden">
            <Image src={mark} alt="" aria-hidden="true" sizes="44px" className="mb-2 h-9 w-auto" />
            <Image src={logo} alt={t('app.name')} priority sizes="200px" className="h-auto w-44" />
            <p className="text-muted mt-2 text-xs">{t('app.tagline')}</p>
          </div>
          {children}
        </div>
      </div>
    </main>
  );
}
