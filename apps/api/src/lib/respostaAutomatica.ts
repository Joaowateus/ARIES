// Serviço da resposta comercial automática (Doutrina ARIES v24): política
// opt-in por pessoa, claim único por mensagem-gatilho e aviso ao agente
// pessoal/Central. O envio em si fica em musePessoalAcoes.ts reutilizando
// a aprovação registrada da v23 (token assinado amarrado a política +
// gatilho + hash) — nunca o motor livre de mensagens.
import { randomUUID } from 'node:crypto'
import { prisma } from './prisma'
import { avaliarSaudeSessao, type AvaliacaoSessao } from './whatsappSaudeRegras'
import {
  CLAIM_EXPIRA_MIN, agentePrioritarioAgora, claimLiberadoParaNovoAtor,
  type AtorRespostaAuto, type EntradaPoliticaRespostaAuto, type PoliticaRespostaAuto,
} from './respostaAutomaticaRegras'

export interface PoliticaLinha extends PoliticaRespostaAuto {
  id: string
  usuarioId: string
  pessoa: string
  pendenteAtivacao: boolean
  autorizadoEm: Date | null
  autorizadoPor: string | null
  canalAutorizacao: string | null
  evidenciaRef: string | null
  revogadoEm: Date | null
  versao: number
  criadoEm: Date
  atualizadoEm: Date
}

const selectPolitica = {
  id: true, usuarioId: true, pessoa: true, ativo: true, pendenteAtivacao: true,
  killSwitch: true, horarioInicioMin: true, horarioFimMin: true, diasSemana: true,
  fusoHorario: true, tetoHora: true, tetoDia: true, tetoConversaDia: true,
  autorizadoEm: true, autorizadoPor: true, canalAutorizacao: true, evidenciaRef: true,
  revogadoEm: true, versao: true, criadoEm: true, atualizadoEm: true,
} as const

export async function lerPoliticaRespostaAuto(
  usuarioId: string, pessoa: string,
): Promise<PoliticaLinha | null> {
  return prisma.respostaAutomaticaPolitica.findUnique({
    where: { usuarioId_pessoa: { usuarioId, pessoa } }, select: selectPolitica,
  }).catch(() => null) as Promise<PoliticaLinha | null>
}

export async function listarPoliticasRespostaAuto(usuarioId: string): Promise<PoliticaLinha[]> {
  return prisma.respostaAutomaticaPolitica.findMany({
    where: { usuarioId }, select: selectPolitica, orderBy: { pessoa: 'asc' },
  }).catch(() => []) as Promise<PoliticaLinha[]>
}

/** Saúde real da sessão comercial da pessoa (stale nunca é saudável). */
export async function saudeSessaoDaPessoa(
  usuarioId: string, pessoa: string,
): Promise<{ assistenteId: string | null; status: string | null; saude: AvaliacaoSessao | null; atendimentoAutomatico: boolean | null }> {
  const a = await prisma.assistenteComercial.findFirst({
    where: { vendedorId: pessoa, vendedor: { usuarioId } },
    select: {
      id: true, status: true, conectadoEm: true, ultimoEventoEm: true,
      instancia: true, numeroWhatsapp: true, atendimentoAutomatico: true,
    },
  }).catch(() => null)
  if (!a) return { assistenteId: null, status: null, saude: null, atendimentoAutomatico: null }
  const saude = avaliarSaudeSessao(a)
  // Sem instância/número registrado não há identidade comprovada p/ enviar.
  const saudavel = saude.saude === 'SAUDAVEL' && saude.confiavel && !!a.instancia && !!a.numeroWhatsapp
  return {
    assistenteId: a.id, status: a.status, atendimentoAutomatico: a.atendimentoAutomatico,
    saude: saudavel ? saude : { ...saude, confiavel: false },
  }
}

export const sessaoSaudavel = (s: Awaited<ReturnType<typeof saudeSessaoDaPessoa>>) =>
  !!s.saude && s.saude.saude === 'SAUDAVEL' && s.saude.confiavel

export interface ResultadoDefinirPolitica {
  ok: boolean
  status: number
  erro?: string
  politica?: PoliticaLinha
  sessao?: Awaited<ReturnType<typeof saudeSessaoDaPessoa>>
  aviso?: string
}

/**
 * Registra/atualiza a política. Ativar (ativo: true) só com opt-in da dona
 * já validado nas regras E sessão comercial saudável agora: com sessão
 * stale/caída, a política fica registrada como pendenteAtivacao (pronta,
 * sem responder) e a ativação é recusada com o motivo — nunca ativa no
 * escuro. Desativar/revogar/kill-switch sempre pode.
 */
