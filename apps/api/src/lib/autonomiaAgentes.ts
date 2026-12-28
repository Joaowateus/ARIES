// Autonomia dos agentes em três faixas (Etapa 1 do pacote do João, ligação de 25/12/2026, repassada pelo Ultron).
//
// LIVRE — o agente faz sem chamar o João: pesquisar, organizar ficha, cruzar número, testar melhoria
//   reversível, responder a fila e vigiar erro.
// CONSENSO — com prova e consenso do Ultron e do Claude: conhecimento novo vira verdade e ramificação nova
//   entra, sempre com teste e reversão pronta. O João só recebe o relatório (e pode reverter).
// JOAO — só dele: gastar dinheiro, preço e condição ao cliente, apagar qualquer coisa, falar em nome dele fora
//   do fluxo aprovado e a palavra final quando os dois divergirem.
//
// A regra é do servidor: ação que não está no catálogo cai na faixa do João (fecha por padrão). Nenhuma rota de
// agente apaga, gasta, manda mensagem ou fala por alguém; o consenso só muda o estado de uma ficha do cérebro,
// sempre com versão, e a reversão volta exatamente ao estado anterior.
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { APROVAVEIS_NO_CEREBRO, ErroCerebro, FONTES } from './cerebroMemoria'
import type { Agente } from './filaPensamento'
import { exigirEstudo } from './cerebroNervos'
import { cartas, ehCarta, norteSugerido } from './cerebroCartas'
import { calcularCompensou, exigirMetricaDeEfeito, metricasDeEfeito, type Calculo } from './cerebroCompensou'

export const FAIXAS = ['LIVRE', 'CONSENSO', 'JOAO'] as const
export type Faixa = (typeof FAIXAS)[number]

export interface AcaoAgente { chave: string; faixa: Faixa; nome: string; explicacao: string }

export const ACOES_AGENTE: AcaoAgente[] = [
  { chave: 'PESQUISAR', faixa: 'LIVRE', nome: 'Pesquisar', explicacao: 'Pesquisar na web e nas fontes do cérebro; o achado entra como ficha.' },
  { chave: 'ORGANIZAR_FICHA', faixa: 'LIVRE', nome: 'Organizar ficha', explicacao: 'Classificar, ligar e propor fichas; a ficha nova entra esperando.' },
  { chave: 'CRUZAR_NUMERO', faixa: 'LIVRE', nome: 'Cruzar número', explicacao: 'Ler e cruzar os números do sistema (sem valor em R$ para a IA).' },
  { chave: 'TESTAR_MELHORIA_REVERSIVEL', faixa: 'LIVRE', nome: 'Testar melhoria reversível', explicacao: 'Rodar teste ou experimento que volta atrás sem perda.' },
  { chave: 'RESPONDER_FILA', faixa: 'LIVRE', nome: 'Responder a fila', explicacao: 'Assumir e responder pedidos da fila de pensamento (a resposta nunca vai a cliente).' },
  { chave: 'VIGIAR_ERRO', faixa: 'LIVRE', nome: 'Vigiar erro', explicacao: 'Ler saúde, logs e divergências e avisar.' },
  { chave: 'TORNAR_VERDADE', faixa: 'CONSENSO', nome: 'Conhecimento novo vira verdade', explicacao: 'Ficha esperando vira aprovada com prova, teste e reversão pronta, e os dois agentes de acordo.' },
  { chave: 'ENTRAR_RAMIFICACAO', faixa: 'CONSENSO', nome: 'Ramificação nova entra', explicacao: 'Proposta de ramificação da metodologia entra com prova, teste e reversão pronta, e os dois agentes de acordo.' },
  { chave: 'GASTAR_DINHEIRO', faixa: 'JOAO', nome: 'Gastar dinheiro', explicacao: 'Qualquer custo novo (API paga, anúncio, serviço).' },
  { chave: 'PRECO_CONDICAO_CLIENTE', faixa: 'JOAO', nome: 'Preço e condição ao cliente', explicacao: 'Preço, desconto, entrada, parcela ou condição dita a cliente.' },
  { chave: 'APAGAR', faixa: 'JOAO', nome: 'Apagar qualquer coisa', explicacao: 'Apagar dado, ficha, função ou registro.' },
  { chave: 'FALAR_EM_NOME_DO_JOAO', faixa: 'JOAO', nome: 'Falar em nome do João', explicacao: 'Mensagem em nome do João fora do fluxo aprovado.' },
  { chave: 'DESEMPATE', faixa: 'JOAO', nome: 'Palavra final', explicacao: 'Quando Ultron e Claude divergem, o João decide.' },
]

