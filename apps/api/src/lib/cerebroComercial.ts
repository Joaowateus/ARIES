/**
 * Departamento 05 · Comercial e Vendas, com a ramificação forte CRM (estrutura dos 12, 28/12/2026; lib/cerebroEstrutura.ts).
 *
 * O Comercial responde à pergunta do motor 06 da USE ("como o lead vira venda?") e cuida da entrega dele: venda ou
 * perda com motivo. Junta, nos últimos 30 dias, o funil por etapa (mesma fonte do Funil: jornadaMetricas.conversaoPorEtapa)
 * com o gargalo, as vendas, as perdas com e sem motivo e os motivos mais comuns. A ramificação CRM tem o próprio
 * indicador (leads parados além do tempo da etapa, retrato de agora), aberto por etapa e por vendedor.
 *
 * Agentes que já existem: Assistente Comercial e Copiloto Comercial (05) e Detectores (CRM), executados pelo Ultron e
 * pelo Claude pela rota de serviço. Só leitura; nenhuma mensagem sai daqui. Sem R$, sem nome de cliente.
 */
import { prisma } from './prisma'
import { calcular, hojeBrt } from './metricas'
import { conversaoPorEtapa } from './jornadaMetricas'
import { NOME_ETAPA, NOME_MOTIVO } from './etapasJornada'
import { ErroCerebro } from './cerebroMemoria'
import type { Etapa } from './etapasJornada'

const DIA = 86_400_000
export const AGENTES_COMERCIAL = ['carta-agente-assistente-comercial', 'carta-agente-copiloto-comercial']
export const AGENTE_CRM = 'carta-agente-detectores'
const NOME_LEGADO: Record<string, string> = { SEM_MOMENTO: 'Sem momento', SEM_CREDITO: 'Sem crédito', PRECO: 'Preço', SEM_RESPOSTA: 'Sem resposta', CONCORRENCIA: 'Concorrência', SEM_ESTOQUE: 'Sem estoque' }
const nomeMotivo = (m: string) => NOME_MOTIVO[m] ?? NOME_LEGADO[m] ?? m

export interface PassoFunil { etapa: string; nome: string; chegaram: number; seguiram: number; conversao: number | null }

/** O gargalo (pura): a etapa com a menor conversão entre as que receberam pelo menos `minimo` leads. */
export function gargalo(funil: PassoFunil[], minimo = 5): PassoFunil | null {
  const v = funil.filter(p => p.conversao != null && p.chegaram >= minimo)
  if (!v.length) return null
  return [...v].sort((a, b) => (a.conversao! - b.conversao!) || (b.chegaram - a.chegaram))[0]
}

