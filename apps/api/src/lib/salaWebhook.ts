// Sala ao vivo: avisa o Ultron na hora em que o João fala, em vez de ele perguntar de minuto em minuto.
// O aviso não leva o texto da conversa: só diz que há fala nova e onde ler com a chave do dono.
// Desligado sem SALA_ULTRON_WEBHOOK_URL (https) e SALA_ULTRON_WEBHOOK_SEGREDO (16+ caracteres).
// Falha no aviso nunca impede a mensagem: ela já está gravada e o Ultron a encontra pela ponte.
import { createHmac } from 'node:crypto'
import { logger } from './logger'

export type AvisoUltron = 'ENTREGUE' | 'FALHOU' | 'DESLIGADO'
const ESPERA_MS = 2500

type Env = Record<string, string | undefined>
export function configWebhook(env: Env = process.env): { url: string; segredo: string } | null {
  const url = env.SALA_ULTRON_WEBHOOK_URL?.trim() ?? '', segredo = env.SALA_ULTRON_WEBHOOK_SEGREDO?.trim() ?? ''
  if (segredo.length < 16) return null
  try { if (new URL(url).protocol !== 'https:') return null } catch { return null }
  return { url, segredo }
}

/** Assina hora + corpo: quem recebe confere a origem e recusa aviso antigo repetido. */
export const assinar = (segredo: string, hora: string, corpo: string): string => `sha256=${createHmac('sha256', segredo).update(`${hora}.${corpo}`).digest('hex')}`

export async function avisarUltron(mensagemId: string, env: Env = process.env, buscar: typeof fetch = fetch, agora = new Date()): Promise<AvisoUltron> {
  const c = configWebhook(env)
  if (!c) return 'DESLIGADO'
  const hora = String(Math.floor(agora.getTime() / 1000))
  const corpo = JSON.stringify({ evento: 'sala.mensagem', mensagemId, lerEm: '/pro-labore/muse-pessoal/sala/pendentes', responderEm: '/pro-labore/muse-pessoal/sala/responder' })
  try {
    const r = await buscar(c.url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(ESPERA_MS), body: corpo,
      headers: { 'content-type': 'application/json', 'x-aries-evento': mensagemId, 'x-aries-hora': hora, 'x-aries-assinatura': assinar(c.segredo, hora, corpo) },
    })
    if (r.ok) return 'ENTREGUE'
    logger.warn({ status: r.status }, 'sala: webhook do Ultron recusou o aviso')
  } catch (e) { logger.warn({ motivo: e instanceof Error ? e.name : 'erro' }, 'sala: webhook do Ultron não respondeu') }
  return 'FALHOU'
}
