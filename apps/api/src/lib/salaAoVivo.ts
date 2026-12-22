// Sala ao vivo: banco e resposta do Claude. Regras em salaAoVivoRegras.ts.
import Anthropic from '@anthropic-ai/sdk'
import { prisma } from './prisma'
import { logger } from './logger'
import { iaLigada } from './smIA'
import { saidaSimples } from './iaModelo'
import { avisarUltron } from './salaWebhook'
import {
  ASSUNTO_SALA, INSTRUCOES_CLAUDE_SALA, MAX_RESPOSTAS_CLAUDE_DIA, PRESENCA_ULTRON_MS, TIPO_SALA,
  conversaDaSala, historicoParaClaude, idResposta, type AutorSala, type MensagemSala, type ParaSala,
} from './salaAoVivoRegras'

const MODELO = process.env.SALA_IA_MODELO?.trim() || process.env.PERGUNTE_IA_MODELO?.trim() || 'claude-sonnet-5-5'
const ROTA_ESCUTA = 'sala/escuta'
type Falha = { ok: false; status: number; erro: string }

let cliente: Anthropic | null = null
const anthropic = () => (cliente ??= new Anthropic({ timeout: 24_000, maxRetries: 0 }))

interface LinhaSala { id: string; remetentePessoa: string; alvoTipo: string; mensagem: string; emRespostaAId: string | null; status: string; criadoEm: Date }
const SELECT = { id: true, remetentePessoa: true, alvoTipo: true, mensagem: true, emRespostaAId: true, status: true, criadoEm: true } as const
const dto = (l: LinhaSala): MensagemSala => ({
  id: l.id, autor: l.remetentePessoa as AutorSala, para: l.alvoTipo as ParaSala, texto: l.mensagem, emRespostaAId: l.emRespostaAId, criadoEm: l.criadoEm,
  ...(l.remetentePessoa === 'JOAO' && l.alvoTipo !== 'CLAUDE' ? { ultronAvisado: l.status !== 'PENDENTE' } : {}),
})
const daSala = (usuarioId: string) => ({ usuarioId, conversaId: conversaDaSala(usuarioId), tipo: TIPO_SALA })

async function gravar(usuarioId: string, autor: AutorSala, para: ParaSala, texto: string, emRespostaAId: string | null = null): Promise<MensagemSala> {
  const paraUltron = autor === 'JOAO' && para !== 'CLAUDE'
  const l = await prisma.ultronMensagemAgente.create({
    data: {
      ...(emRespostaAId && autor !== 'JOAO' ? { id: idResposta(autor, emRespostaAId) } : {}),
      ...daSala(usuarioId), grupoId: conversaDaSala(usuarioId), assunto: ASSUNTO_SALA, mensagem: texto,
      remetentePessoa: autor, remetentePapel: 'DONO', alvoTipo: para, emRespostaAId,
      // Endereçada ao agente do dono: o monitor que o Ultron já roda no canal também encontra.
      destinatarioPessoa: paraUltron ? 'EQUIPE' : TIPO_SALA, prioridade: paraUltron ? 'ALTA' : 'NORMAL',
      status: paraUltron ? 'PENDENTE' : 'CONCLUIDA',
    },
    select: SELECT,
  })
  return dto(l)
}

export const falarComoJoao = (usuarioId: string, para: ParaSala, texto: string) => gravar(usuarioId, 'JOAO', para, texto)

/** Avisa o Ultron pelo webhook e marca a fala como recebida quando ele confirma. Nunca lança: roda depois da resposta. */
export async function avisarEMarcar(usuarioId: string, mensagemId: string, avisar: (id: string) => ReturnType<typeof avisarUltron> = avisarUltron): Promise<void> {
  try {
    if (await avisar(mensagemId) !== 'ENTREGUE') return
    await prisma.ultronMensagemAgente.updateMany({ where: { ...daSala(usuarioId), id: mensagemId, status: 'PENDENTE' }, data: { status: 'RECEBIDA', recebidaEm: new Date() } })
  } catch (e) { logger.warn({ err: e }, 'sala: aviso ao Ultron falhou') }
}

export async function ultimasDaSala(usuarioId: string, quantas = 60): Promise<MensagemSala[]> {
  const linhas = await prisma.ultronMensagemAgente.findMany({ where: daSala(usuarioId), orderBy: { criadoEm: 'desc' }, take: quantas, select: SELECT })
  return linhas.map(dto).reverse()
}

export async function estadoDaSala(usuarioId: string, agora = new Date()) {
  const [mensagens, escuta] = await Promise.all([
    ultimasDaSala(usuarioId),
    prisma.musePessoalAuditoria.findFirst({ where: { usuarioId, pessoa: 'EQUIPE', rota: ROTA_ESCUTA }, orderBy: { criadoEm: 'desc' }, select: { criadoEm: true } }),
  ])
  const visto = Math.max(escuta?.criadoEm.getTime() ?? 0, ...mensagens.filter(m => m.autor === 'ULTRON').map(m => m.criadoEm.getTime()))
  return {
    mensagens, claude: { ligado: iaLigada() },
    ultron: { naSala: visto > 0 && agora.getTime() - visto < PRESENCA_ULTRON_MS, vistoEm: visto ? new Date(visto) : null },
  }
}

const jaExiste = (e: unknown) => (e as { code?: string })?.code === 'P2002'

/** O que o Ultron ainda não respondeu, com a conversa recente para ele ter o contexto (inclusive o que o Claude disse). */
export async function pendentesDoUltron(usuarioId: string) {
  const linhas = await prisma.ultronMensagemAgente.findMany({
    where: { ...daSala(usuarioId), destinatarioPessoa: 'EQUIPE', status: { in: ['PENDENTE', 'RECEBIDA'] } }, orderBy: { criadoEm: 'asc' }, take: 20, select: SELECT,
  })
  return linhas.map(dto)
}

