import { useEffect, useMemo, useState } from 'react';
import { RadarForm } from './components/RadarForm.jsx';
import { RadarCard } from './components/RadarCard.jsx';
import { HistoryList } from './components/HistoryList.jsx';
import { slugifyFallback } from './utils/links.js';

const STORAGE_KEY = 'monitor_passagens_custom_targets_v1';

export default function App() {
  const [repoTargets, setRepoTargets] = useState([]);
  const [customTargets, setCustomTargets] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [removedIds, setRemovedIds] = useState([]);
  const [citySlugs, setCitySlugs] = useState({});
  const [history, setHistory] = useState({ lastRunAt: null, targetsStatus: {}, runs: [] });
  const [copiedJson, setCopiedJson] = useState(false);

  useEffect(() => {
    async function loadDashboardData() {
      try {
        const [targetsRes, slugsRes, historyRes] = await Promise.all([
          fetch('./data/targets.json'),
          fetch('./data/city-slugs.json'),
          fetch('./data/history.json')
        ]);

        if (targetsRes.ok) {
          const tData = await targetsRes.json();
          setRepoTargets(Array.isArray(tData.targets) ? tData.targets : []);
        }
        if (slugsRes.ok) {
          setCitySlugs(await slugsRes.json());
        }
        if (historyRes.ok) {
          setHistory(await historyRes.json());
        }
      } catch {
        // Fallback gracioso caso rode sem arquivos estáticos gerados
      }
    }

    loadDashboardData();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customTargets));
    } catch {
      // Ignora erro de quota
    }
  }, [customTargets]);

  const cityOptions = useMemo(() => {
    return Object.values(citySlugs)
      .map((entry) => entry.displayName)
      .filter(Boolean);
  }, [citySlugs]);

  const allTargets = useMemo(() => {
    const merged = [...customTargets, ...repoTargets];
    const seen = new Set();
    return merged.filter((item) => {
      if (!item || removedIds.includes(item.id) || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [customTargets, repoTargets, removedIds]);

  const stats = useMemo(() => {
    let available = 0;
    let waiting = 0;
    for (const target of allTargets) {
      const st = history.targetsStatus?.[target.id]?.status;
      if (st === 'available') available += 1;
      else waiting += 1;
    }
    return { total: allTargets.length, available, waiting };
  }, [allTargets, history]);

  function handleAddTarget({ origin, destination, date }) {
    const id = `${slugifyFallback(origin)}-${slugifyFallback(destination)}-${date}`;
    if (allTargets.some((t) => t.id === id)) {
      return false;
    }

    const newTarget = {
      id,
      origin,
      destination,
      date,
      companyHint: 'Progresso',
      active: true,
      createdAt: new Date().toISOString()
    };

    setRemovedIds((prev) => prev.filter((item) => item !== id));
    setCustomTargets((prev) => [newTarget, ...prev]);
    return true;
  }

  function handleRemoveTarget(id) {
    setCustomTargets((prev) => prev.filter((t) => t.id !== id));
    setRemovedIds((prev) => [...prev, id]);
  }

  async function handleCopyTargetsJson() {
    const payload = JSON.stringify(
      { updatedAt: new Date().toISOString(), targets: allTargets },
      null,
      2
    );
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2500);
    } catch {
      setCopiedJson(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <span className="header-badge">ID Jovem 100% &amp; 50% • Monitoramento Automático</span>
        <h1>Datas no Radar</h1>
        <p className="app-subtitle">
          Acompanhe a abertura de passagens na grade e receba alertas fora do site por horário de
          saída para garantir sua cota gratuita.
        </p>
      </header>

      <section className="stats-row" aria-label="Resumo do radar">
        <div className="stat-card">
          <span className="stat-label">No radar</span>
          <span className="stat-value mono">{stats.total}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Na grade</span>
          <span className="stat-value mono">{stats.available}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Aguardando</span>
          <span className="stat-value mono">{stats.waiting}</span>
        </div>
      </section>

      <RadarForm cityOptions={cityOptions} onAddTarget={handleAddTarget} />

      <section aria-labelledby="saved-radar-title" style={{ marginBottom: '20px' }}>
        <div className="panel-header">
          <h2 id="saved-radar-title" className="panel-title">
            Trechos e datas acompanhadas
          </h2>
          <button type="button" className="btn btn-secondary" onClick={handleCopyTargetsJson}>
            {copiedJson ? 'targets.json copiado!' : 'Copiar targets.json'}
          </button>
        </div>

        <div className="radar-list">
          {allTargets.map((target) => (
            <RadarCard
              key={target.id}
              target={target}
              snapshot={history.targetsStatus?.[target.id]}
              citySlugs={citySlugs}
              onRemove={handleRemoveTarget}
            />
          ))}
        </div>
      </section>

      <HistoryList runs={history.runs} />
    </main>
  );
}
