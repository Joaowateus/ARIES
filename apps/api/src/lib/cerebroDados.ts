/**
 * Departamento 11 · Dados, Inteligência e Performance (estrutura dos 12, 28/12/2026; lib/cerebroEstrutura.ts).
 *
 * Fronteira (01 × 11): o 11 é a única fonte de número e diz onde estamos; o 01 decide para onde ir; cada departamento
 * age. Aqui se lê, sem mudar nada: o indicador principal (divergências vendas × financeiro, 30 dias), o teste diário
 * de divergência entre telas (lib/conferenciaNumeros.ts, gravado pela rotina do dia), o erro da previsão do mês
 * fechado (erro_previsao, sobre a previsão que a rotina do dia passa a gravar), o dicionário de métricas, os
 * detectores e as divergências da Central em aberto.
 *
 * Agente: carta-agente-dados. P1: o dono vê os valores em R$ (previsão e faturamento real); para o agente saem nulos,
 * e ele vê só contagens e o erro em %.
 */
import { prisma } from './prisma'
import { calcular, FICHAS_PADRAO, hojeBrt, PREVISAO_DIA } from './metricas'
import { ErroCerebro } from './cerebroMemoria'
import { CHAVE_TESTE_DIARIO } from './cerebroEstrutura'

const DIA = 86_400_000
export const AGENTE_DADOS = 'carta-agente-dados'
const diaUTC = (d: string) => new Date(`${d}T00:00:00.000Z`)

/** Próximos passos do Dados (pura), em ordem: número que não bate primeiro, depois a previsão. */
export function proximosPassos(n: { divergenciasTelas: number | null; diasComTeste: number; divergenciasVF: number; centralAbertas: number; erroPrevisao: number | null; diasErro: number; motivoErro: string | null; previsoesNoMes: number }): string[] {
  const p: string[] = []
  const pl = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`
  if (n.divergenciasTelas) p.push(`No último teste diário, ${pl(n.divergenciasTelas, 'número não bateu', 'números não bateram')} entre as telas: corrigir a fonte antes de usar o número.`)
  if (!n.diasComTeste) p.push('O teste diário de divergência não rodou nos últimos 30 dias: conferir a rotina do dia.')
  if (n.divergenciasVF) p.push(`${pl(n.divergenciasVF, 'pagamento de comissão não bate', 'pagamentos de comissão não batem')} com as vendas ligadas (30 dias): conferir com o 08.`)
  if (n.centralAbertas) p.push(`${pl(n.centralAbertas, 'divergência da Central está', 'divergências da Central estão')} em aberto: resolver na Saúde da Central.`)
  if (n.erroPrevisao == null) p.push(`Erro da previsão ainda não medido (${n.motivoErro ?? 'sem dado'}). A rotina do dia grava a previsão; neste mês, ${pl(n.previsoesNoMes, 'dia gravado', 'dias gravados')}.`)
  else p.push(`A previsão do mês fechado errou em média ${n.erroPrevisao}% (${pl(n.diasErro, 'dia gravado', 'dias gravados')}).`)
  return p
}

/** Os dados da conta. `comReais` = o dono; para o agente os valores em R$ saem nulos (P1). Só leitura. */
export async function lerDados(usuarioId: string, papel: string, agora = new Date(), comReais = papel === 'DONO') {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'Os Dados do cérebro são do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const escopo = { usuarioId, papel: 'DONO' as const, semSuspeitos: true }
  const hoje = hojeBrt(agora), desde30 = hojeBrt(new Date(agora.getTime() - 29 * DIA))
  const [ind, erro, prevHoje, testes, previsoesMes, versoes, detAtivos, detTotal, centralAbertas] = await Promise.all([
    calcular('divergencias_vendas_financeiro', escopo, { inicio: desde30, fim: hoje }, agora),
    calcular('erro_previsao', escopo, { inicio: hoje, fim: hoje }, agora),
    calcular('previsao_fechamento', { usuarioId, papel: 'DONO' }, { inicio: hoje, fim: hoje }, agora),
    prisma.metricaPadrao.findMany({ where: { usuarioId, chave: CHAVE_TESTE_DIARIO, escopo: 'LOJA', dia: { gte: diaUTC(desde30) } }, orderBy: { dia: 'asc' }, select: { dia: true, valor: true } }),
    prisma.metricaPadrao.count({ where: { usuarioId, chave: PREVISAO_DIA, escopo: 'LOJA', dia: { gte: diaUTC(`${hoje.slice(0, 7)}-01`) } } }),
    prisma.metricaVersao.groupBy({ by: ['situacao'], where: { usuarioId }, _count: true }),
    prisma.detector.count({ where: { usuarioId, ativo: true } }),
    prisma.detector.count({ where: { usuarioId } }),
    prisma.centralDivergencia.count({ where: { usuarioId, resolvidaEm: null } }),
  ])
  const historico = testes.map(t => ({ dia: t.dia.toISOString().slice(0, 10), divergencias: t.valor ?? 0 }))
  const ultimo = historico.at(-1) ?? null
  const de = (erro.detalhe ?? {}) as { mes?: string; diasGravados?: number; real?: number; previsaoMedia?: number; motivo?: string }
  const porSituacao = Object.fromEntries(versoes.map(v => [v.situacao, v._count]))
  const divergenciasVF = Number(ind.valor ?? 0)
  return {
    departamento: { numero: '11', nome: 'Dados, Inteligência e Performance', carta: 'carta-dep-dados', agente: AGENTE_DADOS },
    indicador: { metrica: 'divergencias_vendas_financeiro', rotulo: 'Divergências vendas × financeiro (30 dias)', valor: ind.valor == null ? null : Number(ind.valor), unidade: 'QTD' },
    divergenciaEntreTelas: { ultimoDia: ultimo?.dia ?? null, divergencias: ultimo?.divergencias ?? null, diasComTeste: historico.length, diasComDivergencia: historico.filter(h => h.divergencias > 0).length, historico },
    previsao: {
      hoje: comReais && prevHoje.valor != null ? Number(prevHoje.valor) : null, gravadasNoMes: previsoesMes,
      erroMesFechado: { metrica: 'erro_previsao', mes: de.mes ?? null, valorPct: erro.valor == null ? null : Number(erro.valor), diasGravados: de.diasGravados ?? 0, real: comReais ? (de.real ?? null) : null, previsaoMedia: comReais ? (de.previsaoMedia ?? null) : null, motivo: de.motivo ?? null },
    },
    dicionario: { fichas: FICHAS_PADRAO.length, versoes: porSituacao },
    detectores: { ativos: detAtivos, total: detTotal },
    centralDivergenciasAbertas: centralAbertas,
    proximosPassos: proximosPassos({ divergenciasTelas: ultimo?.divergencias ?? null, diasComTeste: historico.length, divergenciasVF, centralAbertas, erroPrevisao: erro.valor == null ? null : Number(erro.valor), diasErro: de.diasGravados ?? 0, motivoErro: de.motivo ?? null, previsoesNoMes: previsoesMes }),
    emReais: comReais,
    medidoEm: agora.toISOString(),
  }
}
