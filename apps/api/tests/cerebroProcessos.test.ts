// Departamento 07 · Operações e Processos (estrutura dos 12, 28/12/2026): entregas no prazo sem pendência (motor 07),
// onde o processo trava (venda esperando confirmação, entrega e documentação atrasadas, registro incompleto); agente
// de operação ligado; Ocorrências no 09 Pessoas; só leitura; sem R$, sem nome de cliente, sem placa. Loja nova.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { AGENTE_OPERACAO, proximosPassos } from '../src/lib/cerebroProcessos'
import { cartas } from '../src/lib/cerebroCartas'
import { FICHAS_PADRAO, calcular, hojeBrt } from '../src/lib/metricas'

const CHAVE = 'chave-teste-processos-0123456789abcdef'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000

test('o 07 mede pelo motor 07 no dicionário e tem o agente de operação ligado', () => {
  assert.equal(cartas().find(c => c.chave === AGENTE_OPERACAO)?.acima, 'carta-dep-operacao')
  const f = FICHAS_PADRAO.find(x => x.chave === 'entregas_no_prazo_sem_pendencia')!
  assert.equal(f.unidade, 'PCT'); assert.equal(f.melhor, 'MAIOR')
})

test('os próximos passos na ordem do processo', () => {
  assert.deepEqual(proximosPassos({ aguardando: 2, entregasAtrasadas: 1, documentacaoAtrasada: 3, incompletas: { vendas: 2, placa: 1, modelo: 0, cidade: 2 }, devidas: 4 }), [
    '2 vendas esperam a confirmação do dono há mais de 2 dias: sem confirmação o pós-venda não começa e a entrega fica sem prazo.',
    '1 entrega está atrasada: confirmar a entrega e registrar o que travou.',
    '3 documentações estão atrasadas: cobrar o despachante ou o banco e registrar o motivo.',
    '2 vendas estão com o registro incompleto nos últimos 90 dias (placa 1, cidade 2): completar na venda; nunca preencher com o modelo de interesse.',
  ])
  assert.match(proximosPassos({ aguardando: 0, entregasAtrasadas: 0, documentacaoAtrasada: 0, incompletas: { vendas: 0, placa: 0, modelo: 0, cidade: 0 }, devidas: 0 })[0], /^Nenhuma entrega devida/)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Processos', email: `proc-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  const ha = (d: number) => new Date(Date.now() - d * DIA)
  const completo = { placa: 'ABC1D23', modelo: 'CG 160', cidade: 'Goiânia' }
  const venda = async (registro: Record<string, unknown>, follows: [string, Date, Date?][]) => {
    const v = await prisma.venda.create({ data: { usuarioId: u.id, vendedorId: loja.ana, data: ha(20), confirmadaEm: ha(20), valorVenda: 20_000, valorProLabore: 500, valorComissao: 300, ...registro } })
    const l = await prisma.lead.create({ data: { usuarioId: u.id, nomeCliente: 'Cliente Secreto', etapa: 'VENDA', criadoEm: ha(25), vendaId: v.id } as never })
    for (const [atividade, agendado, feitoEm] of follows) await prisma.leadFollow.create({ data: { usuarioId: u.id, leadId: l.id, vendedorId: loja.ana, tipo: 'JORNADA', contexto: { atividade }, agendadoPara: agendado, ...(feitoEm ? { status: 'FEITO', feitoEm } : {}) } })
  }
  await venda(completo, [['POS_ENTREGA', ha(17), ha(17)]]) // no prazo, sem pendência
  await venda(completo, [['POS_ENTREGA', ha(12), ha(9)]]) // entregue com atraso
  await venda({ ...completo, placa: null }, [['POS_ENTREGA', ha(8), ha(8)]]) // no prazo, sem placa
  await venda(completo, [['POS_ENTREGA', ha(2)], ['POS_DOCUMENTACAO', ha(1)]]) // entrega e documentação atrasadas
  await venda(completo, [['POS_ENTREGA', new Date(Date.now() + 2 * DIA)]]) // ainda não venceu
  await prisma.venda.create({ data: { usuarioId: u.id, vendedorId: loja.ana, data: ha(5), criadoEm: ha(5), situacao: 'AGUARDANDO_CONFIRMACAO', valorVenda: 20_000, valorProLabore: 500 } })
  await prisma.venda.create({ data: { usuarioId: u.id, vendedorId: loja.ana, data: new Date(), situacao: 'AGUARDANDO_CONFIRMACAO', valorVenda: 20_000, valorProLabore: 500 } })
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

test('a métrica: só conta a entrega devida no período, feita no prazo e com o registro completo', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const a = new Date()
  const r = await calcular('entregas_no_prazo_sem_pendencia', { usuarioId: loja.id, papel: 'DONO', semSuspeitos: true }, { inicio: hojeBrt(new Date(a.getTime() - 89 * DIA)), fim: hojeBrt(a) })
  assert.equal(r.valor, 25); assert.deepEqual(r.detalhe, { devidas: 4, noPrazo: 2, registroCompleto: 3, noPrazoSemPendencia: 1 })
})

test('GET /cerebro/operacao-processos: onde o processo trava; só leitura', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const antes = await prisma.venda.count({ where: { usuarioId: loja.id } })
  assert.equal((await pessoa('/cerebro/operacao-processos', loja.ana)).status, 403)
  const r = await pessoa('/cerebro/operacao-processos')
  assert.equal(r.status, 200)
  assert.equal(r.corpo.indicador.valor, 25)
  assert.deepEqual(r.corpo.processo, {
    aguardandoConfirmacao: 1, entrega: { atrasadas: 1, proximos7Dias: 1 }, documentacao: { atrasadas: 1, proximos7Dias: 0 },
    registroIncompleto: { vendas: 1, placa: 1, modelo: 0, cidade: 0 },
  })
  assert.equal(r.corpo.proximosPassos.length, 4)
  assert.match(r.corpo.proximosPassos[0], /^1 venda espera a confirmação do dono/)
  assert.equal(r.corpo.proximosPassos[3], '1 venda está com o registro incompleto nos últimos 90 dias (placa 1): completar na venda; nunca preencher com o modelo de interesse.')
  assert.equal(await prisma.venda.count({ where: { usuarioId: loja.id } }), antes, 'nada muda')
})

test('o agente lê sem R$, sem cliente e sem placa; a estrutura mostra o 07 ativo e as Ocorrências no 09', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('/operacao/processo?usuarioId=nao-existe')).status, 404)
  const r = await agente(`/operacao/processo?usuarioId=${loja.id}`)
  assert.equal(r.status, 200); assert.equal(r.corpo.indicador.valor, 25)
  const txt = JSON.stringify(r.corpo)
  for (const x of ['R$', 'Cliente Secreto', 'ABC1D23']) assert.ok(!txt.includes(x), x)
  const e = (await pessoa('/cerebro/estrutura')).corpo
  const d = e.departamentos[6]
  assert.equal(d.numero, '07'); assert.equal(d.estado, 'ATIVO'); assert.equal(d.indicador.valor, 25)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Entregas atrasadas').quantidade, 1)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Vendas aguardando confirmação').quantidade, 2)
  assert.ok(!d.entidades.some((x: any) => x.nome === 'Ocorrências'))
  assert.ok(e.departamentos[8].entidades.some((x: any) => x.nome === 'Ocorrências'), 'Ocorrências no 09 Pessoas')
  assert.ok(d.agentes.some((a: any) => a.chave === AGENTE_OPERACAO))
})
