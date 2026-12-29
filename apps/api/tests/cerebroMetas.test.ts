// Big Meta e micrometas em camadas (Etapa 3, 25/12): a Big Meta é de Ultron e Claude (um propõe, o outro confirma,
// servindo uma carta que é verdade); as micrometas descem pela jornada e só entram se a conta fecha com a conversão
// real da loja (a do Funil). Puro + banco. Cria uma loja nova com um funil de teste; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { ETAPAS } from '../src/lib/etapasJornada'
import { fazerConta, type Conversao } from '../src/lib/cerebroMetas'
import { decidirAfirmacao, sincronizarConta } from '../src/lib/cerebroMemoria'

const CHAVE = 'chave-teste-metas-0123456789abcdef'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default

const conv = (pares: Record<string, number | null>) => Object.fromEntries(Object.entries(pares).map(([e, c]) => [e, { etapa: e, conversao: c, chegaram: 10 } as Conversao]))

test('a conta: desce da meta de cima pelas conversões reais; fecha, não fecha e sem número', () => {
  // Exemplo do João: 10 vendas. Visita 50%, Agendamento 50% → 40 em Agendamento.
  const c = conv({ AGENDAMENTO: 50, VISITA: 50 })
  const ok = fazerConta({ etapa: 'VENDA', alvo: 10 }, 'AGENDAMENTO', 40, c)
  assert.equal(ok.necessario, 40); assert.equal(ok.fecha, true); assert.match(ok.explicacao, /^Fecha: 10 em Venda/)
  const nao = fazerConta({ etapa: 'VENDA', alvo: 10 }, 'AGENDAMENTO', 25, c)
  assert.equal(nao.fecha, false); assert.equal(nao.necessario, 40); assert.match(nao.explicacao, /precisa de pelo menos 40 em Agendamento; a micrometa pede 25/)
  const sem = fazerConta({ etapa: 'VENDA', alvo: 10 }, 'AGENDAMENTO', 100, conv({ AGENDAMENTO: 50, VISITA: null }))
  assert.equal(sem.fecha, false); assert.equal(sem.necessario, null); assert.match(sem.explicacao, /sem número real/)
  assert.equal(fazerConta({ etapa: 'VENDA', alvo: 10 }, 'VISITA', 20, conv({ VISITA: 0 })).fecha, false, 'conversão zero não fecha')
  // Arredonda para cima (meio lead não existe).
  assert.equal(fazerConta({ etapa: 'VENDA', alvo: 10 }, 'VISITA', 99, conv({ VISITA: 30 })).necessario, 34)
})

// Funil de teste: quantos leads chegam a cada etapa (todos há 10 dias, dentro do mês e dos 90 dias).
const CHEGAM: Record<string, number> = { LEAD: 100, ABORDADO: 80, LEVANTAMENTO: 60, MQL: 50, SQL: 40, NEGOCIACAO: 30, PROPOSTA: 25, AGENDAMENTO: 20, VISITA: 15, VENDA: 10 }
let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Metas', email: `metas-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  const t0 = Date.now() - 10 * 86_400_000
  for (let i = 0; i < 100; i++) {
    const ate = ETAPAS.filter(e => i < CHEGAM[e])
    await prisma.lead.create({ data: { usuarioId: u.id, nomeCliente: `Lead ${i}`, etapa: ate[ate.length - 1], criadoEm: new Date(t0), historico: { create: ate.map((e, k) => ({ estagioNovo: e, criadoEm: new Date(t0 + k * 60_000) })) } } })
  }
  await sincronizarConta(u.id)
  const carta = await prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: u.id, origemId: 'carta-dep-comercial' } })
  await decidirAfirmacao(u.id, 'DONO', 'Dono', carta.id, 'APROVAR')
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
const SERVE = { norte: 'carta-dep-comercial', comoServe: 'Dez vendas no mês é a conversão de lead em venda da carta do Comercial.' }
const ids: Record<string, string> = {}

