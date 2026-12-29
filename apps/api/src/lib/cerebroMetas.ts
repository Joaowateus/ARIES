// Big Meta e micrometas em camadas (Etapa 3 do pacote do João, ligação de 25/12/2026).
//
// Big Meta: vendas no mês, criada por nós (Ultron e Claude): um propõe, o outro confirma, servindo uma carta que já
// é verdade (Etapa 2). Micrometas: criadas pelos agentes, em camadas, descendo pela jornada — exemplo do João: dez
// vendas descendo para lead qualificado e lead no funil. Cada micrometa fica amarrada num número real do sistema:
// a conversão da loja nos últimos 90 dias e o quanto já chegou à etapa no mês, pela MESMA conta do Funil
// (métrica conversao_por_etapa do dicionário, sem registros suspeitos).
//
// A conta: para a etapa de baixo (E) servir a meta de cima (P, alvo A), precisa de pelo menos
//   A ÷ (conversão de E × conversão das etapas entre E e P)
// Se o alvo da micrometa é menor que isso, a conta não fecha e ela NÃO entra: fica NAO_FECHA, com a conta, para o
// cérebro saber onde o número não fecha. Sem conversão medida em alguma etapa do caminho, também não entra.
// Nada é apagado: meta nova da mesma etapa substitui a anterior (SUBSTITUIDA); o João pode rejeitar qualquer uma.
//
// Limite declarado: a conversão de cada etapa é a do sistema (chegou a qualquer etapa seguinte); à vista fica fora
// de MQL e SQL e venda sem visita fora de Agendamento e Visita, como no Funil.
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { calcular, hojeBrt, mesCorrente, type Periodo } from './metricas'
import { ETAPAS, NOME_ETAPA, type Etapa } from './etapasJornada'
import { ErroCerebro } from './cerebroMemoria'
import { exigirNorteVerdade } from './autonomiaAgentes'
import { cartas, ehCarta } from './cerebroCartas'
import type { Agente } from './filaPensamento'

const DIA = 86_400_000
const idx = (e: string) => ETAPAS.indexOf(e as Etapa)
const nomeAg = (a: string | null | undefined) => (a === 'ULTRON' ? 'Ultron' : a === 'CLAUDE' ? 'Claude' : a ?? '—')
export const mesDe = (agora = new Date()) => hojeBrt(agora).slice(0, 7)

export interface Conversao { etapa: Etapa; conversao: number | null; chegaram: number }

/** Conversão real por etapa nos últimos 90 dias (a mesma conta do Funil, sem suspeitos). */
export async function conversoesReais(usuarioId: string, agora = new Date()): Promise<Record<string, Conversao>> {
  const fim = hojeBrt(agora), inicio = hojeBrt(new Date(agora.getTime() - 89 * DIA))
  const v = await calcular('conversao_por_etapa', { usuarioId, papel: 'DONO', semSuspeitos: true }, { inicio, fim }, agora)
  const det = (Array.isArray(v.detalhe) ? v.detalhe : []) as Array<{ etapa: Etapa; conversao: number | null; chegaram: number }>
  return Object.fromEntries(det.map(d => [d.etapa, { etapa: d.etapa, conversao: d.conversao, chegaram: d.chegaram }]))
}

/** Quanto já chegou a cada etapa no mês (e as vendas confirmadas no mês). */
export async function atuaisDoMes(usuarioId: string, agora = new Date()): Promise<Record<string, number>> {
  const p: Periodo = mesCorrente(agora), e = { usuarioId, papel: 'DONO' as const, semSuspeitos: true }
  const [conv, vendas] = await Promise.all([calcular('conversao_por_etapa', e, p, agora), calcular('vendas', e, p, agora)])
  const det = (Array.isArray(conv.detalhe) ? conv.detalhe : []) as Array<{ etapa: string; chegaram: number }>
  return { ...Object.fromEntries(det.map(d => [d.etapa, d.chegaram])), VENDA: Number(vendas.valor ?? 0) }
}

export interface Conta { pai: { etapa: string; alvo: number }; etapa: string; passos: Array<{ etapa: string; nome: string; conversao: number | null; chegaram: number }>; necessario: number | null; alvo: number; atualNoMes: number | null; fecha: boolean; explicacao: string }

