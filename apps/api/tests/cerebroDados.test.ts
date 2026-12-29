// Departamento 11 · Dados (estrutura dos 12, 28/12/2026): o erro da previsão do mês fechado contra as previsões
// gravadas todo dia (a rotina do dia passa a gravar), o teste diário de divergência entre telas, o dicionário, os
// detectores e as divergências da Central; agente ligado; R$ só para o dono (P1); só leitura. Loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { AGENTE_DADOS, proximosPassos } from '../src/lib/cerebroDados'
import { cartas } from '../src/lib/cerebroCartas'
import { CHAVE_TESTE_DIARIO } from '../src/lib/cerebroEstrutura'
import { FICHAS_PADRAO, PREVISAO_DIA, calcular, guardarRetratos, hojeBrt } from '../src/lib/metricas'

const CHAVE = 'chave-teste-dados-0123456789abcdefghi'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`)

// O mês fechado (o anterior ao de hoje, no fuso da loja).
const hoje = hojeBrt(new Date())
const [ano, mes] = hoje.slice(0, 7).split('-').map(Number)
const anterior = new Date(Date.UTC(ano, mes - 2, 1)).toISOString().slice(0, 7)

test('o 11 tem o erro da previsão no dicionário e o agente de dados ligado', () => {
  const a = cartas().find(c => c.chave === AGENTE_DADOS)!
  assert.equal(a.acima, 'carta-dep-dados'); assert.equal(a.nucleo, '05')
  assert.match(cartas().find(c => c.chave === 'carta-dep-dados')!.medidoPor, /erro_previsao/)
  const f = FICHAS_PADRAO.find(x => x.chave === 'erro_previsao')!
  assert.equal(f.unidade, 'PCT'); assert.equal(f.melhor, 'MENOR')
})

test('os próximos passos em ordem, com o erro medido ou o motivo de não medir', () => {
  assert.deepEqual(proximosPassos({ divergenciasTelas: 2, diasComTeste: 5, divergenciasVF: 1, centralAbertas: 1, erroPrevisao: 10, diasErro: 10, motivoErro: null, previsoesNoMes: 3 }), [
    'No último teste diário, 2 números não bateram entre as telas: corrigir a fonte antes de usar o número.',
    '1 pagamento de comissão não bate com as vendas ligadas (30 dias): conferir com o 08.',
    '1 divergência da Central está em aberto: resolver na Saúde da Central.',
    'A previsão do mês fechado errou em média 10% (10 dias gravados).',
  ])
  assert.deepEqual(proximosPassos({ divergenciasTelas: null, diasComTeste: 0, divergenciasVF: 0, centralAbertas: 0, erroPrevisao: null, diasErro: 0, motivoErro: 'Previsão gravada em 0 dias de 2026-11; precisa de 7', previsoesNoMes: 1 }), [
    'O teste diário de divergência não rodou nos últimos 30 dias: conferir a rotina do dia.',
    'Erro da previsão ainda não medido (Previsão gravada em 0 dias de 2026-11; precisa de 7). A rotina do dia grava a previsão; neste mês, 1 dia gravado.',
  ])
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', vazia: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Dados', email: `dad-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.vazia = (await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Dados Vazia', email: `dadv-${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  const v = await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })
  // Mês fechado: faturamento real de 100 mil; a previsão gravada em 10 dias (5 × 90 mil e 5 × 110 mil) erra 10% em média.
  const meio = new Date(`${anterior}-15T15:00:00.000Z`)
  await prisma.venda.create({ data: { usuarioId: u.id, vendedorId: v.id, data: meio, confirmadaEm: meio, valorVenda: 100_000, valorProLabore: 1_000, valorComissao: 500 } })
  for (let d = 1; d <= 10; d++) await prisma.metricaPadrao.create({ data: { usuarioId: u.id, chave: PREVISAO_DIA, escopo: 'LOJA', dia: dia(`${anterior}-${String(d).padStart(2, '0')}`), valor: d <= 5 ? 90_000 : 110_000 } })
  // Teste diário de divergência: dois dias, o último com 2 pares que não bateram.
  await prisma.metricaPadrao.create({ data: { usuarioId: u.id, chave: CHAVE_TESTE_DIARIO, escopo: 'LOJA', dia: dia(hojeBrt(new Date(Date.now() - DIA))), valor: 0 } })
  await prisma.metricaPadrao.create({ data: { usuarioId: u.id, chave: CHAVE_TESTE_DIARIO, escopo: 'LOJA', dia: dia(hoje), valor: 2 } })
  await prisma.detector.create({ data: { usuarioId: u.id, chave: `teste-${randomUUID().slice(0, 6)}`, ativo: true } as any })
  await prisma.centralDivergencia.create({ data: { usuarioId: u.id, fonte: 'TESTE', descricao: 'Divergência de teste' } })
  await prisma.centralDivergencia.create({ data: { usuarioId: u.id, fonte: 'TESTE', descricao: 'Resolvida', resolvidaEm: new Date(), resolvidaPor: 'Teste' } })
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = () => signProLaboreToken({ sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })

test('a métrica: o erro médio contra o real do mês fechado; sem 7 dias gravados, não mede e diz por quê', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const r = await calcular('erro_previsao', { usuarioId: loja.id, papel: 'DONO' }, { inicio: hoje, fim: hoje })
  assert.equal(r.valor, 10); assert.equal(r.amostra, 10)
  assert.deepEqual(r.detalhe, { mes: anterior, diasGravados: 10, real: 100_000, previsaoMedia: 100_000 })
  const v = await calcular('erro_previsao', { usuarioId: loja.vazia, papel: 'DONO' }, { inicio: hoje, fim: hoje })
  assert.equal(v.valor, null); assert.match((v.detalhe as any).motivo, /^Previsão gravada em 0 dias de .*; precisa de 7$/)
})

