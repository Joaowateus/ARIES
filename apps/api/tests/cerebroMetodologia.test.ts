// Segundo Cérebro · metodologia USE: ingestão como ficha esperando o João, estudo contra os números da loja e
// ramificações propostas. Puro + banco (DATABASE_URL; sem banco a parte de banco é pulada). Cria uma loja nova;
// nada é apagado, nenhuma mensagem sai.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { FICHAS_PADRAO } from '../src/lib/metricas'
import { FALTANDO_USE, MOTORES, PRINCIPIOS_USE, RAMIFICACOES, TODAS_FICHAS_METODOLOGIA } from '../src/lib/cerebroMetodologia'
import { aplicarOrdemGargalo, mesDe, motorDoAlerta } from '../src/lib/cerebroEstudoUse'
import { deMetodologia, sincronizarConta } from '../src/lib/cerebroMemoria'
import { FICHAS_EXTERNAS } from '../src/lib/cerebroExterno'
import app from '../src/app'

test('catálogo: nove motores, nove ramificações, cinco princípios, chaves únicas e o que falta declarado', () => {
  assert.equal(MOTORES.length, 9); assert.equal(RAMIFICACOES.length, 9); assert.equal(PRINCIPIOS_USE.length, 5)
  assert.deepEqual(MOTORES.map(m => m.nome), ['Inteligência', 'Estratégia', 'Economia', 'Ofertas', 'Aquisição', 'Comercial', 'Entrega', 'Retenção', 'Gestão'])
  const chaves = TODAS_FICHAS_METODOLOGIA.map(f => f.chave)
  assert.equal(new Set(chaves).size, chaves.length)
  assert.ok(FALTANDO_USE.some(f => /Seções 1 a 8/.test(f.item)), 'seções 1 a 8 seguem declaradas como faltando')
  // Toda métrica ligada a um motor existe no dicionário (nada inventado).
  const dicionario = new Set(FICHAS_PADRAO.map(f => f.chave))
  for (const m of MOTORES) for (const x of m.metricas) assert.ok(dicionario.has(x), `${m.chave}: ${x}`)
  // Nenhuma ficha traz valor em dinheiro.
  for (const f of TODAS_FICHAS_METODOLOGIA) assert.ok(!/R\$\s*\d/.test(f.enunciado + f.explicacao), f.chave)
})

test('ficha da metodologia nasce Recebida, escopo metodologia; texto do João é ensinamento, ramificação é hipótese', () => {
  const porChave = new Map(TODAS_FICHAS_METODOLOGIA.map(f => [f.chave, f]))
  const joao = deMetodologia(porChave.get('use-principio-indicador')!)
  assert.equal(joao.tipo, 'ENSINAMENTO'); assert.equal(joao.estado, 'RECEBIDA'); assert.equal(joao.escopo, 'METODOLOGIA'); assert.equal(joao.confianca, 0.3)
  assert.match(joao.autor ?? '', /João Mateus/)
  const bp = deMetodologia(porChave.get('bp-ordem-gargalo')!)
  assert.equal(bp.tipo, 'EXTERNO'); assert.equal(bp.confianca, 0.2); assert.match(bp.explicacao ?? '', /Blueprint Mestre v1/)
  const ramo = deMetodologia(porChave.get('ramo-m03-economia')!)
  assert.equal(ramo.tipo, 'HIPOTESE'); assert.equal(ramo.aprovadoPor, null)
  assert.match(ramo.enunciado, /Dinheiro/); assert.match(ramo.explicacao ?? '', /Contribuição por venda/)
})

