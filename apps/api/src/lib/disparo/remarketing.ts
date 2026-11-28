// Remarketing na mesma campanha (28/11): quem recebeu e não respondeu ganha outra mensagem, com outro
// material, sem criar campanha nova. Cada rodada fica guardada no conteúdo da campanha (passos 1000+),
// a fila é a mesma do envio (ritmo, limites do número, janela de horário) e as regras de envio são
// conferidas de novo na hora de cada mensagem (descadastro, bloqueio, autorização, comprou, vendedor
// assumiu). Nada é reenviado a quem respondeu, pediu para sair ou ainda tem mensagem na fila.
import { randomUUID } from 'crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../prisma'
import { ErroDisparo, evento } from './motor'
import { comTrava } from './travas'
import { PASSO_REMARKETING, rodadaDoPasso, type Conteudo, type Passo, type RodadaRemarketing } from './regras'

const HORA = 3_600_000
/** Estados em que dá para fazer remarketing: enviando, pausada ou já concluída. */
export const ESTADOS_REMARKETING = ['RUNNING', 'PAUSED', 'COMPLETED', 'COMPLETED_WITH_ERRORS']
export const MAX_RODADAS = 5

export interface Candidato { id: string; nome: string | null; telefone: string; ultimaEm: Date | null; assistenteId: string | null }

/**
 * Quem pode receber o remarketing agora: destinatário desta versão que terminou a sequência (ou a
 * rodada anterior) sem responder, recebeu pelo menos uma mensagem, não pediu para sair e não tem nada
 * na fila. "prontos" = a última mensagem saiu há pelo menos `esperaHoras`.
 */
export async function candidatosRemarketing(campanhaId: string, esperaHoras: number, agora = new Date()) {
  const c = await prisma.disparoCampanha.findUnique({ where: { id: campanhaId }, select: { versao: true } })
  if (!c) throw new ErroDisparo('Campanha não encontrada', 404)
  const ds = await prisma.disparoDestinatario.findMany({
    where: {
      campanhaId, versao: c.versao, status: 'CONCLUIDO', respondeuEm: null, NOT: { telefone: { startsWith: 'ig:' } },
      mensagens: { some: { aceitaEm: { not: null } }, none: { status: { in: ['AGENDADA', 'ENVIANDO', 'DESCONHECIDO'] } } },
    },
    select: { id: true, nome: true, telefone: true, mensagens: { where: { aceitaEm: { not: null } }, orderBy: { aceitaEm: 'desc' }, take: 1, select: { aceitaEm: true, assistenteId: true } } },
    orderBy: { criadoEm: 'asc' },
  })
  const sairam = ds.length ? new Set((await prisma.disparoEvento.findMany({ where: { campanhaId, tipo: 'DESCADASTRO', destinatarioId: { in: ds.map(d => d.id) } }, select: { destinatarioId: true } })).map(e => e.destinatarioId)) : new Set<string | null>()
  const todos: Candidato[] = ds.filter(d => !sairam.has(d.id)).map(d => ({ id: d.id, nome: d.nome, telefone: d.telefone, ultimaEm: d.mensagens[0]?.aceitaEm ?? null, assistenteId: d.mensagens[0]?.assistenteId ?? null }))
  const limite = agora.getTime() - Math.max(0, esperaHoras) * HORA
  const prontos = todos.filter(d => d.ultimaEm && d.ultimaEm.getTime() <= limite)
  return { todos, prontos, aguardando: todos.length - prontos.length }
}

