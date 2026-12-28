// Departamento 06 · Experiência, Atendimento e Retenção (estrutura dos 12, 28/12/2026): vendas por indicação e recompra
// (motor 08), pós-venda em dia, atrasados e o que vence, vendas sem pós-venda; agente de retenção ligado; só leitura;
// sem R$ e sem nome de cliente. Loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { AGENTE_RETENCAO, proximosPassos } from '../src/lib/cerebroRetencao'
import { cartas } from '../src/lib/cerebroCartas'
import { FICHAS_PADRAO, calcular, hojeBrt } from '../src/lib/metricas'

const CHAVE = 'chave-teste-retencao-0123456789abcdef'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000

test('o 06 mede pelo motor 08 no dicionário e tem o agente de retenção ligado', () => {
  const a = cartas().find(c => c.chave === AGENTE_RETENCAO)!
  assert.equal(a.acima, 'carta-dep-experiencia'); assert.equal(a.tipo, 'AGENTE')
  assert.match(cartas().find(c => c.chave === 'carta-dep-experiencia')!.medidoPor, /vendas_indicacao_recompra/)
  for (const k of ['vendas_indicacao_recompra', 'pos_venda_em_dia']) assert.equal(FICHAS_PADRAO.find(x => x.chave === k)!.unidade, 'PCT')
})

