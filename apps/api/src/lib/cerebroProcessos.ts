/**
 * Departamento 07 · Operações e Processos (estrutura dos 12, 28/12/2026; lib/cerebroEstrutura.ts).
 *
 * A operação responde à pergunta do motor 07 da USE ("cumprimos o que prometemos?") e cuida da entrega dele: entrega
 * concluída e sem pendência. O processo da venda até a entrega é: a venda é lançada, o dono confirma (só aí nasce o
 * pós-venda, jornadaAtividades.confirmarVenda), a entrega tem prazo (padrão 3 dias) e a documentação também (padrão 15).
 * Aqui se lê onde o processo trava: venda esperando confirmação, entrega e documentação atrasadas e a venda com o
 * registro incompleto (placa, modelo ou cidade em branco).
 *
 * Fronteira com o 06: o 06 cuida do contato com o cliente (relacionamento, revisão, indicação); o 07 cuida de a
 * entrega e o papel acontecerem no prazo e de a venda estar registrada por inteiro.
 *
 * Agente que já existe: carta-agente-detectores-operacao, executado pelo Ultron e pelo Claude pela rota de serviço.
 * Só leitura; nenhuma mensagem sai daqui. Sem R$, sem nome de cliente, sem placa.
 */
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { calcular, hojeBrt } from './metricas'
import { ErroCerebro } from './cerebroMemoria'

const DIA = 86_400_000
export const AGENTE_OPERACAO = 'carta-agente-detectores-operacao'
export const JANELA_DIAS = 90
export const DIAS_CONFIRMACAO = 2

