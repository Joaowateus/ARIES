// Autonomia dos agentes em três faixas (Etapa 1, 25/12): livre, consenso Ultron + Claude com prova/teste/reversão
// (o João recebe o relatório) e só do João. Puro + banco (DATABASE_URL; sem banco a parte de banco é pulada).
// Cria uma loja nova; nada é apagado, nenhuma mensagem sai.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { ACOES_AGENTE, faixaDaAcao } from '../src/lib/autonomiaAgentes'
import { decidirAfirmacao, sincronizarConta } from '../src/lib/cerebroMemoria'

const CHAVE = 'chave-teste-autonomia-0123456789'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default

test('faixas: as três do João, livre por padrão só o que está no catálogo; o resto é do João', () => {
  for (const a of ['PESQUISAR', 'ORGANIZAR_FICHA', 'CRUZAR_NUMERO', 'TESTAR_MELHORIA_REVERSIVEL', 'RESPONDER_FILA', 'VIGIAR_ERRO']) assert.equal(faixaDaAcao(a), 'LIVRE', a)
  for (const a of ['TORNAR_VERDADE', 'ENTRAR_RAMIFICACAO']) assert.equal(faixaDaAcao(a), 'CONSENSO', a)
  for (const a of ['GASTAR_DINHEIRO', 'PRECO_CONDICAO_CLIENTE', 'APAGAR', 'FALAR_EM_NOME_DO_JOAO', 'DESEMPATE']) assert.equal(faixaDaAcao(a), 'JOAO', a)
  assert.equal(faixaDaAcao('mandar_whatsapp_pro_cliente'), 'JOAO', 'fora do catálogo fecha')
  assert.equal(faixaDaAcao(''), 'JOAO'); assert.equal(faixaDaAcao(null), 'JOAO')
  assert.equal(faixaDaAcao('pesquisar'), 'LIVRE')
  assert.equal(new Set(ACOES_AGENTE.map(a => a.chave)).size, ACOES_AGENTE.length)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Autonomia', email: `autonomia-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  await sincronizarConta(u.id)
  // Etapa 2: o norte precisa ser verdade. O dono aprova as cartas dos departamentos usados aqui.
  for (const k of ['carta-dep-crm', 'carta-dep-dinheiro', 'carta-dep-cerebro']) {
    const c = await prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: u.id, origemId: k } })
    await decidirAfirmacao(u.id, 'DONO', 'Dono', c.id, 'APROVAR')
  }
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = (vendedorId: string | null) => signProLaboreToken(vendedorId ? { sub: loja.id, email: 'x@teste.local', nome: 'Teste', papel: 'VENDEDOR', vendedorId } : { sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
async function pessoa(metodo: string, rota: string, vendedorId: string | null, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore${rota}`, { method: metodo, headers: { Authorization: `Bearer ${token(vendedorId)}`, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}
async function agente(metodo: string, rota: string, corpo?: unknown, chave: string | null = CHAVE) {
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico${rota}`, { method: metodo, headers: { ...(chave ? { 'x-fila-chave': chave } : {}), 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}
const ficha = (origemId: string) => prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: loja.id, origemId } })
const PACOTE = {
  proposta: 'A etapa MQL da jornada está correta como está no sistema hoje.',
  prova: 'Conferido contra etapasJornada.ts e a decisão do dono de 06/11 registrada na jornada.',
  teste: 'Teste test:operacao confere a jornada inteira contra o código.',
  reversao: 'Reverter volta a ficha para RECEBIDA com versão; nada é apagado.',
  norte: 'carta-dep-crm',
  comoServe: 'A jornada certa é o que deixa o CRM sem lead parado e com perda com motivo.',
}

test('servidor: sem chave fecha; faixa do João não entra por consenso; livre não precisa; prova, teste e reversão obrigatórios; sem R$', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('GET', '/autonomia', undefined, null)).status, 401)
  assert.equal((await agente('GET', '/autonomia', undefined, 'errada-errada-errada-errada-000')).status, 401)
  const fx = await agente('GET', '/autonomia?acao=apagar')
  assert.equal(fx.status, 200); assert.equal(fx.corpo.faixa, 'JOAO'); assert.equal(fx.corpo.faixas.length, 3)
  const f = await ficha('jornada-etapa-mql')
  for (const acao of ['GASTAR_DINHEIRO', 'APAGAR', 'PRECO_CONDICAO_CLIENTE', 'FALAR_EM_NOME_DO_JOAO', 'DESEMPATE', 'QUALQUER_OUTRA']) {
    assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao, afirmacaoId: f.id, ...PACOTE })).status, 403, acao)
  }
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'PESQUISAR', afirmacaoId: f.id, ...PACOTE })).status, 400)
  assert.equal((await agente('POST', '/consensos', { agente: 'GPT', acao: 'TORNAR_VERDADE', afirmacaoId: f.id, ...PACOTE })).status, 400)
  for (const falta of ['prova', 'teste', 'reversao'] as const) {
    assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: f.id, ...PACOTE, [falta]: '' })).status, 400, falta)
  }
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: f.id, ...PACOTE, prova: 'Ticket médio de R$ 12.000 confirma a etapa.' })).status, 400, 'P1')
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'ENTRAR_RAMIFICACAO', afirmacaoId: f.id, ...PACOTE })).status, 400, 'jornada não é ramificação')
  // Ficha que se aprova na origem não entra por consenso.
  const nota = await prisma.cerebroAfirmacao.create({ data: { usuarioId: loja.id, enunciado: 'Anotação de teste', tipo: 'FATO', estado: 'RECEBIDA', origemTabela: 'pro_labore_notas', origemId: randomUUID(), origemHash: 'x' } })
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: nota.id, ...PACOTE })).status, 409)
  assert.equal(await prisma.cerebroConsenso.count({ where: { usuarioId: loja.id } }), 0, 'nada foi criado')
})