export async function definirPoliticaRespostaAuto(args: {
  usuarioId: string
  pessoa: string
  registradoPor: string
  entrada: EntradaPoliticaRespostaAuto
}): Promise<ResultadoDefinirPolitica> {
  const { usuarioId, pessoa, registradoPor, entrada } = args
  const sessao = await saudeSessaoDaPessoa(usuarioId, pessoa)
  const querAtivar = entrada.ativo && !entrada.killSwitch
  const podeAtivar = querAtivar && sessaoSaudavel(sessao)
  const agora = new Date()
  const dados = {
    ativo: podeAtivar,
    pendenteAtivacao: querAtivar && !podeAtivar,
    killSwitch: entrada.killSwitch,
    horarioInicioMin: entrada.horarioInicioMin,
    horarioFimMin: entrada.horarioFimMin,
    diasSemana: entrada.diasSemana,
    fusoHorario: entrada.fusoHorario,
    tetoHora: entrada.tetoHora,
    tetoDia: entrada.tetoDia,
    tetoConversaDia: entrada.tetoConversaDia,
    ...(entrada.autorizacaoDona ? {
      autorizadoEm: agora, autorizadoPor: registradoPor,
      canalAutorizacao: entrada.canalAutorizacao, evidenciaRef: entrada.evidenciaRef,
      revogadoEm: null,
    } : {}),
    ...(!entrada.ativo && !entrada.autorizacaoDona ? { revogadoEm: agora } : {}),
  }
  const existente = await lerPoliticaRespostaAuto(usuarioId, pessoa)
  const politica = (existente
    ? await prisma.respostaAutomaticaPolitica.update({
      where: { id: existente.id },
      data: { ...dados, versao: { increment: 1 } }, select: selectPolitica,
    })
    : await prisma.respostaAutomaticaPolitica.create({
      data: { usuarioId, pessoa, ...dados }, select: selectPolitica,
    })) as PoliticaLinha
  if (querAtivar && !podeAtivar) {
    return {
      ok: false, status: 409, politica, sessao,
      erro: `SESSAO_NAO_SAUDAVEL: política registrada e pronta (pendenteAtivacao), mas NÃO ativada — sessão comercial ${sessao.saude?.saude ?? 'SEM_SESSAO'} (${sessao.saude?.alerta?.codigo ?? 'sem assistente'}). Ativa só depois de a sessão estar saudável/comprovada e nova confirmação de ativação.`,
    }
  }
  return {
    ok: true, status: existente ? 200 : 201, politica, sessao,
    aviso: politica.ativo
      ? 'Política ativa: agente pessoal responde sozinho dentro de horário/tetos/escopo seguro; robô interno cede no horário da política; aviso a cada resposta/escalação.'
      : 'Política registrada inativa: nada responde sozinho até ativar com opt-in da dona e sessão saudável.',
  }
}

/** Kill-switch por pessoa (dona ou dono): para na hora, sem apagar política. */
export async function definirKillSwitchRespostaAuto(args: {
  usuarioId: string
  pessoa: string
  ligado: boolean
}): Promise<PoliticaLinha | null> {
  const existente = await lerPoliticaRespostaAuto(args.usuarioId, args.pessoa)
  if (!existente) {
    if (!args.ligado) return null
    return prisma.respostaAutomaticaPolitica.create({
      data: { usuarioId: args.usuarioId, pessoa: args.pessoa, ativo: false, killSwitch: true },
      select: selectPolitica,
    }) as Promise<PoliticaLinha>
  }
  return prisma.respostaAutomaticaPolitica.update({
    where: { id: existente.id },
    data: { killSwitch: args.ligado, versao: { increment: 1 } },
    select: selectPolitica,
  }) as Promise<PoliticaLinha>
}

/**
 * Coordenação com o robô interno: o agente pessoal é o respondedor desta
 * pessoa agora? O robô consulta isto antes de responder/follow/retomada;
 * sim = robô cede (um responde só). Erro de leitura = robô segue (nunca
 * deixa o cliente sem resposta por falha da política).
 */
export async function agenteRespondeSozinhoAgora(
  usuarioId: string, pessoa: string, agora = new Date(),
): Promise<boolean> {
  const politica = await lerPoliticaRespostaAuto(usuarioId, pessoa)
  return agentePrioritarioAgora(politica, agora)
}

