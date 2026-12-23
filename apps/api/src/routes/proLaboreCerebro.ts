// Segundo Cérebro · Fase 1 — leitura da memória única (afirmações) e sincronização sob pedido.
// Toda leitura passa pela mesma regra de quem vê dos aprendizados da Central Ultron (podeVerAfirmacao):
// o servidor filtra; a tela nunca recebe o que a pessoa não pode ver.
import { Router, type Request, type Response } from 'express'
import { baseSessao } from './proLaboreMusePessoal'
import { ESTADOS, TIPOS, ErroCerebro, decidirAfirmacao, lerAfirmacao, lerMemoria, sincronizarConta } from '../lib/cerebroMemoria'

const router = Router()
const texto = (v: unknown, max = 120) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

router.get('/cerebro/memoria', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const tipo = texto(req.query.tipo, 20), estado = texto(req.query.estado, 30)
  if (tipo && !(TIPOS as readonly string[]).includes(tipo)) { res.status(400).json({ error: 'Tipo desconhecido' }); return }
  if (estado && !(ESTADOS as readonly string[]).includes(estado)) { res.status(400).json({ error: 'Estado desconhecido' }); return }
  const limite = Math.max(1, Math.min(100, Number(req.query.limite) || 30))
  res.json(await lerMemoria(c.usuarioId, c.papel, c.pessoa, { q: texto(req.query.q), tipo, estado, limite }))
})

router.get('/cerebro/memoria/:id', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const a = await lerAfirmacao(c.usuarioId, c.papel, c.pessoa, String(req.params.id))
  if (!a) { res.status(404).json({ error: 'Não encontrada' }); return }
  res.json(a)
})

// Fase 2: o dono aprova ou rejeita uma ficha de conhecimento externo (nada é apagado; tudo vira versão).
router.post('/cerebro/memoria/:id/decidir', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const decisao = req.body?.decisao
  if (decisao !== 'APROVAR' && decisao !== 'REJEITAR') { res.status(400).json({ error: 'Decisão deve ser APROVAR ou REJEITAR' }); return }
  try { res.json(await decidirAfirmacao(c.usuarioId, c.papel, c.pessoa, String(req.params.id), decisao, texto(req.body?.motivo, 300))) }
  catch (e) { if (e instanceof ErroCerebro) { res.status(e.status).json({ error: e.message }); return } throw e }
})

// Só o dono pede a sincronização na hora (a rotina da hora já faz sozinha).
router.post('/cerebro/memoria/sincronizar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  if (c.papel !== 'DONO') { res.status(403).json({ error: 'Só o dono sincroniza a memória.' }); return }
  res.json(await sincronizarConta(c.usuarioId))
})

export default router
