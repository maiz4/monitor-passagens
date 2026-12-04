import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { fetchRouteAvailability } from './services/fetcher.js';
import { parseTrips } from './services/parser.js';
import { buildPlatformLinks } from './services/linkBuilder.js';
import { sendNotification } from './services/notifier.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const MAX_HISTORY_RUNS = 50;

/**
 * Loads key=value pairs from a local .env file without overwriting
 * variables already defined in process.env.
 * @param {string} envPath
 */
async function loadDotEnv(envPath) {
  try {
    const content = await fs.readFile(envPath, 'utf-8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIndex = line.indexOf('=');
      if (eqIndex <= 0) continue;
      const key = line.slice(0, eqIndex).trim();
      let value = line.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  } catch {
    // .env is optional
  }
}

async function readJson(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJson(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
}

/**
 * Orchestrates the full monitoring cycle:
 * reads targets, queries availability, detects newly released trips per departure time,
 * dispatches off-site notifications, persists anti-spam/history state, and syncs web data.
 * @param {object} [options]
 */
export async function runMonitor(options = {}) {
  const rootDir = options.rootDir || ROOT_DIR;
  const nowIso = options.nowIso || new Date().toISOString();
  const mode = options.mode || process.env.MONITOR_MODE || 'live';

  const targetsPath = path.join(rootDir, 'src/config/targets.json');
  const slugsPath = path.join(rootDir, 'src/config/city-slugs.json');
  const lastAlertPath = path.join(rootDir, 'src/state/last-alert.json');
  const historyPath = path.join(rootDir, 'src/state/history.json');

  const targetsDoc = await readJson(targetsPath, { targets: [] });
  const citySlugs = await readJson(slugsPath, {});
  const lastAlert = await readJson(lastAlertPath, { updatedAt: null, notifiedTrips: {} });
  const history = await readJson(historyPath, {
    lastRunAt: null,
    mode: null,
    targetsStatus: {},
    runs: []
  });

  const targets = Array.isArray(targetsDoc.targets) ? targetsDoc.targets : [];
  const activeTargets = targets.filter((t) => t && t.active !== false);

  const runSummary = {
    runAt: nowIso,
    mode,
    checkedCount: activeTargets.length,
    alertsSent: 0,
    results: []
  };

  for (const target of activeTargets) {
    const links = buildPlatformLinks(target, citySlugs);
    const fetchResult = await fetchRouteAvailability(target, {
      mode,
      sourceUrl: options.sourceUrl,
      fetchImpl: options.fetchImpl
    });

    if (!fetchResult.ok) {
      const errorEntry = {
        targetId: target.id,
        route: `${target.origin} → ${target.destination}`,
        date: target.date,
        status: 'error',
        error: fetchResult.error,
        checkedAt: nowIso
      };

      history.targetsStatus[target.id] = {
        ...(history.targetsStatus[target.id] || {}),
        targetId: target.id,
        origin: target.origin,
        destination: target.destination,
        date: target.date,
        status: 'error',
        lastError: fetchResult.error,
        lastCheckedAt: nowIso,
        links
      };
      runSummary.results.push(errorEntry);
      continue;
    }

    const trips = parseTrips(fetchResult.raw, target);
    const newTrips = trips.filter((trip) => !lastAlert.notifiedTrips[trip.tripKey]);

    let notifyResult = { sent: false, channels: [], reason: 'no-new-trips' };
    if (newTrips.length > 0) {
      notifyResult = await sendNotification(
        { target, newTrips, links },
        options.env || process.env,
        options.fetchImpl
      );

      for (const trip of newTrips) {
        lastAlert.notifiedTrips[trip.tripKey] = {
          tripKey: trip.tripKey,
          targetId: target.id,
          route: `${target.origin} → ${target.destination}`,
          date: trip.date,
          departureTime: trip.departureTime,
          company: trip.company,
          notifiedAt: nowIso,
          externalSent: notifyResult.sent
        };
      }

      if (notifyResult.sent) {
        runSummary.alertsSent += 1;
      }
    }

    const status = trips.length > 0 ? 'available' : 'waiting';

    history.targetsStatus[target.id] = {
      targetId: target.id,
      origin: target.origin,
      destination: target.destination,
      date: target.date,
      status,
      tripsCount: trips.length,
      trips,
      links,
      lastCheckedAt: nowIso,
      lastAlertAt: newTrips.length > 0 ? nowIso : history.targetsStatus[target.id]?.lastAlertAt || null
    };

    runSummary.results.push({
      targetId: target.id,
      route: `${target.origin} → ${target.destination}`,
      date: target.date,
      status,
      tripsFound: trips.length,
      newTripsDetected: newTrips.length,
      externalAlertSent: notifyResult.sent,
      checkedAt: nowIso
    });
  }

  lastAlert.updatedAt = nowIso;
  history.lastRunAt = nowIso;
  history.mode = mode;
  history.runs = [runSummary, ...(Array.isArray(history.runs) ? history.runs : [])].slice(
    0,
    MAX_HISTORY_RUNS
  );

  await writeJson(lastAlertPath, lastAlert);
  await writeJson(historyPath, history);

  // Sync data snapshots to web/public/data so the React dashboard always reads current state
  if (options.syncWeb !== false) {
    const webDataDir = path.join(rootDir, 'web/public/data');
    await writeJson(path.join(webDataDir, 'targets.json'), targetsDoc);
    await writeJson(path.join(webDataDir, 'city-slugs.json'), citySlugs);
    await writeJson(path.join(webDataDir, 'last-alert.json'), lastAlert);
    await writeJson(path.join(webDataDir, 'history.json'), history);
  }

  return runSummary;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  await loadDotEnv(path.join(ROOT_DIR, '.env'));
  const hasDemoFlag = process.argv.includes('--demo');
  const mode = hasDemoFlag ? 'demo' : process.env.MONITOR_MODE || 'live';

  const summary = await runMonitor({ mode });
  console.log(`[monitor] Concluído em modo "${summary.mode}" às ${summary.runAt}`);
  for (const item of summary.results) {
    if (item.status === 'error') {
      console.log(`  - ${item.route} (${item.date}): ERRO -> ${item.error}`);
    } else {
      console.log(
        `  - ${item.route} (${item.date}): ${item.status} | ${item.tripsFound} horário(s) | ${item.newTripsDetected} novo(s)`
      );
    }
  }
}
