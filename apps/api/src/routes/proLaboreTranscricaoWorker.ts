// Endpoints do worker local de transcrição (Doutrina ARIES v15).
// Autenticação própria por TRANSCRICAO_WORKER_TOKEN (Bearer ou
// x-transcricao-worker-token) — não é login de usuário nem chave pessoal.
// Sem token configurado na API: 503 honesto e a fila fica PENDENTE.
import { Router, Request, Response, NextFunction } from 'express'
import { prisma } from '../lib/prisma'
import { arquivoDaMidia } from '../lib/assistenteMidia'
import {
  claimTranscricao, concluirTranscricao, extrairTokenWorker, falharTranscricao,
  renovarLeaseTranscricao, statusFilaTranscricao, tokenTranscricaoWorkerValido,
  transcricaoWorkerConfigurado, validarConclusaoTranscricao, workerIdValido,
} from '../lib/transcricaoWorker'

const router = Router()

function autenticarWorker(req: Request, res: Response, next: NextFunction): void {
  if (!transcricaoWorkerConfigurado()) {
    res.status(503).json({
      success: false,
      code: 'TRANSCRICAO_WORKER_NAO_CONFIGURADO',
      message: 'Worker de transcrição não configurado na API (TRANSCRICAO_WORKER_TOKEN). A fila fica PENDENTE.',
    })
    return
  }
  if (!tokenTranscricaoWorkerValido(extrairTokenWorker(req.headers))) {
    res.status(401).json({ success: false, code: 'TRANSCRICAO_WORKER_TOKEN_INVALIDO', message: 'Token do worker inválido.' })
    return
  }
  next()
}

const corpo = (req: Request): Record<string, unknown> =>
  (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>

function workerDoPedido(req: Request, res: Response): string | null {
  const bruto = corpo(req).workerId ?? req.headers['x-worker-id']
  const workerId = workerIdValido(bruto)
  if (!workerId) {
    res.status(400).json({ success: false, code: 'WORKER_ID_INVALIDO', message: 'Informe workerId válido (letras, números, ponto, hífen, sublinhado; até 64).' })
    return null
  }
  return workerId
}

router.use('/transcricao-worker', autenticarWorker)

router.get('/transcricao-worker/status', async (_req: Request, res: Response) => {
  res.json({ success: true, configurado: true, fila: await statusFilaTranscricao() })
})

router.post('/transcricao-worker/claim', async (req: Request, res: Response) => {
  const workerId = workerDoPedido(req, res)
  if (!workerId) return
  const trabalho = await claimTranscricao(workerId)
  res.json({ success: true, trabalho })
})

router.get('/transcricao-worker/midias/:id/arquivo', async (req: Request, res: Response) => {
  const workerId = workerDoPedido(req, res)
  if (!workerId) return
  const midia = await prisma.assistenteMidia.findUnique({
    where: { id: String(req.params.id) },
    select: { mensagemId: true, tipo: true, status: true, transcricaoStatus: true, transcricaoWorkerId: true },
  })
  if (!midia || midia.tipo !== 'AUDIO') {
    res.status(404).json({ success: false, code: 'MIDIA_NAO_ENCONTRADA', message: 'Áudio não encontrado.' })
    return
  }
  if (midia.transcricaoStatus !== 'PROCESSANDO' || midia.transcricaoWorkerId !== workerId) {
    res.status(409).json({ success: false, code: 'LEASE_DE_OUTRO_WORKER', message: 'Este áudio não está reservado para este worker (faça claim antes).' })
    return
  }
  const arquivo = await arquivoDaMidia(midia.mensagemId)
  if (!arquivo || arquivo.status !== 'OK') {
    res.status(410).json({ success: false, code: 'ARQUIVO_INDISPONIVEL', message: 'Arquivo do áudio indisponível.' })
    return
  }
  res.setHeader('Content-Type', arquivo.mime)
  res.setHeader('Content-Length', String(arquivo.dados.length))
  res.setHeader('Cache-Control', 'no-store')
  res.send(arquivo.dados)
})

router.post('/transcricao-worker/midias/:id/renovar', async (req: Request, res: Response) => {
  const workerId = workerDoPedido(req, res)
  if (!workerId) return
  const leaseAte = await renovarLeaseTranscricao(String(req.params.id), workerId)
  if (!leaseAte) {
    res.status(409).json({ success: false, code: 'LEASE_PERDIDO', message: 'Lease não pertence a este worker.' })
    return
  }
  res.json({ success: true, leaseAte })
})

router.post('/transcricao-worker/midias/:id/concluir', async (req: Request, res: Response) => {
  const workerId = workerDoPedido(req, res)
  if (!workerId) return
  const validado = validarConclusaoTranscricao(req.body)
  if (!validado.ok) {
    res.status(400).json({ success: false, code: 'CONCLUSAO_INVALIDA', message: validado.erro })
    return
  }
  const ok = await concluirTranscricao(String(req.params.id), workerId, validado.dados)
  if (!ok) {
    res.status(409).json({ success: false, code: 'LEASE_PERDIDO', message: 'Lease não pertence a este worker; texto não gravado.' })
    return
  }
  res.json({ success: true, status: 'CONCLUIDA' })
})

router.post('/transcricao-worker/midias/:id/falhar', async (req: Request, res: Response) => {
  const workerId = workerDoPedido(req, res)
  if (!workerId) return
  const b = corpo(req)
  const erro = typeof b.erro === 'string' && b.erro.trim() ? b.erro.trim() : 'Falha sem detalhe reportada pelo worker.'
  const resultado = await falharTranscricao(String(req.params.id), workerId, erro, b.definitivo === true)
  if (!resultado) {
    res.status(409).json({ success: false, code: 'LEASE_PERDIDO', message: 'Lease não pertence a este worker.' })
    return
  }
  res.json({ success: true, ...resultado })
})

export default router
