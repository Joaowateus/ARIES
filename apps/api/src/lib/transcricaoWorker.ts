// Transcrição gratuita local (Doutrina ARIES v15): a fila mora no Postgres
// (AssistenteMidia.transcricaoStatus) e quem transcreve é um worker externo
// (infra/transcricao-worker, faster-whisper small int8 em português) rodando
// no servidor da Evolution/Oracle — nunca na Vercel (modelo não cabe no
// bundle/RAM da função serverless) e sem custo de API de terceiro.
//
// Regras puras em transcricaoWorkerRegras.ts; serviço com banco aqui.
// Contrato do worker (autenticado por TRANSCRICAO_WORKER_TOKEN):
//   POST /pro-labore/transcricao-worker/claim            -> próximo áudio (lease)
//   GET  /pro-labore/transcricao-worker/midias/:id/arquivo
//   POST /pro-labore/transcricao-worker/midias/:id/renovar
//   POST /pro-labore/transcricao-worker/midias/:id/concluir
//   POST /pro-labore/transcricao-worker/midias/:id/falhar
//   GET  /pro-labore/transcricao-worker/status           -> contagem da fila
//
// Sem token configurado na API, os endpoints respondem 503 e a fila fica
// PENDENTE (estado honesto): nada é transcrito nem inventado. Cada mudança
// de transcricaoStatus dispara WHATSAPP_TRANSCRICAO no outbox (trigger v14).
import { prisma } from './prisma'
import { logger } from './logger'
import {
  TRANSCRICAO_MAX_TENTATIVAS, decidirFalhaTranscricao, leaseSegundosTranscricao,
  type ConclusaoTranscricao,
} from './transcricaoWorkerRegras'

export * from './transcricaoWorkerRegras'

export interface TrabalhoTranscricao {
  midiaId: string
  mensagemId: string
  mime: string | null
  duracaoSeg: number | null
  tamanho: number | null
  nomeArquivo: string | null
  tentativa: number
  leaseAte: Date
  arquivoUrl: string
}

interface LinhaClaim {
  id: string
  mensagemId: string
  mime: string | null
  duracaoSeg: number | null
  tamanho: number | null
  nomeArquivo: string | null
  transcricaoTentativas: number
}

/**
 * Claim atômico do próximo áudio da fila (FOR UPDATE SKIP LOCKED): só áudio
 * com arquivo OK, PENDENTE vencido o backoff ou PROCESSANDO com lease
 * vencido (worker caiu), abaixo do teto de tentativas. Concorrência 1 por
 * worker; vários workers não pegam o mesmo áudio. Ordem: mais recente
 * primeiro — conversa de agora transcreve antes do backlog antigo (que
 * drena quando a fila recente esvazia).
 */
export async function claimTranscricao(workerId: string): Promise<TrabalhoTranscricao | null> {
  const agora = new Date()
  // Lease provisório generoso; ajustado abaixo pela duração real do áudio.
  const leaseProvisorio = new Date(agora.getTime() + 1800 * 1000)
  const linhas = await prisma.$queryRaw<LinhaClaim[]>`
    UPDATE "pro_labore_assistente_midias" m
    SET "transcricaoStatus" = 'PROCESSANDO',
        "transcricaoTentativas" = m."transcricaoTentativas" + 1,
        "transcricaoWorkerId" = ${workerId},
        "transcricaoLeaseAte" = ${leaseProvisorio},
        "transcricaoErro" = NULL,
        "atualizadoEm" = ${agora}
    WHERE m."id" = (
      SELECT c."id" FROM "pro_labore_assistente_midias" c
      WHERE c."tipo" = 'AUDIO' AND c."status" = 'OK'
        AND c."transcricaoTentativas" < ${TRANSCRICAO_MAX_TENTATIVAS}
        AND (
          (c."transcricaoStatus" = 'PENDENTE'
            AND (c."transcricaoLeaseAte" IS NULL OR c."transcricaoLeaseAte" <= ${agora}))
          OR (c."transcricaoStatus" = 'PROCESSANDO'
            AND c."transcricaoLeaseAte" IS NOT NULL AND c."transcricaoLeaseAte" < ${agora})
        )
      ORDER BY c."criadoEm" DESC, c."id" DESC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING m."id", m."mensagemId", m."mime", m."duracaoSeg", m."tamanho",
      m."nomeArquivo", m."transcricaoTentativas"`
  const linha = linhas[0]
  if (!linha) return null
  const leaseAte = new Date(agora.getTime() + leaseSegundosTranscricao(linha.duracaoSeg) * 1000)
  await prisma.assistenteMidia.updateMany({
    where: { id: linha.id, transcricaoStatus: 'PROCESSANDO', transcricaoWorkerId: workerId },
    data: { transcricaoLeaseAte: leaseAte },
  })
  logger.info(
    { midiaId: linha.id, workerId, tentativa: linha.transcricaoTentativas },
    'transcricao: áudio reservado pelo worker local',
  )
  return {
    midiaId: linha.id,
    mensagemId: linha.mensagemId,
    mime: linha.mime,
    duracaoSeg: linha.duracaoSeg,
    tamanho: linha.tamanho,
    nomeArquivo: linha.nomeArquivo,
    tentativa: linha.transcricaoTentativas,
    leaseAte,
    arquivoUrl: `/pro-labore/transcricao-worker/midias/${linha.id}/arquivo`,
  }
}

