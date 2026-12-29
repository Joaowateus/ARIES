// Anotações do João conectadas a departamento (28/12/2026): nasce branca (RECEBIDA)
// no destino escolhido, o agente do departamento lê mascarado na fila de absorção,
// o consenso move para verdade e só então o estudo do agente entrega como conhecimento.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { destinoAnotacao, decidirAfirmacao, sincronizarConta } from '../src/lib/cerebroMemoria'
import { destinoDaFicha } from '../src/lib/cerebroEstrutura'
import { norteSugerido } from '../src/lib/cerebroCartas'

const CHAVE = 'chave-teste-anotacoes-0123456789abcdef'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default

test('destino da anotação: departamento escolhido manda; ensinamento comum continua no cérebro', () => {
  assert.equal(destinoAnotacao('cerebro_ensinamentos', 'anotacao-02-abcdef0123456789'), '02')
  assert.equal(destinoAnotacao('cerebro_ensinamentos', 'anotacao-N1-abcdef0123456789'), 'N1')
  assert.equal(destinoAnotacao('cerebro_ensinamentos', 'anotacao-99-abcdef0123456789'), null)
  assert.equal(destinoDaFicha('cerebro_ensinamentos', 'anotacao-05-abcdef0123456789', '02'), '05')
  assert.equal(destinoDaFicha('cerebro_ensinamentos', 'hash-comum', null), 'N1')
  assert.equal(norteSugerido('cerebro_ensinamentos', 'anotacao-02-abcdef0123456789'), 'carta-dep-pd')
  assert.equal(norteSugerido('cerebro_ensinamentos', 'anotacao-05-abcdef0123456789'), 'carta-dep-comercial')
  assert.equal(norteSugerido('cerebro_ensinamentos', 'anotacao-N1-abcdef0123456789'), 'carta-dep-cerebro')
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Anotações', email: `anotacoes-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  await sincronizarConta(u.id)
  const cartaPd = await prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: u.id, origemId: 'carta-dep-pd' } })
  await decidirAfirmacao(u.id, 'DONO', 'Dono', cartaPd.id, 'APROVAR')
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = (vendedorId: string | null) => signProLaboreToken(vendedorId
  ? { sub: loja.id, email: 'x@teste.local', nome: 'Teste', papel: 'VENDEDOR', vendedorId }
  : { sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
async function pessoa(metodo: string, rota: string, vendedorId: string | null, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore${rota}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token(vendedorId)}`, 'content-type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  })
  return { status: r.status, corpo: await r.json() as any }
}
async function agente(metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico${rota}`, {
    method: metodo,
    headers: { 'x-fila-chave': CHAVE, 'content-type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  })
  return { status: r.status, corpo: await r.json() as any }
}

test('ponta a ponta: dono anota em dois departamentos, agente lê mascarado, consenso absorve, estudo entrega', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const semLogin = await fetch(`${base}/pro-labore/cerebro/anotacoes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  assert.equal(semLogin.status, 401)
  assert.equal((await pessoa('POST', '/cerebro/anotacoes', loja.ana, { texto: 'Anotação longa o bastante para validar.', destinos: ['02'] })).status, 403)
  assert.equal((await pessoa('POST', '/cerebro/anotacoes', null, { texto: 'curta', destinos: ['02'] })).status, 400)
  assert.equal((await pessoa('POST', '/cerebro/anotacoes', null, { texto: 'Anotação longa o bastante para validar.', destinos: ['99'] })).status, 400)

  const criada = await pessoa('POST', '/cerebro/anotacoes', null, {
    titulo: 'Teste anotação fluxo',
    texto: 'Experimento anotacaofluxo: testar roteiro curto de atendimento antes de virar processo. Custo de referência R$ 1.234,56 só para provar máscara.',
    destinos: ['02', '05'],
  })
  assert.equal(criada.status, 201, JSON.stringify(criada.corpo))
  assert.equal(criada.corpo.estado, 'AGUARDANDO_ABSORCAO')
  assert.deepEqual(criada.corpo.destinos.map((d: any) => d.destino), ['02', '05'])
  assert.ok(criada.corpo.destinos.every((d: any) => d.estado === 'RECEBIDA'))
  const grupo = criada.corpo.grupo
  const fichaPd = criada.corpo.destinos.find((d: any) => d.destino === '02').fichaId

  // filamento: conectar destino novo à mesma anotação, idempotente
  const conectada = await pessoa('POST', `/cerebro/anotacoes/${grupo}/conectar`, null, { destino: '04' })
  assert.equal(conectada.status, 200, JSON.stringify(conectada.corpo))
  assert.deepEqual(conectada.corpo.destinos.map((d: any) => d.destino), ['02', '04', '05'])
  assert.ok(conectada.corpo.destinos.every((d: any) => d.estado === 'RECEBIDA'))
  const deNovo = await pessoa('POST', `/cerebro/anotacoes/${grupo}/conectar`, null, { destino: '04' })
  assert.equal(deNovo.status, 200)
  assert.equal(deNovo.corpo.destinos.length, 3, 'conectar de novo não duplica ficha')
  assert.equal((await pessoa('POST', `/cerebro/anotacoes/${grupo}/conectar`, loja.ana, { destino: '03' })).status, 403)
  assert.equal((await pessoa('POST', `/cerebro/anotacoes/${grupo}/conectar`, null, { destino: '99' })).status, 400)
  assert.equal((await pessoa('POST', '/cerebro/anotacoes/abcdef0123456789abcdef01/conectar', null, { destino: '03' })).status, 404)

  const lista = await pessoa('GET', '/cerebro/anotacoes', null)
  assert.equal(lista.status, 200)
  assert.ok(lista.corpo.itens.some((a: any) => a.grupo === grupo && a.estado === 'AGUARDANDO_ABSORCAO'))
  assert.equal((await pessoa('GET', '/cerebro/anotacoes', loja.ana)).status, 403)

  const estrutura = await pessoa('GET', '/cerebro/estrutura', null)
  assert.equal(estrutura.status, 200)
  assert.equal(estrutura.corpo.fichas.semDepartamento, 0)

  const doAgente = await agente('GET', `/cerebro/anotacoes?usuarioId=${loja.id}&destino=02`)
  assert.equal(doAgente.status, 200, JSON.stringify(doAgente.corpo))
  const item = doAgente.corpo.itens.find((a: any) => a.fichaId === fichaPd)
  assert.ok(item, 'agente do P&D lê a anotação esperando absorção')
  assert.equal(item.destinoNome, '02 · Pesquisa e Desenvolvimento')
  assert.equal(item.norteSugerido, 'carta-dep-pd')
  assert.ok(!JSON.stringify(item).includes('1.234'), 'R$ mascarado para o agente')

  const esperando = await agente('GET', '/fichas-esperando?destino=02&limite=100')
  assert.equal(esperando.status, 200)
  const naFila = esperando.corpo.itens.find((a: any) => a.id === fichaPd)
  assert.ok(naFila?.anotacao && naFila.destino === '02' && naFila.norteSugerido === 'carta-dep-pd')
  assert.ok(!JSON.stringify(naFila).includes('1.234'))

  const proposta = await agente('POST', '/consensos', {
    agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: fichaPd,
    proposta: 'Absorver a anotação do João como experimento do P&D com roteiro curto medido.',
    prova: 'Anotação do dono conectada ao P&D e lida pela fila de absorção do departamento.',
    teste: 'Teste cerebroAnotacoes confere destino, máscara, consenso e estudo do agente.',
    reversao: 'Reverter volta a ficha para RECEBIDA com versão; nada é apagado.',
    norte: 'carta-dep-pd',
    comoServe: 'Serve o P&D porque transforma a ideia do João em experimento com resultado medido.',
  })
  assert.equal(proposta.status, 201, JSON.stringify(proposta.corpo))
  const consenso = await agente('POST', `/consensos/${proposta.corpo.id}/posicao`, {
    agente: 'ULTRON', posicao: 'CONCORDA', motivo: 'Conferi destino, estado e caminho de absorção da anotação.',
  })
  assert.equal(consenso.status, 200, JSON.stringify(consenso.corpo))
  assert.equal(consenso.corpo.estado, 'APLICADO')
  assert.equal((await prisma.cerebroAfirmacao.findUniqueOrThrow({ where: { id: fichaPd } })).estado, 'APROVADA')

  const estudo = await agente('POST', '/cerebro/ensinar', {
    agente: 'ULTRON', usuarioId: loja.id, tema: 'anotacaofluxo roteiro', departamento: 'carta-dep-pd',
  })
  assert.equal(estudo.status, 200, JSON.stringify(estudo.corpo))
  assert.ok(estudo.corpo.conhecimento.some((a: any) => a.id === fichaPd), 'depois de absorvida, entra no estudo do agente')
  assert.ok(!JSON.stringify(estudo.corpo).includes('1.234'))

  const arquivada = await pessoa('POST', `/cerebro/anotacoes/${grupo}/arquivar`, null, {})
  assert.equal(arquivada.status, 200, JSON.stringify(arquivada.corpo))
  assert.equal(arquivada.corpo.estado, 'ARQUIVADA')
  const depois = await agente('GET', `/cerebro/anotacoes?usuarioId=${loja.id}&destino=05`)
  assert.ok(!depois.corpo.itens.some((a: any) => a.grupo === grupo))
})
