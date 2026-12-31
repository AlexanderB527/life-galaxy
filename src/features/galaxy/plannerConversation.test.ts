import { describe, expect, it } from 'vitest';
import { dailyGoalFromDraft } from '../../domain';
import { buildPreview, localAnswer, parseAnswer, type Conversation, type PlannerContext } from './plannerConversation';

const context: PlannerContext = {
  sphereId: 'health', sphere: 'Здоровье', date: '2026-12-31',
  active: [], reserve: [], completed: [], tasks: [],
};
const chat: Conversation = { messages: [], input: '', pending: null, draft: null };
const run = { id: 'run', date: context.date, scopeId: context.sphereId, reserveIds: [] };

describe('помощник по дневным целям', () => {
  it('обсуждает квартал в контексте выбранной сферы и исключает цели по запросу', () => {
    const goal = dailyGoalFromDraft({ id: 'secret-id', sphereId: 'health', date: context.date,
      title: 'Пробный проект', subgoal: 'Собрать прототип', task: 'Запустить демо', status: 'active' });
    const quarter = { ...goal, dailyPlan: false, horizon: 'quarter' as const, description: 'Не передавать' };
    const scope = { ...context, strategy: [quarter] };
    const text = 'как можно структурировать цели? что можно взять за основу на квартал';
    const answer = localAnswer(text, chat, scope);
    expect(answer.reply).toContain(quarter.title);
    expect(answer.reply).toContain('Собрать прототип');
    expect(answer.draft).toBeUndefined();
    const { prompt } = buildPreview(text, chat, scope, true, true, true);
    expect(prompt).toContain(quarter.title);
    expect(prompt).toContain('Собрать прототип');
    expect(prompt).not.toContain('secret-id');
    expect(prompt).not.toContain('Не передавать');
    expect(buildPreview(text, chat, scope, false, false, false).prompt).not.toContain(quarter.title);
  });

  it('не показывает служебные вызовы вместо ответа', () => {
    const raw = '<｜｜DSML｜｜ calls>secret</｜｜DSML｜｜ calls>';
    expect(parseAnswer(raw, run, null, context).reply).not.toContain('secret');
  });
  it('уточняет результат и принимает ответ без повторной команды', () => {
    const question = localAnswer('Хочу больше двигаться', chat, context);
    expect(question.draft).toBeUndefined();
    const answer = localAnswer('Пройти 5000 шагов', {
      ...chat, messages: [{ role: 'assistant', text: question.reply }],
    }, context);
    expect(answer.draft).toMatchObject({ title: 'Пройти 5000 шагов', date: context.date });
    expect(answer.draft?.task).toContain('прогулку');
  });

  it('переносит на следующий календарный день и не меняет задачу', () => {
    const draft = localAnswer('Хочу прочитать главу', chat, context).draft!;
    const answer = localAnswer('Дата: завтра', { ...chat, draft }, context);
    expect(answer.draft).toEqual({ ...draft, date: '2027-01-01' });
  });

  it('игнорирует подмену сферы, статуса, идентификатора и некорректную дату', () => {
    const draft = localAnswer('Хочу погулять', chat, context).draft!;
    const json = JSON.stringify({ goal: {
      id: 'other', sphereId: 'other', status: 'completed', task: 'Выйти', date: '2026-02-31',
    } });
    expect(parseAnswer(json, run, draft, context).draft).toEqual({ ...draft, task: 'Выйти' });
    expect(parseAnswer(json, { ...run, scopeId: 'other' }, draft, context).draft).toBeUndefined();
    expect(parseAnswer(json, { ...run, adviceOnly: true }, draft, context).draft).toBeUndefined();
  });

  it('показывает обычный текст как ответ, не создавая цель', () => {
    expect(parseAnswer('Какой у вас срок?', run, null, context)).toEqual({ reply: 'Какой у вас срок?' });
  });
});
