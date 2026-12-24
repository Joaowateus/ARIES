// IA sem custo novo · etapa 2 — fila de pensamento.
// Parte pura: proteção do pacote e checagens da resposta. Parte com banco (DATABASE_URL; sem banco,
// é pulada): rotas da pessoa e do agente (chave de serviço), assumir, recusar, responder, prazo
// estourado com alerta, expiração e medição. Cria uma loja nova e não toca em outras; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import { readFileSync } from 'fs'
import path from 'path'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { atualizarPrazos, conferirResposta, pacoteProtegido, pedirPensamento, textoProtegido } from '../src/lib/filaPensamento'
import app from '../src/app'

const CHAVE = `chave-servico-teste-${randomUUID()}`

// ---------- Puros ----------

test('pacote protegido: sem campo financeiro, sem R$, CPF nem data de nascimento; números da operação ficam', () => {
  const p = pacoteProtegido({
    leads: 37, conversao: 0.96, faturamento: 50000, valorVenda: 15000,
    nota: 'Cliente CPF 123.456.789-09, nascido em 10/05/1990, deu entrada de R$ 2.500,00',
    lista: [{ nome: 'Ana', precoMoto: 18000, texto: 'parcela de 900 reais' }],
  }) as Record<string, unknown>
  const json = JSON.stringify(p)
  assert.equal(p.leads, 37); assert.equal(p.conversao, 0.96)
  assert.ok(!('faturamento' in p) && !('valorVenda' in p))
  for (const proibido of ['123.456.789-09', '10/05/1990', '2.500', '18000', '900 reais', '50000', '15000']) assert.ok(!json.includes(proibido), `vazou ${proibido}: ${json}`)
  assert.ok(!/\d{3}\.\d{3}\.\d{3}-\d{2}/.test(textoProtegido('meu cpf 12345678909')))
})

test('checagens da resposta: recusa R$, reais, CPF, nascimento e número fora do pacote; aceita os do pacote', () => {
  const pacote = { leads: 37, conversao: 0.96 }
  const pedido = 'Como foi o mês?'
  assert.deepEqual(conferirResposta('Foram 37 leads e a conversão ficou em 0,96%. Foque nos 3 mais quentes.', pacote, pedido), { ok: true })
  const motivo = (t: string) => { const r = conferirResposta(t, pacote, pedido); return r.ok ? null : r.motivo }
  assert.match(String(motivo('Faturou R$ 50.000')), /dinheiro/)
  assert.match(String(motivo('entrada de 37 reais')), /dinheiro/)
  assert.match(String(motivo('o CPF 123.456.789-09 está certo')), /CPF/)
  assert.match(String(motivo('nascido em 10/05/1990')), /nascimento|número/)
  assert.match(String(motivo('Foram 99 leads')), /não está no pacote/)
  assert.match(String(motivo('   ')), /vazia/)
  assert.match(String(motivo('a'.repeat(4001))), /maior/)
})

test('a fila nunca manda nada a ninguém: o módulo e as rotas não importam envio (WhatsApp, e-mail, motor)', () => {
  for (const f of ['src/lib/filaPensamento.ts', 'src/routes/proLaboreFilaPensamento.ts']) {
    const imports = [...readFileSync(path.join(__dirname, '..', f), 'utf8').matchAll(/from '([^']+)'/g)].map(m => m[1])
    for (const i of imports) assert.ok(!/whatsapp|evolution|envio|enviar|email|mail|agenteMotor|disparo|ultronEnvio|baileys/i.test(i), `${f} importa ${i}`)
  }
})

// ---------- Com banco ----------

let temBanco = false
let servidor: Server
let base = ''
const loja = { id: '', ana: '', bruno: '' }

