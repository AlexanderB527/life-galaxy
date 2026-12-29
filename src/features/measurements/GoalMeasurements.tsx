import { useId, useState, type FormEvent } from 'react';
import {
  getMeasurementHistory,
  newId,
  nowIso,
  toDateKey,
  validateMeasurement,
  type Goal,
  type Measurement,
} from '../../domain';
import { useData } from '../../app/store';
import { ConfirmDialog } from '../galaxy/ConfirmDialog';
import { Modal } from '../galaxy/Modal';
import { MeasurementChart } from './MeasurementChart';
import './measurements.css';

interface GoalMeasurementsProps {
  goal: Goal;
  color?: string;
}

function parseMeasurementValue(raw: string): number {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed === '') return Number.NaN;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : Number.NaN;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatValue(value: number, unit: string): string {
  const unitText = unit.trim();
  return unitText ? `${value} ${unitText}` : String(value);
}

interface MeasurementRowProps {
  measurement: Measurement;
  goal: Goal;
  onUpdate: (measurement: Measurement) => Promise<void>;
  onDelete: (measurement: Measurement) => void;
}

function MeasurementRow({ measurement, goal, onUpdate, onDelete }: MeasurementRowProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '') || 'meas-row';
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [measuredOn, setMeasuredOn] = useState('');
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  function startEdit() {
    setValue(String(measurement.value));
    setMeasuredOn(measurement.measuredOn);
    setComment(measurement.comment);
    setErrors([]);
    setEditing(true);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const candidate: Measurement = {
      ...measurement,
      value: parseMeasurementValue(value),
      measuredOn,
      comment: comment.trim(),
      updatedAt: nowIso(),
    };
    const validation = validateMeasurement(candidate, goal);
    if (validation.length > 0) {
      setErrors(validation);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      await onUpdate(candidate);
      setEditing(false);
    } catch (error) {
      setErrors([errorText(error)]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="measurement-row" className="meas-row">
      <div className="meas-row-main">
        <span className="meas-value">{formatValue(measurement.value, goal.unit)}</span>
        <span className="meas-date">{measurement.measuredOn}</span>
        {measurement.comment && <span className="meas-comment">{measurement.comment}</span>}
      </div>
      <div className="meas-row-actions">
        <button
          type="button"
          className="lg-btn lg-btn-sm"
          data-testid="measurement-edit"
          aria-label="Редактировать измерение"
          onClick={startEdit}
        >
          Изменить
        </button>
        <button
          type="button"
          className="lg-btn lg-btn-sm lg-btn-danger"
          data-testid="measurement-delete"
          aria-label="Удалить измерение"
          onClick={() => onDelete(measurement)}
        >
          Удалить
        </button>
      </div>

      {editing && (
        <Modal labelledBy={`${uid}-edit-title`} onClose={() => setEditing(false)}>
          <h2 id={`${uid}-edit-title`} className="gx-modal-title">
            Редактировать измерение
          </h2>
          <form className="meas-edit-form" onSubmit={handleSave} noValidate>
            {errors.length > 0 && (
              <div role="alert" className="lg-error">
                {errors.map((message, index) => (
                  <p key={index}>{message}</p>
                ))}
              </div>
            )}
            <div className="meas-edit-grid">
              <div className="lg-field">
                <label htmlFor={`${uid}-value`}>Значение</label>
                <input
                  id={`${uid}-value`}
                  className="lg-input"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                />
              </div>
              <div className="lg-field">
                <label htmlFor={`${uid}-date`}>Дата измерения</label>
                <input
                  id={`${uid}-date`}
                  className="lg-input"
                  type="date"
                  value={measuredOn}
                  onChange={(event) => setMeasuredOn(event.target.value)}
                />
              </div>
              <div className="lg-field meas-edit-comment">
                <label htmlFor={`${uid}-comment`}>Комментарий</label>
                <input
                  id={`${uid}-comment`}
                  className="lg-input"
                  type="text"
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                />
              </div>
            </div>
            <div className="gx-modal-actions">
              <button
                type="button"
                className="lg-btn"
                onClick={() => {
                  setEditing(false);
                  setErrors([]);
                }}
              >
                Отмена
              </button>
              <button type="submit" className="lg-btn lg-btn-primary" disabled={busy}>
                Сохранить
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function GoalMeasurements({ goal, color = '#80b7ff' }: GoalMeasurementsProps) {
  const { data, saveItem, removeItem } = useData();
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '') || 'meas-form';
  const measurements = data?.measurements ?? [];
  const history = getMeasurementHistory(goal.id, measurements);

  const [value, setValue] = useState('');
  const [measuredOn, setMeasuredOn] = useState(() => toDateKey());
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Measurement | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const now = nowIso();
    const candidate: Measurement = {
      id: newId(),
      goalId: goal.id,
      value: parseMeasurementValue(value),
      measuredOn,
      comment: comment.trim(),
      createdAt: now,
      updatedAt: now,
    };
    const validation = validateMeasurement(candidate, goal);
    if (validation.length > 0) {
      setErrors(validation);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      await saveItem('measurements', candidate);
      setValue('');
      setComment('');
      setMeasuredOn(toDateKey());
      setActionError(null);
    } catch (error) {
      setErrors([errorText(error)]);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdate(updated: Measurement) {
    await saveItem('measurements', updated);
    setActionError(null);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    try {
      await removeItem('measurements', deleteTarget.id);
      setActionError(null);
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setDeleteTarget(null);
    }
  }

  return (
    <section className="meas-section" aria-label={`Измерения цели ${goal.title}`}>
      <h5 className="meas-title">Измерения</h5>

      {history.length > 0 ? (
        <MeasurementChart history={history} unit={goal.unit} color={color} />
      ) : (
        <p className="lg-muted lg-small meas-chart-empty">нет данных — добавьте первое измерение</p>
      )}

      <form data-testid="measurement-form" className="meas-form" onSubmit={handleAdd} noValidate>
        {errors.length > 0 && (
          <div role="alert" className="lg-error meas-errors">
            {errors.map((message, index) => (
              <p key={index}>{message}</p>
            ))}
          </div>
        )}
        <div className="meas-form-grid">
          <div className="lg-field">
            <label htmlFor={`${uid}-value`}>Значение</label>
            <input
              id={`${uid}-value`}
              className="lg-input"
              type="number"
              step="any"
              inputMode="decimal"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={goal.unit ? `в ${goal.unit}` : 'Число'}
            />
          </div>
          <div className="lg-field">
            <label htmlFor={`${uid}-date`}>Дата измерения</label>
            <input
              id={`${uid}-date`}
              className="lg-input"
              type="date"
              value={measuredOn}
              onChange={(event) => setMeasuredOn(event.target.value)}
            />
          </div>
          <div className="lg-field meas-form-comment">
            <label htmlFor={`${uid}-comment`}>Комментарий</label>
            <input
              id={`${uid}-comment`}
              className="lg-input"
              type="text"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Необязательно"
            />
          </div>
        </div>
        <div className="meas-row-actions">
          <button type="submit" className="lg-btn lg-btn-sm lg-btn-primary" disabled={busy}>
            Добавить измерение
          </button>
        </div>
      </form>

      <div data-testid="measurement-history" className="meas-history">
        {actionError && (
          <p role="alert" className="lg-error">
            {actionError}
          </p>
        )}
        {history.length === 0 ? (
          <p className="lg-muted lg-small">нет данных</p>
        ) : (
          history.map((measurement) => (
            <MeasurementRow
              key={measurement.id}
              measurement={measurement}
              goal={goal}
              onUpdate={handleUpdate}
              onDelete={setDeleteTarget}
            />
          ))
        )}
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title="Удалить измерение?"
          message={`Измерение от ${deleteTarget.measuredOn} со значением ${formatValue(deleteTarget.value, goal.unit)} будет удалено без возможности восстановления.`}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}