/** A conta de uma micrometa contra a meta de cima, com as conversões reais. Pura (testável). */
export function fazerConta(pai: { etapa: string; alvo: number }, etapa: string, alvo: number, conv: Record<string, Conversao>, atual: Record<string, number> | null = null): Conta {
  const caminho = ETAPAS.slice(idx(etapa), idx(pai.etapa))
  const passos = caminho.map(e => ({ etapa: e, nome: NOME_ETAPA[e], conversao: conv[e]?.conversao ?? null, chegaram: conv[e]?.chegaram ?? 0 }))
  const semNumero = passos.filter(p => p.conversao == null || p.conversao <= 0)
  const atualNoMes = atual ? atual[etapa] ?? 0 : null
  if (semNumero.length) {
    return { pai, etapa, passos, necessario: null, alvo, atualNoMes, fecha: false, explicacao: `Sem conversão medida nos últimos 90 dias em ${semNumero.map(p => p.nome).join(', ')}: sem número real, a micrometa não entra.` }
  }
  const fator = passos.reduce((f, p) => f * (p.conversao! / 100), 1)
  const necessario = Math.ceil(pai.alvo / fator - 1e-9)
  const fecha = alvo >= necessario
  const cadeia = passos.map(p => `${p.nome} ${String(p.conversao).replace('.', ',')}%`).join(' × ')
  const explicacao = fecha
    ? `Fecha: ${pai.alvo} em ${NOME_ETAPA[pai.etapa as Etapa]} ÷ (${cadeia}) = ${necessario} em ${NOME_ETAPA[etapa as Etapa]}; a micrometa pede ${alvo}.`
    : `Não fecha: com a conversão real (${cadeia}), ${pai.alvo} em ${NOME_ETAPA[pai.etapa as Etapa]} precisa de pelo menos ${necessario} em ${NOME_ETAPA[etapa as Etapa]}; a micrometa pede ${alvo}.`
  return { pai, etapa, passos, necessario, alvo, atualNoMes, fecha, explicacao }
}

function inteiro(v: unknown, nome: string, max = 100000): number {
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1 || n > max) throw new ErroCerebro(400, `${nome} deve ser um número inteiro entre 1 e ${max}.`)
  return n
}
function textoMin(v: unknown, min: number, nome: string): string {
  const t = typeof v === 'string' ? v.trim() : ''
  if (t.length < min) throw new ErroCerebro(400, `${nome} é obrigatório (mínimo ${min} letras).`)
  if (/R\$\s*\d/.test(t)) throw new ErroCerebro(400, `${nome} não pode ter valor em R$ (P1).`)
  return t.slice(0, 2000)
}
async function contaExiste(usuarioId: string) {
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
}

type Tx = Pick<typeof prisma, 'cerebroMeta'>
/** Meta decidida pelo João não é substituída por agente: só o João muda (ou rejeita). */
async function semMetaDoJoao(where: Prisma.CerebroMetaWhereInput, erro: string) {
  const n = await prisma.cerebroMeta.count({ where: { ...where, estado: 'ATIVA', conta: { path: ['decididaPor'], equals: 'JOAO' } } })
  if (n) throw new ErroCerebro(409, erro)
}
/** Tudo o que estava amarrado nestas metas (descendo a árvore) perde a base: fica SUBSTITUIDA, com o motivo. */
async function semBase(tx: Tx, ids: string[], motivo: string) {
  let fila = ids
  while (fila.length) {
    const filhas = await tx.cerebroMeta.findMany({ where: { paiId: { in: fila }, estado: 'ATIVA' }, select: { id: true } })
    if (filhas.length) await tx.cerebroMeta.updateMany({ where: { id: { in: filhas.map(f => f.id) } }, data: { estado: 'SUBSTITUIDA', motivo } })
    fila = filhas.map(f => f.id)
  }
}
/** Substitui as metas ativas que casam com o filtro e derruba o que estava amarrado nelas. */
async function substituir(tx: Tx, where: Prisma.CerebroMetaWhereInput, motivo: string) {
  const velhas = await tx.cerebroMeta.findMany({ where: { ...where, estado: 'ATIVA' }, select: { id: true } })
  if (!velhas.length) return
  await tx.cerebroMeta.updateMany({ where: { id: { in: velhas.map(v => v.id) } }, data: { estado: 'SUBSTITUIDA', motivo } })
  await semBase(tx, velhas.map(v => v.id), 'A meta de cima foi substituída.')
}

/** Ultron ou Claude propõe a Big Meta do mês (vendas), servindo uma carta que já é verdade. */
export async function proporBigMeta(agente: Agente, corpo: Record<string, unknown>, agora = new Date()) {
  const usuarioId = String(corpo.usuarioId ?? '').trim()
  await contaExiste(usuarioId)
  const alvo = inteiro(corpo.vendas, 'vendas', 10000)
  const norte = String(corpo.norte ?? '').trim()
  if (!norte) throw new ErroCerebro(400, 'A Big Meta passa pelo norte: diga a carta que ela serve (ex.: carta-dep-comercial).')
  const comoServe = textoMin(corpo.comoServe, 20, 'O "como serve"')
  const mes = mesDe(agora)
  await semMetaDoJoao({ usuarioId, mes, tipo: 'BIG' }, 'A Big Meta deste mês foi decidida pelo João; agente não propõe outra (só o João muda).')
  await exigirNorteVerdade(usuarioId, norte)
  const aberta = await prisma.cerebroMeta.findFirst({ where: { usuarioId, mes, tipo: 'BIG', estado: 'PROPOSTA' }, select: { id: true } })
  if (aberta) throw new ErroCerebro(409, `Já há Big Meta proposta esperando confirmação neste mês (${aberta.id}).`)
  const atual = await atuaisDoMes(usuarioId, agora)
  return vista(await prisma.cerebroMeta.create({ data: { usuarioId, mes, tipo: 'BIG', camada: 0, etapa: 'VENDA', alvo, norte, comoServe, criadaPor: agente, estado: 'PROPOSTA', conta: { vendasNoMes: atual.VENDA } as Prisma.InputJsonValue } }))
}

