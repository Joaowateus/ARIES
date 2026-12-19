// Ligação-sinal para qualquer número do sistema (v20: dono amplo;
// vendedora só WhatsApp de emergência p/ própria carteira):
// implementação Prisma do repositório, resolução do destino (equipe, lead,
// cliente ou conversa) pelo número já registrado e deps padrão. O núcleo
// (travas, tetos, mock/Twilio, webhook) mora em ligacaoSinalCore.ts.
import { prisma } from './prisma'
import { enviarTexto, evolutionConfigurada, ofertarChamadaSinalWhatsapp } from './whatsappEvolution'
import { ESTADOS_QUE_CONTAM, ESTADOS_TRIAL, ESTADOS_WHATSAPP_CONTAM, normalizarTelefoneBR, type TipoDestinoSinal } from './ligacaoSinalRegras'
import { situacaoDe } from './disparo/autorizacao'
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
          ? cliente.ligacaoSinal.count({ where: { usuarioId, pessoaDestino, provedor: 'WHATSAPP_EVOLUTION', estado: { in: [...ESTADOS_WHATSAPP_CONTAM] }, criadoEm: { gte: inicioDia } } })
          : Promise.resolve(0),
        cliente.ligacaoSinal.count({ where: { usuarioId, provedor: 'WHATSAPP_EVOLUTION', estado: { in: [...ESTADOS_WHATSAPP_CONTAM] }, criadoEm: { gte: inicioDia } } }),
        pessoaDestino && motivo
          ? cliente.ligacaoSinal.findFirst({
              where: { usuarioId, pessoaDestino, motivo, provedor: 'WHATSAPP_EVOLUTION', estado: { in: [...ESTADOS_WHATSAPP_CONTAM] } },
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
  if (conversaParada) return 'Este contato pediu para parar as mensagens (opt-out). Sinal não enviado.'
  const clienteBloqueado = await prisma.cliente.findFirst({
    where: { usuarioId, bloqueado: true, telefone: { contains: digitos.slice(-9) } },
    select: { id: true },
  }).catch(() => null)
  if (clienteBloqueado) return 'Cliente bloqueado / pediu para não ser contatado (opt-out). Sinal não enviado.'
  const situacao = await situacaoDe(usuarioId, digitos).catch(() => null)
  if (situacao && situacao.situacao !== 'AUTORIZADO') {
    return situacao.situacao === 'BLOQUEADO'
      ? 'Contato bloqueado (opt-out). Sinal não enviado.'
      : 'Contato pediu para não receber (opt-out). Sinal não enviado.'
  }
  return null
}

async function destinoEquipe(usuarioId: string, pessoaId: string): Promise<ResultadoDestino | null> {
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
    if (!vendedor) return null
    nomeDestino = vendedor.nome
    pessoaDestino = vendedor.id
    pessoaVinculo = vendedor.id
  }
  const vinculo = await prisma.agenteVinculo.findFirst({
    where: { pessoa: pessoaVinculo, numero: { not: null }, verificadoEm: { not: null }, agente: { usuarioId } },
    select: { numero: true },
  })
  const doVinculo = normalizarTelefoneBR(vinculo?.numero)
  if (doVinculo) return { ok: true, destino: { pessoaDestino, tipoDestino: 'EQUIPE', nomeDestino, telefoneE164: doVinculo, fonteNumero: 'AGENTE_VINCULO' } }
  if (!ehDono) {
    const assistente = await prisma.assistenteComercial.findUnique({
      where: { vendedorId: pessoaDestino }, select: { numeroWhatsapp: true },
    })
    const doAssistente = normalizarTelefoneBR(assistente?.numeroWhatsapp)
    if (doAssistente) return { ok: true, destino: { pessoaDestino, tipoDestino: 'EQUIPE', nomeDestino, telefoneE164: doAssistente, fonteNumero: 'ASSISTENTE_COMERCIAL' } }
  }
  return {
    ok: false, status: 422,
    erro: 'Pessoa da equipe sem número vinculado válido (AgenteVinculo verificado ou WhatsApp conectado). Vincule o número dela primeiro; nada foi discado nem simulado.',
  }
}