/** Próximos passos da operação (pura), em ordem do processo. */
export function proximosPassos(n: { aguardando: number; entregasAtrasadas: number; documentacaoAtrasada: number; incompletas: { placa: number; modelo: number; cidade: number; vendas: number }; devidas: number }): string[] {
  const p: string[] = []
  const s = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`
  if (n.aguardando) p.push(`${s(n.aguardando, 'venda espera', 'vendas esperam')} a confirmação do dono há mais de ${DIAS_CONFIRMACAO} dias: sem confirmação o pós-venda não começa e a entrega fica sem prazo.`)
  if (n.entregasAtrasadas) p.push(`${s(n.entregasAtrasadas, 'entrega está atrasada', 'entregas estão atrasadas')}: confirmar a entrega e registrar o que travou.`)
  if (n.documentacaoAtrasada) p.push(`${s(n.documentacaoAtrasada, 'documentação está atrasada', 'documentações estão atrasadas')}: cobrar o despachante ou o banco e registrar o motivo.`)
  if (n.incompletas.vendas) {
    const falta = [['placa', n.incompletas.placa], ['modelo', n.incompletas.modelo], ['cidade', n.incompletas.cidade]].filter(([, k]) => k).map(([nome, k]) => `${nome} ${k}`).join(', ')
    p.push(`${s(n.incompletas.vendas, 'venda está', 'vendas estão')} com o registro incompleto nos últimos ${JANELA_DIAS} dias (${falta}): completar na venda; nunca preencher com o modelo de interesse.`)
  }
  if (!p.length) p.push(n.devidas ? 'Operação em ordem: entregas e documentação no prazo e vendas registradas por inteiro.' : `Nenhuma entrega devida nos últimos ${JANELA_DIAS} dias.`)
  return p
}

/** A operação da conta. Só leitura; sem R$, sem nome de cliente e sem placa, para o dono e para o agente. */
export async function lerOperacao(usuarioId: string, papel: string, agora = new Date()) {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'A operação do cérebro é do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const desde = new Date(agora.getTime() - JANELA_DIAS * DIA)
  const periodo = { inicio: hojeBrt(new Date(agora.getTime() - (JANELA_DIAS - 1) * DIA)), fim: hojeBrt(agora) }
  const em7 = new Date(agora.getTime() + 7 * DIA)
  const [ind, follows, [inc], aguardando, resgate] = await Promise.all([
    calcular('entregas_no_prazo_sem_pendencia', { usuarioId, papel: 'DONO', semSuspeitos: true }, periodo, agora),
    prisma.$queryRaw<{ atividade: string; atrasadas: bigint; semana: bigint }[]>(Prisma.sql`SELECT f.contexto->>'atividade' atividade, count(*) FILTER (WHERE f."agendadoPara" < ${agora}) atrasadas, count(*) FILTER (WHERE f."agendadoPara" >= ${agora} AND f."agendadoPara" < ${em7}) semana FROM pro_labore_lead_follows f WHERE f."usuarioId" = ${usuarioId} AND f.tipo = 'JORNADA' AND f.status = 'PENDENTE' AND f.contexto->>'atividade' IN ('POS_ENTREGA', 'POS_DOCUMENTACAO') GROUP BY 1`),
    prisma.$queryRaw<{ vendas: bigint; placa: bigint; modelo: bigint; cidade: bigint }[]>(Prisma.sql`SELECT count(*) FILTER (WHERE x.sp OR x.sm OR x.sc) vendas, count(*) FILTER (WHERE x.sp) placa, count(*) FILTER (WHERE x.sm) modelo, count(*) FILTER (WHERE x.sc) cidade FROM (SELECT COALESCE(trim(v.placa), '') = '' sp, COALESCE(trim(v.modelo), '') = '' sm, COALESCE(trim(v.cidade), '') = '' sc FROM pro_labore_vendas v WHERE v."usuarioId" = ${usuarioId} AND v.situacao = 'CONFIRMADA' AND v.data >= ${desde}) x`),
    prisma.venda.count({ where: { usuarioId, situacao: 'AGUARDANDO_CONFIRMACAO', criadoEm: { lt: new Date(agora.getTime() - DIAS_CONFIRMACAO * DIA) } } }),
    prisma.cerebroAgente.count({ where: { usuarioId, nucleo: '04' } }),
  ])
  const f = (a: string) => follows.find(x => x.atividade === a)
  const entrega = { atrasadas: Number(f('POS_ENTREGA')?.atrasadas ?? 0), proximos7Dias: Number(f('POS_ENTREGA')?.semana ?? 0) }
  const documentacao = { atrasadas: Number(f('POS_DOCUMENTACAO')?.atrasadas ?? 0), proximos7Dias: Number(f('POS_DOCUMENTACAO')?.semana ?? 0) }
  const incompletas = { vendas: Number(inc.vendas), placa: Number(inc.placa), modelo: Number(inc.modelo), cidade: Number(inc.cidade) }
  const d = (ind.detalhe ?? {}) as { devidas?: number; noPrazo?: number; registroCompleto?: number; noPrazoSemPendencia?: number }
  return {
    departamento: { numero: '07', nome: 'Operações e Processos', carta: 'carta-dep-operacao', agente: AGENTE_OPERACAO },
    indicador: { metrica: 'entregas_no_prazo_sem_pendencia', rotulo: `Entregas no prazo sem pendência (${JANELA_DIAS} dias)`, valor: ind.valor == null ? null : Number(ind.valor), unidade: 'PCT', amostra: ind.amostra ?? 0, detalhe: { devidas: d.devidas ?? 0, noPrazo: d.noPrazo ?? 0, registroCompleto: d.registroCompleto ?? 0, noPrazoSemPendencia: d.noPrazoSemPendencia ?? 0 } },
    processo: { aguardandoConfirmacao: aguardando, entrega, documentacao, registroIncompleto: incompletas },
    agentesDoResgate: resgate,
    proximosPassos: proximosPassos({ aguardando, entregasAtrasadas: entrega.atrasadas, documentacaoAtrasada: documentacao.atrasadas, incompletas, devidas: d.devidas ?? 0 }),
    janelaDias: JANELA_DIAS,
    medidoEm: agora.toISOString(),
  }
}