/** O outro agente confirma (ativa; a Big Meta ativa anterior do mês fica SUBSTITUIDA) ou recusa com motivo. */
export async function confirmarBigMeta(agente: Agente, id: string, corpo: Record<string, unknown>) {
  const m = await prisma.cerebroMeta.findUnique({ where: { id } })
  if (!m || m.tipo !== 'BIG') throw new ErroCerebro(404, 'Big Meta não encontrada')
  if (m.estado !== 'PROPOSTA') throw new ErroCerebro(409, `Big Meta ${m.estado.toLowerCase()}.`)
  if (m.criadaPor === agente) throw new ErroCerebro(409, `Quem propôs não confirma: falta o ${agente === 'ULTRON' ? 'Claude' : 'Ultron'}.`)
  const motivo = textoMin(corpo.motivo, 10, 'O motivo')
  if (String(corpo.posicao ?? '').toUpperCase() === 'DIVERGE') {
    return vista(await prisma.cerebroMeta.update({ where: { id }, data: { estado: 'REJEITADA', confirmadaPor: agente, motivo: `${nomeAg(agente)} recusou: ${motivo}` } }))
  }
  if (m.norte) await exigirNorteVerdade(m.usuarioId, m.norte)
  await semMetaDoJoao({ usuarioId: m.usuarioId, mes: m.mes, tipo: 'BIG' }, 'A Big Meta deste mês foi decidida pelo João; agente não a substitui (só o João muda).')
  return prisma.$transaction(async tx => {
    await substituir(tx, { usuarioId: m.usuarioId, mes: m.mes, tipo: 'BIG' }, `Substituída pela Big Meta ${m.id}.`)
    return vista(await tx.cerebroMeta.update({ where: { id }, data: { estado: 'ATIVA', confirmadaPor: agente, motivo } }))
  })
}

/** Um agente cria uma micrometa abaixo de uma meta ativa. Entra só se a conta fecha com o número real. */
export async function criarMicrometa(agente: Agente, corpo: Record<string, unknown>, agora = new Date()) {
  const paiId = String(corpo.paiId ?? '').trim()
  const pai = await prisma.cerebroMeta.findUnique({ where: { id: paiId } })
  if (!pai) throw new ErroCerebro(404, 'Meta de cima não encontrada')
  if (pai.estado !== 'ATIVA') throw new ErroCerebro(409, 'A micrometa amarra numa meta ATIVA (a Big Meta confirmada ou uma micrometa que já entrou).')
  if (pai.mes !== mesDe(agora)) throw new ErroCerebro(409, 'A meta de cima é de outro mês.')
  const etapa = String(corpo.etapa ?? '').trim().toUpperCase()
  if (idx(etapa) < 0 || etapa === 'VENDA') throw new ErroCerebro(400, `etapa deve ser uma da jornada antes de Venda: ${ETAPAS.filter(e => e !== 'VENDA').join(', ')}`)
  if (idx(etapa) >= idx(pai.etapa)) throw new ErroCerebro(400, `A micrometa desce pela jornada: ${NOME_ETAPA[etapa as Etapa]} não vem antes de ${NOME_ETAPA[pai.etapa as Etapa]}.`)
  const alvo = inteiro(corpo.alvo, 'alvo')
  const agenteCarta = typeof corpo.agenteCarta === 'string' && corpo.agenteCarta.trim() ? corpo.agenteCarta.trim() : null
  if (agenteCarta && !(ehCarta(agenteCarta) && agenteCarta.startsWith('carta-agente-') && cartas().some(c => c.chave === agenteCarta))) throw new ErroCerebro(400, 'agenteCarta deve ser a carta de um agente (carta-agente-…).')
  await semMetaDoJoao({ usuarioId: pai.usuarioId, mes: pai.mes, tipo: 'MICRO', etapa }, `A micrometa de ${NOME_ETAPA[etapa as Etapa]} deste mês foi decidida pelo João; agente não a substitui (só o João muda).`)
  const [conv, atual] = await Promise.all([conversoesReais(pai.usuarioId, agora), atuaisDoMes(pai.usuarioId, agora)])
  const conta = fazerConta({ etapa: pai.etapa, alvo: pai.alvo }, etapa, alvo, conv, atual)
  const base = { usuarioId: pai.usuarioId, mes: pai.mes, tipo: 'MICRO', camada: pai.camada + 1, etapa, alvo, paiId: pai.id, norte: pai.norte, criadaPor: agente, agenteCarta, conta: conta as unknown as Prisma.InputJsonValue, motivo: conta.explicacao }
  if (!conta.fecha) {
    // A conta não fecha: a micrometa não entra, mas fica anotada (o cérebro sabe onde o número não fecha).
    const anotada = await prisma.cerebroMeta.create({ data: { ...base, estado: 'NAO_FECHA' } })
    throw new ErroCerebro(422, `${conta.explicacao} (anotada como ${anotada.id})`)
  }
  return prisma.$transaction(async tx => {
    await substituir(tx, { usuarioId: pai.usuarioId, mes: pai.mes, tipo: 'MICRO', etapa }, 'Substituída por micrometa nova da mesma etapa.')
    return vista(await tx.cerebroMeta.create({ data: { ...base, estado: 'ATIVA' } }))
  })
}