const leadDaCarteira = (lead: {
  vendedorId: string | null; responsavelFechamentoId: string | null; responsavelQualificacaoId: string | null
}, carteira: string) =>
  lead.vendedorId === carteira || lead.responsavelFechamentoId === carteira
  || lead.responsavelQualificacaoId === carteira

async function destinoLead(
  usuarioId: string, leadId: string, carteiraVendedorId?: string | null,
): Promise<ResultadoDestino | null> {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, usuarioId },
    select: {
      id: true, nomeCliente: true, telefone: true, conversaId: true,
      vendedorId: true, responsavelFechamentoId: true, responsavelQualificacaoId: true,
    },
  })
  if (!lead) return null
  if (carteiraVendedorId && !leadDaCarteira(lead, carteiraVendedorId)) {
    return { ok: false, status: 403, erro: 'Lead fora da sua carteira: vendedora só sinaliza lead/cliente/conversa próprios. Nada foi ofertado.' }
  }
  let telefone = normalizarTelefoneBR(lead.telefone)
  let fonte: 'LEAD_CRM' | 'CONVERSA_WHATSAPP' = 'LEAD_CRM'
  if (!telefone) {
    const conversa = await prisma.assistenteConversa.findFirst({
      where: {
        ...(lead.conversaId ? { id: lead.conversaId } : { leadId: lead.id }),
        assistente: {
          vendedor: { usuarioId, ...(carteiraVendedorId ? { id: carteiraVendedorId } : {}) },
        },
      },
      orderBy: { ultimaMensagemEm: 'desc' },
      select: { numeroContato: true },
    })
    telefone = normalizarTelefoneBR(conversa?.numeroContato)
    fonte = 'CONVERSA_WHATSAPP'
  }
  if (!telefone) return { ok: false, status: 422, erro: 'Lead sem telefone válido no sistema. Nada foi ofertado.' }
  const optOut = await barradoPorOptOut(usuarioId, telefone)
  if (optOut) return { ok: false, status: 403, erro: optOut }
  return { ok: true, destino: { pessoaDestino: lead.id, tipoDestino: 'LEAD', nomeDestino: lead.nomeCliente, telefoneE164: telefone, fonteNumero: fonte, vendedorCarteiraId: carteiraVendedorId ?? lead.vendedorId ?? lead.responsavelFechamentoId ?? lead.responsavelQualificacaoId } }
}

async function destinoCliente(
  usuarioId: string, clienteId: string, carteiraVendedorId?: string | null,
): Promise<ResultadoDestino | null> {
  const cliente = await prisma.cliente.findFirst({
    where: { id: clienteId, usuarioId },
    select: { id: true, nome: true, telefone: true, bloqueado: true },
  })
  if (!cliente) return null
  if (carteiraVendedorId) {
    const leadDela = await prisma.lead.findFirst({
      where: {
        usuarioId, clienteId: cliente.id,
        OR: [
          { vendedorId: carteiraVendedorId },
          { responsavelFechamentoId: carteiraVendedorId },
          { responsavelQualificacaoId: carteiraVendedorId },
        ],
      },
      select: { id: true },
    })
    if (!leadDela) {
      return { ok: false, status: 403, erro: 'Cliente fora da sua carteira (sem lead seu vinculado): vendedora só sinaliza lead/cliente/conversa próprios. Nada foi ofertado.' }
    }
  }
  if (cliente.bloqueado) return { ok: false, status: 403, erro: 'Cliente bloqueado / pediu para não ser contatado (opt-out). Sinal não enviado.' }
  const telefone = normalizarTelefoneBR(cliente.telefone)
  if (!telefone) return { ok: false, status: 422, erro: 'Cliente sem telefone válido no sistema. Nada foi ofertado.' }
  const optOut = await barradoPorOptOut(usuarioId, telefone)
  if (optOut) return { ok: false, status: 403, erro: optOut }
  return { ok: true, destino: { pessoaDestino: cliente.id, tipoDestino: 'CLIENTE', nomeDestino: cliente.nome, telefoneE164: telefone, fonteNumero: 'CLIENTE_CRM', vendedorCarteiraId: carteiraVendedorId ?? null } }
}

