// Segundo Cérebro · Fase 4 — episódios (arquitetura aprovada em 23/12/2026, Blocos C, F e I).
//
// Um episódio é uma atuação registrada: quem agiu, em que contexto, o que fez, qual conhecimento usou e
// qual foi o resultado medido. Nesta fase os episódios são LIDOS das origens que já existem, sem
// alterá-las:
//   1. Assistente Comercial: uma atuação por conversa de lead e por dia (todas as mensagens que ele
//      enviou ali naquele dia). Resultado = o lead avançou de etapa em até 3 dias, com a mesma régua dos
//      usos da base (sair de Lead para Abordado não conta: é só o primeiro contato).
//   2. Usos da base de respostas (robô ou sugestão aceita pelo vendedor), com o resultado já verificado.
//   3. Memória das recomendações (o detector recomendou; a pessoa aceitou, recusou ou ficou sem resposta).
// A cobertura medida é o critério de pronto da Fase 4: pelo menos 80% das atuações do Assistente com
// resultado. Nada é inventado: sem lead ligado, o resultado é "sem lead"; antes de 3 dias, "aguardando".
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { logger } from './logger'
import { RANK_ESTAGIO } from './assistenteRespostas'

export const PRAZO_RESULTADO_MS = 3 * 86_400_000
const JANELA_DIAS = 30
const DIA_MS = 86_400_000

export const NOME_RESULTADO: Record<string, string> = {
  AVANCOU: 'Lead avançou', NAO_AVANCOU: 'Lead não avançou', AGUARDANDO: 'Aguardando 3 dias', SEM_LEAD: 'Sem lead ligado',
  ACEITA: 'Recomendação aceita', RECUSADA: 'Recomendação recusada', SEM_RESULTADO: 'Sem resultado registrado',
}
/** Resultados que contam como "medido" na cobertura. */
export const MEDIDOS = ['AVANCOU', 'NAO_AVANCOU', 'ACEITA', 'RECUSADA']

/**
 * Resultado de uma atuação pelo histórico de etapas do lead.
 * Base = a etapa em que o lead estava quando a atuação começou (no mínimo Abordado).
 * Avançou = entrou numa etapa de ordem maior até 3 dias depois.
 */
export function resultadoDoAvanco(historico: Array<{ estagioNovo: string; criadoEm: Date }>, inicio: Date, agora: Date, temLead: boolean): 'AVANCOU' | 'NAO_AVANCOU' | 'AGUARDANDO' | 'SEM_LEAD' {
  if (!temLead) return 'SEM_LEAD'
  const rank = (e: string) => RANK_ESTAGIO[e] ?? -1
  const antes = historico.filter(h => h.criadoEm.getTime() <= inicio.getTime()).reduce((m, h) => Math.max(m, rank(h.estagioNovo)), 0)
  const base = Math.max(antes, RANK_ESTAGIO.ABORDADO)
  const limite = inicio.getTime() + PRAZO_RESULTADO_MS
  const avancou = historico.some(h => h.criadoEm.getTime() > inicio.getTime() && h.criadoEm.getTime() <= limite && rank(h.estagioNovo) > base)
  if (avancou) return 'AVANCOU'
  return agora.getTime() < limite ? 'AGUARDANDO' : 'NAO_AVANCOU'
}

/** Resultado da memória de recomendações a partir da ação registrada. */
export function resultadoDaRecomendacao(acao: string, resultado: string | null): string {
  const a = acao.toUpperCase()
  if (/ACEIT|CONCLU|EXECUT|FEITA/.test(a)) return 'ACEITA'
  if (/RECUS|DESCART|IGNOR|REJEIT/.test(a)) return 'RECUSADA'
  if (resultado && /MELHOR|RESOLV|POSITIV/.test(resultado.toUpperCase())) return 'ACEITA'
  return 'SEM_RESULTADO'
}

const NOME_ORIGEM_MSG: Record<string, string> = { FOLLOW: 'acompanhamento', FLUXO: 'fluxo', RESPOSTA: 'resposta' }
const diaBrt = (d: Date) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)