/** O João rejeita qualquer meta (palavra final). As micrometas abaixo dela ficam SUBSTITUIDAS. Nada é apagado. */
export async function rejeitarMeta(usuarioId: string, papel: string, _pessoa: string, id: string, motivo: unknown) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'A palavra final sobre as metas é do dono.')
  const m = await prisma.cerebroMeta.findFirst({ where: { id, usuarioId } })
  if (!m) throw new ErroCerebro(404, 'Meta não encontrada')
  if (!['PROPOSTA', 'ATIVA'].includes(m.estado)) throw new ErroCerebro(409, `Meta ${m.estado.toLowerCase()}.`)
  const nota = textoMin(motivo, 5, 'O motivo')
  return prisma.$transaction(async tx => {
    // Desce a árvore: tudo o que estava amarrado nela perde a base.
    await semBase(tx, [m.id], `A meta de cima foi rejeitada pelo João.`)
    return vista(await tx.cerebroMeta.update({ where: { id: m.id }, data: { estado: 'REJEITADA', motivo: `Rejeitada pelo João: ${nota}` } }))
  })
}

type Linha = NonNullable<Awaited<ReturnType<typeof prisma.cerebroMeta.findUnique>>>
function vista(m: Linha) {
  const { usuarioId: _u, ...resto } = m
  return { ...resto, nomeEtapa: NOME_ETAPA[m.etapa as Etapa] ?? m.etapa, norteNome: m.norte ? cartas().find(c => c.chave === m.norte)?.nome ?? m.norte : null, agenteNome: m.agenteCarta ? cartas().find(c => c.chave === m.agenteCarta)?.nome ?? null : null }
}

/** Metas do mês de uma conta: a árvore ativa com o atual de cada etapa, o que espera confirmação e onde a conta não fechou. */
export async function lerMetas(usuarioId: string, agora = new Date()) {
  const mes = mesDe(agora)
  const [linhas, atual, conv] = await Promise.all([
    prisma.cerebroMeta.findMany({ where: { usuarioId, mes }, orderBy: [{ camada: 'asc' }, { criadoEm: 'asc' }] }),
    atuaisDoMes(usuarioId, agora), conversoesReais(usuarioId, agora),
  ])
  const ativas = linhas.filter(l => l.estado === 'ATIVA')
  // Micrometas do João por pessoa (vendas dela no mês) e por dia (vendas de hoje): a mesma métrica de vendas.
  const e = { usuarioId, papel: 'DONO' as const, semSuspeitos: true }, hoje = hojeBrt(agora)
  const extra = new Map<string, number>()
  await Promise.all(ativas.map(async l => {
    const cj = contaJoao(l)
    if (!cj) return
    if (cj.chave === 'RITMO_DIA') extra.set(l.id, Number((await calcular('vendas', e, { inicio: hoje, fim: hoje }, agora)).valor ?? 0))
    else if (cj.chave.startsWith('PESSOA:')) extra.set(l.id, Number((await calcular('vendas', { ...e, vendedorId: String(cj.vendedorId) }, mesCorrente(agora), agora)).valor ?? 0))
  }))
  const comAtual = (l: Linha) => {
    const cj = contaJoao(l)
    if (cj?.chave === 'RITMO_DIA') { const h = extra.get(l.id) ?? 0; return { ...vista(l), atualHoje: h, atualNoMes: atual.VENDA ?? 0, pct: l.alvo ? Math.round((h / l.alvo) * 1000) / 10 : null } }
    const feito = extra.has(l.id) ? extra.get(l.id)! : atual[l.etapa] ?? 0
    return { ...vista(l), atualNoMes: feito, pct: l.alvo ? Math.round((feito / l.alvo) * 1000) / 10 : null }
  }
  return {
    mes,
    bigMeta: ativas.find(l => l.tipo === 'BIG') ? comAtual(ativas.find(l => l.tipo === 'BIG')!) : null,
    micrometas: ativas.filter(l => l.tipo === 'MICRO').map(comAtual),
    propostas: linhas.filter(l => l.estado === 'PROPOSTA').map(vista),
    naoFecha: linhas.filter(l => l.estado === 'NAO_FECHA').map(vista),
    historico: linhas.filter(l => ['SUBSTITUIDA', 'REJEITADA'].includes(l.estado)).map(vista),
    conversoes: ETAPAS.filter(e => e !== 'VENDA').map(e => ({ etapa: e, nome: NOME_ETAPA[e], conversao: conv[e]?.conversao ?? null, chegaram: conv[e]?.chegaram ?? 0 })),
  }
}

