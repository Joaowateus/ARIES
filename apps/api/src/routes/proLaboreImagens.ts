// Imagens dos mapas mentais: o navegador manda o arquivo original (só reduz
// quando passa do limite) como binário puro — sem base64, que aumenta 33% e
// esbarra no limite do JSON. Aceita ainda o formato antigo (data URL). Aqui confere o tipo pelo conteúdo (não pelo que o cliente diz), guarda e
// devolve um endereço público com chave aleatória — a tag <img> não envia
// o token de login, então a chave longa é o que protege.
import express, { Router, Request, Response } from 'express'
import { z } from 'zod'
import { requireProLaboreAuth } from '../middleware/authProLabore'
import { criarImagem, imagemPorChave, tipoPelaAssinatura } from '../lib/armazenamento'

const router = Router()
// A Vercel recusa requisições acima de 4,5 MB; o site manda no máximo 3,5 MB.
const MAX_BYTES = 4 * 1024 * 1024

router.post('/imagens', requireProLaboreAuth, express.raw({ type: 'application/octet-stream', limit: MAX_BYTES }), async (req: Request, res: Response) => {
  let dados: Buffer | null = null
  if (Buffer.isBuffer(req.body)) dados = req.body
  else {
    const parse = z.object({ dataUrl: z.string().max(1_100_000) }).safeParse(req.body)
    const m = parse.success ? parse.data.dataUrl.match(/^data:image\/[a-z+]+;base64,([A-Za-z0-9+/=]+)$/) : null
    if (m) dados = Buffer.from(m[1], 'base64')
  }
  if (!dados || !dados.length) {
    res.status(400).json({ error: 'Imagem inválida' })
    return
  }
  if (dados.length > MAX_BYTES) {
    res.status(413).json({ error: 'Imagem grande demais (máx. 4 MB)' })
    return
  }
  const mime = tipoPelaAssinatura(dados)
  if (!mime) {
    res.status(400).json({ error: 'Formato não aceito — use JPG, PNG, WebP ou GIF' })
    return
  }
  const chave = await criarImagem(req.proLaboreUser!.sub, mime, dados)
  res.status(201).json({ caminho: `/pro-labore/imagens/${chave}` })
})

router.get('/imagens/:chave', async (req: Request, res: Response) => {
  const chave = String(req.params.chave)
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(chave)) {
    res.status(404).end()
    return
  }
  const img = await imagemPorChave(chave)
  if (!img) {
    res.status(404).end()
    return
  }
  // O site e a API ficam em domínios diferentes: libera o uso em <img>.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
  res.setHeader('Content-Type', img.mime)
  // s-maxage: a Vercel guarda a imagem no CDN; a mesma foto não volta a consultar o banco nem o armazenamento.
  res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable')
  res.send(img.dados)
})

export default router