test('ordem do gargalo: para no primeiro que não está OK; sem medida é declarado, não chutado', () => {
  const comDivergencia = aplicarOrdemGargalo({ divergencias: 2, alertas: [], inteligenciaRodou: true })
  assert.equal(comDivergencia.gargalo?.chave, 'dados'); assert.equal(comDivergencia.gargalo?.situacao, 'PROBLEMA')
  const limpo = aplicarOrdemGargalo({ divergencias: 0, alertas: [], inteligenciaRodou: false })
  assert.equal(limpo.respostas[0].situacao, 'OK')
  assert.equal(limpo.gargalo?.chave, 'dinheiro'); assert.equal(limpo.gargalo?.situacao, 'SEM_MEDIDA')
  assert.equal(limpo.primeiroProblema, null)
  assert.equal(limpo.respostas.find(r => r.chave === 'capacidade')?.situacao, 'SEM_MEDIDA')
  const fila = aplicarOrdemGargalo({ divergencias: 0, alertas: [{ chave: 'whats-esperando', severidade: 'ALTO', problema: 'Clientes esperando resposta no WhatsApp.' }, { chave: 'volume-leads', severidade: 'MONITORAMENTO', problema: 'x' }], inteligenciaRodou: true })
  assert.equal(fila.primeiroProblema?.chave, 'capacidade'); assert.match(fila.primeiroProblema?.evidencia ?? '', /WhatsApp/)
  assert.equal(fila.respostas.find(r => r.chave === 'demanda')?.situacao, 'OK', 'monitoramento não conta como problema')
})

test('alerta da Inteligência vai para o motor certo', () => {
  assert.equal(motorDoAlerta('conv-lead-qualificado'), 'm06-comercial')
  assert.equal(motorDoAlerta('abordagem:v1'), 'm06-comercial')
  assert.equal(motorDoAlerta('estoque-parado'), 'm04-ofertas')
  assert.equal(motorDoAlerta('custo-venda'), 'm03-economia')
  assert.equal(motorDoAlerta('cpl-acima'), 'm05-aquisicao')
  assert.equal(motorDoAlerta('apoio-v2'), 'm09-gestao')
  assert.equal(motorDoAlerta('desconhecido'), null)
})

// ---------- Com banco ----------
const CHAVE = `chave-servico-teste-${randomUUID()}`
let temBanco = false
let servidor: Server
let base = ''
const loja = { id: '', ana: '' }

