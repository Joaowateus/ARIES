/**
 * Departamento 06 · Experiência, Atendimento e Retenção (estrutura dos 12, 28/12/2026; lib/cerebroEstrutura.ts).
 *
 * A retenção responde à pergunta do motor 08 da USE ("o cliente volta ou indica?"). Junta o pós-venda (os 3 contatos
 * que nascem quando o dono confirma a venda: entrega, documentação e primeira revisão; jornadaAtividades.criarPosVenda)
 * com os atrasados de agora e o que vence nos próximos dias, as vendas por indicação e por recompra dos últimos 90 dias
 * e as vendas confirmadas que ficaram sem pós-venda.
 *
 * Agente: carta-agente-retencao, executado pelo Ultron e pelo Claude pela rota de serviço. Só leitura; nenhuma
 * mensagem sai daqui (quem fala com o cliente é a equipe). Sem R$, sem nome de cliente.
 */
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { calcular, hojeBrt } from './metricas'
import { ErroCerebro } from './cerebroMemoria'

const DIA = 86_400_000
export const AGENTE_RETENCAO = 'carta-agente-retencao'
export const JANELA_DIAS = 90
const ATIVIDADES = ['POS_ENTREGA', 'POS_DOCUMENTACAO', 'POS_REVISAO'] as const
const NOME_ATIVIDADE: Record<string, string> = { POS_ENTREGA: 'entrega', POS_DOCUMENTACAO: 'documentação', POS_REVISAO: 'primeira revisão' }

type PorAtividade = Record<(typeof ATIVIDADES)[number], number>