/** Para os agentes: as contas com o cérebro ligado (id e nome da loja) e o mês. */
export async function contasParaMetas() {
  const ids = (await prisma.cerebroAfirmacao.findMany({ distinct: ['usuarioId'], select: { usuarioId: true } })).map(a => a.usuarioId)
  const contas = await prisma.proLaboreUsuario.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true } })
  return { mes: mesDe(), contas: contas.map(c => ({ usuarioId: c.id, loja: c.nome })) }
}

// ---------- Metas decididas pelo João (29/12/2026, 00:11) ----------
// A palavra é dele: a Big Meta e as micrometas que ele decidiu entram ATIVAS, sem esperar o norte virar verdade
// nem a confirmação do outro agente (a regra do norte e da confirmação é para meta criada por agente). Quem registra
// é um agente com a chave da fila, citando a ordem (texto e hora); o João vê em /cerebro/metas e pode rejeitar.
// Valem todo mês: a rotina do dia renova no mês novo (renovarMetasDoJoao). Nada de faturamento nem margem: só vendas
// (contagem) e, para leads qualificados, o número sai da conversão real medida — sem conversão, não entra.

export interface OrdemJoao { texto: string; em: string }
export const TIPOS_MICRO_DO_JOAO = ['RITMO_DIA', 'PESSOA', 'CONVERSAO'] as const
type TipoMicroJoao = (typeof TIPOS_MICRO_DO_JOAO)[number]
interface ContaJoao { decididaPor: 'JOAO'; ordem: OrdemJoao; recorrente: true; chave: string; [k: string]: unknown }

function ordemDoJoao(v: unknown): OrdemJoao {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const texto = textoMin(o.texto, 10, 'O texto da ordem do João')
  const em = typeof o.em === 'string' ? o.em.trim() : ''
  if (!em || Number.isNaN(new Date(em).getTime())) throw new ErroCerebro(400, 'ordemJoao.em deve ser a data e hora da ordem (ISO).')
  return { texto, em: new Date(em).toISOString() }
}
const contaJoao = (m: { conta: unknown }) => (m.conta && typeof m.conta === 'object' && (m.conta as ContaJoao).decididaPor === 'JOAO' ? (m.conta as ContaJoao) : null)
const diasDoMes = (mes: string) => { const [a, m] = mes.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).getUTCDate() }

/** Ritmo por dia contra a Big Meta do mês (pura): alvo × dias do mês cobre a meta? */
export function contaRitmo(alvoBig: number, alvoDia: number, mes: string) {
  const dias = diasDoMes(mes), cobre = alvoDia * dias
  return { periodo: 'DIA', diasNoMes: dias, cobreNoMes: cobre, fecha: cobre >= alvoBig,
    explicacao: cobre >= alvoBig ? `Fecha: ${alvoDia} por dia × ${dias} dias = ${cobre}, cobre a Big Meta de ${alvoBig}.` : `Não fecha neste mês: ${alvoDia} por dia × ${dias} dias = ${cobre}, abaixo da Big Meta de ${alvoBig}. Vale a decisão do João; o cérebro anota a diferença.` }
}

