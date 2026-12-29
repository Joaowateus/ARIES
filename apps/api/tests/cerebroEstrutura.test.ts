// Estrutura dos 12 departamentos (28/12/2026, aprovada pelo João): 3 níveis, os 12 na ordem dele, cadastro que aponta
// para as cartas que já existem (nenhuma chave muda), CRM como ramificação forte do Comercial, estado calculado e
// nenhuma ficha sem departamento. Puro + banco (loja nova; nada é apagado).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { APLICACAO_USE, DEPARTAMENTOS_12, NIVEIS, destinoDaFicha, estadoDe } from '../src/lib/cerebroEstrutura'
import { cartas } from '../src/lib/cerebroCartas'
import { DEPARTAMENTOS, MOTORES, TODAS_FICHAS_METODOLOGIA } from '../src/lib/cerebroMetodologia'
import { FICHAS_OPERACAO } from '../src/lib/cerebroOperacao'
import { FICHAS_EXTERNAS } from '../src/lib/cerebroExterno'
import { sincronizarConta } from '../src/lib/cerebroMemoria'

const CHAVE = 'chave-teste-estrutura-0123456789abcdef'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default

const ORDEM = ['Estratégia e Inteligência Empresarial', 'Pesquisa e Desenvolvimento', 'Produtos, Serviços e Ofertas', 'Marketing e Aquisição', 'Comercial e Vendas',
  'Experiência, Atendimento e Retenção', 'Operações e Processos', 'Financeiro e Controladoria', 'Pessoas e Desenvolvimento Organizacional', 'Tecnologia, Sistemas e Automação',
  'Dados, Inteligência e Performance', 'Qualidade, Riscos e Governança']