test('os próximos passos em ordem', () => {
  const z = { POS_ENTREGA: 0, POS_DOCUMENTACAO: 0, POS_REVISAO: 0 }
  assert.deepEqual(proximosPassos({ atrasados: { ...z, POS_ENTREGA: 2, POS_REVISAO: 1 }, revisoes30: 1, vendas: 4, indicacao: 0, recompra: 1, semPosVenda: 1 }), [
    '3 contatos do pós-venda estão atrasados (entrega 2, primeira revisão 1): a equipe faz o contato; o agente não fala com o cliente.',
    '1 venda confirmada ficou sem pós-venda agendado nos últimos 90 dias: conferir a confirmação da venda.',
    '1 revisão chega nos próximos 30 dias: lembrar o cliente e pedir indicação.',
    'Nenhuma venda por indicação nos últimos 90 dias: pedir indicação na entrega e registrar a origem "Indicação" no lead.',
  ])
  assert.match(proximosPassos({ atrasados: z, revisoes30: 0, vendas: 0, indicacao: 0, recompra: 0, semPosVenda: 0 })[0], /^Nenhuma venda confirmada/)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Retenção', email: `ret-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  const ha = (d: number) => new Date(Date.now() - d * DIA)
  const cli = await prisma.cliente.create({ data: { usuarioId: u.id, nome: 'Cliente Secreto' } })
  const venda = async (dias: number, lead: Record<string, unknown>) => {
    const v = await prisma.venda.create({ data: { usuarioId: u.id, vendedorId: loja.ana, data: ha(dias), confirmadaEm: ha(dias), valorVenda: 20_000, valorProLabore: 500, valorComissao: 300 } })
    return prisma.lead.create({ data: { usuarioId: u.id, nomeCliente: 'Cliente Secreto', etapa: 'VENDA', criadoEm: ha(dias + 5), vendaId: v.id, ...lead } as never })
  }
  await venda(120, { clienteId: cli.id }) // primeira compra, fora da janela
  const recompra = await venda(10, { clienteId: cli.id }) // o mesmo cliente volta
  const indicado = await venda(20, { origemLista: 'INDICACAO' })
  await venda(20, {}) // venda comum, sem pós-venda agendado
  await prisma.lead.create({ data: { usuarioId: u.id, nomeCliente: 'Cliente Secreto', etapa: 'LEAD', criadoEm: ha(10), origemLista: 'INDICACAO' } as never })
  const follow = (leadId: string, atividade: string, agendado: Date, feitoEm?: Date) => prisma.leadFollow.create({ data: { usuarioId: u.id, leadId, vendedorId: loja.ana, tipo: 'JORNADA', contexto: { atividade }, agendadoPara: agendado, ...(feitoEm ? { status: 'FEITO', feitoEm } : {}) } })
  await follow(recompra.id, 'POS_ENTREGA', ha(7), ha(7)) // no prazo
  await follow(recompra.id, 'POS_DOCUMENTACAO', ha(2)) // atrasado
  await follow(recompra.id, 'POS_REVISAO', new Date(Date.now() + 10 * DIA)) // revisão nos próximos 30 dias
  await follow(indicado.id, 'POS_ENTREGA', ha(17), ha(14)) // feito com atraso
  await follow(indicado.id, 'POS_DOCUMENTACAO', new Date(Date.now() + 3 * DIA)) // vence na semana
  await follow(indicado.id, 'POS_REVISAO', new Date(Date.now() + 160 * DIA))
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

test('as métricas: indicação e recompra sobre as vendas; pós-venda no prazo sobre o que venceu', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const a = new Date(), p = { inicio: hojeBrt(new Date(a.getTime() - 89 * DIA)), fim: hojeBrt(a) }
  const e = { usuarioId: loja.id, papel: 'DONO' as const, semSuspeitos: true }
  const ir = await calcular('vendas_indicacao_recompra', e, p)
  assert.equal(ir.valor, 66.67); assert.deepEqual(ir.detalhe, { indicacao: 1, recompra: 1, vendas: 3 })
  const pv = await calcular('pos_venda_em_dia', e, p)
  assert.equal(pv.valor, 33.33); assert.deepEqual(pv.detalhe, { noPrazo: 1, atrasados: 1, pendentes: 1 })
})

test('GET /cerebro/retencao: pós-venda, indicação e recompra do dono; só leitura', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const antes = await prisma.leadFollow.count({ where: { usuarioId: loja.id } })
  assert.equal((await pessoa('/cerebro/retencao', loja.ana)).status, 403)
  const r = await pessoa('/cerebro/retencao')
  assert.equal(r.status, 200)
  assert.equal(r.corpo.indicador.valor, 66.67)
  assert.deepEqual(r.corpo.numeros, { vendas: 3, porIndicacao: 1, porRecompra: 1, leadsPorIndicacao: 2, indicacoesQueCompraram: 1, clientesComRecompra: 1, vendasSemPosVenda: 1 })
  assert.deepEqual(r.corpo.posVenda, { atrasados: { POS_ENTREGA: 0, POS_DOCUMENTACAO: 1, POS_REVISAO: 0 }, proximos7Dias: { POS_ENTREGA: 0, POS_DOCUMENTACAO: 1, POS_REVISAO: 0 }, revisoesProximos30Dias: 1 })
  assert.deepEqual(r.corpo.proximosPassos, [
    '1 contato do pós-venda está atrasado (documentação 1): a equipe faz o contato; o agente não fala com o cliente.',
    '1 venda confirmada ficou sem pós-venda agendado nos últimos 90 dias: conferir a confirmação da venda.',
    '1 revisão chega nos próximos 30 dias: lembrar o cliente e pedir indicação.',
  ])
  assert.equal(await prisma.leadFollow.count({ where: { usuarioId: loja.id } }), antes, 'nada muda')
})

test('o agente lê sem R$ e sem nome de cliente; a estrutura mostra o 06 ativo com o agente ligado', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('/retencao/pos-venda?usuarioId=nao-existe')).status, 404)
  const r = await agente(`/retencao/pos-venda?usuarioId=${loja.id}`)
  assert.equal(r.status, 200); assert.equal(r.corpo.indicador.valor, 66.67)
  const txt = JSON.stringify(r.corpo)
  assert.ok(!txt.includes('R$')); assert.ok(!txt.includes('Cliente Secreto'))
  const d = (await pessoa('/cerebro/estrutura')).corpo.departamentos[5]
  assert.equal(d.numero, '06'); assert.equal(d.estado, 'ATIVO')
  assert.equal(d.indicador.metrica, 'vendas_indicacao_recompra'); assert.equal(d.indicador.valor, 66.67)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Clientes com recompra').quantidade, 1)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Pós-venda atrasado').quantidade, 1)
  assert.ok(d.agentes.some((a: any) => a.chave === AGENTE_RETENCAO))
})
