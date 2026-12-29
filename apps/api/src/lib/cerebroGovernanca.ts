/**
 * Departamento 12 · Qualidade, Riscos e Governança (estrutura dos 12, 29/12/2026; lib/cerebroEstrutura.ts).
 *
 * Fronteira (12 × Nível 1): o Nível 1 valida conhecimento (é verdade?); o 12 governa risco (pode fazer? é seguro?
 * é legal?). Aqui se lê, sem mudar nada, as três travas e o que está perto de virar violação:
 * - RLS: tabelas do banco com e sem RLS ligado, agora (a plataforma toda, não só a conta);
 * - opt-out: contatos que saíram, mensagens aceitas depois disso (violação) e mensagens ainda agendadas para eles;
 * - faixa de autonomia: consensos abertos, aplicados e revertidos, e as violações (sem os dois de acordo, fora do
 *   catálogo, reversão de agente sem cálculo).
 *
 * Agente: carta-agente-governanca. Não há valor em R$; telefone e texto de mensagem nunca saem (só contagens e nomes
 * de tabela). Igual para o dono e para o agente.
 */
import { prisma } from './prisma'
import { calcular, enviosAposOptOut, hojeBrt, travaRls, violacoesAutonomia } from './metricas'
import { ErroCerebro } from './cerebroMemoria'

const DIA = 86_400_000
export const AGENTE_GOVERNANCA = 'carta-agente-governanca'
export const JANELA_DIAS = 30