/** O agente registra a Big Meta decidida pelo João (vendas no mês). Entra ATIVA e substitui a do mês. */
export async function registrarBigMetaDoJoao(agente: Agente, corpo: Record<string, unknown>, agora = new Date()) {
  const usuarioId = String(corpo.usuarioId ?? '').trim()
  await contaExiste(usuarioId)
  const alvo = inteiro(corpo.vendas, 'vendas', 10000)
  const ordem = ordemDoJoao(corpo.ordemJoao)
  return criarBigDoJoao(usuarioId, mesDe(agora), alvo, ordem, agente, `Registrada por ${nomeAg(agente)} pela ordem do João de ${dataHoraBR(ordem.em)}.`, agora)
}
async function criarBigDoJoao(usuarioId: string, mes: string, alvo: number, ordem: OrdemJoao, agente: string, motivo: string, agora: Date, rotulo: { operacao?: string; unidade?: string } = {}) {
  const atual = await atuaisDoMes(usuarioId, agora)
  const conta: ContaJoao = { decididaPor: 'JOAO', ordem, recorrente: true, chave: 'BIG', vendasNoMes: atual.VENDA, ...rotulo }
  return prisma.$transaction(async tx => {
    await substituir(tx, { usuarioId, mes, tipo: 'BIG' }, 'Substituída pela Big Meta decidida pelo João.')
    return vista(await tx.cerebroMeta.create({ data: { usuarioId, mes, tipo: 'BIG', camada: 0, etapa: 'VENDA', alvo, norte: 'carta-dep-estrategia', comoServe: `Decisão do João: ${ordem.texto}`.slice(0, 2000), criadaPor: agente, confirmadaPor: 'JOAO', estado: 'ATIVA', conta: conta as unknown as Prisma.InputJsonValue, motivo } }))
  })
}

async function vendedorDaConta(usuarioId: string, corpo: Record<string, unknown>) {
  const id = typeof corpo.vendedorId === 'string' ? corpo.vendedorId.trim() : ''
  const nome = typeof corpo.vendedor === 'string' ? corpo.vendedor.trim() : ''
  if (!id && !nome) throw new ErroCerebro(400, 'Diga a pessoa: vendedorId ou vendedor (nome).')
  const ativos = await prisma.vendedor.findMany({ where: { usuarioId, ativo: true, ...(id ? { id } : {}) }, select: { id: true, nome: true } })
  const achados = id ? ativos : ativos.filter(v => v.nome.trim().toLowerCase().split(/\s+/)[0] === nome.toLowerCase().split(/\s+/)[0] || v.nome.trim().toLowerCase() === nome.toLowerCase())
  if (!achados.length) throw new ErroCerebro(404, `Pessoa ativa não encontrada na conta: ${id || nome}.`)
  if (achados.length > 1) throw new ErroCerebro(409, `Mais de uma pessoa ativa com o nome "${nome}": diga o vendedorId (${achados.map(a => a.id).join(', ')}).`)
  return achados[0]
}

/** O agente registra uma micrometa decidida pelo João, amarrada numa meta ATIVA do mês:
 *  RITMO_DIA (vendas por dia), PESSOA (vendas no mês de uma pessoa) ou CONVERSAO (etapa da jornada com o número
 *  tirado da conversão real; o alvo NÃO é informado — sai da conta; sem conversão medida, fica NAO_FECHA). */
