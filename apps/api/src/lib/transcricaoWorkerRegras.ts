// Regras puras da transcrição local gratuita (Doutrina ARIES v15), sem
// banco: token do worker, lease, backoff e validação da conclusão. O
// serviço com banco (claim/concluir/falhar) vive em transcricaoWorker.ts.
import crypto from 'crypto'

export const TRANSCRICAO_MAX_TENTATIVAS = 3
export const TRANSCRICAO_MODELO_PADRAO = 'faster-whisper-small-int8'

/** Token do worker configurado na API? (valor nunca sai daqui) */
export function transcricaoWorkerConfigurado(): boolean {
  return (process.env.TRANSCRICAO_WORKER_TOKEN?.trim().length ?? 0) >= 24
}

/** Confere o token apresentado (Bearer ou x-transcricao-worker-token). */
export function tokenTranscricaoWorkerValido(apresentado: string | null | undefined): boolean {
  const esperado = process.env.TRANSCRICAO_WORKER_TOKEN?.trim()
  if (!esperado || esperado.length < 24 || !apresentado) return false
  const a = Buffer.from(apresentado.trim())
  const b = Buffer.from(esperado)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export function extrairTokenWorker(headers: Record<string, string | string[] | undefined>): string | null {
  const direto = headers['x-transcricao-worker-token']
  if (typeof direto === 'string' && direto.trim()) return direto.trim()
  const auth = headers.authorization
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) return auth.slice(7).trim()
  return null
}

/** Lease proporcional à duração: CPU local é lenta; teto de 30 min. */
export function leaseSegundosTranscricao(duracaoSeg: number | null | undefined): number {
  const d = typeof duracaoSeg === 'number' && Number.isFinite(duracaoSeg) && duracaoSeg > 0 ? duracaoSeg : 60
  return Math.max(300, Math.min(1800, Math.round(d * 8) + 180))
}

/** Espera antes de retentar após falha (backoff exponencial, teto 15 min). */
export function backoffSegundosTranscricao(tentativas: number): number {
  return Math.min(900, 60 * 2 ** Math.max(0, tentativas - 1))
}

export type DecisaoFalha = { status: 'PENDENTE'; proximaTentativaEm: Date } | { status: 'FALHA'; proximaTentativaEm: null }

/** Falha do worker: retenta com backoff até o teto; depois FALHA honesta. */
export function decidirFalhaTranscricao(
  tentativas: number,
  definitivo: boolean,
  agora = new Date(),
): DecisaoFalha {
  if (definitivo || tentativas >= TRANSCRICAO_MAX_TENTATIVAS) {
    return { status: 'FALHA', proximaTentativaEm: null }
  }
  return {
    status: 'PENDENTE',
    proximaTentativaEm: new Date(agora.getTime() + backoffSegundosTranscricao(tentativas) * 1000),
  }
}

export interface ConclusaoTranscricao {
  texto: string
  idioma: string | null
  modelo: string
  duracaoSeg: number | null
}

export function validarConclusaoTranscricao(
  body: unknown,
): { ok: true; dados: ConclusaoTranscricao } | { ok: false; erro: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const texto = typeof b.texto === 'string' ? b.texto.trim() : ''
  if (!texto) return { ok: false, erro: 'Informe o texto transcrito (vazio não conclui; use falhar).' }
  if (texto.length > 100_000) return { ok: false, erro: 'Texto transcrito acima do limite de 100000 caracteres.' }
  const idioma = typeof b.idioma === 'string' && b.idioma.trim() ? b.idioma.trim().slice(0, 16) : null
  const modelo = typeof b.modelo === 'string' && b.modelo.trim()
    ? b.modelo.trim().slice(0, 80)
    : TRANSCRICAO_MODELO_PADRAO
  const duracaoSeg = typeof b.duracaoSeg === 'number' && Number.isFinite(b.duracaoSeg) && b.duracaoSeg >= 0
    ? Math.min(b.duracaoSeg, 86_400)
    : null
  return { ok: true, dados: { texto, idioma, modelo, duracaoSeg } }
}

export function workerIdValido(bruto: unknown): string | null {
  if (typeof bruto !== 'string') return null
  const v = bruto.trim()
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(v) ? v : null
}

