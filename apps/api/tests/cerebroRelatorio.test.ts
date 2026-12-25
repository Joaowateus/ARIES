// Etapa 5 (25/12): reversão só com cálculo de que valeu a pena e relatório dos agentes que passa pelo Ultron.
// Puro + banco. Loja nova com leads em datas escolhidas para o antes × depois; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { decidir, metricasDeEfeito } from '../src/lib/cerebroCompensou'
import { quemReverteu } from '../src/lib/autonomiaAgentes'
import { decidirAfirmacao, sincronizarConta } from '../src/lib/cerebroMemoria'
import { mesDe } from '../src/lib/cerebroMetas'

const CHAVE = 'chave-teste-relatorio-0123456789abcd'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000

test('a decisão do cálculo: compensou, piorou, empate e sem número; só métricas com direção e sem R$', () => {
  assert.equal(decidir(10, 13, 'MAIOR').resultado, 'COMPENSOU')
  assert.equal(decidir(10, 13, 'MAIOR').variacao, 30)
  assert.equal(decidir(10, 7, 'MAIOR').resultado, 'PIOROU')
  assert.equal(decidir(10, 7, 'MENOR').resultado, 'COMPENSOU', 'menor é melhor')
  assert.equal(decidir(10, 10.4, 'MAIOR').resultado, 'EMPATE', 'dentro de 5%')
  assert.equal(decidir(null, 5, 'MAIOR').resultado, 'SEM_NUMERO')
  assert.equal(decidir(0, 3, 'MAIOR').resultado, 'COMPENSOU')
  assert.equal(decidir(0, 0, 'MAIOR').resultado, 'SEM_NUMERO', 'métrica parada em zero não destrava reversão')
  const ms = metricasDeEfeito()
  assert.ok(ms.length > 10 && ms.every(m => m.unidade !== 'BRL' && m.melhor !== 'NEUTRO'))
  assert.ok(!ms.some(m => m.chave === 'leads_parados'), 'retrato de agora não tem antes × depois')
  assert.equal(quemReverteu('EQUIPE (dono)'), 'João'); assert.equal(quemReverteu('Ultron'), 'Ultron'); assert.equal(quemReverteu(null), null)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
const ids: Record<string, string> = {}
before(async () => {
  delete process.env.IA_MODO
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Relatório', email: `rel-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  // Leads: 30 há 30 dias, 2 há 10 dias, 6 há 3 dias.
  const em = (dias: number, n: number, nome: string) => prisma.lead.createMany({ data: Array.from({ length: n }, (_, i) => ({ usuarioId: u.id, nomeCliente: `${nome} ${i}`, etapa: 'LEAD', criadoEm: new Date(Date.now() - dias * DIA) })) })
  await em(30, 30, 'Antigo'); await em(10, 2, 'Meio'); await em(3, 6, 'Recente')
  await sincronizarConta(u.id)
  const carta = await prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: u.id, origemId: 'carta-dep-crm' } })
  await decidirAfirmacao(u.id, 'DONO', 'Dono', carta.id, 'APROVAR')
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = (vendedorId: string | null) => signProLaboreToken(vendedorId ? { sub: loja.id, email: 'x@teste.local', nome: 'Teste', papel: 'VENDEDOR', vendedorId } : { sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
async function pessoa(metodo: string, rota: string, vendedorId: string | null, corpo?: unknown) {
  const r = await fetch(`${base}/pro-labore${rota}`, { method: metodo, headers: { Authorization: `Bearer ${token(vendedorId)}`, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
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
/** Aplica por consenso e põe a data de aplicação no passado (o antes × depois precisa de dias). */
async function aplicado(origemId: string, diasAtras: number, metricaEfeito?: string) {
  const f = await prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: loja.id, origemId } })
  const p = await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: f.id, ...PACOTE, ...(metricaEfeito ? { metricaEfeito } : {}) })
  assert.equal(p.status, 201, JSON.stringify(p.corpo))
  const s = await agente('POST', `/consensos/${p.corpo.id}/posicao`, { agente: 'ULTRON', posicao: 'CONCORDA', motivo: 'Conferi a prova e o teste.' })
  assert.equal(s.corpo.estado, 'APLICADO')
  await prisma.cerebroConsenso.update({ where: { id: p.corpo.id }, data: { aplicadoEm: new Date(Date.now() - diasAtras * DIA) } })
  return { id: p.corpo.id as string, fichaId: f.id }
}

test('reversão do agente só com cálculo: piorou → reverte; compensou → só o João; amostra pequena → só o João', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('POST', '/consensos', { agente: 'CLAUDE', acao: 'TORNAR_VERDADE', afirmacaoId: (await prisma.cerebroAfirmacao.findFirstOrThrow({ where: { usuarioId: loja.id, origemId: 'jornada-etapa-sql' } })).id, ...PACOTE, metricaEfeito: 'faturamento' })).status, 400, 'métrica em R$ não mede efeito')
  // A: aplicado há 20 dias → 21 dias antes (30 leads) × 21 dias depois (8 leads): piorou.
  const A = await aplicado('jornada-etapa-mql', 20, 'leads_novos'); ids.A = A.id
  const prev = await agente('GET', `/consensos/${A.id}/compensou`)
  assert.equal(prev.status, 200); assert.equal(prev.corpo.resultado, 'PIOROU'); assert.equal(prev.corpo.antes.valor, 30); assert.equal(prev.corpo.depois.valor, 8)
  const troca = await agente('POST', `/consensos/${A.id}/reverter`, { agente: 'ULTRON', motivo: 'Medindo pela conversão em vez de leads.', metrica: 'conversao_lead_venda' })
  assert.equal(troca.status, 409); assert.match(troca.corpo.error, /declarada na proposta é leads_novos/)
  // C: sem métrica declarada; conversão com amostra pequena (8 leads depois) e métrica parada em zero: sem número.
  const C = await aplicado('jornada-etapa-visita', 20); ids.C = C.id
  const pouca = await agente('POST', `/consensos/${C.id}/reverter`, { agente: 'ULTRON', motivo: 'Medindo pela conversão lead em venda.', metrica: 'conversao_lead_venda' })
  assert.equal(pouca.status, 409); assert.match(pouca.corpo.error, /Sem número suficiente.*amostra abaixo de 10/)
  const morta = await agente('POST', `/consensos/${C.id}/reverter`, { agente: 'ULTRON', motivo: 'Medindo por vendas, que nunca houve.', metrica: 'vendas' })
  assert.equal(morta.status, 409); assert.match(morta.corpo.error, /Sem número suficiente/)
  const rv = await agente('POST', `/consensos/${A.id}/reverter`, { agente: 'ULTRON', motivo: 'Os leads caíram depois da mudança na jornada.' })
  assert.equal(rv.status, 200, JSON.stringify(rv.corpo)); assert.equal(rv.corpo.revertidoPor, 'Ultron'); assert.equal(rv.corpo.calculoReversao.resultado, 'PIOROU')
  assert.equal((await prisma.cerebroAfirmacao.findUniqueOrThrow({ where: { id: A.fichaId } })).estado, 'RECEBIDA')
  // B: aplicado há 7 dias → 8 dias antes (2 leads) × 8 dias depois (6 leads): compensou.
  const B = await aplicado('jornada-etapa-sql', 7, 'leads_novos'); ids.B = B.id
  const nao = await agente('POST', `/consensos/${B.id}/reverter`, { agente: 'CLAUDE', motivo: 'Quero reverter mesmo assim.' })
  assert.equal(nao.status, 409); assert.match(nao.corpo.error, /^Compensou: Leads novos: 2 nos 8 dias antes × 6 nos 8 dias depois \(\+200%/)
  assert.equal((await prisma.cerebroConsenso.findUniqueOrThrow({ where: { id: B.id } })).estado, 'APLICADO', 'nada mudou')
  // O João tem a palavra final: reverte mesmo compensando, e o cálculo fica registrado.
  const j = await pessoa('POST', `/cerebro/autonomia/${B.id}/reverter`, null, { motivo: 'Prefiro rever com a equipe antes.' })
  assert.equal(j.status, 200); assert.equal(j.corpo.revertidoPor, 'João'); assert.equal(j.corpo.calculoReversao.resultado, 'COMPENSOU')
  const versao = await prisma.cerebroAfirmacaoVersao.findFirstOrThrow({ where: { afirmacaoId: B.fichaId }, orderBy: { versao: 'desc' } })
  assert.match(versao.motivo ?? '', /por João: Prefiro rever.*Cálculo: Compensou/)
})