const POR_CHAVE = new Map(ACOES_AGENTE.map(a => [a.chave, a]))

/** Faixa de uma ação. O que não está no catálogo é do João (fecha por padrão). */
export function faixaDaAcao(acao: unknown): Faixa {
  return POR_CHAVE.get(String(acao ?? '').trim().toUpperCase())?.faixa ?? 'JOAO'
}

export const ACOES_CONSENSO = ['TORNAR_VERDADE', 'ENTRAR_RAMIFICACAO'] as const
export type AcaoConsenso = (typeof ACOES_CONSENSO)[number]

const MIN = { proposta: 20, prova: 20, teste: 15, reversao: 15, motivo: 10, comoServe: 20 }
const MAX = 4000
const TETO_RODADAS = 2

function texto(v: unknown, campo: keyof typeof MIN, nome: string): string {
  const t = typeof v === 'string' ? v.trim() : ''
  if (t.length < MIN[campo]) throw new ErroCerebro(400, `${nome} é obrigatório (mínimo ${MIN[campo]} letras).`)
  if (t.length > MAX) throw new ErroCerebro(400, `${nome} passa de ${MAX} letras.`)
  if (/R\$\s*\d/.test(t)) throw new ErroCerebro(400, `${nome} não pode ter valor em R$ (P1).`)
  return t
}

export const ehRamificacao = (a: { origemTabela: string; origemId: string }) =>
  a.origemTabela === FONTES.METODOLOGIA.tabela && a.origemId.startsWith('ramo-')

const ESPERANDO = ['RECEBIDA', 'INVESTIGADA']
const outro = (a: Agente): Agente => (a === 'ULTRON' ? 'CLAUDE' : 'ULTRON')
const campoPos = (a: Agente): 'posicaoUltron' | 'posicaoClaude' => (a === 'ULTRON' ? 'posicaoUltron' : 'posicaoClaude')
const campoMot = (a: Agente): 'motivoUltron' | 'motivoClaude' => (a === 'ULTRON' ? 'motivoUltron' : 'motivoClaude')
const nomeAg = (a: Agente) => (a === 'ULTRON' ? 'Ultron' : 'Claude')
const dataBR = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })

