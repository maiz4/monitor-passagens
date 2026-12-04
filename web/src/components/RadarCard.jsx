import { buildPlatformLinks, formatDateBR, formatDateTimeBR } from '../utils/links.js';

const STATUS_MAP = {
  available: { label: 'Disponível na grade', className: 'status-available' },
  waiting: { label: 'Aguardando liberação', className: 'status-waiting' },
  error: { label: 'Falha na última checagem', className: 'status-error' }
};

export function RadarCard({ target, snapshot, citySlugs, onRemove }) {
  const statusKey = snapshot?.status || 'waiting';
  const statusInfo = STATUS_MAP[statusKey] || STATUS_MAP.waiting;
  const links = snapshot?.links || buildPlatformLinks(target, citySlugs);
  const trips = Array.isArray(snapshot?.trips) ? snapshot.trips : [];

  return (
    <article className="radar-card">
      <div className="radar-card-top">
        <div>
          <h3 className="route-title">
            {target.origin} → {target.destination}
          </h3>
          <div className="route-meta">
            <span className="mono">{formatDateBR(target.date)}</span>
            {target.companyHint && <span>Viação ref.: {target.companyHint}</span>}
          </div>
        </div>

        <span className={`status-pill ${statusInfo.className}`}>{statusInfo.label}</span>
      </div>

      <div className="quota-note">
        <strong>ID Jovem:</strong> busque as <strong>2 vagas 100% gratuitas</strong> na emissão
        (Plano B: <strong>50% de desconto</strong> se a cota gratuita esgotar).
      </div>

      {trips.length > 0 ? (
        <div className="trips-grid">
          {trips.map((trip) => (
            <div key={trip.tripKey || trip.departureTime} className="trip-row">
              <div className="trip-info">
                <span className="trip-time mono">{trip.departureTime}</span>
                <span className="trip-detail">
                  {trip.company} • {trip.busClass}
                  {trip.arrivalTime ? ` • Chegada ${trip.arrivalTime}` : ''}
                </span>
              </div>

              <div className="platform-links">
                {links.progresso && (
                  <a
                    href={links.progresso}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary"
                  >
                    Progresso
                  </a>
                )}
                <a
                  href={links.clickbus}
                  target="_blank"
                  rel="noreferrer"
                  className={links.progresso ? 'btn btn-secondary' : 'btn btn-primary'}
                >
                  ClickBus
                </a>
                <a
                  href={links.buson}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary"
                >
                  Buson
                </a>
                <a
                  href={links.blablacar}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary"
                >
                  BlaBlaCar
                </a>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="platform-links" style={{ marginBottom: '12px' }}>
          {links.progresso && (
            <a href={links.progresso} target="_blank" rel="noreferrer" className="btn btn-secondary">
              Abrir Progresso
            </a>
          )}
          <a href={links.clickbus} target="_blank" rel="noreferrer" className="btn btn-secondary">
            Abrir ClickBus
          </a>
          <a href={links.buson} target="_blank" rel="noreferrer" className="btn btn-secondary">
            Abrir Buson
          </a>
          <a href={links.blablacar} target="_blank" rel="noreferrer" className="btn btn-secondary">
            Abrir BlaBlaCar
          </a>
        </div>
      )}

      <div className="card-footer">
        <span>Última checagem: {formatDateTimeBR(snapshot?.lastCheckedAt)}</span>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => onRemove(target.id)}
          aria-label={`Remover ${target.origin} para ${target.destination}`}
        >
          Remover do radar
        </button>
      </div>
    </article>
  );
}
