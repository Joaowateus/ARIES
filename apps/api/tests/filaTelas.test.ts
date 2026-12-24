// IA sem custo novo · etapa 3 — as telas pela fila de pensamento (IA paga desligada, o padrão).
// Pergunte: a pergunta respondida pela regra vai para a fila com o pacote da própria conversa (sem os
// números em R$). Inteligência: a leitura comentada é pedida pela gestão e aparece datada. Pesquisa: a
// lacuna vai para a fila e a resposta aceita vira ficha "Investigada", que espera a aprovação do João.
// Com banco (DATABASE_URL); sem banco, a parte de banco é pulada. Cria uma loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { conferirAchado } from '../src/lib/filaPensamento'
import { chaveDoTermo, pesquisarTodas } from '../src/lib/cerebroPesquisa'
import app from '../src/app'

const CHAVE = `chave-servico-teste-${randomUUID()}`
const ACHADO = JSON.stringify({ enunciado: 'Retomar o contato em até 48 horas aumenta a resposta do cliente que sumiu.', resumo: 'Contato rápido e com motivo claro funciona melhor.', quandoUsar: 'Cliente parou de responder depois da proposta.', limites: 'Não insistir depois de pedido para parar.', hipotese: 'Hipótese: medir a taxa de resposta antes e depois.', fontes: ['https://exemplo.org/estudo-follow-up'] })

test('pesquisa pela fila: JSON com ideia e fonte https; recusa sem fonte, com R$ ou fora do formato', () => {
  const ok = conferirAchado(ACHADO)
  assert.equal(ok.ok, true)
  if (ok.ok) assert.deepEqual(ok.achado.fontes, ['https://exemplo.org/estudo-follow-up'])
  const motivo = (t: string) => { const r = conferirAchado(t); return r.ok ? null : r.motivo }
  assert.match(String(motivo('texto solto')), /JSON|enunciado/)
  assert.match(String(motivo(JSON.stringify({ enunciado: 'x', fontes: ['http://inseguro.org'] }))), /https/)
  assert.match(String(motivo(JSON.stringify({ enunciado: 'Desconto de R$ 500 resolve', fontes: ['https://a.org'] }))), /dinheiro/)
  assert.match(String(motivo(JSON.stringify({ enunciado: '', fontes: ['https://a.org'] }))), /enunciado/)
})

let temBanco = false
let servidor: Server
let base = ''
const loja = { id: '', ana: '', bruno: '' }

