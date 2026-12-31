import type { Proposal } from './plannerConversation';

export function DailyDraftFields({ draft, onChange }: { draft: Proposal; onChange: (draft: Proposal) => void }) {
  return (
    <>
      <label>Название цели
        <input className="lg-input" value={draft.title} required onChange={(event) => onChange({ ...draft, title: event.target.value })} />
      </label>
      <div className="draft-calendar">
        <label>Дата
          <input className="lg-input" type="date" value={draft.date} required onChange={(event) => onChange({ ...draft, date: event.target.value })} />
        </label>
        {!draft.fromReserve && <label>Статус
          <select className="lg-input" value={draft.status} onChange={(event) => onChange({ ...draft, status: event.target.value === 'reserve' ? 'reserve' : 'active' })}>
            <option value="active">В работу</option>
            <option value="reserve">В резерв</option>
          </select>
        </label>}
      </div>
      <label>Подцель
        <input className="lg-input" value={draft.subgoal} required={draft.status === 'active'} onChange={(event) => onChange({ ...draft, subgoal: event.target.value })} />
      </label>
      <label>Связанная задача
        <input className="lg-input" value={draft.task} required={draft.status === 'active'} onChange={(event) => onChange({ ...draft, task: event.target.value })} />
      </label>
    </>
  );
}