/** Próximos passos do Comercial e do CRM (pura), em ordem. */
export function proximosPassos(n: { semMotivo: number; parados: number; maisParados: { nome: string; parados: number } | null; gargalo: PassoFunil | null; motivo: { nome: string; n: number; de: number } | null; leads: number }): string[] {
  const p: string[] = []
  const s = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`
  if (n.semMotivo) p.push(`${s(n.semMotivo, 'perda está', 'perdas estão')} sem motivo nos últimos 30 dias: perda sem motivo é pendência, nunca chute. Registrar o motivo.`)
  if (n.parados) p.push(`CRM: ${s(n.parados, 'lead parado', 'leads parados')} além do tempo da etapa${n.maisParados ? `; mais com ${n.maisParados.nome} (${n.maisParados.parados})` : ''}. Retomar antes de buscar lead novo.`)
  if (n.gargalo) p.push(`Gargalo do funil: ${n.gargalo.nome}. Dos ${n.gargalo.chegaram} que chegaram, ${n.gargalo.conversao}% seguiram.`)
  if (n.motivo) p.push(`Motivo de perda mais comum: ${n.motivo.nome} (${n.motivo.n} de ${n.motivo.de}).`)
  if (!p.length) p.push(n.leads ? 'Comercial em ordem: perdas com motivo e nenhum lead parado.' : 'Nenhum movimento no funil nos últimos 30 dias.')
  return p
}

/** O Comercial e o CRM da conta. Só leitura; sem R$ e sem nome de cliente, para o dono e para o agente. */
export async function lerComercial(usuarioId: string, papel: string, agora = new Date()) {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'O Comercial do cérebro é do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const desde = new Date(agora.getTime() - 30 * DIA)
  const periodo = { inicio: hojeBrt(new Date(agora.getTime() - 29 * DIA)), fim: hojeBrt(agora) }
  const escopo = { usuarioId, papel: 'DONO' as const, semSuspeitos: true }
  const [etapas, conv, vendas, perdasM, parados, perdas] = await Promise.all([
    conversaoPorEtapa({ usuarioId }, desde, agora),
    calcular('conversao_lead_venda', escopo, periodo, agora),
    calcular('vendas', escopo, periodo, agora),
    calcular('perdas_com_motivo', escopo, periodo, agora),
    calcular('leads_parados', escopo, periodo, agora),
    prisma.lead.findMany({ where: { usuarioId, perdidoEm: { gte: desde, lt: agora } }, select: { motivoPerda: true, motivoPerdaLegado: true } }),
  ])
  const funil: PassoFunil[] = etapas.map(x => ({ etapa: x.etapa, nome: NOME_ETAPA[x.etapa as Etapa] ?? x.etapa, chegaram: x.chegaram, seguiram: x.seguiram, conversao: x.conversao }))
  const contagem = new Map<string, number>()
  for (const l of perdas) {
    const m = (l.motivoPerda ?? '').trim() || (l.motivoPerdaLegado ?? '').trim()
    if (m && m !== 'SEM_MOTIVO') contagem.set(m, (contagem.get(m) ?? 0) + 1)
  }
  const motivos = [...contagem].map(([motivo, n]) => ({ motivo, nome: nomeMotivo(motivo), n })).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome))
  const det = (parados.detalhe ?? {}) as Record<string, unknown>
  const ids = (det.ids as string[] | undefined) ?? []
  const porVend = ids.length ? await prisma.lead.groupBy({ by: ['vendedorId'], where: { id: { in: ids } }, _count: true }) : []
  const nomes = new Map((await prisma.vendedor.findMany({ where: { id: { in: porVend.map(g => g.vendedorId).filter((x): x is string => !!x) } }, select: { id: true, nome: true } })).map(v => [v.id, v.nome]))
  const porVendedor = porVend.map(g => ({ vendedorId: g.vendedorId, nome: g.vendedorId ? nomes.get(g.vendedorId) ?? 'Vendedor' : 'Sem vendedor', parados: g._count })).sort((a, b) => b.parados - a.parados)
  const porEtapa = Object.fromEntries(Object.entries(det).filter(([k, v]) => k !== 'ids' && typeof v === 'number' && v > 0))
  const semMotivo = perdas.length - motivos.reduce((s, m) => s + m.n, 0)
  const g = gargalo(funil)
  const num = { leadsNovos: conv.amostra ?? 0, vendas: Number(vendas.valor ?? 0), perdas: perdas.length, semMotivo, parados: Number(parados.valor ?? 0) }
  return {
    departamento: { numero: '05', nome: 'Comercial e Vendas', carta: 'carta-dep-comercial', agentes: AGENTES_COMERCIAL },
    indicador: { metrica: 'conversao_lead_venda', rotulo: 'Conversão lead → venda (30 dias)', valor: conv.valor == null ? null : Number(conv.valor), unidade: 'PCT', amostra: conv.amostra ?? 0 },
    perdasComMotivo: { metrica: 'perdas_com_motivo', valor: perdasM.valor == null ? null : Number(perdasM.valor), unidade: 'PCT', amostra: perdasM.amostra ?? 0 },
    numeros: num,
    funil,
    gargalo: g,
    motivos: motivos.slice(0, 5),
    crm: {
      carta: 'carta-dep-crm', agente: AGENTE_CRM,
      indicador: { metrica: 'leads_parados', rotulo: 'Leads parados (agora)', valor: num.parados, abertos: parados.amostra ?? 0 },
      porEtapa, porVendedor,
      regra: 'Ramificação forte do Comercial: questiona só dentro do Comercial (CRM ↔ Comercial).',
    },
    proximosPassos: proximosPassos({ semMotivo, parados: num.parados, maisParados: porVendedor[0] ?? null, gargalo: g, motivo: motivos[0] ? { nome: motivos[0].nome, n: motivos[0].n, de: perdas.length } : null, leads: num.leadsNovos + funil.reduce((s, p) => s + p.chegaram, 0) }),
    janelaDias: 30,
    medidoEm: agora.toISOString(),
  }
}
