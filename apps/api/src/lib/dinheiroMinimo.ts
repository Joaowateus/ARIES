// Dinheiro mínimo — serviço emissor (22/12/2026). Atrás de DINHEIRO_MINIMO:
// desligada (padrão) = dry-run: monta/valida o evento e NÃO grava nada
// (nem evento, nem pendência), comparável ao adaptador local provado.
// Ligada: upsert idempotente por (usuarioId, chave) — replay/reemissão
// atualiza o mesmo evento, nunca duplica. Emissor NUNCA derruba o ponto de
// escrita que o chamou (venda/perda/etapa já gravadas valem): erro aqui é
// logado sem PII e a varredura/reemissão reconcilia depois.
// Pendência visível, sem bloqueio cego: PERDIDO sem motivo e avanço que
// pula MQL não travam o vendedor; viram PendenciaDinheiro aberta do dono
// do lead, resolvível com confirmação humana (nunca motivo/origem chutado).
// Rollback: DINHEIRO_MINIMO=0 para toda escrita nova sem deploy; eventos e
// pendências já gravados continuam legíveis; tabelas são aditivas.
import { prisma } from './prisma'
import { gastoDoMes } from './gastoAnuncios'
import {
  calcularIndicadoresDinheiro, custoParaEventoDinheiro, decisaoAvancoDinheiro,
  dinheiroMinimoLigado, mqlParaEventoDinheiro, perdaParaEventoDinheiro,
  vendaParaEventoDinheiro, type EventoDinheiro, type ResultadoEvento,
  type TipoPendenciaDinheiro,
} from './dinheiroMinimoRegras'

export interface ResultadoEmissao {
  ok: boolean; ligado: boolean; dryRun: boolean; gravado: boolean
  chave?: string; recusado?: string; pendencia?: TipoPendenciaDinheiro; erro?: string
}

const SELECT_LEAD_SEGURO = {
  id: true, usuarioId: true, etapa: true, estagio: true, motivoPerda: true,
  estagioPerda: true, perdidoEm: true, atualizadoEm: true, entrouNaEtapaEm: true,
  criadoEm: true, origemTipo: true, origem: true, canalEntrada: true,
  origemCampanha: true, vendedorId: true, modeloInteresse: true, formaPagamento: true,
} as const
const SELECT_VENDA_SEGURA = {
  id: true, usuarioId: true, situacao: true, data: true, criadoEm: true,
  valorVenda: true, valorComissao: true, origem: true, canalEntrada: true,
  modelo: true, vendedorId: true,
  lead: { select: { id: true, origemTipo: true, origemCampanha: true } },
} as const

async function gravarEvento(usuarioId: string, e: EventoDinheiro) {
  const dados = { ...e, usuarioId, status: 'ATIVO' }
  await prisma.eventoDinheiro.upsert({
    where: { usuarioId_chave: { usuarioId, chave: e.chave } },
    create: dados,
    // Reemissão atualiza o fato (ex.: valor da venda corrigido, perda de
    // novo após reativação); a chave é a identidade, nunca nasce duplicado.
    update: { ...dados, chave: undefined, usuarioId: undefined },
  })
}

async function abrirPendencia(usuarioId: string, leadId: string, vendedorId: string | null, tipo: TipoPendenciaDinheiro, detalhe: string) {
  await prisma.pendenciaDinheiro.upsert({
    where: { usuarioId_leadId_tipo: { usuarioId, leadId, tipo } },
    create: { usuarioId, leadId, vendedorId, tipo, detalhe },
    update: { vendedorId, detalhe, status: 'ABERTA', resolvidaEm: null, resolucao: null },
  })
}