export interface ClaimLinha {
  id: string
  usuarioId: string
  pessoa: string
  politicaId: string | null
  politicaVersao: number | null
  conversaId: string
  mensagemGatilhoId: string
  ator: string
  status: string
  motivo: string | null
  hashConteudo: string | null
  idempotenciaChave: string | null
  respostaMensagemId: string | null
  expiraEm: Date | null
  criadoEm: Date
  atualizadoEm: Date
}

const selectClaim = {
  id: true, usuarioId: true, pessoa: true, politicaId: true, politicaVersao: true,
  conversaId: true, mensagemGatilhoId: true, ator: true, status: true, motivo: true,
  hashConteudo: true, idempotenciaChave: true, respostaMensagemId: true,
  expiraEm: true, criadoEm: true, atualizadoEm: true,
} as const

export type ResultadoClaim =
  | { ok: true; claim: ClaimLinha; reaproveitado: boolean }
  | { ok: false; claim: ClaimLinha | null; motivo: string }

/**
 * Reivindica a mensagem-gatilho para um ator. Único no banco por
 * mensagemGatilhoId: corrida agente × robô tem um vencedor só. Claim
 * expirado/falho/escalado sem envio pode ser assumido (update condicional
 * no status/expiração lidos); ENVIADA nunca é assumida.
 */
export async function reivindicarResposta(args: {
  usuarioId: string
  pessoa: string
  conversaId: string
  mensagemGatilhoId: string
  ator: AtorRespostaAuto
  politicaId?: string | null
  politicaVersao?: number | null
  hashConteudo?: string | null
  idempotenciaChave?: string | null
  agora?: Date
}): Promise<ResultadoClaim> {
  const agora = args.agora ?? new Date()
  const expiraEm = new Date(agora.getTime() + CLAIM_EXPIRA_MIN * 60_000)
  const dados = {
    usuarioId: args.usuarioId, pessoa: args.pessoa, conversaId: args.conversaId,
    mensagemGatilhoId: args.mensagemGatilhoId, ator: args.ator,
    politicaId: args.politicaId ?? null, politicaVersao: args.politicaVersao ?? null,
    hashConteudo: args.hashConteudo ?? null,
    idempotenciaChave: args.idempotenciaChave ?? null,
    status: 'REIVINDICADA', motivo: null, respostaMensagemId: null, expiraEm,
  }
  try {
    const claim = await prisma.respostaAutomaticaClaim.create({
      data: dados, select: selectClaim,
    }) as ClaimLinha
    return { ok: true, claim, reaproveitado: false }
  } catch {
    // Unicidade do gatilho (ou da idempotência): lê o vencedor e decide.
  }
  const existente = await prisma.respostaAutomaticaClaim.findFirst({
    where: {
      OR: [
        { mensagemGatilhoId: args.mensagemGatilhoId },
        ...(args.idempotenciaChave
          ? [{ usuarioId: args.usuarioId, pessoa: args.pessoa, idempotenciaChave: args.idempotenciaChave }]
          : []),
      ],
    },
    select: selectClaim,
  }).catch(() => null) as ClaimLinha | null
  if (!existente) return { ok: false, claim: null, motivo: 'CLAIM_INDISPONIVEL' }
  const mesmoPedido = existente.ator === args.ator
    && existente.mensagemGatilhoId === args.mensagemGatilhoId
    && !!args.idempotenciaChave
    && existente.idempotenciaChave === args.idempotenciaChave
    && existente.hashConteudo === (args.hashConteudo ?? null)
  if (mesmoPedido && existente.status === 'ENVIADA') {
    return { ok: true, claim: existente, reaproveitado: true }
  }
  if (!claimLiberadoParaNovoAtor(existente, agora)) {
    return {
      ok: false, claim: existente,
      motivo: existente.status === 'ENVIADA'
        ? `JA_RESPONDIDO: ${existente.ator} já respondeu esta mensagem; um responde só, nenhum reenvio.`
        : `CLAIM_OCUPADO: ${existente.ator} está respondendo esta mensagem (${existente.status}); um responde só.`,
    }
  }
  // Assume claim liberado de forma condicional: se outro ator assumiu no
  // meio, o update não casa e quem perdeu não envia.
  const assumido = await prisma.respostaAutomaticaClaim.updateMany({
    where: {
      id: existente.id, status: existente.status,
      atualizadoEm: existente.atualizadoEm,
    },
    data: { ...dados, mensagemGatilhoId: existente.mensagemGatilhoId },
  }).catch(() => ({ count: 0 }))
  if (!assumido.count) {
    return { ok: false, claim: existente, motivo: 'CLAIM_OCUPADO: outro ator assumiu a resposta desta mensagem.' }
  }
  const claim = await prisma.respostaAutomaticaClaim.findUnique({
    where: { id: existente.id }, select: selectClaim,
  }) as ClaimLinha
  return { ok: true, claim, reaproveitado: false }
}