test('consenso: Claude propõe, Ultron concorda → vira verdade com versão; sobrevive à sincronia; João recebe o relatório e pode reverter', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const f = await ficha('jornada-etapa-mql')
  const esperando = await agente('GET', '/fichas-esperando?origem=cerebro_operacao&limite=100')
  assert.equal((await agente('GET', '/fichas-esperando?origem=pro_labore_notas')).status, 400, 'só origens que entram por consenso')
  assert.equal(esperando.status, 200); assert.ok(esperando.corpo.itens.every((i: any) => ['RECEBIDA', 'INVESTIGADA'].includes(i.estado)))
  const p = await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: f.id, ...PACOTE })
  assert.equal(p.status, 201); assert.equal(p.corpo.estado, 'ABERTO'); assert.deepEqual(p.corpo.faltaPosicaoDe, ['ULTRON']); assert.equal(p.corpo.usuarioId, undefined)
  assert.equal((await agente('POST', '/consensos', { agente: 'ULTRON', acao: 'TORNAR_VERDADE', afirmacaoId: f.id, ...PACOTE })).status, 409, 'um consenso por ficha')
  assert.equal((await agente('POST', `/consensos/${p.corpo.id}/posicao`, { agente: 'CLAUDE', posicao: 'CONCORDA', motivo: 'Eu mesmo propus esta ficha.' })).status, 409, 'quem propôs não vota duas vezes')
  assert.ok((await agente('GET', '/consensos')).corpo.itens.some((i: any) => i.id === p.corpo.id && i.ficha?.id === f.id))
  assert.equal((await ficha('jornada-etapa-mql')).estado, 'RECEBIDA', 'um agente só não muda nada')
  const ok = await agente('POST', `/consensos/${p.corpo.id}/posicao`, { agente: 'ULTRON', posicao: 'CONCORDA', motivo: 'Conferi a etapa MQL no código e na decisão de 06/11.' })
  assert.equal(ok.status, 200); assert.equal(ok.corpo.estado, 'APLICADO'); assert.equal(ok.corpo.decididoPor, 'CONSENSO')
  const depois = await ficha('jornada-etapa-mql')
  assert.equal(depois.estado, 'APROVADA'); assert.equal(depois.aprovadoPor, 'Consenso Ultron + Claude'); assert.equal(depois.versao, f.versao + 1)
  const v = await prisma.cerebroAfirmacaoVersao.findFirstOrThrow({ where: { afirmacaoId: f.id, versao: depois.versao } })
  assert.match(v.motivo ?? '', /Consenso Ultron \+ Claude/); assert.match(v.motivo ?? '', new RegExp(p.corpo.id))
  await sincronizarConta(loja.id)
  assert.equal((await ficha('jornada-etapa-mql')).estado, 'APROVADA', 'sobrevive à sincronia')
  // Relatório: só o dono.
  assert.equal((await pessoa('GET', '/cerebro/autonomia', loja.ana)).status, 403)
  const rel = await pessoa('GET', '/cerebro/autonomia', null)
  assert.equal(rel.status, 200); assert.equal(rel.corpo.resumo.aplicados, 1); assert.equal(rel.corpo.resumo.naoLidos, 1)
  assert.equal(rel.corpo.faixas.find((x: any) => x.faixa === 'JOAO').acoes.length, 5)
  assert.equal(rel.corpo.itens[0].ficha.enunciado, depois.enunciado)
  // O João reverte (motivo obrigatório): volta exatamente ao estado anterior, com versão.
  assert.equal((await pessoa('POST', `/cerebro/autonomia/${p.corpo.id}/reverter`, loja.ana, { motivo: 'Vendedor tentando reverter.' })).status, 403)
  assert.equal((await pessoa('POST', `/cerebro/autonomia/${p.corpo.id}/reverter`, null, {})).status, 400)
  const rv = await pessoa('POST', `/cerebro/autonomia/${p.corpo.id}/reverter`, null, { motivo: 'Quero rever a etapa MQL com a equipe antes.' })
  assert.equal(rv.status, 200); assert.equal(rv.corpo.estado, 'REVERTIDO')
  const volta = await ficha('jornada-etapa-mql')
  assert.equal(volta.estado, 'RECEBIDA'); assert.equal(volta.aprovadoPor, null); assert.equal(volta.versao, depois.versao + 1)
  assert.equal((await pessoa('POST', `/cerebro/autonomia/${p.corpo.id}/reverter`, null, { motivo: 'Segunda reversão do mesmo.' })).status, 409)
  // Depois de revertida, a ficha pode entrar em consenso de novo.
  assert.equal((await agente('POST', '/consensos', { agente: 'ULTRON', acao: 'TORNAR_VERDADE', afirmacaoId: f.id, ...PACOTE })).status, 201)
})