async function emitir(usuarioId: string, r: ResultadoEvento, ctx?: { leadId: string; vendedorId: string | null }): Promise<ResultadoEmissao> {
  const ligado = dinheiroMinimoLigado()
  if ('recusado' in r) {
    // Recusa com pendência (perda sem motivo): só grava pendência se ligado.
    if (ligado && r.pendencia && ctx) {
      try { await abrirPendencia(usuarioId, ctx.leadId, ctx.vendedorId, r.pendencia, r.recusado) }
      catch (e) { console.error('[dinheiro-minimo] pendencia falhou', r.pendencia, ctx.leadId, e instanceof Error ? e.message : 'erro') }
    }
    return { ok: true, ligado, dryRun: !ligado, gravado: false, recusado: r.recusado, pendencia: r.pendencia }
  }
  if (!ligado) return { ok: true, ligado, dryRun: true, gravado: false, chave: r.evento.chave }
  try {
    await gravarEvento(usuarioId, r.evento)
    return { ok: true, ligado, dryRun: false, gravado: true, chave: r.evento.chave }
  } catch (e) {
    console.error('[dinheiro-minimo] emissao falhou', r.evento.chave, e instanceof Error ? e.message : 'erro')
    return { ok: false, ligado, dryRun: false, gravado: false, chave: r.evento.chave, erro: 'emissao-falhou-reemitir-depois' }
  }
}

/** Venda CONFIRMADA (criação já confirmada, confirmação do dono, correção de valor). */
export async function emitirVendaDinheiro(vendaId: string): Promise<ResultadoEmissao> {
  try {
    const v = await prisma.venda.findUnique({ where: { id: vendaId }, select: SELECT_VENDA_SEGURA })
    if (!v) return { ok: false, ligado: dinheiroMinimoLigado(), dryRun: !dinheiroMinimoLigado(), gravado: false, erro: 'venda-nao-encontrada' }
    return emitir(v.usuarioId, vendaParaEventoDinheiro(v))
  } catch (e) {
    console.error('[dinheiro-minimo] emitirVenda falhou', vendaId, e instanceof Error ? e.message : 'erro')
    return { ok: false, ligado: dinheiroMinimoLigado(), dryRun: !dinheiroMinimoLigado(), gravado: false, erro: 'emissao-falhou-reemitir-depois' }
  }
}

/** Venda cancelada/excluída: evento sai dos indicadores, sem apagar a trilha. */
export async function invalidarVendaDinheiro(usuarioId: string, vendaId: string, status: 'CANCELADO' | 'EXCLUIDO'): Promise<ResultadoEmissao> {
  const ligado = dinheiroMinimoLigado()
  if (!ligado) return { ok: true, ligado, dryRun: true, gravado: false, chave: `venda:${vendaId}` }
  try {
    await prisma.eventoDinheiro.updateMany({ where: { usuarioId, chave: `venda:${vendaId}` }, data: { status } })
    return { ok: true, ligado, dryRun: false, gravado: true, chave: `venda:${vendaId}` }
  } catch (e) {
    console.error('[dinheiro-minimo] invalidarVenda falhou', vendaId, e instanceof Error ? e.message : 'erro')
    return { ok: false, ligado, dryRun: false, gravado: false, erro: 'emissao-falhou-reemitir-depois' }
  }
}

/** Perda registrada (registrarPerda / caminho legado). Sem motivo = pendência. */
export async function emitirPerdaDinheiro(leadId: string): Promise<ResultadoEmissao> {
  try {
    const l = await prisma.lead.findUnique({ where: { id: leadId }, select: SELECT_LEAD_SEGURO })
    if (!l) return { ok: false, ligado: dinheiroMinimoLigado(), dryRun: !dinheiroMinimoLigado(), gravado: false, erro: 'lead-nao-encontrado' }
    const r = await emitir(l.usuarioId, perdaParaEventoDinheiro(l), { leadId: l.id, vendedorId: l.vendedorId })
    if (r.gravado) await resolverPendenciaInterna(l.usuarioId, l.id, 'PERDIDO_SEM_MOTIVO', 'motivo-registrado')
    return r
  } catch (e) {
    console.error('[dinheiro-minimo] emitirPerda falhou', leadId, e instanceof Error ? e.message : 'erro')
    return { ok: false, ligado: dinheiroMinimoLigado(), dryRun: !dinheiroMinimoLigado(), gravado: false, erro: 'emissao-falhou-reemitir-depois' }
  }
}