export async function concluirClaim(
  claimId: string,
  status: 'ENVIADA' | 'ESCALADA' | 'BLOQUEADA' | 'FALHA',
  dados: { motivo?: string | null; respostaMensagemId?: string | null } = {},
): Promise<void> {
  await prisma.respostaAutomaticaClaim.update({
    where: { id: claimId },
    data: {
      status, motivo: dados.motivo?.slice(0, 300) ?? null,
      respostaMensagemId: dados.respostaMensagemId ?? null, expiraEm: null,
    },
  }).catch(() => undefined)
}

/** Contagens dos tetos: só respostas automáticas enviadas/reivindicadas. */
export async function contagensRespostaAuto(args: {
  usuarioId: string
  pessoa: string
  conversaId: string
  inicioDia: Date
  agora?: Date
}): Promise<{ ultimaHora: number; hoje: number; conversaHoje: number }> {
  const agora = args.agora ?? new Date()
  const base = {
    usuarioId: args.usuarioId, pessoa: args.pessoa, ator: 'AGENTE_PESSOAL',
    status: { in: ['ENVIADA', 'REIVINDICADA'] },
  }
  const [ultimaHora, hoje, conversaHoje] = await Promise.all([
    prisma.respostaAutomaticaClaim.count({
      where: { ...base, criadoEm: { gte: new Date(agora.getTime() - 3600e3) } },
    }).catch(() => Number.MAX_SAFE_INTEGER),
    prisma.respostaAutomaticaClaim.count({
      where: { ...base, criadoEm: { gte: args.inicioDia } },
    }).catch(() => Number.MAX_SAFE_INTEGER),
    prisma.respostaAutomaticaClaim.count({
      where: { ...base, conversaId: args.conversaId, criadoEm: { gte: args.inicioDia } },
    }).catch(() => Number.MAX_SAFE_INTEGER),
  ])
  return { ultimaHora, hoje, conversaHoje }
}

/**
 * Aviso ao agente pessoal + Central (v24): mensagem entre agentes da
 * Central (EQUIPE/Ultron -> agente da pessoa, auditada, dona é avisada
 * pelo agente dela) e evento na ponte p/ a pessoa e p/ o dono. Sem PII:
 * ids, estado e motivo — nunca texto do cliente nem telefone.
 */
export async function avisarRespostaAutomatica(args: {
  usuarioId: string
  pessoa: string
  conversaId: string
  claimId: string | null
  estado: 'ENVIADA' | 'ESCALADA' | 'BLOQUEADA' | 'FALHA' | 'POLITICA'
  detalhe: string
}): Promise<void> {
  const assunto = `[Resposta automática] ${args.estado}`.slice(0, 140)
  const mensagem = [
    `Resposta comercial automática: ${args.estado}.`,
    args.detalhe.slice(0, 600),
    `Conversa: ${args.conversaId}${args.claimId ? ` · claim: ${args.claimId}` : ''}`,
    'Avise a dona do número agora com este resultado. Preço/condição/estoque nunca saem sozinhos: escalado é decisão dela.',
  ].join('\n').slice(0, 4000)
  const grupoId = randomUUID()
  await prisma.ultronMensagemAgente.create({
    data: {
      grupoId, conversaId: grupoId, usuarioId: args.usuarioId,
      remetentePessoa: 'EQUIPE', remetentePapel: 'DONO',
      destinatarioPessoa: args.pessoa, alvoTipo: 'PESSOA', tipo: 'CONVERSA',
      assunto, mensagem, prioridade: args.estado === 'ENVIADA' ? 'NORMAL' : 'ALTA',
    },
  }).catch(() => undefined)
  const dados = { estado: args.estado, claimId: args.claimId, detalhe: args.detalhe.slice(0, 300) }
  await prisma.ponteEvento.createMany({
    data: [
      {
        usuarioId: args.usuarioId, tipo: 'RESPOSTA_AUTOMATICA',
        pessoaAlvo: args.pessoa, conversaId: args.conversaId, dados,
      },
      {
        usuarioId: args.usuarioId, tipo: 'RESPOSTA_AUTOMATICA',
        pessoaAlvo: 'EQUIPE', conversaId: args.conversaId, dados,
      },
    ],
  }).catch(() => undefined)
}
