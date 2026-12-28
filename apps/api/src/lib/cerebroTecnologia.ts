/**
 * Departamento 10 · Tecnologia, Sistemas e Automação (estrutura dos 12, 28/12/2026; lib/cerebroEstrutura.ts).
 *
 * Fronteira (07 × 10): o 07 é dono do processo; o 10 é dono do sistema que o executa (robô, disparo, fila,
 * integrações). Aqui se lê, sem mudar nada: as falhas de automação dos últimos 7 dias contra os 7 anteriores, as
 * classes de erro do disparo, o desfecho das respostas do robô, a fila do pensamento (aberta, atrasada, expirada), a
 * saúde das sessões do WhatsApp (avaliarSaudeSessao: status gravado não é verdade) e o banco como base.
 *
 * Agente: carta-agente-tecnologia. Não há valor em R$ aqui; telefone e conteúdo de mensagem nunca saem (só
 * contagens, classes de erro e o nome de quem é dono da sessão). Integração com bancos: sem fonte, declarada.
 */
import { prisma } from './prisma'
import { calcular, hojeBrt } from './metricas'
import { ErroCerebro } from './cerebroMemoria'
import { avaliarSaudeSessao } from './whatsappSaudeRegras'

const DIA = 86_400_000
export const AGENTE_TECNOLOGIA = 'carta-agente-tecnologia'
export const JANELA_DIAS = 7
export const LIMITE_BANCOS = 'Integração com bancos sem fonte: o sistema não registra chamada nem retorno dos bancos. Sem fonte, não há medida.'

/** Próximos passos da Tecnologia (pura), em ordem: o que está parado agora primeiro, depois o que falhou. */
export function proximosPassos(n: { bancoOk: boolean; sessoesCriticas: string[]; filaAtrasada: number; disparo: number; robo: number; filaExpirada: number; classesDisparo: Record<string, number> }): string[] {
  const p: string[] = []
  const lista = (xs: string[]) => (xs.length <= 3 ? xs.join(', ') : `${xs.slice(0, 3).join(', ')} e mais ${xs.length - 3}`)
  if (!n.bancoOk) p.push('O banco não respondeu: nada abaixo é confiável até ele voltar.')
  if (n.sessoesCriticas.length) p.push(`${n.sessoesCriticas.length} ${n.sessoesCriticas.length === 1 ? 'sessão do WhatsApp está' : 'sessões do WhatsApp estão'} com alerta (${lista(n.sessoesCriticas)}): reparear com a pessoa presente ou redistribuir a carteira. Nunca automático.`)
  if (n.filaAtrasada) p.push(`${n.filaAtrasada} ${n.filaAtrasada === 1 ? 'pedido da fila do pensamento passou' : 'pedidos da fila do pensamento passaram'} do prazo sem resposta: o Ultron ou o Claude assume.`)
  if (n.disparo) {
    const top = Object.entries(n.classesDisparo).sort((a, b) => b[1] - a[1])[0]
    p.push(`${n.disparo} ${n.disparo === 1 ? 'envio do disparo falhou' : 'envios do disparo falharam'} em ${JANELA_DIAS} dias${top ? ` (mais comum: ${top[0]})` : ''}: corrigir a causa antes de reprocessar pela tela.`)
  }
  if (n.robo) p.push(`${n.robo} ${n.robo === 1 ? 'resposta automática do robô falhou' : 'respostas automáticas do robô falharam'} em ${JANELA_DIAS} dias: conferir a sessão e o provedor.`)
  if (n.filaExpirada) p.push(`${n.filaExpirada} ${n.filaExpirada === 1 ? 'pedido da fila expirou' : 'pedidos da fila expiraram'} em ${JANELA_DIAS} dias sem resposta: a pessoa ficou sem leitura.`)
  if (!p.length) p.push(`Automação em ordem: nenhuma falha em ${JANELA_DIAS} dias e nenhuma sessão com alerta.`)
  return p
}