before(async () => {
  process.env.FILA_PENSAMENTO_CHAVE = CHAVE
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Metodologia', email: `metodologia-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = (vendedorId: string | null) => signProLaboreToken(vendedorId ? { sub: loja.id, email: 'x@teste.local', nome: 'Teste', papel: 'VENDEDOR', vendedorId } : { sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
async function pessoa(metodo: string, rota: string, vendedorId: string | null, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore${rota}`, { method: metodo, headers: { Authorization: `Bearer ${token(vendedorId)}`, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}
async function agente(rota: string, corpo: unknown) {
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico${rota}`, { method: 'POST', headers: { 'x-fila-chave': CHAVE, 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  return { status: r.status, corpo: await r.json() as any }
}

test('ingestão: a sincronia põe a metodologia na memória esperando o João; a aprovação dele sobrevive à próxima sincronia', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  await sincronizarConta(loja.id)
  const linhas = await prisma.cerebroAfirmacao.findMany({ where: { usuarioId: loja.id, origemTabela: 'cerebro_metodologia_use' } })
  assert.equal(linhas.length, TODAS_FICHAS_METODOLOGIA.length)
  assert.ok(linhas.every(l => l.estado === 'RECEBIDA' && l.escopo === 'METODOLOGIA'))
  const ramo = linhas.find(l => l.origemId === 'ramo-m06-comercial')!
  assert.equal((await pessoa('POST', `/cerebro/memoria/${ramo.id}/decidir`, loja.ana, { decisao: 'APROVAR' })).status, 403, 'vendedor não aprova')
  const ok = await pessoa('POST', `/cerebro/memoria/${ramo.id}/decidir`, null, { decisao: 'APROVAR' })
  assert.equal(ok.status, 200); assert.equal(ok.corpo.estado, 'APROVADA')
  const r = await sincronizarConta(loja.id)
  assert.equal(r.criadas, 0)
  assert.equal((await prisma.cerebroAfirmacao.findUnique({ where: { id: ramo.id } }))!.estado, 'APROVADA')
  const busca = await pessoa('GET', '/cerebro/memoria?q=gargalo', null)
  assert.ok(busca.corpo.itens.some((i: any) => i.origemId === 'bp-ordem-gargalo' && i.podeAprovar === true))
})

test('cada conta recebe as fichas da pesquisa e da metodologia (a origem é única por conta)', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const outra = await prisma.proLaboreUsuario.create({ data: { nome: 'Outra Loja', email: `outra-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  await sincronizarConta(outra.id)
  for (const id of [loja.id, outra.id]) {
    assert.equal(await prisma.cerebroAfirmacao.count({ where: { usuarioId: id, origemTabela: 'cerebro_conhecimento_externo' } }), FICHAS_EXTERNAS.length)
    assert.equal(await prisma.cerebroAfirmacao.count({ where: { usuarioId: id, origemTabela: 'cerebro_metodologia_use' } }), TODAS_FICHAS_METODOLOGIA.length)
  }
  // A aprovação de uma conta não vaza para a outra.
  assert.equal((await prisma.cerebroAfirmacao.findFirst({ where: { usuarioId: outra.id, origemId: 'ramo-m06-comercial' } }))!.estado, 'RECEBIDA')
})

test('estudo: só o dono; motores com medidas e alertas reais, gargalo, oportunidades e o que falta', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await pessoa('GET', '/cerebro/metodologia', loja.ana)).status, 403)
  const mes = mesDe(new Date())
  await prisma.intelDiagnostico.create({ data: { usuarioId: loja.id, chave: 'whats-esperando', periodo: mes, departamento: 'COMERCIAL', severidade: 'ALTO', problema: 'Clientes esperando resposta no WhatsApp há mais de 2 horas.', dados: {} } })
  const r = await pessoa('GET', '/cerebro/metodologia', null)
  assert.equal(r.status, 200)
  const e = r.corpo
  assert.equal(e.motores.length, 9)
  const comercial = e.motores.find((m: any) => m.chave === 'm06-comercial')
  assert.equal(comercial.alertas.length, 1); assert.ok(comercial.medidas > 0)
  assert.equal(comercial.ramificacao.estado, 'APROVADA')
  assert.equal(e.ordem.primeiroProblema.chave, 'capacidade')
  assert.ok(e.oportunidades.some((o: any) => o.tipo === 'TESTE' && o.motor === 'm06-comercial'))
  assert.ok(e.oportunidades.some((o: any) => o.tipo === 'FERRAMENTA' && o.motor === 'm03-economia' && /Contribuição por venda/.test(o.texto)))
  assert.ok(e.oportunidades.some((o: any) => o.principio === 5))
  assert.ok(e.faltando.some((f: any) => /Seções 1 a 8/.test(f.item)))
  assert.equal(e.ramificacoes.aprovadas, 1)
})

test('estudo pela fila: pedido do dono vai protegido; a resposta conferida aparece comentada', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await pessoa('POST', '/cerebro/metodologia/pensar', loja.ana)).status, 403)
  const p = await pessoa('POST', '/cerebro/metodologia/pensar', null)
  assert.equal(p.status, 201); assert.equal(p.corpo.tipo, 'LEITURA'); assert.match(p.corpo.origem, /^cerebro:metodologia:/)
  const f = await prisma.filaPensamento.findUnique({ where: { id: p.corpo.id } })
  const json = JSON.stringify(f!.pacote)
  assert.ok(json.includes('Não invente') && json.includes('Comercial'), json.slice(0, 300))
  assert.ok(!/R\$\s*\d/.test(json))
  const aberto = await pessoa('GET', '/cerebro/metodologia', null)
  assert.equal(aberto.corpo.pedido.id, p.corpo.id); assert.equal(aberto.corpo.comentado, null)
  assert.equal((await agente(`/${f!.id}/responder`, { agente: 'ULTRON', resposta: 'Desconto de R$ 500 resolve.' })).status, 422)
  assert.equal((await agente(`/${f!.id}/responder`, { agente: 'ULTRON', resposta: 'O gargalo medido está na capacidade: clientes esperando no WhatsApp. Antes de comprar lead, testar resposta mais rápida.' })).status, 200)
  const depois = await pessoa('GET', '/cerebro/metodologia', null)
  assert.equal(depois.corpo.pedido, null); assert.match(depois.corpo.comentado.resposta, /capacidade/)
})
