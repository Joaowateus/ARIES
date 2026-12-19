// Ligação para qualquer número do sistema (v22: WhatsApp real por fila do
// motor; dono amplo, vendedora só própria carteira): implementação Prisma
// do repositório (inclusive fila PENDENTE_MOTOR), resolução do destino
// (equipe, lead, cliente ou conversa) pelo número já registrado e deps
// padrão. O núcleo mora em ligacaoSinalCore.ts. Sem migração: estado/
// provedor são texto e detalhe é JSON na tabela existente.
import { prisma } from './prisma'
import { enviarTexto, evolutionConfigurada } from './whatsappEvolution'
import { ESTADOS_QUE_CONTAM, ESTADOS_TRIAL, ESTADOS_WHATSAPP_CONTAM, normalizarTelefoneBR, type TipoDestinoSinal } from './ligacaoSinalRegras'
import { situacaoDe } from './disparo/autorizacao'
import type {
  DepsLigacaoSinal, RepoLigacaoSinal, ResultadoDestino,
} from './ligacaoSinalCore'

export {
  dispararLigacaoSinal, statusLigacaoSinal, definirKillSwitchLigacaoSinal,
  atualizarStatusTwilioSinal, consultarLigacaoSinal, reivindicarLigacaoMotor,
  reportarLigacaoMotor, heartbeatLigacaoMotor,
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
      const [pessoaDia, totalDia, trialTotal, ultimo, whatsappPessoaDia, whatsappTotalDia, whatsappUltimo] = await Promise.all([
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
        pessoaDestino
          ? cliente.ligacaoSinal.count({ where: { usuarioId, pessoaDestino, provedor: { in: ['WHATSAPP_REAL', 'WHATSAPP_EVOLUTION'] }, estado: { in: [...ESTADOS_WHATSAPP_CONTAM] }, criadoEm: { gte: inicioDia } } })
          : Promise.resolve(0),
        cliente.ligacaoSinal.count({ where: { usuarioId, provedor: { in: ['WHATSAPP_REAL', 'WHATSAPP_EVOLUTION'] }, estado: { in: [...ESTADOS_WHATSAPP_CONTAM] }, criadoEm: { gte: inicioDia } } }),
        pessoaDestino && motivo
          ? cliente.ligacaoSinal.findFirst({
              where: { usuarioId, pessoaDestino, motivo, provedor: { in: ['WHATSAPP_REAL', 'WHATSAPP_EVOLUTION'] }, estado: { in: [...ESTADOS_WHATSAPP_CONTAM] } },
              orderBy: { criadoEm: 'desc' }, select: { criadoEm: true },
            })
          : Promise.resolve(null),
      ])
      return {
        pessoaDia, totalDia, trialTotal, ultimoMesmoMotivoEm: ultimo?.criadoEm ?? null,
        whatsappPessoaDia, whatsappTotalDia,
        whatsappUltimoMesmoMotivoEm: whatsappUltimo?.criadoEm ?? null,
      }
    },
    criar: dados => cliente.ligacaoSinal.create({ data: dados as never }),
    atualizar: (id, dados) => cliente.ligacaoSinal.update({ where: { id }, data: dados as never }),
    historico: (usuarioId, limite) =>
      cliente.ligacaoSinal.findMany({ where: { usuarioId }, orderBy: { criadoEm: 'desc' }, take: limite }),
    buscarPorProvedorRef: provedorRefId =>
      cliente.ligacaoSinal.findFirst({ where: { provedorRefId }, orderBy: { criadoEm: 'desc' } }),
    buscarPorId: (usuarioId, id) =>
      cliente.ligacaoSinal.findFirst({ where: { id, usuarioId } }),
    candidatosMotor: async (usuarioId, motores, agora, limite) => {
      // Fila v22: pendentes + reivindicadas com lease vencida (detalhe JSON;
      // filtro fino de lease/motor também no núcleo, sob a trava).
      const linhas = await cliente.ligacaoSinal.findMany({
        where: {
          usuarioId, provedor: 'WHATSAPP_REAL',
          estado: { in: ['PENDENTE_MOTOR', 'REIVINDICADA_MOTOR'] },
        },
        orderBy: { criadoEm: 'asc' }, take: 100,
      })
      return linhas.filter(r => {
        const d = (r.detalhe && typeof r.detalhe === 'object' ? r.detalhe : {}) as Record<string, unknown>
        if (motores.length && !motores.includes(String(d.motorPessoa ?? r.criadoPorPessoa))) return false
        if (r.estado === 'REIVINDICADA_MOTOR') {
          const lease = typeof d.leaseAte === 'string' ? new Date(d.leaseAte).getTime() : 0
          return lease <= agora.getTime()
        }
        return true
      }).slice(0, limite)
    },
    registrarHeartbeatWorker: async (usuarioId, workerId, motores, agora) => {
      await cliente.musePessoalAuditoria.create({
        data: { usuarioId, pessoa: 'EQUIPE', rota: 'acoes/ligacao-sinal/worker/heartbeat',
          resultado: `HEARTBEAT:${workerId}:${motores.join(',')}`.slice(0, 200), criadoEm: agora } as never,
      }).catch(() => undefined)
    },
    lerHeartbeatWorker: async usuarioId => {
      const linha = await cliente.musePessoalAuditoria.findFirst({
        where: { usuarioId, rota: 'acoes/ligacao-sinal/worker/heartbeat' },
        orderBy: { criadoEm: 'desc' }, select: { resultado: true, criadoEm: true },
      }).catch(() => null)
      if (!linha) return null
      const [, workerId = '', motores = ''] = linha.resultado.split(':')
      return { workerId, motores: motores ? motores.split(',').filter(Boolean) : [], em: linha.criadoEm }
    },
    reivindicadasDoWorker: async (usuarioId, workerId) => {
      const linhas = await cliente.ligacaoSinal.findMany({
        where: { usuarioId, provedor: 'WHATSAPP_REAL', estado: { in: ['REIVINDICADA_MOTOR', 'CONECTANDO', 'TOCANDO'] } },
        orderBy: { criadoEm: 'asc' }, take: 20,
      })
      return linhas.filter(r => {
        const d = (r.detalhe && typeof r.detalhe === 'object' ? r.detalhe : {}) as Record<string, unknown>
        return d.workerId === workerId
      })
    },
    contarFilaMotor: async usuarioId => {
      const grupos = await cliente.ligacaoSinal.groupBy({
        by: ['estado'],
        where: { usuarioId, provedor: 'WHATSAPP_REAL' },
        _count: { _all: true },
      }).catch(() => [])
      return Object.fromEntries(grupos.map(g => [g.estado, g._count._all]))
    },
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
 * Destino: qualquer número que já está no sistema do dono (decisão do
 * João, 19/12/2026) — equipe ativa, lead, cliente ou conversa do WhatsApp
 * comercial, sempre escopado ao usuarioId e resolvido pelo id do registro.
 * Telefone livre não entra. Lead/cliente/conversa: opt-out barra
 * (PEDIU_PARAR, cliente bloqueado ou autorização REVOGADO/BLOQUEADO) e o
 * canal é só WhatsApp de emergência (trava na validação de entrada).
 * V20: com carteiraVendedorId (chave da vendedora), lead/cliente/conversa
 * fora da carteira dela retorna 403 aqui e o núcleo confere de novo pelo
 * vendedorCarteiraId do destino. Cliente é da carteira quando tem lead
 * dela (vendedor/responsável fechamento/qualificação); conversa, quando o
 * assistente é dela; lead, pelo vendedor/responsáveis (igual ao CRM).
 */