/** Um agente propõe. Quem propõe já concorda; o outro precisa registrar a posição. */
export async function proporConsenso(agente: Agente, corpo: Record<string, unknown>) {
  const acaoTxt = String(corpo.acao ?? '').trim().toUpperCase()
  const faixa = faixaDaAcao(acaoTxt)
  if (faixa === 'JOAO') throw new ErroCerebro(403, `"${acaoTxt || 'ação'}" é só do João: não entra por consenso.`)
  if (faixa === 'LIVRE') throw new ErroCerebro(400, `"${acaoTxt}" é livre: não precisa de consenso.`)
  const acao = acaoTxt as AcaoConsenso
  const afirmacaoId = String(corpo.afirmacaoId ?? '').trim()
  const a = await prisma.cerebroAfirmacao.findUnique({ where: { id: afirmacaoId }, select: { id: true, usuarioId: true, origemTabela: true, origemId: true, estado: true } })
  if (!a) throw new ErroCerebro(404, 'Ficha não encontrada')
  if (!APROVAVEIS_NO_CEREBRO.includes(a.origemTabela)) throw new ErroCerebro(409, 'Esta ficha se aprova na origem (base do Assistente, Central ou anotação), não por consenso.')
  if (!ESPERANDO.includes(a.estado)) throw new ErroCerebro(409, 'Só ficha esperando aprovação entra em consenso.')
  if (acao === 'ENTRAR_RAMIFICACAO' && !ehRamificacao(a)) throw new ErroCerebro(400, 'ENTRAR_RAMIFICACAO vale só para proposta de ramificação da metodologia.')
  if (acao === 'TORNAR_VERDADE' && ehRamificacao(a)) throw new ErroCerebro(400, 'Proposta de ramificação entra com ENTRAR_RAMIFICACAO.')
  const aberto = await prisma.cerebroConsenso.findFirst({ where: { afirmacaoId: a.id, estado: { in: ['ABERTO', 'DIVERGENTE'] } }, select: { id: true } })
  if (aberto) throw new ErroCerebro(409, `Já há consenso em aberto para esta ficha (${aberto.id}).`)
  // Etapa 2 — toda melhoria passa pelo norte antes de entrar. A carta de baixo tem como norte a carta de cima
  // (automático); o resto cita a carta que serve e diz como. Departamento é o topo: não tem norte acima.
  let norte: string | null, comoServe: string | null
  if (ehCarta(a.origemId)) {
    norte = cartas().find(c => c.chave === a.origemId)?.acima ?? null
    comoServe = norte ? (typeof corpo.comoServe === 'string' && corpo.comoServe.trim() ? texto(corpo.comoServe, 'comoServe', 'O "como serve"') : 'A carta de baixo segue a missão, a visão e os valores da carta de cima.') : null
  } else {
    norte = typeof corpo.norte === 'string' ? corpo.norte.trim() : ''
    if (!norte) throw new ErroCerebro(400, `Toda melhoria passa pelo norte: diga a carta que ela serve (norte). Sugestão para esta ficha: ${norteSugerido(a.origemTabela, a.origemId)}.`)
    comoServe = texto(corpo.comoServe, 'comoServe', 'O "como serve" (como a melhoria serve a carta)')
  }
  if (norte) await exigirNorteVerdade(a.usuarioId, norte)
  // Etapa 5: a métrica que vai dizer se a melhoria compensou (opcional na proposta; sem ela, a reversão pede uma).
  const metricaEfeito = typeof corpo.metricaEfeito === 'string' && corpo.metricaEfeito.trim() ? exigirMetricaDeEfeito(corpo.metricaEfeito).chave : null
  // Etapa 6: o estudo no cérebro antes de propor (opcional; do mesmo agente, da mesma conta, até 14 dias).
  const consultaId = await exigirEstudo(corpo.consultaId, agente, a.usuarioId)
  const c = await prisma.cerebroConsenso.create({
    data: {
      usuarioId: a.usuarioId, acao, afirmacaoId: a.id, propostoPor: agente, norte, comoServe, metricaEfeito, consultaId,
      proposta: texto(corpo.proposta, 'proposta', 'A proposta'), prova: texto(corpo.prova, 'prova', 'A prova'),
      teste: texto(corpo.teste, 'teste', 'O teste'), reversao: texto(corpo.reversao, 'reversao', 'A reversão'),
      [campoPos(agente)]: 'CONCORDA', [campoMot(agente)]: 'Proposto por este agente.',
    },
  })
  return vistaConsenso(c)
}