interface Linha { conversaId: string; dia: string; n: bigint; ini: Date; origens: string[]; leadId: string | null; vendedorId: string; vendedorNome: string }

export interface ResultadoEpisodios { episodiosCriados: number; episodiosAtualizados: number }

async function gravar(usuarioId: string, ep: { origemTabela: string; origemId: string; agente: string; agenteNome: string; pessoaId: string | null; nucleo: string | null; contexto: string; acao: string; afirmacoes: string[]; resultado: string; metrica: string | null; ocorridoEm: Date; verificadoEm: Date | null }, existentes: Map<string, string>, r: ResultadoEpisodios) {
  const chave = `${ep.origemTabela}|${ep.origemId}`
  const anterior = existentes.get(chave)
  const assinatura = `${ep.resultado}|${ep.afirmacoes.join(',')}|${ep.acao}`
  if (anterior === assinatura) return
  await prisma.cerebroEpisodio.upsert({
    where: { origemTabela_origemId: { origemTabela: ep.origemTabela, origemId: ep.origemId } },
    create: { usuarioId, ...ep }, update: { resultado: ep.resultado, afirmacoes: ep.afirmacoes, acao: ep.acao, verificadoEm: ep.verificadoEm },
  })
  if (anterior === undefined) r.episodiosCriados++; else r.episodiosAtualizados++
}

