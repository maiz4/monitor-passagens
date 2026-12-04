/**
 * Normalizes a city name for dictionary lookup by removing accents,
 * collapsing whitespace, and converting to lowercase.
 * @param {string} name
 * @returns {string}
 */
export function normalizeCityKey(name) {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Generates a URL-safe fallback slug when a city is not in city-slugs.json.
 * @param {string} name
 * @returns {string}
 */
export function slugifyFallback(name) {
  return normalizeCityKey(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Resolves the platform-specific slug for a city, falling back safely.
 * @param {string} cityName
 * @param {'progresso' | 'clickbus' | 'buson' | 'blablacar'} platform
 * @param {Record<string, Record<string, string>>} citySlugsMap
 * @returns {string}
 */
export function resolveCitySlug(cityName, platform, citySlugsMap = {}) {
  const key = normalizeCityKey(cityName);
  const entry = citySlugsMap[key];
  if (entry && entry[platform]) {
    return entry[platform];
  }
  return slugifyFallback(cityName);
}

/**
 * Resolves the Progresso numeric station ID for a city, if mapped.
 * @param {string} cityName
 * @param {Record<string, { progressoId?: number }>} citySlugsMap
 * @returns {number | null}
 */
export function resolveProgressoStationId(cityName, citySlugsMap = {}) {
  const key = normalizeCityKey(cityName);
  const id = citySlugsMap[key]?.progressoId;
  return typeof id === 'number' ? id : null;
}

function formatDateBR(isoDate) {
  const parts = String(isoDate || '').split('-');
  if (parts.length !== 3) return String(isoDate || '');
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/**
 * Builds direct purchase URLs for Progresso, ClickBus, Buson, and BlaBlaCar
 * pre-filled with origin, destination, and target date.
 * @param {{ origin: string, destination: string, date: string, progressoOriginSlug?: string, progressoDestinationSlug?: string, progressoOriginId?: number, progressoDestinationId?: number }} target
 * @param {Record<string, Record<string, string | number>>} citySlugsMap
 * @returns {{ progresso: string, clickbus: string, buson: string, blablacar: string }}
 */
export function buildPlatformLinks(target, citySlugsMap = {}) {
  const { origin, destination, date } = target;
  const encodedDate = encodeURIComponent(date);
  const encodedDateBR = encodeURIComponent(formatDateBR(date));

  const progOriginId = target.progressoOriginId || resolveProgressoStationId(origin, citySlugsMap);
  const progDestId =
    target.progressoDestinationId || resolveProgressoStationId(destination, citySlugsMap);

  const progOrigin =
    target.progressoOriginSlug || resolveCitySlug(origin, 'progresso', citySlugsMap);
  const progDest =
    target.progressoDestinationSlug || resolveCitySlug(destination, 'progresso', citySlugsMap);

  const progressoUrl =
    progOriginId && progDestId
      ? `https://maisprogresso.com.br/passagem-de-onibus/?origem=${progOriginId}&destino=${progDestId}&ida=${encodedDateBR}&volta=`
      : `https://maisprogresso.com.br/passagem-de-onibus/${progOrigin}/${progDest}/`;

  const cbOrigin = resolveCitySlug(origin, 'clickbus', citySlugsMap);
  const cbDest = resolveCitySlug(destination, 'clickbus', citySlugsMap);

  const busonOrigin = resolveCitySlug(origin, 'buson', citySlugsMap);
  const busonDest = resolveCitySlug(destination, 'buson', citySlugsMap);

  const bbcOrigin = resolveCitySlug(origin, 'blablacar', citySlugsMap);
  const bbcDest = resolveCitySlug(destination, 'blablacar', citySlugsMap);

  return {
    progresso: progressoUrl,
    clickbus: `https://www.clickbus.com.br/onibus/${cbOrigin}-${cbDest}?departureDate=${encodedDate}`,
    buson: `https://www.buson.com.br/passagem-de-onibus/${busonOrigin}/${busonDest}?ida=${encodedDate}`,
    blablacar: `https://www.blablacar.com.br/bus/routes/${bbcOrigin}/${bbcDest}?date=${encodedDate}`
  };
}
