// Segundo Cérebro · o cérebro estuda a metodologia USE contra os números que o próprio sistema já tem.
//
// Ordem do João (24/12/2026): "a base vai ser a metodologia e o cérebro vai pegar as informações que ele já tem e
// procurar oportunidades de melhoria". O estudo é uma LEITURA: não muda regra, não liga agente, não manda nada a
// ninguém. O raciocínio comentado vai pela fila de pensamento (sem API paga) e volta conferido (P1).
//
// O que ele faz:
//   1. Para cada motor do Blueprint: as métricas do dicionário que já o medem, os alertas que a Inteligência
//      registrou no mês e o que ainda falta medir.
//   2. Aplica a ordem do gargalo (para no primeiro problema). Pergunta sem medida é declarada como tal: o cérebro
//      não chuta, e a falta de medida vira oportunidade (princípio 4).
//   3. Lista as oportunidades pelos cinco princípios da USE, cada uma com o motor e a medida de prova.
import { prisma } from './prisma'
import { FICHAS_PADRAO } from './metricas'
import { conferirNumeros } from './conferenciaNumeros'
import { ErroFila, pedidoEmAberto, pedirPensamento, ultimaRespondida } from './filaPensamento'
import { ErroCerebro, FONTES } from './cerebroMemoria'
import { FALTANDO_USE, MOTORES, NOME_DEPARTAMENTO_USE, ORDEM_GARGALO, type ChaveGargalo, type ChaveMotor, type Motor } from './cerebroMetodologia'

export type SituacaoPergunta = 'OK' | 'PROBLEMA' | 'SEM_MEDIDA'
export interface Alerta { chave: string; severidade: string; problema: string }
export interface Oportunidade {
  principio: 1 | 2 | 3 | 4 | 5
  tipo: 'GARGALO' | 'TESTE' | 'FERRAMENTA' | 'APROVACAO' | 'CUIDADO'
  motor: ChaveMotor | null
  texto: string
  prova: string
}

const SEVERIDADE_PESO: Record<string, number> = { CRITICO: 0, ALTO: 1, MODERADO: 2, MONITORAMENTO: 3 }
const PERGUNTA_ALERTAS: Partial<Record<ChaveGargalo, readonly string[]>> = {
  capacidade: ['sem-abordar', 'sem_abordar', 'tempo_abordagem', 'abordagem:', 'whats-esperando', 'whats_esperando'],
  processo: ['ritmo-vendas', 'sem-vendas', 'conv-', 'conv:'],
  demanda: ['volume-leads', 'leads_mes'],
}
const comeca = (chave: string, prefixos: readonly string[]) => prefixos.some(p => chave === p || chave.startsWith(p))
export const mesDe = (agora: Date) => new Date(agora.getTime() - 3 * 3_600_000).toISOString().slice(0, 7)
export const origemEstudo = (mes: string) => `cerebro:metodologia:${mes}`

/** Motor de cada alerta (pelo prefixo da chave). */
export function motorDoAlerta(chave: string): ChaveMotor | null {
  return MOTORES.find(m => comeca(chave, m.diagnosticos))?.chave ?? null
}

/** Ordem do gargalo com o que o sistema mede. Puro: recebe as medidas, devolve as respostas e o gargalo. */
export function aplicarOrdemGargalo(entrada: { divergencias: number | null; alertas: Alerta[]; inteligenciaRodou: boolean }) {
  const ativos = entrada.alertas.filter(a => a.severidade !== 'MONITORAMENTO')
  const respostas = ORDEM_GARGALO.map(q => {
    let situacao: SituacaoPergunta, evidencia: string
    if (q.chave === 'dados') {
      if (entrada.divergencias === null) { situacao = 'SEM_MEDIDA'; evidencia = 'A conferência dos números não rodou.' }
      else if (entrada.divergencias > 0) { situacao = 'PROBLEMA'; evidencia = `A conferência do mês achou ${entrada.divergencias} número(s) diferentes entre telas.` }
      else { situacao = 'OK'; evidencia = 'A conferência do mês não achou número diferente entre as telas.' }
    } else if (q.chave === 'dinheiro') {
      situacao = 'SEM_MEDIDA'; evidencia = 'O sistema ainda não calcula a contribuição por venda (motor 03).'
    } else if (q.chave === 'entrega') {
      situacao = 'SEM_MEDIDA'; evidencia = 'O sistema ainda não mede entrega no prazo sem pendência (motor 07).'
    } else {
      const prefixos = PERGUNTA_ALERTAS[q.chave] ?? []
      const achados = ativos.filter(a => comeca(a.chave, prefixos))
      if (!entrada.inteligenciaRodou) { situacao = 'SEM_MEDIDA'; evidencia = 'A Inteligência não registrou diagnóstico neste mês.' }
      else if (achados.length) { situacao = 'PROBLEMA'; evidencia = achados.map(a => a.problema).slice(0, 3).join(' · ') }
      else { situacao = 'OK'; evidencia = 'Nenhum alerta da Inteligência neste mês.' }
    }
    return { chave: q.chave, pergunta: q.pergunta, porque: q.porque, motor: q.motor, situacao, evidencia }
  })
  const gargalo = respostas.find(r => r.situacao !== 'OK') ?? null
  const primeiroProblema = respostas.find(r => r.situacao === 'PROBLEMA') ?? null
  return { respostas, gargalo, primeiroProblema }
}

