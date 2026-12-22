// Sala ao vivo: regras e o caminho inteiro com banco e IA de mentira.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import type { MensagemSala } from '../src/lib/salaAoVivoRegras'

type Linha = Record<string, unknown> & { id: string; criadoEm: Date }
let linhas: Linha[] = []
let n = 0
const bate = (l: Linha, w: Record<string, unknown>): boolean => Object.entries(w).every(([k, v]) => {
  if (v && typeof v === 'object') {
    const c = v as { in?: unknown[]; not?: unknown; gte?: Date }
    if (c.in) return c.in.includes(l[k])
    if ('not' in c) return l[k] !== c.not
    if (c.gte) return (l[k] as Date) >= c.gte
  }
  return l[k] === v
})
const filtra = (a: { where: Record<string, unknown>; orderBy?: { criadoEm: string }; take?: number }) => {
  const r = linhas.filter(l => bate(l, a.where)).sort((x, y) => (a.orderBy?.criadoEm === 'desc' ? -1 : 1) * (+x.criadoEm - +y.criadoEm))
  return r.slice(0, a.take ?? r.length)
}
const falso = {
  ultronMensagemAgente: {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const id = (data.id as string) ?? `m${++n}`
      if (linhas.some(l => l.id === id)) throw Object.assign(new Error('único'), { code: 'P2002' })
      const l = { ...data, id, criadoEm: new Date(Date.now() - 1000 + linhas.length) } as Linha
      linhas.push(l); return l
    },
    findMany: async (a: Parameters<typeof filtra>[0]) => filtra(a),
    findFirst: async (a: Parameters<typeof filtra>[0]) => filtra(a)[0] ?? null,
    count: async (a: Parameters<typeof filtra>[0]) => filtra(a).length,
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: object }) => { const r = filtra({ where }); r.forEach(l => Object.assign(l, data)); return { count: r.length } },
  },
  musePessoalAuditoria: { findFirst: async () => null, create: async () => ({}) },
  iaEnvio: { create: async () => ({}) },
}
// O banco de mentira entra antes de carregar o código da sala (por isso require, e não import no topo).
const caminhoPrisma = require.resolve('../src/lib/prisma')
require.cache[caminhoPrisma] = { id: caminhoPrisma, filename: caminhoPrisma, loaded: true, exports: { prisma: falso } } as unknown as NodeJS.Module
const sala = require('../src/lib/salaAoVivo') as typeof import('../src/lib/salaAoVivo')
const { assinar, avisarUltron, configWebhook } = require('../src/lib/salaWebhook') as typeof import('../src/lib/salaWebhook')
const { conversaDaSala, historicoParaClaude, idResposta, paraValido, podeFalarComoUltron, salaLigada, validarTextoSala } = require('../src/lib/salaAoVivoRegras') as typeof import('../src/lib/salaAoVivoRegras')
beforeEach(() => { linhas = []; delete process.env.ANTHROPIC_API_KEY })

