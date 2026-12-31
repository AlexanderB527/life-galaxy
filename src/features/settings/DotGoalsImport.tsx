import { useState, type ChangeEvent } from 'react';
import { useData } from '../../app/store';
import { prepareDotGoals } from '../../domain/dotGoals';
import { HORIZON_LABELS } from '../../domain';

export function DotGoalsImport() {
  const { data, appendDotGoals } = useData();
  const [preview, setPreview] = useState<ReturnType<typeof prepareDotGoals> | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function readDraft(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !data || busy) return;
    setError('');
    setMessage('');
    setPreview(null);
    setBusy(true);
    try {
      if (file.size > 256_000) throw new Error('Файл черновиков слишком большой.');
      const raw: unknown = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      setPreview(prepareDotGoals(raw, data.spheres, data.goals));
    } catch (cause) {
      setError(cause instanceof SyntaxError ? 'Файл DOT должен быть корректным JSON.' : String(cause instanceof Error ? cause.message : cause));
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!preview?.goals.length || busy) return;
    setBusy(true);
    setError('');
    try {
      const count = await appendDotGoals(preview.goals);
      setMessage(`Добавлено целей: ${count}. Пропущено совпадений: ${preview.skipped + preview.goals.length - count}.`);
      setPreview(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось добавить цели.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="lg-card daily-stack" aria-labelledby="dot-goals-title">
      <h2 id="dot-goals-title">Черновики целей DOT</h2>
      <p className="lg-small">Новые цели добавляются в выбранные сферы после просмотра. Совпадающие названия в одной сфере пропускаются.</p>
      <div className="lg-field">
        <label htmlFor="dot-goal-file">Файл целей DOT (JSON)</label>
        <input id="dot-goal-file" className="lg-input" type="file" accept=".json,application/json"
          disabled={busy || !data} onChange={(event) => void readDraft(event)} />
      </div>
      {error && <p role="alert" className="lg-error">{error}</p>}
      {message && <p role="status">{message}</p>}
      {preview && (
        <div className="lg-card-soft daily-stack">
          <h3>Будет добавлено целей: {preview.goals.length}</h3>
          {preview.skipped > 0 && <p>Совпадений: {preview.skipped}.</p>}
          <ul className="daily-stack">
            {preview.goals.map((goal) => (
              <li key={goal.id} className="daily-break">
                <strong>{goal.title}</strong>
                <div>{data?.spheres.find((sphere) => sphere.id === goal.sphereId)?.name} · {HORIZON_LABELS[goal.horizon]}
                  {goal.targetDate && ` · ${goal.targetDate}`}
                </div>
                {goal.description && <p>{goal.description}</p>}
                {goal.stages.length > 0 && <ul>{goal.stages.map((stage) => <li key={stage.id}>{stage.title}</li>)}</ul>}
              </li>
            ))}
          </ul>
          <div className="lg-row">
            <button type="button" className="lg-btn lg-btn-primary" disabled={busy || !preview.goals.length}
              onClick={() => void apply()}>Добавить цели</button>
            <button type="button" className="lg-btn" disabled={busy} onClick={() => setPreview(null)}>Отмена</button>
          </div>
        </div>
      )}
    </section>
  );
}