export async function marcarEscuta(tokenId: string, usuarioId: string) {
  await prisma.musePessoalAuditoria.create({ data: { tokenId, usuarioId, pessoa: 'EQUIPE', rota: ROTA_ESCUTA, escopo: null, resultado: 'PERMITIDO' } })
}

export async function falarComoUltron(usuarioId: string, texto: string, emRespostaAId: string | null): Promise<{ ok: true; mensagem: MensagemSala } | Falha> {
  if (emRespostaAId) {
    const alvo = await prisma.ultronMensagemAgente.findFirst({ where: { ...daSala(usuarioId), id: emRespostaAId }, select: { id: true } })
    if (!alvo) return { ok: false, status: 404, erro: 'Mensagem não encontrada na sala.' }
  }
  try {
    const mensagem = await gravar(usuarioId, 'ULTRON', 'TODOS', texto, emRespostaAId)
    if (emRespostaAId) {
      const agora = new Date()
      await prisma.ultronMensagemAgente.updateMany({ where: { ...daSala(usuarioId), id: emRespostaAId, status: { not: 'CONCLUIDA' } }, data: { status: 'CONCLUIDA', recebidaEm: agora, concluidaEm: agora } })
    }
    return { ok: true, mensagem }
  } catch (e) {
    if (jaExiste(e)) return { ok: false, status: 409, erro: 'Você já respondeu esta mensagem. Para falar de novo, envie sem mensagemId.' }
    throw e
  }
}

function motivoClaude(e: unknown): string {
  const x = e as { status?: number; error?: { error?: { message?: string } }; message?: string }
  const det = `${x?.error?.error?.message ?? x?.message ?? ''}`
  if (/credit balance|billing/i.test(det)) return 'A conta da API do Claude está sem crédito. Coloque saldo no painel da Anthropic para eu responder aqui.'
  if (x?.status === 401 || x?.status === 403) return 'A chave da API do Claude foi recusada. Confira a ANTHROPIC_API_KEY na Vercel.'
  if (x?.status === 429 || x?.status === 529) return 'O Claude está com muitas chamadas agora. Tente de novo em um minuto.'
  if (/timed? ?out/i.test(det)) return 'O Claude demorou demais para responder. Tente de novo.'
  return 'O Claude não conseguiu responder agora. Tente de novo.'
}

export async function responderComoClaude(usuarioId: string, mensagemId: string, agora = new Date()): Promise<{ ok: true; mensagem: MensagemSala } | Falha> {
  const alvo = await prisma.ultronMensagemAgente.findFirst({ where: { ...daSala(usuarioId), id: mensagemId }, select: SELECT })
  if (!alvo || alvo.remetentePessoa === 'CLAUDE') return { ok: false, status: 404, erro: 'Mensagem não encontrada na sala.' }
  const id = idResposta('CLAUDE', mensagemId)
  const anterior = await prisma.ultronMensagemAgente.findFirst({ where: { ...daSala(usuarioId), id }, select: SELECT })
  if (anterior) return { ok: true, mensagem: dto(anterior) }
  if (!iaLigada()) return { ok: false, status: 503, erro: 'O Claude ainda não está ligado: falta a chave da API (ANTHROPIC_API_KEY) na Vercel.' }
  const hoje = await prisma.ultronMensagemAgente.count({ where: { ...daSala(usuarioId), remetentePessoa: 'CLAUDE', criadoEm: { gte: new Date(agora.getTime() - 24 * 3600e3) } } })
  if (hoje >= MAX_RESPOSTAS_CLAUDE_DIA) return { ok: false, status: 429, erro: `O Claude chegou ao teto de ${MAX_RESPOSTAS_CLAUDE_DIA} respostas em 24 horas na sala.` }

  const messages = historicoParaClaude((await ultimasDaSala(usuarioId, 30)).filter(m => m.criadoEm <= agora))
  // A última fala precisa ser de fora: se o Claude falou por último, lembra a mensagem a responder.
  if (messages[messages.length - 1]?.role !== 'user') messages.push(...historicoParaClaude([dto(alvo)]))
  await prisma.iaEnvio.create({ data: { usuarioId, conversaId: conversaDaSala(usuarioId), finalidade: 'SALA_CLAUDE', conteudo: messages.map(m => m.content).join('\n---\n').slice(0, 60_000) } })
    .catch((e: unknown) => logger.warn({ err: e }, 'sala: não registrou o envio à IA'))
  let texto = ''
  try {
    const r = await anthropic().messages.create({ model: MODELO, max_tokens: 1500, system: INSTRUCOES_CLAUDE_SALA, messages, ...saidaSimples(MODELO) })
    texto = r.content.map(b => (b.type === 'text' ? b.text : '')).join('').trim().slice(0, 8000)
  } catch (e) {
    logger.warn({ err: e, modelo: MODELO }, 'sala: Claude falhou')
    return { ok: false, status: 502, erro: motivoClaude(e) }
  }
  if (!texto) return { ok: false, status: 502, erro: 'O Claude não devolveu resposta. Tente de novo.' }
  try { return { ok: true, mensagem: await gravar(usuarioId, 'CLAUDE', 'TODOS', texto, mensagemId) } } catch (e) {
    if (!jaExiste(e)) throw e
    const l = await prisma.ultronMensagemAgente.findFirst({ where: { ...daSala(usuarioId), id }, select: SELECT })
    return l ? { ok: true, mensagem: dto(l) } : { ok: false, status: 409, erro: 'Esta mensagem já foi respondida.' }
  }
}
