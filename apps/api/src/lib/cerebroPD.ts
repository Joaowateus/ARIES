/**
 * Departamento 02 · Pesquisa e Desenvolvimento (estrutura dos 12, 28/12/2026; lib/cerebroEstrutura.ts).
 *
 * O laboratório junta num lugar só o que hoje está espalhado pelos núcleos: os experimentos (núcleos 01 a 05, tabela
 * pro_labore_cerebro_experimentos) e as melhorias aplicadas por consenso com o efeito medido aos 30 dias (Etapa 6).
 * O agente do P&D (carta-agente-laboratorio; executado pelo Ultron e pelo Claude pela rota de serviço) lê o
 * laboratório e cobra o que falta: experimento vencido sem decisão, melhoria aplicada sem métrica de efeito.
 *
 * Só leitura: decidir um experimento continua com o dono no núcleo de origem; nada aqui muda dado.
 * Indicador: experimentos_com_resultado (dicionário de métricas, 30 dias). Para o agente, texto mascarado (P1).
 */
import { prisma } from './prisma'
import { calcular, hojeBrt } from './metricas'
import { ErroCerebro } from './cerebroMemoria'
import { cartas } from './cerebroCartas'
import { mascararSensivel } from './mascarar'
import { DIAS_PARA_MEDIR } from './cerebroLicoes'

const DIA = 86_400_000
export const AGENTE_PD = 'carta-agente-laboratorio'
const JANELA = 90

const nomeAgente = (agenteChave: string) => cartas().find(c => c.chave === `carta-agente-${agenteChave}`)?.nome ?? agenteChave
const corta = (t: string, n: number) => t.length > n ? `${t.slice(0, n - 1)}…` : t

