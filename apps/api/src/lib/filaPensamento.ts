// Fila de pensamento — IA sem custo novo, etapa 2 (ordem do João: nada de API paga no sistema).
// O que o sistema não responde pela regra vira um pedido nesta fila. O Ultron (no dia a dia, pelo
// vigia dele) ou o Claude (quando o João abre conversa) pensam pelo canal e devolvem a resposta.
//
// Travas:
// - o pacote sai PROTEGIDO: sem campo financeiro, sem R$ aberto, sem CPF e sem data de nascimento;
// - a resposta só entra se passar nas checagens (proteção e números iguais aos do pacote); a
//   recusada fica registrada com o motivo, nada é apagado;
// - prazo honesto por tipo de pedido, com alerta quando estoura e expiração depois (a resposta
//   pela regra continua valendo na tela; nenhuma tela depende da fila);
// - medição de pedidos e prazos;
// - este módulo NÃO envia nada a ninguém: não fala com WhatsApp, e-mail nem cliente. A resposta
//   fica guardada aqui para a tela de quem pediu (o teste test:fila confere os imports).
import { createHash } from 'crypto'
import { Prisma, type FilaPensamento } from '@prisma/client'
import { prisma } from './prisma'
import { mascararSensivel } from './mascarar'
import { numerosConferem, numerosPermitidos, semDadosPessoais, semDinheiro } from './smIA'

export const TIPOS_PEDIDO = ['PERGUNTA', 'LEITURA', 'LACUNA'] as const
export type TipoPedido = (typeof TIPOS_PEDIDO)[number]
export const AGENTES = ['ULTRON', 'CLAUDE'] as const
export type Agente = (typeof AGENTES)[number]
export const SITUACOES = ['ABERTA', 'EM_ANDAMENTO', 'RESPONDIDA', 'EXPIRADA'] as const
const EM_ABERTO = ['ABERTA', 'EM_ANDAMENTO']

const HORA = 3_600_000
/** Prazo honesto (o que a tela promete) e expiração (quando a fila desiste) por tipo de pedido. */
export const PRAZOS: Record<TipoPedido, { prazoH: number; expiraH: number; texto: string }> = {
  PERGUNTA: { prazoH: 4, expiraH: 48, texto: 'até 4 horas (fora do horário pode passar disso)' },
  LEITURA: { prazoH: 24, expiraH: 72, texto: 'até 1 dia' },
  LACUNA: { prazoH: 72, expiraH: 14 * 24, texto: 'até 3 dias' },
}
const MAX_PEDIDO = 2000
const MAX_PACOTE = 60_000
const MAX_RESPOSTA = 4000

export class ErroFila extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); this.name = 'ErroFila' }
}

// ---------- Proteção do pacote ----------

/** Texto protegido: sem valores em dinheiro, CPF e data de nascimento. */
export function textoProtegido(t: string): string {
  return mascararSensivel(semDinheiro(t))
}

/** Pacote protegido: tira campos financeiros e protege cada texto, em qualquer profundidade. */
export function pacoteProtegido(v: unknown): unknown {
  const semValores = semDinheiro(v)
  const proteger = (x: unknown): unknown => {
    if (typeof x === 'string') return mascararSensivel(x)
    if (Array.isArray(x)) return x.map(proteger)
    if (x && typeof x === 'object' && !(x instanceof Date)) return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, proteger(y)]))
    return x
  }
  return proteger(semValores)
}

// ---------- Checagens da resposta ----------

const DINHEIRO_NA_RESPOSTA = /R\$\s*\d|\b\d+(?:[.,]\d+)*\s*(?:reais|real)\b/i

