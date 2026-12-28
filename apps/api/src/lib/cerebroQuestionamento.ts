// Questionamento entre departamentos com número (Etapa 4 do pacote do João, ligação de 25/12/2026).
//
// "Tráfego aperta comercial pela conversão, comercial devolve que com essa quantidade de leads não consegue, eles
// resolvem entre si e o cérebro anota onde o número não fecha."
//
// Regras:
// - Um agente abre pelo departamento que questiona (carta-dep-…) contra outro departamento; o outro agente fala pelo
//   questionado. Toda fala traz uma métrica do dicionário (sem R$, P1) que o SERVIDOR calcula na conta da loja
//   (últimos 30 dias, sem registros suspeitos): ninguém escreve o número à mão. Pode pedir um alvo para a métrica
//   (ex.: conversão ≥ 12%), e o servidor guarda a folga entre o real e o pedido.
// - Cada fala leva a conta da Big Meta ativa (Etapa 3): leads dos últimos 30 dias × conversão lead → venda (90 dias)
//   contra o alvo do mês — quantas vendas os números de hoje sustentam e o que falta (leads ou conversão).
// - Resolvem entre si: um lado propõe o acordo na fala e o OUTRO lado aceita → ACORDO.
// - Teto: duas falas de cada lado. Sem acordo aceito (ou se um lado declara que não fecha), fica NAO_FECHA e o
//   cérebro anota onde o número não fecha (os números das duas pontas e a conta da meta). A palavra final é do João.
// - Nada é apagado: o histórico das falas fica guardado.
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { calcular, FICHAS_PADRAO, hojeBrt, type Periodo } from './metricas'
import { ErroCerebro } from './cerebroMemoria'
import { cartas } from './cerebroCartas'
import { mesDe } from './cerebroMetas'
import type { Agente } from './filaPensamento'

const DIA = 86_400_000
export const FALAS_POR_LADO = 2
const nomeAg = (a: string | null | undefined) => (a === 'ULTRON' ? 'Ultron' : a === 'CLAUDE' ? 'Claude' : a ?? '—')
const outro = (a: Agente): Agente => (a === 'ULTRON' ? 'CLAUDE' : 'ULTRON')
const num = (v: number | null | undefined) => (v == null ? '—' : String(Math.round(v * 10) / 10).replace('.', ','))

export const departamentos = () => cartas().filter(c => c.tipo === 'DEPARTAMENTO')
const CRM = 'carta-dep-crm', COMERCIAL = 'carta-dep-comercial'
const nomeDep = (chave: string) => departamentos().find(c => c.chave === chave)?.nome ?? chave

/** Métricas que podem ir para a mesa: as do dicionário, sem as de dinheiro (P1: a IA não vê R$). */
export function metricasDaMesa() {
  return FICHAS_PADRAO.filter(f => f.unidade !== 'BRL').map(f => ({ chave: f.chave, nome: f.nome, unidade: f.unidade, melhor: f.melhor }))
}

export interface Fala {
  lado: 'DE' | 'PARA'; agente: Agente; departamento: string; texto: string
  metrica: string; nome: string; unidade: string; valor: number | null; amostra: number | null; periodo: Periodo
  pedido: number | null; folga: number | null; acordo: string | null; naoFecha: boolean; em: string
}

export interface ContaMeta {
  alvo: number; leads30: number; conversaoLeadVenda: number | null; vendasSustentadas: number | null
  fecha: boolean | null; faltamLeads: number | null; conversaoNecessaria: number | null; explicacao: string
}

/** A conta da Big Meta com os números de hoje. Pura (testável). */
export function contaDaMeta(alvo: number, leads30: number, conversaoPct: number | null): ContaMeta {
  if (conversaoPct == null || conversaoPct <= 0) {
    return { alvo, leads30, conversaoLeadVenda: conversaoPct, vendasSustentadas: null, fecha: null, faltamLeads: null, conversaoNecessaria: leads30 > 0 ? Math.round((alvo / leads30) * 1000) / 10 : null, explicacao: `Sem conversão lead → venda medida nos últimos 90 dias: não dá para dizer quantas vendas ${leads30} leads sustentam.` }
  }
  const c = conversaoPct / 100
  const sustentadas = Math.floor(leads30 * c + 1e-9)
  const fecha = sustentadas >= alvo
  const precisa = Math.ceil(alvo / c - 1e-9)
  const conversaoNecessaria = leads30 > 0 ? Math.round((alvo / leads30) * 1000) / 10 : null
  const explicacao = fecha
    ? `Fecha: ${leads30} leads em 30 dias × ${num(conversaoPct)}% de conversão sustentam ${sustentadas} vendas; a Big Meta é ${alvo}.`
    : `Não fecha: ${leads30} leads em 30 dias × ${num(conversaoPct)}% sustentam ${sustentadas} vendas; a Big Meta é ${alvo}. Falta um dos dois: ${precisa - leads30} leads a mais (${precisa} no total) com a conversão de hoje, ou conversão de ${num(conversaoNecessaria)}% com os leads de hoje.`
  return { alvo, leads30, conversaoLeadVenda: conversaoPct, vendasSustentadas: sustentadas, fecha, faltamLeads: fecha ? 0 : precisa - leads30, conversaoNecessaria, explicacao }
}