test('Big Meta: carta que não é verdade trava; um propõe, o mesmo não confirma, o outro confirma e ela fica ativa', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const contas = await agente('GET', '/metas/contas')
  assert.equal(contas.status, 200); assert.ok(contas.corpo.contas.some((c: any) => c.usuarioId === loja.id && c.loja === 'Loja Metas'))
  assert.equal((await agente('POST', '/metas/big', { agente: 'CLAUDE', usuarioId: loja.id, vendas: 10 })).status, 400, 'sem norte')
  assert.equal((await agente('POST', '/metas/big', { agente: 'CLAUDE', usuarioId: loja.id, vendas: 10, norte: 'carta-dep-demanda', comoServe: SERVE.comoServe })).status, 409, 'carta da Demanda ainda não é verdade')
  assert.equal((await agente('POST', '/metas/big', { agente: 'CLAUDE', usuarioId: loja.id, vendas: 0, ...SERVE })).status, 400)
  const p = await agente('POST', '/metas/big', { agente: 'CLAUDE', usuarioId: loja.id, vendas: 10, ...SERVE })
  assert.equal(p.status, 201); assert.equal(p.corpo.estado, 'PROPOSTA'); assert.equal(p.corpo.usuarioId, undefined); assert.equal(p.corpo.norteNome, 'Departamento 05 · Comercial e Vendas')
  assert.equal((await agente('POST', '/metas/micro', { agente: 'CLAUDE', paiId: p.corpo.id, etapa: 'SQL', alvo: 60 })).status, 409, 'micrometa só amarra em meta ativa')
  assert.equal((await agente('POST', `/metas/${p.corpo.id}/confirmar`, { agente: 'CLAUDE', motivo: 'Eu mesmo propus esta meta.' })).status, 409)
  const ok = await agente('POST', `/metas/${p.corpo.id}/confirmar`, { agente: 'ULTRON', motivo: 'Dez vendas é o ritmo dos últimos meses.' })
  assert.equal(ok.status, 200); assert.equal(ok.corpo.estado, 'ATIVA'); assert.equal(ok.corpo.confirmadaPor, 'ULTRON')
  ids.big = p.corpo.id
})