/** Confere a resposta antes de aceitar: proteção (sem R$, CPF, nascimento) e números do pacote. */
export function conferirResposta(texto: string, pacote: unknown, pedido: string): { ok: true } | { ok: false; motivo: string } {
  const t = texto.trim()
  if (!t) return { ok: false, motivo: 'resposta vazia' }
  if (t.length > MAX_RESPOSTA) return { ok: false, motivo: `resposta maior que ${MAX_RESPOSTA} caracteres` }
  if (DINHEIRO_NA_RESPOSTA.test(t)) return { ok: false, motivo: 'a resposta tem valor em dinheiro aberto (R$ ou reais)' }
  if (semDadosPessoais(t) !== t || mascararSensivel(t) !== t) return { ok: false, motivo: 'a resposta tem CPF, data de nascimento ou valor sensível' }
  if (!numerosConferem(t, numerosPermitidos(pacote, pedido))) return { ok: false, motivo: 'a resposta tem número que não está no pacote' }
  return { ok: true }
}

export interface AchadoPesquisa { enunciado: string; resumo: string; quandoUsar: string; limites: string; hipotese: string; fontes: string[] }
/** Formato que a resposta de uma LACUNA precisa seguir (vai no pacote para o agente). */
export const FORMATO_ACHADO = 'Responda só com JSON: {"enunciado":"uma frase com a ideia central","resumo":"até três frases","quandoUsar":"uma frase","limites":"uma frase","hipotese":"Hipótese: como testar na loja","fontes":["https://endereço exato consultado"]}'

