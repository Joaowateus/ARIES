// Trava da API paga (ordem do João: nada de API paga no sistema).
// Prova que, sem IA_MODO=API, NENHUMA chamada sai para a Anthropic, mesmo com
// a ANTHROPIC_API_KEY no ambiente: um servidor falso no lugar da Anthropic
// conta as requisições e precisa terminar com zero. O controle positivo
// (IA_MODO=API) mostra que o servidor falso de fato recebe quando a trava abre.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import type { AddressInfo } from 'node:net'

let requisicoes = 0
let servidor: http.Server

before(async () => {
  servidor = http.createServer((req, res) => {
    requisicoes++
    req.resume()
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ id: 'msg_falso', type: 'message', role: 'assistant', model: 'falso', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }))
    })
  })
  await new Promise<void>(r => servidor.listen(0, '127.0.0.1', r))
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  process.env.ANTHROPIC_API_KEY = 'chave-falsa-de-teste'
})
after(() => new Promise<void>(r => servidor.close(() => r())))

function arquivosTs(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = path.join(dir, n)
    return statSync(p).isDirectory() ? arquivosTs(p) : p.endsWith('.ts') ? [p] : []
  })
}

test('conexão única: só o iaModelo.ts cria o cliente da Anthropic', () => {
  const src = path.join(__dirname, '..', 'src')
  const criam = arquivosTs(src).filter(f => /new Anthropic\s*\(/.test(readFileSync(f, 'utf8'))).map(f => path.relative(src, f))
  assert.deepEqual(criam, [path.join('lib', 'iaModelo.ts')])
})

test('sem IA_MODO=API (padrão), com a chave no ambiente: trava fechada e zero chamadas', async () => {
  for (const modo of [undefined, 'SEM_API', '', 'api-nao', 'sim']) {
    if (modo === undefined) delete process.env.IA_MODO; else process.env.IA_MODO = modo
    const { iaLigada, motivoIaDesligada, clienteAnthropic, IaDesligada } = await import('../src/lib/iaModelo')
    assert.equal(iaLigada(), false, `IA_MODO=${modo}`)
    assert.match(String(motivoIaDesligada()), /IA_MODO/)
    assert.throws(() => clienteAnthropic(20_000), IaDesligada)
  }
  delete process.env.IA_MODO
  // As funções reais de cada parte do sistema caem no texto por regra (null) sem tocar na rede.
  const smIA = await import('../src/lib/smIA')
  const copilotoIA = await import('../src/lib/copilotoIA')
  assert.equal(smIA.iaLigada(), false)
  assert.equal(copilotoIA.iaLigada(), false)
  assert.equal(await smIA.responderPergunta('u-teste', 'Produção', 'como estamos?', [], { posts: 3 }), null)
  assert.equal(await smIA.tituloDaSemana('u-teste', 'Semana', { posts: 3 }), null)
  assert.equal(await copilotoIA.classificarMensagemAgente('u-teste', 'quem eu atendo agora?'), null)
  assert.equal(requisicoes, 0, 'nenhuma requisição pode chegar à Anthropic com a trava fechada')
})

test('motivo sem chave: com IA_MODO=API mas sem ANTHROPIC_API_KEY continua desligada', async () => {
  const { iaLigada, motivoIaDesligada } = await import('../src/lib/iaModelo')
  process.env.IA_MODO = 'API'
  const chave = process.env.ANTHROPIC_API_KEY
  delete process.env.ANTHROPIC_API_KEY
  try {
    assert.equal(iaLigada(), false)
    assert.match(String(motivoIaDesligada()), /ANTHROPIC_API_KEY/)
  } finally { process.env.ANTHROPIC_API_KEY = chave; delete process.env.IA_MODO }
  assert.equal(requisicoes, 0)
})

test('controle: só com IA_MODO=API e a chave a chamada sai (o servidor falso recebe)', async () => {
  const { iaLigada, clienteAnthropic } = await import('../src/lib/iaModelo')
  process.env.IA_MODO = 'API'
  try {
    assert.equal(iaLigada(), true)
    const r = await clienteAnthropic(5_000).messages.create({ model: 'falso', max_tokens: 5, messages: [{ role: 'user', content: 'oi' }] })
    assert.equal(r.id, 'msg_falso')
    assert.equal(requisicoes, 1)
  } finally { delete process.env.IA_MODO }
})
