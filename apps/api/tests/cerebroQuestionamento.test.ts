// Questionamento entre departamentos com número (Etapa 4, 25/12): Demanda aperta Comercial pela conversão, Comercial
// devolve com o número de leads; resolvem entre si (acordo aceito pelo outro lado) ou o cérebro anota onde o número
// não fecha e o João decide. O número de cada fala é do servidor. Puro + banco; loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { contaDaMeta, metricasDaMesa } from '../src/lib/cerebroQuestionamento'
import { mesDe } from '../src/lib/cerebroMetas'

const CHAVE = 'chave-teste-questionamento-0123456789'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default

test('a conta da Big Meta: leads × conversão contra o alvo, e o que falta', () => {
  const nao = contaDaMeta(10, 100, 5)
  assert.equal(nao.vendasSustentadas, 5); assert.equal(nao.fecha, false); assert.equal(nao.faltamLeads, 100); assert.equal(nao.conversaoNecessaria, 10)
  assert.match(nao.explicacao, /100 leads a mais \(200 no total\).*conversão de 10%/)
  const sim = contaDaMeta(10, 250, 5)
  assert.equal(sim.fecha, true); assert.equal(sim.vendasSustentadas, 12); assert.equal(sim.faltamLeads, 0)
  const sem = contaDaMeta(10, 40, null)
  assert.equal(sem.fecha, null); assert.match(sem.explicacao, /Sem conversão/)
  assert.ok(metricasDaMesa().every(m => m.unidade !== 'BRL'), 'P1: nenhuma métrica em R$ vai para a mesa')
  assert.ok(metricasDaMesa().some(m => m.chave === 'conversao_lead_venda'))
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Questionamento', email: `q-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  const t = new Date(Date.now() - 10 * 86_400_000)
  await prisma.lead.createMany({ data: Array.from({ length: 100 }, (_, i) => ({ usuarioId: u.id, nomeCliente: `Lead ${i}`, etapa: 'LEAD', criadoEm: t })) })
  for (let i = 0; i < 5; i++) {
    const m = await prisma.smMotoEstoque.create({ data: { usuarioId: u.id, modelo: 'CG 160', marca: 'Honda', ano: 2024, cor: 'preta', km: 0, preco: 20_000, entradaEm: t } })
    await prisma.venda.create({ data: { usuarioId: u.id, vendedorId: loja.ana, data: t, valorVenda: 20_000, valorProLabore: 500, valorComissao: 300, motoId: m.id } })
  }
  // Big Meta ativa do mês: 10 vendas (as regras dela são da Etapa 3).
  await prisma.cerebroMeta.create({ data: { usuarioId: u.id, mes: mesDe(), tipo: 'BIG', camada: 0, etapa: 'VENDA', alvo: 10, criadaPor: 'CLAUDE', confirmadaPor: 'ULTRON', estado: 'ATIVA', norte: 'carta-dep-comercial' } })
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = (vendedorId: string | null) => signProLaboreToken(vendedorId ? { sub: loja.id, email: 'x@teste.local', nome: 'Teste', papel: 'VENDEDOR', vendedorId } : { sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
async function pessoa(metodo: string, rota: string, vendedorId: string | null, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore${rota}`, { method: metodo, headers: { Authorization: `Bearer ${token(vendedorId)}`, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}
async function agente(metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico${rota}`, { method: metodo, headers: { 'x-fila-chave': CHAVE, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}
const ids: Record<string, string> = {}
const ABRE = { de: 'carta-dep-demanda', para: 'carta-dep-comercial', metrica: 'conversao_lead_venda', pedido: 10, texto: 'Mandamos 100 leads no mês e a conversão em venda está baixa para a Big Meta.' }

test('abre com número do servidor; validações; a vez é do outro lado; acordo só vale com aceite do outro', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('GET', '/questionamentos/metricas')).corpo.metricas.some((m: any) => m.chave === 'faturamento'), false, 'sem métrica em R$')
  assert.equal((await agente('POST', '/questionamentos', { agente: 'ULTRON', usuarioId: loja.id, ...ABRE, metrica: 'faturamento' })).status, 400, 'R$ não entra')
  assert.equal((await agente('POST', '/questionamentos', { agente: 'ULTRON', usuarioId: loja.id, ...ABRE, para: 'carta-dep-demanda' })).status, 400)
  assert.equal((await agente('POST', '/questionamentos', { agente: 'ULTRON', usuarioId: loja.id, ...ABRE, para: 'carta-agente-ultron' })).status, 400)
  assert.equal((await agente('POST', '/questionamentos', { agente: 'ULTRON', usuarioId: loja.id, ...ABRE, texto: 'curto' })).status, 400)
  const a = await agente('POST', '/questionamentos', { agente: 'ULTRON', usuarioId: loja.id, ...ABRE, valor: 99 })
  assert.equal(a.status, 201); assert.equal(a.corpo.usuarioId, undefined)
  const f0 = a.corpo.falas[0]
  assert.equal(f0.valor, 5, 'o número é do servidor (5 vendas ÷ 100 leads), não do agente'); assert.equal(f0.pedido, 10); assert.equal(f0.folga, -5)
  assert.equal(a.corpo.agentePara, 'CLAUDE'); assert.equal(a.corpo.vezDe, 'Claude'); assert.equal(a.corpo.deNome, 'Departamento 04 · Marketing e Aquisição')
  assert.match(a.corpo.contaMeta.explicacao, /Não fecha: 100 leads .* 5 vendas; a Big Meta é 10/)
  assert.equal((await agente('POST', '/questionamentos', { agente: 'CLAUDE', usuarioId: loja.id, ...ABRE, de: 'carta-dep-comercial', para: 'carta-dep-demanda' })).status, 409, 'um aberto por par')
  assert.equal((await agente('POST', `/questionamentos/${a.corpo.id}/falar`, { agente: 'ULTRON', metrica: 'leads_novos', texto: 'Falando de novo antes da vez do outro lado.' })).status, 409)
  const r = await agente('POST', `/questionamentos/${a.corpo.id}/falar`, { agente: 'CLAUDE', metrica: 'leads_novos', pedido: 200, texto: 'Com 100 leads a conversão de hoje não sustenta 10 vendas; precisamos de 200.', acordo: 'Demanda sobe para 150 leads e Comercial leva a conversão a 7% neste mês.' })
  assert.equal(r.status, 200); assert.equal(r.corpo.falas[1].valor, 100); assert.equal(r.corpo.falas[1].folga, -100); assert.equal(r.corpo.esperandoAceite, 'Ultron')
  assert.equal((await agente('POST', `/questionamentos/${a.corpo.id}/aceitar`, { agente: 'CLAUDE', motivo: 'Eu mesmo propus este acordo.' })).status, 409)
  const ok = await agente('POST', `/questionamentos/${a.corpo.id}/aceitar`, { agente: 'ULTRON', motivo: 'Fecha a conta: 150 × 7% ≈ 10 vendas.' })
  assert.equal(ok.status, 200); assert.equal(ok.corpo.estado, 'ACORDO'); assert.match(ok.corpo.acordo, /aceito por Ultron/)
  assert.equal((await agente('POST', `/questionamentos/${a.corpo.id}/falar`, { agente: 'ULTRON', metrica: 'leads_novos', texto: 'Tentando falar depois do acordo fechado.' })).status, 409)
})

test('sem acordo em duas falas de cada lado: o cérebro anota onde o número não fecha; o João decide', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const a = await agente('POST', '/questionamentos', { agente: 'CLAUDE', usuarioId: loja.id, de: 'carta-dep-comercial', para: 'carta-dep-demanda', metrica: 'leads_novos', pedido: 200, texto: 'Para 10 vendas com a conversão de hoje precisamos do dobro de leads.' })
  assert.equal(a.status, 201); ids.q = a.corpo.id
  const fala = (ag: string, extra: object = {}) => agente('POST', `/questionamentos/${ids.q}/falar`, { agente: ag, metrica: 'conversao_lead_venda', pedido: 10, texto: 'O problema é a conversão, não a quantidade de leads que chega.', ...extra })
  assert.equal((await fala('ULTRON', { acordo: 'Comercial converte 10% com os mesmos 100 leads deste mês.' })).status, 200)
  // O outro lado não aceita: fala de novo (o acordo proposto antes cai).
  const r3 = await agente('POST', `/questionamentos/${ids.q}/falar`, { agente: 'CLAUDE', metrica: 'leads_novos', texto: 'Com 100 leads nem 10% é realista no histórico da loja.' })
  assert.equal(r3.corpo.acordoProposto, null); assert.equal(r3.corpo.estado, 'ABERTO')
  const r4 = await fala('ULTRON')
  assert.equal(r4.corpo.estado, 'NAO_FECHA')
  assert.match(r4.corpo.ondeNaoFecha, /Departamento 05 · Comercial e Vendas: Leads novos 100 .*Departamento 04 · Marketing e Aquisição: Conversão lead → venda 5% \(pede 10%, folga -5\).*Não fecha/)
  assert.equal((await fala('CLAUDE')).status, 409, 'fechado')
  // Gestão lê; vendedor não; só o dono decide.
  assert.equal((await pessoa('GET', '/cerebro/questionamentos', loja.ana)).status, 403)
  const l = await pessoa('GET', '/cerebro/questionamentos', null)
  assert.equal(l.status, 200); assert.deepEqual(l.corpo.resumo, { abertos: 0, naoFecha: 1, acordos: 1, decididos: 0 })
  assert.equal(l.corpo.departamentos.length, 14, 'as 8 de antes + as 6 novas da estrutura dos 12')
  assert.equal((await pessoa('POST', `/cerebro/questionamentos/${ids.q}/decidir`, loja.ana, { decisao: 'qualquer' })).status, 403)
  assert.equal((await pessoa('POST', `/cerebro/questionamentos/${ids.q}/decidir`, null, {})).status, 400)
  const d = await pessoa('POST', `/cerebro/questionamentos/${ids.q}/decidir`, null, { decisao: 'Demanda sobe para 160 leads; Comercial mira 6,5%.' })
  assert.equal(d.status, 200); assert.equal(d.corpo.estado, 'DECIDIDO'); assert.equal(d.corpo.decididoPor, 'João'); assert.ok(d.corpo.ondeNaoFecha, 'a anotação fica')
  assert.equal(d.corpo.falas.length, 4, 'nada apagado')
})