/** Pesquisa de lacuna: JSON com a ideia central e ao menos uma fonte https; tudo passa pela proteção (P1). */
export function conferirAchado(texto: string): { ok: true; achado: AchadoPesquisa } | { ok: false; motivo: string } {
  const t = texto.trim()
  const ini = t.indexOf('{'), fim = t.lastIndexOf('}')
  let j: Record<string, unknown>
  try { j = ini >= 0 && fim > ini ? JSON.parse(t.slice(ini, fim + 1)) : {} } catch { return { ok: false, motivo: 'a pesquisa precisa vir no formato JSON pedido no pacote' } }
  const campo = (k: string, n: number) => String(j[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
  const achado: AchadoPesquisa = { enunciado: campo('enunciado', 240), resumo: campo('resumo', 600), quandoUsar: campo('quandoUsar', 300), limites: campo('limites', 300), hipotese: campo('hipotese', 300), fontes: [] }
  if (!achado.enunciado) return { ok: false, motivo: 'a pesquisa precisa do enunciado (a ideia central)' }
  for (const u of Array.isArray(j.fontes) ? j.fontes.map(String) : []) {
    try { const url = new URL(u.trim()); if (url.protocol === 'https:' && !achado.fontes.includes(url.href)) achado.fontes.push(url.href) } catch { /* endereço inválido fica fora */ }
  }
  achado.fontes = achado.fontes.slice(0, 4)
  if (!achado.fontes.length) return { ok: false, motivo: 'a pesquisa precisa de ao menos uma fonte https' }
  const textos = [achado.enunciado, achado.resumo, achado.quandoUsar, achado.limites, achado.hipotese].join('\n')
  if (DINHEIRO_NA_RESPOSTA.test(textos)) return { ok: false, motivo: 'a pesquisa tem valor em dinheiro aberto (R$ ou reais)' }
  if (semDadosPessoais(textos) !== textos || mascararSensivel(textos) !== textos) return { ok: false, motivo: 'a pesquisa tem CPF, data de nascimento ou valor sensível' }
  return { ok: true, achado }
}

// ---------- Vista ----------

const atrasada = (f: Pick<FilaPensamento, 'situacao' | 'prazoEm' | 'respondidoEm'>, agora: Date) =>
  EM_ABERTO.includes(f.situacao) ? f.prazoEm < agora : f.situacao === 'RESPONDIDA' && !!f.respondidoEm && f.respondidoEm > f.prazoEm

/** O que a pessoa que pediu vê (sem o pacote). */
export function vistaPedido(f: FilaPensamento, agora = new Date()) {
  return {
    id: f.id, tipo: f.tipo, pedido: f.pedido, situacao: f.situacao, origem: f.origem,
    criadoEm: f.criadoEm.toISOString(), numerosDe: f.numerosDe.toISOString(),
    prazoEm: f.prazoEm.toISOString(), expiraEm: f.expiraEm.toISOString(),
    prazoTexto: PRAZOS[f.tipo as TipoPedido]?.texto ?? null,
    atrasada: atrasada(f, agora),
    resposta: f.situacao === 'RESPONDIDA' ? f.resposta : null,
    respondidoPor: f.respondidoPor, respondidoEm: f.respondidoEm?.toISOString() ?? null,
  }
}

/** O que o agente vê pela chave de serviço: o pedido, o pacote protegido e as recusas anteriores. */
function vistaServico(f: FilaPensamento, agora: Date) {
  const recusas = Array.isArray(f.recusas) ? f.recusas : []
  return {
    ...vistaPedido(f, agora), usuarioId: f.usuarioId, papel: f.papel, pacote: f.pacote,
    assumidoPor: f.assumidoPor, assumidoEm: f.assumidoEm?.toISOString() ?? null, recusas,
  }
}

// ---------- Pedir ----------

export interface NovoPedido {
  usuarioId: string; pedidoPor: string; papel: string; tipo: TipoPedido
  pedido: string; fatos?: unknown; numerosDe?: Date; origem?: string | null
}

/** Cria o pedido (ou devolve o mesmo pedido que já está em aberto, sem duplicar). */
export async function pedirPensamento(p: NovoPedido, agora = new Date()) {
  if (!(TIPOS_PEDIDO as readonly string[]).includes(p.tipo)) throw new ErroFila(400, 'Tipo deve ser PERGUNTA, LEITURA ou LACUNA')
  const pedido = textoProtegido(String(p.pedido ?? '').replace(/\s+/g, ' ').trim()).slice(0, MAX_PEDIDO)
  if (pedido.length < 3) throw new ErroFila(400, 'Escreva o pedido')
  const pacote = pacoteProtegido(p.fatos ?? {}) as Prisma.InputJsonValue
  const json = JSON.stringify(pacote)
  if (json.length > MAX_PACOTE) throw new ErroFila(413, 'Pacote de números grande demais para a fila')
  const pacoteHash = createHash('sha256').update(`${p.tipo}|${pedido}|${json}`).digest('hex').slice(0, 16)
  const igual = await prisma.filaPensamento.findFirst({ where: { usuarioId: p.usuarioId, pedidoPor: p.pedidoPor, pacoteHash, situacao: { in: EM_ABERTO } } })
  if (igual) return { ...vistaPedido(igual, agora), repetido: true }
  const prazo = PRAZOS[p.tipo]
  const criado = await prisma.filaPensamento.create({
    data: {
      usuarioId: p.usuarioId, pedidoPor: p.pedidoPor, papel: p.papel, tipo: p.tipo, pedido, pacote, pacoteHash,
      numerosDe: p.numerosDe ?? agora, origem: p.origem?.slice(0, 80) ?? null, criadoEm: agora,
      prazoEm: new Date(agora.getTime() + prazo.prazoH * HORA), expiraEm: new Date(agora.getTime() + prazo.expiraH * HORA),
    },
  })
  return { ...vistaPedido(criado, agora), repetido: false }
}

/** Pedidos da própria pessoa, mais novos primeiro. */
export async function meusPedidos(usuarioId: string, pessoa: string, agora = new Date()) {
  await atualizarPrazos(agora)
  const itens = await prisma.filaPensamento.findMany({ where: { usuarioId, pedidoPor: pessoa }, orderBy: { criadoEm: 'desc' }, take: 30 })
  return itens.map(f => vistaPedido(f, agora))
}

// ---------- Prazos: alerta e expiração ----------

/** Marca o atraso (com alerta, uma vez) e expira o que passou do limite. Roda na rotina de hora e antes das leituras. */
export async function atualizarPrazos(agora = new Date()) {
  const expiradas = await prisma.filaPensamento.updateMany({
    where: { situacao: { in: EM_ABERTO }, expiraEm: { lt: agora } },
    data: { situacao: 'EXPIRADA', expiradoEm: agora },
  })
  const atrasadas = await prisma.filaPensamento.findMany({
    where: { situacao: { in: EM_ABERTO }, prazoEm: { lt: agora }, atrasoAvisadoEm: null },
    select: { id: true, tipo: true, prazoEm: true, usuarioId: true },
  })
  if (atrasadas.length) {
    await prisma.filaPensamento.updateMany({ where: { id: { in: atrasadas.map(a => a.id) } }, data: { atrasoAvisadoEm: agora } })
    for (const a of atrasadas) console.warn('[fila-pensamento-prazo-estourado]', JSON.stringify({ id: a.id, tipo: a.tipo, prazoEm: a.prazoEm.toISOString(), conta: a.usuarioId }))
  }
  if (expiradas.count) console.warn('[fila-pensamento-expirada]', JSON.stringify({ quantos: expiradas.count }))
  return { filaAtrasadas: atrasadas.length, filaExpiradas: expiradas.count }
}

// ---------- Lado do agente (chave de serviço) ----------

export function agenteValido(v: unknown): Agente {
  const a = String(v ?? '').trim().toUpperCase()
  if (!(AGENTES as readonly string[]).includes(a)) throw new ErroFila(400, 'agente deve ser ULTRON ou CLAUDE')
  return a as Agente
}

/** Pedidos em aberto (todas as contas), o prazo mais perto primeiro. */
export async function pedidosAbertos(agora = new Date(), limite = 20) {
  await atualizarPrazos(agora)
  const itens = await prisma.filaPensamento.findMany({ where: { situacao: { in: EM_ABERTO } }, orderBy: { prazoEm: 'asc' }, take: Math.max(1, Math.min(50, limite)) })
  return itens.map(f => vistaServico(f, agora))
}

/** O agente assume o pedido (fica EM_ANDAMENTO com o nome dele; o outro não responde por cima). */
export async function assumirPedido(id: string, agente: Agente, agora = new Date()) {
  await atualizarPrazos(agora)
  const r = await prisma.filaPensamento.updateMany({
    where: { id, OR: [{ situacao: 'ABERTA' }, { situacao: 'EM_ANDAMENTO', assumidoPor: agente }] },
    data: { situacao: 'EM_ANDAMENTO', assumidoPor: agente, assumidoEm: agora },
  })
  const f = await prisma.filaPensamento.findUnique({ where: { id } })
  if (!f) throw new ErroFila(404, 'Pedido não encontrado')
  if (!r.count) throw new ErroFila(409, f.situacao === 'EM_ANDAMENTO' ? `Pedido já assumido por ${f.assumidoPor}` : `Pedido ${f.situacao.toLowerCase()}`)
  return vistaServico(f, agora)
}

/** Recebe a resposta. Passa nas checagens → RESPONDIDA; não passa → fica registrada como recusa (422). */
export async function responderPedido(id: string, agente: Agente, texto: unknown, agora = new Date()) {
  await atualizarPrazos(agora)
  const f = await prisma.filaPensamento.findUnique({ where: { id } })
  if (!f) throw new ErroFila(404, 'Pedido não encontrado')
  if (!EM_ABERTO.includes(f.situacao)) throw new ErroFila(409, `Pedido ${f.situacao.toLowerCase()}: não recebe mais resposta`)
  if (f.situacao === 'EM_ANDAMENTO' && f.assumidoPor && f.assumidoPor !== agente) throw new ErroFila(409, `Pedido assumido por ${f.assumidoPor}`)
  const resposta = typeof texto === 'string' ? texto.trim() : ''
  const achado = f.tipo === 'LACUNA' ? conferirAchado(resposta) : null
  const conferida = achado ?? conferirResposta(resposta, f.pacote, f.pedido)
  if (!conferida.ok) {
    const recusas = [...(Array.isArray(f.recusas) ? f.recusas : []), { em: agora.toISOString(), por: agente, motivo: conferida.motivo }]
    await prisma.filaPensamento.update({ where: { id }, data: { recusas: recusas as Prisma.InputJsonValue } })
    throw new ErroFila(422, `Resposta recusada: ${conferida.motivo}`)
  }
  // Pesquisa de lacuna: vira ficha "Investigada" na fila de aprovação do João antes de fechar o pedido.
  if (achado?.ok) {
    const { registrarAchadoDaFila } = await import('./cerebroPesquisa')
    await registrarAchadoDaFila(f, agente, achado.achado)
  }
  const r = await prisma.filaPensamento.updateMany({
    where: { id, situacao: { in: EM_ABERTO } },
    data: { situacao: 'RESPONDIDA', resposta, respondidoPor: agente, respondidoEm: agora, assumidoPor: f.assumidoPor ?? agente, assumidoEm: f.assumidoEm ?? agora },
  })
  if (!r.count) throw new ErroFila(409, 'Pedido mudou de situação enquanto a resposta chegava')
  return vistaServico((await prisma.filaPensamento.findUnique({ where: { id } }))!, agora)
}

// ---------- Medição ----------

/** Pedidos e prazos dos últimos `dias` (de uma conta, ou de todas para o agente). */
export async function medirFila(usuarioId: string | null, agora = new Date(), dias = 30) {
  await atualizarPrazos(agora)
  const desde = new Date(agora.getTime() - dias * 24 * HORA)
  const itens = await prisma.filaPensamento.findMany({
    where: { ...(usuarioId ? { usuarioId } : {}), criadoEm: { gte: desde } },
    select: { tipo: true, situacao: true, criadoEm: true, prazoEm: true, respondidoEm: true, respondidoPor: true, recusas: true },
  })
  const porTipo = Object.fromEntries(TIPOS_PEDIDO.map(tipo => {
    const doTipo = itens.filter(i => i.tipo === tipo)
    const respondidas = doTipo.filter(i => i.situacao === 'RESPONDIDA' && i.respondidoEm)
    const horas = respondidas.map(i => (i.respondidoEm!.getTime() - i.criadoEm.getTime()) / HORA)
    return [tipo, {
      pedidos: doTipo.length,
      ...Object.fromEntries(SITUACOES.map(s => [s.toLowerCase(), doTipo.filter(i => i.situacao === s).length])),
      atrasadasAgora: doTipo.filter(i => EM_ABERTO.includes(i.situacao) && i.prazoEm < agora).length,
      dentroDoPrazo: respondidas.filter(i => i.respondidoEm! <= i.prazoEm).length,
      horasMediaResposta: horas.length ? Math.round(horas.reduce((a, b) => a + b, 0) / horas.length * 10) / 10 : null,
      prazoH: PRAZOS[tipo].prazoH,
    }]
  }))
  return {
    desde: desde.toISOString(), ate: agora.toISOString(), porTipo,
    total: itens.length,
    recusas: itens.reduce((n, i) => n + (Array.isArray(i.recusas) ? i.recusas.length : 0), 0),
    respondidasPor: Object.fromEntries(AGENTES.map(a => [a.toLowerCase(), itens.filter(i => i.respondidoPor === a).length])),
  }
}

// ---------- Por origem (telas) ----------

/** Última resposta aceita de uma origem da conta (ex.: a leitura comentada do mês). */
export async function ultimaRespondida(usuarioId: string, origem: string, agora = new Date()) {
  const f = await prisma.filaPensamento.findFirst({ where: { usuarioId, origem, situacao: 'RESPONDIDA' }, orderBy: { respondidoEm: 'desc' } })
  return f ? vistaPedido(f, agora) : null
}

/** Pedido em aberto de uma origem da conta (ou null). */
export async function pedidoEmAberto(usuarioId: string, origem: string, agora = new Date()) {
  await atualizarPrazos(agora)
  const f = await prisma.filaPensamento.findFirst({ where: { usuarioId, origem, situacao: { in: EM_ABERTO } }, orderBy: { criadoEm: 'desc' } })
  return f ? vistaPedido(f, agora) : null
}

/** Pedidos em aberto da conta cujas origens começam com o prefixo, por origem. */
export async function abertosPorOrigem(usuarioId: string, prefixo: string, agora = new Date()) {
  await atualizarPrazos(agora)
  const itens = await prisma.filaPensamento.findMany({ where: { usuarioId, origem: { startsWith: prefixo }, situacao: { in: EM_ABERTO } } })
  return new Map(itens.map(f => [f.origem!, vistaPedido(f, agora)]))
}