/** O norte tem que ser uma carta da conta que já é verdade (aprovada pelo João ou por consenso). */
export async function exigirNorteVerdade(usuarioId: string, norte: string, tx: Pick<typeof prisma, 'cerebroAfirmacao'> = prisma) {
  if (!ehCarta(norte)) throw new ErroCerebro(400, `Norte "${norte}" não é carta (carta-dep-…, carta-ramo-… ou carta-agente-…).`)
  const c = await tx.cerebroAfirmacao.findFirst({ where: { usuarioId, origemTabela: FONTES.CARTAS.tabela, origemId: norte }, select: { estado: true } })
  if (!c) throw new ErroCerebro(400, `A carta "${norte}" não existe nesta conta.`)
  if (!['APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO'].includes(c.estado)) throw new ErroCerebro(409, `O norte (${norte}) ainda não é verdade: a carta entra primeiro, pelo OK do João ou por consenso.`)
}

/** Posição dos agentes. Teto de 2 rodadas:
 *  1ª rodada: quem propôs já concorda; o outro CONCORDA (aplica) ou DIVERGE (abre a 2ª rodada).
 *  2ª rodada: quem propôs responde à objeção — CONCORDA reafirma (pode trazer prova/teste/reversão novos) e o outro
 *  vota de novo; DIVERGE aceita a objeção e retira a proposta. Na 2ª rodada, se o outro ainda DIVERGE, trava e o
 *  João decide (palavra final). */
export async function registrarPosicao(agente: Agente, id: string, corpo: Record<string, unknown>, agora = new Date()) {
  const c = await prisma.cerebroConsenso.findUnique({ where: { id } })
  if (!c) throw new ErroCerebro(404, 'Consenso não encontrado')
  if (c.estado !== 'ABERTO') throw new ErroCerebro(409, c.estado === 'DIVERGENTE' ? 'Divergência registrada: a palavra final é do João.' : `Consenso ${c.estado.toLowerCase()}.`)
  const pos = String(corpo.posicao ?? '').trim().toUpperCase()
  if (pos !== 'CONCORDA' && pos !== 'DIVERGE') throw new ErroCerebro(400, 'posicao deve ser CONCORDA ou DIVERGE')
  const motivo = texto(corpo.motivo, 'motivo', 'O motivo')
  const autor = c.propostoPor as Agente
  const minha = c[campoPos(agente)]
  if (minha) throw new ErroCerebro(409, `${nomeAg(agente)} já registrou posição nesta rodada: falta a do ${nomeAg(outro(agente))}.`)
  const dados: Record<string, unknown> = { [campoPos(agente)]: pos, [campoMot(agente)]: motivo }
  if (agente === autor) {
    // Só chega aqui na 2ª rodada (a posição do autor foi zerada pela objeção).
    if (pos === 'DIVERGE') return vistaConsenso(await prisma.cerebroConsenso.update({ where: { id: c.id }, data: { ...dados, estado: 'REJEITADO', decididoPor: 'CONSENSO' } }))
    for (const k of ['prova', 'teste', 'reversao'] as const) if (corpo[k] !== undefined) dados[k] = texto(corpo[k], k, k === 'prova' ? 'A prova' : k === 'teste' ? 'O teste' : 'A reversão')
    dados[campoPos(outro(agente))] = null
    return vistaConsenso(await prisma.cerebroConsenso.update({ where: { id: c.id }, data: dados }))
  }
  if (pos === 'CONCORDA') return aplicar(c.id, dados, 'CONSENSO', agora)
  if (c.rodadas >= TETO_RODADAS) dados.estado = 'DIVERGENTE'
  else { dados.rodadas = c.rodadas + 1; dados[campoPos(autor)] = null }
  return vistaConsenso(await prisma.cerebroConsenso.update({ where: { id: c.id }, data: dados }))
}