test('a rotina do dia passa a gravar a previsão do mês (sem apagar nada)', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const antes = await prisma.metricaPadrao.count({ where: { usuarioId: loja.id } })
  await guardarRetratos(new Date())
  const g = await prisma.metricaPadrao.findUnique({ where: { usuarioId_chave_escopo_dia: { usuarioId: loja.id, chave: PREVISAO_DIA, escopo: 'LOJA', dia: dia(hoje) } } })
  assert.ok(g && g.valor != null, 'previsão de hoje gravada')
  assert.ok(await prisma.metricaPadrao.count({ where: { usuarioId: loja.id } }) > antes, 'só acrescenta')
  assert.equal(await prisma.metricaPadrao.count({ where: { usuarioId: loja.id, chave: PREVISAO_DIA, dia: { lt: dia(`${hoje.slice(0, 7)}-01`) } } }), 10, 'as do mês fechado ficam')
})

test('GET /cerebro/dados (dono com R$) e a rota do agente (sem R$); a estrutura mostra o 11 ativo', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await fetch(`${base}/pro-labore/cerebro/dados`)).status, 401)
  const b = await (await fetch(`${base}/pro-labore/cerebro/dados`, { headers: { Authorization: `Bearer ${token()}` } })).json() as any
  assert.equal(b.indicador.valor, 0)
  assert.deepEqual([b.divergenciaEntreTelas.ultimoDia, b.divergenciaEntreTelas.divergencias, b.divergenciaEntreTelas.diasComTeste, b.divergenciaEntreTelas.diasComDivergencia], [hoje, 2, 2, 1])
  assert.deepEqual([b.previsao.erroMesFechado.valorPct, b.previsao.erroMesFechado.real, b.previsao.erroMesFechado.diasGravados], [10, 100_000, 10])
  assert.equal(b.previsao.gravadasNoMes, 1)
  assert.deepEqual([b.detectores.ativos, b.centralDivergenciasAbertas, b.dicionario.fichas], [1, 1, FICHAS_PADRAO.length])
  assert.match(b.proximosPassos[0], /^No último teste diário, 2 números não bateram/)
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico/dados/fonte-unica?usuarioId=${loja.id}`, { headers: { 'x-fila-chave': CHAVE } })
  assert.equal(r.status, 200)
  const txt = await r.text(), a = JSON.parse(txt)
  assert.deepEqual([a.previsao.hoje, a.previsao.erroMesFechado.real, a.previsao.erroMesFechado.previsaoMedia, a.emReais], [null, null, null, false])
  assert.equal(a.previsao.erroMesFechado.valorPct, 10, 'o erro em % o agente vê')
  for (const x of ['R$', '100000', '90000', '110000']) assert.ok(!txt.includes(x), x)
  const e = await (await fetch(`${base}/pro-labore/cerebro/estrutura`, { headers: { Authorization: `Bearer ${token()}` } })).json() as any
  const d = e.departamentos[10]
  assert.equal(d.numero, '11'); assert.equal(d.estado, 'ATIVO')
  assert.equal(d.entidades.find((x: any) => x.nome === 'Testes diários de divergência (30 dias)').quantidade, 2)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Previsões gravadas no mês').quantidade, 1)
  assert.ok(d.agentes.some((x: any) => x.chave === AGENTE_DADOS))
})
