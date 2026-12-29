// Departamento 10 · Tecnologia (estrutura dos 12, 28/12/2026): falhas de automação nos últimos 7 dias (disparo,
// robô, fila), contra os 7 anteriores; classes de erro do disparo; desfecho do robô; fila aberta e atrasada; saúde
// das sessões do WhatsApp; o banco como base; integração com bancos declarada sem fonte. Agente ligado; telefone e
// conteúdo de mensagem nunca saem; só leitura. Loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { AGENTE_TECNOLOGIA, proximosPassos } from '../src/lib/cerebroTecnologia'
import { cartas } from '../src/lib/cerebroCartas'
import { FICHAS_PADRAO, calcular, hojeBrt } from '../src/lib/metricas'

const CHAVE = 'chave-teste-tecnologia-0123456789abcd'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000
const TEL = '5591977771234'

test('o 10 mede pelas falhas de automação no dicionário e tem o agente de tecnologia ligado', () => {
  const a = cartas().find(c => c.chave === AGENTE_TECNOLOGIA)!
  assert.equal(a.acima, 'carta-dep-tecnologia'); assert.ok(a.valores.some(v => /nunca automático/i.test(v)))
  assert.match(cartas().find(c => c.chave === 'carta-dep-tecnologia')!.medidoPor, /falhas_automacao/)
  const f = FICHAS_PADRAO.find(x => x.chave === 'falhas_automacao')!
  assert.equal(f.unidade, 'QTD'); assert.equal(f.melhor, 'MENOR')
})

test('os próximos passos: o que está parado agora primeiro, depois o que falhou', () => {
  assert.deepEqual(proximosPassos({ bancoOk: true, sessoesCriticas: ['Ana'], filaAtrasada: 2, disparo: 3, robo: 1, filaExpirada: 1, classesDisparo: { LIMITE: 1, CONEXAO: 2 } }), [
    '1 sessão do WhatsApp está com alerta (Ana): reparear com a pessoa presente ou redistribuir a carteira. Nunca automático.',
    '2 pedidos da fila do pensamento passaram do prazo sem resposta: o Ultron ou o Claude assume.',
    '3 envios do disparo falharam em 7 dias (mais comum: CONEXAO): corrigir a causa antes de reprocessar pela tela.',
    '1 resposta automática do robô falhou em 7 dias: conferir a sessão e o provedor.',
    '1 pedido da fila expirou em 7 dias sem resposta: a pessoa ficou sem leitura.',
  ])
  assert.match(proximosPassos({ bancoOk: false, sessoesCriticas: [], filaAtrasada: 0, disparo: 0, robo: 0, filaExpirada: 0, classesDisparo: {} })[0], /^O banco não respondeu/)
  assert.match(proximosPassos({ bancoOk: true, sessoesCriticas: [], filaAtrasada: 0, disparo: 0, robo: 0, filaExpirada: 0, classesDisparo: {} })[0], /^Automação em ordem/)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Tecnologia', email: `tec-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  const v = await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })
  const v2 = await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Bia Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })
  const as = await prisma.assistenteComercial.create({ data: { vendedorId: v.id, webhookSegredo: randomUUID(), status: 'SESSAO_CAIDA', numeroWhatsapp: TEL, ultimoEventoEm: new Date(Date.now() - 3 * DIA) } })
  await prisma.assistenteComercial.create({ data: { vendedorId: v2.id, webhookSegredo: randomUUID(), status: 'CONECTADO', numeroWhatsapp: '5591977770000', conectadoEm: new Date(Date.now() - DIA), ultimoEventoEm: new Date() } })
  const c = await prisma.disparoCampanha.create({ data: { usuarioId: u.id, nome: 'Campanha teste', finalidade: 'OPERACIONAL', assistenteId: as.id, criadoPorId: v.id, status: 'RUNNING', publico: { base: 'LEADS' }, conteudo: { passos: [{ tipo: 'TEXTO', texto: 'Texto Sigiloso' }] }, totais: {}, config: {} } })
  const d = await prisma.disparoDestinatario.create({ data: { campanhaId: c.id, versao: 1, usuarioId: u.id, telefone: TEL, nome: 'Cliente', status: 'CONCLUIDO' } })
  const msg = (passo: number, status: string, falhouEm: Date | null, erroClasse: string | null) => prisma.disparoMensagem.create({ data: { campanhaId: c.id, destinatarioId: d.id, passo, chave: `${c.id}:${d.id}:${passo}`, assistenteId: as.id, tipo: 'TEXTO', status, falhouEm, erroClasse, ultimoErro: erroClasse ? 'Erro Sigiloso do provedor' : null, enviarApos: new Date() } })
  await msg(0, 'FALHOU', new Date(Date.now() - DIA), 'CONEXAO')
  await msg(1, 'FALHOU', new Date(Date.now() - 2 * DIA), 'CONEXAO')
  await msg(2, 'FALHOU', new Date(Date.now() - 10 * DIA), 'LIMITE') // semana anterior
  await msg(3, 'ACEITA', null, null)
  const claim = (status: string) => prisma.respostaAutomaticaClaim.create({ data: { usuarioId: u.id, pessoa: v.id, ator: 'MOTOR', status, conversaId: randomUUID() } as any })
  await claim('ENVIADA'); await claim('ENVIADA'); await claim('ENVIADA'); await claim('FALHA')
  const fila = (situacao: string, prazo: Date, expiradoEm: Date | null) => prisma.filaPensamento.create({ data: { usuarioId: u.id, pedidoPor: v.id, papel: 'VENDEDOR', tipo: 'PERGUNTA', pedido: 'Pergunta', pacote: {}, pacoteHash: randomUUID(), numerosDe: new Date(), situacao, prazoEm: prazo, expiraEm: new Date(prazo.getTime() + DIA), expiradoEm } })
  await fila('ABERTA', new Date(Date.now() - 3600_000), null) // atrasada
  await fila('ABERTA', new Date(Date.now() + 3600_000), null)
  await fila('EXPIRADA', new Date(Date.now() - 3 * DIA), new Date(Date.now() - 2 * DIA))
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = () => signProLaboreToken({ sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })

