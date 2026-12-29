import { Modal } from './Modal';

interface ConfirmDialogProps {
  titleId?: string;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  titleId = 'gx-confirm-title',
  title,
  message,
  confirmLabel = 'Удалить',
  cancelLabel = 'Отмена',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal role="alertdialog" labelledBy={titleId} describedBy={`${titleId}-desc`} onClose={onCancel}>
      <h2 id={titleId} className="gx-modal-title">
        {title}
      </h2>
      <p id={`${titleId}-desc`} className="lg-muted gx-modal-text">
        {message}
      </p>
      <div className="gx-modal-actions">
        <button type="button" className="lg-btn" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className="lg-btn lg-btn-danger"
          onClick={() => {
            void onConfirm();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
