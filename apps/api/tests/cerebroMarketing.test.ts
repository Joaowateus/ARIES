// Departamento 04 · Marketing e Aquisição (estrutura dos 12, 28/12/2026): leads por origem com a qualificação, lead sem
// origem cobrado (fronteira com o 05), indicador do motor 05 no dicionário (custo_por_lead_qualificado, R$ só do dono)
// e leads_com_origem; agente do 04 ligado; só leitura. Loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { AGENTE_MARKETING, piorEMelhor, proximosPassos } from '../src/lib/cerebroMarketing'
import { cartas } from '../src/lib/cerebroCartas'
import { FICHAS_PADRAO, calcular, hojeBrt } from '../src/lib/metricas'

const CHAVE = 'chave-teste-marketing-0123456789abcdef'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000

test('o 04 mede pelo motor 05 no dicionário e tem o agente de marketing ligado', () => {
  assert.equal(cartas().find(c => c.chave === AGENTE_MARKETING)?.acima, 'carta-dep-demanda')
  const cpl = FICHAS_PADRAO.find(x => x.chave === 'custo_por_lead_qualificado')!
  assert.equal(cpl.unidade, 'BRL'); assert.equal(cpl.melhor, 'MENOR')
  assert.equal(FICHAS_PADRAO.find(x => x.chave === 'leads_com_origem')!.unidade, 'PCT')
})

