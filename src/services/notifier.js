/**
 * Formats an ISO date (YYYY-MM-DD) into Brazilian DD/MM/YYYY format.
 * @param {string} isoDate
 * @returns {string}
 */
export function formatDateBR(isoDate) {
  const parts = String(isoDate || '').split('-');
  if (parts.length !== 3) return String(isoDate || '');
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/**
 * Formats the notification title and message body for newly detected trips.
 * @param {{ origin: string, destination: string, date: string }} target
 * @param {Array<{ departureTime: string, company: string, busClass: string }>} newTrips
 * @param {{ clickbus: string, buson: string, blablacar: string }} links
 * @returns {{ title: string, body: string }}
 */
export function formatAlertMessage(target, newTrips, links) {
  const dateBR = formatDateBR(target.date);
  const timesList = newTrips.map((t) => `${t.departureTime} (${t.company})`).join(', ');
  const title = `Grade aberta: ${target.origin} → ${target.destination} (${dateBR})`;

  const lines = [
    `Novos horários detectados: ${timesList}`,
    'Cota ID Jovem: busque 2 vagas 100% gratuitas (Plano B: 50%).',
    '',
    ...(links.progresso ? [`Progresso: ${links.progresso}`] : []),
    `ClickBus: ${links.clickbus}`,
    `Buson: ${links.buson}`,
    `BlaBlaCar: ${links.blablacar}`
  ];

  return {
    title,
    body: lines.join('\n')
  };
}

/**
 * Sends a notification through all configured external channels
 * (ntfy, Telegram, or generic webhook) so alerts reach mobile/desktop
 * even when the web dashboard is closed.
 * @param {{ target: object, newTrips: Array<object>, links: object }} payload
 * @param {Record<string, string | undefined>} [env]
 * @param {typeof fetch} [fetchImpl]
 */
export async function sendNotification(payload, env = process.env, fetchImpl = fetch) {
  const { target, newTrips, links } = payload;
  if (!newTrips || newTrips.length === 0) {
    return { sent: false, channels: [], reason: 'no-new-trips' };
  }

  const { title, body } = formatAlertMessage(target, newTrips, links);
  const tasks = [];

  if (env.NTFY_TOPIC) {
    const baseUrl = (env.NTFY_URL || 'https://ntfy.sh').replace(/\/+$/, '');
    const ntfyUrl = `${baseUrl}/${encodeURIComponent(env.NTFY_TOPIC)}`;
    tasks.push(
      fetchImpl(ntfyUrl, {
        method: 'POST',
        headers: {
          Title: title,
          Priority: 'high',
          Tags: 'bus,ticket',
          Click: links.clickbus
        },
        body
      }).then((res) => ({ channel: 'ntfy', ok: res.ok, status: res.status }))
    );
  }

  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    const tgUrl = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
    tasks.push(
      fetchImpl(tgUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text: `${title}\n\n${body}`,
          disable_web_page_preview: true
        })
      }).then((res) => ({ channel: 'telegram', ok: res.ok, status: res.status }))
    );
  }

  if (env.WEBHOOK_URL) {
    tasks.push(
      fetchImpl(env.WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: `**${title}**\n${body}`,
          title,
          target,
          trips: newTrips,
          links
        })
      }).then((res) => ({ channel: 'webhook', ok: res.ok, status: res.status }))
    );
  }

  if (tasks.length === 0) {
    return {
      sent: false,
      channels: [],
      reason: 'no-channel-configured',
      preview: { title, body }
    };
  }

  const settled = await Promise.allSettled(tasks);
  const channels = settled.map((item) =>
    item.status === 'fulfilled'
      ? item.value
      : { channel: 'unknown', ok: false, error: item.reason?.message || String(item.reason) }
  );

  return {
    sent: channels.some((c) => c.ok),
    channels
  };
}