/** A tecnologia da conta. Igual para o dono e para o agente: não há R$ nem dado pessoal. Só leitura. */
export async function lerTecnologia(usuarioId: string, papel: string, agora = new Date()) {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'A Tecnologia do cérebro é do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const escopo = { usuarioId, papel: 'DONO' as const, semSuspeitos: true }
  const hoje = hojeBrt(agora)
  const atual = { inicio: hojeBrt(new Date(agora.getTime() - (JANELA_DIAS - 1) * DIA)), fim: hoje }
  const anterior = { inicio: hojeBrt(new Date(agora.getTime() - (2 * JANELA_DIAS - 1) * DIA)), fim: hojeBrt(new Date(agora.getTime() - JANELA_DIAS * DIA)) }
  const desde = new Date(agora.getTime() - JANELA_DIAS * DIA)
  const t0 = Date.now()
  const bancoOk = await prisma.$queryRaw`SELECT 1`.then(() => true, () => false)
  const tempoBancoMs = Date.now() - t0
  const [ind, ant, classes, robo, filaAbertas, filaAtrasada, sessoes] = await Promise.all([
    calcular('falhas_automacao', escopo, atual, agora),
    calcular('falhas_automacao', escopo, anterior, agora),
    prisma.disparoMensagem.groupBy({ by: ['erroClasse'], where: { status: 'FALHOU', falhouEm: { gte: desde }, campanha: { usuarioId } }, _count: true }),
    prisma.respostaAutomaticaClaim.groupBy({ by: ['status'], where: { usuarioId, criadoEm: { gte: desde } }, _count: true }),
    prisma.filaPensamento.count({ where: { usuarioId, situacao: { in: ['ABERTA', 'EM_ANDAMENTO'] } } }),
    prisma.filaPensamento.count({ where: { usuarioId, situacao: { in: ['ABERTA', 'EM_ANDAMENTO'] }, prazoEm: { lt: agora } } }),
    prisma.assistenteComercial.findMany({ where: { vendedor: { usuarioId } }, select: { status: true, conectadoEm: true, ultimoEventoEm: true, vendedor: { select: { nome: true } } } }),
  ])
  const d = (ind.detalhe ?? {}) as { disparo: number; robo: number; fila: number }
  const classesDisparo = Object.fromEntries(classes.map(c => [c.erroClasse ?? 'SEM_CLASSE', c._count]))
  const roboPorStatus = Object.fromEntries(robo.map(r => [r.status, r._count]))
  const robosTotal = robo.reduce((s, r) => s + r._count, 0)
  const avaliadas = sessoes.map(s => ({ responsavel: s.vendedor?.nome ?? null, ...avaliarSaudeSessao(s, agora) }))
  const porSaude: Record<string, number> = {}
  for (const s of avaliadas) porSaude[s.saude] = (porSaude[s.saude] ?? 0) + 1
  const comAlerta = avaliadas.filter(s => s.alerta)
  return {
    departamento: { numero: '10', nome: 'Tecnologia, Sistemas e Automação', carta: 'carta-dep-tecnologia', agente: AGENTE_TECNOLOGIA },
    indicador: { metrica: 'falhas_automacao', rotulo: `Falhas de automação (${JANELA_DIAS} dias)`, valor: ind.valor == null ? null : Number(ind.valor), anterior: ant.valor == null ? null : Number(ant.valor), unidade: 'QTD', porFonte: d },
    base: { bancoOk, tempoBancoMs },
    disparo: { falhas: d.disparo ?? 0, porClasse: classesDisparo },
    robo: { respostas: robosTotal, porStatus: roboPorStatus, falhas: d.robo ?? 0, taxaFalhaPct: robosTotal ? Math.round(((roboPorStatus.FALHA ?? 0) / robosTotal) * 1000) / 10 : null },
    fila: { abertas: filaAbertas, atrasadas: filaAtrasada, expiradas: d.fila ?? 0 },
    sessoesWhatsapp: { total: avaliadas.length, porSaude, comAlerta: comAlerta.map(s => ({ responsavel: s.responsavel, saude: s.saude, nivel: s.alerta!.nivel, acaoHumana: s.alerta!.acaoHumana })) },
    integracaoBancos: { medida: false, motivo: LIMITE_BANCOS },
    proximosPassos: proximosPassos({ bancoOk, sessoesCriticas: comAlerta.map(s => s.responsavel ?? 'sem responsável'), filaAtrasada, disparo: d.disparo ?? 0, robo: d.robo ?? 0, filaExpirada: d.fila ?? 0, classesDisparo }),
    janelaDias: JANELA_DIAS,
    medidoEm: agora.toISOString(),
  }
}
