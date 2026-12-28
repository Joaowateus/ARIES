// Departamento 08 · Financeiro e Controladoria (estrutura dos 12, 28/12/2026): a venda fecha na conta? Comissão
// definida, comissão a pagar e antiga, divergência de pagamento, lançamentos e fonte do gasto; margem declarada como
// não medida (sem custo da moto); agente de controladoria ligado; R$ só para o dono (P1); só leitura. Loja nova.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { AGENTE_CONTROLADORIA, LIMITE_MARGEM, proximosPassos } from '../src/lib/cerebroControladoria'
import { cartas } from '../src/lib/cerebroCartas'
import { FICHAS_PADRAO, calcular, hojeBrt } from '../src/lib/metricas'

const CHAVE = 'chave-teste-controladoria-0123456789ab'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000

test('o 08 tem o agente de controladoria ligado e a métrica de comissão definida', () => {
  const a = cartas().find(c => c.chave === AGENTE_CONTROLADORIA)!
  assert.equal(a.acima, 'carta-dep-dinheiro'); assert.ok(a.valores.some(v => /Nunca vê valor em R\$/.test(v)))
  assert.equal(FICHAS_PADRAO.find(x => x.chave === 'vendas_com_comissao_definida')!.unidade, 'PCT')
})

test('os próximos passos: o que trava pagamento primeiro', () => {
  assert.deepEqual(proximosPassos({ divergencias: 2, semComissao: 3, semVendedor: 1, comissoesAntigas: 1, fonteGasto: 'NENHUMA', vendas: 9 }), [
    '2 pagamentos de comissão não batem com as vendas ligadas: conferir antes do próximo pagamento.',
    'Nos últimos 30 dias, 3 vendas confirmadas estão sem comissão definida e 1 está sem vendedor: definir antes de pagar.',
    '1 comissão está a pagar há mais de 30 dias: pagar ou registrar o motivo (pagamento é só do João).',
    'Sem gasto de anúncio registrado no mês: o custo por venda não é medido. Conectar o Tráfego ou digitar o gasto do mês.',
  ])
  assert.match(proximosPassos({ divergencias: 0, semComissao: 0, semVendedor: 0, comissoesAntigas: 0, fonteGasto: 'DIGITADO', vendas: 0 })[0], /^Nenhuma venda confirmada/)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Controladoria', email: `ctl-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  const ha = (d: number) => new Date(Date.now() - d * DIA)
  const pag = (numero: number, valorTotal: number) => prisma.pagamentoComissao.create({ data: { usuarioId: u.id, tipo: 'COMISSAO', numero, pagoEm: ha(1), pagador: 'Loja', valorTotal } as never })
  const p1 = await pag(1, 300), p2 = await pag(2, 999)
  const venda = (dias: number, d: Record<string, unknown>) => prisma.venda.create({ data: { usuarioId: u.id, data: ha(dias), confirmadaEm: ha(dias), valorVenda: 20_000, valorProLabore: 500, ...d } })
  const v1 = await venda(10, { vendedorId: loja.ana, valorComissao: 300, pagamentoComissaoId: p1.id }) // paga e batendo
  await venda(5, { vendedorId: loja.ana, valorComissao: 400, pagamentoComissaoId: p2.id }) // pagamento não bate
  await venda(3, {}) // sem vendedor e sem comissão
  await venda(40, { vendedorId: loja.ana, valorComissao: 250 }) // a pagar há 40 dias (fora da janela de 30)
  await venda(2, { vendedorId: loja.ana, valorComissao: 150 }) // a pagar, recente
  await prisma.lead.create({ data: { usuarioId: u.id, nomeCliente: 'Cliente Secreto', etapa: 'VENDA', tipoLead: 'TRAFEGO', criadoEm: ha(15), vendaId: v1.id } as never })
  await prisma.gastoAnuncioMensal.create({ data: { usuarioId: u.id, mesReferencia: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)), valor: 3000 } })
  const lanc = (numero: number, categoria: string, valorTotal: number, dias: number, cancelado = false) => prisma.lancamentoFinanceiro.create({ data: { usuarioId: u.id, categoria, numero, favorecido: 'Fornecedor', pagador: 'Loja', descricao: 'teste', itens: [], valorTotal, pagoEm: ha(dias), ...(cancelado ? { canceladoEm: ha(1) } : {}) } })
  await lanc(1, 'CUSTO', 100, 5); await lanc(2, 'CUSTO', 200, 8); await lanc(1, 'SALARIO', 1500, 40); await lanc(3, 'CUSTO', 999, 4, true)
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