test('canal pior e melhor só com amostra, e os próximos passos em ordem', () => {
  const c = (origem: string, leads: number, q: number) => ({ origem, nome: origem, leads, qualificados: q, taxa: Math.round((q / leads) * 1000) / 10 })
  assert.deepEqual(piorEMelhor([c('ANUNCIO', 10, 4)]), { pior: null, melhor: null }, 'um canal só não compara')
  assert.deepEqual(piorEMelhor([c('ANUNCIO', 10, 4), c('POST', 3, 0)]), { pior: null, melhor: null }, 'canal com menos de 5 leads fica fora')
  const { pior, melhor } = piorEMelhor([c('ANUNCIO', 10, 4), c('POST', 6, 0), c('SEM_ORIGEM', 9, 0)])
  assert.equal(pior!.origem, 'POST'); assert.equal(melhor!.origem, 'ANUNCIO')
  const p = proximosPassos({ leads: 18, semOrigem: 2, incompletos: 1, custoMedido: false, pior, melhor })
  assert.match(p[0], /^2 leads entraram sem origem/); assert.match(p[1], /^1 lead está com a origem incompleta/)
  assert.match(p[2], /^POST trouxe 6 leads com 0% qualificados, contra 40% de ANUNCIO: rever criativo e público antes de pôr mais verba \(verba é com o João\)/)
  assert.match(p[3], /^Sem gasto de anúncio registrado/)
  assert.match(proximosPassos({ leads: 0, semOrigem: 0, incompletos: 0, custoMedido: false, pior: null, melhor: null })[0], /^Nenhum lead novo/)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Marketing', email: `mkt-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  const ha = (d: number) => new Date(Date.now() - d * DIA)
  const lead = async (dados: Record<string, unknown>, qualificado = false) => {
    const l = await prisma.lead.create({ data: { usuarioId: u.id, nomeCliente: `Lead ${randomUUID().slice(0, 6)}`, etapa: 'LEAD', criadoEm: ha(5), ...dados } as never })
    if (qualificado) await prisma.leadEstagioHistorico.create({ data: { leadId: l.id, estagioAnterior: 'LEVANTAMENTO', estagioNovo: 'MQL', criadoEm: ha(3) } })
  }
  // A regra do banco (aries_origem_do_lead): anúncio sem o id do anúncio fica INCOMPLETO; lead sem origem vira DESCONHECIDA.
  for (let i = 0; i < 10; i++) await lead({ origemTipo: 'ANUNCIO', tipoLead: 'TRAFEGO', ...(i === 0 ? {} : { origemAnuncio: `ad-${i}` }) }, i < 4)
  for (let i = 0; i < 6; i++) await lead({ origemTipo: 'POST' })
  for (let i = 0; i < 2; i++) await lead({})
  await lead({ origemTipo: 'ANUNCIO', tipoLead: 'TRAFEGO', criadoEm: ha(45) }, true) // fora dos 30 dias
  const mes = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
  await prisma.gastoAnuncioMensal.create({ data: { usuarioId: u.id, mesReferencia: mes(new Date()), valor: 3000 } })
  if (mes(ha(29)).getTime() !== mes(new Date()).getTime()) await prisma.gastoAnuncioMensal.create({ data: { usuarioId: u.id, mesReferencia: mes(ha(29)), valor: 3000 } })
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
const periodo = () => { const a = new Date(); return { inicio: hojeBrt(new Date(a.getTime() - 29 * DIA)), fim: hojeBrt(a) } }

test('as métricas: custo por lead qualificado divide pelo lead de tráfego que passou da qualificação', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const e = { usuarioId: loja.id, papel: 'DONO' as const, semSuspeitos: true }
  const cpl = await calcular('custo_por_lead_qualificado', e, periodo())
  assert.equal(cpl.amostra, 4); assert.equal((cpl.detalhe as any).leadsTrafego, 10); assert.equal((cpl.detalhe as any).qualificados, 4)
  assert.ok(Number(cpl.valor) > 0)
  const base = await calcular('custo_por_lead', e, periodo())
  assert.equal((base.detalhe as any).gasto, (cpl.detalhe as any).gasto, 'mesmo gasto do custo por lead')
  assert.equal(Number(cpl.valor), Math.round(((cpl.detalhe as any).gasto / 4) * 100) / 100, 'dividido pelos qualificados')
  const org = await calcular('leads_com_origem', e, periodo())
  assert.equal(org.valor, 88.89); assert.deepEqual(org.detalhe, { comOrigem: 16, semOrigem: 2 })
})

test('GET /cerebro/marketing: a aquisição do dono, com o custo em R$; só leitura', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const antes = await prisma.lead.count({ where: { usuarioId: loja.id } })
  assert.equal((await pessoa('/cerebro/marketing', loja.ana)).status, 403)
  const r = await pessoa('/cerebro/marketing')
  assert.equal(r.status, 200)
  assert.deepEqual(r.corpo.numeros, { leads: 18, qualificados: 4, semOrigem: 2, incompletos: 1 })
  assert.deepEqual(r.corpo.canais[0], { origem: 'ANUNCIO', nome: 'Anúncio', leads: 10, qualificados: 4, taxa: 40 })
  assert.equal(r.corpo.leadsComOrigem.valor, 88.89)
  assert.ok(r.corpo.indicador.valor > 0); assert.equal(r.corpo.indicador.emReais, true)
  assert.match(r.corpo.proximosPassos[0], /^2 leads entraram sem origem/)
  assert.match(r.corpo.proximosPassos[2], /^Post trouxe 6 leads com 0% qualificados, contra 40% de Anúncio/)
  assert.equal(await prisma.lead.count({ where: { usuarioId: loja.id } }), antes, 'nada muda')
})

test('o agente lê sem o valor em R$ (P1) e a estrutura mostra o 04 ativo com o agente ligado', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('/marketing/aquisicao?usuarioId=nao-existe')).status, 404)
  const r = await agente(`/marketing/aquisicao?usuarioId=${loja.id}`)
  assert.equal(r.status, 200); assert.equal(r.corpo.indicador.valor, null); assert.equal(r.corpo.indicador.medido, true)
  assert.equal(r.corpo.leadsComOrigem.valor, 88.89, 'o que não é R$ o agente vê')
  assert.ok(!JSON.stringify(r.corpo).includes('R$'))
  const d = (await pessoa('/cerebro/estrutura')).corpo.departamentos[3]
  assert.equal(d.numero, '04'); assert.equal(d.indicador.metrica, 'custo_por_lead_qualificado'); assert.equal(d.estado, 'ATIVO')
  assert.ok(d.agentes.some((a: any) => a.chave === AGENTE_MARKETING))
  assert.equal(d.entidades.find((x: any) => x.nome === 'Leads sem origem (30 dias)').quantidade, 2)
  const ag = (await agente(`/cerebro/estrutura?usuarioId=${loja.id}`)).corpo.departamentos[3]
  assert.equal(ag.indicador.valor, null, 'na estrutura do agente o custo também sai nulo')
})
