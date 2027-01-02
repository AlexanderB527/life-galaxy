import { useId, useState, type FormEvent } from 'react';
import { useData } from '../../app/store';
import { createLifeEvent, journalEntry, type DateKey } from '../../domain';
import { checkInHref } from './checkIn';

export function DailyLifeReport({ date }: { date: DateKey }) {
  const { data, saveItem, removeItem } = useData();
  const id = useId();
  const [sphereId, setSphereId] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const spheres = data.spheres.filter(sphere => !sphere.archived);
  const journal = data.notes.filter(note => note.occurredOn === date && note.journalKind);
  const rest = journal.find(note => note.journalKind === 'rest');
  const logs = data.notes.filter(note => !note.journalKind && note.occurredOn === date)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const groups = new Map<string | null, typeof logs>();
  for (const log of logs) {
    const group = groups.get(log.sphereId) ?? [];
    group.push(log);
    groups.set(log.sphereId, group);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!spheres.some(sphere => sphere.id === sphereId)) {
      setError('Выберите сферу жизни.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await saveItem('notes', createLifeEvent(sphereId, date, text));
      setText('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="lg-card daily-stack" aria-labelledby={id}>
      <div className="lg-row">
        <h2 id={id}>Отчёт за день</h2>
        <a className="lg-btn" href={checkInHref(date)}>Рассказать агенту</a>
        <button type="button" className="lg-btn" aria-pressed={Boolean(rest)} onClick={async () => {
          try {
            setError('');
            if (rest) await removeItem('notes', rest.id);
            else await saveItem('notes', journalEntry('rest', date, 'День отдыха'));
          } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
        }}>{rest ? 'Отменить день отдыха' : 'Сегодня отдыхаю'}</button>
      </div>
      {journal.length > 0 && <details>
        <summary>Журнал действий</summary>
        <ul>{journal.map(entry => <li key={entry.id}><strong>{entry.title}</strong>
          {entry.body && <p className="daily-break" style={{ whiteSpace: 'pre-wrap' }}>{entry.body}</p>}
        </li>)}</ul>
      </details>}
      {groups.size > 0 && (
        <div className="daily-stack" aria-label="События по сферам">
          {[...groups].map(([key, events]) => (
            <section key={key ?? 'unassigned'}>
              <h3>{data.spheres.find(sphere => sphere.id === key)?.name ?? 'Без сферы'}</h3>
              <ul>
                {events.map(item => <li key={item.id} className="daily-break">
                  {item.title}{item.body && <p>{item.body}</p>}
                </li>)}
              </ul>
            </section>
          ))}
        </div>
      )}
      <form className="daily-stack" onSubmit={save} aria-label="Записать событие">
        {error && <p role="alert" className="lg-error">{error}</p>}
        <div className="lg-field">
          <label htmlFor={id + '-sphere'}>Сфера события</label>
          <select id={id + '-sphere'} className="lg-select" value={sphereId} onChange={event => setSphereId(event.target.value)} required>
            <option value="">Выберите сферу</option>
            {spheres.map(sphere => <option key={sphere.id} value={sphere.id}>{sphere.name}</option>)}
          </select>
        </div>
        <div className="lg-field">
          <label htmlFor={id + '-text'}>Что произошло?</label>
          <textarea id={id + '-text'} className="lg-textarea" rows={2} value={text} maxLength={300}
            onChange={event => setText(event.target.value)} placeholder="Например, сходил в зал" required />
        </div>
        <div><button type="submit" className="lg-btn lg-btn-primary" disabled={busy || !sphereId || !text.trim()}>Записать событие</button></div>
      </form>
    </section>
  );
}
