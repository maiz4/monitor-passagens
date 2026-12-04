const TIME_PATTERN = /^\d{2}:\d{2}$/;

/**
 * Builds a unique identifier for a specific trip (target + date + departureTime)
 * so multiple buses on the same day are tracked individually without duplicate alerts.
 * @param {{ id: string, date: string }} target
 * @param {string} departureTime
 * @returns {string}
 */
export function buildTripKey(target, departureTime) {
  return `${target.id}__${target.date}__${departureTime}`;
}

function normalizeTime(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (TIME_PATTERN.test(trimmed)) return trimmed;

  const isoMatch = trimmed.match(/T(\d{2}:\d{2})/);
  if (isoMatch) return isoMatch[1];

  const looseMatch = trimmed.match(/(\d{1,2}):(\d{2})/);
  if (looseMatch) {
    return `${looseMatch[1].padStart(2, '0')}:${looseMatch[2]}`;
  }

  return null;
}

/**
 * Extracts embedded Next.js __NEXT_DATA__ JSON from an HTML document, if present.
 * @param {string} html
 * @returns {Record<string, unknown> | null}
 */
export function extractNextData(html) {
  if (typeof html !== 'string') return null;
  const marker = '__NEXT_DATA__';
  const idx = html.indexOf(marker);
  if (idx === -1) return null;

  const start = html.indexOf('>', idx);
  if (start === -1) return null;
  const end = html.indexOf('</script>', start + 1);
  if (end === -1) return null;

  try {
    return JSON.parse(html.slice(start + 1, end));
  } catch {
    return null;
  }
}

/**
 * Recursively searches a Next.js pageProps object for arrays of trip-like objects.
 * @param {unknown} node
 * @returns {Array<Record<string, unknown>>}
 */
function findTripArraysInObject(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) {
    const hasTimes = node.some(
      (item) =>
        item &&
        typeof item === 'object' &&
        (item.departureTime || item.departure || item.horaSaida || item.time)
    );
    return hasTimes ? node : [];
  }

  const collected = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'popularCards' || key === 'alsoFromOrigin') continue;
    collected.push(...findTripArraysInObject(value));
  }
  return collected;
}

/**
 * Extracts trip objects from rendered HTML cards (e.g. Playwright output or SSR cards).
 * Matches card-like blocks containing departure/arrival HH:MM times.
 * @param {string} html
 * @param {{ date: string, companyHint?: string }} target
 * @returns {Array<Record<string, unknown>>}
 */
function extractTripsFromHtmlCards(html, target) {
  if (typeof html !== 'string') return [];

  // Strip scripts and styles to avoid matching JS timestamps or CSS values
  const visible = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');

  const cardRegex =
    /<(?:article|div|li)[^>]*(?:trip|schedule|viagem|horario|card|route-result)[^>]*>([\s\S]{0,1800}?)<\/(?:article|div|li)>/gi;

  const trips = [];
  let match;
  while ((match = cardRegex.exec(visible)) !== null) {
    const text = match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const times = text.match(/\b([01]\d|2[0-3]):[0-5]\d\b/g);
    if (!times || times.length === 0) continue;

    const classMatch = text.match(/\b(Leito(?:-Cama)?|Semi-?[Ll]eito|Executivo|Convencional)\b/i);
    const priceMatch = text.match(/R\$\s*([\d.]+,\d{2})/);

    trips.push({
      date: target.date,
      departureTime: times[0],
      arrivalTime: times[1] || null,
      company: target.companyHint || 'Progresso',
      busClass: classMatch ? classMatch[1] : 'Convencional',
      price: priceMatch ? Number(priceMatch[1].replace(/\./g, '').replace(',', '.')) : null
    });
  }

  return trips;
}

function extractTripList(raw, target) {
  if (!raw) return [];
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return extractTripList(JSON.parse(trimmed), target);
      } catch {
        return [];
      }
    }

    const nextData = extractNextData(raw);
    const nextTrips = nextData ? findTripArraysInObject(nextData.props?.pageProps || nextData) : [];
    if (nextTrips.length > 0) return nextTrips;

    return extractTripsFromHtmlCards(raw, target);
  }

  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'object') {
    if (Array.isArray(raw.trips)) return raw.trips;
    if (Array.isArray(raw.schedules)) return raw.schedules;
    if (Array.isArray(raw.items)) return raw.items;
    if (Array.isArray(raw.data)) return raw.data;
  }
  return [];
}

/**
 * Parses and normalizes available trips for the target date,
 * deduplicated by tripKey and sorted chronologically.
 * @param {unknown} raw
 * @param {{ id: string, origin: string, destination: string, date: string, companyHint?: string }} target
 * @returns {Array<object>}
 */
export function parseTrips(raw, target) {
  const candidates = extractTripList(raw, target);
  const seenKeys = new Set();
  const trips = [];

  for (const item of candidates) {
    if (!item || typeof item !== 'object') continue;

    const itemDate = item.date || item.departureDate;
    if (itemDate && String(itemDate).slice(0, 10) !== target.date) {
      continue;
    }

    const departureTime = normalizeTime(
      item.departureTime || item.departure || item.horaSaida || item.time
    );
    if (!departureTime) continue;

    const tripKey = buildTripKey(target, departureTime);
    if (seenKeys.has(tripKey)) continue;
    seenKeys.add(tripKey);

    trips.push({
      tripKey,
      date: target.date,
      departureTime,
      arrivalTime: normalizeTime(item.arrivalTime || item.arrival || item.horaChegada) || null,
      company: String(item.company || item.operator || item.viacao || target.companyHint || 'Progresso'),
      busClass: String(item.busClass || item.serviceClass || item.classe || 'Convencional'),
      price: typeof item.price === 'number' && !Number.isNaN(item.price) ? item.price : null,
      availableSeats: typeof item.availableSeats === 'number' ? item.availableSeats : null,
      origin: target.origin,
      destination: target.destination
    });
  }

  return trips.sort((a, b) => a.departureTime.localeCompare(b.departureTime));
}