async function barradoPorOptOut(usuarioId: string, telefoneE164: string): Promise<string | null> {
  const digitos = telefoneE164.replace(/\D/g, '')
  const conversaParada = await prisma.assistenteConversa.findFirst({
    where: {
      numeroContato: digitos, followParado: 'PEDIU_PARAR',
      assistente: { vendedor: { usuarioId } },
    },
    select: { id: true },
  }).catch(() => null)
  if (conversaParada) return 'Este contato pediu para parar as mensagens (opt-out). Ligação não enfileirada.'
  const clienteBloqueado = await prisma.cliente.findFirst({
    where: { usuarioId, bloqueado: true, telefone: { contains: digitos.slice(-9) } },
    select: { id: true },
  }).catch(() => null)
  if (clienteBloqueado) return 'Cliente bloqueado / pediu para não ser contatado (opt-out). Ligação não enfileirada.'
  const situacao = await situacaoDe(usuarioId, digitos).catch(() => null)
  if (situacao && situacao.situacao !== 'AUTORIZADO') {
    return situacao.situacao === 'BLOQUEADO'
      ? 'Contato bloqueado (opt-out). Ligação não enfileirada.'
      : 'Contato pediu para não receber (opt-out). Ligação não enfileirada.'
  }
  return null
}

async function destinoEquipe(usuarioId: string, pessoaId: string): Promise<ResultadoDestino | null> {
  const ehDono = pessoaId === 'EQUIPE' || pessoaId === 'DONO'
  let nomeDestino: string
  let pessoaDestino: string
  let pessoaVinculo: string
  if (ehDono) {
    // Identidade: sem fallback fuzzy por nome; nunca numero de outra pessoa.
  return null
}

/**
 * Mensagem pós-ligação (v22): só chamada pelo núcleo após o resultado
 * terminal do motor e só quando pedida explicitamente na solicitação.
 * Nenhuma mensagem automática acompanha a ligação.
 */
export async function enviarMensagemPosLigacaoPadrao(
  usuarioId: string, destino: { telefoneE164: string }, texto: string,
  origem?: { pessoaChave: string; papel: string },
) {
  if (!evolutionConfigurada()) {
    return { ok: false, erro: 'Evolution não configurada para a mensagem pós-ligação.' }
  }
  const instancia = await instanciaMensagemWhatsapp(usuarioId, origem)
  if (!instancia) {
    return { ok: false, erro: 'WhatsApp comercial de quem pediu não está conectado; mensagem pós-ligação não enviada.' }
  }
  await enviarTexto(instancia, destino.telefoneE164.replace(/\D/g, ''), texto, 0, 15_000)
  return { ok: true, mensagemEnviada: true }
}

export const depsLigacaoSinalPadrao = (): DepsLigacaoSinal => ({
  repo: repoLigacaoSinalPrisma,
  resolverDestino: resolverDestinoSinal,
  env: process.env,
  agora: () => new Date(),
  fetchFn: fetch,
  enviarMensagemPosLigacao: enviarMensagemPosLigacaoPadrao,
  whatsappEmergenciaConfigurado: evolutionConfigurada,
})