async function destinoConversa(
  usuarioId: string, conversaId: string, carteiraVendedorId?: string | null,
): Promise<ResultadoDestino | null> {
  const conversa = await prisma.assistenteConversa.findFirst({
    where: { id: conversaId, assistente: { vendedor: { usuarioId } } },
    select: {
      id: true, nomeContato: true, numeroContato: true, followParado: true,
      assistente: { select: { vendedorId: true } },
    },
  })
  if (!conversa) return null
  if (carteiraVendedorId && conversa.assistente.vendedorId !== carteiraVendedorId) {
    return { ok: false, status: 403, erro: 'Conversa fora da sua carteira: vendedora só sinaliza lead/cliente/conversa próprios. Nada foi ofertado.' }
  }
  if (conversa.followParado === 'PEDIU_PARAR') {
    return { ok: false, status: 403, erro: 'Este contato pediu para parar as mensagens (opt-out). Sinal não enviado.' }
  }
  const telefone = normalizarTelefoneBR(conversa.numeroContato)
  if (!telefone) return { ok: false, status: 422, erro: 'Conversa sem número válido no sistema. Nada foi ofertado.' }
  const optOut = await barradoPorOptOut(usuarioId, telefone)
  if (optOut) return { ok: false, status: 403, erro: optOut }
  return { ok: true, destino: { pessoaDestino: conversa.id, tipoDestino: 'CONVERSA', nomeDestino: conversa.nomeContato, telefoneE164: telefone, fonteNumero: 'CONVERSA_WHATSAPP', vendedorCarteiraId: conversa.assistente.vendedorId } }
}

export async function resolverDestinoSinal(
  usuarioId: string, pessoaId: string, tipoDestino: TipoDestinoSinal = 'EQUIPE',
  carteiraVendedorId?: string | null,
): Promise<ResultadoDestino> {
  // Vendedora (v20): equipe nunca entra, mesmo se o id coincidir com registro.
  if (carteiraVendedorId && tipoDestino === 'EQUIPE') {
    return { ok: false, status: 403, erro: 'Vendedora não sinaliza equipe/dono/colega: só lead/cliente/conversa da própria carteira.' }
  }
  const tentativas: Array<() => Promise<ResultadoDestino | null>> =
    tipoDestino === 'LEAD' ? [() => destinoLead(usuarioId, pessoaId, carteiraVendedorId)]
    : tipoDestino === 'CLIENTE' ? [() => destinoCliente(usuarioId, pessoaId, carteiraVendedorId)]
    : tipoDestino === 'CONVERSA' ? [() => destinoConversa(usuarioId, pessoaId, carteiraVendedorId)]
    : [
        () => destinoEquipe(usuarioId, pessoaId),
        () => destinoLead(usuarioId, pessoaId),
        () => destinoCliente(usuarioId, pessoaId),
        () => destinoConversa(usuarioId, pessoaId),
      ]
  for (const tentar of tentativas) {
    const r = await tentar()
    if (r) return r
  }
  return {
    ok: false, status: 404,
    erro: 'Destino não encontrado nos números do sistema (equipe ativa, lead, cliente ou conversa). Telefone livre é recusado.',
  }
}

/** Compatibilidade: nome anterior da resolução de destino. */
export const resolverDestinoEquipeSinal = resolverDestinoSinal