function periodoDe(dias: number, agora: Date): Periodo {
  return { inicio: hojeBrt(new Date(agora.getTime() - (dias - 1) * DIA)), fim: hojeBrt(agora) }
}

async function contaMetaAgora(usuarioId: string, agora: Date): Promise<ContaMeta | null> {
  const big = await prisma.cerebroMeta.findFirst({ where: { usuarioId, mes: mesDe(agora), tipo: 'BIG', estado: 'ATIVA' }, select: { alvo: true } })
  if (!big) return null
  const e = { usuarioId, papel: 'DONO' as const, semSuspeitos: true }
  const [leads, conv] = await Promise.all([calcular('leads_novos', e, periodoDe(30, agora), agora), calcular('conversao_lead_venda', e, periodoDe(90, agora), agora)])
  return contaDaMeta(big.alvo, Number(leads.valor ?? 0), conv.valor == null ? null : Number(conv.valor))
}

function texto(v: unknown, min: number, nome: string, max = 1500): string {
  const t = typeof v === 'string' ? v.trim() : ''
  if (t.length < min) throw new ErroCerebro(400, `${nome} é obrigatório (mínimo ${min} letras).`)
  if (/R\$\s*\d/.test(t)) throw new ErroCerebro(400, `${nome} não pode ter valor em R$ (P1).`)
  return t.slice(0, max)
}

/** Calcula a métrica da fala na conta da loja. O número é do servidor, nunca do agente. */
async function medir(usuarioId: string, chave: unknown, pedidoBruto: unknown, agora: Date) {
  const ficha = metricasDaMesa().find(m => m.chave === String(chave ?? '').trim())
  if (!ficha) throw new ErroCerebro(400, 'Toda fala traz um número: metrica deve ser uma chave do dicionário sem R$ (veja servico/questionamentos/metricas).')
  let pedido: number | null = null
  if (pedidoBruto != null && pedidoBruto !== '') {
    pedido = Number(pedidoBruto)
    if (!Number.isFinite(pedido) || pedido < 0) throw new ErroCerebro(400, 'pedido deve ser um número (o alvo que o departamento pede para a métrica).')
  }
  const periodo = periodoDe(30, agora)
  let valor: number | null = null, amostra: number | null = null
  try {
    const v = await calcular(ficha.chave, { usuarioId, papel: 'DONO', semSuspeitos: true }, periodo, agora)
    valor = v.valor == null ? null : Number(v.valor); amostra = v.amostra ?? null
  } catch { throw new ErroCerebro(422, `Não foi possível calcular ${ficha.nome} nesta conta agora.`) }
  const folga = pedido == null || valor == null ? null : Math.round((ficha.melhor === 'MENOR' ? pedido - valor : valor - pedido) * 100) / 100
  return { metrica: ficha.chave, nome: ficha.nome, unidade: ficha.unidade, valor, amostra, periodo, pedido, folga }
}

function ondeNaoFechaDe(falas: Fala[], conta: ContaMeta | null): string {
  const ultima = (lado: 'DE' | 'PARA') => [...falas].reverse().find(f => f.lado === lado)
  const linha = (f: Fala | undefined) => f ? `${nomeDep(f.departamento)}: ${f.nome} ${num(f.valor)}${f.unidade === 'PCT' ? '%' : ''}${f.pedido != null ? ` (pede ${num(f.pedido)}${f.unidade === 'PCT' ? '%' : ''}, folga ${num(f.folga)})` : ''}` : null
  return [linha(ultima('DE')), linha(ultima('PARA')), conta?.explicacao ?? 'Sem Big Meta ativa para fazer a conta.'].filter(Boolean).join(' · ')
}