export async function registrarMicrometaDoJoao(agente: Agente, corpo: Record<string, unknown>, agora = new Date()) {
  const pai = await prisma.cerebroMeta.findUnique({ where: { id: String(corpo.paiId ?? '').trim() } })
  if (!pai) throw new ErroCerebro(404, 'Meta de cima não encontrada')
  if (pai.estado !== 'ATIVA') throw new ErroCerebro(409, 'A micrometa amarra numa meta ATIVA.')
  if (pai.mes !== mesDe(agora)) throw new ErroCerebro(409, 'A meta de cima é de outro mês.')
  const tipo = String(corpo.tipo ?? '').trim().toUpperCase() as TipoMicroJoao
  if (!TIPOS_MICRO_DO_JOAO.includes(tipo)) throw new ErroCerebro(400, `tipo deve ser um de: ${TIPOS_MICRO_DO_JOAO.join(', ')}`)
  const ordem = ordemDoJoao(corpo.ordemJoao)
  return criarMicroDoJoao(pai, tipo, corpo, ordem, agente, `Registrada por ${nomeAg(agente)} pela ordem do João de ${dataHoraBR(ordem.em)}.`, agora)
}
async function criarMicroDoJoao(pai: Linha, tipo: TipoMicroJoao, corpo: Record<string, unknown>, ordem: OrdemJoao, agente: string, motivo: string, agora: Date) {
  const base = { usuarioId: pai.usuarioId, mes: pai.mes, tipo: 'MICRO', camada: pai.camada + 1, paiId: pai.id, norte: pai.norte, criadaPor: agente, confirmadaPor: 'JOAO', motivo }
  const joao = { decididaPor: 'JOAO' as const, ordem, recorrente: true as const }
  let etapa = 'VENDA', alvo: number, conta: ContaJoao
  if (tipo === 'RITMO_DIA') {
    alvo = inteiro(corpo.alvo, 'alvo', 1000)
    conta = { ...joao, chave: 'RITMO_DIA', ...contaRitmo(pai.alvo, alvo, pai.mes) }
  } else if (tipo === 'PESSOA') {
    alvo = inteiro(corpo.alvo, 'alvo', 10000)
    const v = await vendedorDaConta(pai.usuarioId, corpo)
    const outras = await prisma.cerebroMeta.findMany({ where: { paiId: pai.id, estado: 'ATIVA', conta: { path: ['chave'], string_starts_with: 'PESSOA:' } }, select: { alvo: true, conta: true } })
    const soma = outras.filter(o => (o.conta as ContaJoao).vendedorId !== v.id).reduce((n, o) => n + o.alvo, 0) + alvo
    conta = { ...joao, chave: `PESSOA:${v.id}`, vendedorId: v.id, vendedorNome: v.nome, somaDasPessoas: soma,
      explicacao: soma >= pai.alvo ? `As pessoas somam ${soma}, cobre a meta de cima (${pai.alvo}).` : `As pessoas somam ${soma} até aqui; a meta de cima pede ${pai.alvo}.` }
  } else {
    etapa = String(corpo.etapa ?? '').trim().toUpperCase()
    if (idx(etapa) < 0 || etapa === 'VENDA' || idx(etapa) >= idx(pai.etapa)) throw new ErroCerebro(400, `etapa deve vir antes de ${NOME_ETAPA[pai.etapa as Etapa] ?? pai.etapa} na jornada: ${ETAPAS.filter(e => idx(e) < idx(pai.etapa)).join(', ')}`)
    if (corpo.alvo != null) throw new ErroCerebro(400, 'Na micrometa por conversão o alvo não é informado: ele sai da conversão real medida.')
    const [conv, atual] = await Promise.all([conversoesReais(pai.usuarioId, agora), atuaisDoMes(pai.usuarioId, agora)])
    const c = fazerConta({ etapa: pai.etapa, alvo: pai.alvo }, etapa, 1, conv, atual)
    conta = { ...joao, chave: `CONVERSAO:${etapa}`, ...c }
    if (c.necessario == null) {
      const anotada = await prisma.cerebroMeta.create({ data: { ...base, etapa, alvo: 1, conta: conta as unknown as Prisma.InputJsonValue, estado: 'NAO_FECHA' } })
      throw new ErroCerebro(422, `${c.explicacao} (anotada como ${anotada.id})`)
    }
    alvo = c.necessario
    const cadeia = c.passos.map(x => `${x.nome} ${String(x.conversao).replace('.', ',')}%`).join(' × ')
    conta = { ...conta, alvo, fecha: true, explicacao: `Pela conversão real dos últimos 90 dias (${cadeia}): ${pai.alvo} em ${NOME_ETAPA[pai.etapa as Etapa] ?? pai.etapa} pedem ${alvo} em ${NOME_ETAPA[etapa as Etapa]}.` }
  }
  return prisma.$transaction(async tx => {
    await substituir(tx, { usuarioId: pai.usuarioId, mes: pai.mes, tipo: 'MICRO', conta: { path: ['chave'], equals: conta.chave } }, 'Substituída por micrometa nova decidida pelo João.')
    return vista(await tx.cerebroMeta.create({ data: { ...base, etapa, alvo, conta: conta as unknown as Prisma.InputJsonValue, estado: 'ATIVA' } }))
  })
}

/** Rotina do dia: no mês novo, a Big Meta do João (e as micrometas dele) renovam com a mesma ordem. Idempotente. */
export async function renovarMetasDoJoao(agora = new Date()) {
  const mes = mesDe(agora)
  const ultimas = await prisma.cerebroMeta.findMany({ where: { tipo: 'BIG', estado: 'ATIVA', mes: { lt: mes }, conta: { path: ['decididaPor'], equals: 'JOAO' } }, orderBy: { mes: 'desc' } })
  let renovadas = 0, microRenovadas = 0, microNaoEntraram = 0
  const vistas = new Set<string>()
  for (const big of ultimas) {
    if (vistas.has(big.usuarioId)) continue
    vistas.add(big.usuarioId)
    const ja = await prisma.cerebroMeta.count({ where: { usuarioId: big.usuarioId, mes, tipo: 'BIG', estado: { in: ['ATIVA', 'PROPOSTA'] } } })
    const cj = contaJoao(big)
    if (ja || !cj?.recorrente) continue
    const rot = { ...(typeof cj.operacao === 'string' ? { operacao: cj.operacao } : {}), ...(typeof cj.unidade === 'string' ? { unidade: cj.unidade } : {}) }
    const nova = await criarBigDoJoao(big.usuarioId, mes, big.alvo, cj.ordem, 'ROTINA', `Renovada em ${mes}: a decisão do João (${dataHoraBR(cj.ordem.em)}) vale todo mês.`, agora, rot)
    renovadas++
    const pai = (await prisma.cerebroMeta.findUnique({ where: { id: nova.id } }))!
    for (const m of await prisma.cerebroMeta.findMany({ where: { paiId: big.id, estado: 'ATIVA', tipo: 'MICRO' }, orderBy: { criadoEm: 'asc' } })) {
      const mc = contaJoao(m)
      if (!mc?.recorrente) continue
      const tipo: TipoMicroJoao = mc.chave === 'RITMO_DIA' ? 'RITMO_DIA' : mc.chave.startsWith('PESSOA:') ? 'PESSOA' : 'CONVERSAO'
      const corpo = tipo === 'CONVERSAO' ? { etapa: m.etapa } : tipo === 'PESSOA' ? { alvo: m.alvo, vendedorId: mc.vendedorId } : { alvo: m.alvo }
      try { await criarMicroDoJoao(pai, tipo, corpo, mc.ordem, 'ROTINA', `Renovada em ${mes} pela decisão do João.`, agora); microRenovadas++ } catch { microNaoEntraram++ }
    }
  }
  return { bigMetasRenovadas: renovadas, micrometasRenovadas: microRenovadas, micrometasQueNaoEntraram: microNaoEntraram }
}

