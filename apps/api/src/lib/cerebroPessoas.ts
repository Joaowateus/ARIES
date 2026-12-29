/**
 * Departamento 09 · Pessoas (estrutura dos 12, 28/12/2026; lib/cerebroEstrutura.ts).
 *
 * O motor 09 da USE pergunta "vamos bater a meta, e quem precisa de ajuda?". O Pessoas age sobre as pessoas (meta,
 * plano, ausência, ocorrência); quem mede a operação é o 11. Aqui se lê, para cada vendedor ativo, o ritmo na própria
 * meta do mês (a meta oficial: metaDoMes), as vendas, o score do Hoje, as ausências do mês e as ocorrências em aberto.
 *
 * Agente: carta-agente-pessoas. P1: o agente nunca vê valor em R$ (meta e faturamento saem nulos), só o percentual
 * da meta e se está no ritmo. Ocorrência é só contagem, nunca o motivo nem a descrição. Só leitura: não muda meta
 * nem aplica medida.
 */
import { prisma } from './prisma'
import { calcular, hojeBrt, ritmoDasPessoas } from './metricas'
import { ErroCerebro } from './cerebroMemoria'
import { OCORRENCIA_ABERTA } from './cerebroEstrutura'

const DIA = 86_400_000
export const AGENTE_PESSOAS = 'carta-agente-pessoas'

/** Próximos passos do Pessoas (pura), em ordem. */
export function proximosPassos(n: { abaixo: string[]; semMeta: string[]; ocorrenciasVencidas: number; comMeta: number }): string[] {
  const p: string[] = []
  const lista = (xs: string[]) => (xs.length <= 3 ? xs.join(', ') : `${xs.slice(0, 3).join(', ')} e mais ${xs.length - 3}`)
  if (n.abaixo.length) p.push(`${n.abaixo.length} ${n.abaixo.length === 1 ? 'vendedor está' : 'vendedores estão'} abaixo do ritmo da meta (${lista(n.abaixo)}): plano com número para cada um; cobrança com número e plano, nunca sem.`)
  if (n.semMeta.length) p.push(`${n.semMeta.length} ${n.semMeta.length === 1 ? 'vendedor está' : 'vendedores estão'} sem meta do mês (${lista(n.semMeta)}): definir a meta (só o João).`)
  if (n.ocorrenciasVencidas) p.push(`${n.ocorrenciasVencidas} ${n.ocorrenciasVencidas === 1 ? 'ocorrência está' : 'ocorrências estão'} com o prazo de correção vencido: verificar a correção.`)
  if (!p.length) p.push(n.comMeta ? 'Pessoas em ordem: todos no ritmo da meta.' : 'Nenhum vendedor ativo.')
  return p
}

/** As pessoas da conta. `comReais` = o dono; para o agente meta e faturamento saem nulos (P1). Só leitura. */
export async function lerPessoas(usuarioId: string, papel: string, agora = new Date(), comReais = papel === 'DONO') {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'O Pessoas do cérebro é do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const escopo = { usuarioId, papel: 'DONO' as const, semSuspeitos: true }
  const hoje = hojeBrt(agora), mes = hoje.slice(0, 7), semana = hojeBrt(new Date(agora.getTime() - 6 * DIA))
  const [ind, ritmo, configs, scores, ocAbertas, ocVencidas] = await Promise.all([
    calcular('vendedores_no_ritmo_da_meta', escopo, { inicio: hoje, fim: hoje }, agora),
    ritmoDasPessoas(escopo, agora),
    prisma.homeConfigPessoa.findMany({ where: { usuarioId }, select: { vendedorId: true, ausencias: true } }),
    prisma.homeScoreDia.findMany({ where: { usuarioId, dia: { gte: semana, lte: hoje } }, select: { vendedorId: true, dia: true, score: true }, orderBy: { dia: 'desc' } }),
    prisma.ocorrencia.groupBy({ by: ['vendedorId'], where: { usuarioId, status: { in: OCORRENCIA_ABERTA } }, _count: true }),
    prisma.ocorrencia.count({ where: { usuarioId, status: { in: OCORRENCIA_ABERTA }, prazoCorrecao: { lt: agora } } }),
  ])
  const aus = new Map(configs.map(c => [c.vendedorId, c.ausencias.filter(d => d.startsWith(mes)).length]))
  const score = new Map<string, number | null>()
  for (const s of scores) if (!score.has(s.vendedorId)) score.set(s.vendedorId, s.score)
  const oc = new Map(ocAbertas.map(g => [g.vendedorId, g._count]))
  const pessoas = ritmo.pessoas.map(x => ({
    vendedorId: x.vendedorId, nome: x.nome,
    meta: comReais ? x.meta : null, faturamento: comReais ? x.faturamento : null,
    temMeta: x.meta != null, pctDaMeta: x.pctDaMeta, noRitmo: x.noRitmo, vendas: x.vendas,
    scoreRecente: score.get(x.vendedorId) ?? null, ausenciasNoMes: aus.get(x.vendedorId) ?? 0, ocorrenciasAbertas: oc.get(x.vendedorId) ?? 0,
  }))
  const abaixo = pessoas.filter(x => x.noRitmo === false), semMeta = pessoas.filter(x => !x.temMeta)
  return {
    departamento: { numero: '09', nome: 'Pessoas e Desenvolvimento Organizacional', carta: 'carta-dep-equipe', agente: AGENTE_PESSOAS },
    indicador: { metrica: 'vendedores_no_ritmo_da_meta', rotulo: 'Vendedores no ritmo da meta (mês atual)', valor: ind.valor == null ? null : Number(ind.valor), unidade: 'PCT', amostra: ind.amostra ?? 0 },
    mes: ritmo.mes, fracaoDoMes: ritmo.fracaoDoMes,
    numeros: { vendedoresAtivos: pessoas.length, comMeta: pessoas.length - semMeta.length, semMeta: semMeta.length, noRitmo: pessoas.filter(x => x.noRitmo).length, abaixoDoRitmo: abaixo.length, ocorrenciasAbertas: ocAbertas.reduce((s, g) => s + g._count, 0), ocorrenciasComPrazoVencido: ocVencidas },
    pessoas,
    proximosPassos: proximosPassos({ abaixo: abaixo.sort((a, b) => (a.pctDaMeta ?? 0) - (b.pctDaMeta ?? 0)).map(x => x.nome), semMeta: semMeta.map(x => x.nome), ocorrenciasVencidas: ocVencidas, comMeta: pessoas.length }),
    emReais: comReais,
    medidoEm: agora.toISOString(),
  }
}