/** Próximos passos da retenção (pura), em ordem. */
export function proximosPassos(n: { atrasados: PorAtividade; revisoes30: number; vendas: number; indicacao: number; recompra: number; semPosVenda: number }): string[] {
  const p: string[] = []
  const s = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`
  const total = ATIVIDADES.reduce((t, a) => t + n.atrasados[a], 0)
  if (total) p.push(`${s(total, 'contato do pós-venda está atrasado', 'contatos do pós-venda estão atrasados')} (${ATIVIDADES.filter(a => n.atrasados[a]).map(a => `${NOME_ATIVIDADE[a]} ${n.atrasados[a]}`).join(', ')}): a equipe faz o contato; o agente não fala com o cliente.`)
  if (n.semPosVenda) p.push(`${s(n.semPosVenda, 'venda confirmada ficou', 'vendas confirmadas ficaram')} sem pós-venda agendado nos últimos ${JANELA_DIAS} dias: conferir a confirmação da venda.`)
  if (n.revisoes30) p.push(`${s(n.revisoes30, 'revisão chega', 'revisões chegam')} nos próximos 30 dias: lembrar o cliente e pedir indicação.`)
  if (n.vendas && !n.indicacao) p.push(`Nenhuma venda por indicação nos últimos ${JANELA_DIAS} dias: pedir indicação na entrega e registrar a origem "Indicação" no lead.`)
  if (!p.length) p.push(n.vendas ? `Retenção em ordem: pós-venda em dia; ${n.indicacao + n.recompra} venda(s) por indicação ou recompra.` : `Nenhuma venda confirmada nos últimos ${JANELA_DIAS} dias.`)
  return p
}

/** A retenção da conta. Só leitura; sem R$ e sem nome de cliente, para o dono e para o agente. */
export async function lerRetencao(usuarioId: string, papel: string, agora = new Date()) {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'A retenção do cérebro é do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const desde = new Date(agora.getTime() - JANELA_DIAS * DIA)
  const periodo = { inicio: hojeBrt(new Date(agora.getTime() - (JANELA_DIAS - 1) * DIA)), fim: hojeBrt(agora) }
  const escopo = { usuarioId, papel: 'DONO' as const, semSuspeitos: true }
  const pos = (Prisma.sql`f."usuarioId" = ${usuarioId} AND f.tipo = 'JORNADA' AND f.status = 'PENDENTE' AND f.contexto->>'atividade' IN ('POS_ENTREGA', 'POS_DOCUMENTACAO', 'POS_REVISAO')`)
  const em7 = new Date(agora.getTime() + 7 * DIA), em30 = new Date(agora.getTime() + 30 * DIA)
  const [ind, emDia, follows, indicados, [rec], [sem]] = await Promise.all([
    calcular('vendas_indicacao_recompra', escopo, periodo, agora),
    calcular('pos_venda_em_dia', escopo, periodo, agora),
    prisma.$queryRaw<{ atividade: string; atrasados: bigint; semana: bigint; mes: bigint }[]>(Prisma.sql`SELECT f.contexto->>'atividade' atividade, count(*) FILTER (WHERE f."agendadoPara" < ${agora}) atrasados, count(*) FILTER (WHERE f."agendadoPara" >= ${agora} AND f."agendadoPara" < ${em7}) semana, count(*) FILTER (WHERE f."agendadoPara" >= ${agora} AND f."agendadoPara" < ${em30}) mes FROM pro_labore_lead_follows f WHERE ${pos} GROUP BY 1`),
    prisma.lead.groupBy({ by: ['vendaId'], where: { usuarioId, criadoEm: { gte: desde }, origemLista: 'INDICACAO' }, _count: true }),
    prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT count(*) n FROM (SELECT l."clienteId" FROM pro_labore_leads l JOIN pro_labore_vendas v ON v.id = l."vendaId" WHERE l."usuarioId" = ${usuarioId} AND l."clienteId" IS NOT NULL AND v.situacao = 'CONFIRMADA' GROUP BY 1 HAVING count(*) > 1) x`),
    prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT count(*) n FROM pro_labore_vendas v JOIN pro_labore_leads l ON l."vendaId" = v.id WHERE v."usuarioId" = ${usuarioId} AND v.situacao = 'CONFIRMADA' AND COALESCE(v."confirmadaEm", v.data) >= ${desde} AND NOT EXISTS (SELECT 1 FROM pro_labore_lead_follows f WHERE f."leadId" = l.id AND f.tipo = 'JORNADA' AND f.contexto->>'atividade' LIKE 'POS\\_%')`),
  ])
  const vazio = (): PorAtividade => ({ POS_ENTREGA: 0, POS_DOCUMENTACAO: 0, POS_REVISAO: 0 })
  const atrasados = vazio(), semana = vazio()
  let revisoes30 = 0
  for (const f of follows) {
    const a = f.atividade as keyof PorAtividade
    if (!(a in atrasados)) continue
    atrasados[a] = Number(f.atrasados); semana[a] = Number(f.semana)
    if (a === 'POS_REVISAO') revisoes30 = Number(f.mes)
  }
  const d = (ind.detalhe ?? {}) as { indicacao?: number; recompra?: number; vendas?: number }
  const numeros = {
    vendas: d.vendas ?? 0, porIndicacao: d.indicacao ?? 0, porRecompra: d.recompra ?? 0,
    leadsPorIndicacao: indicados.reduce((t, g) => t + g._count, 0), indicacoesQueCompraram: indicados.filter(g => g.vendaId).reduce((t, g) => t + g._count, 0),
    clientesComRecompra: Number(rec.n), vendasSemPosVenda: Number(sem.n),
  }
  return {
    departamento: { numero: '06', nome: 'Experiência, Atendimento e Retenção', carta: 'carta-dep-experiencia', agente: AGENTE_RETENCAO },
    indicador: { metrica: 'vendas_indicacao_recompra', rotulo: `Vendas por indicação e recompra (${JANELA_DIAS} dias)`, valor: ind.valor == null ? null : Number(ind.valor), unidade: 'PCT', amostra: ind.amostra ?? 0 },
    posVendaEmDia: { metrica: 'pos_venda_em_dia', valor: emDia.valor == null ? null : Number(emDia.valor), unidade: 'PCT', amostra: emDia.amostra ?? 0, detalhe: emDia.detalhe ?? null },
    numeros,
    posVenda: { atrasados, proximos7Dias: semana, revisoesProximos30Dias: revisoes30 },
    proximosPassos: proximosPassos({ atrasados, revisoes30, vendas: numeros.vendas, indicacao: numeros.porIndicacao, recompra: numeros.porRecompra, semPosVenda: numeros.vendasSemPosVenda }),
    janelaDias: JANELA_DIAS,
    medidoEm: agora.toISOString(),
  }
}
