// Sala ao vivo na tela: só o dono, atrás da flag SALA_AO_VIVO. O lado do Ultron fica na ponte (proLaboreMusePessoal.ts).
import { Router, Request, Response, NextFunction } from 'express'
import { requireProLaboreAuth, requireDono } from '../middleware/authProLabore'
import { estadoDaSala, falarComoJoao, pendentesDoUltron, responderComoClaude } from '../lib/salaAoVivo'
import { avisarUltron } from '../lib/salaWebhook'
import { paraValido, salaLigada, validarTextoSala } from '../lib/salaAoVivoRegras'

const router = Router()

export function exigeSalaLigada(_req: Request, res: Response, next: NextFunction): void {
  res.set('Cache-Control', 'no-store')
  if (!salaLigada()) { res.status(503).json({ error: 'A sala ao vivo está desligada.', codigo: 'SALA_DESLIGADA' }); return }
  next()
}
const base = [requireProLaboreAuth, requireDono, exigeSalaLigada]

router.get('/sala', ...base, async (req: Request, res: Response) => {
  res.json(await estadoDaSala(req.proLaboreUser!.sub))
})

router.post('/sala/mensagens', ...base, async (req: Request, res: Response) => {
  const v = validarTextoSala(req.body?.texto)
  if (!v.ok) { res.status(400).json({ error: v.erro }); return }
  const mensagem = await falarComoJoao(req.proLaboreUser!.sub, paraValido(req.body?.para), v.texto)
  res.status(201).json(mensagem)
})

// Também separado do envio: um webhook lento não atrasa a fala do João nem a resposta do Claude.
router.post('/sala/mensagens/:id/avisar-ultron', ...base, async (req: Request, res: Response) => {
  const pendente = (await pendentesDoUltron(req.proLaboreUser!.sub)).find(m => m.id === String(req.params.id))
  if (!pendente) { res.status(404).json({ error: 'Não há fala pendente para o Ultron com esse id.' }); return }
  res.json({ aviso: await avisarUltron(pendente.id) })
})

// Pedido separado do envio: a fala do João aparece na hora e o Claude responde em seguida.
router.post('/sala/mensagens/:id/claude', ...base, async (req: Request, res: Response) => {
  const r = await responderComoClaude(req.proLaboreUser!.sub, String(req.params.id))
  if (!r.ok) { res.status(r.status).json({ error: r.erro }); return }
  res.json(r.mensagem)
})

export default router