test('os 12 na ordem do João, apontando para cartas que existem; as 8 de antes continuam com a mesma chave', () => {
  assert.deepEqual(NIVEIS.map(n => n.nome), ['Segundo Cérebro', 'Ultron', 'Departamentos'])
  assert.deepEqual(DEPARTAMENTOS_12.map(d => d.numero), ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'])
  assert.deepEqual(DEPARTAMENTOS_12.map(d => d.nome), ORDEM)
  const cs = cartas()
  for (const d of DEPARTAMENTOS_12) assert.equal(cs.find(c => c.chave === d.carta)?.tipo, 'DEPARTAMENTO', d.carta)
  assert.equal(new Set(DEPARTAMENTOS_12.map(d => d.carta)).size, 12, 'uma carta por departamento')
  // Nenhuma chave de antes sumiu (trocar arquivaria a aprovação e quebraria o norte do histórico).
  for (const d of DEPARTAMENTOS) assert.ok(cs.some(c => c.chave === `carta-dep-${d.chave.toLowerCase()}`), d.chave)
  assert.equal(DEPARTAMENTOS_12.filter(d => d.herdada).length, 6); assert.equal(DEPARTAMENTOS_12.filter(d => !d.herdada).length, 6)
  // CRM: ramificação forte do 05, com agente e indicador próprios.
  const crm = DEPARTAMENTOS_12.find(d => d.numero === '05')!.ramificacoes.find(r => r.chave === 'crm')!
  assert.equal(crm.carta, 'carta-dep-crm'); assert.ok(cs.some(c => c.chave === crm.agente && c.tipo === 'AGENTE'))
  assert.equal(crm.indicador.tipo, 'METRICA'); assert.notEqual((crm.indicador as any).metrica, (DEPARTAMENTOS_12[4].indicador as any).metrica)
  // Estratégia começa pela Big Meta.
  assert.equal(DEPARTAMENTOS_12[0].indicador.tipo, 'BIG_META')
  // A USE inteira: cada um dos 9 motores tem quem aplica e um só dono do indicador, que é um dos que aplicam.
  assert.equal(Object.keys(APLICACAO_USE).length, MOTORES.length)
  for (const m of MOTORES) { const a = APLICACAO_USE[m.chave]; assert.ok(a && a.aplicadoPor.includes(a.donoIndicador), m.chave) }
})

test('o estado sai da regra, não do código: sem indicador medido não é ativo', () => {
  assert.equal(estadoDe(true, 2).estado, 'ATIVO')
  assert.equal(estadoDe(false, 2).estado, 'EM_CONSTRUCAO')
  assert.equal(estadoDe(true, 0).estado, 'EM_CONSTRUCAO')
  assert.equal(estadoDe(false, 0).estado, 'SOMBRA')
})

test('toda ficha tem departamento (ou nível): cartas, as 39 da USE, operação e externas', () => {
  assert.equal(TODAS_FICHAS_METODOLOGIA.length, 39, 'a USE continua com 39')
  for (const c of cartas()) assert.ok(destinoDaFicha('cerebro_cartas', c.chave, c.nucleo), c.chave)
  for (const f of TODAS_FICHAS_METODOLOGIA) assert.ok(destinoDaFicha('cerebro_metodologia_use', f.chave, (f as any).nucleo ?? null), f.chave)
  for (const f of FICHAS_OPERACAO) assert.ok(destinoDaFicha('cerebro_operacao', f.chave, null), f.chave)
  for (const f of FICHAS_EXTERNAS) assert.ok(destinoDaFicha('cerebro_conhecimento_externo', f.chave, (f as any).nucleo ?? null), f.chave)
  assert.equal(destinoDaFicha('cerebro_cartas', 'carta-dep-crm', '04'), '05', 'o CRM conta para o Comercial')
  assert.equal(destinoDaFicha('cerebro_cartas', 'carta-dep-cerebro', '01'), 'N1')
  assert.equal(destinoDaFicha('cerebro_cartas', 'carta-agente-ultron', '01'), 'N2')
  assert.equal(destinoDaFicha('cerebro_metodologia_use', 'bp-m03-economia', null), '08')
  assert.equal(destinoDaFicha('cerebro_metodologia_use', 'use-identidade', null), 'N1', 'a fundação da USE fica no cérebro inteiro')
  assert.equal(destinoDaFicha('tabela_desconhecida', 'x', null), null, 'o que não se sabe de onde é aparece como sem departamento')
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Estrutura', email: `estrutura-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  await prisma.lead.createMany({ data: Array.from({ length: 4 }, (_, i) => ({ usuarioId: u.id, nomeCliente: `Lead ${i}`, etapa: 'LEAD', origem: 'Instagram' })) })
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = (vendedorId: string | null) => signProLaboreToken(vendedorId ? { sub: loja.id, email: 'x@teste.local', nome: 'Teste', papel: 'VENDEDOR', vendedorId } : { sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
async function pessoa(rota: string, vendedorId: string | null = null) {
  const r = await fetch(`${base}/pro-labore${rota}`, { headers: { Authorization: `Bearer ${token(vendedorId)}` } })
  return { status: r.status, corpo: await r.json() as any }
}
async function agente(metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico${rota}`, { method: metodo, headers: { 'x-fila-chave': CHAVE, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}

test('a sincronia só acrescenta: as cartas novas entram como rascunho e nada é arquivado', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const r1 = await sincronizarConta(loja.id)
  assert.ok(r1.criadas > 0)
  const linhas = await prisma.cerebroAfirmacao.findMany({ where: { usuarioId: loja.id }, select: { origemTabela: true, origemId: true, estado: true } })
  assert.equal(linhas.filter(l => l.estado === 'ARQUIVADA').length, 0)
  assert.equal(linhas.filter(l => l.origemTabela === 'cerebro_metodologia_use').length, 39, 'as 39 da USE')
  assert.equal(linhas.filter(l => l.origemTabela === 'cerebro_cartas').length, cartas().length)
  for (const k of ['carta-dep-estrategia', 'carta-dep-pd', 'carta-dep-experiencia', 'carta-dep-tecnologia', 'carta-dep-dados', 'carta-dep-governanca']) assert.equal(linhas.find(l => l.origemId === k)?.estado, 'RECEBIDA', k)
  const r2 = await sincronizarConta(loja.id)
  assert.equal(r2.criadas, 0, 'não duplica'); assert.equal(await prisma.cerebroAfirmacao.count({ where: { usuarioId: loja.id, estado: 'ARQUIVADA' } }), 0)
})

test('GET /cerebro/estrutura: só o dono; os 12 com estado calculado; zero fichas sem departamento', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await pessoa('/cerebro/estrutura', loja.ana)).status, 403)
  const r = await pessoa('/cerebro/estrutura')
  assert.equal(r.status, 200)
  const e = r.corpo
  assert.deepEqual(e.departamentos.map((d: any) => d.nome), ORDEM)
  assert.equal(e.niveis.length, 3)
  assert.equal(e.fichas.semDepartamento, 0)
  assert.equal(e.fichas.total, await prisma.cerebroAfirmacao.count({ where: { usuarioId: loja.id, estado: { not: 'ARQUIVADA' } } }))
  const somaFichas = e.departamentos.reduce((n: number, d: any) => n + d.fichas.total, 0) + e.niveis.reduce((n: number, x: any) => n + (x.fichas?.total ?? 0), 0)
  assert.equal(somaFichas, e.fichas.total, 'cada ficha conta uma vez')
  for (const d of e.departamentos) {
    assert.ok(['ATIVO', 'EM_CONSTRUCAO', 'SOMBRA'].includes(d.estado), d.numero)
    if (d.estado === 'ATIVO') assert.equal(d.indicador.medido, true, `${d.numero} ativo sem indicador medido`)
    assert.equal(d.carta.estado, 'RECEBIDA', d.carta.chave)
  }
  const est = e.departamentos[0]
  assert.equal(est.indicador.medido, false, 'sem Big Meta ativa, a Estratégia não mede')
  assert.notEqual(est.estado, 'ATIVO')
  const com = e.departamentos[4]
  assert.equal(com.ramificacoes[0].nome, 'CRM'); assert.equal(com.ramificacoes[0].agente.chave, 'carta-agente-detectores')
  assert.equal(com.ramificacoes[0].entidades.find((x: any) => x.nome === 'Leads').quantidade, 4)
  assert.ok(e.departamentos[3].entidades.find((x: any) => x.nome === 'Leads com origem').quantidade === 4)
  // Big Meta ativa: a Estratégia passa a medir (0 vendas de 10) e tem entidade real.
  await prisma.cerebroMeta.create({ data: { usuarioId: loja.id, mes: new Date().toISOString().slice(0, 7), tipo: 'BIG', camada: 0, etapa: 'VENDA', alvo: 10, criadaPor: 'ULTRON', confirmadaPor: 'CLAUDE', estado: 'ATIVA' } })
  const d01 = (await pessoa('/cerebro/estrutura')).corpo.departamentos[0]
  assert.equal(d01.indicador.medido, true); assert.equal(d01.indicador.valor, 0); assert.equal(d01.estado, 'ATIVO')
})

test('agente lê a estrutura sem valor em R$ (P1)', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('GET', '/cerebro/estrutura?usuarioId=nao-existe')).status, 404)
  const r = await agente('GET', `/cerebro/estrutura?usuarioId=${loja.id}`)
  assert.equal(r.status, 200)
  const inds = r.corpo.departamentos.flatMap((d: any) => [d.indicador, ...d.ramificacoes.map((x: any) => x.indicador)])
  assert.ok(inds.some((i: any) => i.emReais), 'há indicador em R$ (custo por lead, custo por venda)')
  for (const i of inds) if (i.emReais) assert.equal(i.valor, null, i.rotulo)
  assert.ok(!JSON.stringify(r.corpo).includes('R$'))
  // As cartas que esperam o OK do João, uma a uma (a sincronia acima pôs as novas como rascunho).
  const rasc = r.corpo.cartasEmRascunho as any[]
  const esperadas = await prisma.cerebroAfirmacao.count({ where: { usuarioId: loja.id, origemTabela: 'cerebro_cartas', estado: { in: ['RECEBIDA', 'INVESTIGADA'] } } })
  assert.ok(esperadas > 0); assert.equal(rasc.length, esperadas)
  const gov = rasc.find(x => x.chave === 'carta-dep-governanca')
  assert.equal(gov.nome, 'Departamento 12 · Qualidade, Riscos e Governança'); assert.equal(gov.tipo, 'DEPARTAMENTO')
  assert.equal(r.corpo.departamentos[8].nome, 'Pessoas e Desenvolvimento Organizacional')
})

test('o CRM questiona só dentro do Comercial', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const fala = { agente: 'CLAUDE', usuarioId: loja.id, metrica: 'leads_novos', texto: 'Os leads chegam e ficam parados sem próximo passo no CRM.' }
  const fora = await agente('POST', '/questionamentos', { ...fala, de: 'carta-dep-crm', para: 'carta-dep-demanda' })
  assert.equal(fora.status, 400); assert.match(fora.corpo.error, /ramificação do Comercial/)
  assert.equal((await agente('POST', '/questionamentos', { ...fala, de: 'carta-dep-demanda', para: 'carta-dep-crm' })).status, 400)
  const dentro = await agente('POST', '/questionamentos', { ...fala, de: 'carta-dep-crm', para: 'carta-dep-comercial' })
  assert.equal(dentro.status, 201, JSON.stringify(dentro.corpo))
  // Departamento novo pode questionar (é carta de departamento).
  assert.equal((await agente('POST', '/questionamentos', { ...fala, de: 'carta-dep-estrategia', para: 'carta-dep-demanda', texto: 'Para a Big Meta precisamos de mais leads com origem no mês.' })).status, 201)
})
