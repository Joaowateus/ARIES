// Departamento 05 · Comercial e Vendas com a ramificação CRM (estrutura dos 12, 28/12/2026): funil por etapa com o
// gargalo, perdas com e sem motivo (entrega do motor 06), leads parados do CRM por etapa e por vendedor; agentes que
// já existem ligados; só leitura; sem R$ e sem nome de cliente. Loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { AGENTES_COMERCIAL, AGENTE_CRM, gargalo, proximosPassos } from '../src/lib/cerebroComercial'
import { cartas } from '../src/lib/cerebroCartas'
import { FICHAS_PADRAO, calcular, hojeBrt } from '../src/lib/metricas'
import { salvarPremissas } from '../src/lib/jornadaPremissas'

const CHAVE = 'chave-teste-comercial-0123456789abcdef'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000

test('o 05 tem a entrega do motor 06 no dicionário e os agentes que já existem ligados', () => {
  const c = cartas()
  for (const a of AGENTES_COMERCIAL) assert.equal(c.find(x => x.chave === a)?.acima, 'carta-dep-comercial')
  assert.equal(c.find(x => x.chave === AGENTE_CRM)?.acima, 'carta-dep-crm')
  const f = FICHAS_PADRAO.find(x => x.chave === 'perdas_com_motivo')!
  assert.equal(f.unidade, 'PCT'); assert.equal(f.melhor, 'MAIOR')
})

