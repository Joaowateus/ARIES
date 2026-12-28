// Departamento 02 · Pesquisa e Desenvolvimento (estrutura dos 12, 28/12/2026): o laboratório junta os experimentos de
// todos os núcleos e as melhorias aplicadas até o resultado; indicador no dicionário (experimentos_com_resultado);
// agente do laboratório ligado ao 02; só leitura; texto mascarado para o agente (P1). Loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { proximosPassos, AGENTE_PD } from '../src/lib/cerebroPD'
import { cartas } from '../src/lib/cerebroCartas'
import { FICHAS_PADRAO, calcular, hojeBrt } from '../src/lib/metricas'

const CHAVE = 'chave-teste-pd-0123456789abcdef'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000

test('o P&D tem carta completa, agente ligado e indicador no dicionário', () => {
  const carta = cartas().find(c => c.chave === 'carta-dep-pd')!
  assert.equal(carta.tipo, 'DEPARTAMENTO'); assert.ok(carta.valores.length >= 4); assert.match(carta.medidoPor, /experimentos_com_resultado/)
  const ag = cartas().find(c => c.chave === AGENTE_PD)!
  assert.equal(ag.tipo, 'AGENTE'); assert.equal(ag.acima, 'carta-dep-pd')
  const f = FICHAS_PADRAO.find(x => x.chave === 'experimentos_com_resultado')!
  assert.equal(f.unidade, 'QTD'); assert.equal(f.melhor, 'MAIOR')
})

test('próximos passos: cobra o vencido e a melhoria sem métrica antes do resto', () => {
  const p = proximosPassos({ vencidos: 1, semMetrica: 2, aguardando: 1, rodando: 3, comResultado: 0 })
  assert.equal(p.length, 4)
  assert.match(p[0], /^1 experimento passou do prazo sem decisão/)
  assert.match(p[1], /^2 melhorias aplicadas estão sem métrica de efeito: não dá para saber se funcionaram/)
  assert.match(p[2], /^1 melhoria espera os 30 dias/); assert.match(p[3], /^3 experimentos rodando/)
  assert.match(proximosPassos({ vencidos: 0, semMetrica: 0, aguardando: 0, rodando: 0, comResultado: 0 })[0], /^Laboratório vazio/)
  assert.match(proximosPassos({ vencidos: 0, semMetrica: 0, aguardando: 0, rodando: 0, comResultado: 2 })[0], /^Nada pendente/)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja PD', email: `pd-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  const ha = (d: number) => new Date(Date.now() - d * DIA)
  const exp = (dados: Record<string, unknown>) => prisma.cerebroExperimento.create({ data: { usuarioId: u.id, agenteChave: 'assistente-comercial', pacoteId: randomUUID(), hipotese: 'Resposta com foto da moto aumenta o avanço.', metrica: 'conversao_por_etapa', fimPrevisto: ha(-5), estado: 'RODANDO', ...dados } as never })
  await exp({ fimPrevisto: ha(2), inicio: ha(16) }) // vencido
  await exp({}) // no prazo
  await exp({ estado: 'CONCLUIDO', decisao: 'DISTRIBUIR', decididoPor: 'Dono', decididoEm: ha(5), inicio: ha(20) })
  const con = (dados: Record<string, unknown>) => prisma.cerebroConsenso.create({ data: { usuarioId: u.id, acao: 'TORNAR_VERDADE', afirmacaoId: randomUUID(), proposta: 'Regra de follow em 2 horas.', prova: 'p', teste: 't', reversao: 'r', propostoPor: 'CLAUDE', estado: 'APLICADO', aplicadoEm: ha(10), ...dados } as never })
  await con({ proposta: 'Desconto de R$ 1.500 na entrada para quem fecha hoje.' }) // sem métrica
  await con({ metricaEfeito: 'leads_novos' }) // esperando os 30 dias
  await con({ metricaEfeito: 'leads_novos', aplicadoEm: ha(33), efeitoMedidoEm: ha(3), calculoEfeito: { resultado: 'COMPENSOU', variacao: 40, nome: 'Leads novos' } })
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

test('a métrica conta experimento concluído e efeito medido no período', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const agora = new Date()
  const v = await calcular('experimentos_com_resultado', { usuarioId: loja.id, papel: 'DONO', semSuspeitos: true }, { inicio: hojeBrt(new Date(agora.getTime() - 29 * DIA)), fim: hojeBrt(agora) }, agora)
  assert.equal(v.valor, 2)
  assert.deepEqual((v.detalhe as any).porDecisao, { DISTRIBUIR: 1 }); assert.deepEqual((v.detalhe as any).porEfeito, { COMPENSOU: 1 })
})

test('GET /cerebro/pd: o laboratório do dono, só leitura', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const antes = [await prisma.cerebroExperimento.count({ where: { usuarioId: loja.id } }), await prisma.cerebroConsenso.count({ where: { usuarioId: loja.id } })]
  assert.equal((await pessoa('/cerebro/pd', loja.ana)).status, 403)
  const r = await pessoa('/cerebro/pd')
  assert.equal(r.status, 200)
  assert.deepEqual(r.corpo.numeros, { vencidos: 1, semMetrica: 1, aguardando: 1, rodando: 1, comResultado: 2 })
  assert.equal(r.corpo.indicador.valor, 2)
  assert.equal(r.corpo.rodando.length, 2); assert.equal(r.corpo.rodando.filter((e: any) => e.vencido).length, 1)
  assert.equal(r.corpo.rodando[0].agente, cartas().find(c => c.chave === 'carta-agente-assistente-comercial')!.nome, 'nome do agente do núcleo')
  assert.equal(r.corpo.efeitosMedidos[0].resultado, 'COMPENSOU')
  assert.equal(r.corpo.aguardandoMedicao[0].medeEmDias, 20)
  assert.match(r.corpo.proximosPassos[0], /^1 experimento passou do prazo/)
  assert.match(r.corpo.semMetrica[0].proposta, /R\$ 1\.500/, 'o dono vê o texto inteiro')
  assert.deepEqual([await prisma.cerebroExperimento.count({ where: { usuarioId: loja.id } }), await prisma.cerebroConsenso.count({ where: { usuarioId: loja.id } })], antes, 'nada muda')
})

test('o agente do laboratório lê mascarado (P1) e a estrutura mostra o 02 ativo com o agente ligado', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('/pd/laboratorio?usuarioId=nao-existe')).status, 404)
  const r = await agente(`/pd/laboratorio?usuarioId=${loja.id}`)
  assert.equal(r.status, 200)
  assert.ok(!JSON.stringify(r.corpo).includes('1.500'), 'valor em R$ não chega ao agente')
  assert.equal(r.corpo.numeros.semMetrica, 1)
  const e = (await pessoa('/cerebro/estrutura')).corpo.departamentos[1]
  assert.equal(e.numero, '02'); assert.equal(e.indicador.metrica, 'experimentos_com_resultado'); assert.equal(e.indicador.valor, 2)
  assert.equal(e.estado, 'ATIVO')
  assert.ok(e.agentes.some((a: any) => a.chave === AGENTE_PD))
  assert.equal(e.entidades.find((x: any) => x.nome === 'Melhorias sem métrica de efeito').quantidade, 1)
})
