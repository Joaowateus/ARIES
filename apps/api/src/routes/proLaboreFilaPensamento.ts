// Fila de pensamento (IA sem custo novo, etapa 2).
// Lado da pessoa (login): pedir, ver os próprios pedidos e, na gestão, a medição.
// Lado do agente (Ultron/Claude pelo canal): chave de serviço FILA_PENSAMENTO_CHAVE na Vercel,
// enviada em "x-fila-chave" ou "Authorization: Bearer". Sem a chave configurada, o lado do
// agente fica fechado (503). Nenhuma rota daqui envia mensagem a ninguém.
import crypto from 'crypto'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { baseSessao } from './proLaboreMusePessoal'
import { ErroFila, TIPOS_PEDIDO, agenteValido, assumirPedido, medirFila, meusPedidos, pedidosAbertos, pedirPensamento, responderPedido, type TipoPedido } from '../lib/filaPensamento'

const router = Router()
const GESTAO = new Set(['DONO', 'SUPERVISOR'])

const falha = (res: Response, e: unknown) => {
  if (e instanceof ErroFila) { res.status(e.status).json({ error: e.message }); return }
  throw e
}

// ---------- Pessoa ----------

router.post('/fila-pensamento', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const tipo = String(req.body?.tipo ?? 'PERGUNTA').toUpperCase()
  if (!(TIPOS_PEDIDO as readonly string[]).includes(tipo)) { res.status(400).json({ error: 'Tipo deve ser PERGUNTA, LEITURA ou LACUNA' }); return }
  if (tipo !== 'PERGUNTA' && !GESTAO.has(c.papel)) { res.status(403).json({ error: 'Leitura e lacuna são pedidos da gestão.' }); return }
  // Os fatos do pacote vêm sempre do servidor (etapa 3); a tela manda só o texto do pedido.
  try { res.status(201).json(await pedirPensamento({ usuarioId: c.usuarioId, pedidoPor: c.pessoa, papel: c.papel, tipo: tipo as TipoPedido, pedido: String(req.body?.pedido ?? ''), origem: typeof req.body?.origem === 'string' ? req.body.origem : 'tela' })) }
  catch (e) { falha(res, e) }
})

router.get('/fila-pensamento/minhas', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  res.json({ itens: await meusPedidos(c.usuarioId, c.pessoa) })
})

router.get('/fila-pensamento/medicao', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  if (!GESTAO.has(c.papel)) { res.status(403).json({ error: 'A medição da fila é vista pela gestão.' }); return }
  res.json(await medirFila(c.usuarioId))
})

// ---------- Agente (chave de serviço) ----------

export function chaveFilaValida(apresentada: string | null | undefined, esperada = process.env.FILA_PENSAMENTO_CHAVE): boolean {
  const e = esperada?.trim()
  if (!e || e.length < 24 || !apresentada) return false
  const a = Buffer.from(apresentada.trim()), b = Buffer.from(e)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function servico(req: Request, res: Response, next: NextFunction) {
  if ((process.env.FILA_PENSAMENTO_CHAVE?.trim().length ?? 0) < 24) { res.status(503).json({ error: 'Chave de serviço da fila não configurada (FILA_PENSAMENTO_CHAVE).' }); return }
  const bearer = /^Bearer (.+)$/.exec(req.header('authorization') ?? '')?.[1]
  if (!chaveFilaValida(req.header('x-fila-chave') ?? bearer)) { res.status(401).json({ error: 'Chave de serviço inválida' }); return }
  next()
}

router.get('/fila-pensamento/servico/abertos', servico, async (req: Request, res: Response) => {
  res.json({ itens: await pedidosAbertos(new Date(), Number(req.query.limite) || 20) })
})

router.post('/fila-pensamento/servico/:id/assumir', servico, async (req: Request, res: Response) => {
  try { res.json(await assumirPedido(String(req.params.id), agenteValido(req.body?.agente))) } catch (e) { falha(res, e) }
})

router.post('/fila-pensamento/servico/:id/responder', servico, async (req: Request, res: Response) => {
  try { res.json(await responderPedido(String(req.params.id), agenteValido(req.body?.agente), req.body?.resposta)) } catch (e) { falha(res, e) }
})

router.get('/fila-pensamento/servico/medicao', servico, async (_req: Request, res: Response) => {
  res.json(await medirFila(null))
})

export default router