/** Abre o questionamento: o agente fala pelo departamento `de` contra `para`, com número. */
export async function abrirQuestionamento(agente: Agente, corpo: Record<string, unknown>, agora = new Date()) {
  const usuarioId = String(corpo.usuarioId ?? '').trim()
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const deps = departamentos().map(d => d.chave)
  const de = String(corpo.de ?? '').trim(), para = String(corpo.para ?? '').trim()
  if (!deps.includes(de) || !deps.includes(para)) throw new ErroCerebro(400, `de e para devem ser cartas de departamento: ${deps.join(', ')}`)
  if (de === para) throw new ErroCerebro(400, 'O questionamento é entre dois departamentos diferentes.')
  // CRM é ramificação forte do 05 Comercial (estrutura dos 12, 28/12): questiona só dentro do Comercial, para não
  // perder força sem passar por cima dele. Os questionamentos antigos do CRM continuam legíveis.
  if ((de === CRM || para === CRM) && ![de, para].includes(COMERCIAL)) throw new ErroCerebro(400, 'O CRM é ramificação do Comercial: questiona só dentro dele (CRM ↔ Comercial). Com outro departamento, quem fala é o Comercial.')
  const aberto = await prisma.cerebroQuestionamento.findFirst({ where: { usuarioId, estado: 'ABERTO', OR: [{ de, para }, { de: para, para: de }] }, select: { id: true } })
  if (aberto) throw new ErroCerebro(409, `Já há questionamento aberto entre ${nomeDep(de)} e ${nomeDep(para)} (${aberto.id}).`)
  const fala: Fala = { lado: 'DE', agente, departamento: de, texto: texto(corpo.texto, 20, 'O texto'), ...(await medir(usuarioId, corpo.metrica, corpo.pedido, agora)), acordo: null, naoFecha: false, em: agora.toISOString() }
  const conta = await contaMetaAgora(usuarioId, agora)
  return vista(await prisma.cerebroQuestionamento.create({ data: { usuarioId, de, para, agenteDe: agente, agentePara: outro(agente), falas: [fala] as unknown as Prisma.InputJsonValue, contaMeta: conta ? (conta as unknown as Prisma.InputJsonValue) : Prisma.DbNull } }))
}