/** As rodadas já feitas, com o resultado de cada uma (enviadas, na fila, quem respondeu depois). */
export async function rodadasRemarketing(campanhaId: string) {
  const c = await prisma.disparoCampanha.findUnique({ where: { id: campanhaId }, select: { conteudo: true } })
  const rodadas = ((c?.conteudo ?? {}) as unknown as Conteudo).remarketing ?? []
  if (!rodadas.length) return []
  const ms = await prisma.disparoMensagem.findMany({
    where: { campanhaId, passo: { gte: PASSO_REMARKETING } },
    select: { passo: true, status: true, destinatarioId: true, aceitaEm: true, destinatario: { select: { respondeuEm: true } } },
  })
  return rodadas.map((r, i) => {
    const desta = ms.filter(m => rodadaDoPasso(m.passo) === i)
    const pessoas = new Map<string, { recebeu: boolean; respondeu: boolean }>()
    for (const m of desta) {
      const p = pessoas.get(m.destinatarioId) ?? { recebeu: false, respondeu: false }
      if (m.aceitaEm) p.recebeu = true
      // Respondeu depois de receber esta rodada (a resposta é ligada ao destinatário).
      if (m.aceitaEm && m.destinatario.respondeuEm && m.destinatario.respondeuEm >= m.aceitaEm) p.respondeu = true
      pessoas.set(m.destinatarioId, p)
    }
    const conta = (st: string[]) => desta.filter(m => st.includes(m.status)).length
    return {
      id: r.id, numero: i + 1, criadoEm: r.criadoEm, autorNome: r.autorNome, passos: r.passos, esperaHoras: r.esperaHoras, alvos: r.alvos,
      status: r.status ?? 'ATIVA', solicitadoPorNome: r.solicitadoPorNome ?? null, aprovadoPorNome: r.aprovadoPorNome ?? null, recusadoPorNome: r.recusadoPorNome ?? null, recusaMotivo: r.recusaMotivo ?? null,
      enviadas: desta.filter(m => m.aceitaEm).length, naFila: conta(['AGENDADA', 'ENVIANDO']), naoEnviadas: conta(['PULADA', 'CANCELADA']), falhas: conta(['FALHOU', 'DESCONHECIDO']),
      receberam: [...pessoas.values()].filter(p => p.recebeu).length, responderam: [...pessoas.values()].filter(p => p.respondeu).length,
    }
  })
}

type CampanhaRmk = { id: string; usuarioId: string; status: string; canal: string | null; conteudo: Prisma.JsonValue; assistenteId: string | null }
const ativa = (r: RodadaRemarketing) => (r.status ?? 'ATIVA') !== 'RECUSADA'

async function lerCampanha(campanhaId: string): Promise<{ c: CampanhaRmk; conteudo: Conteudo; rodadas: RodadaRemarketing[] }> {
  const c = await prisma.disparoCampanha.findUnique({ where: { id: campanhaId }, select: { id: true, usuarioId: true, status: true, canal: true, conteudo: true, assistenteId: true } })
  if (!c) throw new ErroDisparo('Campanha não encontrada', 404)
  if ((c.canal ?? 'WHATSAPP') !== 'WHATSAPP') throw new ErroDisparo('O remarketing é só para campanhas de WhatsApp')
  if (!ESTADOS_REMARKETING.includes(c.status)) throw new ErroDisparo('Dá para fazer remarketing depois que a campanha começou a enviar (e antes de cancelar ou arquivar)', 409)
  const conteudo = (c.conteudo ?? { passos: [] }) as unknown as Conteudo
  return { c, conteudo, rodadas: conteudo.remarketing ?? [] }
}

/**
 * Põe a rodada `indice` para enviar: a 1ª mensagem de cada pessoa pronta entra na fila (pelo mesmo número
 * que falou com ela) e, se a campanha já tinha concluído, ela volta a enviar. As rodadas guardadas
 * substituem as do conteúdo na mesma transação.
 */