async function aplicar(id: string, extra: Record<string, unknown>, por: 'CONSENSO' | 'JOAO', agora: Date) {
  return prisma.$transaction(async tx => {
    const c = (await tx.cerebroConsenso.findUnique({ where: { id } }))!
    const a = await tx.cerebroAfirmacao.findUnique({ where: { id: c.afirmacaoId } })
    if (!a || !ESPERANDO.includes(a.estado)) throw new ErroCerebro(409, 'A ficha não está mais esperando aprovação.')
    // O norte pode ter sido revertido enquanto os agentes conversavam; o desempate do João passa por cima (palavra final).
    if (por === 'CONSENSO' && c.norte) await exigirNorteVerdade(a.usuarioId, c.norte, tx)
    const versao = a.versao + 1
    // O desempate é só do dono; a sessão guarda o código da conta (EQUIPE), não o nome: o registro diz João.
    const quem = por === 'CONSENSO' ? 'Consenso Ultron + Claude' : 'João (desempate)'
    const motivo = `${c.acao === 'ENTRAR_RAMIFICACAO' ? 'Ramificação entrou' : 'Virou verdade'} por ${quem} em ${dataBR(agora)}${c.norte ? ` servindo ${c.norte}` : ''}. Prova: ${c.prova.slice(0, 300)}`
    await tx.cerebroAfirmacao.update({ where: { id: a.id }, data: { estado: 'APROVADA', confianca: 0.6, confiancaMotivo: `${motivo.slice(0, 480)}; ainda sem teste no contexto da loja.`, aprovadoPor: quem, aprovadoEm: agora, versao } })
    await tx.cerebroAfirmacaoVersao.create({ data: { afirmacaoId: a.id, usuarioId: a.usuarioId, versao, enunciado: a.enunciado, explicacao: a.explicacao, tipo: a.tipo, estado: 'APROVADA', confianca: 0.6, motivo: `${motivo.slice(0, 480)} (consenso ${c.id})` } })
    return vistaConsenso(await tx.cerebroConsenso.update({ where: { id }, data: { ...extra, estado: 'APLICADO', estadoAnterior: a.estado, decididoPor: por, aplicadoEm: agora } }))
  })
}

/** Reverter: volta a ficha exatamente ao estado anterior, com versão. O João pode sempre; os agentes, com motivo. */
/**
 * Reversão de um consenso aplicado (Etapa 5): só com cálculo de que valeu a pena.
 * - Agente: precisa da métrica de efeito (a declarada na proposta ou uma no corpo) e de um cálculo antes × depois
 *   que diga que NÃO compensou (piorou ou ficou igual). Se compensou, se é cedo ou se falta número: 409, só o João.
 * - Dono (João): palavra final, reverte sempre; se houver métrica, o cálculo fica registrado junto.
 */
