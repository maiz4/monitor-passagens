import { formatDateBR, formatDateTimeBR } from '../utils/links.js';

export function HistoryList({ runs }) {
  const recentRuns = Array.isArray(runs) ? runs.slice(0, 6) : [];

  return (
    <section className="panel" aria-labelledby="history-title">
      <div className="panel-header">
        <h2 id="history-title" className="panel-title">
          Histórico recente de checagens
        </h2>
      </div>

      {recentRuns.length === 0 ? (
        <p className="app-subtitle">
          Nenhuma execução registrada ainda. Rode <code className="mono">npm run monitor:demo</code>{' '}
          ou aguarde o agendamento do GitHub Actions.
        </p>
      ) : (
        <ul className="history-list">
          {recentRuns.map((run) => {
            const totalTrips = (run.results || []).reduce(
              (acc, item) => acc + (item.tripsFound || 0),
              0
            );
            const totalNew = (run.results || []).reduce(
              (acc, item) => acc + (item.newTripsDetected || 0),
              0
            );

            return (
              <li key={run.runAt} className="history-item">
                <div>
                  <strong className="mono">{formatDateTimeBR(run.runAt)}</strong>{' '}
                  <span style={{ color: 'var(--text-secondary)' }}>({run.mode || 'live'})</span>
                </div>
                <div>
                  {run.checkedCount} rota(s) • {totalTrips} horário(s) na grade •{' '}
                  <strong>{totalNew} alerta(s) novo(s)</strong>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