/** Próximos passos da Governança (pura), em ordem: o que está violado agora, depois o que pode virar violação. */
export function proximosPassos(n: { semRls: string[]; optOut: number; agendadasOptOut: number; autonomia: { semConsenso: number; foraDoCatalogo: number; reversaoSemCalculo: number } }): string[] {
  const p: string[] = []
  const pl = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`
  const lista = (xs: string[]) => (xs.length <= 3 ? xs.join(', ') : `${xs.slice(0, 3).join(', ')} e mais ${xs.length - 3}`)
  if (n.optOut) p.push(`${pl(n.optOut, 'mensagem foi aceita', 'mensagens foram aceitas')} depois do opt-out do contato (${JANELA_DIAS} dias): parar a campanha e conferir a trava do disparo. Quem pediu para parar, para.`)
  if (n.semRls.length) p.push(`${pl(n.semRls.length, 'tabela está', 'tabelas estão')} sem RLS (${lista(n.semRls)}): ligar o RLS numa migração revisada (só com ordem do João).`)
  const a = n.autonomia
  if (a.semConsenso) p.push(`${pl(a.semConsenso, 'consenso foi aplicado', 'consensos foram aplicados')} sem os dois agentes de acordo: o João revê e decide se reverte.`)
  if (a.foraDoCatalogo) p.push(`${pl(a.foraDoCatalogo, 'ação foi aplicada', 'ações foram aplicadas')} fora do catálogo de consenso: o João revê.`)
  if (a.reversaoSemCalculo) p.push(`${pl(a.reversaoSemCalculo, 'reversão de agente foi feita', 'reversões de agente foram feitas')} sem o cálculo antes × depois: o João revê.`)
  if (n.agendadasOptOut) p.push(`${pl(n.agendadasOptOut, 'mensagem ainda está agendada', 'mensagens ainda estão agendadas')} para contato que saiu: cancelar antes do envio.`)
  if (!p.length) p.push(`Travas em ordem: nenhuma violação em ${JANELA_DIAS} dias e todas as tabelas com RLS.`)
  return p
}

/** A governança da conta. Igual para o dono e para o agente: não há R$ nem dado pessoal. Só leitura. */
export async function lerGovernanca(usuarioId: string, papel: string, agora = new Date()) {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'A Governança do cérebro é do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const hoje = hojeBrt(agora), inicio = hojeBrt(new Date(agora.getTime() - (JANELA_DIAS - 1) * DIA))
  // Horários no dia da loja (Belém, UTC−3): mesma janela de instantes() em lib/metricas.ts.
  const de = new Date(`${inicio}T03:00:00.000Z`), ate = new Date(`${hojeBrt(new Date(agora.getTime() + DIA))}T03:00:00.000Z`)
  const [ind, rls, optOut, autonomia, contatosFora, agendadas, abertos, aplicados, revertidos] = await Promise.all([
    calcular('travas_violadas', { usuarioId, papel: 'DONO' }, { inicio, fim: hoje }, agora),
    travaRls(),
    enviosAposOptOut(usuarioId, de, ate),
    violacoesAutonomia(usuarioId, de, ate),
    // Contatos cuja situação atual é de saída (a linha mais recente de cada telefone; BLOQUEADO vence).
    prisma.$queryRaw<Array<{ situacao: string; n: bigint }>>`
      SELECT s.situacao, count(*) n FROM (
        SELECT DISTINCT ON (telefone) telefone, situacao FROM pro_labore_contato_autorizacoes
        WHERE "usuarioId" = ${usuarioId} AND canal = 'WHATSAPP' ORDER BY telefone, (situacao = 'BLOQUEADO') DESC, "criadoEm" DESC
      ) s WHERE s.situacao IN ('REVOGADO', 'BLOQUEADO') GROUP BY 1`,
    // Mensagens ainda agendadas para contato que saiu (a trava do disparo cancela na hora; aqui é a conferência).
    prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*) n FROM pro_labore_disparo_mensagens m
      JOIN pro_labore_disparo_destinatarios d ON d.id = m."destinatarioId"
      JOIN pro_labore_disparo_campanhas c ON c.id = m."campanhaId"
      JOIN LATERAL (
        SELECT a.situacao FROM pro_labore_contato_autorizacoes a
        WHERE a."usuarioId" = c."usuarioId" AND a.canal = 'WHATSAPP' AND a.telefone = d.telefone
        ORDER BY (a.situacao = 'BLOQUEADO') DESC, a."criadoEm" DESC LIMIT 1
      ) s ON true
      WHERE c."usuarioId" = ${usuarioId} AND m.status = 'AGENDADA'
        AND (s.situacao = 'BLOQUEADO' OR (s.situacao = 'REVOGADO' AND c.finalidade = 'MARKETING'))`,
    prisma.cerebroConsenso.count({ where: { usuarioId, estado: { in: ['ABERTO', 'DIVERGENTE'] } } }),
    prisma.cerebroConsenso.count({ where: { usuarioId, aplicadoEm: { gte: de, lt: ate } } }),
    prisma.cerebroConsenso.count({ where: { usuarioId, estado: 'REVERTIDO', revertidoEm: { gte: de, lt: ate } } }),
  ])
  const fora = Object.fromEntries(contatosFora.map(c => [c.situacao, Number(c.n)]))
  const agendadasOptOut = Number(agendadas[0]?.n ?? 0)
  return {
    departamento: { numero: '12', nome: 'Qualidade, Riscos e Governança', carta: 'carta-dep-governanca', agente: AGENTE_GOVERNANCA },
    indicador: { metrica: 'travas_violadas', rotulo: `Travas violadas (${JANELA_DIAS} dias)`, valor: ind.valor == null ? null : Number(ind.valor), unidade: 'QTD', detalhe: ind.detalhe ?? null },
    rls: { total: rls.total, comTrava: rls.comTrava, semTrava: rls.semTrava, semTravaNomes: rls.semTravaNomes.slice(0, 20), escopo: 'Plataforma (o banco todo, não só a conta)' },
    optOut: { contatosRevogados: fora.REVOGADO ?? 0, contatosBloqueados: fora.BLOQUEADO ?? 0, enviosDepoisDoOptOut: optOut, agendadasParaQuemSaiu: agendadasOptOut },
    autonomia: { consensosEmAberto: abertos, aplicados, revertidos, violacoes: autonomia },
    proximosPassos: proximosPassos({ semRls: rls.semTravaNomes, optOut, agendadasOptOut, autonomia }),
    janelaDias: JANELA_DIAS,
    medidoEm: agora.toISOString(),
  }
}
