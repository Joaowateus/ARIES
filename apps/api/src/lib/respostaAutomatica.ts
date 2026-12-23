// Serviço da resposta comercial automática (Doutrina ARIES v25, base v24):
// política por pessoa — global do dono p/ todos com WhatsApp comercial
// (sem autorização individual) ou opt-in da própria pessoa —, claim único
// por mensagem-gatilho e aviso ao agente pessoal/Central. Política ativa
// com sessão stale fica pendenteAtivacao: execução só com sessão saudável.
// O envio em si fica em musePessoalAcoes.ts reutilizando
// a aprovação registrada da v23 (token assinado amarrado a política +
// gatilho + hash) — nunca o motor livre de mensagens.
import { createHash, randomUUID } from 'node:crypto'
import { prisma } from './prisma'
import { hashNumeroRemetente, mascararNumeroRemetente } from './identidadeEnvio'
import { avaliarSaudeSessao, chaveTelefone, type AvaliacaoSessao } from './whatsappSaudeRegras'
import { statusMensagemCentralRespostaAutomatica } from './centralAutoLogRegras'
import {
  CLAIM_EXPIRA_MIN, POLITICA_RESPOSTA_AUTO_PADRAO, agentePrioritarioAgora,
  candidataUnicaConversaMotor, claimLiberadoParaNovoAtor, claimMotorConversaResolveAtivo,
  conversaIdClaimMotor, destinoHashConfere, estadoExecucaoRespostaAuto, politicaGlobalJaAplicada,
  type AtorRespostaAuto, type EntradaPoliticaRespostaAuto, type EntradaRegistroMotor,
  type EstadoExecucaoRespostaAuto, type PoliticaRespostaAuto,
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

type LinhaAssistenteSessao = {
  id: string; status: string; conectadoEm: Date | null; ultimoEventoEm: Date | null
  instancia: string | null; numeroWhatsapp: string | null; atendimentoAutomatico: boolean
}
const saudeDaLinhaAssistente = (a: LinhaAssistenteSessao) => {
  const saude = avaliarSaudeSessao(a)
  // Sem instância/número registrado não há identidade comprovada p/ enviar.
  const saudavel = saude.saude === 'SAUDAVEL' && saude.confiavel && !!a.instancia && !!a.numeroWhatsapp
  return {
    assistenteId: a.id, status: a.status, atendimentoAutomatico: a.atendimentoAutomatico,
    saude: saudavel ? saude : { ...saude, confiavel: false },
  }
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
  return saudeDaLinhaAssistente(a)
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
 * Registra/atualiza a política. Ativar (ativo: true) exige autorização já
 * validada nas regras (opt-in da dona v24 OU política do dono v25) e a
 * política fica ATIVA mesmo com sessão stale/caída — mas pendenteAtivacao:
 * execução só quando a sessão estiver saudável/comprovada, robô interno
 * não cede enquanto pendente e nada finge saudável. Repetir a mesma
 * definição não grava de novo (idempotente, versão não sobe).
 * Desativar/revogar/kill-switch sempre pode.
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
  const saudavel = sessaoSaudavel(sessao)
  const agora = new Date()
  const dados = {
    ativo: entrada.ativo,
    pendenteAtivacao: querAtivar && !saudavel,
    killSwitch: entrada.killSwitch,
    horarioInicioMin: entrada.horarioInicioMin,
    horarioFimMin: entrada.horarioFimMin,
    diasSemana: entrada.diasSemana,
    fusoHorario: entrada.fusoHorario,
    tetoHora: entrada.tetoHora,
    tetoDia: entrada.tetoDia,
    tetoConversaDia: entrada.tetoConversaDia,
    ...(entrada.autorizacaoDona || entrada.autorizacaoDono ? {
      autorizadoEm: agora, autorizadoPor: registradoPor,
      canalAutorizacao: entrada.canalAutorizacao, evidenciaRef: entrada.evidenciaRef,
      revogadoEm: null,
    } : {}),
    ...(!entrada.ativo && !entrada.autorizacaoDona && !entrada.autorizacaoDono ? { revogadoEm: agora } : {}),
  }
  const existente = await lerPoliticaRespostaAuto(usuarioId, pessoa)
  // Idempotência: mesma definição já gravada = nada muda (nem versão/aviso).
  if (existente
    && existente.ativo === dados.ativo
    && existente.pendenteAtivacao === dados.pendenteAtivacao
    && existente.killSwitch === dados.killSwitch
    && existente.horarioInicioMin === dados.horarioInicioMin
    && existente.horarioFimMin === dados.horarioFimMin
    && existente.diasSemana.join(',') === dados.diasSemana.join(',')
    && existente.fusoHorario === dados.fusoHorario
    && existente.tetoHora === dados.tetoHora
    && existente.tetoDia === dados.tetoDia
    && existente.tetoConversaDia === dados.tetoConversaDia
    && (!('canalAutorizacao' in dados)
      || (existente.canalAutorizacao === dados.canalAutorizacao
        && existente.autorizadoPor === registradoPor
        && (existente.evidenciaRef ?? null) === (entrada.evidenciaRef ?? null)
        && !existente.revogadoEm))) {
    return {
      ok: true, status: 200, politica: existente, sessao,
      aviso: 'Política já estava exatamente assim (idempotente): nada mudou.',
    }
  }
  const politica = (existente
    ? await prisma.respostaAutomaticaPolitica.update({
      where: { id: existente.id },
      data: { ...dados, versao: { increment: 1 } }, select: selectPolitica,
    })
    : await prisma.respostaAutomaticaPolitica.create({
      data: { usuarioId, pessoa, ...dados }, select: selectPolitica,
    })) as PoliticaLinha
  return {
    ok: true, status: existente ? 200 : 201, politica, sessao,
    aviso: politica.ativo && politica.pendenteAtivacao
      ? `Política ATIVA, execução PENDENTE de sessão saudável (pendenteAtivacao): sessão comercial ${sessao.saude?.saude ?? 'SEM_SESSAO'} (${sessao.saude?.alerta?.codigo ?? 'sem assistente'}) — não finge saudável, robô interno não cede e nada responde sozinho até a sessão estar saudável/comprovada.`
      : politica.ativo
        ? 'Política ativa e sessão saudável: agente pessoal responde sozinho dentro de horário/tetos/escopo seguro; robô interno cede no horário da política; aviso a cada resposta/escalação.'
        : 'Política registrada inativa: nada responde sozinho até ativar (política do dono ou opt-in da dona).',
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

export interface PessoaAtivacaoGlobal {
  pessoa: string
  politica: PoliticaLinha
  sessao: ReturnType<typeof saudeDaLinhaAssistente>
  sessaoSaudavel: boolean
  estadoExecucao: EstadoExecucaoRespostaAuto
  /** false = já estava assim (lote idempotente, sem gravar nem reavisar). */
  alterado: boolean
}

/**
 * Política global do dono (v25): ativa a resposta automática para TODOS os
 * usuários ativos com WhatsApp comercial (AssistenteComercial registrado —
 * inclusive o próprio João, se ele tem assistente/vendedor), sem
 * autorização individual de cada pessoa. Auditoria por pessoa:
 * autorizadoPor = chave do dono (EQUIPE), canalAutorizacao = DONO_GLOBAL,
 * autorizadoEm e evidenciaRef (lote/idempotência). Preserva kill-switch
 * já ligado (parada de emergência não é desfeita em silêncio pelo lote) e
 * horário/tetos existentes, salvo campos informados explicitamente no
 * lote. Sessão stale: política ativa + pendenteAtivacao (execução só com
 * sessão saudável). Idempotente: repetir sem mudança não grava, não sobe
 * versão e não reavisa.
 */
export async function ativarRespostaAutomaticaTodos(args: {
  usuarioId: string
  autorizadoPor: string
  entrada: EntradaPoliticaRespostaAuto
}): Promise<PessoaAtivacaoGlobal[]> {
  const { usuarioId, autorizadoPor, entrada } = args
  const assistentes = await prisma.assistenteComercial.findMany({
    where: { vendedor: { usuarioId, ativo: true } },
    select: {
      id: true, vendedorId: true, status: true, conectadoEm: true,
      ultimoEventoEm: true, instancia: true, numeroWhatsapp: true,
      atendimentoAutomatico: true,
    },
    orderBy: { vendedorId: 'asc' },
  })
  const evidenciaRef = entrada.evidenciaRef
    ?? (entrada.idempotenciaChave ? `lote-dono:${entrada.idempotenciaChave}` : 'lote-dono:v25')
  const agora = new Date()
  const resultado: PessoaAtivacaoGlobal[] = []
  for (const a of assistentes) {
    const pessoa = a.vendedorId
    const sessao = saudeDaLinhaAssistente(a)
    const saudavel = sessaoSaudavel(sessao)
    const existente = await lerPoliticaRespostaAuto(usuarioId, pessoa)
    const base = existente ?? { ...POLITICA_RESPOSTA_AUTO_PADRAO, killSwitch: false }
    const informado = (campo: string) => entrada.camposInformados.includes(campo)
    const desejada = {
      ativo: true,
      pendenteAtivacao: !saudavel,
      // Kill-switch preservado: lote ativa a política, não desfaz parada.
      killSwitch: existente?.killSwitch ?? false,
      horarioInicioMin: informado('horarioInicioMin') ? entrada.horarioInicioMin : base.horarioInicioMin,
      horarioFimMin: informado('horarioFimMin') ? entrada.horarioFimMin : base.horarioFimMin,
      diasSemana: informado('diasSemana') ? entrada.diasSemana : base.diasSemana,
      fusoHorario: informado('fusoHorario') ? entrada.fusoHorario : base.fusoHorario,
      tetoHora: informado('tetoHora') ? entrada.tetoHora : base.tetoHora,
      tetoDia: informado('tetoDia') ? entrada.tetoDia : base.tetoDia,
      tetoConversaDia: informado('tetoConversaDia') ? entrada.tetoConversaDia : base.tetoConversaDia,
    }
    if (existente && politicaGlobalJaAplicada(existente, { ...desejada, autorizadoPor, evidenciaRef })) {
      resultado.push({
        pessoa, politica: existente, sessao, sessaoSaudavel: saudavel,
        estadoExecucao: estadoExecucaoRespostaAuto(existente, saudavel), alterado: false,
      })
      continue
    }
    const dados = {
      ...desejada,
      autorizadoEm: agora, autorizadoPor,
      canalAutorizacao: 'DONO_GLOBAL', evidenciaRef, revogadoEm: null,
    }
    let politica: PoliticaLinha
    if (existente) {
      politica = await prisma.respostaAutomaticaPolitica.update({
        where: { id: existente.id },
        data: { ...dados, versao: { increment: 1 } }, select: selectPolitica,
      }) as PoliticaLinha
    } else {
      try {
        politica = await prisma.respostaAutomaticaPolitica.create({
          data: { usuarioId, pessoa, ...dados }, select: selectPolitica,
        }) as PoliticaLinha
      } catch {
        // Corrida com outro lote/definição: relê e atualiza a linha vencedora.
        const vencedora = await lerPoliticaRespostaAuto(usuarioId, pessoa)
        if (!vencedora) throw new Error(`Falha ao ativar política global para ${pessoa}`)
        politica = politicaGlobalJaAplicada(vencedora, { ...desejada, autorizadoPor, evidenciaRef })
          ? vencedora
          : await prisma.respostaAutomaticaPolitica.update({
            where: { id: vencedora.id },
            data: { ...dados, killSwitch: vencedora.killSwitch, versao: { increment: 1 } },
            select: selectPolitica,
          }) as PoliticaLinha
      }
    }
    resultado.push({
      pessoa, politica, sessao, sessaoSaudavel: saudavel,
      estadoExecucao: estadoExecucaoRespostaAuto(politica, saudavel), alterado: true,
    })
  }
  return resultado
}

/**
 * Coordenação com o robô interno: o agente pessoal é o respondedor desta
 * pessoa agora? O robô consulta isto antes de responder/follow/retomada;
 * sim = robô cede (um responde só). Erro de leitura = robô segue (nunca
 * deixa o cliente sem resposta por falha da política).
 */
/**
 * Sessão voltou a ficar saudável: limpa o pendenteAtivacao gravado na
 * ativação (sem subir a versão da política — horário/tetos/autorização não
 * mudaram). Sem isto, a política executaria mas o robô nunca cederia.
 */
export async function reconciliarPendenteAtivacao(
  politica: PoliticaLinha | null, saudavel: boolean,
): Promise<PoliticaLinha | null> {
  if (!politica?.ativo || !politica.pendenteAtivacao || !saudavel) return politica
  const atualizada = await prisma.respostaAutomaticaPolitica.update({
    where: { id: politica.id }, data: { pendenteAtivacao: false },
    select: selectPolitica,
  }).catch(() => null) as PoliticaLinha | null
  return atualizada ?? { ...politica, pendenteAtivacao: false }
}

export async function agenteRespondeSozinhoAgora(
  usuarioId: string, pessoa: string, agora = new Date(),
): Promise<boolean> {
  const lida = await lerPoliticaRespostaAuto(usuarioId, pessoa)
  if (!lida?.ativo || lida.killSwitch) return false
  // v25: saúde VIVA da sessão também decide — política ativa (mesmo sem
  // pendenteAtivacao gravado) com sessão que caiu/stale não faz o robô
  // ceder: cliente nunca fica sem resposta por sessão do agente morta.
  // Sessão recuperada limpa a pendência gravada e o agente volta a ser o
  // respondedor sem precisar de nova autorização/ativação.
  const sessao = await saudeSessaoDaPessoa(usuarioId, pessoa)
  const saudavel = sessaoSaudavel(sessao)
  const politica = await reconciliarPendenteAtivacao(lida, saudavel)
  return saudavel && agentePrioritarioAgora(politica, agora)
}

export interface ClaimLinha {
  id: string
  usuarioId: string
  pessoa: string
  politicaId: string | null
  politicaVersao: number | null
  conversaId: string | null
  mensagemGatilhoId: string | null
  ator: string
  status: string
  motivo: string | null
  hashConteudo: string | null
  idempotenciaChave: string | null
  respostaMensagemId: string | null
  mensagemExternaId: string | null
  destinoMascarado: string | null
  destinoHash: string | null
  tipoMensagem: string | null
  respostaExternaId: string | null
  expiraEm: Date | null
  criadoEm: Date
  atualizadoEm: Date
}

const selectClaim = {
  id: true, usuarioId: true, pessoa: true, politicaId: true, politicaVersao: true,
  conversaId: true, mensagemGatilhoId: true, ator: true, status: true, motivo: true,
  hashConteudo: true, idempotenciaChave: true, respostaMensagemId: true,
  mensagemExternaId: true, destinoMascarado: true, destinoHash: true,
  tipoMensagem: true, respostaExternaId: true,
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

/**
 * Registro do claim do motor reserva (v28, ator MOTOR): o motor Baileys
 * responde fora do ARIES quando a Evolution está morta. Isto NÃO envia
 * nada — só grava o claim p/ histórico, aviso Central e tetos, idempotente
 * pela mensagem externa do cliente. Replay idêntico devolve o mesmo claim
 * (reaproveitado, sem reavisar); replay divergente é conflito e não
 * sobrescreve. Destino/texto crus são mascarados/hasheados e descartados.
 * Claim REIVINDICADA expira como os demais (motor que some não trava a
 * conversa p/ sempre); ENVIADA nunca é assumida por outro ator.
 */
export async function registrarClaimMotor(args: {
  usuarioId: string
  entrada: EntradaRegistroMotor
  agora?: Date
}): Promise<
  | { ok: true; claim: ClaimLinha; reaproveitado: boolean; concluidoAgora: boolean }
  | { ok: false; status: number; erro: string; claim: ClaimLinha | null }
> {
  const { usuarioId, entrada } = args
  const agora = args.agora ?? new Date()
  const politica = await lerPoliticaRespostaAuto(usuarioId, entrada.pessoaId)
  const destinoMascarado = entrada.destinoFinal
    ? mascararNumeroRemetente(entrada.destinoFinal)
    : entrada.destinoMascarado
  const destinoHash = entrada.destinoFinal
    ? hashNumeroRemetente(entrada.destinoFinal)
    : entrada.destinoHash?.toLowerCase()
  const hashConteudo = entrada.texto
    ? createHash('sha256').update(entrada.texto).digest('hex').slice(0, 32)
    : entrada.textoHash?.toLowerCase()
  // ERR-2026-12-23-001 (flag CLAIM_MOTOR_CONVERSA_RESOLVE=1): conversaId
  // nunca nulo. Resolve a conversa real quando o motor manda destinoFinal
  // e ha candidata unica (chave DDD+8) no assistente da pessoa; sem
  // candidata inequivoca, id sintetico estavel motor:<hash16>. Resolucao
  // e best-effort: falha de leitura nao barra o claim (anti-duplicidade
  // segue pela mensagemExternaId), so cai no sintetico.
  let conversaResolvida: string | null = null
  if (claimMotorConversaResolveAtivo() && !entrada.conversaId && entrada.destinoFinal) {
    const chave = chaveTelefone(entrada.destinoFinal)
    if (chave) {
      const conversas = await prisma.assistenteConversa.findMany({
        where: { assistente: { vendedorId: entrada.pessoaId, vendedor: { usuarioId } } },
        select: { id: true, numeroContato: true },
        orderBy: { ultimaMensagemEm: 'desc' }, take: 2000,
      }).catch(() => [])
      conversaResolvida = candidataUnicaConversaMotor(
        conversas.filter(c => chaveTelefone(c.numeroContato) === chave).map(c => c.id),
      )
    }
  }
  const conversaId = claimMotorConversaResolveAtivo()
    ? conversaIdClaimMotor({ informado: entrada.conversaId, resolvida: conversaResolvida, destinoHash })
    : entrada.conversaId
  const dados = {
    usuarioId, pessoa: entrada.pessoaId,
    politicaId: politica?.id ?? null, politicaVersao: politica?.versao ?? null,
    conversaId, mensagemGatilhoId: entrada.mensagemGatilhoId,
    ator: 'MOTOR', status: entrada.status,
    motivo: entrada.motivo, hashConteudo,
    idempotenciaChave: `motor:${entrada.mensagemExternaId}`.slice(0, 80),
    respostaMensagemId: null,
    mensagemExternaId: entrada.mensagemExternaId,
    destinoMascarado, destinoHash, tipoMensagem: entrada.tipo,
    respostaExternaId: entrada.respostaExternaId,
    expiraEm: entrada.status === 'REIVINDICADA'
      ? new Date(agora.getTime() + CLAIM_EXPIRA_MIN * 60_000) : null,
  }
  try {
    const claim = await prisma.respostaAutomaticaClaim.create({
      data: dados, select: selectClaim,
    }) as ClaimLinha
    return { ok: true, claim, reaproveitado: false, concluidoAgora: entrada.status !== 'REIVINDICADA' }
  } catch {
    // Unicidade (mensagem externa, gatilho ou idempotência): lê o vencedor.
  }
  const existente = await prisma.respostaAutomaticaClaim.findFirst({
    where: {
      OR: [
        { usuarioId, pessoa: entrada.pessoaId, mensagemExternaId: entrada.mensagemExternaId },
        ...(entrada.mensagemGatilhoId ? [{ mensagemGatilhoId: entrada.mensagemGatilhoId }] : []),
      ],
    },
    select: selectClaim,
  }).catch(() => null) as ClaimLinha | null
  if (!existente) {
    return { ok: false, status: 502, erro: 'CLAIM_MOTOR_INDISPONIVEL: não consegui registrar o claim do motor agora; tente de novo com a mesma mensagemExternaId.', claim: null }
  }
  if (existente.ator !== 'MOTOR') {
    return {
      ok: false, status: 409, claim: existente,
      erro: `JA_RESPONDIDO: ${existente.ator} já tem claim desta mensagem (${existente.status}); um responde só — motor não responde por cima e o registro não sobrescreve.`,
    }
  }
  const identico = existente.mensagemExternaId === entrada.mensagemExternaId
    && existente.tipoMensagem === entrada.tipo
    && destinoHashConfere(existente.destinoHash, destinoHash)
    && existente.hashConteudo === hashConteudo
  if (!identico) {
    return {
      ok: false, status: 409, claim: existente,
      erro: 'CONFLITO_REGISTRO_MOTOR: já existe claim do motor p/ esta mensagem externa com tipo/destino/hash diferentes; registro original preservado, nada sobrescrito.',
    }
  }
  // Replay que conclui um claim reivindicado (motor registrou antes de
  // enviar e repete já ENVIADA/FALHA): conclui sem duplicar nem reavisar
  // como novo — quem chama decide o aviso pelo reaproveitado/status.
  if (existente.status === 'REIVINDICADA' && entrada.status !== 'REIVINDICADA') {
    const concluido = await concluirClaimMotor({
      usuarioId, claimId: existente.id, status: entrada.status,
      respostaExternaId: entrada.respostaExternaId, motivo: entrada.motivo,
    })
    if (concluido.ok) return { ok: true, claim: concluido.claim, reaproveitado: true, concluidoAgora: !concluido.reaproveitado }
  }
  return { ok: true, claim: existente, reaproveitado: true, concluidoAgora: false }
}

/** Conclui claim REIVINDICADA do motor (ENVIADA/FALHA); idempotente. */
export async function concluirClaimMotor(args: {
  usuarioId: string
  claimId: string
  status: 'ENVIADA' | 'FALHA'
  respostaExternaId?: string | null
  motivo?: string | null
}): Promise<
  | { ok: true; claim: ClaimLinha; reaproveitado: boolean }
  | { ok: false; status: number; erro: string; claim: ClaimLinha | null }
> {
  const existente = await prisma.respostaAutomaticaClaim.findFirst({
    where: { id: args.claimId, usuarioId: args.usuarioId, ator: 'MOTOR' },
    select: selectClaim,
  }).catch(() => null) as ClaimLinha | null
  if (!existente) {
    return { ok: false, status: 404, erro: 'Claim do motor não encontrado neste usuário.', claim: null }
  }
  if (existente.status === args.status) {
    return { ok: true, claim: existente, reaproveitado: true }
  }
  if (existente.status !== 'REIVINDICADA') {
    return {
      ok: false, status: 409, claim: existente,
      erro: `Claim do motor já concluído como ${existente.status}; conclusão não muda o fato registrado.`,
    }
  }
  const atualizado = await prisma.respostaAutomaticaClaim.updateMany({
    where: { id: existente.id, status: 'REIVINDICADA', atualizadoEm: existente.atualizadoEm },
    data: {
      status: args.status, expiraEm: null,
      respostaExternaId: args.respostaExternaId ?? existente.respostaExternaId,
      motivo: args.motivo?.slice(0, 300) ?? existente.motivo,
    },
  }).catch(() => ({ count: 0 }))
  if (!atualizado.count) {
    return { ok: false, status: 409, erro: 'Claim do motor mudou no meio da conclusão; releia o status.', claim: existente }
  }
  const claim = await prisma.respostaAutomaticaClaim.findUnique({
    where: { id: existente.id }, select: selectClaim,
  }) as ClaimLinha
  return { ok: true, claim, reaproveitado: false }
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
  // v27: teto é da resposta automática total — agente pessoal e resposta
  // rápida do servidor (ROBO_INTERNO) contam juntos, ninguém fura o teto.
  const base = {
    usuarioId: args.usuarioId, pessoa: args.pessoa,
    // v28: resposta do motor reserva também conta no teto da política.
    ator: { in: ['AGENTE_PESSOAL', 'ROBO_INTERNO', 'MOTOR'] },
    status: { in: ['ENVIADA', 'REIVINDICADA', 'ESCALADA'] },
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
 * Aviso ao agente pessoal + Central (v24/v25): mensagem entre agentes da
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
    'Avise a pessoa dona do número agora com este resultado. Preço/condição/estoque nunca saem sozinhos: escalado é decisão dela.',
  ].join('\n').slice(0, 4000)
  const grupoId = randomUUID()
  // ERR-2026-12-22-025: ENVIADA é log, não tarefa. Com
  // CENTRAL_AUTO_LOG_CONCLUIDO=1 nasce CONCLUIDA e não acumula na fila
  // da Central; ESCALADA/FALHA/BLOQUEADA/POLITICA seguem PENDENTE
  // (exigem atenção). Flag desligada = comportamento anterior.
  const logConcluido = statusMensagemCentralRespostaAutomatica(args.estado, process.env) === 'CONCLUIDA'
  await prisma.ultronMensagemAgente.create({
    data: {
      grupoId, conversaId: grupoId, usuarioId: args.usuarioId,
      remetentePessoa: 'EQUIPE', remetentePapel: 'DONO',
      destinatarioPessoa: args.pessoa, alvoTipo: 'PESSOA', tipo: 'CONVERSA',
      assunto, mensagem, prioridade: args.estado === 'ENVIADA' ? 'NORMAL' : 'ALTA',
      ...(logConcluido
        ? { status: 'CONCLUIDA' as const, recebidaEm: new Date(), concluidaEm: new Date() }
        : {}),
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