test('nasce desligada e só a chave do dono fala como Ultron', () => {
  assert.equal(salaLigada({}), false)
  assert.equal(salaLigada({ SALA_AO_VIVO: '0' }), false)
  assert.equal(salaLigada({ SALA_AO_VIVO: '1' }), true)
  assert.equal(podeFalarComoUltron('DONO', 'EQUIPE'), true)
  assert.equal(podeFalarComoUltron('SUPERVISOR', 'v1'), false)
  assert.equal(podeFalarComoUltron('VENDEDOR', 'v1'), false)
})
test('texto vazio ou longo demais não entra; destino desconhecido vale para os dois', () => {
  assert.equal(validarTextoSala('  ').ok, false)
  assert.equal(validarTextoSala(null).ok, false)
  assert.equal(validarTextoSala('a'.repeat(4001)).ok, false)
  assert.deepEqual(validarTextoSala(' oi '), { ok: true, texto: 'oi' })
  assert.equal(paraValido('x'), 'TODOS')
})
test('histórico: nomes certos, sem dinheiro nem CPF, começa por fala de fora', () => {
  const m = (autor: MensagemSala['autor'], texto: string): MensagemSala => ({ id: texto, autor, para: 'TODOS', texto, emRespostaAId: null, criadoEm: new Date() })
  const h = historicoParaClaude([m('CLAUDE', 'antiga'), m('JOAO', 'vendi por R$ 12.500, CPF 123.456.789-09'), m('ULTRON', 'anotado'), m('CLAUDE', 'boa')])
  assert.deepEqual(h.map(x => x.role), ['user', 'assistant'])
  assert.match(h[0].content, /\[João\].*\[Ultron\] anotado/s)
  assert.doesNotMatch(h[0].content, /12\.500|123\.456/)
})
test('fala para os dois fica pendente para o Ultron; só para o Claude, não', async () => {
  await sala.falarComoJoao('u1', 'CLAUDE', 'só claude')
  const m = await sala.falarComoJoao('u1', 'TODOS', 'os dois')
  await sala.falarComoJoao('u2', 'TODOS', 'outra loja')
  assert.deepEqual((await sala.pendentesDoUltron('u1')).map(x => x.id), [m.id])
})
test('Ultron responde uma vez, sai da fila, e não alcança outra loja', async () => {
  const m = await sala.falarComoJoao('u1', 'TODOS', 'oi')
  assert.equal((await sala.falarComoUltron('u2', 'intruso', m.id)).ok, false)
  assert.equal((await sala.falarComoUltron('u1', 'cheguei', m.id)).ok, true)
  assert.equal((await sala.pendentesDoUltron('u1')).length, 0)
  const de_novo = await sala.falarComoUltron('u1', 'cheguei', m.id)
  assert.equal(!de_novo.ok && de_novo.status, 409)
  assert.equal((await sala.falarComoUltron('u1', 'mais uma coisa', null)).ok, true)
  assert.equal((await sala.estadoDaSala('u1')).ultron.naSala, true)
})
test('Claude sem chave explica o motivo e não grava nada', async () => {
  const m = await sala.falarComoJoao('u1', 'TODOS', 'oi')
  const r = await sala.responderComoClaude('u1', m.id)
  assert.equal(!r.ok && r.status, 503)
  assert.equal(linhas.length, 1)
})
test('Claude responde pela API uma vez só, e conta sem crédito vira aviso claro', async () => {
  const { createServer } = await import('node:http')
  let chamadas = 0, semCredito = true, corpo = ''
  const srv = createServer((req, res) => {
    let b = ''; req.on('data', d => { b += d }); req.on('end', () => {
      chamadas++; corpo = b; res.setHeader('content-type', 'application/json')
      if (semCredito) { res.statusCode = 400; res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } })); return }
      res.end(JSON.stringify({ id: 'x', type: 'message', role: 'assistant', model: 'm', stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: 'Fala, João.' }] }))
    })
  })
  await new Promise<void>(ok => srv.listen(0, ok))
  process.env.ANTHROPIC_API_KEY = 'teste'
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(srv.address() as { port: number }).port}`
  try {
    const m = await sala.falarComoJoao('u1', 'TODOS', 'oi, vale R$ 900?')
    const falha = await sala.responderComoClaude('u1', m.id)
    assert.match(falha.ok ? '' : falha.erro, /sem crédito/)
    semCredito = false
    const r = await sala.responderComoClaude('u1', m.id)
    assert.equal(r.ok && r.mensagem.texto, 'Fala, João.')
    assert.doesNotMatch(corpo, /900/)
    await sala.responderComoClaude('u1', m.id)
    assert.equal(chamadas, 2)
    assert.equal(linhas.filter(l => l.id === idResposta('CLAUDE', m.id) && l.conversaId === conversaDaSala('u1')).length, 1)
  } finally { srv.close(); delete process.env.ANTHROPIC_BASE_URL }
})
test('webhook: desligado sem https ou sem segredo forte', async () => {
  const segredo = 'x'.repeat(16)
  assert.equal(configWebhook({}), null)
  assert.equal(configWebhook({ SALA_ULTRON_WEBHOOK_URL: 'http://a.b/c', SALA_ULTRON_WEBHOOK_SEGREDO: segredo }), null)
  assert.equal(configWebhook({ SALA_ULTRON_WEBHOOK_URL: 'https://a.b/c', SALA_ULTRON_WEBHOOK_SEGREDO: 'curto' }), null)
  assert.equal(await avisarUltron('m1', {}, async () => { throw new Error('não pode chamar') }), 'DESLIGADO')
})
test('webhook: aviso assinado, sem o texto da conversa, e falha não derruba nada', async () => {
  const env = { SALA_ULTRON_WEBHOOK_URL: 'https://a.b/c', SALA_ULTRON_WEBHOOK_SEGREDO: 's'.repeat(20) }
  let visto: RequestInit | undefined
  const r = await avisarUltron('m1', env, (async (_u: unknown, o?: RequestInit) => { visto = o; return new Response('', { status: 200 }) }) as typeof fetch)
  const h = visto!.headers as Record<string, string>
  assert.equal(r, 'ENTREGUE')
  assert.equal(h['x-aries-assinatura'], assinar(env.SALA_ULTRON_WEBHOOK_SEGREDO, h['x-aries-hora'], String(visto!.body)))
  assert.deepEqual(Object.keys(JSON.parse(String(visto!.body))).sort(), ['evento', 'lerEm', 'mensagemId', 'responderEm'])
})
test('webhook: repete quando o Ultron está fora, com o mesmo evento, e desiste no erro de configuração', async () => {
  const env = { SALA_ULTRON_WEBHOOK_URL: 'https://a.b/c', SALA_ULTRON_WEBHOOK_SEGREDO: 's'.repeat(20) }
  const com = async (respostas: Array<number | 'cai'>) => {
    const eventos: string[] = []
    const r = await avisarUltron('m1', env, (async (_u: unknown, o?: RequestInit) => {
      eventos.push((o!.headers as Record<string, string>)['x-aries-evento']); const s = respostas[eventos.length - 1]
      if (s === 'cai') throw new Error('fora'); return new Response('', { status: s })
    }) as typeof fetch, [0, 1, 1])
    return { r, eventos }
  }
  assert.deepEqual(await com(['cai', 503, 200]), { r: 'ENTREGUE', eventos: ['m1', 'm1', 'm1'] })
  assert.deepEqual(await com([500, 500, 500]), { r: 'FALHOU', eventos: ['m1', 'm1', 'm1'] })
  assert.deepEqual(await com([401]), { r: 'FALHOU', eventos: ['m1'] })
})
test('aviso entregue marca a fala como recebida, mas ela segue na fila até o Ultron responder', async () => {
  const m = await sala.falarComoJoao('u1', 'TODOS', 'oi')
  assert.equal(m.ultronAvisado, false)
  await sala.avisarEMarcar('u1', m.id, async () => 'FALHOU')
  assert.equal((await sala.ultimasDaSala('u1'))[0].ultronAvisado, false)
  await sala.avisarEMarcar('u1', m.id, async () => { throw new Error('não pode vazar') })
  await sala.avisarEMarcar('u1', m.id, async () => 'ENTREGUE')
  assert.equal((await sala.ultimasDaSala('u1'))[0].ultronAvisado, true)
  assert.equal((await sala.pendentesDoUltron('u1')).length, 1)
})
