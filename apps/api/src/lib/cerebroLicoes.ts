// Sistemas nervosos do cérebro · aprender e retroalimentar (Etapa 6 do pacote de 25/12/2026).
//
// O cérebro aprende com o resultado real do que os agentes fizeram, sem ninguém escrever a lição à mão:
//   - melhoria aplicada com métrica de efeito: aos 30 dias o servidor mede sozinho o antes × depois (janelas fixas de
//     30 dias, a mesma conta da reversão) e guarda o cálculo; o número fica parado e vira lição;
//   - melhoria revertida com cálculo: a lição diz o que piorou ou não mexeu (não repetir);
//   - questionamento fechado: o acordo, onde o número não fecha ou o que o João decidiu;
//   - micrometa que não fecha: a conta que não fechou.
// Toda lição entra RECEBIDA (esperando o OK do João ou o consenso Ultron + Claude), só para o dono (P1/P7: sem R$, sem
// dado de cliente, e o agente só recebe o que já foi aprovado). Nada é apagado: a lição aponta para a origem.
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { logger } from './logger'
import { cartas } from './cerebroCartas'
import { calcularCompensou, metricasDeEfeito, type Calculo } from './cerebroCompensou'
import { mascararSensivel } from './mascarar'
import type { DadosAfirmacao, TipoAfirmacao } from './cerebroMemoria'

export const DIAS_PARA_MEDIR = 30
const DIA = 86_400_000
/** Quantas medições por sincronia (cada uma são duas contas da métrica). O resto fica para a próxima. */
const MEDICOES_POR_VEZ = 10
export const ORIGEM_LICOES = 'cerebro_licoes'

const nomeCarta = (chave: string | null) => (chave ? cartas().find(c => c.chave === chave) : undefined)
const curto = (nome: string | undefined) => (nome ?? '').replace(/^Departamento /, '')
const limpo = (t: string | null | undefined, n = 400) => mascararSensivel(String(t ?? '').replace(/\s+/g, ' ').trim()).slice(0, n)
// O nome da ficha é texto do próprio cérebro: só corta (com reticências); a máscara vale na entrega ao agente.
const aspas = (t: string) => { const x = t.replace(/\s+/g, ' ').trim(); return `“${x.length > 120 ? `${x.slice(0, 119).trimEnd()}…` : x}”` }

/** Mede o efeito das melhorias aplicadas há 30 dias ou mais que ainda não foram medidas. Guarda o cálculo (fixo). */
export async function medirEfeitos(usuarioId: string, agora = new Date()): Promise<number> {
  const pendentes = await prisma.cerebroConsenso.findMany({
    where: { usuarioId, estado: 'APLICADO', metricaEfeito: { not: null }, efeitoMedidoEm: null, aplicadoEm: { lte: new Date(agora.getTime() - (DIAS_PARA_MEDIR - 1) * DIA) } },
    select: { id: true, metricaEfeito: true, aplicadoEm: true }, orderBy: { aplicadoEm: 'asc' }, take: MEDICOES_POR_VEZ,
  })
  let medidas = 0
  for (const c of pendentes) {
    try {
      const calc = await calcularCompensou(usuarioId, c.metricaEfeito, c.aplicadoEm!, agora)
      if (calc.resultado === 'CEDO') continue
      await prisma.cerebroConsenso.update({ where: { id: c.id }, data: { calculoEfeito: calc as unknown as Prisma.InputJsonValue, efeitoMedidoEm: agora } })
      medidas++
    } catch (e) {
      logger.warn({ err: e, consensoId: c.id }, 'cérebro: falha ao medir o efeito da melhoria')
    }
  }
  return medidas
}

interface Licao { origemId: string; enunciado: string; explicacao: string; tipo: TipoAfirmacao; nucleo: string | null; palavras: string[] }