/**
 * Canal WhatsApp de EMERGÊNCIA (Evolution atual): oferta de chamada pela
 * instância do agente/comercial do dono + mensagem de alerta logo depois.
 * Não confirma toque/atendimento (estado OFERTADA). Destino já resolvido
 * do sistema (equipe/lead/cliente/conversa), tetos/kill-switch. V20:
 * vendedora oferta pela instância do WhatsApp comercial DELA (assistente
 * conectado); sem instância dela, falha honesta — nunca usa o número do
 * dono disfarçado.
 */
export async function dispararWhatsappEmergenciaPadrao(
  usuarioId: string, destino: { telefoneE164: string; tipoDestino?: string },
  origem?: { pessoaChave: string; papel: string },
) {
  if (!evolutionConfigurada()) {
    return { ok: false, erro: 'Evolution não configurada (EVOLUTION_API_URL/EVOLUTION_API_KEY).' }
  }
  let instancia = process.env.WHATSAPP_SINAL_INSTANCIA?.trim() || null
  if (!instancia && origem?.papel === 'VENDEDOR') {
    const dela = await prisma.assistenteComercial.findUnique({
      where: { vendedorId: origem.pessoaChave },
      select: { instancia: true, status: true, vendedor: { select: { usuarioId: true, ativo: true } } },
    })
    if (dela?.instancia && dela.status === 'CONECTADO'
      && dela.vendedor.usuarioId === usuarioId && dela.vendedor.ativo) {
      instancia = dela.instancia
    } else {
      return { ok: false, erro: 'WhatsApp comercial da vendedora não está conectado na Evolution; sinal não ofertado pelo número do dono.' }
    }
  }
  if (!instancia) {
    const agente = await prisma.agenteWhatsapp.findUnique({
      where: { usuarioId }, select: { instancia: true, status: true },
    })
    if (agente?.instancia && agente.status === 'CONECTADO') instancia = agente.instancia
  }
  if (!instancia) {
    // Dono também é vendedor na operação: usa o WhatsApp comercial dele
    // (assistente conectado do vendedor com o mesmo nome do usuário).
    const dono = await prisma.proLaboreUsuario.findUnique({
      where: { id: usuarioId }, select: { nome: true },
    })
    const assistente = dono ? await prisma.assistenteComercial.findFirst({
      where: {
        status: 'CONECTADO', instancia: { not: null },
        vendedor: { usuarioId, ativo: true, nome: { startsWith: dono.nome, mode: 'insensitive' } },
      },
      select: { instancia: true },
    }) : null
    instancia = assistente?.instancia ?? null
  }
  if (!instancia) {
    return { ok: false, erro: 'WhatsApp comercial/agente do dono não está conectado na Evolution.' }
  }
  const numero = destino.telefoneE164.replace(/\D/g, '')
  const oferta = await ofertarChamadaSinalWhatsapp(instancia, numero, 12)
  let mensagemEnviada = false
  try {
    await enviarTexto(
      instancia, numero,
      destino.tipoDestino && destino.tipoDestino !== 'EQUIPE'
        ? 'Sinal ARIES: preciso falar contigo agora. Me responde aqui no WhatsApp, por favor.'
        : 'Sinal ARIES (emergência): preciso falar contigo agora. Confere a Central Ultron e responde confirmando.',
      0, 15_000,
    )
    mensagemEnviada = true
  } catch { /* oferta registrada; mensagem é reforço, falha não apaga o sinal */ }
  return { ok: true, refId: oferta.refId, mensagemEnviada }
}

export const depsLigacaoSinalPadrao = (): DepsLigacaoSinal => ({
  repo: repoLigacaoSinalPrisma,
  resolverDestino: resolverDestinoSinal,
  env: process.env,
  agora: () => new Date(),
  fetchFn: fetch,
  dispararWhatsappEmergencia: dispararWhatsappEmergenciaPadrao,
  whatsappEmergenciaConfigurado: evolutionConfigurada,
})
