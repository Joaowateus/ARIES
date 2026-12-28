/**
 * Departamento 04 · Marketing e Aquisição (estrutura dos 12, 28/12/2026; lib/cerebroEstrutura.ts).
 *
 * A aquisição responde à pergunta do motor 05 da USE ("de onde vêm os próximos clientes?") e cuida da entrega dele:
 * lead com origem registrada entrando no CRM (a fronteira com o 05 Comercial). Junta, nos últimos 30 dias, os leads
 * por tipo de origem com quantos passaram da qualificação (MQL ou além), os leads sem origem ou com origem incompleta,
 * e as campanhas de disparo por situação.
 *
 * O agente do 04 é o que já existe (carta-agente-detectores-marketing, núcleo 02), executado pelo Ultron e pelo
 * Claude pela rota de serviço. Só leitura; verba nova é só do João.
 * Indicadores: custo_por_lead_qualificado (motor 05; R$ só para o dono, P1) e leads_com_origem (sem R$).
 */
import { prisma } from './prisma'
import { calcular, hojeBrt } from './metricas'
import { ErroCerebro } from './cerebroMemoria'

const DIA = 86_400_000
export const AGENTE_MARKETING = 'carta-agente-detectores-marketing'
const QUALIFICADO = ['MQL', 'SQL', 'NEGOCIACAO', 'PROPOSTA', 'AGENDAMENTO', 'VISITA', 'VENDA']
const NOME_ORIGEM: Record<string, string> = { ANUNCIO: 'Anúncio', POST: 'Post', DIRECT_COMENTARIO: 'Direct ou comentário', ORGANICO: 'Orgânico', LISTA: 'Lista', DESCONHECIDA: 'Desconhecida', SEM_ORIGEM: 'Sem origem' }

export interface Canal { origem: string; nome: string; leads: number; qualificados: number; taxa: number | null }

/** Próximos passos da aquisição (pura): o que o 04 cobra, em ordem. */
export function proximosPassos(n: { leads: number; semOrigem: number; incompletos: number; custoMedido: boolean; pior: Canal | null; melhor: Canal | null }): string[] {
  const p: string[] = []
  const s = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`
  if (n.semOrigem) p.push(`${s(n.semOrigem, 'lead entrou', 'leads entraram')} sem origem nos últimos 30 dias: lead sem origem não conta; o 04 entrega o lead com origem ao CRM.`)
  if (n.incompletos) p.push(`${s(n.incompletos, 'lead está', 'leads estão')} com a origem incompleta: conferir campanha e anúncio.`)
  if (n.pior && n.melhor && n.pior.origem !== n.melhor.origem) p.push(`${n.pior.nome} trouxe ${n.pior.leads} leads com ${n.pior.taxa}% qualificados, contra ${n.melhor.taxa}% de ${n.melhor.nome}: rever criativo e público antes de pôr mais verba (verba é com o João).`)
  if (!n.custoMedido && n.leads) p.push('Sem gasto de anúncio registrado no período: o custo por lead qualificado não é medido. Conectar o Tráfego ou digitar o gasto do mês.')
  if (!p.length) p.push(n.leads ? 'Aquisição em ordem: todo lead com origem e o custo medido.' : 'Nenhum lead novo nos últimos 30 dias.')
  return p
}

/** Canal com pior e com melhor taxa de qualificação (pura). Só conta canal com pelo menos `minimo` leads. */
export function piorEMelhor(canais: Canal[], minimo = 5): { pior: Canal | null; melhor: Canal | null } {
  const validos = canais.filter(c => c.taxa != null && c.leads >= minimo && c.origem !== 'SEM_ORIGEM' && c.origem !== 'DESCONHECIDA')
  if (validos.length < 2) return { pior: null, melhor: null }
  const ord = [...validos].sort((a, b) => (a.taxa! - b.taxa!) || (b.leads - a.leads))
  return { pior: ord[0], melhor: ord[ord.length - 1] }
}

/** A aquisição da conta. `comReais` = o dono (vê o custo em R$); para o agente o valor em R$ sai nulo (P1). */
export async function lerAquisicao(usuarioId: string, papel: string, agora = new Date(), comReais = papel === 'DONO') {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'A aquisição é do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const desde = new Date(agora.getTime() - 30 * DIA)
  const periodo = { inicio: hojeBrt(new Date(agora.getTime() - 29 * DIA)), fim: hojeBrt(agora) }
  const escopo = { usuarioId, papel: 'DONO' as const, semSuspeitos: true }
  const [porOrigem, qualPorOrigem, incompletos, campanhas, custo, comOrigem] = await Promise.all([
    prisma.lead.groupBy({ by: ['origemTipo'], where: { usuarioId, criadoEm: { gte: desde } }, _count: true }),
    prisma.lead.groupBy({ by: ['origemTipo'], where: { usuarioId, criadoEm: { gte: desde }, historico: { some: { estagioNovo: { in: QUALIFICADO } } } }, _count: true }),
    // Incompleto = tem tipo de origem, mas falta o anúncio ou a campanha (o sem origem já conta à parte).
    prisma.lead.count({ where: { usuarioId, criadoEm: { gte: desde }, origemConfiabilidade: 'INCOMPLETO', origemTipo: { notIn: ['DESCONHECIDA'] }, NOT: { origemTipo: null } } }),
    prisma.disparoCampanha.groupBy({ by: ['status'], where: { usuarioId }, _count: true }),
    calcular('custo_por_lead_qualificado', escopo, periodo, agora),
    calcular('leads_com_origem', escopo, periodo, agora),
  ])
  const qual = new Map(qualPorOrigem.map(g => [g.origemTipo ?? 'SEM_ORIGEM', g._count]))
  const canais: Canal[] = porOrigem.map(g => {
    const origem = g.origemTipo ?? 'SEM_ORIGEM', q = qual.get(origem) ?? 0
    return { origem, nome: NOME_ORIGEM[origem] ?? origem, leads: g._count, qualificados: q, taxa: g._count ? Math.round((q / g._count) * 1000) / 10 : null }
  }).sort((a, b) => b.leads - a.leads)
  const leads = canais.reduce((n, c) => n + c.leads, 0)
  const semOrigem = canais.filter(c => c.origem === 'SEM_ORIGEM' || c.origem === 'DESCONHECIDA').reduce((n, c) => n + c.leads, 0)
  const custoValor = custo.valor == null ? null : Number(custo.valor)
  const { pior, melhor } = piorEMelhor(canais)
  const num = { leads, qualificados: canais.reduce((n, c) => n + c.qualificados, 0), semOrigem, incompletos }
  return {
    departamento: { numero: '04', nome: 'Marketing e Aquisição', carta: 'carta-dep-demanda', agente: AGENTE_MARKETING },
    indicador: { metrica: 'custo_por_lead_qualificado', rotulo: 'Custo por lead qualificado (30 dias)', valor: comReais ? custoValor : null, emReais: true, medido: custoValor != null, amostra: custo.amostra ?? 0 },
    leadsComOrigem: { metrica: 'leads_com_origem', valor: comOrigem.valor == null ? null : Number(comOrigem.valor), unidade: 'PCT', amostra: comOrigem.amostra ?? 0 },
    numeros: num,
    canais,
    campanhas: Object.fromEntries(campanhas.map(g => [g.status, g._count])),
    proximosPassos: proximosPassos({ leads, semOrigem, incompletos, custoMedido: custoValor != null, pior, melhor }),
    janelaDias: 30,
    medidoEm: agora.toISOString(),
  }
}