test('divergência: teto de 2 rodadas, trava e a palavra final é do João; quem propôs pode retirar', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const ramo = await prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: loja.id, origemTabela: 'cerebro_metodologia_use', origemId: { startsWith: 'ramo-' } } })
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: ramo.id, ...PACOTE })).status, 400, 'ramificação entra com ENTRAR_RAMIFICACAO')
  const p = await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'ENTRAR_RAMIFICACAO', afirmacaoId: ramo.id, ...PACOTE, norte: 'carta-dep-cerebro' })
  assert.equal(p.status, 201)
  const r1 = await agente('POST', `/consensos/${p.corpo.id}/posicao`, { agente: 'ULTRON', posicao: 'DIVERGE', motivo: 'Sem número da loja que sustente o agente.' })
  assert.equal(r1.corpo.estado, 'ABERTO'); assert.equal(r1.corpo.rodadas, 2); assert.deepEqual(r1.corpo.faltaPosicaoDe, ['CLAUDE'])
  assert.equal((await agente('POST', `/consensos/${p.corpo.id}/posicao`, { agente: 'ULTRON', posicao: 'CONCORDA', motivo: 'Mudei de ideia sozinho.' })).status, 409)
  const r2 = await agente('POST', `/consensos/${p.corpo.id}/posicao`, { agente: 'CLAUDE', posicao: 'CONCORDA', motivo: 'Trago o número do funil como prova nova.', prova: 'Funil do mês: conversão de lead para MQL medida na tela Funil.' })
  assert.equal(r2.corpo.estado, 'ABERTO'); assert.deepEqual(r2.corpo.faltaPosicaoDe, ['ULTRON']); assert.match(r2.corpo.prova, /Funil do mês/)
  const r3 = await agente('POST', `/consensos/${p.corpo.id}/posicao`, { agente: 'ULTRON', posicao: 'DIVERGE', motivo: 'Ainda sem teste do agente na loja.' })
  assert.equal(r3.corpo.estado, 'DIVERGENTE')
  assert.equal((await prisma.cerebroAfirmacao.findUniqueOrThrow({ where: { id: ramo.id } })).estado, 'RECEBIDA', 'divergência não muda a ficha')
  assert.equal((await agente('POST', `/consensos/${p.corpo.id}/posicao`, { agente: 'CLAUDE', posicao: 'CONCORDA', motivo: 'Tentando passar por cima.' })).status, 409)
  assert.equal((await pessoa('POST', `/cerebro/autonomia/${p.corpo.id}/desempatar`, loja.ana, { decisao: 'APROVAR' })).status, 403)
  const d = await pessoa('POST', `/cerebro/autonomia/${p.corpo.id}/desempatar`, null, { decisao: 'APROVAR', motivo: 'Pode entrar no nível 1.' })
  assert.equal(d.status, 200); assert.equal(d.corpo.estado, 'APLICADO'); assert.equal(d.corpo.decididoPor, 'JOAO')
  const ramoDepois = await prisma.cerebroAfirmacao.findUniqueOrThrow({ where: { id: ramo.id } })
  assert.equal(ramoDepois.estado, 'APROVADA'); assert.match(ramoDepois.aprovadoPor ?? '', /desempate/)
  // Etapa 5: o agente só reverte com cálculo. Sem métrica: 400. Logo depois de aplicar é cedo para calcular: 409, só o João.
  assert.equal((await agente('POST', `/consensos/${p.corpo.id}/reverter`, { agente: 'ULTRON', motivo: 'Teste do agente falhou na primeira semana.' })).status, 400)
  const cedo = await agente('POST', `/consensos/${p.corpo.id}/reverter`, { agente: 'ULTRON', motivo: 'Teste do agente falhou na primeira semana.', metrica: 'leads_novos' })
  assert.equal(cedo.status, 409); assert.match(cedo.corpo.error, /Cedo para calcular/)
  const rv = await pessoa('POST', `/cerebro/autonomia/${p.corpo.id}/reverter`, null, { motivo: 'O nível 1 volta para revisão com a equipe.', metrica: 'leads_novos' })
  assert.equal(rv.status, 200); assert.equal(rv.corpo.revertidoPor, 'João'); assert.equal(rv.corpo.calculoReversao.resultado, 'CEDO', 'o cálculo fica registrado junto')
  assert.equal((await prisma.cerebroAfirmacao.findUniqueOrThrow({ where: { id: ramo.id } })).estado, 'RECEBIDA')
  // Quem propôs aceita a objeção: retira, nada muda.
  const outro = await prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: loja.id, origemId: 'credito-bancos' } })
  const q = await agente('POST', '/consensos', { agente: 'ULTRON', acao: 'TORNAR_VERDADE', afirmacaoId: outro.id, ...PACOTE, norte: 'carta-dep-dinheiro' })
  await agente('POST', `/consensos/${q.corpo.id}/posicao`, { agente: 'CLAUDE', posicao: 'DIVERGE', motivo: 'Faltam os bancos que a loja usa de fato.' })
  const ret = await agente('POST', `/consensos/${q.corpo.id}/posicao`, { agente: 'ULTRON', posicao: 'DIVERGE', motivo: 'Aceito, retiro a proposta.' })
  assert.equal(ret.corpo.estado, 'REJEITADO')
  assert.equal((await prisma.cerebroAfirmacao.findUniqueOrThrow({ where: { id: outro.id } })).estado, 'RECEBIDA')
  // Relatório e leitura.
  const rel = await pessoa('GET', '/cerebro/autonomia', null)
  assert.equal(rel.corpo.resumo.revertidos, 2); assert.equal(rel.corpo.resumo.rejeitados, 1); assert.ok(rel.corpo.resumo.naoLidos >= 1)
  const lido = await pessoa('POST', '/cerebro/autonomia/lido', null)
  assert.equal(lido.status, 200)
  assert.equal((await pessoa('GET', '/cerebro/autonomia', null)).corpo.resumo.naoLidos, 0)
})
