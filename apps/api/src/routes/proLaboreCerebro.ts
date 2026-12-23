// Segundo Cérebro · Fase 1 — leitura da memória única (afirmações) e sincronização sob pedido.
// Toda leitura passa pela mesma regra de quem vê dos aprendizados da Central Ultron (podeVerAfirmacao):
// o servidor filtra; a tela nunca recebe o que a pessoa não pode ver.
import { Router, type Request, type Response } from 'express'
import { baseSessao } from './proLaboreMusePessoal'
import { lerEpisodios, sincronizarEpisodios } from '../lib/cerebroEpisodios'
import { TIPOS_ENSINO, ensinar, resolverEnsino, type TipoEnsino } from '../lib/cerebroEnsinamentos'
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

// Fase 3: o dono ensina o ARIES (vira afirmação na hora, com tipo, conflitos e pergunta quando há dúvida).
const falha = (res: Response, e: unknown) => { if (e instanceof ErroCerebro) { res.status(e.status).json({ error: e.message }); return } throw e }
router.post('/cerebro/ensinamentos', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const tipo = req.body?.tipo
  if (tipo !== 'CLASSIFICAR' && !(TIPOS_ENSINO as readonly string[]).includes(tipo)) { res.status(400).json({ error: 'Tipo deve ser ENSINAMENTO, DECISAO, PREFERENCIA, HIPOTESE ou CLASSIFICAR' }); return }
  const texto = typeof req.body?.texto === 'string' ? req.body.texto.slice(0, 2000) : ''
  try { res.json(await ensinar(c.usuarioId, c.papel, c.pessoa, { texto, tipo: tipo as TipoEnsino | 'CLASSIFICAR', privado: req.body?.privado === true })) } catch (e) { falha(res, e) }
})
router.post('/cerebro/ensinamentos/:id/resolver', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const acao = req.body?.acao
  if (acao !== undefined && !['MANTER_AMBAS', 'SUBSTITUI', 'DESCARTAR'].includes(acao)) { res.status(400).json({ error: 'Ação inválida' }); return }
  const tipo = req.body?.tipo
  if (tipo !== undefined && !(TIPOS_ENSINO as readonly string[]).includes(tipo)) { res.status(400).json({ error: 'Tipo inválido' }); return }
  try { res.json(await resolverEnsino(c.usuarioId, c.papel, c.pessoa, String(req.params.id), { tipo, acao })) } catch (e) { falha(res, e) }
})

// Só o dono pede a sincronização na hora (a rotina da hora já faz sozinha).
router.post('/cerebro/memoria/sincronizar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  if (c.papel !== 'DONO') { res.status(403).json({ error: 'Só o dono sincroniza a memória.' }); return }
  const memoria = await sincronizarConta(c.usuarioId)
  res.json({ ...memoria, ...(await sincronizarEpisodios(c.usuarioId)) })
})

// Fase 4: episódios (atuações com resultado medido) e a cobertura; vendedor vê só as próprias conversas.
router.get('/cerebro/episodios', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  res.json(await lerEpisodios(c.usuarioId, c.papel, c.pessoa))
})

export default router
