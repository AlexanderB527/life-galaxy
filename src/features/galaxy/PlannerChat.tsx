import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useData } from '../../app/store';
import { isGoalScheduled, journalEntry, type DateKey, type Sphere } from '../../domain';
import { scopeVersion, type PlannerChange } from '../../domain/plannerChanges';
import { DailyDraftFields } from './DailyDraftFields';
import { Modal } from './Modal';
import { prefersOpenCode, savePlannerMode, submitPlannerPrompt, supportsPlannerTransport } from './plannerClient';
import {
  buildPreview, conversationKey, localAnswer, parseAnswer, readConversation, writeConversation, readMemory, saveMemory, progressReport, scopedGoals,
  type Answer, type Conversation, type Message, type PlannerContext, type PlannerRun, type Proposal,
} from './plannerConversation';
import './plannerChat.css';

interface ChatProps {
  sphereId?: string;
  level?: 'galaxy' | 'arm' | 'sphere';
  focusId?: string;
  checkIn?: boolean;
  date: DateKey;
  onClose: () => void;
  initialDraft?: Proposal;
  onFill?: (proposal: Proposal) => void;
}

export function PlannerChat(props: ChatProps) {
  const { data } = useData();
  const spheres = data?.spheres.filter((sphere) => !sphere.archived) ?? [];
  const [scope, setScope] = useState(props.sphereId ?? spheres[0]?.id);
  const sphere = spheres.find((item) => item.id === scope);
  const focus = props.focusId ? data?.goals.find(g => g.id === props.focusId && g.sphereId === scope) : undefined;
  const thread = props.focusId ? 'goal.' + props.focusId : props.level ?? 'sphere';
  const heading = props.checkIn ? 'Как прошёл день?' : props.focusId ? 'Чат цели' : props.level === 'galaxy' ? 'Чат галактики' :
    props.level === 'arm' ? 'Чат рукава' : 'Чат созвездия';
  const title = useId();
  return (
    <Modal labelledBy={title} onClose={props.onClose} className="planner-chat" testId="daily-goal-panel">
      <header className="chat-header">
        <h2 id={title}>{heading}</h2>
        <button type="button" className="lg-btn lg-btn-ghost" onClick={props.onClose}>Закрыть</button>
      </header>
      {props.focusId && !focus ? <p>Цель недоступна.</p> : sphere ? <Thread key={conversationKey(sphere.id, props.date, props.checkIn ? 'check-in' : thread)} {...props}
        thread={thread} focusTitle={focus?.title}
        sphere={sphere} spheres={spheres} onScope={setScope} /> :
        <p>Для планирования нужна активная сфера.</p>}
    </Modal>
  );
}

interface ThreadProps extends ChatProps {
  thread: string;
  focusTitle?: string;
  sphere: Sphere;
  spheres: Sphere[];
  onScope: (id: string) => void;
}