/** Monta o estudo (só leitura). */
export async function montarEstudo(usuarioId: string, agora = new Date()) {
  const mes = mesDe(agora)
  const dicionario = new Map(FICHAS_PADRAO.map(f => [f.chave, f]))
  const [diags, conferencia, fichas, pendentesBiblioteca, agentes, experimentos] = await Promise.all([
    prisma.intelDiagnostico.findMany({ where: { usuarioId, periodo: mes }, select: { chave: true, severidade: true, problema: true, status: true } }),
    conferirNumeros(usuarioId, agora).catch(() => null),
    prisma.cerebroAfirmacao.findMany({ where: { usuarioId, origemTabela: FONTES.METODOLOGIA.tabela }, select: { id: true, origemId: true, enunciado: true, estado: true, tipo: true } }),
    prisma.cerebroAfirmacao.count({ where: { usuarioId, origemTabela: FONTES.EXTERNO.tabela, estado: { in: ['RECEBIDA', 'INVESTIGADA'] } } }),
    prisma.cerebroAgente.findMany({ where: { usuarioId }, select: { chave: true, nome: true, autonomia: true } }),
    prisma.cerebroExperimento.findMany({ where: { usuarioId, estado: 'CONCLUIDO' }, select: { agenteChave: true } }),
  ])
  const alertas: Alerta[] = diags.filter(d => d.status === 'ATIVO')
    .map(d => ({ chave: d.chave, severidade: d.severidade, problema: d.problema }))
    .sort((a, b) => (SEVERIDADE_PESO[a.severidade] ?? 9) - (SEVERIDADE_PESO[b.severidade] ?? 9))
  const ordem = aplicarOrdemGargalo({ divergencias: conferencia ? conferencia.divergencias : null, alertas, inteligenciaRodou: diags.length > 0 })
  const ficha = new Map(fichas.map(f => [f.origemId, f]))

  const motores = MOTORES.map((m: Motor) => {
    const metricas = m.metricas.map(chave => {
      const f = dicionario.get(chave)
      return { chave, nome: f?.nome ?? chave, existe: !!f, definida: !!f && !f.naoDefinido, formula: f?.formula ?? null }
    })
    const ramo = ficha.get(`ramo-${m.chave}`)
    return {
      chave: m.chave, numero: m.numero, nome: m.nome, pergunta: m.pergunta, metricaPrincipal: m.metricaPrincipal,
      dono: m.dono.map(d => NOME_DEPARTAMENTO_USE[d]), agente: m.agente,
      metricas, medidas: metricas.filter(x => x.definida).length,
      alertas: alertas.filter(a => motorDoAlerta(a.chave) === m.chave),
      faltaMedir: [...m.faltaMedir],
      ramificacao: ramo ? { id: ramo.id, estado: ramo.estado, enunciado: ramo.enunciado } : null,
    }
  })

  // ---------- Oportunidades pelos cinco princípios ----------
  const oportunidades: Oportunidade[] = []
  if (ordem.gargalo) {
    oportunidades.push({
      principio: ordem.gargalo.situacao === 'SEM_MEDIDA' ? 4 : 2, tipo: 'GARGALO', motor: (ordem.gargalo.motor as ChaveMotor | null),
      texto: ordem.gargalo.situacao === 'SEM_MEDIDA'
        ? `O diagnóstico para em "${ordem.gargalo.pergunta}": sem essa medida o cérebro não consegue dizer se o gargalo está ali. ${ordem.gargalo.evidencia}`
        : `Gargalo de agora: "${ordem.gargalo.pergunta}" ${ordem.gargalo.evidencia}`,
      prova: ordem.gargalo.situacao === 'SEM_MEDIDA' ? 'Medida criada e aparecendo igual em todas as telas.' : 'A pergunta volta a responder OK no estudo do mês seguinte.',
    })
  }
  for (const m of motores) {
    for (const a of m.alertas.filter(x => x.severidade === 'CRITICO' || x.severidade === 'ALTO')) {
      oportunidades.push({ principio: 2, tipo: 'TESTE', motor: m.chave, texto: `Motor ${m.numero} · ${m.nome}: ${a.problema} Transformar em teste com hipótese, métrica, prazo e critério de parada.`, prova: m.metricaPrincipal })
    }
  }
  for (const m of motores) for (const x of m.faltaMedir) {
    oportunidades.push({ principio: 4, tipo: 'FERRAMENTA', motor: m.chave, texto: `Criar a medida do motor ${m.numero} · ${m.nome}: ${x}.`, prova: 'Fórmula, período, população e fonte escritas no dicionário de métricas.' })
  }
  for (const f of FICHAS_PADRAO.filter(f => f.naoDefinido)) {
    oportunidades.push({ principio: 4, tipo: 'FERRAMENTA', motor: null, texto: `"${f.nome}" está no dicionário sem fonte no sistema: ${f.naoDefinido}`, prova: 'A métrica passa a ter fonte e deixa de mostrar o aviso.' })
  }
  const metodologiaPendente = fichas.filter(f => f.estado === 'RECEBIDA' || f.estado === 'INVESTIGADA').length
  if (metodologiaPendente || pendentesBiblioteca) {
    oportunidades.push({ principio: 1, tipo: 'APROVACAO', motor: null, texto: `${metodologiaPendente} ficha(s) da metodologia e ${pendentesBiblioteca} da biblioteca de referências esperam o João aprovar ou rejeitar. Sem isso a metodologia não tem justificativa aprovada.`, prova: 'Fichas aprovadas ou arquivadas com motivo no painel do centro.' })
  }
  const comExperimento = new Set(experimentos.map(e => e.agenteChave))
  for (const a of agentes.filter(a => a.autonomia >= 2 && !comExperimento.has(a.chave))) {
    oportunidades.push({ principio: 3, tipo: 'CUIDADO', motor: null, texto: `O agente ${a.nome} tem autonomia ${a.autonomia} sem nenhum experimento concluído: medir antes de automatizar mais.`, prova: 'Um experimento concluído com antes e depois.' })
  }
  oportunidades.push({ principio: 5, tipo: 'CUIDADO', motor: null, texto: 'A validação só acontece na MM Negócios. A arquitetura não pode ser chamada de universal antes de rodar numa segunda empresa de estrutura diferente (Fase 8, adiada pelo João).', prova: 'Mesmos motores e medidas funcionando numa segunda empresa.' })

  const ramificacoes = motores.map(m => m.ramificacao).filter(Boolean)
  return {
    mes, faltando: FALTANDO_USE,
    fichas: { total: fichas.length, porEstado: fichas.reduce<Record<string, number>>((acc, f) => ({ ...acc, [f.estado]: (acc[f.estado] ?? 0) + 1 }), {}) },
    conferencia: conferencia ? { divergencias: conferencia.divergencias } : null,
    inteligenciaRodou: diags.length > 0,
    ordem, motores, oportunidades,
    ramificacoes: { total: ramificacoes.length, aprovadas: ramificacoes.filter(r => r!.estado === 'APROVADA').length },
  }
}
export type EstudoUse = Awaited<ReturnType<typeof montarEstudo>>