/** Renova o lease de quem está processando (heartbeat do worker). */
export async function renovarLeaseTranscricao(
  midiaId: string,
  workerId: string,
): Promise<Date | null> {
  const m = await prisma.assistenteMidia.findUnique({
    where: { id: midiaId },
    select: { duracaoSeg: true, transcricaoStatus: true, transcricaoWorkerId: true },
  })
  if (!m || m.transcricaoStatus !== 'PROCESSANDO' || m.transcricaoWorkerId !== workerId) return null
  const leaseAte = new Date(Date.now() + leaseSegundosTranscricao(m.duracaoSeg) * 1000)
  const r = await prisma.assistenteMidia.updateMany({
    where: { id: midiaId, transcricaoStatus: 'PROCESSANDO', transcricaoWorkerId: workerId },
    data: { transcricaoLeaseAte: leaseAte },
  })
  return r.count > 0 ? leaseAte : null
}

/** Conclui: só o worker dono do lease grava o texto (trigger emite o evento). */
export async function concluirTranscricao(
  midiaId: string,
  workerId: string,
  dados: ConclusaoTranscricao,
): Promise<boolean> {
  const r = await prisma.assistenteMidia.updateMany({
    where: { id: midiaId, transcricaoStatus: 'PROCESSANDO', transcricaoWorkerId: workerId },
    data: {
      transcricaoStatus: 'CONCLUIDA',
      transcricaoTexto: dados.texto,
      transcricaoErro: null,
      transcricaoEm: new Date(),
      transcricaoModelo: dados.modelo,
      transcricaoIdioma: dados.idioma,
      ...(dados.duracaoSeg != null && { transcricaoDuracaoSeg: dados.duracaoSeg }),
      transcricaoLeaseAte: null,
      transcricaoWorkerId: null,
    },
  })
  if (r.count > 0) logger.info({ midiaId, workerId }, 'transcricao: concluída pelo worker local')
  return r.count > 0
}

/** Falha: volta para a fila com backoff ou fecha em FALHA no teto. */
export async function falharTranscricao(
  midiaId: string,
  workerId: string,
  erro: string,
  definitivo: boolean,
): Promise<{ status: string; proximaTentativaEm: Date | null } | null> {
  const m = await prisma.assistenteMidia.findUnique({
    where: { id: midiaId },
    select: { transcricaoStatus: true, transcricaoWorkerId: true, transcricaoTentativas: true },
  })
  if (!m || m.transcricaoStatus !== 'PROCESSANDO' || m.transcricaoWorkerId !== workerId) return null
  const decisao = decidirFalhaTranscricao(m.transcricaoTentativas, definitivo)
  const r = await prisma.assistenteMidia.updateMany({
    where: { id: midiaId, transcricaoStatus: 'PROCESSANDO', transcricaoWorkerId: workerId },
    data: {
      transcricaoStatus: decisao.status,
      transcricaoErro: erro.slice(0, 500),
      transcricaoLeaseAte: decisao.proximaTentativaEm,
      transcricaoWorkerId: null,
    },
  })
  if (r.count === 0) return null
  logger.warn(
    { midiaId, workerId, status: decisao.status, tentativas: m.transcricaoTentativas },
    'transcricao: worker reportou falha',
  )
  return { status: decisao.status, proximaTentativaEm: decisao.proximaTentativaEm }
}

/** Contagem da fila por estado (só áudio com arquivo OK entra na fila). */
export async function statusFilaTranscricao(): Promise<Record<string, number>> {
  const grupos = await prisma.assistenteMidia.groupBy({
    by: ['transcricaoStatus'],
    where: { tipo: 'AUDIO', status: 'OK' },
    _count: { _all: true },
  })
  const fila: Record<string, number> = {
    PENDENTE: 0, PROCESSANDO: 0, CONCLUIDA: 0, FALHA: 0, INDISPONIVEL: 0,
  }
  for (const g of grupos) fila[g.transcricaoStatus] = g._count._all
  return fila
}
