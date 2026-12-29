import { useState, type FormEvent } from 'react';
import { newId, nextSphereDefaults, nowIso, validateSphere, type Sphere } from '../../domain';
import { useData } from '../../app/store';
import { Modal } from './Modal';

interface SphereFormDialogProps {
  sphere?: Sphere;
  onClose: () => void;
  onSaved?: (sphere: Sphere) => void;
}

export function SphereFormDialog({ sphere, onClose, onSaved }: SphereFormDialogProps) {
  const { data, saveItem } = useData();
  const [name, setName] = useState(sphere?.name ?? '');
  const [description, setDescription] = useState(sphere?.description ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const titleId = 'gx-sphere-form-title';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const now = nowIso();
    const spheres = data?.spheres ?? [];
    const candidate: Sphere = sphere
      ? { ...sphere, name: name.trim(), description: description.trim(), updatedAt: now }
      : {
          id: newId(),
          name: name.trim(),
          description: description.trim(),
          ...nextSphereDefaults(spheres),
          archived: false,
          createdAt: now,
          updatedAt: now,
        };
    const validation = validateSphere(candidate);
    if (validation.length > 0) {
      setErrors(validation);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      await saveItem('spheres', candidate);
      onSaved?.(candidate);
      onClose();
    } catch (error) {
      setErrors([error instanceof Error ? error.message : String(error)]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal labelledBy={titleId} onClose={onClose}>
      <h2 id={titleId} className="gx-modal-title">
        {sphere ? 'Редактировать сферу' : 'Новая сфера'}
      </h2>
      <form className="gx-form" onSubmit={handleSubmit} noValidate>
        {errors.length > 0 && (
          <div role="alert" className="gx-form-errors lg-error">
            {errors.map((message, index) => (
              <p key={index}>{message}</p>
            ))}
          </div>
        )}
        <div className="lg-field">
          <label htmlFor="gx-sphere-name">Название</label>
          <input
            id="gx-sphere-name"
            className="lg-input"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            placeholder="Например, Карьера"
          />
        </div>
        <div className="lg-field">
          <label htmlFor="gx-sphere-description">Описание</label>
          <textarea
            id="gx-sphere-description"
            className="lg-textarea"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Зачем эта сфера важна"
          />
        </div>
        <div className="gx-modal-actions">
          <button type="button" className="lg-btn" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="lg-btn lg-btn-primary" disabled={busy}>
            Сохранить
          </button>
        </div>
      </form>
    </Modal>
  );
}