/** Lê as atuações dos últimos 30 dias de uma conta e grava/atualiza os episódios. Idempotente. */
export async function sincronizarEpisodios(usuarioId: string, agora = new Date()): Promise<ResultadoEpisodios> {
  const r: ResultadoEpisodios = { episodiosCriados: 0, episodiosAtualizados: 0 }
  const desde = new Date(agora.getTime() - JANELA_DIAS * DIA_MS)
  const existentes = new Map((await prisma.cerebroEpisodio.findMany({ where: { usuarioId, ocorridoEm: { gte: desde } }, select: { origemTabela: true, origemId: true, resultado: true, afirmacoes: true, acao: true } }))
    .map(e => [`${e.origemTabela}|${e.origemId}`, `${e.resultado}|${e.afirmacoes.join(',')}|${e.acao}`]))
  // Conhecimento da base → afirmação do Cérebro.
  const afirmacaoDe = new Map((await prisma.cerebroAfirmacao.findMany({ where: { usuarioId, origemTabela: 'pro_labore_assistente_conhecimento' }, select: { id: true, origemId: true } })).map(a => [a.origemId, a.id]))

  // 1. Atuações do Assistente: uma por conversa de lead e por dia.
  const linhas = await prisma.$queryRaw<Linha[]>(Prisma.sql`
    SELECT m."conversaId", to_char((m."criadoEm" - interval '3 hours')::date, 'YYYY-MM-DD') AS dia, count(*) AS n, min(m."criadoEm") AS ini,
           array_agg(DISTINCT coalesce(m.origem, 'RESPOSTA')) AS origens, cv."leadId", v.id AS "vendedorId", v.nome AS "vendedorNome"
    FROM pro_labore_assistente_mensagens m
    JOIN pro_labore_assistente_conversas cv ON cv.id = m."conversaId"
    JOIN pro_labore_assistente_comercial a ON a.id = cv."assistenteId"
    JOIN pro_labore_vendedores v ON v.id = a."vendedorId"
    WHERE v."usuarioId" = ${usuarioId} AND m.remetente = 'ASSISTENTE' AND cv.tipo = 'LEAD' AND m."criadoEm" >= ${desde}
    GROUP BY m."conversaId", dia, cv."leadId", v.id, v.nome`)
  const leadIds = [...new Set(linhas.map(l => l.leadId).filter((x): x is string => !!x))]
  const historico = new Map<string, Array<{ estagioNovo: string; criadoEm: Date }>>()
  for (const h of leadIds.length ? await prisma.leadEstagioHistorico.findMany({ where: { leadId: { in: leadIds } }, select: { leadId: true, estagioNovo: true, criadoEm: true }, orderBy: { criadoEm: 'asc' } }) : []) {
    const lista = historico.get(h.leadId) ?? []; lista.push(h); historico.set(h.leadId, lista)
  }
  const usos = await prisma.assistenteConhecimentoUso.findMany({ where: { usuarioId, criadoEm: { gte: desde } }, select: { id: true, conversaId: true, conhecimentoId: true, canal: true, leadId: true, estagioNaHora: true, avancou: true, verificadoEm: true, criadoEm: true, conhecimento: { select: { titulo: true } } } })
  const usosPorConversaDia = new Map<string, string[]>()
  for (const u of usos) {
    const k = `${u.conversaId}|${diaBrt(u.criadoEm)}`, id = afirmacaoDe.get(u.conhecimentoId)
    if (id) usosPorConversaDia.set(k, [...new Set([...(usosPorConversaDia.get(k) ?? []), id])])
  }
  for (const l of linhas) {
    const n = Number(l.n)
    const origens = l.origens.map(o => NOME_ORIGEM_MSG[o] ?? o.toLowerCase()).join(', ')
    const resultado = resultadoDoAvanco(historico.get(l.leadId ?? '') ?? [], l.ini, agora, !!l.leadId)
    const afirmacoes = usosPorConversaDia.get(`${l.conversaId}|${l.dia}`) ?? []
    await gravar(usuarioId, {
      origemTabela: 'assistente_conversa_dia', origemId: `${l.conversaId}|${l.dia}`, agente: 'ASSISTENTE_COMERCIAL', agenteNome: `Assistente de ${l.vendedorNome}`,
      pessoaId: l.vendedorId, nucleo: '03', contexto: `Conversa de lead no WhatsApp, ${l.dia.split('-').reverse().join('/')}`,
      acao: `Enviou ${n} ${n === 1 ? 'mensagem' : 'mensagens'} (${origens})${afirmacoes.length ? `; usou ${afirmacoes.length} ${afirmacoes.length === 1 ? 'resposta' : 'respostas'} da base` : ''}`,
      afirmacoes, resultado, metrica: 'avanco_do_lead_3_dias', ocorridoEm: l.ini,
      verificadoEm: resultado === 'AVANCOU' || resultado === 'NAO_AVANCOU' ? agora : null,
    }, existentes, r)
  }

  // 2. Usos da base (resultado já verificado pela rotina dos avanços).
  const donoDaConversa = new Map(linhas.map(l => [l.conversaId, l.vendedorId]))
  for (const u of usos) {
    const resultado = u.avancou === true ? 'AVANCOU' : u.avancou === false ? 'NAO_AVANCOU' : u.leadId ? 'AGUARDANDO' : 'SEM_LEAD'
    const id = afirmacaoDe.get(u.conhecimentoId)
    await gravar(usuarioId, {
      origemTabela: 'pro_labore_assistente_conhecimento_usos', origemId: u.id,
      agente: u.canal === 'ROBO' ? 'ASSISTENTE_COMERCIAL' : 'VENDEDOR', agenteNome: u.canal === 'ROBO' ? 'Assistente Comercial' : 'Vendedor (sugestão da base)',
      pessoaId: donoDaConversa.get(u.conversaId) ?? null, nucleo: '03', contexto: `Conversa de lead${u.estagioNaHora ? ` em ${u.estagioNaHora.toLowerCase()}` : ''}`,
      acao: `Usou a resposta da base: ${u.conhecimento.titulo}`, afirmacoes: id ? [id] : [], resultado, metrica: 'avanco_do_lead_3_dias', ocorridoEm: u.criadoEm, verificadoEm: u.verificadoEm,
    }, existentes, r)
  }

  // 3. Memória das recomendações.
  const memoria = await prisma.recomendacaoMemoria.findMany({ where: { usuarioId, em: { gte: desde } }, select: { id: true, detector: true, contexto: true, acao: true, resultado: true, em: true } })
  for (const m of memoria) {
    await gravar(usuarioId, {
      origemTabela: 'pro_labore_recomendacoes_memoria', origemId: m.id, agente: 'DETECTOR', agenteNome: `Detector ${m.detector.replace(/_/g, ' ')}`,
      pessoaId: null, nucleo: null, contexto: m.contexto, acao: m.acao.replace(/_/g, ' ').toLowerCase(), afirmacoes: [],
      resultado: resultadoDaRecomendacao(m.acao, m.resultado), metrica: null, ocorridoEm: m.em, verificadoEm: m.resultado ? m.em : null,
    }, existentes, r)
  }
  return r
}