before(async () => {
  process.env.FILA_PENSAMENTO_CHAVE = CHAVE
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Fila Telas', email: `fila-telas-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  const cria = (nome: string) => prisma.vendedor.create({ data: { usuarioId: u.id, nome, papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })
  const [a, b] = await Promise.all([cria('Ana Vendedora'), cria('Bruno Vendedor')])
  loja.ana = a.id; loja.bruno = b.id
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = (vendedorId: string | null) => signProLaboreToken(vendedorId ? { sub: loja.id, email: 'x@teste.local', nome: 'Teste', papel: 'VENDEDOR', vendedorId } : { sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
async function pessoa(metodo: string, rota: string, vendedorId: string | null, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore${rota}`, { method: metodo, headers: { Authorization: `Bearer ${token(vendedorId)}`, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}
async function agente(rota: string, corpo: unknown) {
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico${rota}`, { method: 'POST', headers: { 'x-fila-chave': CHAVE, 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  return { status: r.status, corpo: await r.json() as any }
}

test('Pergunte: manda para o ARIES pensar com o pacote da conversa (sem R$); só a dona da pergunta pede', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const conversa = await prisma.pergunteConversa.create({
    data: {
      usuarioId: loja.id, pessoaId: loja.ana, papel: 'VENDEDOR', pergunta: 'Como estou no mês?', resposta: 'Você tem 12 leads e faturou R$ 30.000,00.', naoSabe: false,
      valores: [{ nome: 'Leads do mês', unidade: 'QTD', valor: 12, periodoTexto: 'este mês', escopo: 'você', faixa: 'ATENCAO', comparacao: { valor: 9, variacao: 33.3 } }, { nome: 'Faturamento', unidade: 'BRL', valor: 30000, periodoTexto: 'este mês', escopo: 'você' }],
    },
  })
  assert.equal((await pessoa('POST', `/fila-pensamento/pergunte/${conversa.id}`, loja.bruno)).status, 404)
  const r = await pessoa('POST', `/fila-pensamento/pergunte/${conversa.id}`, loja.ana)
  assert.equal(r.status, 201); assert.equal(r.corpo.tipo, 'PERGUNTA'); assert.equal(r.corpo.origem, `pergunte:${conversa.id}`)
  assert.equal(r.corpo.numerosDe, conversa.criadoEm.toISOString())
  const f = await prisma.filaPensamento.findUnique({ where: { id: r.corpo.id } })
  const json = JSON.stringify(f!.pacote)
  assert.ok(json.includes('Leads do mês') && json.includes('"numero":12'), json)
  assert.ok(!json.includes('30000') && !json.includes('30.000') && !json.includes('Faturamento'), json)
  // O Ultron responde com os números do pacote; a Ana vê na tela dela.
  assert.equal((await agente(`/${f!.id}/responder`, { agente: 'ULTRON', resposta: 'Você está com 12 leads, 9 no mês passado: subiu 33,3%. Priorize os quentes hoje.' })).status, 200)
  const minhas = await pessoa('GET', '/fila-pensamento/minhas', loja.ana)
  assert.match(minhas.corpo.itens.find((i: any) => i.id === f!.id).resposta, /12 leads/)
})

test('Inteligência: leitura comentada pedida pela gestão, respondida pela fila e mostrada com data', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await pessoa('POST', '/intel/leitura/pensar', loja.ana)).status, 403)
  const antes = await pessoa('GET', '/intel/leitura/comentada', null)
  assert.equal(antes.status, 200); assert.equal(antes.corpo.comentada, null); assert.equal(antes.corpo.pedido, null)
  const p = await pessoa('POST', '/intel/leitura/pensar', null)
  assert.equal(p.status, 201); assert.equal(p.corpo.tipo, 'LEITURA'); assert.equal(p.corpo.origem, `intel:leitura:${antes.corpo.mes}`)
  const f = await prisma.filaPensamento.findUnique({ where: { id: p.corpo.id } })
  const pacote = f!.pacote as { vendas?: unknown; leads?: { mes?: number } }
  assert.ok(pacote.vendas && pacote.leads, JSON.stringify(pacote))
  assert.ok(!/faturamento"|R\$/.test(JSON.stringify(pacote)), 'nada de valor em reais no pacote')
  const aberto = await pessoa('GET', '/intel/leitura/comentada', null)
  assert.equal(aberto.corpo.pedido.id, p.corpo.id); assert.equal(aberto.corpo.comentada, null)
  const leads = pacote.leads?.mes ?? 0
  assert.equal((await agente(`/${f!.id}/responder`, { agente: 'CLAUDE', resposta: `O mês tem ${leads} leads até agora. O ponto a olhar é o gargalo do funil.` })).status, 200)
  const depois = await pessoa('GET', '/intel/leitura/comentada', null)
  assert.equal(depois.corpo.pedido, null)
  assert.equal(depois.corpo.comentada.respondidoPor, 'CLAUDE'); assert.ok(depois.corpo.comentada.respondidoEm && depois.corpo.comentada.numerosDe)
  assert.match(depois.corpo.comentada.resposta, /gargalo/)
})

test('Pesquisa: lacuna vai para a fila; resposta aceita vira ficha Investigada esperando o João', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const termo = `Como funciona a técnica de follow up depois da proposta ${randomUUID().slice(0, 6)}`
  await prisma.pergunteConversa.create({ data: { usuarioId: loja.id, pessoaId: loja.ana, papel: 'VENDEDOR', pergunta: termo, resposta: 'Não sei.', naoSabe: true } })
  const chave = chaveDoTermo(termo)
  const lida = await pessoa('GET', '/cerebro/pesquisa', null)
  assert.equal(lida.corpo.agente.modo, 'FILA'); assert.equal(lida.corpo.agente.ligado, true)
  assert.equal(lida.corpo.pauta.find((l: any) => l.chave === chave)?.naFila, null)
  const pedida = await pessoa('POST', `/cerebro/pesquisa/${chave}/pesquisar`, null)
  assert.equal(pedida.status, 200, JSON.stringify(pedida.corpo)); assert.equal(pedida.corpo.naFila.tipo, 'LACUNA')
  const naPauta = (await pessoa('GET', '/cerebro/pesquisa', null)).corpo.pauta.find((l: any) => l.chave === chave)
  assert.equal(naPauta.naFila.id, pedida.corpo.naFila.id)
  const f = await prisma.filaPensamento.findUnique({ where: { id: pedida.corpo.naFila.id } })
  assert.match(JSON.stringify(f!.pacote), /formato/)
  const semFonte = await agente(`/${f!.id}/responder`, { agente: 'ULTRON', resposta: JSON.stringify({ enunciado: 'Ideia sem fonte' }) })
  assert.equal(semFonte.status, 422)
  assert.equal(await prisma.cerebroAfirmacao.count({ where: { usuarioId: loja.id, origemId: chave } }), 0)
  const ok = await agente(`/${f!.id}/responder`, { agente: 'ULTRON', resposta: ACHADO })
  assert.equal(ok.status, 200, JSON.stringify(ok.corpo))
  const ficha = await prisma.cerebroAfirmacao.findFirst({ where: { usuarioId: loja.id, origemId: chave } })
  assert.ok(ficha, 'a ficha nasceu')
  assert.equal(ficha!.estado, 'INVESTIGADA'); assert.match(ficha!.autor ?? '', /Ultron pela fila/); assert.match(ficha!.explicacao ?? '', /exemplo\.org/)
  const depois = (await pessoa('GET', '/cerebro/pesquisa', null)).corpo.pauta.find((l: any) => l.chave === chave)
  assert.equal(depois.afirmacaoId, ficha!.id); assert.equal(depois.naFila, null)
  assert.equal((await pessoa('POST', `/cerebro/pesquisa/${chave}/pesquisar`, null)).status, 409)
})

test('Pesquisa semanal sem API paga: a lacuna mais pesada de cada conta vai para a fila, sem repetir', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const termo = `Qual a melhor técnica de fechamento ${randomUUID().slice(0, 6)}`
  await prisma.pergunteConversa.create({ data: { usuarioId: loja.id, pessoaId: loja.bruno, papel: 'VENDEDOR', pergunta: termo, resposta: 'Não sei.', naoSabe: true } })
  const r = await pesquisarTodas(20_000)
  assert.equal(r.pesquisasFeitas, 0); assert.match(String(r.pesquisaMotivo), /^fila:/)
  const abertas = await prisma.filaPensamento.findMany({ where: { usuarioId: loja.id, tipo: 'LACUNA', situacao: 'ABERTA' } })
  assert.equal(abertas.length, 1); assert.equal(abertas[0].pedidoPor, 'SISTEMA')
  await pesquisarTodas(20_000)
  assert.equal(await prisma.filaPensamento.count({ where: { usuarioId: loja.id, tipo: 'LACUNA', situacao: 'ABERTA' } }), 1, 'não repete enquanto a da conta está na fila')
})