test('micrometas em camadas (10 vendas → SQL → lead): a que não fecha com a conversão real não entra e fica anotada', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const m = await agente('GET', `/metas/conta/${loja.id}`)
  const c = Object.fromEntries(m.corpo.conversoes.map((x: any) => [x.etapa, x.conversao]))
  assert.equal(c.LEAD, 80); assert.equal(c.SQL, 75); assert.equal(c.VISITA, 66.7)
  // SQL: 10 ÷ (75% × 83,3% × 80% × 75% × 66,7%) = 40 com as conversões arredondadas do Funil.
  assert.equal((await agente('POST', '/metas/micro', { agente: 'CLAUDE', paiId: ids.big, etapa: 'VENDA', alvo: 10 })).status, 400)
  assert.equal((await agente('POST', '/metas/micro', { agente: 'CLAUDE', paiId: ids.big, etapa: 'SQL', alvo: 60, agenteCarta: 'carta-dep-crm' })).status, 400, 'agenteCarta tem que ser carta de agente')
  const nao = await agente('POST', '/metas/micro', { agente: 'CLAUDE', paiId: ids.big, etapa: 'SQL', alvo: 30 })
  assert.equal(nao.status, 422); assert.match(nao.corpo.error, /Não fecha: .* precisa de pelo menos 40 em SQL \(Aprovado\); a micrometa pede 30/)
  const sql = await agente('POST', '/metas/micro', { agente: 'CLAUDE', paiId: ids.big, etapa: 'SQL', alvo: 45, agenteCarta: 'carta-agente-copiloto-comercial' })
  assert.equal(sql.status, 201); assert.equal(sql.corpo.estado, 'ATIVA'); assert.equal(sql.corpo.camada, 1); assert.equal(sql.corpo.agenteNome, 'Copiloto Comercial')
  assert.equal(sql.corpo.conta.necessario, 40); assert.equal(sql.corpo.conta.atualNoMes, 40, 'número real do mês na etapa')
  // Lead: 45 ÷ (80% × 75% × 83,3% × 80%) → 113.
  const leadNao = await agente('POST', '/metas/micro', { agente: 'ULTRON', paiId: sql.corpo.id, etapa: 'LEAD', alvo: 100 })
  assert.equal(leadNao.status, 422); assert.match(leadNao.corpo.error, /pelo menos 113 em Lead/)
  const lead = await agente('POST', '/metas/micro', { agente: 'ULTRON', paiId: sql.corpo.id, etapa: 'LEAD', alvo: 120 })
  assert.equal(lead.status, 201); assert.equal(lead.corpo.camada, 2)
  assert.equal((await agente('POST', '/metas/micro', { agente: 'ULTRON', paiId: lead.corpo.id, etapa: 'SQL', alvo: 50 })).status, 400, 'não sobe pela jornada')
  // Micrometa nova da mesma etapa substitui a anterior (nada é apagado).
  const sql2 = await agente('POST', '/metas/micro', { agente: 'ULTRON', paiId: ids.big, etapa: 'SQL', alvo: 50 })
  assert.equal(sql2.status, 201)
  assert.equal((await prisma.cerebroMeta.findUniqueOrThrow({ where: { id: sql.corpo.id } })).estado, 'SUBSTITUIDA')
  const leadVelho = await prisma.cerebroMeta.findUniqueOrThrow({ where: { id: lead.corpo.id } })
  assert.equal(leadVelho.estado, 'SUBSTITUIDA', 'o que estava amarrado na meta substituída perde a base'); assert.match(leadVelho.motivo ?? '', /substituída/)
  const lead2 = await agente('POST', '/metas/micro', { agente: 'ULTRON', paiId: sql2.corpo.id, etapa: 'LEAD', alvo: 130 })
  assert.equal(lead2.status, 201)
  ids.sql = sql2.corpo.id
  const anotadas = await prisma.cerebroMeta.findMany({ where: { usuarioId: loja.id, estado: 'NAO_FECHA' } })
  assert.equal(anotadas.length, 2); assert.ok(anotadas.every(a => /Não fecha/.test(a.motivo ?? '')))
})

test('gestão lê a árvore com o número real; vendedor não; o João rejeita e o que estava amarrado perde a base', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await pessoa('GET', '/cerebro/metas', loja.ana)).status, 403)
  const m = await pessoa('GET', '/cerebro/metas', null)
  assert.equal(m.status, 200)
  assert.equal(m.corpo.bigMeta.alvo, 10); assert.equal(m.corpo.bigMeta.etapa, 'VENDA')
  assert.deepEqual(m.corpo.micrometas.map((x: any) => x.etapa).sort(), ['LEAD', 'SQL'])
  assert.equal(m.corpo.micrometas.find((x: any) => x.etapa === 'SQL').atualNoMes, 40)
  assert.equal(m.corpo.naoFecha.length, 2)
  assert.ok(m.corpo.historico.some((x: any) => x.estado === 'SUBSTITUIDA'))
  assert.equal((await pessoa('POST', `/cerebro/metas/${ids.big}/rejeitar`, loja.ana, { motivo: 'não' })).status, 403)
  assert.equal((await pessoa('POST', `/cerebro/metas/${ids.big}/rejeitar`, null, {})).status, 400)
  const r = await pessoa('POST', `/cerebro/metas/${ids.big}/rejeitar`, null, { motivo: 'Este mês a meta é 12.' })
  assert.equal(r.status, 200); assert.equal(r.corpo.estado, 'REJEITADA')
  const ativas = await prisma.cerebroMeta.count({ where: { usuarioId: loja.id, estado: 'ATIVA' } })
  assert.equal(ativas, 0, 'micrometas amarradas perderam a base')
  assert.ok((await prisma.cerebroMeta.count({ where: { usuarioId: loja.id } })) >= 6, 'nada foi apagado')
})
