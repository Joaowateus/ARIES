// Ligação-sinal só equipe, só dono/Ultron (Doutrina ARIES v17):
// implementação Prisma do repositório, resolução do destino na equipe
// ativa pelo número vinculado existente e deps padrão. O núcleo
// (travas, tetos, mock/Twilio, webhook) mora em ligacaoSinalCore.ts.
import { prisma } from './prisma'
import { ESTADOS_QUE_CONTAM, ESTADOS_TRIAL, normalizarTelefoneBR } from './ligacaoSinalRegras'
import type {
  DepsLigacaoSinal, RepoLigacaoSinal, ResultadoDestino,
} from './ligacaoSinalCore'

export {
  dispararLigacaoSinal, statusLigacaoSinal, definirKillSwitchLigacaoSinal,
  atualizarStatusTwilioSinal,
  type DepsLigacaoSinal, type RegistroLigacaoSinal, type RepoLigacaoSinal,
  type DestinoLigacaoSinal, type ResultadoDestino, type ResultadoAcaoSinal,
} from './ligacaoSinalCore'

// ---------- Implementação Prisma + resolução do destino ----------

type ClienteSinal = typeof prisma

function repoComCliente(cliente: ClienteSinal, raiz: RepoLigacaoSinal): RepoLigacaoSinal {
  return {
    comTrava: raiz.comTrava,
    buscarPorIdempotencia: (usuarioId, chave) =>
      cliente.ligacaoSinal.findUnique({ where: { usuarioId_idempotenciaChave: { usuarioId, idempotenciaChave: chave } } }),
    lerConfigDesligada: async usuarioId => {
      const cfg = await cliente.ligacaoSinalConfig.findUnique({ where: { usuarioId }, select: { desligada: true } })
      return cfg?.desligada ?? null
    },
    gravarConfigDesligada: async (usuarioId, desligada, atualizadoPor) => {
      await cliente.ligacaoSinalConfig.upsert({
        where: { usuarioId },
        update: { desligada, atualizadoPor },
        create: { usuarioId, desligada, atualizadoPor },
      })
    },
    contadores: async (usuarioId, pessoaDestino, motivo, inicioDia) => {
      const [pessoaDia, totalDia, trialTotal, ultimo] = await Promise.all([
        pessoaDestino
          ? cliente.ligacaoSinal.count({ where: { usuarioId, pessoaDestino, estado: { in: [...ESTADOS_QUE_CONTAM] }, criadoEm: { gte: inicioDia } } })
          : Promise.resolve(0),
        cliente.ligacaoSinal.count({ where: { usuarioId, estado: { in: [...ESTADOS_QUE_CONTAM] }, criadoEm: { gte: inicioDia } } }),
        cliente.ligacaoSinal.count({ where: { usuarioId, provedor: 'TWILIO', estado: { in: [...ESTADOS_TRIAL] } } }),
        pessoaDestino && motivo
          ? cliente.ligacaoSinal.findFirst({
              where: { usuarioId, pessoaDestino, motivo, estado: { in: [...ESTADOS_QUE_CONTAM] } },
              orderBy: { criadoEm: 'desc' }, select: { criadoEm: true },
            })
          : Promise.resolve(null),
      ])
      return { pessoaDia, totalDia, trialTotal, ultimoMesmoMotivoEm: ultimo?.criadoEm ?? null }
    },
    criar: dados => cliente.ligacaoSinal.create({ data: dados as never }),
    atualizar: (id, dados) => cliente.ligacaoSinal.update({ where: { id }, data: dados as never }),
    historico: (usuarioId, limite) =>
      cliente.ligacaoSinal.findMany({ where: { usuarioId }, orderBy: { criadoEm: 'desc' }, take: limite }),
    buscarPorProvedorRef: provedorRefId =>
      cliente.ligacaoSinal.findFirst({ where: { provedorRefId }, orderBy: { criadoEm: 'desc' } }),
  }
}