async function ativarRodada(x: { c: CampanhaRmk; conteudo: Conteudo; rodadas: RodadaRemarketing[] }, indice: number, autorNome: string | null, agora: Date) {
  const { c, conteudo } = x
  const rodada = x.rodadas[indice]
  const { prontos } = await candidatosRemarketing(c.id, rodada.esperaHoras, agora)
  if (!prontos.length) throw new ErroDisparo('Ninguém para o remarketing agora: quem não respondeu ainda está na espera escolhida ou tem mensagem na fila.', 409)
  const base = PASSO_REMARKETING * (indice + 1)
  const primeiro = rodada.passos[0]
  const rodadas = x.rodadas.map((r, i) => (i === indice ? { ...r, alvos: prontos.length } : r))
  await prisma.$transaction(async tx => {
    await tx.disparoCampanha.update({ where: { id: c.id }, data: { conteudo: { ...conteudo, remarketing: rodadas } as unknown as Prisma.InputJsonValue } })
    for (let i = 0; i < prontos.length; i += 500) {
      const lote = prontos.slice(i, i + 500)
      // Só quem continua "concluído e sem resposta" neste instante (uma resposta pode ter chegado agora).
      await tx.disparoDestinatario.updateMany({ where: { id: { in: lote.map(d => d.id) }, status: 'CONCLUIDO', respondeuEm: null }, data: { status: 'EM_ANDAMENTO' } })
      const ativos = new Set((await tx.disparoDestinatario.findMany({ where: { id: { in: lote.map(d => d.id) }, status: 'EM_ANDAMENTO' }, select: { id: true } })).map(d => d.id))
      await tx.disparoMensagem.createMany({
        data: lote.filter(d => ativos.has(d.id)).map(d => ({ campanhaId: c.id, destinatarioId: d.id, passo: base, chave: `${c.id}:${d.id}:${base}`, assistenteId: d.assistenteId ?? c.assistenteId!, tipo: primeiro.tipo, midiaId: primeiro.midiaId ?? null, enviarApos: agora })),
        skipDuplicates: true,
      })
    }
  }, { timeout: 60_000 })
  await evento({ usuarioId: c.usuarioId, campanhaId: c.id, tipo: 'REMARKETING', descricao: `Remarketing ${indice + 1}: ${prontos.length} contato(s) que não responderam vão receber ${rodada.passos.length === 1 ? 'uma mensagem nova' : `${rodada.passos.length} mensagens novas`}${rodada.solicitadoPorNome && rodada.aprovadoPorNome ? ` (pedido por ${rodada.solicitadoPorNome}, aprovado por ${rodada.aprovadoPorNome})` : ''}`, autorNome, dados: { rodada: rodadas[indice] as unknown as Prisma.InputJsonValue } })
  // Concluída volta a enviar; pausada continua pausada (as mensagens esperam o "Retomar").
  // A regra geral não deixa uma concluída voltar a enviar; aqui é a única exceção, com registro próprio.
  if (c.status === 'COMPLETED' || c.status === 'COMPLETED_WITH_ERRORS') {
    const ok = await prisma.disparoCampanha.updateMany({ where: { id: c.id, status: c.status }, data: { status: 'RUNNING', concluidaEm: null, erro: null } })
    if (ok.count) await evento({ usuarioId: c.usuarioId, campanhaId: c.id, tipo: 'STATUS_RUNNING', descricao: `${c.status} → RUNNING: voltou a enviar para o remarketing ${indice + 1}`, autorNome })
  }
  return { rodada: indice + 1, alvos: prontos.length, pausada: c.status === 'PAUSED', aguardandoAprovacao: false }
}

async function comTravaDaCampanha<T>(campanhaId: string, fn: () => Promise<T>) {
  const r = await comTrava(`remarketing:${campanhaId}`, 30_000, fn)
  if (!r.ok) throw new ErroDisparo('Já há um remarketing sendo criado para esta campanha: espere alguns segundos', 409)
  return r.valor
}

/**
 * Cria uma rodada. Com `aprovar` (gestão, ou loja sem aprovação), ela já vai para a fila. Sem, fica
 * "aguardando aprovação" (nada sai) até o dono ou um supervisor aprovar; o público é contado de novo
 * na aprovação. Uma rodada por vez por campanha (trava) e um pedido pendente por vez.
 */
