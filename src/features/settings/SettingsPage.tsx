import { UpdatePanel } from '../updates/UpdatePanel';

export function SettingsPage() {
  return (
    <section className="lg-page" aria-labelledby="settings-title">
      <div className="lg-page-head">
        <div>
          <h1 id="settings-title">Настройки</h1>
          <p className="lg-page-subtitle">Данные, резервная копия и обновления приложения</p>
        </div>
      </div>
      <UpdatePanel />
      <div className="lg-empty">Резервное копирование и данные в разработке.</div>
    </section>
  );
}