export async function reverterConsenso(id: string, quem: { tipo: 'AGENTE' | 'DONO'; nome: string }, usuarioId: string | null, corpo: { motivo?: unknown; metrica?: unknown }, agora = new Date()) {
  const motivo = texto(corpo.motivo, 'motivo', 'O motivo da reversão')
  const atual = await prisma.cerebroConsenso.findUnique({ where: { id } })
  if (!atual || (usuarioId && atual.usuarioId !== usuarioId)) throw new ErroCerebro(404, 'Consenso não encontrado')
  if (atual.estado !== 'APLICADO') throw new ErroCerebro(409, 'Só o que foi aplicado pode ser revertido.')
  const metrica = (typeof corpo.metrica === 'string' && corpo.metrica.trim()) ? corpo.metrica.trim() : atual.metricaEfeito
  let calculo: Calculo | null = null
  if (quem.tipo === 'AGENTE') {
    if (atual.metricaEfeito && typeof corpo.metrica === 'string' && corpo.metrica.trim() && corpo.metrica.trim() !== atual.metricaEfeito) {
      throw new ErroCerebro(409, `A métrica de efeito declarada na proposta é ${atual.metricaEfeito}: o agente não troca de métrica para reverter. Outra métrica, só o João.`)
    }
    if (!metrica) throw new ErroCerebro(400, 'Reversão só com cálculo: diga a métrica de efeito (metrica) para comparar antes × depois.')
    calculo = await calcularCompensou(atual.usuarioId, metrica, atual.aplicadoEm ?? atual.atualizadoEm, agora)
    if (!calculo.agentePodeReverter) throw new ErroCerebro(409, calculo.explicacao)
  } else if (metrica) {
    calculo = await calcularCompensou(atual.usuarioId, metrica, atual.aplicadoEm ?? atual.atualizadoEm, agora)
  }
  return prisma.$transaction(async tx => {
    const c = await tx.cerebroConsenso.findUnique({ where: { id } })
    if (!c || c.estado !== 'APLICADO') throw new ErroCerebro(409, 'Só o que foi aplicado pode ser revertido.')
    const a = (await tx.cerebroAfirmacao.findUnique({ where: { id: c.afirmacaoId } }))!
    const versao = a.versao + 1, estado = c.estadoAnterior ?? 'RECEBIDA'
    const nota = `${motivo}${calculo ? ` · Cálculo: ${calculo.explicacao}` : ''}`
    await tx.cerebroAfirmacao.update({ where: { id: a.id }, data: { estado, confianca: 0.4, confiancaMotivo: `Revertida por ${quem.nome} em ${dataBR(agora)}: ${nota.slice(0, 300)}`, aprovadoPor: null, aprovadoEm: null, versao } })
    await tx.cerebroAfirmacaoVersao.create({ data: { afirmacaoId: a.id, usuarioId: a.usuarioId, versao, enunciado: a.enunciado, explicacao: a.explicacao, tipo: a.tipo, estado, confianca: 0.4, motivo: `Reversão do consenso ${c.id} por ${quem.nome}: ${nota.slice(0, 600)}` } })
    return vistaConsenso(await tx.cerebroConsenso.update({ where: { id }, data: { estado: 'REVERTIDO', revertidoEm: agora, revertidoPor: quem.nome, motivoReversao: motivo, relatorioLidoEm: null, calculoReversao: calculo ? (calculo as unknown as Prisma.InputJsonValue) : Prisma.DbNull } }))
  })
}

/** Para os agentes: o cálculo antes × depois de um consenso aplicado, sem reverter (cruzar número é livre). */
export async function previaCompensou(id: string, metrica: unknown, agora = new Date()) {
  const c = await prisma.cerebroConsenso.findUnique({ where: { id } })
  if (!c) throw new ErroCerebro(404, 'Consenso não encontrado')
  if (!c.aplicadoEm) throw new ErroCerebro(409, 'Este consenso não foi aplicado: não há antes × depois.')
  const m = (typeof metrica === 'string' && metrica.trim()) ? metrica.trim() : c.metricaEfeito
  if (!m) throw new ErroCerebro(400, 'Diga a métrica de efeito (metrica).')
  return calcularCompensou(c.usuarioId, m, c.aplicadoEm, agora)
}

/** Palavra final do João numa divergência. */
export async function desempatar(usuarioId: string, papel: string, _pessoa: string, id: string, decisao: unknown, motivo?: unknown, agora = new Date()) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'A palavra final é do dono.')
  const c = await prisma.cerebroConsenso.findFirst({ where: { id, usuarioId } })
  if (!c) throw new ErroCerebro(404, 'Consenso não encontrado')
  if (c.estado !== 'DIVERGENTE' && c.estado !== 'ABERTO') throw new ErroCerebro(409, `Consenso ${c.estado.toLowerCase()}.`)
  const d = String(decisao ?? '').toUpperCase()
  const nota = typeof motivo === 'string' && motivo.trim() ? motivo.trim().slice(0, 1000) : null
  if (d === 'APROVAR') return aplicar(c.id, { decisaoJoao: nota ?? 'Aprovado pelo João.', relatorioLidoEm: agora }, 'JOAO', agora)
  if (d === 'REJEITAR') return vistaConsenso(await prisma.cerebroConsenso.update({ where: { id: c.id }, data: { estado: 'REJEITADO', decididoPor: 'JOAO', decisaoJoao: nota ?? 'Rejeitado pelo João.', relatorioLidoEm: agora } }))
  throw new ErroCerebro(400, 'decisao deve ser APROVAR ou REJEITAR')
}

