// Cartas (Etapa 2, 25/12): missão, visão, valores e objetivo de cada departamento, ramificação e agente no cérebro,
// e o norte obrigatório: toda melhoria cita a carta que serve e só entra se a carta for verdade.
// Puro + banco (DATABASE_URL; sem banco a parte de banco é pulada). Cria uma loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { DEPARTAMENTOS, MOTORES } from '../src/lib/cerebroMetodologia'
import { FICHAS_AGENTES } from '../src/lib/cerebroNucleo'
import { FICHAS_NUCLEO_01 } from '../src/lib/cerebroNucleo01'
import { FICHAS_NUCLEO_02 } from '../src/lib/cerebroNucleo02'
import { FICHAS_NUCLEO_04 } from '../src/lib/cerebroNucleo04'
import { FICHAS_NUCLEO_05 } from '../src/lib/cerebroNucleo05'
import { DEPARTAMENTOS_NOVOS, VALORES_COMUNS, cartas, norteSugerido, textoCarta } from '../src/lib/cerebroCartas'
import { deCarta, sincronizarConta } from '../src/lib/cerebroMemoria'

const CHAVE = 'chave-teste-cartas-0123456789abcd'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default

const AGENTES_NUCLEOS = [...FICHAS_AGENTES, ...FICHAS_NUCLEO_01, ...FICHAS_NUCLEO_02, ...FICHAS_NUCLEO_04, ...FICHAS_NUCLEO_05]

test('catálogo: uma carta por departamento, ramificação e agente (mais Ultron e Claude); norte acima sempre um departamento; sem R$', () => {
  const cs = cartas()
  assert.equal(cs.length, DEPARTAMENTOS.length + DEPARTAMENTOS_NOVOS.length + MOTORES.length + AGENTES_NUCLEOS.length + 10)
  assert.equal(new Set(cs.map(c => c.chave)).size, cs.length)
  for (const d of DEPARTAMENTOS) assert.ok(cs.some(c => c.chave === `carta-dep-${d.chave.toLowerCase()}` && c.acima === null), d.chave)
  for (const m of MOTORES) assert.ok(cs.some(c => c.chave === `carta-ramo-${m.chave}`), m.chave)
  for (const a of AGENTES_NUCLEOS) assert.ok(cs.some(c => c.chave === `carta-agente-${a.chave}`), a.chave)
  assert.ok(cs.some(c => c.chave === 'carta-agente-ultron') && cs.some(c => c.chave === 'carta-agente-claude'))
  for (const c of cs) {
    for (const k of ['missao', 'visao', 'objetivo', 'medidoPor'] as const) assert.ok(c[k].trim().length >= 10, `${c.chave}.${k}`)
    assert.ok(c.valores.length >= 1, c.chave)
    if (c.tipo !== 'DEPARTAMENTO') { const acima = cs.find(x => x.chave === c.acima); assert.equal(acima?.tipo, 'DEPARTAMENTO', c.chave) }
    const t = textoCarta(c)
    assert.ok(!/R\$\s*\d/.test(t.enunciado + t.explicacao), c.chave)
    for (const r of ['Missão:', 'Visão:', 'Valores:', 'Objetivo:', 'Medido por:', 'Norte acima:']) assert.ok(t.explicacao.includes(r), `${c.chave} ${r}`)
    assert.ok(t.explicacao.includes(VALORES_COMUNS[1]), 'valores comuns em toda carta')
  }
  const d = deCarta(cs.find(c => c.chave === 'carta-dep-crm')!)
  assert.equal(d.estado, 'RECEBIDA'); assert.equal(d.fonte, 'CARTAS'); assert.equal(d.visibilidade, 'EQUIPE')
  // Norte sugerido
  assert.equal(norteSugerido('cerebro_operacao', 'jornada-etapa-mql'), 'carta-dep-crm')
  assert.equal(norteSugerido('cerebro_operacao', 'atendimento-regra-1'), 'carta-dep-comercial')
  assert.equal(norteSugerido('cerebro_operacao', 'credito-bancos'), 'carta-dep-dinheiro')
  assert.equal(norteSugerido('cerebro_metodologia_use', 'ramo-m05-aquisicao'), 'carta-dep-demanda')
  assert.equal(norteSugerido('cerebro_cartas', 'carta-agente-assistente-comercial'), 'carta-dep-comercial')
  assert.equal(norteSugerido('cerebro_cartas', 'carta-dep-crm'), null)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '' }
before(async () => {
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  loja.id = (await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Cartas', email: `cartas-${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  await sincronizarConta(loja.id)
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = () => signProLaboreToken({ sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
async function pessoa(metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore${rota}`, { method: metodo, headers: { Authorization: `Bearer ${token()}`, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}
async function agente(metodo: string, rota: string, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico${rota}`, { method: metodo, headers: { 'x-fila-chave': CHAVE, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as any }
}
const ficha = (origemId: string) => prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: loja.id, origemId } })
const BASE = { prova: 'Conferido contra as fichas dos núcleos e os departamentos aprovados em 22/12.', teste: 'test:cartas confere a carta contra o catálogo.', reversao: 'Reverter volta a carta para RECEBIDA com versão.', proposta: 'A carta está de acordo com o que o sistema já faz hoje.' }
const sim = (id: string, quem: 'ULTRON' | 'CLAUDE') => agente('POST', `/consensos/${id}/posicao`, { agente: quem, posicao: 'CONCORDA', motivo: 'Conferi contra o catálogo e as regras do João.' })

test('cartas entram esperando, aparecem no centro como "Cartas: o norte" e os agentes leem o catálogo', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const linhas = await prisma.cerebroAfirmacao.findMany({ where: { usuarioId: loja.id, origemTabela: 'cerebro_cartas' } })
  assert.equal(linhas.length, cartas().length); assert.ok(linhas.every(l => l.estado === 'RECEBIDA'))
  const c = await pessoa('GET', '/cerebro/conhecimento')
  const g = c.corpo.grupos.find((x: any) => x.chave === 'fonte:cerebro_cartas')
  assert.equal(g.total, cartas().length); assert.ok(g.itens.every((i: any) => i.podeAprovar)); assert.ok(g.itens.every((i: any) => !i.explicacaoCortada))
  const cat = await agente('GET', '/cartas'); assert.equal(cat.status, 200); assert.equal(cat.corpo.itens.length, cartas().length)
  const esp = await agente('GET', '/fichas-esperando?origem=cerebro_operacao&limite=3')
  assert.ok(esp.corpo.itens.every((i: any) => typeof i.norteSugerido === 'string' && i.norteSugerido.startsWith('carta-dep-')))
  assert.equal((await sincronizarConta(loja.id)).criadas, 0, 'sincronia não duplica')
})

test('norte obrigatório: sem norte, norte que não é carta e carta que ainda não é verdade não entram; hierarquia de cima para baixo', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const regra = await ficha('atendimento-regra-2')
  const sem = await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: regra.id, ...BASE })
  assert.equal(sem.status, 400); assert.match(sem.corpo.error, /carta-dep-comercial/, 'sugere o norte')
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: regra.id, ...BASE, norte: 'jornada-etapa-mql', comoServe: 'Serve porque sim, conferido.' })).status, 400)
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: regra.id, ...BASE, norte: 'carta-dep-comercial' })).status, 400, 'como serve é obrigatório')
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: regra.id, ...BASE, norte: 'carta-dep-comercial', comoServe: 'O compromisso do cliente é o atendimento padrão da carta do Comercial.' })).status, 409, 'carta ainda não é verdade')
  // Carta de agente antes da do departamento: trava.
  const agenteCarta = await ficha('carta-agente-assistente-comercial')
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: agenteCarta.id, ...BASE })).status, 409)
  // Departamento é o topo: entra por consenso sem norte acima.
  const dep = await ficha('carta-dep-comercial')
  const pd = await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: dep.id, ...BASE })
  assert.equal(pd.status, 201); assert.equal(pd.corpo.norte, null)
  assert.equal((await sim(pd.corpo.id, 'ULTRON')).corpo.estado, 'APLICADO')
  // Agora a carta do agente entra, com o norte automático (a de cima).
  const pa = await agente('POST', '/consensos', { agente: 'ULTRON', acao: 'TORNAR_VERDADE', afirmacaoId: agenteCarta.id, ...BASE })
  assert.equal(pa.status, 201); assert.equal(pa.corpo.norte, 'carta-dep-comercial'); assert.equal(pa.corpo.norteNome, 'Departamento 05 · Comercial e Vendas')
  assert.equal((await sim(pa.corpo.id, 'CLAUDE')).corpo.estado, 'APLICADO')
  // E a melhoria comum entra servindo a carta.
  const pr = await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: regra.id, ...BASE, norte: 'carta-dep-comercial', comoServe: 'O compromisso do cliente é o atendimento padrão da carta do Comercial.' })
  assert.equal(pr.status, 201)
  const ok = await sim(pr.corpo.id, 'ULTRON')
  assert.equal(ok.corpo.estado, 'APLICADO')
  const v = await prisma.cerebroAfirmacaoVersao.findFirstOrThrow({ where: { afirmacaoId: regra.id }, orderBy: { versao: 'desc' } })
  assert.match(v.motivo ?? '', /servindo carta-dep-comercial/)
  const rel = await pessoa('GET', '/cerebro/autonomia')
  assert.ok(rel.corpo.itens.some((i: any) => i.id === pr.corpo.id && i.norteNome === 'Departamento 05 · Comercial e Vendas' && /atendimento padrão/.test(i.comoServe)))
})