function Thread({ date, sphere, spheres, onScope, initialDraft, onFill, onClose, thread, focusId, focusTitle, checkIn }: ThreadProps) {
  const { data, saveDailyGoal, applyPlannerChange } = useData();
  const conversation = checkIn ? 'check-in' : thread;
  const key = conversationKey(sphere.id, date, conversation);
  const archiveKey = key + '.answers';
  const directSend = thread === 'galaxy';
  const [answers, setAnswers] = useState<{ question: string; reply: string }[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(archiveKey) ?? '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [archiveError, setArchiveError] = useState(false);
  const handoff = Boolean(initialDraft);
  const [saved] = useState(() => readConversation(sphere.id, date, handoff, conversation));
  const [chat, setChat] = useState(() => {
    if (!initialDraft || (saved.pending && saved.draft?.id === initialDraft.id)) return saved;
    if (saved.pending) return { ...saved, draft: initialDraft };
    return { ...saved, draft: initialDraft, input: initialDraft.title.trim() ? 'Помоги заполнить цель' : '' };
  });
  const [remote, setRemote] = useState(() => chat.pending ? supportsPlannerTransport() : prefersOpenCode());
  const [includeGoals, setIncludeGoals] = useState(true);
  const [includeHistory, setIncludeHistory] = useState(true);
  const [includeDraft, setIncludeDraft] = useState(true);
  const [preview, setPreview] = useState<ReturnType<typeof buildPreview> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [memory, setMemory] = useState(readMemory);
  const [editingMemory, setEditingMemory] = useState(false);
  const [memoryText, setMemoryText] = useState(memory);
  const [includeMemory, setIncludeMemory] = useState(Boolean(memory));
  const [change, setChange] = useState<PlannerChange[]>();
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(chat);
  const { messages, pending, draft } = chat;
  const locked = busy || Boolean(preview || pending || change);
  const mounted = useRef(true);

  useEffect(() => {
    const box = log.current;
    if (!box) return;
    const last = box.lastElementChild;
    box.scrollTop = last && last.clientHeight > box.clientHeight
      ? box.scrollHeight - last.clientHeight - 24 : box.scrollHeight;
  }, [messages, busy]);

  useEffect(() => {
    mounted.current = true;
    input.current?.focus();
    return () => { mounted.current = false; };
  }, []);

  if (!data) return null;
  const scope = { data, sphereId: sphere.id, level: focusId ? 'goal' : thread, focusId };
  const visibleGoals = scopedGoals(scope);
  const goals = visibleGoals.filter(goal => goal.dailyPlan);
  const context: PlannerContext = {
    ...scope, checkIn, memory: includeMemory ? memory : undefined,
    overview: thread === 'galaxy' ? spheres.map(item => {
      const list = data.goals.filter(g => g.sphereId === item.id && g.status === 'active' && !isGoalScheduled(g, date));
      const late = list.filter(g => g.targetDate && g.targetDate < date);
      return item.name + ' · В работе ' + list.length + ' · Просрочено ' + late.length;
    }) : undefined,
    sphere: sphere.name, date, tasks: data.tasks,
    strategy: visibleGoals.filter(goal => !goal.dailyPlan && goal.status === 'active'),
    active: goals.filter((goal) => goal.status === 'active' && !isGoalScheduled(goal, date) && goal.targetDate === date),
    completed: goals.filter((goal) => goal.status === 'completed' && goal.targetDate === date),
    reserve: goals.filter((goal) => goal.status === 'reserve'),
  };

  function commit(changes: Partial<Conversation>, ...entries: Message[]) {
    if (!mounted.current) return;
    const current = latest.current;
    const next = { ...current, ...changes };
    if (entries.length) next.messages = [...current.messages, ...entries].slice(-60);
    latest.current = next;
    setChat(next);
    try {
      writeConversation(key, next, current, handoff);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  function answer(result: Answer, question?: string) {
    if (result.change) setChange(Array.isArray(result.change) ? result.change : [result.change]);
    const entries: Message[] = [];
    if (question) entries.push({ role: 'user', text: question });
    entries.push({ role: 'assistant', text: result.reply });
    commit({ input: '', pending: null, draft: result.draft ?? draft }, ...entries);
    const request = question ?? latest.current.messages.findLast(message => message.role === 'user')?.text;
    if (request) {
      const next = [...answers, { question: request, reply: result.reply }];
      setAnswers(next);
      try {
        localStorage.setItem(archiveKey, JSON.stringify(next));
        setArchiveError(false);
      } catch {
        setArchiveError(true);
      }
    }
  }

  async function applyChange() {
    if (!change || busy) return;
    setBusy(true);
    setError('');
    try {
      await applyPlannerChange(change);
      setChange(undefined);
      commit({}, { role: 'assistant', text: 'Изменения сохранены.\n' + change.flatMap(item => item.summary).join('\n') });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  function send(text: string) {
    text = text.trim();
    if (!text || locked) return;
    setError('');
    const remember = text.match(/^запомни[,:]?\s+(.+)$/i);
    if (remember) {
      const next = [memory, remember[1]].filter(Boolean).join('\n');
      if (next.length > 1000) {
        setError('В общей памяти не хватает места. Отредактируйте сохранённые факты.');
        return;
      }
      setMemoryText(next);
      setEditingMemory(true);
      return;
    }
    if (/^сегодня отдыхаю[.!]?$/i.test(text)) {
      const note = journalEntry('rest', date, 'День отдыха');
      if (data?.notes.some(item => item.id === note.id)) {
        answer({ reply: 'День отдыха уже записан.' }, text);
        return;
      }
      if (!data) return;
      answer({ reply: 'Записать день отдыха?', change: {
        sphereId: sphere.id, version: scopeVersion(data, sphere.id), note,
        summary: ['День отдыха · ' + date],
      } }, text);
      return;
    }
    if (remote) {
      const request = buildPreview(text, retryQuestion && text === previous.text
        ? { ...chat, messages: messages.slice(0, -2) } : chat, context, includeGoals, includeHistory, includeDraft);
      if (new TextEncoder().encode(JSON.stringify({ id: request.run.id, prompt: request.prompt })).length > 16_384) {
        setError('Запрос слишком длинный. Отключите историю или цели и задачи либо сократите сообщение.');
        return;
      }
      if (directSend) {
        void sendRemote(request.run, request.prompt, request.message);
      } else {
        commit({ input: text });
        setPreview(request);
      }
      return;
    }
    answer(localAnswer(text, chat, context), text);
    input.current?.focus();
  }

  async function sendRemote(run: PlannerRun, prompt?: string, message = chat.input) {
    if (busy) return;
    if (prompt) {
      commit({ pending: run, input: '' }, { role: 'user', text: message });
      setPreview(null);
    }
    setBusy(true);
    setError('');
    try {
      const result = await submitPlannerPrompt(run.id, prompt);
      answer(parseAnswer(result, run, draft, context));
    } catch (reason) {
      setError(reason instanceof TypeError || reason instanceof DOMException
        ? 'Связь прервалась. Попробуйте восстановить ответ без повторной отправки.'
        : reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || locked) return;
    if (onFill) {
      onFill(draft);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await saveDailyGoal(draft, draft.fromReserve ? 'reserve' : undefined);
      const text = draft.status === 'reserve' ? 'Цель добавлена в резерв.' : 'Цель добавлена в работу.';
      commit({ draft: null }, { role: 'assistant', text: text + ' «' + draft.title + '»' });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  const starters = draft ? (draft.subgoal && draft.task ? [] : ['Предложи подцель и задачу', 'Обзор дня']) :
    remote ? ['Что взять на квартал?', 'С чего начать сегодня?', 'Создай цель'] :
      ['Создай цель', 'План на день', 'Выбери из резерва'];
  const previous = messages.at(-2);
  const retryQuestion = previous?.role === 'user' &&
    /^(Могу помочь составить цель|Локальные команды поддерживают)/.test(messages.at(-1)?.text ?? '');
  return (
    <>
      <div className="chat-context">
        {(thread !== 'galaxy' || !remote) && <select aria-label="Сфера" className="lg-input" disabled={handoff || Boolean(focusId) || locked} value={sphere.id} onChange={(event) => onScope(event.target.value)}>
          {spheres.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>}
        {supportsPlannerTransport() && <select aria-label="Режим" className="lg-input" disabled={locked} value={remote ? 'remote' : 'local'} onChange={(event) => {
          const next = event.target.value === 'remote';
          setRemote(next);
          savePlannerMode(next);
          setError('');
        }}>
          <option value="local">Локальные команды</option>
          <option value="remote">DeepSeek · OpenCode Go</option>
        </select>}
      </div>
      {focusTitle && <strong className="chat-focus">{focusTitle}</strong>}
      <div className="chat-info">
        <span>{date.split('-').reverse().join('.')} · В работе {visibleGoals.filter(g => g.status === 'active' && !isGoalScheduled(g, date)).length} · В резерве {context.reserve.length}</span>
        {messages.length > 0 && !locked && <button className="lg-btn lg-btn-ghost" onClick={() => setClearing(!clearing)}>Очистить чат</button>}
      </div>
      {!locked && <div className="chat-tools">
        <button type="button" className="lg-btn" onClick={() =>
          commit({}, { role: 'user', text: 'Прогресс целей' }, { role: 'assistant', text: progressReport(context) })
        }>Прогресс целей</button>
        <button type="button" className="lg-btn" aria-expanded={editingMemory} onClick={() => { setMemoryText(memory); setEditingMemory(!editingMemory); }}>Общая память</button>
      </div>}
      {editingMemory && !locked && <form className="chat-memory" onSubmit={(event) => {
        event.preventDefault();
        const value = memoryText.trim();
        try {
          saveMemory(value);
          setMemory(value);
          if (/^запомни[,:]?\s+/i.test(chat.input.trim())) commit({ input: '' });
          setEditingMemory(false);
          setIncludeMemory(Boolean(value));
          setError('');
        } catch { setError('Не удалось сохранить память в браузере.'); }
      }}>
        <label>Для всех чатов и дат
          <textarea className="lg-input" name="facts" maxLength={1000} rows={3} value={memoryText} onChange={(event) => setMemoryText(event.target.value)}
            placeholder="Например, по будням у меня есть 30 минут. Чтобы очистить память, сохраните пустое поле." />
        </label>
        <small>Хранится на устройстве. Включается в предпросмотр ИИ, пока стоит галочка. Для удаления сохраните пустое поле.</small>
        <button className="lg-btn">Сохранить память</button>
      </form>}
      {clearing && <div className="chat-actions">
        <span>Удалить переписку за день? Архив ответов сохранится.</span>
        <button className="lg-btn" onClick={() => setClearing(false)}>Отмена</button>
        <button className="lg-btn lg-btn-danger" onClick={() => { commit({ messages: [], input: '' }); setClearing(false); }}>Удалить переписку</button>
      </div>}
      <details>
        <summary>Архив ответов ({answers.length})</summary>
        <div className="chat-log" aria-label="Архив ответов" tabIndex={0}>
          {answers.length === 0 && <p>Здесь появятся новые ответы этого чата за выбранный день.</p>}
          {answers.map(({ question, reply }, index) =>
            <div className="chat-bubble assistant" key={index}><strong>{question}</strong><div>{reply}</div></div>)}
          {answers.length > 0 && <button type="button" className="lg-btn" onClick={() => {
            try {
              localStorage.removeItem(archiveKey);
              setAnswers([]);
              setArchiveError(false);
            } catch {
              setArchiveError(true);
            }
          }}>Очистить архив ответов</button>}
        </div>
      </details>
      {archiveError && <p role="alert">Браузер не смог обновить архив ответов.</p>}
      <div className={draft && !preview ? 'chat-body has-draft' : 'chat-body'}>
        <div className="chat-thread">
          <div className="chat-log" hidden={Boolean(preview) && messages.length === 0} ref={log} role="log" aria-label="Переписка с агентом" tabIndex={0}>
            {messages.length === 0 && !preview && <div className="chat-welcome">
              <strong>{checkIn ? 'Что удалось сегодня?' : draft ? 'Помогу уточнить цель' : remote ? 'Что хотите обсудить?' : 'Локальные команды'}</strong>
              <p>{checkIn ? 'Расскажите, что произошло. Агент уточнит детали и предложит записи для сфер и обновления целей.' : draft ? 'Предложу подцель и конкретное действие. Вы сможете изменить их до сохранения.' :
                remote ? 'Опишите цели или спросите, с чего начать.' :
                  'Без подключения к ИИ. Составьте цель, посмотрите план на день или запросите обзор квартала.'}</p>
            </div>}
            {messages.map((message, index) => (
              <div className={'chat-bubble ' + message.role} key={index}>
                <strong>{message.role === 'user' ? 'Вы' : 'Агент'}</strong>
                <div role={!busy && index === messages.length - 1 && message.role === 'assistant' ? 'status' : undefined}>{message.text}</div>
              </div>
            ))}
            {busy && <p role="status">{pending ? 'Жду ответ OpenCode Go…' : 'Сохраняю…'}</p>}
          </div>
          {change ? (
            <section className="chat-change" aria-label="Предложение агента">
              <h3>Подтвердите изменения</h3>
              {change.flatMap(item => item.summary).map((line, index) => <p key={index}>{line}</p>)}
              <div className="chat-actions">
                <button disabled={busy} className="lg-btn" onClick={() => { setChange(undefined); setError(''); }}>Отклонить</button>
                <button disabled={busy} className={'lg-btn ' + (change.some(item => item.remove) ? 'lg-btn-danger' : 'lg-btn-primary')} onClick={() => void applyChange()}>
                  {change.some(item => item.remove) ? 'Удалить цель' : 'Применить изменения'}
                </button>
              </div>
            </section>
          ) : preview ? (
            <section className="chat-preview" aria-label="Данные запроса OpenCode Go">
              <h3>Отправить в OpenCode Go</h3>
              <p className="chat-preview-message">{preview.message}</p>
              {preview.reduced && <p>Часть истории или целей не поместилась в запрос.</p>}
              <details>
                <summary>Какой контекст отправится</summary>
                <pre className="daily-goal-preview">{JSON.stringify(preview.context, null, 1)}</pre>
              </details>
              {preview.hasCustomInstruction && <a href="#/settings">Моя инструкция в настройках</a>}
              <div className="chat-actions">
                <button className="lg-btn" onClick={() => setPreview(null)}>Отмена</button>
                <button className="lg-btn lg-btn-primary" onClick={() => void sendRemote(preview.run, preview.prompt)}>Подтвердить и отправить</button>
              </div>
            </section>
          ) : pending ? (
            !busy && <div className="chat-actions">
              {handoff && pending.id === saved.pending?.id && saved.draft?.id !== initialDraft?.id
                ? <span>Есть запрос из другой формы. Откройте её для восстановления ответа.</span>
                : <button className="lg-btn" onClick={() => void sendRemote(pending)}>Восстановить ответ</button>}
              <button className="lg-btn" onClick={() => {
                setError('');
                commit({ pending: null, draft: initialDraft ?? draft, input: messages.at(-1)?.text ?? '' });
              }}>Закрыть запрос</button>
            </div>
          ) : (
            <form className="chat-compose" onSubmit={(event) => { event.preventDefault(); send(chat.input); }}>
              {!chat.input && retryQuestion && supportsPlannerTransport() && <button type="button" className="lg-btn" onClick={() => {
                setRemote(true);
                savePlannerMode(true);
                commit({ input: previous.text });
                input.current?.focus();
              }}>Обсудить последний вопрос с ИИ</button>}
              {!chat.input && starters.length > 0 && <div className="chat-starters">
                {starters.map((text) => <button key={text} type="button" className="lg-btn" disabled={locked} onClick={() => send(text)}>{text}</button>)}
              </div>}
              {remote && <div className="chat-options">
                {memory && <label><input type="checkbox" checked={includeMemory} onChange={(event) => setIncludeMemory(event.target.checked)} /> Общая память</label>}
                <label><input type="checkbox" checked={includeGoals} onChange={(event) => setIncludeGoals(event.target.checked)} /> Цели и задачи{thread === 'galaxy' ? ' и сводка сфер' : ' сферы'}</label>
                {messages.length > 0 && <label><input type="checkbox" checked={includeHistory} onChange={(event) => setIncludeHistory(event.target.checked)} /> Последние 6 сообщений</label>}
                {draft && <label><input type="checkbox" checked={includeDraft} onChange={(event) => setIncludeDraft(event.target.checked)} /> Черновик</label>}
                {draft && !includeDraft && <span>Только совет. В истории могут быть детали цели.</span>}
              </div>}
              <textarea rows={thread === 'galaxy' ? 3 : 1} aria-label="Сообщение агенту" className="lg-input" ref={input} value={chat.input} maxLength={1000} disabled={locked}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={remote ? 'Опишите цели своими словами. Агент уточнит детали.' : draft ? 'Например, «Задача: …»' : 'Напишите команду'} onChange={(event) => commit({ input: event.target.value })} />
              <button className="lg-btn lg-btn-primary" disabled={locked || !chat.input.trim()}>{/^запомни[,:]?\s+/i.test(chat.input.trim()) ? 'В общую память' : remote && !directSend ? 'Предпросмотр запроса' : 'Отправить'}</button>
            </form>
          )}
        </div>
        {draft && !preview && (
          <form className="chat-draft" onSubmit={save} aria-label="Черновик дневной цели">
            <h3>Черновик цели</h3>
            <fieldset className="daily-goal-fields" disabled={locked}>
              <DailyDraftFields draft={draft} onChange={(next) => commit({ draft: next })} />
              <div className="chat-actions">
                <button type="button" className="lg-btn" onClick={() => {
                  if (handoff) return onClose();
                  commit({ draft: null }, { role: 'assistant', text: 'Черновик отклонён.' });
                }}>Отклонить</button>
                <button className="lg-btn lg-btn-primary" formNoValidate={handoff}>{handoff ? 'Перенести в форму' : 'Применить'}</button>
              </div>
            </fieldset>
          </form>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {storageError && <p role="alert">Браузер не смог сохранить переписку. Она доступна до закрытия чата.</p>}
    </>
  );
}
