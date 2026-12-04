import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  normalizeCityKey,
  slugifyFallback,
  buildPlatformLinks
} from '../src/services/linkBuilder.js';
import { buildProgressoSearchUrl } from '../src/services/fetcher.js';
import { parseTrips, buildTripKey, extractNextData } from '../src/services/parser.js';
import { formatAlertMessage, sendNotification } from '../src/services/notifier.js';
import { runMonitor } from '../src/index.js';

test('linkBuilder normalizes accents and uses city-slugs with safe fallback', () => {
  assert.equal(normalizeCityKey('João Pessoa'), 'joao pessoa');
  assert.equal(slugifyFallback('São José do Rio Preto'), 'sao-jose-do-rio-preto');

  const slugs = {
    recife: {
      progresso: 'recife-rodoviaria-pe',
      progressoId: 2,
      clickbus: 'recife-pe',
      buson: 'recife-pe',
      blablacar: 'recife'
    },
    'joao pessoa': {
      progresso: 'joao-pessoa-pb',
      progressoId: 3,
      clickbus: 'joao-pessoa-pb',
      buson: 'joao-pessoa-pb',
      blablacar: 'joao-pessoa'
    }
  };

  const links = buildPlatformLinks(
    { origin: 'Recife', destination: 'João Pessoa', date: '2027-01-30' },
    slugs
  );

  assert.equal(
    links.progresso,
    'https://maisprogresso.com.br/passagem-de-onibus/?origem=2&destino=3&ida=30%2F01%2F2027&volta='
  );
  assert.equal(
    links.clickbus,
    'https://www.clickbus.com.br/onibus/recife-pe-joao-pessoa-pb?departureDate=2027-01-30'
  );
  assert.equal(
    links.buson,
    'https://www.buson.com.br/passagem-de-onibus/recife-pe/joao-pessoa-pb?ida=2027-01-30'
  );
  assert.equal(
    links.blablacar,
    'https://www.blablacar.com.br/bus/routes/recife/joao-pessoa?date=2027-01-30'
  );
});

test('buildProgressoSearchUrl uses progresso slugs and exact YYYY-MM-DD date', () => {
  const url = buildProgressoSearchUrl({
    origin: 'João Pessoa',
    destination: 'Ouricuri',
    progressoOriginSlug: 'joao-pessoa-pb',
    progressoDestinationSlug: 'ouricuri-pe',
    date: '2027-01-30'
  });

  assert.equal(
    url,
    'https://www.maisprogresso.com.br/passagem-de-onibus/joao-pessoa-pb/ouricuri-pe/?ida=2027-01-30'
  );
});

test('parser extracts multiple trips on same day, deduplicates and sorts by time', () => {
  const target = {
    id: 'recife-joao-pessoa-2027-01-30',
    origin: 'Recife',
    destination: 'João Pessoa',
    date: '2027-01-30',
    companyHint: 'Progresso'
  };

  const raw = {
    trips: [
      { date: '2027-01-30', departureTime: '21:15', company: 'Progresso' },
      { date: '2027-01-30', departureTime: '08:00', company: 'Progresso' },
      { date: '2027-01-30', departureTime: '08:00', company: 'Progresso' },
      { date: '2027-01-31', departureTime: '10:00', company: 'Progresso' }
    ]
  };

  const trips = parseTrips(raw, target);
  assert.equal(trips.length, 2);
  assert.equal(trips[0].departureTime, '08:00');
  assert.equal(trips[1].departureTime, '21:15');
  assert.equal(trips[0].tripKey, buildTripKey(target, '08:00'));
});

test('parser extracts trips from __NEXT_DATA__ and rendered HTML trip cards', () => {
  const target = {
    id: 'joao-pessoa-ouricuri-2027-01-30',
    origin: 'João Pessoa',
    destination: 'Ouricuri',
    date: '2027-01-30',
    companyHint: 'Progresso'
  };

  const nextHtml = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: {
      pageProps: {
        schedules: [
          { date: '2027-01-30', departureTime: '18:30', arrivalTime: '06:10', busClass: 'Executivo' }
        ]
      }
    }
  })}</script></body></html>`;

  assert.ok(extractNextData(nextHtml));
  const nextTrips = parseTrips(nextHtml, target);
  assert.equal(nextTrips.length, 1);
  assert.equal(nextTrips[0].departureTime, '18:30');
  assert.equal(nextTrips[0].busClass, 'Executivo');

  const cardsHtml = `
    <div class="trip-card">
      <span>Saída 07:15</span>
      <span>Chegada 19:45</span>
      <span>Semi-leito</span>
      <span>R$ 199,90</span>
    </div>
  `;
  const cardTrips = parseTrips(cardsHtml, target);
  assert.equal(cardTrips.length, 1);
  assert.equal(cardTrips[0].departureTime, '07:15');
  assert.equal(cardTrips[0].arrivalTime, '19:45');
  assert.equal(cardTrips[0].price, 199.9);
});

test('notifier formats ID Jovem reminder and skips network when no channel is configured', async () => {
  const target = { origin: 'Recife', destination: 'João Pessoa', date: '2027-01-30' };
  const newTrips = [{ departureTime: '08:00', company: 'Progresso', busClass: 'Convencional' }];
  const links = {
    progresso: 'https://progresso.example',
    clickbus: 'https://clickbus.example',
    buson: 'https://buson.example',
    blablacar: 'https://blablacar.example'
  };

  const formatted = formatAlertMessage(target, newTrips, links);
  assert.match(formatted.title, /30\/01\/2027/);
  assert.match(formatted.body, /ID Jovem/);
  assert.match(formatted.body, /Progresso:/);

  const res = await sendNotification({ target, newTrips, links }, {});
  assert.equal(res.sent, false);
  assert.equal(res.reason, 'no-channel-configured');
});

test('runMonitor prevents duplicate alerts on second run in demo mode', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'monitor-passagens-'));
  try {
    await fs.mkdir(path.join(tmpDir, 'src/config'), { recursive: true });
    await fs.mkdir(path.join(tmpDir, 'src/state'), { recursive: true });

    await fs.writeFile(
      path.join(tmpDir, 'src/config/targets.json'),
      JSON.stringify({
        targets: [
          {
            id: 'recife-joao-pessoa-2027-01-30',
            origin: 'Recife',
            destination: 'João Pessoa',
            date: '2027-01-30',
            active: true
          }
        ]
      })
    );
    await fs.writeFile(path.join(tmpDir, 'src/config/city-slugs.json'), '{}');

    const first = await runMonitor({ rootDir: tmpDir, mode: 'demo', syncWeb: false });
    assert.equal(first.results[0].tripsFound, 2);
    assert.equal(first.results[0].newTripsDetected, 2);

    const second = await runMonitor({ rootDir: tmpDir, mode: 'demo', syncWeb: false });
    assert.equal(second.results[0].tripsFound, 2);
    assert.equal(second.results[0].newTripsDetected, 0);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