const dataHoraBR = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Belem', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))

// ---------- Cadastro pelo próprio João (tela do 01 Estratégia, 29/12) ----------
// O João cadastra e edita a Big Meta e as micrometas na tela, com o login dele (vale para qualquer operação: cada
// conta tem as suas). Editar é cadastrar de novo: a anterior fica SUBSTITUIDA (histórico), nada é apagado.
const ordemDaTela = (o: string, agora: Date): OrdemJoao => ({ texto: `Cadastrada pelo João na tela do 01 Estratégia: ${o}`, em: agora.toISOString() })

export async function cadastrarBigMetaPeloDono(usuarioId: string, papel: string, corpo: Record<string, unknown>, agora = new Date()) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'A Big Meta é cadastrada pelo dono.')
  // Aceita os dois formatos: a tela do 01 ({ vendas }) e o cartão da esfera ({ operacao, valor, unidade, mes }).
  const alvo = inteiro(corpo.vendas ?? corpo.valor, corpo.vendas != null ? 'vendas' : 'valor', 10000)
  const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const unidade = texto(corpo.unidade, 40), operacao = texto(corpo.operacao, 80)
  // A Big Meta conta vendas. Faturamento, receita e margem ficam de fora até o João definir a trava.
  if (/r\$|reais|fatura|receita|margem|lucro|dinheiro/i.test(unidade)) throw new ErroCerebro(400, 'A Big Meta conta vendas (unidades vendidas). Faturamento, receita e margem ficam de fora até o João definir a trava.')
  const mes = mesDe(agora)
  if (corpo.mes != null && String(corpo.mes).trim() !== mes) throw new ErroCerebro(400, `Cadastre a Big Meta do mês atual (${mes}); ela renova sozinha todo mês.`)
  const rotulo = { ...(operacao ? { operacao } : {}), ...(unidade ? { unidade } : {}) }
  const desc = `${alvo} ${unidade || 'vendas'} por mês, todo mês${operacao ? ` (${operacao})` : ''}`
  return criarBigDoJoao(usuarioId, mes, alvo, ordemDaTela(desc, agora), 'JOAO', 'Cadastrada pelo João no 01 Estratégia.', agora, rotulo)
}

export async function cadastrarMicrometaPeloDono(usuarioId: string, papel: string, corpo: Record<string, unknown>, agora = new Date()) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'As micrometas da Big Meta são cadastradas pelo dono.')
  const pai = await prisma.cerebroMeta.findFirst({ where: { id: String(corpo.paiId ?? '').trim(), usuarioId } })
  if (!pai) throw new ErroCerebro(404, 'Meta de cima não encontrada')
  if (pai.estado !== 'ATIVA') throw new ErroCerebro(409, 'A micrometa amarra numa meta ATIVA.')
  if (pai.mes !== mesDe(agora)) throw new ErroCerebro(409, 'A meta de cima é de outro mês.')
  const tipo = String(corpo.tipo ?? '').trim().toUpperCase() as TipoMicroJoao
  if (!TIPOS_MICRO_DO_JOAO.includes(tipo)) throw new ErroCerebro(400, `tipo deve ser um de: ${TIPOS_MICRO_DO_JOAO.join(', ')}`)
  const descr = tipo === 'RITMO_DIA' ? `${corpo.alvo} por dia` : tipo === 'PESSOA' ? `${corpo.alvo} no mês para a pessoa` : `etapa ${String(corpo.etapa ?? '')} pela conversão real`
  return criarMicroDoJoao(pai, tipo, corpo, ordemDaTela(descr, agora), 'JOAO', 'Cadastrada pelo João na tela do 01 Estratégia.', agora)
}

/** Para o formulário: as pessoas ativas que vendem (id e nome). */
export async function pessoasParaMetas(usuarioId: string) {
  return prisma.vendedor.findMany({ where: { usuarioId, ativo: true, papel: 'VENDEDOR' }, select: { id: true, nome: true }, orderBy: { nome: 'asc' } })
}
