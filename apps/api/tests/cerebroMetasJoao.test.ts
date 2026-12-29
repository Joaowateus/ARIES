// Metas decididas pelo João (29/12/2026, 00:11): Big Meta de 30 vendas todo mês; 1 por dia; Ellen 15 e Naiza 15;
// leads qualificados pela conversão real (o alvo sai da conta, não é informado). Entram ATIVAS sem esperar carta
// verdade nem a confirmação do outro agente; agente não as substitui; renovam no mês novo. Loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { ETAPAS } from '../src/lib/etapasJornada'
import { contaRitmo, conversoesReais, fazerConta, mesDe, renovarMetasDoJoao } from '../src/lib/cerebroMetas'
import { hojeBrt } from '../src/lib/metricas'

const CHAVE = 'chave-teste-metas-joao-0123456789ab'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const ORDEM = { texto: 'Big Meta = 30 motos vendidas todo mês; 1 moto/dia; Ellen 15/mês e Naiza 15/mês; leads qualificados pela conversão real.', em: '2026-12-29T03:11:00.000Z' }

test('o ritmo por dia contra a Big Meta: 1 por dia cobre 30 em mês de 31 dias, não em fevereiro', () => {
  const dez = contaRitmo(30, 1, '2026-12')
  assert.deepEqual([dez.diasNoMes, dez.cobreNoMes, dez.fecha], [31, 31, true]); assert.match(dez.explicacao, /^Fecha: 1 por dia × 31 dias = 31/)
  const fev = contaRitmo(30, 1, '2027-02')
  assert.deepEqual([fev.cobreNoMes, fev.fecha], [28, false]); assert.match(fev.explicacao, /Vale a decisão do João/)
})

