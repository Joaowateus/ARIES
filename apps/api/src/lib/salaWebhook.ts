// Sala ao vivo: avisa o Ultron na hora em que o João fala, em vez de ele perguntar de minuto em minuto.
// O aviso não leva o texto da conversa: só diz que há fala nova e onde ler com a chave do dono.
// Desligado sem SALA_ULTRON_WEBHOOK_URL (https) e SALA_ULTRON_WEBHOOK_SEGREDO (32+ caracteres).
// Falha no aviso nunca impede a mensagem: ela já está gravada e o Ultron a encontra pela ponte.
import { createHmac } from 'node:crypto'
import { logger } from './logger'

export type AvisoUltron = 'ENTREGUE' | 'FALHOU' | 'DESLIGADO'
const ESPERA_MS = 2500
export const SEGREDO_MINIMO = 32

type Env = Record<string, string | undefined>
export function configWebhook(env: Env = process.env): { url: string; segredo: string } | null {
  const url = env.SALA_ULTRON_WEBHOOK_URL?.trim() ?? '', segredo = env.SALA_ULTRON_WEBHOOK_SEGREDO?.trim() ?? ''
  if (segredo.length < SEGREDO_MINIMO) {
    if (url) logger.warn(`sala: webhook desligado, o segredo precisa de ${SEGREDO_MINIMO}+ caracteres`)
    return null
  }
  try { if (new URL(url).protocol !== 'https:') return null } catch { return null }
  return { url, segredo }
}

/** Assina hora + corpo: quem recebe confere a origem e recusa aviso antigo repetido. */
export const assinar = (segredo: string, hora: string, corpo: string): string => `sha256=${createHmac('sha256', segredo).update(`${hora}.${corpo}`).digest('hex')}`

/** Uma tentativa. A hora e a assinatura são novas a cada vez; o x-aries-evento é o mesmo, então repetir não duplica. */
async function tentar(c: { url: string; segredo: string }, mensagemId: string, buscar: typeof fetch): Promise<'OK' | 'DESISTIR' | 'REPETIR'> {
  const hora = String(Math.floor(Date.now() / 1000))
  const corpo = JSON.stringify({ evento: 'sala.mensagem', mensagemId, lerEm: '/pro-labore/muse-pessoal/sala/pendentes', responderEm: '/pro-labore/muse-pessoal/sala/responder' })
  try {
    const r = await buscar(c.url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(ESPERA_MS), body: corpo,
      headers: { 'content-type': 'application/json', 'x-aries-evento': mensagemId, 'x-aries-hora': hora, 'x-aries-assinatura': assinar(c.segredo, hora, corpo) },
    })
    if (r.ok) return 'OK'
    logger.warn({ status: r.status }, 'sala: webhook do Ultron recusou o aviso')
    // Assinatura, endereço ou formato errado não se resolve repetindo.
    return r.status >= 500 || r.status === 408 || r.status === 429 ? 'REPETIR' : 'DESISTIR'
  } catch (e) {
    logger.warn({ motivo: e instanceof Error ? e.name : 'erro' }, 'sala: webhook do Ultron não respondeu')
    return 'REPETIR'
  }
}

/** Até 3 tentativas (na hora, depois de 1 s e de mais 4 s): no pior caso 12,5 s, dentro dos 30 s da função. */
export async function avisarUltron(mensagemId: string, env: Env = process.env, buscar: typeof fetch = fetch, pausas: readonly number[] = [0, 1000, 4000]): Promise<AvisoUltron> {
  const c = configWebhook(env)
  if (!c) return 'DESLIGADO'
  for (const pausa of pausas) {
    if (pausa) await new Promise(ok => setTimeout(ok, pausa))
    const r = await tentar(c, mensagemId, buscar)
    if (r === 'OK') return 'ENTREGUE'
    if (r === 'DESISTIR') break
  }
  return 'FALHOU'
}