/** Lead reativado: perda anterior sai dos indicadores até perder de novo. */
export async function invalidarPerdaDinheiro(usuarioId: string, leadId: string): Promise<ResultadoEmissao> {
  const ligado = dinheiroMinimoLigado()
  if (!ligado) return { ok: true, ligado, dryRun: true, gravado: false, chave: `perda:${leadId}` }
  try {
    await prisma.eventoDinheiro.updateMany({ where: { usuarioId, chave: `perda:${leadId}`, status: 'ATIVO' }, data: { status: 'REATIVADO' } })
    return { ok: true, ligado, dryRun: false, gravado: true, chave: `perda:${leadId}` }
  } catch (e) {
    console.error('[dinheiro-minimo] invalidarPerda falhou', leadId, e instanceof Error ? e.message : 'erro')
    return { ok: false, ligado, dryRun: false, gravado: false, erro: 'emissao-falhou-reemitir-depois' }
  }
}

/**
 * Avanço de etapa (gravarEtapa): entrar em MQL emite uma vez; pular MQL
 * abre pendência visível e NÃO emite. Nunca bloqueia o avanço.
 */
export async function registrarAvancoDinheiro(leadId: string, anterior: string | null, destino: string): Promise<ResultadoEmissao> {
  const ligado = dinheiroMinimoLigado()
  try {
    const l = await prisma.lead.findUnique({ where: { id: leadId }, select: SELECT_LEAD_SEGURO })
    if (!l) return { ok: false, ligado, dryRun: !ligado, gravado: false, erro: 'lead-nao-encontrado' }
    const d = decisaoAvancoDinheiro(anterior, destino, l.formaPagamento)
    if (d.emitirMql) {
      const r = await emitir(l.usuarioId, mqlParaEventoDinheiro({ ...l, etapa: 'MQL' }))
      if (r.gravado) await resolverPendenciaInterna(l.usuarioId, l.id, 'PULOU_MQL', 'entrou-em-mql')
      return r
    }
    if (d.pendencia) {
      if (ligado) await abrirPendencia(l.usuarioId, l.id, l.vendedorId, d.pendencia,
        `lead avancou de ${anterior ?? 'null'} para ${destino} sem marcar MQL — confirmar simulacao ou dispensar com motivo`)
      return { ok: true, ligado, dryRun: !ligado, gravado: ligado, pendencia: d.pendencia }
    }
    return { ok: true, ligado, dryRun: !ligado, gravado: false }
  } catch (e) {
    console.error('[dinheiro-minimo] avanco falhou', leadId, e instanceof Error ? e.message : 'erro')
    return { ok: false, ligado, dryRun: !ligado, gravado: false, erro: 'emissao-falhou-reemitir-depois' }
  }
}

/** Custo mensal exato (gastoDoMes: Meta/TRAFEGO ou MANUAL; NENHUM recusa). */
export async function emitirCustoMensalDinheiro(usuarioId: string, mes: string): Promise<ResultadoEmissao> {
  try {
    return emitir(usuarioId, custoParaEventoDinheiro(usuarioId, await gastoDoMes(usuarioId, mes)))
  } catch (e) {
    console.error('[dinheiro-minimo] custo falhou', mes, e instanceof Error ? e.message : 'erro')
    return { ok: false, ligado: dinheiroMinimoLigado(), dryRun: !dinheiroMinimoLigado(), gravado: false, erro: 'emissao-falhou-reemitir-depois' }
  }
}

async function resolverPendenciaInterna(usuarioId: string, leadId: string, tipo: TipoPendenciaDinheiro, resolucao: string) {
  await prisma.pendenciaDinheiro.updateMany({
    where: { usuarioId, leadId, tipo, status: 'ABERTA' },
    data: { status: 'RESOLVIDA', resolvidaEm: new Date(), resolucao },
  }).catch(() => undefined)
}

