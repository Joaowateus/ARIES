// Agendador da Vercel (vercel.json → crons). A Vercel chama o endereço por GET e manda
// "Authorization: Bearer <CRON_SECRET>" (a variável CRON_SECRET do projeto). As rotinas do ARIES
// são POST protegidas por "x-cron-secret" (SOCIAL_MEDIA_CRON_SECRET). Este adaptador só traduz,
// e só para as rotinas da lista: com o Bearer certo, vira POST com o segredo das rotinas.
// O cron-job.org (POST + x-cron-secret) continua funcionando igual, se alguém ainda usar.
import crypto from 'crypto'
import type { NextFunction, Request, Response } from 'express'

export const ROTINAS_DA_VERCEL = new Set([
  '/pro-labore/sm/cron/disparo',
  '/pro-labore/sm/cron/minuto',
  '/pro-labore/sm/cron/hora',
  '/pro-labore/sm/cron/dia',
  '/pro-labore/sm/cron/semana',
  '/pro-labore/sm/cron/residuos',
  '/pro-labore/sm/cron/cerebro-pesquisa',
])

function igual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

export function chamadaDoAgendadorDaVercel(metodo: string, caminho: string, authorization: string | undefined, segredoDaVercel = process.env.CRON_SECRET): boolean {
  if (metodo !== 'GET' || !ROTINAS_DA_VERCEL.has(caminho)) return false
  if (!segredoDaVercel || segredoDaVercel.length < 16) return false
  const m = /^Bearer (.+)$/.exec(authorization ?? '')
  return !!m && igual(m[1], segredoDaVercel)
}

export function adaptarAgendadorDaVercel(req: Request, _res: Response, next: NextFunction) {
  if (chamadaDoAgendadorDaVercel(req.method, req.path, req.header('authorization')) && process.env.SOCIAL_MEDIA_CRON_SECRET) {
    req.method = 'POST'
    req.headers['x-cron-secret'] = process.env.SOCIAL_MEDIA_CRON_SECRET
  }
  next()
}