test('gargalo só com amostra e os próximos passos em ordem', () => {
  const p = (etapa: string, chegaram: number, seguiram: number) => ({ etapa, nome: etapa, chegaram, seguiram, conversao: chegaram ? Math.round((seguiram / chegaram) * 1000) / 10 : null })
  assert.equal(gargalo([p('LEAD', 4, 0)]), null, 'menos de 5 não conta')
  assert.equal(gargalo([p('LEAD', 10, 9), p('ABORDADO', 9, 3), p('MQL', 3, 0)])!.etapa, 'ABORDADO')
  const passos = proximosPassos({ semMotivo: 1, parados: 7, maisParados: { nome: 'Ana', parados: 5 }, gargalo: p('ABORDADO', 10, 3), motivo: { nome: 'Nunca respondeu', n: 2, de: 4 }, leads: 14 })
  assert.deepEqual(passos, [
    '1 perda está sem motivo nos últimos 30 dias: perda sem motivo é pendência, nunca chute. Registrar o motivo.',
    'CRM: 7 leads parados além do tempo da etapa; mais com Ana (5). Retomar antes de buscar lead novo.',
    'Gargalo do funil: ABORDADO. Dos 10 que chegaram, 30% seguiram.',
    'Motivo de perda mais comum: Nunca respondeu (2 de 4).',
  ])
  assert.match(proximosPassos({ semMotivo: 0, parados: 0, maisParados: null, gargalo: null, motivo: null, leads: 0 })[0], /^Nenhum movimento/)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Comercial', email: `com-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  await salvarPremissas(u.id, { temposMaximos: { ABORDADO: { valor: 2, unidade: 'DIAS' }, LEVANTAMENTO: { valor: 30, unidade: 'DIAS' } } })
  const ha = (d: number) => new Date(Date.now() - d * DIA)
  // Funil: 10 leads chegam em Lead e em Abordado; 3 seguem para Levantamento. Os 7 que ficaram em Abordado passam do tempo (2 dias).
  for (let i = 0; i < 10; i++) {
    const sobe = i < 3
    const l = await prisma.lead.create({ data: { usuarioId: u.id, nomeCliente: 'Cliente Secreto', etapa: sobe ? 'LEVANTAMENTO' : 'ABORDADO', entrouNaEtapaEm: ha(sobe ? 8 : 9), criadoEm: ha(10), vendedorId: i < 8 ? loja.ana : null } as never })
    await prisma.leadEstagioHistorico.createMany({ data: [
      { leadId: l.id, estagioNovo: 'LEAD', criadoEm: ha(10) },
      { leadId: l.id, estagioAnterior: 'LEAD', estagioNovo: 'ABORDADO', criadoEm: ha(9) },
      ...(sobe ? [{ leadId: l.id, estagioAnterior: 'ABORDADO', estagioNovo: 'LEVANTAMENTO', criadoEm: ha(8) }] : []),
    ] })
  }
  // Perdas: 2 nunca respondeu, 1 achou caro, 1 sem motivo; e uma de 45 dias, fora da janela.
  for (const m of ['NUNCA_RESPONDEU', 'NUNCA_RESPONDEU', 'ACHOU_CARO', null]) await prisma.lead.create({ data: { usuarioId: u.id, nomeCliente: 'Cliente Secreto', etapa: 'ABORDADO', criadoEm: ha(5), perdidoEm: ha(3), motivoPerda: m } as never })
  await prisma.lead.create({ data: { usuarioId: u.id, nomeCliente: 'Cliente Secreto', etapa: 'ABORDADO', criadoEm: ha(50), perdidoEm: ha(45) } as never })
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

test('a métrica: perdas com motivo conta só as perdas do período, sem o "sem motivo"', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const a = new Date()
  const r = await calcular('perdas_com_motivo', { usuarioId: loja.id, papel: 'DONO', semSuspeitos: true }, { inicio: hojeBrt(new Date(a.getTime() - 29 * DIA)), fim: hojeBrt(a) })
  assert.equal(r.valor, 75); assert.equal(r.amostra, 4); assert.deepEqual(r.detalhe, { comMotivo: 3, semMotivo: 1 })
})

test('GET /cerebro/comercial: funil, gargalo, perdas e o CRM com os parados por vendedor; só leitura', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const antes = await prisma.lead.count({ where: { usuarioId: loja.id } })
  assert.equal((await pessoa('/cerebro/comercial', loja.ana)).status, 403)
  const r = await pessoa('/cerebro/comercial')
  assert.equal(r.status, 200)
  assert.deepEqual(r.corpo.funil.slice(0, 2).map((p: any) => [p.etapa, p.chegaram, p.seguiram, p.conversao]), [['LEAD', 10, 10, 100], ['ABORDADO', 10, 3, 30]])
  assert.equal(r.corpo.gargalo.etapa, 'ABORDADO')
  assert.deepEqual(r.corpo.numeros, { leadsNovos: 14, vendas: 0, perdas: 4, semMotivo: 1, parados: 7 })
  assert.equal(r.corpo.perdasComMotivo.valor, 75)
  assert.deepEqual(r.corpo.motivos[0], { motivo: 'NUNCA_RESPONDEU', nome: 'Nunca respondeu', n: 2 })
  assert.deepEqual(r.corpo.crm.porEtapa, { ABORDADO: 7 })
  assert.deepEqual(r.corpo.crm.porVendedor.map((v: any) => [v.nome, v.parados]), [['Ana Vendedora', 5], ['Sem vendedor', 2]])
  assert.equal(r.corpo.proximosPassos[1], 'CRM: 7 leads parados além do tempo da etapa; mais com Ana Vendedora (5). Retomar antes de buscar lead novo.')
  assert.equal(r.corpo.proximosPassos[2], 'Gargalo do funil: Abordado. Dos 10 que chegaram, 30% seguiram.')
  assert.equal(await prisma.lead.count({ where: { usuarioId: loja.id } }), antes, 'nada muda')
})

test('o agente lê sem R$ e sem nome de cliente; a estrutura mostra o 05 com a perda sem motivo', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('/comercial/funil?usuarioId=nao-existe')).status, 404)
  const r = await agente(`/comercial/funil?usuarioId=${loja.id}`)
  assert.equal(r.status, 200); assert.equal(r.corpo.crm.indicador.valor, 7)
  const txt = JSON.stringify(r.corpo)
  assert.ok(!txt.includes('R$')); assert.ok(!txt.includes('Cliente Secreto'))
  const d = (await pessoa('/cerebro/estrutura')).corpo.departamentos[4]
  assert.equal(d.numero, '05'); assert.equal(d.estado, 'ATIVO')
  assert.equal(d.entidades.find((x: any) => x.nome === 'Perdas sem motivo (30 dias)').quantidade, 1)
  assert.equal(d.ramificacoes[0].agente.chave, AGENTE_CRM)
})
