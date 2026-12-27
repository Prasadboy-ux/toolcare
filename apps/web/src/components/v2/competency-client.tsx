'use client';

import { Award, BookOpen, ShieldCheck, ShieldOff } from 'lucide-react';
import { useState } from 'react';
import { formatCalendarDate } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses, selectClasses } from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { apiRequest } from '@/lib/api-client';

interface CompetencyRow {
  id: string;
  userId: string;
  userName: string;
  userRole: string;
  activityScope: string;
  qualificationLevel: string;
  educationSummary: string | null;
  assessmentOutcome: string;
  assessedOn: string;
  isAuthorized: boolean;
  authorizedByName: string | null;
  expiresOn: string | null;
  revokedAt: string | null;
}

interface TrainingRow {
  id: string;
  userName: string;
  courseTitle: string;
  providerName: string;
  completedOn: string;
  effectivenessEval: string | null;
  verifiedByName: string | null;
}

interface UserOption {
  id: string;
  fullName: string;
  roleName: string;
}

export function CompetencyClient({
  initialData,
  users,
  canManage,
  canAuthorize,
}: {
  initialData: { competencies: CompetencyRow[]; trainings: TrainingRow[] };
  users: UserOption[];
  canManage: boolean;
  canAuthorize: boolean;
}) {
  const [data, setData] = useState(initialData);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [authAction, setAuthAction] = useState<{ id: string; authorize: boolean } | null>(null);

  // Competency form
  const [userId, setUserId] = useState(users[0]?.id ?? '');
  const [scope, setScope] = useState('');
  const [level, setLevel] = useState('');
  const [education, setEducation] = useState('');
  const [outcome, setOutcome] = useState('COMPETENT');
  const [assessedOn, setAssessedOn] = useState(new Date().toISOString().slice(0, 10));
  const [expiresOn, setExpiresOn] = useState('');

  // Training form
  const [tUserId, setTUserId] = useState(users[0]?.id ?? '');
  const [courseTitle, setCourseTitle] = useState('');
  const [tProvider, setTProvider] = useState('');
  const [completedOn, setCompletedOn] = useState(new Date().toISOString().slice(0, 10));
  const [effEval, setEffEval] = useState('');

  async function reload() {
    const res = await apiRequest<{
      data: { competencies: CompetencyRow[]; trainings: TrainingRow[] };
    }>('/api/v1/competency');
    if (res.ok) setData(res.data.data);
  }

  async function handleCreateComp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiRequest('/api/v1/competency', {
      method: 'POST',
      body: {
        userId,
        activityScope: scope.trim(),
        qualificationLevel: level.trim(),
        educationSummary: education.trim() || null,
        assessmentOutcome: outcome.trim(),
        assessedOn,
        expiresOn: expiresOn || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice('Competency assessment logged (awaiting authorization approval).');
    setScope('');
    setLevel('');
    await reload();
  }

  async function handleCreateTraining(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiRequest('/api/v1/competency/trainings', {
      method: 'POST',
      body: {
        userId: tUserId,
        courseTitle: courseTitle.trim(),
        providerName: tProvider.trim(),
        completedOn,
        effectivenessEval: effEval.trim() || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice('Training record added.');
    setCourseTitle('');
    setTProvider('');
    setEffEval('');
    await reload();
  }

  async function executeAuth() {
    if (!authAction) return;
    setBusy(true);
    setError(null);
    const res = await apiRequest(`/api/v1/competency/${authAction.id}/authorize`, {
      method: 'POST',
      body: { authorize: authAction.authorize },
    });
    setBusy(false);
    setAuthAction(null);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(
      authAction.authorize
        ? 'Personnel authorization granted.'
        : 'Personnel authorization revoked.',
    );
    await reload();
  }

  return (
    <div className="flex flex-col gap-6">
      {notice ? (
        <p
          role="status"
          className="bg-status-ok-bg text-status-ok rounded-lg p-3 text-sm font-medium"
        >
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}

      <section
        aria-label="Personnel competency and authorization matrix"
        tabIndex={0}
        className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2"
      >
        <div className="border-border flex items-center gap-2 border-b px-4 py-3">
          <Award size={18} className="text-royal-strong" aria-hidden="true" />
          <h2 className="text-navy text-sm font-semibold">
            Personnel competency &amp; authorization matrix
          </h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-border bg-bg text-muted border-b uppercase">
            <tr>
              <th className="px-4 py-2.5 font-medium">Personnel</th>
              <th className="px-4 py-2.5 font-medium">Activity scope</th>
              <th className="px-4 py-2.5 font-medium">Qualification / Outcome</th>
              <th className="px-4 py-2.5 font-medium">Assessed / Expires</th>
              <th className="px-4 py-2.5 font-medium">Authorization</th>
              {canAuthorize ? <th className="px-4 py-2.5 text-right font-medium">Action</th> : null}
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {data.competencies.length === 0 ? (
              <tr>
                <td colSpan={canAuthorize ? 6 : 5} className="text-muted px-4 py-6 text-center">
                  No competency assessments recorded yet.
                </td>
              </tr>
            ) : (
              data.competencies.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <div className="text-navy font-medium">{c.userName}</div>
                    <div className="text-muted text-[11px]">{c.userRole}</div>
                  </td>
                  <td className="text-navy px-4 py-3">{c.activityScope}</td>
                  <td className="px-4 py-3">
                    <div className="text-navy font-medium">{c.qualificationLevel}</div>
                    <div className="text-muted text-[11px]">
                      {c.assessmentOutcome}
                      {c.educationSummary ? ` · ${c.educationSummary}` : ''}
                    </div>
                  </td>
                  <td className="text-muted px-4 py-3 tabular-nums">
                    {formatCalendarDate(c.assessedOn)}
                    {c.expiresOn ? ` → ${formatCalendarDate(c.expiresOn)}` : ''}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        c.isAuthorized
                          ? 'bg-status-ok-bg text-status-ok'
                          : 'bg-status-due-bg text-status-due'
                      }`}
                    >
                      {c.isAuthorized
                        ? `Authorized (${c.authorizedByName ?? 'QA'})`
                        : c.revokedAt
                          ? 'Revoked'
                          : 'Pending approval'}
                    </span>
                  </td>
                  {canAuthorize ? (
                    <td className="px-4 py-3 text-right">
                      {c.isAuthorized ? (
                        <button
                          type="button"
                          onClick={() => setAuthAction({ id: c.id, authorize: false })}
                          className={buttonClasses('destructive')}
                        >
                          <ShieldOff size={13} aria-hidden="true" />
                          Revoke
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAuthAction({ id: c.id, authorize: true })}
                          className={buttonClasses('primary')}
                        >
                          <ShieldCheck size={13} aria-hidden="true" />
                          Authorize
                        </button>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {canManage ? (
          <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-5">
            <h2 className="text-navy mb-3 text-sm font-semibold">Record competency assessment</h2>
            <form onSubmit={(e) => void handleCreateComp(e)} className="grid gap-3 sm:grid-cols-2">
              <FormField id="cp-user" label="Staff member" required>
                <select
                  id="cp-user"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  className={selectClasses}
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.roleName})
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="cp-scope" label="Activity scope" required>
                <input
                  id="cp-scope"
                  type="text"
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                  placeholder="Dimensional / Pressure calibration"
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="cp-lvl" label="Qualification level" required>
                <input
                  id="cp-lvl"
                  type="text"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  placeholder="Lead Metrologist"
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="cp-edu" label="Education / certification">
                <input
                  id="cp-edu"
                  type="text"
                  value={education}
                  onChange={(e) => setEducation(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <FormField id="cp-out" label="Outcome" required>
                <input
                  id="cp-out"
                  type="text"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="cp-date" label="Assessed on" required>
                <input
                  id="cp-date"
                  type="date"
                  value={assessedOn}
                  onChange={(e) => setAssessedOn(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="cp-exp" label="Authorization expiry">
                <input
                  id="cp-exp"
                  type="date"
                  value={expiresOn}
                  onChange={(e) => setExpiresOn(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <div className="flex items-end">
                <button type="submit" disabled={busy} className={buttonClasses('primary')}>
                  Log competency
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {canManage ? (
          <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <BookOpen size={16} className="text-royal-strong" aria-hidden="true" />
              <h2 className="text-navy text-sm font-semibold">Log training &amp; effectiveness</h2>
            </div>
            <form
              onSubmit={(e) => void handleCreateTraining(e)}
              className="grid gap-3 sm:grid-cols-2"
            >
              <FormField id="tr-user" label="Trainee" required>
                <select
                  id="tr-user"
                  value={tUserId}
                  onChange={(e) => setTUserId(e.target.value)}
                  className={selectClasses}
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="tr-course" label="Course / SOP title" required>
                <input
                  id="tr-course"
                  type="text"
                  value={courseTitle}
                  onChange={(e) => setCourseTitle(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="tr-prov" label="Training provider" required>
                <input
                  id="tr-prov"
                  type="text"
                  value={tProvider}
                  onChange={(e) => setTProvider(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="tr-done" label="Completed on" required>
                <input
                  id="tr-done"
                  type="date"
                  value={completedOn}
                  onChange={(e) => setCompletedOn(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>
              <div className="sm:col-span-2">
                <FormField id="tr-eff" label="Training effectiveness evaluation">
                  <input
                    id="tr-eff"
                    type="text"
                    value={effEval}
                    onChange={(e) => setEffEval(e.target.value)}
                    placeholder="Observed practical benchmark completed cleanly"
                    className={inputClasses}
                  />
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <button type="submit" disabled={busy} className={buttonClasses('secondary')}>
                  Add training record
                </button>
              </div>
            </form>
          </section>
        ) : null}
      </div>

      <section
        aria-label="Training log"
        tabIndex={0}
        className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2"
      >
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-navy text-sm font-semibold">Training log</h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-border bg-bg text-muted border-b uppercase">
            <tr>
              <th className="px-4 py-2.5 font-medium">Completed</th>
              <th className="px-4 py-2.5 font-medium">Staff member</th>
              <th className="px-4 py-2.5 font-medium">Course</th>
              <th className="px-4 py-2.5 font-medium">Provider</th>
              <th className="px-4 py-2.5 font-medium">Effectiveness evaluation</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {data.trainings.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-muted px-4 py-6 text-center">
                  No training records logged yet.
                </td>
              </tr>
            ) : (
              data.trainings.map((t) => (
                <tr key={t.id}>
                  <td className="text-muted px-4 py-2.5 tabular-nums">
                    {formatCalendarDate(t.completedOn)}
                  </td>
                  <td className="text-navy px-4 py-2.5 font-medium">{t.userName}</td>
                  <td className="text-navy px-4 py-2.5">{t.courseTitle}</td>
                  <td className="text-muted px-4 py-2.5">{t.providerName}</td>
                  <td className="text-muted px-4 py-2.5">{t.effectivenessEval ?? 'Pending'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <ReauthDialog
        open={authAction !== null}
        actionLabel={
          authAction?.authorize
            ? 'authorize laboratory personnel competency'
            : 'revoke personnel authorization'
        }
        onVerified={executeAuth}
        onCancel={() => setAuthAction(null)}
      />
    </div>
  );
}