/** Pendências abertas (vendedor vê as dele; gestão passa vendedorId null). */
export async function listarPendenciasDinheiro(usuarioId: string, vendedorId: string | null, somenteDoVendedor = false) {
  if (somenteDoVendedor && !vendedorId) return [] // vendedor sem id nunca vê tudo
  return prisma.pendenciaDinheiro.findMany({
    where: { usuarioId, status: 'ABERTA', ...(vendedorId ? { vendedorId } : {}) },
    select: { id: true, leadId: true, vendedorId: true, tipo: true, detalhe: true, criadoEm: true },
    orderBy: { criadoEm: 'asc' }, take: 300,
  })
}

/**
 * Resolução humana da pendência, sem chute:
 * - PULOU_MQL + 'confirmou-simulacao': emite MQL com fonte confirmação humana.
 * - PULOU_MQL + 'dispensou:<motivo>': fecha sem emitir (ex.: à vista fora do desenho).
 * - PERDIDO_SEM_MOTIVO só fecha quando o motivo real for registrado no lead
 *   (emitirPerdaDinheiro resolve sozinho); aqui só 'dispensou:<motivo>'.
 */
export async function resolverPendenciaDinheiro(usuarioId: string, pendenciaId: string, resolucao: string, vendedorId?: string | null) {
  if (!dinheiroMinimoLigado()) return { ok: false, erro: 'DINHEIRO_MINIMO desligada (dry-run): nada gravado' }
  const p = await prisma.pendenciaDinheiro.findFirst({
    where: { id: pendenciaId, usuarioId, status: 'ABERTA', ...(vendedorId !== undefined ? { vendedorId } : {}) },
  })
  if (!p) return { ok: false, erro: 'pendencia nao encontrada ou ja resolvida' }
  if (p.tipo === 'PULOU_MQL' && resolucao === 'confirmou-simulacao') {
    const l = await prisma.lead.findUnique({ where: { id: p.leadId }, select: SELECT_LEAD_SEGURO })
    if (!l) return { ok: false, erro: 'lead nao encontrado' }
    const r = await emitir(usuarioId, mqlParaEventoDinheiro(l, 'confirmacao-humana-pendencia'))
    if (!r.gravado) return { ok: false, erro: r.recusado ?? r.erro ?? 'nao emitiu' }
  } else if (!resolucao.startsWith('dispensou:') || resolucao.length < 'dispensou:'.length + 3) {
    return { ok: false, erro: 'resolucao invalida: use confirmou-simulacao (PULOU_MQL) ou dispensou:<motivo>' }
  }
  await prisma.pendenciaDinheiro.update({
    where: { id: p.id }, data: { status: 'RESOLVIDA', resolvidaEm: new Date(), resolucao: resolucao.slice(0, 200) },
  })
  return { ok: true }
}

/**
 * Varredura de reconciliação (histórico + emissor que falhou): conta e,
 * se ligado, abre pendência para PERDIDO sem motivo e lead além de MQL sem
 * evento MQL nem pendência. Dry-run (flag desligada) só conta, não grava.
 * Não emite MQL/perda retroativo por chute: quem resolve é humano/motivo real.
 */
