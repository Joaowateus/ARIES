// Histórico diário do score (tendência 30 dias, mudança na semana, projeção).
// Gravado pela rotina do dia (06:00 de Brasília): as janelas da home excluem o dia em andamento,
// então o retrato rodado de manhã é o fechamento de ONTEM.
import { prisma } from '../prisma'
import { carregarLoja, calcularPessoa, EQUIPE, type HomePessoa } from './dados'
import * as F from './formulas'

const DIA = 864e5
/** Chave do retrato diário da equipe de uma loja (não é um vendedor). */
export const chaveEquipe = (usuarioId: string) => `equipe:${usuarioId}`

export async function registrarScoresDoDia(agora = new Date()): Promise<{ homeScores: number }> {
  const dia = F.diaLocal(new Date(agora.getTime() - DIA))
  const lojas = await prisma.vendedor.findMany({ where: { ativo: true, vende: true }, distinct: ['usuarioId'], select: { usuarioId: true } })
  let n = 0
  for (const { usuarioId } of lojas) {
    const dados = await carregarLoja(usuarioId, agora)
    for (const v of dados.vendedores) {
      const h = calcularPessoa(dados, v.id)
      await prisma.homeScoreDia.upsert({
        where: { vendedorId_dia: { vendedorId: v.id, dia } },
        create: { usuarioId, vendedorId: v.id, dia, score: h.comparativo.score, eixos: h.eixos },
        update: { score: h.comparativo.score, eixos: h.eixos },
      })
      n++
    }
    // Retrato da equipe inteira (mesmas fórmulas sobre os dados do time) para a tendência da visão Equipe.
    if (dados.vendedores.length) {
      const h = calcularPessoa(dados, EQUIPE)
      const chave = chaveEquipe(usuarioId)
      await prisma.homeScoreDia.upsert({
        where: { vendedorId_dia: { vendedorId: chave, dia } },
        create: { usuarioId, vendedorId: chave, dia, score: h.comparativo.score, eixos: h.eixos },
        update: { score: h.comparativo.score, eixos: h.eixos },
      })
      n++
    }
  }
  return { homeScores: n }
}

/** Série de 30 dias + hoje (ao vivo), delta da semana, mudança por eixo e projeções. */
export async function historicoDaPessoa(usuarioId: string, vendedorId: string, agora: Date, atual: HomePessoa) {
  const desde = F.diaLocal(new Date(agora.getTime() - 31 * DIA))
  const linhas = await prisma.homeScoreDia.findMany({ where: { usuarioId, vendedorId, dia: { gte: desde } }, orderBy: { dia: 'asc' }, select: { dia: true, score: true, eixos: true } })
  const hoje = F.diaLocal(agora)
  const serie = [...linhas.filter(l => l.dia !== hoje && l.score != null).map(l => ({ dia: l.dia, score: l.score as number })), ...(atual.comparativo.score != null ? [{ dia: hoje, score: atual.comparativo.score }] : [])]
  const semanaAtras = F.diaLocal(new Date(agora.getTime() - 7 * DIA))
  const ref = [...linhas].reverse().find(l => l.dia <= semanaAtras)
  const eixosRef = (ref?.eixos ?? null) as Partial<Record<F.Eixo, number | null>> | null
  const mudanca = eixosRef
    ? Object.fromEntries(F.EIXOS.map(e => [e, typeof atual.eixos[e] === 'number' && typeof eixosRef[e] === 'number' ? (atual.eixos[e] as number) - (eixosRef[e] as number) : null]))
    : null
  return {
    deltaSemana: ref?.score != null && atual.comparativo.score != null ? atual.comparativo.score - ref.score : null,
    mudanca: mudanca ? { ...mudanca, referencia: ref!.dia } : { sem_historico: true, dias_gravados: linhas.length },
    tendencia: serie.length >= 2
      ? { serie_30d: serie, projecao_ritmo: F.projecao(serie.map(s => s.score)), projecao_corrigindo_pior_eixo: atual.corrigindo.score, eixo_corrigido: atual.corrigindo.eixo, esperado: atual.comparativo.esperado }
      : { sem_historico: true, dias_gravados: linhas.length },
  }
}