/** O que vai no pacote da fila: o estudo sem ids, com a instrução de não inventar. */
export function pacoteDoEstudo(e: EstudoUse) {
  return {
    metodologia: 'USE (Universal Sales Engine) do João: nove motores do Blueprint Mestre v1, ordem do gargalo e cinco princípios. Seções 1 a 8 não recebidas.',
    mes: e.mes,
    gargalo: e.ordem.respostas.map(r => ({ pergunta: r.pergunta, situacao: r.situacao, evidencia: r.evidencia })),
    motores: e.motores.map(m => ({ motor: `${m.numero} ${m.nome}`, pergunta: m.pergunta, medidas: m.metricas.filter(x => x.definida).map(x => x.nome), alertas: m.alertas.map(a => `${a.severidade}: ${a.problema}`), faltaMedir: m.faltaMedir })),
    oportunidades: e.oportunidades.map(o => `Princípio ${o.principio} · ${o.texto}`),
    faltando: e.faltando.map(f => f.item),
    instrucao: 'Comente o estudo para o João em até 6 parágrafos curtos. Use só os números deste pacote. Escolha no máximo 3 oportunidades e escreva cada uma como hipótese: "se mudarmos X, a medida Y deve melhorar até a data D". Não invente o que falta (seções 1 a 8 e a estrutura original). Nada vai para cliente.',
  }
}

export async function lerMetodologia(usuarioId: string, papel: string, agora = new Date()) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono vê o estudo da metodologia.')
  const estudo = await montarEstudo(usuarioId, agora)
  const origem = origemEstudo(estudo.mes)
  const [comentado, pedido] = await Promise.all([ultimaRespondida(usuarioId, origem, agora), pedidoEmAberto(usuarioId, origem, agora)])
  return { ...estudo, comentado, pedido }
}

/** Manda o estudo do mês para a fila de pensamento (Ultron ou Claude respondem; a resposta é conferida). */
export async function pensarMetodologia(usuarioId: string, papel: string, pessoa: string, agora = new Date()) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono pede o estudo da metodologia.')
  const estudo = await montarEstudo(usuarioId, agora)
  try {
    return await pedirPensamento({
      usuarioId, pedidoPor: pessoa, papel, tipo: 'LEITURA', origem: origemEstudo(estudo.mes),
      pedido: `Estudar a metodologia USE contra os números da loja de ${estudo.mes.split('-').reverse().join('/')} e apontar oportunidades de melhoria`,
      fatos: pacoteDoEstudo(estudo),
    }, agora)
  } catch (e) {
    if (e instanceof ErroFila) throw new ErroCerebro(e.status, e.message)
    throw e
  }
}
