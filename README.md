# Monitor de Disponibilidade de Passagens (ID Jovem)

Sistema automatizado para monitorar a abertura de datas e horários de ônibus em rotas de interesse, exibir o status em um painel web mobile-first (**Datas no Radar**) e enviar notificações fora do site (celular e desktop) assim que uma nova viagem entra na grade — aumentando as chances de garantir uma das **2 vagas gratuitas do ID Jovem 100%** (ou o **ID Jovem 50%** como plano B).

## Como funciona

1. **Coleta e disparo em segundo plano (`src/`):** um worker em Node.js (ES2022+) consulta periodicamente as rotas e datas configuradas em `src/config/targets.json`.
2. **Rastreamento individual por horário:** cada viagem é identificada por `targetId + data + horário de saída` em `src/state/last-alert.json`, notificando tanto a primeira abertura da data quanto novos horários adicionados no mesmo dia, sem alertas duplicados.
3. **Notificação fora do site (`src/services/notifier.js`):** envia alertas via **ntfy**, **Telegram** ou **Webhook** com links diretos pré-preenchidos para **ClickBus**, **Buson** e **BlaBlaCar**.
4. **Automação na nuvem (`.github/workflows/monitor.yml`):** roda via GitHub Actions (`cron` a cada 30 minutos e `workflow_dispatch`) e persiste `src/state/` e `web/public/data/`.
5. **Painel visual (`web/`):** interface React mobile-first em azul sóbrio (`#F7F9FC` / `#0F4C81`) com tipografia `Plus Jakarta Sans` + `JetBrains Mono`.

## Estrutura do projeto

```text
monitor-passagens/
├── .github/workflows/monitor.yml
├── src/
│   ├── config/
│   │   ├── targets.json
│   │   └── city-slugs.json
│   ├── services/
│   │   ├── fetcher.js
│   │   ├── parser.js
│   │   ├── linkBuilder.js
│   │   └── notifier.js
│   ├── state/
│   │   ├── last-alert.json
│   │   └── history.json
│   └── index.js
├── tests/
│   └── monitor.test.js
├── web/
│   └── src/
│       ├── components/
│       ├── styles/
│       ├── utils/
│       └── App.jsx
├── .env.example
└── README.md
```

## Executando localmente

1. Copie `.env.example` para `.env` e preencha o canal de notificação desejado (`NTFY_TOPIC`, `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID`, ou `WEBHOOK_URL`).
2. Rode os testes e uma simulação do monitor:

```bash
npm test
npm run monitor:demo
```

3. Instale as dependências do painel React e inicie ou gere o build:

```bash
npm --prefix web install
npm run web:dev
# ou para produção:
npm run web:build
```

## GitHub Secrets recomendados

Configure em **Settings → Secrets and variables → Actions**:
- `MONITOR_SOURCE_URL` (opcional em modo `live` com endpoint JSON compatível)
- `NTFY_TOPIC` (notificações push no celular/navegador via [ntfy.sh](https://ntfy.sh))
- `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID`
- `WEBHOOK_URL`