const CHEGAM: Record<string, number> = { LEAD: 100, ABORDADO: 80, LEVANTAMENTO: 60, MQL: 50, SQL: 40, NEGOCIACAO: 30, PROPOSTA: 25, AGENDAMENTO: 20, VISITA: 15, VENDA: 10 }
let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ellen: '', naiza: '' }
const ids: Record<string, string> = {}
before(async () => {
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Metas do João', email: `metas-joao-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  const vend = (nome: string) => prisma.vendedor.create({ data: { usuarioId: u.id, nome, papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.ellen = (await vend('Ellen Teste')).id; loja.naiza = (await vend('Naiza Teste')).id
  await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ellen Antiga', papel: 'VENDEDOR', ativo: false, email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })
  const t0 = Date.now() - 10 * 86_400_000
  for (let i = 0; i < 100; i++) {
    const ate = ETAPAS.filter(e => i < CHEGAM[e])
    await prisma.lead.create({ data: { usuarioId: u.id, nomeCliente: `Lead ${i}`, etapa: ate[ate.length - 1], criadoEm: new Date(t0), historico: { create: ate.map((e, k) => ({ estagioNovo: e, criadoEm: new Date(t0 + k * 60_000) })) } } })
  }
  const venda = (vendedorId: string) => prisma.venda.create({ data: { usuarioId: u.id, vendedorId, data: new Date(`${hojeBrt(new Date())}T12:00:00.000Z`), confirmadaEm: new Date(), valorVenda: 20_000, valorProLabore: 500, valorComissao: 300 } })
  await venda(loja.ellen); await venda(loja.ellen); await venda(loja.naiza)
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

async function agente(metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico${rota}`, { method: metodo, headers: { 'x-fila-chave': CHAVE, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}
const dono = () => signProLaboreToken({ sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })

test('Big Meta do João: entra ATIVA sem carta verdade nem segundo agente, citando a ordem; agente não a substitui', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('POST', '/metas/big-do-joao', { agente: 'ULTRON', usuarioId: loja.id, vendas: 30 })).status, 400, 'sem a ordem')
  assert.equal((await agente('POST', '/metas/big-do-joao', { agente: 'ULTRON', usuarioId: loja.id, vendas: 30, ordemJoao: { texto: ORDEM.texto, em: 'ontem' } })).status, 400)
  assert.equal((await agente('POST', '/metas/big-do-joao', { agente: 'ULTRON', usuarioId: loja.id, vendas: 30, ordemJoao: { texto: 'Meta de R$ 900 mil', em: ORDEM.em } })).status, 400, 'sem R$ (P1)')
  const r = await agente('POST', '/metas/big-do-joao', { agente: 'ULTRON', usuarioId: loja.id, vendas: 30, ordemJoao: ORDEM })
  assert.equal(r.status, 201, JSON.stringify(r.corpo))
  assert.deepEqual([r.corpo.estado, r.corpo.alvo, r.corpo.etapa, r.corpo.confirmadaPor, r.corpo.norte, r.corpo.mes], ['ATIVA', 30, 'VENDA', 'JOAO', 'carta-dep-estrategia', mesDe()])
  assert.equal(r.corpo.conta.decididaPor, 'JOAO'); assert.equal(r.corpo.conta.recorrente, true); assert.equal(r.corpo.conta.ordem.texto, ORDEM.texto)
  assert.match(r.corpo.motivo, /pela ordem do João de 29\/12\/2026, 00:11/)
  ids.big = r.corpo.id
  assert.equal((await agente('POST', '/metas/big', { agente: 'CLAUDE', usuarioId: loja.id, vendas: 10, norte: 'carta-dep-comercial', comoServe: 'Outra meta proposta por agente para testar a trava.' })).status, 409)
})

test('micrometas do João: 1 por dia, Ellen 15 e Naiza 15, e leads qualificados pela conversão real', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const micro = (c: Record<string, unknown>) => agente('POST', '/metas/micro-do-joao', { agente: 'ULTRON', paiId: ids.big, ordemJoao: ORDEM, ...c })
  const dia = await micro({ tipo: 'RITMO_DIA', alvo: 1 })
  assert.equal(dia.status, 201); assert.equal(dia.corpo.conta.chave, 'RITMO_DIA')
  assert.equal(dia.corpo.conta.fecha, contaRitmo(30, 1, mesDe()).fecha)
  assert.equal((await micro({ tipo: 'PESSOA', alvo: 15, vendedor: 'Zé' })).status, 404)
  const ellen = await micro({ tipo: 'PESSOA', alvo: 15, vendedor: 'Ellen' })
  assert.equal(ellen.status, 201, 'a Ellen inativa não conta'); assert.equal(ellen.corpo.conta.vendedorId, loja.ellen)
  const naiza = await micro({ tipo: 'PESSOA', alvo: 15, vendedor: 'naiza' })
  assert.equal(naiza.status, 201); assert.equal(naiza.corpo.conta.somaDasPessoas, 30); assert.match(naiza.corpo.conta.explicacao, /somam 30, cobre/)
  assert.equal((await micro({ tipo: 'CONVERSAO', etapa: 'SQL', alvo: 999 })).status, 400, 'o alvo não é informado')
  const sql = await micro({ tipo: 'CONVERSAO', etapa: 'SQL' })
  assert.equal(sql.status, 201, JSON.stringify(sql.corpo))
  const esperado = fazerConta({ etapa: 'VENDA', alvo: 30 }, 'SQL', 1, await conversoesReais(loja.id)).necessario
  assert.ok(esperado && esperado > 30); assert.equal(sql.corpo.alvo, esperado)
  assert.match(sql.corpo.conta.explicacao, new RegExp(`^Pela conversão real dos últimos 90 dias .*: 30 em Venda pedem ${esperado} em`))
  assert.equal((await agente('POST', '/metas/micro', { agente: 'CLAUDE', paiId: ids.big, etapa: 'SQL', alvo: 500 })).status, 409, 'agente não substitui a do João')
  // Registrar de novo a mesma pessoa substitui só ela (não as outras).
  const ellen2 = await micro({ tipo: 'PESSOA', alvo: 16, vendedorId: loja.ellen })
  assert.equal(ellen2.status, 201)
  assert.equal(await prisma.cerebroMeta.count({ where: { paiId: ids.big, estado: 'ATIVA' } }), 4)
  await micro({ tipo: 'PESSOA', alvo: 15, vendedorId: loja.ellen })
})

test('a leitura: a Big Meta deixa de estar vazia no 01 Estratégia; por pessoa e por dia com as vendas reais', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const m = await agente('GET', `/metas/conta/${loja.id}`)
  assert.equal(m.status, 200)
  assert.deepEqual([m.corpo.bigMeta.alvo, m.corpo.bigMeta.atualNoMes, m.corpo.bigMeta.pct], [30, 3, 10])
  const por = (chave: string) => m.corpo.micrometas.find((x: any) => x.conta?.chave === chave)
  assert.deepEqual([por(`PESSOA:${loja.ellen}`).alvo, por(`PESSOA:${loja.ellen}`).atualNoMes], [15, 2])
  assert.deepEqual([por(`PESSOA:${loja.naiza}`).alvo, por(`PESSOA:${loja.naiza}`).atualNoMes], [15, 1])
  assert.deepEqual([por('RITMO_DIA').alvo, por('RITMO_DIA').atualHoje], [1, 3])
  assert.ok(!JSON.stringify(m.corpo).includes('R$'))
  const e = await (await fetch(`${base}/pro-labore/cerebro/estrutura`, { headers: { Authorization: `Bearer ${dono()}` } })).json() as any
  const d01 = e.departamentos[0]
  assert.equal(d01.indicador.medido, true); assert.equal(d01.indicador.valor, 10); assert.equal(d01.indicador.detalhe, '3 de 30 vendas no mês.')
  assert.equal(d01.entidades.find((x: any) => x.nome === 'Big Meta ativa').quantidade, 1)
  assert.equal(d01.entidades.find((x: any) => x.nome === 'Micrometas ativas').quantidade, 4)
})

test('todo mês: no mês novo a rotina renova a Big Meta e as micrometas do João, uma vez só', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const [a, m] = mesDe().split('-').map(Number)
  const proximo = new Date(Date.UTC(a, m, 1, 15)), mesNovo = mesDe(proximo)
  await renovarMetasDoJoao(proximo)
  await renovarMetasDoJoao(proximo)
  const bigs = await prisma.cerebroMeta.findMany({ where: { usuarioId: loja.id, mes: mesNovo, tipo: 'BIG', estado: 'ATIVA' } })
  assert.equal(bigs.length, 1, 'uma vez só'); assert.equal(bigs[0].alvo, 30); assert.equal(bigs[0].criadaPor, 'ROTINA'); assert.match(bigs[0].motivo ?? '', /vale todo mês/)
  const micros = await prisma.cerebroMeta.findMany({ where: { paiId: bigs[0].id, estado: 'ATIVA' } })
  assert.deepEqual(micros.map(x => (x.conta as any).chave).sort(), ['CONVERSAO:SQL', `PESSOA:${loja.ellen}`, `PESSOA:${loja.naiza}`, 'RITMO_DIA'].sort())
  assert.equal(micros.find(x => (x.conta as any).chave === 'RITMO_DIA')!.alvo, 1)
  assert.equal(await prisma.cerebroMeta.count({ where: { usuarioId: loja.id, mes: mesDe(), estado: 'ATIVA' } }), 5, 'o mês atual fica como estava')
})

test('na tela do 01 Estratégia: o dono cadastra e edita a Big Meta e as micrometas; quem não é dono não cadastra', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Operação Nova', email: `op-nova-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  const p = await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Pessoa Nova', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })
  const tok = (papel: string) => signProLaboreToken({ sub: u.id, email: 'x@teste.local', nome: 'X', papel } as any)
  const tela = async (rota: string, corpo?: unknown, papel = 'DONO') => {
    const r = await fetch(`${base}/pro-labore/cerebro/metas${rota}`, { method: corpo ? 'POST' : 'GET', headers: { Authorization: `Bearer ${tok(papel)}`, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
    return { status: r.status, corpo: await r.json() as any }
  }
  assert.equal((await tela('/big', { vendas: 20 }, 'SUPERVISOR')).status, 403)
  assert.equal((await tela('/big', { vendas: 0 })).status, 400)
  const b1 = await tela('/big', { vendas: 20 })
  assert.equal(b1.status, 201); assert.equal(b1.corpo.estado, 'ATIVA'); assert.equal(b1.corpo.confirmadaPor, 'JOAO')
  const b2 = await tela('/big', { vendas: 25 })
  assert.equal(b2.status, 201); assert.equal(b2.corpo.alvo, 25)
  assert.equal((await prisma.cerebroMeta.findUnique({ where: { id: b1.corpo.id } }))!.estado, 'SUBSTITUIDA', 'a anterior fica no histórico')
  assert.deepEqual((await tela('/pessoas')).corpo.pessoas, [{ id: p.id, nome: 'Pessoa Nova' }])
  assert.equal((await tela('/micro', { paiId: b2.corpo.id, tipo: 'PESSOA', alvo: 10, vendedorId: p.id })).status, 201)
  assert.equal((await tela('/micro', { paiId: b2.corpo.id, tipo: 'RITMO_DIA', alvo: 1 })).status, 201)
  assert.equal((await tela('/micro', { paiId: b2.corpo.id, tipo: 'CONVERSAO', etapa: 'SQL' })).status, 422, 'sem conversão medida não inventa número')
  assert.equal((await tela('/micro', { paiId: b2.corpo.id, tipo: 'CONVERSAO', etapa: 'SQL', alvo: 50 })).status, 400, 'o número da etapa não é digitado')
  const m = await (await fetch(`${base}/pro-labore/cerebro/metas`, { headers: { Authorization: `Bearer ${tok('DONO')}` } })).json() as any
  assert.equal(m.bigMeta.alvo, 25); assert.equal(m.micrometas.length, 2)
  assert.equal((await tela('/pessoas', undefined, 'SUPERVISOR')).status, 403)
  // O cartão da esfera manda { operacao, valor, unidade, mes }: grava igual, sem faturamento nem margem.
  const mesAtual = mesDe()
  assert.equal((await tela('/big', { operacao: 'Loja nova', valor: 30, unidade: 'R$ faturamento', mes: mesAtual })).status, 400, 'faturamento fica de fora')
  assert.equal((await tela('/big', { operacao: 'Loja nova', valor: 30, unidade: 'motos', mes: '2000-01' })).status, 400, 'só o mês atual')
  const esf = await tela('/big', { operacao: 'Loja nova', valor: 30, unidade: 'motos', mes: mesAtual })
  assert.equal(esf.status, 201); assert.equal(esf.corpo.alvo, 30); assert.equal(esf.corpo.conta.operacao, 'Loja nova'); assert.equal(esf.corpo.conta.unidade, 'motos')
  const [a2, m2] = mesAtual.split('-').map(Number)
  const prox = new Date(Date.UTC(a2, m2, 1, 15))
  await renovarMetasDoJoao(prox)
  const ren = await prisma.cerebroMeta.findFirst({ where: { usuarioId: u.id, mes: mesDe(prox), tipo: 'BIG', estado: 'ATIVA' } })
  assert.equal(ren!.alvo, 30); assert.equal((ren!.conta as any).operacao, 'Loja nova'); assert.equal((ren!.conta as any).unidade, 'motos')
})
