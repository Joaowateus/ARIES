// Sala ao vivo: regras e o caminho inteiro com banco e IA de mentira.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

type Linha = Record<string, unknown> & { id: string; criadoEm: Date }
let linhas: Linha[] = [], escutas: Linha[] = []
let n = 0
const bate = (l: Linha, w: Record<string, unknown>): boolean => Object.entries(w).every(([k, v]) => {
  if (v && typeof v === 'object') {
    const c = v as { in?: unknown[]; not?: unknown; gte?: Date; gt?: Date }
    if (c.in) return c.in.includes(l[k])
    if ('not' in c) return l[k] !== c.not
    if (c.gt) return (l[k] as Date) > c.gt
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
  musePessoalToken: { update: async () => ({}) },
  musePessoalAuditoria: {
    findFirst: async ({ where }: { where: Record<string, unknown> }) => escutas.filter(l => bate(l, where)).at(-1) ?? null,
    create: async ({ data }: { data: Record<string, unknown> }) => { escutas.push({ ...data, id: 'a', criadoEm: new Date() }) },
  },
}
// O banco de mentira entra antes de carregar o código da sala (por isso require, e não import no topo).
const caminhoPrisma = require.resolve('../src/lib/prisma')
require.cache[caminhoPrisma] = { id: caminhoPrisma, filename: caminhoPrisma, loaded: true, exports: { prisma: falso } } as unknown as NodeJS.Module
const sala = require('../src/lib/salaAoVivo') as typeof import('../src/lib/salaAoVivo')
const { assinar, avisarUltron, configWebhook } = require('../src/lib/salaWebhook') as typeof import('../src/lib/salaWebhook')
const { MAX_FALAS_SEM_JOAO, falaPara, paraValido, podeUsarSala, salaLigada, validarTextoSala } = require('../src/lib/salaAoVivoRegras') as typeof import('../src/lib/salaAoVivoRegras')
beforeEach(() => { linhas = []; escutas = [] })

test('nasce desligada e só a chave do dono fala como Ultron', () => {
  assert.equal(salaLigada({}), false)
  assert.equal(salaLigada({ SALA_AO_VIVO: '0' }), false)
  assert.equal(salaLigada({ SALA_AO_VIVO: '1' }), true)
  assert.equal(podeUsarSala('DONO', 'EQUIPE'), true)
  assert.equal(podeUsarSala('SUPERVISOR', 'v1'), false)
  assert.equal(podeUsarSala('VENDEDOR', 'v1'), false)
})
test('texto vazio ou longo demais não entra; destino desconhecido vale para os dois', () => {
  assert.equal(validarTextoSala('  ').ok, false)
  assert.equal(validarTextoSala(null).ok, false)
  assert.equal(validarTextoSala('a'.repeat(4001)).ok, false)
  assert.deepEqual(validarTextoSala(' oi '), { ok: true, texto: 'oi' })
  assert.equal(paraValido('x'), 'TODOS')
})
test('fala para os dois fica pendente para o Ultron; só para o Claude, não', async () => {
  await sala.falarComoJoao('u1', 'CLAUDE', 'só claude')
  const m = await sala.falarComoJoao('u1', 'TODOS', 'os dois')
  await sala.falarComoJoao('u2', 'TODOS', 'outra loja')
  assert.deepEqual((await sala.pendentesDoUltron('u1')).map(x => x.id), [m.id])
})
test('Ultron responde uma vez, sai da fila, e não alcança outra loja', async () => {
  const m = await sala.falarComoJoao('u1', 'TODOS', 'oi')
  assert.equal((await sala.falarComoAgente('u2', 'ULTRON', 'intruso', m.id)).ok, false)
  assert.equal((await sala.falarComoAgente('u1', 'ULTRON', 'cheguei', m.id)).ok, true)
  assert.equal((await sala.pendentesDoUltron('u1')).length, 0)
  const de_novo = await sala.falarComoAgente('u1', 'ULTRON', 'cheguei', m.id)
  assert.equal(!de_novo.ok && de_novo.status, 409)
  assert.equal((await sala.falarComoAgente('u1', 'ULTRON', 'mais uma coisa', null)).ok, true)
  assert.equal((await sala.estadoDaSala('u1')).ultron.naSala, true)
})
test('webhook: desligado sem https ou sem segredo forte', async () => {
  const segredo = 'x'.repeat(32)
  assert.equal(configWebhook({}), null)
  assert.equal(configWebhook({ SALA_ULTRON_WEBHOOK_URL: 'http://a.b/c', SALA_ULTRON_WEBHOOK_SEGREDO: segredo }), null)
  assert.equal(configWebhook({ SALA_ULTRON_WEBHOOK_URL: 'https://a.b/c', SALA_ULTRON_WEBHOOK_SEGREDO: 'x'.repeat(31) }), null)
  assert.equal(await avisarUltron('m1', {}, async () => { throw new Error('não pode chamar') }), 'DESLIGADO')
})
test('webhook: aviso assinado, sem o texto da conversa, e falha não derruba nada', async () => {
  const env = { SALA_ULTRON_WEBHOOK_URL: 'https://a.b/c', SALA_ULTRON_WEBHOOK_SEGREDO: 's'.repeat(32) }
  let visto: RequestInit | undefined
  const r = await avisarUltron('m1', env, (async (_u: unknown, o?: RequestInit) => { visto = o; return new Response('', { status: 200 }) }) as typeof fetch)
  const h = visto!.headers as Record<string, string>
  assert.equal(r, 'ENTREGUE')
  assert.equal(h['x-aries-assinatura'], assinar(env.SALA_ULTRON_WEBHOOK_SEGREDO, h['x-aries-hora'], String(visto!.body)))
  assert.deepEqual(Object.keys(JSON.parse(String(visto!.body))).sort(), ['evento', 'lerEm', 'mensagemId', 'responderEm'])
})
test('webhook: repete quando o Ultron está fora, com o mesmo evento, e desiste no erro de configuração', async () => {
  const env = { SALA_ULTRON_WEBHOOK_URL: 'https://a.b/c', SALA_ULTRON_WEBHOOK_SEGREDO: 's'.repeat(32) }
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
test('escuta: cada agente recebe o que é dele, sem a própria fala, e não alcança outra loja', async () => {
  const m0 = await sala.falarComoJoao('u1', 'TODOS', 'oi')
  await sala.falarComoJoao('u1', 'ULTRON', 'só ultron')
  await sala.falarComoAgente('u1', 'CLAUDE', 'oi, João', m0.id)
  await sala.falarComoAgente('u1', 'ULTRON', 'cheguei', m0.id)
  assert.deepEqual((await sala.falasNovas('u1', 'CLAUDE', m0.id))!.map(m => m.texto), ['cheguei'])
  assert.deepEqual((await sala.falasNovas('u1', 'ULTRON', m0.id))!.map(m => m.texto), ['só ultron', 'oi, João'])
  assert.equal(await sala.falasNovas('u2', 'CLAUDE', m0.id), null)
  assert.equal(falaPara('CLAUDE', { autor: 'JOAO', para: 'ULTRON' }), false)
})
test('presença é de cada agente e não grava a cada consulta', async () => {
  await sala.marcarEscuta('t', 'u1', 'CLAUDE'); await sala.marcarEscuta('t', 'u1', 'CLAUDE')
  assert.equal(escutas.length, 1)
  await sala.marcarEscuta('t', 'u1', 'CLAUDE', new Date(Date.now() + 59_000)); assert.equal(escutas.length, 1)
  await sala.marcarEscuta('t', 'u1', 'CLAUDE', new Date(Date.now() + 61_000)); assert.equal(escutas.length, 2)
  const e = await sala.estadoDaSala('u1')
  assert.equal(e.claude.naSala, true); assert.equal(e.ultron.naSala, false)
  assert.equal((await sala.estadoDaSala('u1', new Date(Date.now() + 121_000))).claude.naSala, false)
})
test('agentes não conversam sem fim: param e só o João destrava', async () => {
  await sala.falarComoJoao('u1', 'TODOS', 'oi')
  for (let i = 0; i < MAX_FALAS_SEM_JOAO; i++) assert.equal((await sala.falarComoAgente('u1', i % 2 ? 'ULTRON' : 'CLAUDE', `f${i}`, null)).ok, true)
  const r = await sala.falarComoAgente('u1', 'CLAUDE', 'mais', null)
  assert.equal(!r.ok && r.status, 429)
  await sala.falarComoJoao('u1', 'TODOS', 'segue')
  assert.equal((await sala.falarComoAgente('u1', 'CLAUDE', 'seguindo', null)).ok, true)
})