/** Próximos passos do laboratório (pura): o que o P&D cobra, em ordem. */
export function proximosPassos(n: { vencidos: number; semMetrica: number; aguardando: number; rodando: number; comResultado: number }): string[] {
  const p: string[] = []
  const s = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`
  if (n.vencidos) p.push(`${s(n.vencidos, 'experimento passou', 'experimentos passaram')} do prazo sem decisão: o dono decide no núcleo de origem (distribuir ou reverter).`)
  if (n.semMetrica) p.push(`${s(n.semMetrica, 'melhoria aplicada está', 'melhorias aplicadas estão')} sem métrica de efeito: não dá para saber se ${n.semMetrica === 1 ? 'funcionou' : 'funcionaram'}. Na próxima proposta, a métrica é obrigatória para o P&D.`)
  if (n.aguardando) p.push(`${s(n.aguardando, 'melhoria espera', 'melhorias esperam')} os 30 dias para o efeito ser medido sozinho.`)
  if (n.rodando) p.push(`${s(n.rodando, 'experimento rodando', 'experimentos rodando')} dentro do prazo.`)
  if (!p.length) p.push(n.comResultado ? 'Nada pendente: tudo o que foi testado tem resultado.' : 'Laboratório vazio: nenhuma melhoria em teste. O P&D pede aos departamentos a próxima hipótese com métrica.')
  return p
}

/** O laboratório da conta. `paraAgente` mascara os textos (P1). */
export async function lerLaboratorio(usuarioId: string, papel: string, agora = new Date(), paraAgente = false) {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'O laboratório do P&D é do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const t = (x: string, n = 200) => corta(paraAgente ? mascararSensivel(x) : x, n)
  const desde = new Date(agora.getTime() - JANELA * DIA)
  const [rodando, concluidos, efeitos, aplicados, indicador] = await Promise.all([
    prisma.cerebroExperimento.findMany({ where: { usuarioId, estado: 'RODANDO' }, orderBy: { fimPrevisto: 'asc' }, select: { id: true, agenteChave: true, hipotese: true, metrica: true, inicio: true, fimPrevisto: true } }),
    prisma.cerebroExperimento.findMany({ where: { usuarioId, estado: { in: ['CONCLUIDO', 'INTERROMPIDO'] }, decididoEm: { gte: desde } }, orderBy: { decididoEm: 'desc' }, take: 20, select: { id: true, agenteChave: true, hipotese: true, metrica: true, estado: true, decisao: true, decididoEm: true } }),
    prisma.cerebroConsenso.findMany({ where: { usuarioId, efeitoMedidoEm: { gte: desde } }, orderBy: { efeitoMedidoEm: 'desc' }, take: 20, select: { id: true, proposta: true, metricaEfeito: true, calculoEfeito: true, efeitoMedidoEm: true } }),
    prisma.cerebroConsenso.findMany({ where: { usuarioId, estado: 'APLICADO', efeitoMedidoEm: null }, orderBy: { aplicadoEm: 'asc' }, select: { id: true, proposta: true, metricaEfeito: true, aplicadoEm: true } }),
    calcular('experimentos_com_resultado', { usuarioId, papel: 'DONO', semSuspeitos: true }, { inicio: hojeBrt(new Date(agora.getTime() - 29 * DIA)), fim: hojeBrt(agora) }, agora),
  ])
  const vencidos = rodando.filter(e => e.fimPrevisto.getTime() < agora.getTime())
  const semMetrica = aplicados.filter(c => !c.metricaEfeito)
  const aguardando = aplicados.filter(c => c.metricaEfeito)
  const diasAte = (d: Date) => Math.ceil((d.getTime() - agora.getTime()) / DIA)
  const num = { vencidos: vencidos.length, semMetrica: semMetrica.length, aguardando: aguardando.length, rodando: rodando.length - vencidos.length, comResultado: concluidos.length + efeitos.length }
  return {
    departamento: { numero: '02', nome: 'Pesquisa e Desenvolvimento', carta: 'carta-dep-pd', agente: AGENTE_PD },
    indicador: { metrica: 'experimentos_com_resultado', rotulo: 'Experimentos com resultado (30 dias)', valor: indicador.valor == null ? null : Number(indicador.valor), detalhe: indicador.detalhe ?? null },
    numeros: num,
    proximosPassos: proximosPassos(num),
    rodando: rodando.map(e => ({ id: e.id, agente: nomeAgente(e.agenteChave), hipotese: t(e.hipotese), metrica: e.metrica, inicio: e.inicio, fimPrevisto: e.fimPrevisto, diasRestantes: diasAte(e.fimPrevisto), vencido: e.fimPrevisto.getTime() < agora.getTime() })),
    concluidos: concluidos.map(e => ({ id: e.id, agente: nomeAgente(e.agenteChave), hipotese: t(e.hipotese), metrica: e.metrica, estado: e.estado, decisao: e.decisao, decididoEm: e.decididoEm })),
    efeitosMedidos: efeitos.map(c => {
      const calc = (c.calculoEfeito ?? {}) as { resultado?: string; variacao?: number | null; nome?: string }
      return { id: c.id, proposta: t(c.proposta, 160), metrica: c.metricaEfeito, nomeMetrica: calc.nome ?? c.metricaEfeito, resultado: calc.resultado ?? 'SEM_NUMERO', variacao: calc.variacao ?? null, medidoEm: c.efeitoMedidoEm }
    }),
    aguardandoMedicao: aguardando.slice(0, 20).map(c => ({ id: c.id, proposta: t(c.proposta, 160), metrica: c.metricaEfeito, aplicadoEm: c.aplicadoEm, medeEmDias: c.aplicadoEm ? Math.max(0, diasAte(new Date(c.aplicadoEm.getTime() + DIAS_PARA_MEDIR * DIA))) : null })),
    semMetrica: semMetrica.slice(0, 20).map(c => ({ id: c.id, proposta: t(c.proposta, 160), aplicadoEm: c.aplicadoEm })),
    janelaDias: JANELA,
    medidoEm: agora.toISOString(),
  }
}