test('relatório: o servidor junta, só o Ultron explica e envia, o João lê já explicado', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('GET', '/relatorios/rascunho?usuarioId=nao-existe')).status, 404)
  const r = await agente('GET', `/relatorios/rascunho?usuarioId=${loja.id}`)
  assert.equal(r.status, 200)
  const itens = r.corpo.rascunho.itens as Array<{ ref: string; tipo: string; detalhe: string }>
  assert.deepEqual(itens.map(i => i.tipo).sort(), ['CONSENSO_APLICADO', 'CONSENSO_APLICADO', 'CONSENSO_APLICADO', 'CONSENSO_REVERTIDO', 'CONSENSO_REVERTIDO'])
  assert.ok(itens.some(i => i.tipo === 'CONSENSO_REVERTIDO' && /Não compensou, piorou/.test(i.detalhe)))
  assert.ok(itens.some(i => i.tipo === 'CONSENSO_APLICADO' && /métrica de efeito: Leads novos/.test(i.detalhe)), 'nome da métrica, não a chave')
  assert.equal(r.corpo.rascunho.usuarioId, undefined)
  // O João ainda não vê: espera o Ultron.
  const antes = await pessoa('GET', '/cerebro/relatorios-ultron', null)
  assert.equal(antes.corpo.relatorios.length, 0); assert.equal(antes.corpo.esperandoUltron, 5)
  const id = r.corpo.rascunho.id
  const explicacoes = Object.fromEntries(itens.map(i => [i.ref, `Explicação do Ultron para ${i.tipo.toLowerCase()} com o número.`]))
  const RESUMO = 'Três melhorias entraram por consenso; uma piorou os leads e foi revertida, outra você reverteu.'
  assert.equal((await agente('POST', `/relatorios/${id}/enviar`, { agente: 'CLAUDE', resumo: RESUMO, explicacoes })).status, 403, 'passa pelo Ultron')
  const falta = await agente('POST', `/relatorios/${id}/enviar`, { agente: 'ULTRON', resumo: RESUMO, explicacoes: { [itens[0].ref]: explicacoes[itens[0].ref] } })
  assert.equal(falta.status, 409); assert.match(falta.corpo.error, /Faltam: /)
  assert.equal((await agente('POST', `/relatorios/${id}/enviar`, { agente: 'ULTRON', resumo: 'curto', explicacoes })).status, 400)
  const ok = await agente('POST', `/relatorios/${id}/enviar`, { agente: 'ULTRON', resumo: RESUMO, explicacoes })
  assert.equal(ok.status, 200); assert.equal(ok.corpo.estado, 'ENVIADO'); assert.ok(ok.corpo.itens.every((i: any) => i.explicacao))
  // O João lê; vendedor não.
  assert.equal((await pessoa('GET', '/cerebro/relatorios-ultron', loja.ana)).status, 403)
  const l = await pessoa('GET', '/cerebro/relatorios-ultron', null)
  assert.equal(l.corpo.naoLidos, 1); assert.equal(l.corpo.esperandoUltron, 0); assert.equal(l.corpo.relatorios[0].resumo, RESUMO)
  const lido = await pessoa('POST', `/cerebro/relatorios-ultron/${id}/lido`, null)
  assert.equal(lido.corpo.estado, 'LIDO')
  // Nada novo: não cria rascunho. Fato novo: rascunho só com ele.
  assert.equal((await agente('GET', `/relatorios/rascunho?usuarioId=${loja.id}`)).corpo.rascunho, null)
  await prisma.cerebroMeta.create({ data: { usuarioId: loja.id, mes: mesDe(), tipo: 'BIG', camada: 0, etapa: 'VENDA', alvo: 6, criadaPor: 'CLAUDE', confirmadaPor: 'ULTRON', estado: 'ATIVA', norte: 'carta-dep-crm' } })
  const novo = await agente('GET', `/relatorios/rascunho?usuarioId=${loja.id}`)
  assert.deepEqual(novo.corpo.rascunho.itens.map((i: any) => i.tipo), ['META_ATIVA'])
  assert.equal(await prisma.cerebroRelatorioAgentes.count({ where: { usuarioId: loja.id } }), 2, 'nada apagado')
})