/** Texto da lição de uma melhoria a partir do cálculo (puro; testado). */
export function licaoDoCalculo(ficha: string, calc: Calculo, revertida: { por: string; motivo: string } | null): { enunciado: string; chave: string } | null {
  const f = aspas(ficha)
  const num = calc.explicacao.replace(/^[^:]+:\s*/, '').replace(/\.\s*(O agente|Sem cálculo).*$/, '')
  if (revertida) {
    if (calc.resultado === 'PIOROU') return { chave: 'nao-repetir', enunciado: `Não repetir: ${f} piorou ${calc.nome.toLowerCase()} e foi revertida por ${revertida.por}. ${num}.` }
    if (calc.resultado === 'EMPATE') return { chave: 'sem-efeito', enunciado: `Sem efeito: ${f} não mexeu ${calc.nome.toLowerCase()} e foi revertida por ${revertida.por}. ${num}.` }
    if (calc.resultado === 'COMPENSOU') return { chave: 'compensou-revertida', enunciado: `Compensou no número, mas o João reverteu ${f}: ${limpo(revertida.motivo, 160)}. ${num}.` }
    return null
  }
  if (calc.resultado === 'COMPENSOU') return { chave: 'funcionou', enunciado: `Funcionou: ${f} melhorou ${calc.nome.toLowerCase()} em 30 dias. ${num}.` }
  if (calc.resultado === 'PIOROU') return { chave: 'piorou-aplicada', enunciado: `Atenção: ${f} piorou ${calc.nome.toLowerCase()} em 30 dias e segue aplicada; o agente pode reverter com o cálculo. ${num}.` }
  if (calc.resultado === 'EMPATE') return { chave: 'sem-efeito', enunciado: `Sem efeito em 30 dias: ${f} não mexeu ${calc.nome.toLowerCase()}. ${num}.` }
  return null
}

