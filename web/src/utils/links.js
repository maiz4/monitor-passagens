export function normalizeCityKey(name) {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function slugifyFallback(name) {
  return normalizeCityKey(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function resolveCitySlug(cityName, platform, citySlugsMap = {}) {
  const key = normalizeCityKey(cityName);
  const entry = citySlugsMap[key];
  if (entry && entry[platform]) {
    return entry[platform];
  }
  return slugifyFallback(cityName);
}

export function buildPlatformLinks(target, citySlugsMap = {}) {
  const { origin, destination, date } = target;
  const encodedDate = encodeURIComponent(date);

  const progOrigin =
    target.progressoOriginSlug || resolveCitySlug(origin, 'progresso', citySlugsMap);
  const progDest =
    target.progressoDestinationSlug || resolveCitySlug(destination, 'progresso', citySlugsMap);

  const cbOrigin = resolveCitySlug(origin, 'clickbus', citySlugsMap);
  const cbDest = resolveCitySlug(destination, 'clickbus', citySlugsMap);

  const busonOrigin = resolveCitySlug(origin, 'buson', citySlugsMap);
  const busonDest = resolveCitySlug(destination, 'buson', citySlugsMap);

  const bbcOrigin = resolveCitySlug(origin, 'blablacar', citySlugsMap);
  const bbcDest = resolveCitySlug(destination, 'blablacar', citySlugsMap);

  return {
    progresso: `https://www.maisprogresso.com.br/passagem-de-onibus/${progOrigin}/${progDest}/?ida=${encodedDate}`,
    clickbus: `https://www.clickbus.com.br/onibus/${cbOrigin}-${cbDest}?departureDate=${encodedDate}`,
    buson: `https://www.buson.com.br/passagem-de-onibus/${busonOrigin}/${busonDest}?ida=${encodedDate}`,
    blablacar: `https://www.blablacar.com.br/bus/routes/${bbcOrigin}/${bbcDest}?date=${encodedDate}`
  };
}

export function formatDateBR(isoDate) {
  const parts = String(isoDate || '').split('-');
  if (parts.length !== 3) return String(isoDate || '');
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimeBR(isoTimestamp) {
  if (!isoTimestamp) return 'Ainda não verificado';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return String(isoTimestamp);
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}