before(async () => {
  process.env.FILA_PENSAMENTO_CHAVE = CHAVE
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Fila', email: `fila-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  const cria = (nome: string) => prisma.vendedor.create({ data: { usuarioId: u.id, nome, papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })
  const [a, b] = await Promise.all([cria('Ana Vendedora'), cria('Bruno Vendedor')])
  loja.ana = a.id; loja.bruno = b.id
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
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

test('pessoa pede: pergunta aberta com prazo honesto, sem duplicar; texto protegido; leitura só para a gestão', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const r = await pessoa('POST', '/fila-pensamento', loja.ana, { pedido: 'Por que meu CPF 123.456.789-09 aparece e a entrada de R$ 2.500 não?' })
  assert.equal(r.status, 201)
  assert.equal(r.corpo.situacao, 'ABERTA'); assert.equal(r.corpo.tipo, 'PERGUNTA'); assert.match(r.corpo.prazoTexto, /4 horas/)
  assert.ok(!/123\.456\.789-09|2\.500/.test(r.corpo.pedido), r.corpo.pedido)
  assert.ok(new Date(r.corpo.prazoEm).getTime() - new Date(r.corpo.criadoEm).getTime() === 4 * 3_600_000)
  const deNovo = await pessoa('POST', '/fila-pensamento', loja.ana, { pedido: 'Por que meu CPF 123.456.789-09 aparece e a entrada de R$ 2.500 não?' })
  assert.equal(deNovo.corpo.id, r.corpo.id); assert.equal(deNovo.corpo.repetido, true)
  assert.equal((await pessoa('POST', '/fila-pensamento', loja.ana, { tipo: 'LEITURA', pedido: 'Leitura do mês' })).status, 403)
  assert.equal((await pessoa('POST', '/fila-pensamento', null, { tipo: 'LEITURA', pedido: 'Leitura do mês' })).status, 201)
})

test('agente: sem chave configurada fecha (503); chave errada ou ausente 401', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('GET', '/abertos', undefined, null)).status, 401)
  assert.equal((await agente('GET', '/abertos', undefined, `${CHAVE}x`)).status, 401)
  delete process.env.FILA_PENSAMENTO_CHAVE
  try { assert.equal((await agente('GET', '/abertos')).status, 503) } finally { process.env.FILA_PENSAMENTO_CHAVE = CHAVE }
  assert.equal((await agente('GET', '/abertos')).status, 200)
  // Token de login da pessoa não abre o lado do agente.
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico/abertos`, { headers: { Authorization: `Bearer ${token(null)}` } })
  assert.equal(r.status, 401)
})

test('agente assume, resposta recusada fica registrada, resposta certa entra; o outro agente não responde por cima', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const p = await pedirPensamento({ usuarioId: loja.id, pedidoPor: loja.ana, papel: 'VENDEDOR', tipo: 'PERGUNTA', pedido: 'Como foi meu mês?', fatos: { leads: 37, conversao: 0.96, faturamento: 50000 }, origem: 'teste' })
  const abertos = await agente('GET', '/abertos?limite=50')
  const visto = abertos.corpo.itens.find((i: any) => i.id === p.id)
  assert.ok(visto, 'o pedido aparece para o agente')
  assert.deepEqual(visto.pacote, { leads: 37, conversao: 0.96 })
  assert.equal((await agente('POST', `/${p.id}/assumir`, { agente: 'ULTRON' })).corpo.situacao, 'EM_ANDAMENTO')
  assert.equal((await agente('POST', `/${p.id}/assumir`, { agente: 'CLAUDE' })).status, 409)
  assert.equal((await agente('POST', `/${p.id}/responder`, { agente: 'CLAUDE', resposta: 'Foram 37 leads.' })).status, 409)
  assert.equal((await agente('POST', `/${p.id}/assumir`, { agente: 'OUTRO' })).status, 400)
  const dinheiro = await agente('POST', `/${p.id}/responder`, { agente: 'ULTRON', resposta: 'Você faturou R$ 50.000.' })
  assert.equal(dinheiro.status, 422); assert.match(dinheiro.corpo.error, /dinheiro/)
  const inventado = await agente('POST', `/${p.id}/responder`, { agente: 'ULTRON', resposta: 'Foram 99 leads.' })
  assert.equal(inventado.status, 422); assert.match(inventado.corpo.error, /não está no pacote/)
  const salvo = await prisma.filaPensamento.findUnique({ where: { id: p.id } })
  assert.equal((salvo!.recusas as unknown[]).length, 2); assert.equal(salvo!.situacao, 'EM_ANDAMENTO')
  const ok = await agente('POST', `/${p.id}/responder`, { agente: 'ULTRON', resposta: 'Foram 37 leads e a conversão ficou em 0,96%. Foque nos 3 mais quentes hoje.' })
  assert.equal(ok.status, 200); assert.equal(ok.corpo.situacao, 'RESPONDIDA'); assert.equal(ok.corpo.respondidoPor, 'ULTRON')
  assert.equal((await agente('POST', `/${p.id}/responder`, { agente: 'ULTRON', resposta: 'Foram 37 leads.' })).status, 409)
  // A pessoa vê a resposta na tela dela; o colega não vê o pedido da Ana.
  const minhas = await pessoa('GET', '/fila-pensamento/minhas', loja.ana)
  const meu = minhas.corpo.itens.find((i: any) => i.id === p.id)
  assert.match(meu.resposta, /37 leads/); assert.ok(!('pacote' in meu))
  const doBruno = await pessoa('GET', '/fila-pensamento/minhas', loja.bruno)
  assert.ok(!doBruno.corpo.itens.some((i: any) => i.id === p.id))
})

test('prazo: estourou → alerta uma vez e segue aberto; passou do limite → expira e não recebe mais resposta', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const agora = new Date()
  const atrasado = await pedirPensamento({ usuarioId: loja.id, pedidoPor: loja.bruno, papel: 'VENDEDOR', tipo: 'PERGUNTA', pedido: `Pergunta atrasada ${randomUUID()}` }, new Date(agora.getTime() - 5 * 3_600_000))
  const velho = await pedirPensamento({ usuarioId: loja.id, pedidoPor: loja.bruno, papel: 'VENDEDOR', tipo: 'PERGUNTA', pedido: `Pergunta velha ${randomUUID()}` }, new Date(agora.getTime() - 50 * 3_600_000))
  const avisos: string[] = []
  const warn = console.warn
  console.warn = (...a: unknown[]) => { avisos.push(a.map(String).join(' ')) }
  try {
    await atualizarPrazos(agora)
    const segunda = avisos.length
    await atualizarPrazos(agora)
    assert.equal(avisos.length, segunda, 'o alerta de atraso sai uma vez só')
  } finally { console.warn = warn }
  assert.ok(avisos.some(a => a.includes('[fila-pensamento-prazo-estourado]') && a.includes(atrasado.id)), avisos.join('\n'))
  const a = await prisma.filaPensamento.findUnique({ where: { id: atrasado.id } })
  assert.equal(a!.situacao, 'ABERTA'); assert.ok(a!.atrasoAvisadoEm)
  const v = await prisma.filaPensamento.findUnique({ where: { id: velho.id } })
  assert.equal(v!.situacao, 'EXPIRADA'); assert.ok(v!.expiradoEm)
  assert.equal((await agente('POST', `/${velho.id}/responder`, { agente: 'ULTRON', resposta: 'Tarde demais.' })).status, 409)
  const minhas = await pessoa('GET', '/fila-pensamento/minhas', loja.bruno)
  assert.equal(minhas.corpo.itens.find((i: any) => i.id === atrasado.id).atrasada, true)
})

test('medição: pedidos e prazos por tipo para a gestão; vendedor não vê; nada foi apagado', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await pessoa('GET', '/fila-pensamento/medicao', loja.ana)).status, 403)
  const m = await pessoa('GET', '/fila-pensamento/medicao', null)
  assert.equal(m.status, 200)
  const pg = m.corpo.porTipo.PERGUNTA
  assert.ok(pg.pedidos >= 4, JSON.stringify(m.corpo)); assert.ok(pg.respondida >= 1); assert.ok(pg.expirada >= 1); assert.ok(pg.atrasadasAgora >= 1)
  assert.equal(pg.prazoH, 4); assert.ok(pg.horasMediaResposta !== null)
  assert.ok(m.corpo.recusas >= 2); assert.ok(m.corpo.respondidasPor.ultron >= 1)
  assert.equal(m.corpo.porTipo.LEITURA.pedidos, 1)
  assert.equal((await agente('GET', '/medicao')).status, 200)
  const total = await prisma.filaPensamento.count({ where: { usuarioId: loja.id } })
  assert.equal(total, m.corpo.total, 'todo pedido continua guardado (inclusive o expirado)')
})
