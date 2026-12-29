// Departamento 09 · Pessoas (estrutura dos 12, 28/12/2026): ritmo de cada vendedor na própria meta (metaDoMes),
// quem está sem meta, ausências do mês, score recente e ocorrências em aberto; agente de pessoas ligado; R$ só para o
// dono (P1); ocorrência só em contagem; só leitura. Loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { AGENTE_PESSOAS, proximosPassos } from '../src/lib/cerebroPessoas'
import { cartas } from '../src/lib/cerebroCartas'
import { FICHAS_PADRAO, calcular, hojeBrt } from '../src/lib/metricas'

const CHAVE = 'chave-teste-pessoas-0123456789abcdefg'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000

test('o 09 mede pelo ritmo da meta no dicionário e tem o agente de pessoas ligado', () => {
  const a = cartas().find(c => c.chave === AGENTE_PESSOAS)!
  assert.equal(a.acima, 'carta-dep-equipe'); assert.ok(a.valores.some(v => /nunca o motivo nem a descrição/.test(v)))
  const f = FICHAS_PADRAO.find(x => x.chave === 'vendedores_no_ritmo_da_meta')!
  assert.equal(f.unidade, 'PCT'); assert.equal(f.retrato, true)
})

test('os próximos passos em ordem, com a lista curta de nomes', () => {
  assert.deepEqual(proximosPassos({ abaixo: ['A', 'B', 'C', 'D', 'E'], semMeta: ['F'], ocorrenciasVencidas: 2, comMeta: 6 }), [
    '5 vendedores estão abaixo do ritmo da meta (A, B, C e mais 2): plano com número para cada um; cobrança com número e plano, nunca sem.',
    '1 vendedor está sem meta do mês (F): definir a meta (só o João).',
    '2 ocorrências estão com o prazo de correção vencido: verificar a correção.',
  ])
  assert.match(proximosPassos({ abaixo: [], semMeta: [], ocorrenciasVencidas: 0, comMeta: 0 })[0], /^Nenhum vendedor ativo/)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '', bruno: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Pessoas', email: `pes-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  const vend = (nome: string, d: Record<string, unknown> = {}) => prisma.vendedor.create({ data: { usuarioId: u.id, nome, papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x', ...d } })
  loja.ana = (await vend('Ana Vendedora', { metaMensal: 10_000 })).id
  loja.bruno = (await vend('Bruno Vendedor', { metaMensal: 8_000 })).id
  await vend('Carla Vendedora') // sem meta (o padrão da conta é 0)
  await vend('Sup Supervisor', { papel: 'SUPERVISOR', metaMensal: 5_000 }) // não é vendedor
  await vend('Davi Inativo', { ativo: false, metaMensal: 5_000 })
  // A data da venda é dia de calendário (como o sistema grava); o horário fica no confirmadaEm.
  await prisma.venda.create({ data: { usuarioId: u.id, vendedorId: loja.ana, data: new Date(`${hojeBrt(new Date())}T12:00:00.000Z`), confirmadaEm: new Date(), valorVenda: 20_000, valorProLabore: 500, valorComissao: 300 } })
  const hoje = hojeBrt(new Date())
  await prisma.homeConfigPessoa.create({ data: { vendedorId: loja.bruno, usuarioId: u.id, ausencias: [`${hoje.slice(0, 7)}-01`, '2020-01-15'] } })
  await prisma.homeScoreDia.create({ data: { usuarioId: u.id, vendedorId: loja.ana, dia: hoje, score: 80, eixos: {} } })
  const oc = (status: string, prazo: Date | null) => prisma.ocorrencia.create({ data: { usuarioId: u.id, protocolo: `OC-T-${randomUUID().slice(0, 8)}`, vendedorId: loja.bruno, tipo: 'Disciplinar', motivo: 'Motivo Sigiloso', gravidade: 'Leve', descricao: 'Descrição Sigilosa', dataOcorrencia: new Date(Date.now() - 5 * DIA), registradoPor: 'Dono', status, prazoCorrecao: prazo } })
  await oc('ABERTA', new Date(Date.now() - 2 * DIA)); await oc('RESOLVIDA', null)
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = (vendedorId: string | null) => signProLaboreToken(vendedorId ? { sub: loja.id, email: 'x@teste.local', nome: 'Teste', papel: 'VENDEDOR', vendedorId } : { sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
async function pessoa(rota: string, vendedorId: string | null = null) {
  const r = await fetch(`${base}/pro-labore${rota}`, { headers: { Authorization: `Bearer ${token(vendedorId)}` } })
  return { status: r.status, corpo: await r.json() as any }
}
async function agente(rota: string) {
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico${rota}`, { headers: { 'x-fila-chave': CHAVE } })
  return { status: r.status, corpo: await r.json() as any }
}

test('a métrica: só vendedores ativos com meta; no ritmo quem já chega à meta × fração do mês', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const h = hojeBrt(new Date())
  const r = await calcular('vendedores_no_ritmo_da_meta', { usuarioId: loja.id, papel: 'DONO', semSuspeitos: true }, { inicio: h, fim: h })
  assert.equal(r.valor, 50); assert.equal(r.amostra, 2)
  assert.equal((r.detalhe as any).semMeta, 1); assert.equal((r.detalhe as any).noRitmo, 1)
})

test('GET /cerebro/pessoas: o dono vê meta e faturamento; ausência, score e ocorrência por pessoa; só leitura', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const antes = await prisma.ocorrencia.count({ where: { usuarioId: loja.id } })
  assert.equal((await pessoa('/cerebro/pessoas', loja.ana)).status, 403)
  const r = await pessoa('/cerebro/pessoas')
  assert.equal(r.status, 200)
  assert.equal(r.corpo.indicador.valor, 50)
  assert.deepEqual(r.corpo.numeros, { vendedoresAtivos: 3, comMeta: 2, semMeta: 1, noRitmo: 1, abaixoDoRitmo: 1, ocorrenciasAbertas: 1, ocorrenciasComPrazoVencido: 1 })
  const ana = r.corpo.pessoas.find((x: any) => x.nome === 'Ana Vendedora'), bruno = r.corpo.pessoas.find((x: any) => x.nome === 'Bruno Vendedor')
  assert.deepEqual([ana.meta, ana.faturamento, ana.pctDaMeta, ana.noRitmo, ana.vendas, ana.scoreRecente], [10_000, 20_000, 200, true, 1, 80])
  assert.deepEqual([bruno.pctDaMeta, bruno.noRitmo, bruno.ausenciasNoMes, bruno.ocorrenciasAbertas], [0, false, 1, 1])
  assert.deepEqual(r.corpo.proximosPassos, [
    '1 vendedor está abaixo do ritmo da meta (Bruno Vendedor): plano com número para cada um; cobrança com número e plano, nunca sem.',
    '1 vendedor está sem meta do mês (Carla Vendedora): definir a meta (só o João).',
    '1 ocorrência está com o prazo de correção vencido: verificar a correção.',
  ])
  assert.equal(await prisma.ocorrencia.count({ where: { usuarioId: loja.id } }), antes, 'nada muda')
})

test('o agente vê o % da meta, nunca R$ nem o texto da ocorrência; a estrutura mostra o 09 ativo', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('/pessoas/ritmo?usuarioId=nao-existe')).status, 404)
  const r = await agente(`/pessoas/ritmo?usuarioId=${loja.id}`)
  assert.equal(r.status, 200); assert.equal(r.corpo.indicador.valor, 50)
  assert.ok(r.corpo.pessoas.every((x: any) => x.meta === null && x.faturamento === null))
  assert.equal(r.corpo.pessoas.find((x: any) => x.nome === 'Ana Vendedora').pctDaMeta, 200, 'o percentual o agente vê')
  const txt = JSON.stringify(r.corpo)
  for (const x of ['R$', '20000', '10000', 'Sigilos']) assert.ok(!txt.includes(x), x)
  const d = (await pessoa('/cerebro/estrutura')).corpo.departamentos[8]
  assert.equal(d.numero, '09'); assert.equal(d.estado, 'ATIVO'); assert.equal(d.indicador.valor, 50)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Vendedores sem meta').quantidade, 1)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Ocorrências abertas').quantidade, 1)
  assert.ok(d.agentes.some((a: any) => a.chave === AGENTE_PESSOAS))
})