test('a métrica soma disparo, robô e fila do período', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const fim = hojeBrt(new Date()), inicio = hojeBrt(new Date(Date.now() - 6 * DIA))
  const r = await calcular('falhas_automacao', { usuarioId: loja.id, papel: 'DONO' }, { inicio, fim })
  assert.equal(r.valor, 4); assert.deepEqual(r.detalhe, { disparo: 2, robo: 1, fila: 1 })
})

test('GET /cerebro/tecnologia: falhas, classes, robô, fila, sessões e o banco; só leitura', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const antes = await prisma.disparoMensagem.count({ where: { campanha: { usuarioId: loja.id } } })
  assert.equal((await fetch(`${base}/pro-labore/cerebro/tecnologia`)).status, 401)
  const r = await fetch(`${base}/pro-labore/cerebro/tecnologia`, { headers: { Authorization: `Bearer ${token()}` } })
  assert.equal(r.status, 200)
  const b = await r.json() as any
  assert.deepEqual([b.indicador.valor, b.indicador.anterior], [4, 1])
  assert.equal(b.base.bancoOk, true)
  assert.deepEqual(b.disparo, { falhas: 2, porClasse: { CONEXAO: 2 } })
  assert.deepEqual([b.robo.respostas, b.robo.falhas, b.robo.taxaFalhaPct], [4, 1, 25])
  assert.deepEqual(b.fila, { abertas: 2, atrasadas: 1, expiradas: 1 })
  assert.equal(b.sessoesWhatsapp.total, 2); assert.equal(b.sessoesWhatsapp.comAlerta.length, 1)
  assert.deepEqual([b.sessoesWhatsapp.comAlerta[0].responsavel, b.sessoesWhatsapp.comAlerta[0].saude], ['Ana Vendedora', 'CAIDA'])
  assert.equal(b.integracaoBancos.medida, false)
  assert.equal(b.proximosPassos.length, 5); assert.match(b.proximosPassos[0], /^1 sessão do WhatsApp/)
  assert.equal(await prisma.disparoMensagem.count({ where: { campanha: { usuarioId: loja.id } } }), antes, 'nada muda')
})

test('o agente não vê telefone nem conteúdo; a estrutura mostra o 10 ativo', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const sem = await fetch(`${base}/pro-labore/fila-pensamento/servico/tecnologia/saude?usuarioId=nao-existe`, { headers: { 'x-fila-chave': CHAVE } })
  assert.equal(sem.status, 404)
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico/tecnologia/saude?usuarioId=${loja.id}`, { headers: { 'x-fila-chave': CHAVE } })
  assert.equal(r.status, 200)
  const txt = await r.text()
  for (const x of [TEL, '77771234', 'Sigilos', 'R$']) assert.ok(!txt.includes(x), x)
  assert.equal(JSON.parse(txt).indicador.valor, 4)
  const e = await (await fetch(`${base}/pro-labore/cerebro/estrutura`, { headers: { Authorization: `Bearer ${token()}` } })).json() as any
  const d = e.departamentos[9]
  assert.equal(d.numero, '10'); assert.equal(d.estado, 'ATIVO'); assert.equal(d.indicador.valor, 4)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Pedidos da fila atrasados').quantidade, 1)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Sessões do WhatsApp com alerta').quantidade, 1)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Integração com bancos').quantidade, null)
  assert.ok(d.agentes.some((a: any) => a.chave === AGENTE_TECNOLOGIA))
})

test('o dia da loja é o de Belém: falha às 22:00 (já 01:00 UTC do dia seguinte) conta no dia, e a das 23:59 do dia anterior não', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Fuso', email: `fuso-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  const v = await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Vendedor Fuso', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })
  const dia = '2026-12-10', depois = '2026-12-11'
  const claim = (criadoEm: Date) => prisma.respostaAutomaticaClaim.create({ data: { usuarioId: u.id, pessoa: v.id, ator: 'MOTOR', status: 'FALHA', conversaId: randomUUID(), criadoEm } as any })
  await claim(new Date(`${depois}T01:00:00.000Z`)) // 22:00 do dia 10 em Belém
  await claim(new Date(`${dia}T02:59:00.000Z`)) // 23:59 do dia 9 em Belém
  const robo = async (d: string) => ((await calcular('falhas_automacao', { usuarioId: u.id, papel: 'DONO' }, { inicio: d, fim: d })).detalhe as any).robo
  // Com o corte em UTC daria [0, 1, 1]: a das 23:59 cairia no dia 10 e a das 22:00 no dia 11.
  assert.deepEqual([await robo('2026-12-09'), await robo(dia), await robo(depois)], [1, 1, 0])
})
