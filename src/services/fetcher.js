const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_PROGRESSO_BASE_URL = 'https://www.maisprogresso.com.br';

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
  'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  'Cache-Control': 'no-cache'
};

/**
 * Generates deterministic simulated schedules in demo mode so the pipeline
 * can be verified end-to-end without external network calls.
 * @param {{ id: string, origin: string, destination: string, date: string, companyHint?: string }} target
 */
function buildDemoResponse(target) {
  const company = target.companyHint || 'Progresso';
  const normalizedId = String(target.id || '').toLowerCase();

  if (normalizedId.includes('natal')) {
    return { trips: [] };
  }

  return {
    trips: [
      {
        date: target.date,
        departureTime: '08:00',
        arrivalTime: '10:15',
        company,
        busClass: 'Convencional',
        price: 54.9,
        availableSeats: 40
      },
      {
        date: target.date,
        departureTime: '21:15',
        arrivalTime: '23:25',
        company,
        busClass: 'Executivo',
        price: 68.5,
        availableSeats: 34
      }
    ]
  };
}

/**
 * Builds the Progresso search URL from target slugs and exact date (YYYY-MM-DD).
 * @param {object} target
 * @param {string} [baseUrl]
 * @returns {string}
 */
export function buildProgressoSearchUrl(target, baseUrl = DEFAULT_PROGRESSO_BASE_URL) {
  const cleanBase = (baseUrl || DEFAULT_PROGRESSO_BASE_URL).replace(/\/+$/, '');
  const originSlug = target.progressoOriginSlug || target.originSlug;
  const destSlug = target.progressoDestinationSlug || target.destinationSlug;

  if (originSlug && destSlug) {
    return `${cleanBase}/passagem-de-onibus/${originSlug}/${destSlug}/?ida=${encodeURIComponent(target.date)}`;
  }

  return `${cleanBase}/?origem=${encodeURIComponent(target.origin)}&destino=${encodeURIComponent(target.destination)}&ida=${encodeURIComponent(target.date)}`;
}

/**
 * Resolves the target URL to fetch, supporting both a custom template
 * ({origin}, {destination}, {date}) and Progresso's base URL.
 * @param {object} target
 * @param {string | undefined} sourceTemplate
 * @returns {string}
 */
function resolveTargetUrl(target, sourceTemplate) {
  if (!sourceTemplate) {
    return buildProgressoSearchUrl(target, DEFAULT_PROGRESSO_BASE_URL);
  }

  if (
    sourceTemplate.includes('{origin}') ||
    sourceTemplate.includes('{destination}') ||
    sourceTemplate.includes('{date}')
  ) {
    return sourceTemplate
      .replaceAll('{origin}', encodeURIComponent(target.origin))
      .replaceAll('{destination}', encodeURIComponent(target.destination))
      .replaceAll('{date}', encodeURIComponent(target.date));
  }

  return buildProgressoSearchUrl(target, sourceTemplate);
}

/**
 * Fetches rendered HTML using Playwright headless Chromium when client-side
 * JavaScript is required to populate trip cards.
 * @param {string} searchUrl
 * @param {number} timeoutMs
 */
async function fetchWithPlaywright(searchUrl, timeoutMs) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      userAgent: BROWSER_HEADERS['User-Agent'],
      locale: 'pt-BR'
    });
    await page.goto(searchUrl, { waitUntil: 'networkidle', timeout: timeoutMs });
    await page.waitForTimeout(1500);
    const html = await page.content();
    return { ok: true, mode: 'playwright', statusCode: 200, raw: html, url: searchUrl };
  } finally {
    await browser.close();
  }
}

/**
 * Fetches route availability for a single target using demo mode, HTTP fetch,
 * or optional headless Playwright.
 * @param {object} target
 * @param {object} [options]
 */
export async function fetchRouteAvailability(target, options = {}) {
  const mode = (options.mode || process.env.MONITOR_MODE || 'live').toLowerCase();
  const timeoutMs = Number(options.timeoutMs || process.env.FETCH_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);

  if (mode === 'demo') {
    return {
      ok: true,
      mode: 'demo',
      statusCode: 200,
      raw: buildDemoResponse(target)
    };
  }

  const sourceTemplate = target.sourceUrl || options.sourceUrl || process.env.MONITOR_SOURCE_URL;
  const url = resolveTargetUrl(target, sourceTemplate);
  const usePlaywright =
    mode === 'playwright' || String(process.env.USE_PLAYWRIGHT || '').toLowerCase() === 'true';

  if (usePlaywright) {
    try {
      return await fetchWithPlaywright(url, timeoutMs);
    } catch (err) {
      return {
        ok: false,
        mode: 'playwright',
        url,
        error: `Falha no Playwright ao consultar ${url}: ${err?.message || String(err)}`
      };
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const fetchImpl = options.fetchImpl || fetch;
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: BROWSER_HEADERS,
      signal: controller.signal
    });

    if (!response.ok) {
      return {
        ok: false,
        mode: 'live',
        url,
        statusCode: response.status,
        error: `HTTP ${response.status} ao consultar ${url}`
      };
    }

    const contentType = response.headers.get('content-type') || '';
    const raw = contentType.includes('application/json')
      ? await response.json()
      : await response.text();

    return {
      ok: true,
      mode: 'live',
      url,
      statusCode: response.status,
      raw
    };
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    return {
      ok: false,
      mode: 'live',
      url,
      error: isTimeout
        ? `Timeout após ${timeoutMs}ms ao consultar ${url}`
        : `Falha na consulta: ${err?.message || String(err)}`
    };
  } finally {
    clearTimeout(timer);
  }
}