export async function varrerPendenciasDinheiro(usuarioId: string, limite = 500) {
  const ligado = dinheiroMinimoLigado()
  const [perdidosSemMotivo, alemDeMql] = await Promise.all([
    prisma.lead.findMany({
      where: { usuarioId, estagio: 'PERDIDO', OR: [{ motivoPerda: null }, { motivoPerda: 'SEM_MOTIVO' }] },
      select: { id: true, vendedorId: true }, take: limite,
    }),
    prisma.lead.findMany({
      where: { usuarioId, etapa: { in: ['SQL', 'NEGOCIACAO', 'PROPOSTA', 'AGENDAMENTO', 'VISITA', 'VENDA'] }, NOT: { formaPagamento: 'A_VISTA' } },
      select: { id: true, vendedorId: true, etapa: true }, take: limite,
    }),
  ])
  const ids = alemDeMql.map(l => l.id)
  const comMql = new Set((await prisma.eventoDinheiro.findMany({
    where: { usuarioId, tipo: 'mql', leadId: { in: ids } }, select: { leadId: true },
  })).map(e => e.leadId))
  const semEventoMql = alemDeMql.filter(l => !comMql.has(l.id))
  // Histórico de etapa com MQL é FATO registrado, não chute: emite retroativo.
  // Sem histórico, continua pendência para confirmação humana.
  const comHistoricoMql = new Set((await prisma.leadEstagioHistorico.findMany({
    where: { leadId: { in: semEventoMql.map(l => l.id) }, estagioNovo: 'MQL' },
    select: { leadId: true },
  })).map(h => h.leadId))
  const pulouMql = semEventoMql.filter(l => !comHistoricoMql.has(l.id))
  // Evento de venda ATIVO cuja venda sumiu/mudou de situação (ex.: excluída
  // com a flag desligada) sai dos indicadores na reconciliação.
  const eventosVenda = await prisma.eventoDinheiro.findMany({
    where: { usuarioId, tipo: 'venda', status: 'ATIVO' },
    select: { id: true, vendaId: true }, take: limite,
  })
  const vendasVivas = new Map((await prisma.venda.findMany({
    where: { id: { in: eventosVenda.map(e => e.vendaId).filter(Boolean) as string[] } },
    select: { id: true, situacao: true },
  })).map(v => [v.id, v.situacao]))
  const vendasOrfas = eventosVenda.filter(e => !e.vendaId || vendasVivas.get(e.vendaId) !== 'CONFIRMADA')
  if (ligado) {
    for (const l of perdidosSemMotivo)
      await abrirPendencia(usuarioId, l.id, l.vendedorId, 'PERDIDO_SEM_MOTIVO', 'lead PERDIDO sem motivoPerda utilizavel — registrar o motivo real')
    for (const l of semEventoMql.filter(x => comHistoricoMql.has(x.id))) {
      const lead = await prisma.lead.findUnique({ where: { id: l.id }, select: SELECT_LEAD_SEGURO })
      if (lead) await emitir(usuarioId, mqlParaEventoDinheiro(lead, 'historico-etapa'))
    }
    for (const l of pulouMql)
      await abrirPendencia(usuarioId, l.id, l.vendedorId, 'PULOU_MQL', `lead em ${l.etapa} sem evento MQL nem historico — confirmar simulacao ou dispensar com motivo`)
    for (const e of vendasOrfas)
      await prisma.eventoDinheiro.update({ where: { id: e.id }, data: { status: 'EXCLUIDO' } })
  }
  return {
    ligado, dryRun: !ligado, gravado: ligado,
    perdidosSemMotivo: perdidosSemMotivo.length,
    mqlComHistorico: comHistoricoMql.size, pulouMql: pulouMql.length,
    vendasOrfas: vendasOrfas.length,
    limiteAtingido: perdidosSemMotivo.length >= limite || alemDeMql.length >= limite,
  }
}

/** Indicadores do período a partir dos eventos ATIVOS (custo entra por mês). */
export async function indicadoresDinheiro(usuarioId: string, de: Date, ate: Date, origem?: string) {
  const inicioMesDe = new Date(Date.UTC(de.getUTCFullYear(), de.getUTCMonth(), 1))
  const evs = await prisma.eventoDinheiro.findMany({
    where: {
      usuarioId, status: 'ATIVO', ...(origem ? { origem } : {}),
      OR: [
        { ocorridoEm: { gte: de, lte: ate } },
        // Custo é mensal (ocorridoEm = dia 1): entra se o mês sobrepõe o período.
        { tipo: 'custo', ocorridoEm: { gte: inicioMesDe, lte: ate } },
      ],
    },
    select: { tipo: true, origem: true, motivoPerda: true, receitaCentavos: true, margemCentavos: true, comissaoCentavos: true, custoCentavos: true },
  })
  return { ligado: dinheiroMinimoLigado(), de: de.toISOString(), ate: ate.toISOString(), origem: origem ?? 'todas', ...calcularIndicadoresDinheiro(evs as never) }
}