/** O lado da vez fala com número; pode propor acordo ou declarar que não fecha. */
export async function falarQuestionamento(agente: Agente, id: string, corpo: Record<string, unknown>, agora = new Date()) {
  const q = await prisma.cerebroQuestionamento.findUnique({ where: { id } })
  if (!q) throw new ErroCerebro(404, 'Questionamento não encontrado')
  if (q.estado !== 'ABERTO') throw new ErroCerebro(409, `Questionamento ${q.estado.toLowerCase()}.`)
  const falas = q.falas as unknown as Fala[]
  const vez: 'DE' | 'PARA' = falas[falas.length - 1].lado === 'DE' ? 'PARA' : 'DE'
  const agenteDaVez = vez === 'DE' ? q.agenteDe : q.agentePara
  if (agente !== agenteDaVez) throw new ErroCerebro(409, `A vez é do ${nomeAg(agenteDaVez)}, que fala por ${nomeDep(vez === 'DE' ? q.de : q.para)}.`)
  if (falas.filter(f => f.lado === vez).length >= FALAS_POR_LADO) throw new ErroCerebro(409, 'Esse lado já usou as suas falas.')
  const acordo = typeof corpo.acordo === 'string' && corpo.acordo.trim() ? texto(corpo.acordo, 20, 'O acordo') : null
  const naoFecha = corpo.naoFecha === true
  if (acordo && naoFecha) throw new ErroCerebro(400, 'Ou propõe acordo ou declara que não fecha.')
  const fala: Fala = { lado: vez, agente, departamento: vez === 'DE' ? q.de : q.para, texto: texto(corpo.texto, 20, 'O texto'), ...(await medir(q.usuarioId, corpo.metrica, corpo.pedido, agora)), acordo, naoFecha, em: agora.toISOString() }
  const todas = [...falas, fala]
  const conta = await contaMetaAgora(q.usuarioId, agora)
  const esgotou = todas.filter(f => f.lado === 'DE').length >= FALAS_POR_LADO && todas.filter(f => f.lado === 'PARA').length >= FALAS_POR_LADO && !acordo
  const fecha = naoFecha || esgotou
  return vista(await prisma.cerebroQuestionamento.update({
    where: { id },
    data: {
      falas: todas as unknown as Prisma.InputJsonValue, contaMeta: conta ? (conta as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
      // Acordo novo substitui o proposto antes (o outro lado tem que aceitar este).
      acordoProposto: acordo ?? null, acordoPor: acordo ? agente : null,
      ...(fecha ? { estado: 'NAO_FECHA', ondeNaoFecha: ondeNaoFechaDe(todas, conta) } : {}),
    },
  }))
}

/** O outro lado aceita o acordo proposto: resolveram entre si. */
export async function aceitarAcordo(agente: Agente, id: string, corpo: Record<string, unknown>) {
  const q = await prisma.cerebroQuestionamento.findUnique({ where: { id } })
  if (!q) throw new ErroCerebro(404, 'Questionamento não encontrado')
  if (q.estado !== 'ABERTO') throw new ErroCerebro(409, `Questionamento ${q.estado.toLowerCase()}.`)
  if (!q.acordoProposto || !q.acordoPor) throw new ErroCerebro(409, 'Não há acordo proposto para aceitar.')
  if (q.acordoPor === agente) throw new ErroCerebro(409, 'Quem propôs o acordo não aceita: o outro lado aceita.')
  if (![q.agenteDe, q.agentePara].includes(agente)) throw new ErroCerebro(403, 'Só os dois lados do questionamento.')
  const motivo = texto(corpo.motivo, 10, 'O motivo')
  return vista(await prisma.cerebroQuestionamento.update({ where: { id }, data: { estado: 'ACORDO', acordo: `${q.acordoProposto} (aceito por ${nomeAg(agente)}: ${motivo})` } }))
}

/** A palavra final do João onde o número não fechou (ou num aberto travado). */
export async function decidirQuestionamento(usuarioId: string, papel: string, _pessoa: string, id: string, decisao: unknown) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'A palavra final é do dono.')
  const q = await prisma.cerebroQuestionamento.findFirst({ where: { id, usuarioId } })
  if (!q) throw new ErroCerebro(404, 'Questionamento não encontrado')
  if (!['NAO_FECHA', 'ABERTO'].includes(q.estado)) throw new ErroCerebro(409, `Questionamento ${q.estado.toLowerCase()}.`)
  const d = texto(decisao, 5, 'A decisão')
  const falas = q.falas as unknown as Fala[]
  return vista(await prisma.cerebroQuestionamento.update({ where: { id }, data: { estado: 'DECIDIDO', decididoPor: 'João', decisaoJoao: d, decididoEm: new Date(), ondeNaoFecha: q.ondeNaoFecha ?? ondeNaoFechaDe(falas, q.contaMeta as unknown as ContaMeta | null) } }))
}

type Linha = NonNullable<Awaited<ReturnType<typeof prisma.cerebroQuestionamento.findUnique>>>
function vista(q: Linha) {
  const { usuarioId: _u, ...resto } = q
  const falas = (q.falas as unknown as Fala[]).map(f => ({ ...f, departamentoNome: nomeDep(f.departamento), agenteNome: nomeAg(f.agente) }))
  const ultima = falas[falas.length - 1]
  const vez = q.estado !== 'ABERTO' ? null : ultima.lado === 'DE' ? 'PARA' : 'DE'
  return {
    ...resto, falas, deNome: nomeDep(q.de), paraNome: nomeDep(q.para),
    vezDe: vez ? nomeAg(vez === 'DE' ? q.agenteDe : q.agentePara) : null,
    esperandoAceite: q.estado === 'ABERTO' && q.acordoPor ? nomeAg(outro(q.acordoPor as Agente)) : null,
  }
}

/** Questionamentos de uma conta: abertos, onde o número não fechou, acordos e decididos. */
export async function lerQuestionamentos(usuarioId: string, limite = 30) {
  const linhas = await prisma.cerebroQuestionamento.findMany({ where: { usuarioId }, orderBy: { atualizadoEm: 'desc' }, take: Math.min(Math.max(limite, 1), 100) })
  const v = linhas.map(vista)
  return {
    resumo: { abertos: v.filter(x => x.estado === 'ABERTO').length, naoFecha: v.filter(x => x.estado === 'NAO_FECHA').length, acordos: v.filter(x => x.estado === 'ACORDO').length, decididos: v.filter(x => x.estado === 'DECIDIDO').length },
    questionamentos: v,
    departamentos: departamentos().map(d => ({ chave: d.chave, nome: d.nome, medidoPor: d.medidoPor })),
  }
}
