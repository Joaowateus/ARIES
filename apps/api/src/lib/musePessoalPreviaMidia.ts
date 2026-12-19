// Prévia temporária da biblioteca comercial para o agente pessoal mostrar
// o arquivo à dona ANTES de enviar ao cliente (Doutrina ARIES v9).
//
// O link de prévia é um token curto assinado (HMAC-SHA256 com o segredo do
// servidor, o mesmo do login Pró-Labore): amarra mídia + loja (usuarioId) +
// pessoa da chave + capa/arquivo e vence em 15 minutos. Não carrega chave
// pessoal, senha nem endereço do armazenamento; quem recebe o link só vê
// aquela mídia, naquela janela. Ao abrir, a rota reconfere pessoa ativa e
// módulo EDITAR (disparo/assistente) — tirar o módulo corta a prévia na hora.
//
// Sem segredo configurado em produção, nenhum token é emitido (null): a
// listagem cai para o link assinado do Supabase Storage, também de 15 min,
// e mídia guardada só no banco/Blob fica sem prévia até o segredo existir.
import { createHmac, timingSafeEqual } from 'node:crypto'

export const PREVIA_MIDIA_SEGUNDOS = 15 * 60

export interface CargaPreviaMidia {
  v: 1
  /** usuarioId da loja dona da biblioteca */
  u: string
  /** id da mídia (DisparoMidia) */
  m: string
  /** pessoa da chave que pediu a lista (vendedorId ou EQUIPE = dono) */
  p: string
  /** 1 = capa do vídeo, 0 = arquivo */
  c: 0 | 1
  /** vencimento, epoch em segundos */
  exp: number
}

const segredoPrevia = (): string | null => {
  const s = process.env.PRO_LABORE_JWT_SECRET?.trim() || process.env.JWT_SECRET?.trim() || ''
  if (s) return s
  // Fora de produção vale o segredo de desenvolvimento do login; em
  // produção, sem segredo configurado não se assina prévia nenhuma.
  return process.env.NODE_ENV === 'production' ? null : 'dev-secret-pro-labore'
}

export const previaMidiaDisponivel = () => segredoPrevia() !== null

const assinar = (cargaB64: string, segredo: string) =>
  createHmac('sha256', segredo).update(`previa-midia:${cargaB64}`).digest('base64url')

/** Token de prévia de uma mídia (ou da capa), ou null sem segredo. */
export function tokenPreviaMidia(
  dados: { usuarioId: string; midiaId: string; pessoa: string; capa?: boolean },
  agora = new Date(),
): { token: string; expiraEm: Date } | null {
  const segredo = segredoPrevia()
  if (!segredo) return null
  const expiraEm = new Date(agora.getTime() + PREVIA_MIDIA_SEGUNDOS * 1000)
  const carga: CargaPreviaMidia = {
    v: 1, u: dados.usuarioId, m: dados.midiaId, p: dados.pessoa,
    c: dados.capa ? 1 : 0, exp: Math.floor(expiraEm.getTime() / 1000),
  }
  const cargaB64 = Buffer.from(JSON.stringify(carga), 'utf8').toString('base64url')
  return { token: `${cargaB64}.${assinar(cargaB64, segredo)}`, expiraEm }
}

/**
 * Confere assinatura, vencimento e que o token é da mídia pedida na URL.
 * Qualquer divergência = null (a rota responde 404, sem revelar o motivo).
 */
export function verificarTokenPreviaMidia(token: unknown, midiaId: string, agora = new Date()): CargaPreviaMidia | null {
  const segredo = segredoPrevia()
  if (!segredo || typeof token !== 'string' || token.length > 600) return null
  const [cargaB64, assinatura, ...resto] = token.split('.')
  if (!cargaB64 || !assinatura || resto.length) return null
  const esperada = Buffer.from(assinar(cargaB64, segredo), 'utf8')
  const recebida = Buffer.from(assinatura, 'utf8')
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null
  let carga: CargaPreviaMidia
  try {
    carga = JSON.parse(Buffer.from(cargaB64, 'base64url').toString('utf8')) as CargaPreviaMidia
  } catch {
    return null
  }
  if (carga.v !== 1 || carga.m !== midiaId || !carga.u || !carga.p) return null
  if (carga.c !== 0 && carga.c !== 1) return null
  if (!Number.isFinite(carga.exp) || carga.exp * 1000 <= agora.getTime()) return null
  return carga
}

