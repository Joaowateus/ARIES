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
      enviadas: desta.filter(m => m.aceitaEm).length, naFila: conta(['AGENDADA', 'ENVIANDO']), naoEnviadas: conta(['PULADA', 'CANCELADA']), falhas: conta(['FALHOU', 'DESCONHECIDO']),
      receberam: [...pessoas.values()].filter(p => p.recebeu).length, responderam: [...pessoas.values()].filter(p => p.respondeu).length,
    }
  })
}

/**
 * Cria uma rodada: guarda o material no conteúdo da campanha, põe a 1ª mensagem de cada pessoa na fila
 * (pelo mesmo número que falou com ela) e, se a campanha já tinha concluído, ela volta a enviar.
 * Uma rodada por vez por campanha (trava), para duas telas não criarem a mesma rodada.
 */
export async function criarRemarketing(campanhaId: string, entrada: { passos: Passo[]; esperaHoras: number; autorNome: string | null }, agora = new Date()) {
  const r = await comTrava(`remarketing:${campanhaId}`, 30_000, async () => {
    const c = await prisma.disparoCampanha.findUnique({ where: { id: campanhaId }, select: { id: true, usuarioId: true, status: true, canal: true, conteudo: true, assistenteId: true } })
    if (!c) throw new ErroDisparo('Campanha não encontrada', 404)
    if ((c.canal ?? 'WHATSAPP') !== 'WHATSAPP') throw new ErroDisparo('O remarketing é só para campanhas de WhatsApp')
    if (!ESTADOS_REMARKETING.includes(c.status)) throw new ErroDisparo('Dá para fazer remarketing depois que a campanha começou a enviar (e antes de cancelar ou arquivar)', 409)
    const conteudo = (c.conteudo ?? { passos: [] }) as unknown as Conteudo
    const rodadas = conteudo.remarketing ?? []
    if (rodadas.length >= MAX_RODADAS) throw new ErroDisparo(`Esta campanha já tem ${MAX_RODADAS} rodadas de remarketing: para insistir mais, crie uma campanha nova com o público “não responderam”.`, 409)
    const { prontos } = await candidatosRemarketing(campanhaId, entrada.esperaHoras, agora)
    if (!prontos.length) throw new ErroDisparo('Ninguém para o remarketing agora: quem não respondeu ainda está na espera escolhida ou tem mensagem na fila.', 409)
    const indice = rodadas.length
    const base = PASSO_REMARKETING * (indice + 1)
    const rodada: RodadaRemarketing = { id: randomUUID(), criadoEm: agora.toISOString(), autorNome: entrada.autorNome, passos: entrada.passos, esperaHoras: entrada.esperaHoras, alvos: prontos.length }
    const primeiro = entrada.passos[0]
    await prisma.$transaction(async tx => {
      await tx.disparoCampanha.update({ where: { id: campanhaId }, data: { conteudo: { ...conteudo, remarketing: [...rodadas, rodada] } as unknown as Prisma.InputJsonValue } })
      for (let i = 0; i < prontos.length; i += 500) {
        const lote = prontos.slice(i, i + 500)
        // Só quem continua "concluído e sem resposta" neste instante (uma resposta pode ter chegado agora).
        await tx.disparoDestinatario.updateMany({ where: { id: { in: lote.map(d => d.id) }, status: 'CONCLUIDO', respondeuEm: null }, data: { status: 'EM_ANDAMENTO' } })
        const ativos = new Set((await tx.disparoDestinatario.findMany({ where: { id: { in: lote.map(d => d.id) }, status: 'EM_ANDAMENTO' }, select: { id: true } })).map(d => d.id))
        await tx.disparoMensagem.createMany({
          data: lote.filter(d => ativos.has(d.id)).map(d => ({ campanhaId, destinatarioId: d.id, passo: base, chave: `${campanhaId}:${d.id}:${base}`, assistenteId: d.assistenteId ?? c.assistenteId!, tipo: primeiro.tipo, midiaId: primeiro.midiaId ?? null, enviarApos: agora })),
          skipDuplicates: true,
        })
      }
    }, { timeout: 60_000 })
    await evento({ usuarioId: c.usuarioId, campanhaId, tipo: 'REMARKETING', descricao: `Remarketing ${indice + 1}: ${prontos.length} contato(s) que não responderam vão receber ${entrada.passos.length === 1 ? 'uma mensagem nova' : `${entrada.passos.length} mensagens novas`}`, autorNome: entrada.autorNome, dados: { rodada: rodada as unknown as Prisma.InputJsonValue } })
    // Concluída volta a enviar; pausada continua pausada (as mensagens esperam o "Retomar").
    // A regra geral não deixa uma concluída voltar a enviar; aqui é a única exceção, com registro próprio.
    if (c.status === 'COMPLETED' || c.status === 'COMPLETED_WITH_ERRORS') {
      const ok = await prisma.disparoCampanha.updateMany({ where: { id: campanhaId, status: c.status }, data: { status: 'RUNNING', concluidaEm: null, erro: null } })
      if (ok.count) await evento({ usuarioId: c.usuarioId, campanhaId, tipo: 'STATUS_RUNNING', descricao: `${c.status} → RUNNING: voltou a enviar para o remarketing ${indice + 1}`, autorNome: entrada.autorNome })
    }
    return { rodada: indice + 1, alvos: prontos.length, pausada: c.status === 'PAUSED' }
  })
  if (!r.ok) throw new ErroDisparo('Já há um remarketing sendo criado para esta campanha: espere alguns segundos', 409)
  return r.valor
}
