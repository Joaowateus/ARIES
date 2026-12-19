// Regras puras do tempo real da ponte (Doutrina v14), sem banco: recibos
// monotônicos, estado da transcrição, escopo de eventos e cursor estável do
// histórico integral. O serviço com banco vive em ponteEventos.ts.
import type { CtxPonte } from './musePessoalLeituras'

// ---------- Recibos monotônicos ----------
export const ORDEM_RECIBO = ['ACEITA', 'ENTREGUE', 'LIDA', 'REPRODUZIDA'] as const
export type ReciboStatus = (typeof ORDEM_RECIBO)[number]

/**
 * Status bruto da Evolution/Baileys -> recibo da ponte. Desconhecido = null
 * (nunca inventa). 1=PENDING, 2=SERVER_ACK (aceita pelo servidor),
 * 3=DELIVERY_ACK, 4=READ, 5=PLAYED (áudio reproduzido).
 */
export function normalizarRecibo(bruto: unknown): ReciboStatus | null {
  if (bruto == null) return null
  const s = String(bruto).trim().toUpperCase()
  if (s === '1' || s === '2' || s === 'PENDING' || s === 'SERVER_ACK' || s === 'ACEITA') return 'ACEITA'
  if (s === '3' || s === 'DELIVERY_ACK' || s === 'DELIVERED' || s === 'ENTREGUE') return 'ENTREGUE'
  if (s === '4' || s === 'READ' || s === 'LIDA') return 'LIDA'
  if (s === '5' || s === 'PLAYED' || s === 'REPRODUZIDA') return 'REPRODUZIDA'
  return null
}

/** Avanço monotônico: duplicado ou fora de ordem não regride. null = sem mudança. */
export function avancarRecibo(atual: string | null | undefined, novo: ReciboStatus | null): ReciboStatus | null {
  if (!novo) return null
  const iAtual = atual ? ORDEM_RECIBO.indexOf(atual as ReciboStatus) : -1
  return ORDEM_RECIBO.indexOf(novo) > iAtual ? novo : null
}

// ---------- Transcrição de áudio ----------
export const ESTADOS_TRANSCRICAO = ['NAO_APLICAVEL', 'PENDENTE', 'PROCESSANDO', 'CONCLUIDA', 'FALHA', 'INDISPONIVEL'] as const

/**
 * Há provedor de transcrição configurado no sistema? Hoje não há nenhum
 * (a IA do sistema é texto): sem provedor, o áudio sai pela prévia e a
 * transcrição fica INDISPONIVEL — nenhum custo novo é inventado. Se um dia
 * TRANSCRICAO_PROVEDOR for configurado com implementação, o estado inicial
 * vira PENDENTE e o worker move para PROCESSANDO/CONCLUIDA/FALHA.
 */
export function provedorTranscricaoConfigurado(): boolean {
  return !!(process.env.TRANSCRICAO_PROVEDOR?.trim() && process.env.TRANSCRICAO_API_KEY?.trim())
}
export function estadoInicialTranscricao(tipoMidia: string): string {
  if (tipoMidia !== 'AUDIO') return 'NAO_APLICAVEL'
  return provedorTranscricaoConfigurado() ? 'PENDENTE' : 'INDISPONIVEL'
}

export const TIPOS_EVENTO_PONTE = [
  'WHATSAPP_MENSAGEM_NOVA', 'WHATSAPP_RECIBO', 'WHATSAPP_MIDIA',
  'WHATSAPP_TRANSCRICAO', 'DIRETIVA_NOVA', 'MENSAGEM_AGENTE_NOVA',
] as const
const EVENTOS_WHATSAPP = new Set(['WHATSAPP_MENSAGEM_NOVA', 'WHATSAPP_RECIBO', 'WHATSAPP_MIDIA', 'WHATSAPP_TRANSCRICAO'])

/**
 * Quem vê o evento: Social Media nunca vê WhatsApp comercial (só Central
 * endereçada a ela); vendedora só a própria carteira/endereço; gestão
 * (dono/supervisor) conforme o papel — operação inteira da loja.
 */
export function eventoVisivel(
  ctx: Pick<CtxPonte, 'papel' | 'pessoaChave' | 'escopoDados'>,
  evento: { tipo: string; pessoaAlvo: string | null },
): boolean {
  if (ctx.papel === 'SOCIAL_MEDIA') {
    return !EVENTOS_WHATSAPP.has(evento.tipo) && evento.pessoaAlvo === ctx.pessoaChave
  }
  if (ctx.escopoDados === 'EQUIPE') return true
  return evento.pessoaAlvo === ctx.pessoaChave
}

// ---------- Histórico paginado integral da conversa ----------
export interface CursorHistorico { criadoEmMs: number; id: string }

export function codificarCursorHistorico(c: CursorHistorico): string {
  return Buffer.from(JSON.stringify({ t: c.criadoEmMs, id: c.id }), 'utf8').toString('base64url')
}
export function decodificarCursorHistorico(bruto: unknown): CursorHistorico | null | 'invalido' {
  if (bruto === undefined || bruto === null || bruto === '') return null
  if (typeof bruto !== 'string' || bruto.length > 300) return 'invalido'
  try {
    const o = JSON.parse(Buffer.from(bruto, 'base64url').toString('utf8')) as { t?: unknown; id?: unknown }
    if (typeof o.t !== 'number' || !Number.isFinite(o.t) || typeof o.id !== 'string' || !o.id) return 'invalido'
    return { criadoEmMs: o.t, id: o.id }
  } catch {
    return 'invalido'
  }
}

/**
 * Comparador estável do histórico: (criadoEm, id) — timestamps iguais não
 * duplicam nem pulam mensagem entre páginas, em nenhuma direção.
 */
export function compararHistorico(
  a: { criadoEmMs: number; id: string },
  b: { criadoEmMs: number; id: string },
): number {
  return a.criadoEmMs !== b.criadoEmMs ? a.criadoEmMs - b.criadoEmMs : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** Filtro Prisma "depois do cursor" (direcao=posterior) ou "antes" (anterior). */
export function filtroCursorHistorico(cursor: CursorHistorico, direcao: 'anterior' | 'posterior') {
  const quando = new Date(cursor.criadoEmMs)
  return direcao === 'posterior'
    ? { OR: [{ criadoEm: { gt: quando } }, { criadoEm: quando, id: { gt: cursor.id } }] }
    : { OR: [{ criadoEm: { lt: quando } }, { criadoEm: quando, id: { lt: cursor.id } }] }
}

