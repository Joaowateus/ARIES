/**
 * Departamento 08 · Financeiro e Controladoria (estrutura dos 12, 28/12/2026; lib/cerebroEstrutura.ts).
 *
 * O motor 03 da USE pergunta "essa venda dá dinheiro?" e pede a contribuição por venda. A margem NÃO é medida:
 * a moto do estoque (SmMotoEstoque) não guarda o custo de compra, a mesma cobertura declarada no Dinheiro mínimo
 * (dinheiroMinimoRegras). Sem fonte, não há chute: o indicador do 08 segue o custo por venda e a margem aparece como
 * limite declarado.
 *
 * A controladoria confere se cada venda fecha na conta: vendedor e comissão definidos, comissão a pagar e há quanto
 * tempo, pagamento de comissão que não bate com as vendas ligadas a ele, lançamentos do período e a fonte do gasto
 * de anúncio do mês.
 *
 * Agente: carta-agente-controladoria. P1: o agente nunca vê valor em R$, só contagens e "medido ou não". O dono vê os
 * valores. Só leitura: não paga, não lança, não muda valor.
 */
import { prisma } from './prisma'
import { calcular, hojeBrt } from './metricas'
import { ErroCerebro } from './cerebroMemoria'

const DIA = 86_400_000
export const AGENTE_CONTROLADORIA = 'carta-agente-controladoria'
export const DIAS_COMISSAO_ANTIGA = 30
export const LIMITE_MARGEM = 'Margem por venda não medida: a moto do estoque não tem custo de compra registrado. Sem fonte, não há chute.'

/** Próximos passos da controladoria (pura), em ordem: o que trava pagamento primeiro. */
export function proximosPassos(n: { divergencias: number; semComissao: number; semVendedor: number; comissoesAntigas: number; fonteGasto: 'TRAFEGO' | 'DIGITADO' | 'NENHUMA'; vendas: number }): string[] {
  const p: string[] = []
  const s = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`
  if (n.divergencias) p.push(`${s(n.divergencias, 'pagamento de comissão não bate', 'pagamentos de comissão não batem')} com as vendas ligadas: conferir antes do próximo pagamento.`)
  if (n.semComissao || n.semVendedor) p.push(`Nos últimos 30 dias, ${[n.semComissao ? s(n.semComissao, 'venda confirmada está sem comissão definida', 'vendas confirmadas estão sem comissão definida') : '', n.semVendedor ? s(n.semVendedor, 'está sem vendedor', 'estão sem vendedor') : ''].filter(Boolean).join(' e ')}: definir antes de pagar.`)
  if (n.comissoesAntigas) p.push(`${s(n.comissoesAntigas, 'comissão está', 'comissões estão')} a pagar há mais de ${DIAS_COMISSAO_ANTIGA} dias: pagar ou registrar o motivo (pagamento é só do João).`)
  if (n.fonteGasto === 'NENHUMA') p.push('Sem gasto de anúncio registrado no mês: o custo por venda não é medido. Conectar o Tráfego ou digitar o gasto do mês.')
  if (!p.length) p.push(n.vendas ? 'Controladoria em ordem: comissões definidas, pagamentos batendo e gasto registrado.' : 'Nenhuma venda confirmada nos últimos 30 dias.')
  return p
}

/** O financeiro da conta. `comReais` = o dono; para o agente todo valor em R$ sai nulo (P1). Só leitura. */
export async function lerControladoria(usuarioId: string, papel: string, agora = new Date(), comReais = papel === 'DONO') {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'O financeiro do cérebro é do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const desde = new Date(agora.getTime() - 30 * DIA)
  const periodo = { inicio: hojeBrt(new Date(agora.getTime() - 29 * DIA)), fim: hojeBrt(agora) }
  const escopo = { usuarioId, papel: 'DONO' as const, semSuspeitos: true }
  const mes = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1))
  const reais = (v: number | null | undefined) => (comReais && v != null ? Math.round(v * 100) / 100 : null)
  const [cpv, comDef, fat, div, aPagar, antigas, lanc, conta, digitado] = await Promise.all([
    calcular('custo_por_venda', escopo, periodo, agora),
    calcular('vendas_com_comissao_definida', escopo, periodo, agora),
    calcular('faturamento', escopo, periodo, agora),
    calcular('divergencias_vendas_financeiro', escopo, periodo, agora),
    prisma.venda.aggregate({ where: { usuarioId, situacao: 'CONFIRMADA', valorComissao: { gt: 0 }, pagamentoComissaoId: null }, _sum: { valorComissao: true }, _count: true, _min: { data: true } }),
    prisma.venda.count({ where: { usuarioId, situacao: 'CONFIRMADA', valorComissao: { gt: 0 }, pagamentoComissaoId: null, data: { lt: new Date(agora.getTime() - DIAS_COMISSAO_ANTIGA * DIA) } } }),
    prisma.lancamentoFinanceiro.groupBy({ by: ['categoria'], where: { usuarioId, canceladoEm: null, pagoEm: { gte: desde, lt: agora } }, _count: true, _sum: { valorTotal: true } }),
    prisma.trafegoConta.findUnique({ where: { usuarioId }, select: { id: true } }),
    prisma.gastoAnuncioMensal.findFirst({ where: { usuarioId, mesReferencia: mes }, select: { id: true } }),
  ])
  const fonteGasto: 'TRAFEGO' | 'DIGITADO' | 'NENHUMA' = conta ? 'TRAFEGO' : digitado ? 'DIGITADO' : 'NENHUMA'
  const cd = (comDef.detalhe ?? {}) as { semVendedor?: number; semComissao?: number }
  const cpvValor = cpv.valor == null ? null : Number(cpv.valor)
  const vendas = fat.amostra ?? 0
  const maisAntiga = aPagar._min.data ? Math.floor((agora.getTime() - aPagar._min.data.getTime()) / DIA) : null
  return {
    departamento: { numero: '08', nome: 'Financeiro e Controladoria', carta: 'carta-dep-dinheiro', agente: AGENTE_CONTROLADORIA },
    indicador: { metrica: 'custo_por_venda', rotulo: 'Custo por venda (30 dias)', valor: reais(cpvValor), emReais: true, medido: cpvValor != null, amostra: cpv.amostra ?? 0 },
    comissaoDefinida: { metrica: 'vendas_com_comissao_definida', valor: comDef.valor == null ? null : Number(comDef.valor), unidade: 'PCT', amostra: comDef.amostra ?? 0, semVendedor: cd.semVendedor ?? 0, semComissao: cd.semComissao ?? 0 },
    vendas: { confirmadas30Dias: vendas, faturamento: reais(fat.valor == null ? null : Number(fat.valor)) },
    comissoesAPagar: { vendas: aPagar._count, valor: reais(aPagar._sum.valorComissao ?? 0), maisAntigaDias: maisAntiga, haMaisDe30Dias: antigas },
    divergencias: Number(div.valor ?? 0),
    lancamentos30Dias: lanc.map(g => ({ categoria: g.categoria, quantidade: g._count, valor: reais(g._sum.valorTotal ?? 0) })).sort((a, b) => b.quantidade - a.quantidade),
    fonteGastoDoMes: fonteGasto,
    margem: { medida: false, motivo: LIMITE_MARGEM },
    proximosPassos: proximosPassos({ divergencias: Number(div.valor ?? 0), semComissao: cd.semComissao ?? 0, semVendedor: cd.semVendedor ?? 0, comissoesAntigas: antigas, fonteGasto, vendas }),
    emReais: comReais,
    janelaDias: 30,
    medidoEm: agora.toISOString(),
  }
}
