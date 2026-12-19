# Worker local de transcrição — ARIES (Doutrina v15)

Transcrição de áudio do WhatsApp **gratuita e local**: a fila mora no
Postgres do ARIES (`AssistenteMidia.transcricaoStatus`) e este worker,
rodando no servidor da Evolution/Oracle, transcreve com
**faster-whisper `small` int8 em português, com VAD, concorrência 1**.
Nada roda na Vercel (o modelo não cabe no bundle/RAM da função serverless)
e não há custo de API de terceiro — só CPU do servidor e o download único
do modelo (~500 MB) na primeira subida.

## Como funciona

1. Áudio do WhatsApp nasce `transcricaoStatus = PENDENTE` (arquivo `OK`
   entra na fila; sem arquivo, `INDISPONIVEL`).
2. O worker faz polling autenticado na API e reserva o próximo áudio com
   **lease** (claim atômico `FOR UPDATE SKIP LOCKED`, tentativas contadas):
   - `POST /pro-labore/transcricao-worker/claim`
   - `GET /pro-labore/transcricao-worker/midias/:id/arquivo`
   - `POST /pro-labore/transcricao-worker/midias/:id/renovar` (heartbeat)
   - `POST /pro-labore/transcricao-worker/midias/:id/concluir`
   - `POST /pro-labore/transcricao-worker/midias/:id/falhar`
   - `GET /pro-labore/transcricao-worker/status` (contagem da fila)
3. Falha volta para a fila com backoff (até 3 tentativas, depois `FALHA`).
   Worker que cai no meio: o lease vence e o áudio é reservado de novo.
4. Cada mudança de estado emite `WHATSAPP_TRANSCRICAO` no outbox de eventos
   (trigger da v14): o agente pessoal é avisado pelo long-poll e lê o texto
   em `midia.transcricao` no histórico da conversa.

Autenticação: `TRANSCRICAO_WORKER_TOKEN` (Bearer), o mesmo valor na API
(Vercel, projeto da API) e neste servidor. **Sem token configurado, a API
responde 503 e a fila fica `PENDENTE`** — estado honesto, nada inventado.
O worker sem token/URL também apenas aguarda configuração, sem quebrar.

## Deploy no servidor da Evolution/Oracle

Pré-requisitos: Docker + Docker Compose, ~2 GB de RAM livres para o modelo
`small` int8 (recomendado 4 vCPU ARM/x86; em 2 vCPU funciona, mais lento),
~2 GB de disco para imagem + modelo, saída HTTPS para a API do ARIES e
para baixar o modelo na primeira subida.

```bash
# no servidor, dentro do repositório ARIES
cd infra/transcricao-worker
cp .env.example .env
# preencher ARIES_API_URL e TRANSCRICAO_WORKER_TOKEN (mesmo da Vercel)
docker compose up -d --build
docker compose logs -f transcricao-worker
```

Na primeira subida o log mostra o download do modelo; depois,
`modelo pronto` e o polling começa. Confira a fila:

```bash
curl -s -H "Authorization: Bearer $TRANSCRICAO_WORKER_TOKEN" \
  https://api.ariessalessystems.app/pro-labore/transcricao-worker/status
```

## Operação

- **Ordem da fila**: áudio mais recente primeiro — a conversa de agora transcreve antes do backlog antigo, que drena quando a fila recente esvazia.
- **Vazão**: concorrência 1 por container. Áudio de 1 min leva, em CPU
  típica de servidor, algo entre ~20 s e ~2 min com `small` int8 (varia
  muito com vCPU). Para mais vazão, suba outra réplica com `WORKER_ID`
  diferente — o lease impede dois workers no mesmo áudio.
- **Qualidade**: `small` em português erra nomes próprios, números e
  áudio com ruído; o texto é apoio de leitura, não ata. `WHISPER_MODELO`
  aceita `medium`/`large-v3` se o servidor aguentar (mais RAM e tempo).
- **Atualizar**: `git pull && docker compose up -d --build`. O modelo fica
  no volume `modelos-whisper` e não baixa de novo.
- **Parar**: `docker compose down` (o `stop_grace_period` deixa concluir o
  áudio em andamento; se matar no meio, o lease vence e volta para a fila).
- **Segredo**: o token vive só no `.env` deste servidor e na Vercel.
  Nunca commite o `.env`; rotacionar = trocar nos dois lados e reiniciar.
- **Rollback do ARIES**: reverter o merge da v15 não apaga a fila; sem os
  endpoints, o worker recebe erro, aguarda e tenta de novo — e a
  transcrição volta a ficar `PENDENTE`/`INDISPONIVEL` sem quebrar conversa.