test('se o norte deixa de ser verdade no meio da conversa, a melhoria não entra (o João ainda pode desempatar)', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const dep = await ficha('carta-dep-oferta')
  const pd = await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: dep.id, ...BASE })
  await sim(pd.corpo.id, 'ULTRON')
  const ramo = await prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: loja.id, origemId: { startsWith: 'ramo-m04' } } })
  const p = await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'ENTRAR_RAMIFICACAO', afirmacaoId: ramo.id, ...BASE, norte: 'carta-dep-oferta', comoServe: 'A ramificação de ofertas responde ao aceite por oferta da carta.' })
  assert.equal(p.status, 201)
  // Etapa 5: logo depois de aplicar, só o João reverte (o agente não tem cálculo ainda).
  assert.equal((await pessoa('POST', `/cerebro/autonomia/${pd.corpo.id}/reverter`, { motivo: 'A carta da Oferta precisa de revisão com o João.' })).status, 200)
  const r = await sim(p.corpo.id, 'ULTRON')
  assert.equal(r.status, 409); assert.match(r.corpo.error, /ainda não é verdade/)
  assert.equal((await prisma.cerebroConsenso.findUniqueOrThrow({ where: { id: p.corpo.id } })).estado, 'ABERTO', 'nada mudou')
  assert.equal((await prisma.cerebroAfirmacao.findUniqueOrThrow({ where: { id: ramo.id } })).estado, 'RECEBIDA')
  const d = await pessoa('POST', `/cerebro/autonomia/${p.corpo.id}/desempatar`, { decisao: 'APROVAR', motivo: 'Pode entrar, eu reviso a carta depois.' })
  assert.equal(d.status, 200); assert.equal(d.corpo.estado, 'APLICADO')
})