test('a métrica: vendas do período com vendedor e comissão definidos', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const a = new Date()
  const r = await calcular('vendas_com_comissao_definida', { usuarioId: loja.id, papel: 'DONO', semSuspeitos: true }, { inicio: hojeBrt(new Date(a.getTime() - 29 * DIA)), fim: hojeBrt(a) })
  assert.equal(r.valor, 75); assert.equal(r.amostra, 4); assert.deepEqual(r.detalhe, { semVendedor: 1, semComissao: 1 })
})

test('GET /cerebro/controladoria: o dono vê os valores; margem declarada como não medida; só leitura', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const antes = await prisma.venda.count({ where: { usuarioId: loja.id, pagamentoComissaoId: null } })
  assert.equal((await pessoa('/cerebro/controladoria', loja.ana)).status, 403)
  const r = await pessoa('/cerebro/controladoria')
  assert.equal(r.status, 200)
  assert.ok(r.corpo.indicador.valor > 0); assert.equal(r.corpo.indicador.medido, true)
  assert.equal(r.corpo.comissaoDefinida.valor, 75)
  assert.deepEqual(r.corpo.vendas, { confirmadas30Dias: 4, faturamento: 80_000 })
  assert.deepEqual(r.corpo.comissoesAPagar, { vendas: 2, valor: 400, maisAntigaDias: 40, haMaisDe30Dias: 1 })
  assert.equal(r.corpo.divergencias, 1)
  assert.deepEqual(r.corpo.lancamentos30Dias, [{ categoria: 'CUSTO', quantidade: 2, valor: 300 }])
  assert.equal(r.corpo.fonteGastoDoMes, 'DIGITADO')
  assert.deepEqual(r.corpo.margem, { medida: false, motivo: LIMITE_MARGEM })
  assert.deepEqual(r.corpo.proximosPassos, [
    '1 pagamento de comissão não bate com as vendas ligadas: conferir antes do próximo pagamento.',
    'Nos últimos 30 dias, 1 venda confirmada está sem comissão definida e 1 está sem vendedor: definir antes de pagar.',
    '1 comissão está a pagar há mais de 30 dias: pagar ou registrar o motivo (pagamento é só do João).',
  ])
  assert.equal(await prisma.venda.count({ where: { usuarioId: loja.id, pagamentoComissaoId: null } }), antes, 'nada muda')
})

test('o agente nunca vê valor em R$ (P1); a estrutura mostra o 08 com o agente e as entidades de controle', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('/financeiro/controladoria?usuarioId=nao-existe')).status, 404)
  const r = await agente(`/financeiro/controladoria?usuarioId=${loja.id}`)
  assert.equal(r.status, 200)
  assert.equal(r.corpo.indicador.valor, null); assert.equal(r.corpo.indicador.medido, true)
  assert.equal(r.corpo.vendas.faturamento, null); assert.equal(r.corpo.comissoesAPagar.valor, null)
  assert.equal(r.corpo.comissoesAPagar.vendas, 2, 'contagem o agente vê')
  assert.ok(r.corpo.lancamentos30Dias.every((l: any) => l.valor === null))
  const txt = JSON.stringify(r.corpo)
  for (const x of ['R$', '80000', 'Cliente Secreto']) assert.ok(!txt.includes(x), x)
  const d = (await pessoa('/cerebro/estrutura')).corpo.departamentos[7]
  assert.equal(d.numero, '08'); assert.equal(d.estado, 'ATIVO')
  assert.equal(d.entidades.find((x: any) => x.nome === 'Comissões a pagar').quantidade, 2)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Divergências Vendas × Financeiro').quantidade, 1)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Custo da moto (margem)').quantidade, null)
  assert.ok(d.agentes.some((a: any) => a.chave === AGENTE_CONTROLADORIA))
  assert.equal((await agente(`/cerebro/estrutura?usuarioId=${loja.id}`)).corpo.departamentos[7].indicador.valor, null)
})