export async function criarRemarketing(campanhaId: string, entrada: { passos: Passo[]; esperaHoras: number; autorNome: string | null; aprovar?: boolean }, agora = new Date()) {
  return comTravaDaCampanha(campanhaId, async () => {
    const x = await lerCampanha(campanhaId)
    if (x.rodadas.filter(ativa).length >= MAX_RODADAS) throw new ErroDisparo(`Esta campanha já tem ${MAX_RODADAS} rodadas de remarketing: para insistir mais, crie uma campanha nova com o público “não responderam”.`, 409)
    if (x.rodadas.some(r => r.status === 'AGUARDANDO_APROVACAO')) throw new ErroDisparo('Já há um remarketing desta campanha esperando aprovação.', 409)
    const { prontos } = await candidatosRemarketing(campanhaId, entrada.esperaHoras, agora)
    if (!prontos.length) throw new ErroDisparo('Ninguém para o remarketing agora: quem não respondeu ainda está na espera escolhida ou tem mensagem na fila.', 409)
    const aprovar = entrada.aprovar !== false
    const rodada: RodadaRemarketing = {
      id: randomUUID(), criadoEm: agora.toISOString(), autorNome: entrada.autorNome, passos: entrada.passos, esperaHoras: entrada.esperaHoras, alvos: prontos.length,
      status: aprovar ? 'ATIVA' : 'AGUARDANDO_APROVACAO', ...(aprovar ? {} : { solicitadoPorNome: entrada.autorNome }),
    }
    const rodadas = [...x.rodadas, rodada]
    if (aprovar) return ativarRodada({ ...x, rodadas }, rodadas.length - 1, entrada.autorNome, agora)
    await prisma.disparoCampanha.update({ where: { id: campanhaId }, data: { conteudo: { ...x.conteudo, remarketing: rodadas } as unknown as Prisma.InputJsonValue } })
    await evento({ usuarioId: x.c.usuarioId, campanhaId, tipo: 'REMARKETING_PEDIDO', descricao: `Remarketing ${rodadas.length} pedido para ${prontos.length} contato(s) que não responderam: espera a aprovação do dono ou de um supervisor`, autorNome: entrada.autorNome, dados: { rodada: rodada as unknown as Prisma.InputJsonValue } })
    return { rodada: rodadas.length, alvos: prontos.length, pausada: x.c.status === 'PAUSED', aguardandoAprovacao: true }
  })
}

/** Aprova o pedido pendente: a rodada vai para a fila com quem não respondeu neste momento. */
export async function aprovarRemarketing(campanhaId: string, rodadaId: string, autorNome: string | null, agora = new Date()) {
  return comTravaDaCampanha(campanhaId, async () => {
    const x = await lerCampanha(campanhaId)
    const i = x.rodadas.findIndex(r => r.id === rodadaId)
    if (i < 0 || x.rodadas[i].status !== 'AGUARDANDO_APROVACAO') throw new ErroDisparo('Este remarketing não está esperando aprovação', 409)
    const rodadas = x.rodadas.map((r, j) => (j === i ? { ...r, status: 'ATIVA' as const, aprovadoPorNome: autorNome, aprovadoEm: agora.toISOString() } : r))
    return ativarRodada({ ...x, rodadas }, i, autorNome, agora)
  })
}

/** Recusa o pedido pendente, com o motivo (fica registrado; nada é enviado). */
export async function recusarRemarketing(campanhaId: string, rodadaId: string, motivo: string, autorNome: string | null) {
  return comTravaDaCampanha(campanhaId, async () => {
    const c = await prisma.disparoCampanha.findUnique({ where: { id: campanhaId }, select: { usuarioId: true, conteudo: true } })
    if (!c) throw new ErroDisparo('Campanha não encontrada', 404)
    const conteudo = c.conteudo as unknown as Conteudo
    const rodadas = conteudo.remarketing ?? []
    const i = rodadas.findIndex(r => r.id === rodadaId)
    if (i < 0 || rodadas[i].status !== 'AGUARDANDO_APROVACAO') throw new ErroDisparo('Este remarketing não está esperando aprovação', 409)
    const novas = rodadas.map((r, j) => (j === i ? { ...r, status: 'RECUSADA' as const, recusadoPorNome: autorNome, recusaMotivo: motivo } : r))
    await prisma.disparoCampanha.update({ where: { id: campanhaId }, data: { conteudo: { ...conteudo, remarketing: novas } as unknown as Prisma.InputJsonValue } })
    await evento({ usuarioId: c.usuarioId, campanhaId, tipo: 'REMARKETING_RECUSADO', descricao: `Remarketing ${i + 1} recusado: ${motivo}`, autorNome })
    return { ok: true }
  })
}
