// Etapa 6 (25/12): sistemas nervosos do cérebro — guardar, aprender, ensinar os agentes, buscar, melhorar e
// retroalimentar. Puro + banco. Loja nova com leads em datas escolhidas para o efeito medido aos 30 dias; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { licaoDoCalculo } from '../src/lib/cerebroLicoes'
import { pontos } from '../src/lib/cerebroNervos'
import { montarPauta, lerPesquisa } from '../src/lib/cerebroPesquisa'
import { decidirAfirmacao, podeVerAfirmacao, sincronizarConta } from '../src/lib/cerebroMemoria'
import type { Calculo } from '../src/lib/cerebroCompensou'

const CHAVE = 'chave-teste-nervos-0123456789abcdef'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000

const calc = (resultado: Calculo['resultado']): Calculo => ({
  metrica: 'leads_novos', nome: 'Leads novos', unidade: 'QTD', melhor: 'MAIOR', antes: null, depois: null, variacao: -75, resultado, agentePodeReverter: resultado === 'PIOROU',
  explicacao: 'Não compensou, piorou: Leads novos: 20 nos 30 dias antes × 5 nos 30 dias depois (-75%, maior é melhor). O agente pode reverter.', calculadoEm: new Date().toISOString(),
})

test('a lição sai do número: o que funcionou, o que piorou, o que não repetir; e o estudo sem resposta vira lacuna', () => {
  const aplicada = licaoDoCalculo('Regra X', calc('PIOROU'), null)!
  assert.equal(aplicada.chave, 'piorou-aplicada')
  assert.match(aplicada.enunciado, /^Atenção: “Regra X” piorou leads novos em 30 dias e segue aplicada/)
  assert.match(aplicada.enunciado, /20 nos 30 dias antes × 5 nos 30 dias depois/)
  assert.ok(!aplicada.enunciado.includes('O agente pode reverter.'), 'o número entra sem a frase do cálculo')
  const revertida = licaoDoCalculo('Regra X', calc('PIOROU'), { por: 'Ultron', motivo: 'piorou' })!
  assert.equal(revertida.chave, 'nao-repetir'); assert.match(revertida.enunciado, /^Não repetir: “Regra X” piorou leads novos e foi revertida por Ultron/)
  assert.equal(licaoDoCalculo('Regra X', { ...calc('COMPENSOU'), explicacao: 'Compensou: Leads novos: 5 × 20 (+300%). O agente não reverte; só o João.' }, null)!.chave, 'funcionou')
  assert.equal(licaoDoCalculo('Regra X', calc('SEM_NUMERO'), null), null, 'sem número não ensina nada')
  assert.equal(licaoDoCalculo('Regra X', calc('CEDO'), null), null)
  assert.equal(pontos(['leads', 'novos'], { enunciado: 'Leads novos caíram', explicacao: 'leads', palavrasChave: ['novos'] }), 2 + 1 + 2 + 1)
  const pauta = montarPauta({ naoSei: [], erradas: [], buscasVazias: [], estudosSemResposta: [{ termo: 'garantia estendida de motor', vezes: 2 }] })
  assert.equal(pauta.length, 1); assert.deepEqual(pauta[0].origens, ['estudo de agente sem resposta']); assert.equal(pauta[0].peso, 4)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
const ids: Record<string, string> = {}
before(async () => {
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Nervos', email: `nervos-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  // A melhoria entra há 35 dias: 30 dias antes dela (−65 a −36) com 20 leads e os 30 dias depois (−35 a −6) com 5.
  const em = (dias: number, n: number, nome: string) => prisma.lead.createMany({ data: Array.from({ length: n }, (_, i) => ({ usuarioId: u.id, nomeCliente: `${nome} ${i}`, etapa: 'LEAD', criadoEm: new Date(Date.now() - dias * DIA) })) })
  await em(50, 20, 'Antes'); await em(20, 5, 'Depois')
  await sincronizarConta(u.id)
  const carta = await prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: u.id, origemId: 'carta-dep-crm' } })
  await decidirAfirmacao(u.id, 'DONO', 'Dono', carta.id, 'APROVAR')
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = (vendedorId: string | null) => signProLaboreToken(vendedorId ? { sub: loja.id, email: 'x@teste.local', nome: 'Teste', papel: 'VENDEDOR', vendedorId } : { sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
async function pessoa(metodo: string, rota: string, vendedorId: string | null) {
  const r = await fetch(`${base}/pro-labore${rota}`, { method: metodo, headers: { Authorization: `Bearer ${token(vendedorId)}` } })
  return { status: r.status, corpo: await r.json() as any }
}
async function agente(metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico${rota}`, { method: metodo, headers: { 'x-fila-chave': CHAVE, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}
const PACOTE = {
  proposta: 'A etapa da jornada está correta como está no sistema hoje.',
  prova: 'Conferido contra etapasJornada.ts e a decisão do dono registrada na jornada.',
  teste: 'Teste test:operacao confere a jornada inteira contra o código.',
  reversao: 'Reverter volta a ficha para RECEBIDA com versão; nada é apagado.',
  norte: 'carta-dep-crm',
  comoServe: 'A jornada certa é o que deixa o CRM sem lead parado e com perda com motivo.',
}
const ficha = async (origemId: string) => (await prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: loja.id, origemId } })).id
async function aplicado(origemId: string, diasAtras: number, extra: Record<string, unknown> = {}) {
  const p = await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: await ficha(origemId), ...PACOTE, metricaEfeito: 'leads_novos', ...extra })
  assert.equal(p.status, 201, JSON.stringify(p.corpo))
  const s = await agente('POST', `/consensos/${p.corpo.id}/posicao`, { agente: 'ULTRON', posicao: 'CONCORDA', motivo: 'Conferi a prova e o teste.' })
  assert.equal(s.corpo.estado, 'APLICADO')
  await prisma.cerebroConsenso.update({ where: { id: p.corpo.id }, data: { aplicadoEm: new Date(Date.now() - diasAtras * DIA) } })
  return p.corpo
}
const licoes = () => prisma.cerebroAfirmacao.findMany({ where: { usuarioId: loja.id, origemTabela: 'cerebro_licoes' } })

test('retroalimentar e aprender: aos 30 dias o cérebro mede sozinho, guarda o cálculo e a lição entra esperando o OK', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const A = await aplicado('jornada-etapa-mql', 35); ids.A = A.id
  const B = await aplicado('jornada-etapa-sql', 5); ids.B = B.id
  await sincronizarConta(loja.id)
  const a = await prisma.cerebroConsenso.findUniqueOrThrow({ where: { id: A.id } })
  const calcA = a.calculoEfeito as unknown as Calculo
  assert.ok(a.efeitoMedidoEm, 'medido aos 30 dias')
  assert.equal(calcA.resultado, 'PIOROU'); assert.equal(calcA.antes!.valor, 20); assert.equal(calcA.depois!.valor, 5)
  assert.equal((await prisma.cerebroConsenso.findUniqueOrThrow({ where: { id: B.id } })).efeitoMedidoEm, null, '5 dias: ainda não mede')
  const [l] = await licoes()
  assert.ok(l, 'a lição nasceu'); assert.equal(l.estado, 'RECEBIDA'); assert.equal(l.origemId, `licao-consenso-${A.id}`)
  assert.match(l.enunciado, /piorou leads novos em 30 dias e segue aplicada/)
  assert.ok(l.palavrasChave.includes('piorou-aplicada'))
  assert.equal(podeVerAfirmacao('VENDEDOR', 'x', l), false, 'lição é do dono')
  // A sincronia de novo não mede de novo nem cria outra versão (o número ficou parado).
  const antes = l.versao
  await sincronizarConta(loja.id)
  assert.equal((await licoes()).length, 1); assert.equal((await licoes())[0].versao, antes)
  // O relatório pelo Ultron mostra o efeito medido.
  const rasc = await agente('GET', `/relatorios/rascunho?usuarioId=${loja.id}`)
  assert.ok(rasc.corpo.rascunho.itens.some((i: any) => i.tipo === 'EFEITO_MEDIDO' && /piorou/.test(i.detalhe)), JSON.stringify(rasc.corpo))
})

test('ensinar e buscar: o agente estuda antes de agir, recebe só o que é verdade e o tema sem resposta vira lacuna', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  // Ainda não aprovada: a lição não é ensinada.
  const cedo = await agente('POST', '/cerebro/ensinar', { agente: 'CLAUDE', usuarioId: loja.id, tema: 'piorou leads novos' })
  assert.equal(cedo.status, 200); assert.equal(cedo.corpo.naoRepetir.length, 0, 'sem o OK do João, não ensina')
  const [l] = await licoes()
  await decidirAfirmacao(loja.id, 'DONO', 'Dono', l.id, 'APROVAR')
  const e = await agente('POST', '/cerebro/ensinar', { agente: 'CLAUDE', usuarioId: loja.id, tema: 'piorou leads novos', departamento: 'carta-dep-crm' })
  assert.equal(e.status, 200, JSON.stringify(e.corpo))
  assert.equal(e.corpo.cobertura, true); assert.equal(e.corpo.naoRepetir[0].id, l.id, 'o que não repetir vem do resultado real')
  assert.equal(e.corpo.norte.chave, 'carta-dep-crm'); assert.match(e.corpo.proximoPasso, /consultaId=/)
  ids.estudoClaude = e.corpo.consultaId
  const vazio = await agente('POST', '/cerebro/ensinar', { agente: 'ULTRON', usuarioId: loja.id, tema: 'xilofone quântico na garagem' })
  assert.equal(vazio.corpo.cobertura, false); assert.match(vazio.corpo.proximoPasso, /pauta da pesquisa/)
  ids.estudoUltron = vazio.corpo.consultaId
  const pauta = (await lerPesquisa(loja.id, 'DONO')).pauta
  assert.ok(pauta.some(p => p.termo === 'xilofone quântico na garagem' && p.origens.includes('estudo de agente sem resposta')), JSON.stringify(pauta))
  // Dado sensível não entra no estudo.
  const cpf = await agente('POST', '/cerebro/ensinar', { agente: 'ULTRON', usuarioId: loja.id, tema: 'cliente 123.456.789-09 entrada R$ 5.000' })
  assert.ok(!/123\.456|5\.000/.test(cpf.corpo.tema), cpf.corpo.tema)
  assert.equal((await agente('POST', '/cerebro/ensinar', { agente: 'CLAUDE', usuarioId: loja.id, tema: 'x' })).status, 400)
  assert.equal((await agente('POST', '/cerebro/ensinar', { agente: 'CLAUDE', usuarioId: loja.id, tema: 'leads', departamento: 'carta-ramo-x' })).status, 400)
  assert.equal((await agente('POST', '/cerebro/ensinar', { agente: 'CLAUDE', usuarioId: 'nao-existe', tema: 'leads' })).status, 404)
})

test('melhorar: a proposta cita o próprio estudo; a reversão com cálculo volta como "não repetir"; o pulso mostra o ciclo', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const outra = await ficha('jornada-etapa-visita')
  const doOutro = await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: outra, ...PACOTE, consultaId: ids.estudoUltron })
  assert.equal(doOutro.status, 409); assert.match(doOutro.corpo.error, /outro agente/)
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: outra, ...PACOTE, consultaId: 'nao-existe' })).status, 400)
  await prisma.cerebroConsultaAgente.update({ where: { id: ids.estudoClaude }, data: { criadoEm: new Date(Date.now() - 20 * DIA) } })
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: outra, ...PACOTE, consultaId: ids.estudoClaude })).status, 409, 'estudo velho')
  await prisma.cerebroConsultaAgente.update({ where: { id: ids.estudoClaude }, data: { criadoEm: new Date() } })
  const C = await aplicado('jornada-etapa-visita', 1, { consultaId: ids.estudoClaude })
  assert.equal((await prisma.cerebroConsenso.findUniqueOrThrow({ where: { id: C.id } })).consultaId, ids.estudoClaude)
  // O efeito medido disse que piorou: o agente reverte com o cálculo, e a lição vira "não repetir" (volta ao OK do João).
  const rev = await agente('POST', `/consensos/${ids.A}/reverter`, { agente: 'ULTRON', motivo: 'O cérebro mediu: piorou leads novos.', metrica: 'leads_novos' })
  assert.equal(rev.status, 200, JSON.stringify(rev.corpo))
  await sincronizarConta(loja.id)
  const [l] = await licoes()
  assert.match(l.enunciado, /^Não repetir: “.+” piorou leads novos e foi revertida por Ultron/); assert.equal(l.estado, 'RECEBIDA')
  // O pulso (só o dono).
  assert.equal((await pessoa('GET', '/cerebro/nervos', loja.ana)).status, 403)
  const p = await pessoa('GET', '/cerebro/nervos', null)
  assert.equal(p.status, 200)
  const n = Object.fromEntries(p.corpo.nervos.map((x: any) => [x.chave, x]))
  assert.deepEqual(Object.keys(n), ['GUARDAR', 'APRENDER', 'ENSINAR', 'BUSCAR', 'MELHORAR', 'RETROALIMENTAR'])
  const num = (k: string, rot: string) => n[k].numeros.find((x: any) => x.rotulo === rot)?.valor
  assert.equal(num('ENSINAR', 'estudos em 30 dias'), 4); assert.equal(num('ENSINAR', 'Ultron'), 2); assert.equal(num('ENSINAR', 'Claude'), 2)
  assert.equal(num('BUSCAR', 'estudos sem resposta'), await prisma.cerebroConsultaAgente.count({ where: { usuarioId: loja.id, cobertura: false } }))
  assert.ok(num('BUSCAR', 'estudos sem resposta') >= 2)
  assert.equal(num('RETROALIMENTAR', 'efeitos medidos'), 1); assert.equal(num('RETROALIMENTAR', 'piorou'), 1); assert.equal(num('RETROALIMENTAR', 'esperando medir'), 2)
  assert.equal(num('MELHORAR', 'aplicadas em 30 dias'), 2, 'a de 35 dias fica fora da janela')
  assert.equal(num('MELHORAR', 'com estudo antes'), '50%', '1 das 2 aplicadas no mês tinha estudo')
  assert.equal(num('APRENDER', 'lições'), 1)
  assert.equal(p.corpo.vivos, 6, JSON.stringify(p.corpo.nervos.map((x: any) => [x.chave, x.vivo])))
  assert.equal(p.corpo.ultimasConsultas.length, 4)
})