/** Segundos que ainda restam do token (para assinar o link do Storage). */
export const segundosRestantesPrevia = (carga: CargaPreviaMidia, agora = new Date()) =>
  Math.max(1, Math.floor(carga.exp - agora.getTime() / 1000))

/**
 * Intervalo pedido pelo navegador (vídeo/áudio): devolve início/fim
 * inclusivos dentro do arquivo, ou null para servir o arquivo inteiro.
 */
export function intervaloPrevia(cabecalho: string | undefined, tamanho: number): { inicio: number; fim: number } | null {
  if (!cabecalho || tamanho <= 0) return null
  const m = cabecalho.match(/^bytes=(\d*)-(\d*)$/)
  if (!m || (m[1] === '' && m[2] === '')) return null
  if (m[1] === '') {
    const sufixo = Number(m[2])
    if (!Number.isFinite(sufixo) || sufixo <= 0) return null
    return { inicio: Math.max(0, tamanho - sufixo), fim: tamanho - 1 }
  }
  const inicio = Number(m[1])
  const fim = m[2] === '' ? tamanho - 1 : Math.min(Number(m[2]), tamanho - 1)
  if (!Number.isFinite(inicio) || !Number.isFinite(fim) || inicio > fim || inicio >= tamanho) return null
  return { inicio, fim }
}

// ---------- Prévia da mídia da conversa do WhatsApp (Doutrina v14) ----------
// Mesmo desenho da biblioteca (v9), carga v2 amarrada também à conversa:
// quem abre só vê aquela mídia daquela conversa, na janela de 15 minutos, e
// a rota revalida pessoa ativa, módulo assistente e carteira a cada abertura.
export interface CargaPreviaConversa {
  v: 2
  /** usuarioId da loja */
  u: string
  /** id da mídia da conversa (AssistenteMidia) */
  m: string
  /** conversa dona da mídia */
  cv: string
  /** pessoa da chave que pediu o histórico (vendedorId ou EQUIPE = dono) */
  p: string
  exp: number
}

const assinarConversa = (cargaB64: string, segredo: string) =>
  createHmac('sha256', segredo).update(`previa-conversa:${cargaB64}`).digest('base64url')

export function tokenPreviaConversa(
  dados: { usuarioId: string; midiaId: string; conversaId: string; pessoa: string },
  agora = new Date(),
): { token: string; expiraEm: Date } | null {
  const segredo = segredoPrevia()
  if (!segredo) return null
  const expiraEm = new Date(agora.getTime() + PREVIA_MIDIA_SEGUNDOS * 1000)
  const carga: CargaPreviaConversa = {
    v: 2, u: dados.usuarioId, m: dados.midiaId, cv: dados.conversaId, p: dados.pessoa,
    exp: Math.floor(expiraEm.getTime() / 1000),
  }
  const cargaB64 = Buffer.from(JSON.stringify(carga), 'utf8').toString('base64url')
  return { token: `${cargaB64}.${assinarConversa(cargaB64, segredo)}`, expiraEm }
}

export function verificarTokenPreviaConversa(token: unknown, midiaId: string, agora = new Date()): CargaPreviaConversa | null {
  const segredo = segredoPrevia()
  if (!segredo || typeof token !== 'string' || token.length > 800) return null
  const [cargaB64, assinatura, ...resto] = token.split('.')
  if (!cargaB64 || !assinatura || resto.length) return null
  const esperada = Buffer.from(assinarConversa(cargaB64, segredo), 'utf8')
  const recebida = Buffer.from(assinatura, 'utf8')
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null
  let carga: CargaPreviaConversa
  try {
    carga = JSON.parse(Buffer.from(cargaB64, 'base64url').toString('utf8')) as CargaPreviaConversa
  } catch {
    return null
  }
  if (carga.v !== 2 || carga.m !== midiaId || !carga.u || !carga.p || !carga.cv) return null
  if (!Number.isFinite(carga.exp) || carga.exp * 1000 <= agora.getTime()) return null
  return carga
}