/** As lições da conta, montadas do que está guardado (determinístico: o mesmo dado dá o mesmo texto). */
export async function licoesDaConta(usuarioId: string): Promise<DadosAfirmacao[]> {
  const [consensos, quests, metas] = await Promise.all([
    prisma.cerebroConsenso.findMany({
      where: { usuarioId, OR: [{ estado: 'REVERTIDO', calculoReversao: { not: Prisma.DbNull } }, { calculoEfeito: { not: Prisma.DbNull } }] },
      select: { id: true, afirmacaoId: true, estado: true, norte: true, calculoReversao: true, calculoEfeito: true, revertidoPor: true, motivoReversao: true },
    }),
    prisma.cerebroQuestionamento.findMany({ where: { usuarioId, estado: { in: ['ACORDO', 'NAO_FECHA', 'DECIDIDO'] } }, select: { id: true, de: true, para: true, estado: true, acordo: true, ondeNaoFecha: true, decisaoJoao: true } }),
    prisma.cerebroMeta.findMany({ where: { usuarioId, estado: 'NAO_FECHA' }, select: { id: true, mes: true, etapa: true, alvo: true, conta: true, motivo: true }, orderBy: { criadoEm: 'desc' } }),
  ])
  const fichas = new Map((await prisma.cerebroAfirmacao.findMany({ where: { id: { in: consensos.map(c => c.afirmacaoId) } }, select: { id: true, enunciado: true } })).map(f => [f.id, f.enunciado]))
  const licoes: Licao[] = []
  for (const c of consensos) {
    const revertida = c.estado === 'REVERTIDO' && c.calculoReversao
    const calc = (revertida ? c.calculoReversao : c.calculoEfeito) as unknown as Calculo | null
    if (!calc) continue
    const por = /\(dono\)$/.test(c.revertidoPor ?? '') ? 'João' : (c.revertidoPor ?? '')
    const l = licaoDoCalculo(fichas.get(c.afirmacaoId) ?? 'a melhoria', calc, revertida ? { por, motivo: c.motivoReversao ?? '' } : null)
    if (!l) continue
    const norte = nomeCarta(c.norte)
    licoes.push({
      origemId: `licao-consenso-${c.id}`, enunciado: l.enunciado, tipo: 'EVIDENCIA', nucleo: norte?.nucleo ?? null,
      explicacao: [`Medido pelo servidor: ${calc.explicacao}`, norte ? `Norte: ${norte.nome}.` : null, `Origem: consenso ${c.id}.`].filter(Boolean).join('\n'),
      palavras: [l.chave, 'licao', calc.metrica, ...calc.nome.toLowerCase().split(/\s+/)],
    })
  }
  for (const q of quests) {
    const de = nomeCarta(q.de), para = nomeCarta(q.para)
    const entre = `${curto(de?.nome)} × ${curto(para?.nome)}`
    const enunciado = q.estado === 'ACORDO' ? `Acordo ${entre}: ${limpo(q.acordo, 300)}`
      : q.estado === 'DECIDIDO' ? `O João decidiu (${entre}): ${limpo(q.decisaoJoao, 240)}`
      : `Onde o número não fecha (${entre}): ${limpo(q.ondeNaoFecha, 300)}`
    licoes.push({
      origemId: `licao-quest-${q.id}`, enunciado, tipo: q.estado === 'DECIDIDO' ? 'DECISAO' : 'EVIDENCIA', nucleo: de?.nucleo ?? null,
      explicacao: [q.estado !== 'NAO_FECHA' && q.ondeNaoFecha ? `Onde não fechava: ${limpo(q.ondeNaoFecha, 300)}` : null, `Origem: questionamento ${q.id}.`].filter(Boolean).join('\n'),
      palavras: ['licao', 'questionamento', q.estado === 'ACORDO' ? 'acordo' : 'nao-fecha', ...curto(de?.nome).toLowerCase().split(/\s+/), ...curto(para?.nome).toLowerCase().split(/\s+/)],
    })
  }
  // Micrometa que não fecha: uma lição por mês e etapa (a tentativa mais recente), para não repetir a mesma conta.
  const vistas = new Set<string>()
  for (const m of metas) {
    const k = `${m.mes}|${m.etapa}`
    if (vistas.has(k)) continue
    vistas.add(k)
    const conta = (m.conta ?? null) as { explicacao?: string } | null
    licoes.push({
      origemId: `licao-meta-${m.mes}-${m.etapa.toLowerCase()}`, tipo: 'EVIDENCIA', nucleo: '05',
      enunciado: `Micrometa que não fecha em ${m.mes}: ${m.etapa.toLowerCase()} ${m.alvo}. ${limpo(conta?.explicacao ?? m.motivo, 300)}`,
      explicacao: `A conta usa a conversão real da loja (a mesma do Funil). Origem: meta ${m.id}.`,
      palavras: ['licao', 'meta', 'micrometa', 'nao-fecha', m.etapa.toLowerCase()],
    })
  }
  return licoes.map(l => ({
    fonte: 'LICOES', origemId: l.origemId, enunciado: l.enunciado, explicacao: l.explicacao, tipo: l.tipo, escopo: 'EMPRESA', nucleo: l.nucleo,
    estado: 'RECEBIDA', confianca: 0.5,
    confiancaMotivo: 'Lição tirada de um número medido pelo servidor; entra pelo OK do João ou pelo consenso Ultron + Claude.',
    revisarEm: null, visibilidade: 'PRIVADO', papelAutor: 'DONO', pessoaAutor: null, autor: 'Lição do cérebro (resultado real)',
    aprovadoPor: null, aprovadoEm: null, palavrasChave: [...new Set(l.palavras.filter(p => p.length >= 2))].slice(0, 12),
  }))
}

/** Nomes das métricas de efeito (para a tela e o pulso). */
export const nomeDaMetrica = (chave: string | null) => (chave ? metricasDeEfeito().find(m => m.chave === chave)?.nome ?? chave : null)
