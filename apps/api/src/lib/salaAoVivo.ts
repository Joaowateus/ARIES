// Sala ao vivo: registro, presença e escuta dos agentes. Regras em salaAoVivoRegras.ts.
import { prisma } from './prisma'
import { logger } from './logger'
import { avisarUltron } from './salaWebhook'
import {
  ASSUNTO_SALA, MAX_FALAS_SEM_JOAO, PRESENCA_MS, REGISTRO_ESCUTA_MS, TIPO_SALA,
  agentesDemais, conversaDaSala, falaPara, idResposta, type AgenteSala, type AutorSala, type MensagemSala, type ParaSala,
} from './salaAoVivoRegras'

const ROTA_ESCUTA: Record<AgenteSala, string> = { ULTRON: 'sala/escuta', CLAUDE: 'sala/escuta-claude' }
type Falha = { ok: false; status: number; erro: string }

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
  const [mensagens, escutaClaude, escutaUltron] = await Promise.all([ultimasDaSala(usuarioId), ultimaEscuta(usuarioId, 'CLAUDE'), ultimaEscuta(usuarioId, 'ULTRON')])
  const presenca = (agente: AgenteSala, escuta: Date | null) => {
    const visto = Math.max(escuta?.getTime() ?? 0, ...mensagens.filter(m => m.autor === agente).map(m => m.criadoEm.getTime()))
    return { naSala: visto > 0 && agora.getTime() - visto < PRESENCA_MS, vistoEm: visto ? new Date(visto) : null }
  }
  return { mensagens, claude: presenca('CLAUDE', escutaClaude), ultron: presenca('ULTRON', escutaUltron) }
}

async function ultimaEscuta(usuarioId: string, agente: AgenteSala): Promise<Date | null> {
  const l = await prisma.musePessoalAuditoria.findFirst({ where: { usuarioId, pessoa: 'EQUIPE', rota: ROTA_ESCUTA[agente] }, orderBy: { criadoEm: 'desc' }, select: { criadoEm: true } })
  return l?.criadoEm ?? null
}

const jaExiste = (e: unknown) => (e as { code?: string })?.code === 'P2002'

/** O que o Ultron ainda não respondeu, com a conversa recente para ele ter o contexto (inclusive o que o Claude disse). */
export async function pendentesDoUltron(usuarioId: string) {
  const linhas = await prisma.ultronMensagemAgente.findMany({
    where: { ...daSala(usuarioId), destinatarioPessoa: 'EQUIPE', status: { in: ['PENDENTE', 'RECEBIDA'] } }, orderBy: { criadoEm: 'asc' }, take: 20, select: SELECT,
  })
  return linhas.map(dto)
}

/** Presença: no máximo um registro por minuto e por agente, para a escuta contínua não encher a auditoria. */
export async function marcarEscuta(tokenId: string, usuarioId: string, agente: AgenteSala, agora = new Date()) {
  const ultima = await ultimaEscuta(usuarioId, agente)
  if (ultima && agora.getTime() - ultima.getTime() < REGISTRO_ESCUTA_MS) return
  await Promise.all([
    prisma.musePessoalAuditoria.create({ data: { tokenId, usuarioId, pessoa: 'EQUIPE', rota: ROTA_ESCUTA[agente], escopo: null, resultado: 'PERMITIDO' } }),
    prisma.musePessoalToken.update({ where: { id: tokenId }, data: { ultimoUsoEm: agora } }),
  ])
}

/** Falas novas para o agente depois de `desdeId`. Null = esse id não é desta sala. */
export async function falasNovas(usuarioId: string, agente: AgenteSala, desdeId: string): Promise<MensagemSala[] | null> {
  const marco = await prisma.ultronMensagemAgente.findFirst({ where: { ...daSala(usuarioId), id: desdeId }, select: { criadoEm: true } })
  if (!marco) return null
  const linhas = await prisma.ultronMensagemAgente.findMany({ where: { ...daSala(usuarioId), criadoEm: { gt: marco.criadoEm } }, orderBy: { criadoEm: 'asc' }, take: 30, select: SELECT })
  return linhas.map(dto).filter(m => falaPara(agente, m))
}

export async function falarComoAgente(usuarioId: string, agente: AgenteSala, texto: string, emRespostaAId: string | null): Promise<{ ok: true; mensagem: MensagemSala } | Falha> {
  if (emRespostaAId) {
    const alvo = await prisma.ultronMensagemAgente.findFirst({ where: { ...daSala(usuarioId), id: emRespostaAId }, select: { id: true } })
    if (!alvo) return { ok: false, status: 404, erro: 'Mensagem não encontrada na sala.' }
  }
  if (agentesDemais(await ultimasDaSala(usuarioId, MAX_FALAS_SEM_JOAO))) return { ok: false, status: 429, erro: `Já são ${MAX_FALAS_SEM_JOAO} falas de agente seguidas. Espere o João falar.` }
  try {
    const mensagem = await gravar(usuarioId, agente, 'TODOS', texto, emRespostaAId)
    if (emRespostaAId && agente === 'ULTRON') {
      const agora = new Date()
      await prisma.ultronMensagemAgente.updateMany({ where: { ...daSala(usuarioId), id: emRespostaAId, status: { not: 'CONCLUIDA' } }, data: { status: 'CONCLUIDA', recebidaEm: agora, concluidaEm: agora } })
    }
    return { ok: true, mensagem }
  } catch (e) {
    if (jaExiste(e)) return { ok: false, status: 409, erro: 'Você já respondeu esta mensagem. Para falar de novo, envie sem mensagemId.' }
    throw e
  }
}