// Trava consultiva por loja dentro da transação: tetos e idempotência
// decidem e registram sem corrida entre disparos simultâneos.
const comTravaPrisma: RepoLigacaoSinal['comTrava'] = (usuarioId, fn) =>
  prisma.$transaction(async (tx: unknown) => {
    const clienteTx = tx as ClienteSinal
    await clienteTx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ligacao-sinal:${usuarioId}`}))`
    return fn(repoComCliente(clienteTx, repoLigacaoSinalPrisma))
  })

export const repoLigacaoSinalPrisma: RepoLigacaoSinal = {
  ...repoComCliente(prisma, { comTrava: comTravaPrisma } as RepoLigacaoSinal),
  comTrava: comTravaPrisma,
}

/**
 * Destino SÓ equipe ativa. Número, nesta ordem:
 * 1) AgenteVinculo.numero verificado (número pessoal vinculado para
 *    alertas; pessoa = vendedorId ou 'DONO' para o dono);
 * 2) AssistenteComercial.numeroWhatsapp do vendedor (número conectado).
 * Cliente/lead não têm caminho aqui: pessoaId fora da equipe = 404 e
 * pessoa sem número vinculado válido = 422 claro, sem discar.
 */
export async function resolverDestinoEquipeSinal(usuarioId: string, pessoaId: string): Promise<ResultadoDestino> {
  const ehDono = pessoaId === 'EQUIPE' || pessoaId === 'DONO'
  let nomeDestino: string
  let pessoaDestino: string
  let pessoaVinculo: string
  if (ehDono) {
    const dono = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { nome: true } })
    if (!dono) return { ok: false, status: 404, erro: 'Dono não encontrado nesta operação.' }
    nomeDestino = dono.nome
    pessoaDestino = 'EQUIPE'
    pessoaVinculo = 'DONO'
  } else {
    const vendedor = await prisma.vendedor.findFirst({
      where: { id: pessoaId, usuarioId, ativo: true }, select: { id: true, nome: true },
    })
    if (!vendedor) {
      return { ok: false, status: 404, erro: 'Pessoa não encontrada na equipe ativa. Ligação-sinal é só para a equipe: cliente, lead e telefone livre são recusados.' }
    }
    nomeDestino = vendedor.nome
    pessoaDestino = vendedor.id
    pessoaVinculo = vendedor.id
  }

  const vinculo = await prisma.agenteVinculo.findFirst({
    where: { pessoa: pessoaVinculo, numero: { not: null }, verificadoEm: { not: null }, agente: { usuarioId } },
    select: { numero: true },
  })
  const doVinculo = normalizarTelefoneBR(vinculo?.numero)
  if (doVinculo) return { ok: true, destino: { pessoaDestino, nomeDestino, telefoneE164: doVinculo, fonteNumero: 'AGENTE_VINCULO' } }

  if (!ehDono) {
    const assistente = await prisma.assistenteComercial.findUnique({
      where: { vendedorId: pessoaDestino }, select: { numeroWhatsapp: true },
    })
    const doAssistente = normalizarTelefoneBR(assistente?.numeroWhatsapp)
    if (doAssistente) return { ok: true, destino: { pessoaDestino, nomeDestino, telefoneE164: doAssistente, fonteNumero: 'ASSISTENTE_COMERCIAL' } }
  }
  return {
    ok: false, status: 422,
    erro: 'Pessoa da equipe sem número vinculado válido (AgenteVinculo verificado ou WhatsApp conectado). Vincule o número dela primeiro; nada foi discado nem simulado.',
  }
}

export const depsLigacaoSinalPadrao = (): DepsLigacaoSinal => ({
  repo: repoLigacaoSinalPrisma,
  resolverDestino: resolverDestinoEquipeSinal,
  env: process.env,
  agora: () => new Date(),
  fetchFn: fetch,
})