/** Reversões do dono gravadas antes de 25/12 traziam o código da sessão ("EQUIPE (dono)"): na leitura, é o João. O dado gravado não muda. */
export const quemReverteu = (r: string | null) => (r && /\(dono\)$/.test(r) ? 'João' : r)

type LinhaConsenso = Awaited<ReturnType<typeof prisma.cerebroConsenso.findUnique>> & {}
export function vistaConsenso(c: LinhaConsenso) {
  const { usuarioId: _u, ...resto } = c
  const falta = c.estado === 'ABERTO' ? ([['ULTRON', c.posicaoUltron], ['CLAUDE', c.posicaoClaude]] as const).filter(([, p]) => !p).map(([a]) => a) : []
  const carta = c.norte ? cartas().find(x => x.chave === c.norte) : null
  return { ...resto, revertidoPor: quemReverteu(c.revertidoPor), faixa: faixaDaAcao(c.acao), faltaPosicaoDe: falta, norteNome: carta?.nome ?? c.norte ?? null }
}

/** Para os agentes (chave de serviço): consensos em aberto de todas as contas, com a ficha. */
export async function consensosAbertos(limite = 30) {
  const itens = await prisma.cerebroConsenso.findMany({ where: { estado: 'ABERTO' }, orderBy: { criadoEm: 'asc' }, take: Math.max(1, Math.min(100, limite)) })
  const fichas = new Map((await prisma.cerebroAfirmacao.findMany({ where: { id: { in: itens.map(i => i.afirmacaoId) } }, select: { id: true, enunciado: true, explicacao: true, estado: true, origemTabela: true, origemId: true } })).map(f => [f.id, f]))
  return itens.map(c => ({ ...vistaConsenso(c), ficha: fichas.get(c.afirmacaoId) ?? null }))
}

/** O relatório do João: o que os agentes fizeram por consenso, o que divergiu e o que foi revertido. */
export async function relatorioAutonomia(usuarioId: string, papel: string) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'O relatório dos agentes é do dono.')
  const itens = await prisma.cerebroConsenso.findMany({ where: { usuarioId }, orderBy: { atualizadoEm: 'desc' }, take: 200 })
  const fichas = new Map((await prisma.cerebroAfirmacao.findMany({ where: { usuarioId, id: { in: itens.map(i => i.afirmacaoId) } }, select: { id: true, enunciado: true, estado: true } })).map(f => [f.id, f]))
  const vistos = itens.map(c => ({ ...vistaConsenso(c), ficha: fichas.get(c.afirmacaoId) ?? null }))
  const conta = (e: string) => itens.filter(i => i.estado === e).length
  return {
    faixas: FAIXAS.map(f => ({ faixa: f, acoes: ACOES_AGENTE.filter(a => a.faixa === f) })),
    // Etapa 5: métricas que o João pode usar para registrar o cálculo de uma reversão.
    metricasEfeito: metricasDeEfeito(),
    resumo: { aplicados: conta('APLICADO'), divergentes: conta('DIVERGENTE'), abertos: conta('ABERTO'), revertidos: conta('REVERTIDO'), rejeitados: conta('REJEITADO'), naoLidos: itens.filter(i => !i.relatorioLidoEm && ['APLICADO', 'REVERTIDO'].includes(i.estado)).length },
    itens: vistos,
  }
}

export async function marcarRelatorioLido(usuarioId: string, papel: string, agora = new Date()) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'O relatório dos agentes é do dono.')
  const r = await prisma.cerebroConsenso.updateMany({ where: { usuarioId, relatorioLidoEm: null, estado: { in: ['APLICADO', 'REVERTIDO'] } }, data: { relatorioLidoEm: agora } })
  return { marcados: r.count }
}