export async function sincronizarEpisodiosTodas(prazoMs: number): Promise<{ episodiosContas: number; episodiosCriados: number }> {
  const inicio = Date.now()
  const contas = await prisma.proLaboreUsuario.findMany({ select: { id: true } })
  const total = { episodiosContas: 0, episodiosCriados: 0 }
  for (const c of contas) {
    if (Date.now() - inicio > prazoMs) break
    try { const r = await sincronizarEpisodios(c.id); total.episodiosContas++; total.episodiosCriados += r.episodiosCriados }
    catch (e) { logger.error({ err: e, usuarioId: c.id }, 'cérebro: falha na sincronização dos episódios') }
  }
  return total
}

/**
 * Cobertura (critério da Fase 4): das atuações do Assistente com mais de 3 dias, quantas têm resultado medido.
 * Vendedor vê só as próprias conversas; gestão e dono veem tudo.
 */
export async function lerEpisodios(usuarioId: string, papel: string, pessoa: string, agora = new Date()) {
  const gestao = papel === 'DONO' || papel === 'SUPERVISOR'
  const escopo = gestao ? {} : { pessoaId: pessoa }
  const desde = new Date(agora.getTime() - JANELA_DIAS * DIA_MS), maduro = new Date(agora.getTime() - PRAZO_RESULTADO_MS)
  const [porResultado, porAgente, maduras, ultimos] = await Promise.all([
    prisma.cerebroEpisodio.groupBy({ by: ['resultado'], where: { usuarioId, ocorridoEm: { gte: desde }, ...escopo }, _count: true }),
    prisma.cerebroEpisodio.groupBy({ by: ['agente'], where: { usuarioId, ocorridoEm: { gte: desde }, ...escopo }, _count: true }),
    prisma.cerebroEpisodio.groupBy({ by: ['resultado'], where: { usuarioId, origemTabela: 'assistente_conversa_dia', ocorridoEm: { gte: desde, lte: maduro }, ...escopo }, _count: true }),
    prisma.cerebroEpisodio.findMany({ where: { usuarioId, ...escopo }, orderBy: { ocorridoEm: 'desc' }, take: 8, select: { id: true, agenteNome: true, contexto: true, acao: true, resultado: true, afirmacoes: true, ocorridoEm: true } }),
  ])
  const totalMaduras = maduras.reduce((s, x) => s + x._count, 0)
  const medidas = maduras.filter(x => MEDIDOS.includes(x.resultado)).reduce((s, x) => s + x._count, 0)
  const avancou = maduras.find(x => x.resultado === 'AVANCOU')?._count ?? 0
  return {
    janelaDias: JANELA_DIAS,
    cobertura: { atuacoesMaduras: totalMaduras, comResultado: medidas, pct: totalMaduras ? Math.round((medidas / totalMaduras) * 1000) / 10 : null, meta: 80, avancou },
    porResultado: Object.fromEntries(porResultado.map(x => [x.resultado, x._count])),
    porAgente: Object.fromEntries(porAgente.map(x => [x.agente, x._count])),
    nomesResultado: NOME_RESULTADO,
    ultimos: ultimos.map(e => ({ ...e, resultadoNome: NOME_RESULTADO[e.resultado] ?? e.resultado, conhecimentos: e.afirmacoes.length })),
  }
}
