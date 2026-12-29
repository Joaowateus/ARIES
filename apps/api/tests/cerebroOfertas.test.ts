// Departamento 03 · Produtos, Serviços e Ofertas (estrutura dos 12, 28/12/2026): a vitrine junta estoque e propostas;
// indicador do motor 04 no dicionário (aceite_propostas); agente de Ofertas ligado ao 03; só leitura; nunca valor em
// R$ (nem para o dono nesta vista) nem nome de cliente. Loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { AGENTE_OFERTAS, proximosPassos } from '../src/lib/cerebroOfertas'
import { cartas } from '../src/lib/cerebroCartas'
import { FICHAS_PADRAO, calcular, hojeBrt } from '../src/lib/metricas'

const CHAVE = 'chave-teste-ofertas-0123456789abcdef'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000

test('o 03 tem agente ligado e o indicador do motor 04 no dicionário; a carta herdada não muda', () => {
  const ag = cartas().find(c => c.chave === AGENTE_OFERTAS)!
  assert.equal(ag.tipo, 'AGENTE'); assert.equal(ag.acima, 'carta-dep-oferta')
  const f = FICHAS_PADRAO.find(x => x.chave === 'aceite_propostas')!
  assert.equal(f.unidade, 'PCT'); assert.equal(f.melhor, 'MAIOR')
  const dep = cartas().find(c => c.chave === 'carta-dep-oferta')!
  assert.equal(dep.nome, 'Departamento 03 · Produtos, Serviços e Ofertas', 'a carta herdada ganha o nome dos 12 (rascunho para o OK do João, 29/12)')
})

test('próximos passos: proposta vencida primeiro, depois moto parada sem mídia', () => {
  const p = proximosPassos({ paradas: 2, paradasSemMidia: 1, semPreco: 1, semFoto: 3, vencidas: 2, semValidade: 1, aVenda: 5 })
  assert.equal(p.length, 6)
  assert.match(p[0], /^2 propostas venceram sem resposta: oferta vencida não volta ao cliente; renovar preço ou condição é com o João/)
  assert.match(p[1], /^1 moto parada há mais de 60 dias está sem foto ou sem vídeo/)
  assert.match(p[2], /^2 motos estão paradas há mais de 60 dias/)
  assert.match(p[3], /^1 moto à venda está sem preço/); assert.match(p[4], /^3 motos à venda estão sem foto/); assert.match(p[5], /^1 proposta aberta está sem validade/)
  assert.match(proximosPassos({ paradas: 0, paradasSemMidia: 0, semPreco: 0, semFoto: 0, vencidas: 0, semValidade: 0, aVenda: 3 })[0], /^Vitrine em ordem/)
  assert.match(proximosPassos({ paradas: 0, paradasSemMidia: 0, semPreco: 0, semFoto: 0, vencidas: 0, semValidade: 0, aVenda: 0 })[0], /^Sem moto à venda/)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '', ana: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Ofertas', email: `ofertas-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  loja.ana = (await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })).id
  const ha = (d: number) => new Date(Date.now() - d * DIA)
  await prisma.smMotoEstoque.create({ data: { usuarioId: u.id, modelo: 'CG 160 Fan', marca: 'Honda', ano: 2022, entradaEm: ha(90) } }) // parada, sem preço/foto/vídeo
  await prisma.smMotoEstoque.create({ data: { usuarioId: u.id, modelo: 'Fazer 250', marca: 'Yamaha', ano: 2023, entradaEm: ha(10), preco: 15377, fotos: ['/pro-labore/imagens/x'], videoUrl: 'https://v' } })
  await prisma.smMotoEstoque.create({ data: { usuarioId: u.id, modelo: 'Biz 125', entradaEm: ha(200), situacao: 'VENDIDA', saidaEm: ha(3) } })
  const lead = await prisma.lead.create({ data: { usuarioId: u.id, nomeCliente: 'Cliente Sigiloso Silva', etapa: 'PROPOSTA' } })
  const prop = (dados: Record<string, unknown>) => prisma.leadProposta.create({ data: { usuarioId: u.id, leadId: lead.id, preco: 15377, ...dados } as never })
  await prop({ resultado: 'ACEITA', criadoEm: ha(5) })
  await prop({ resultado: 'RECUSADA', criadoEm: ha(5) })
  await prop({ criadoEm: ha(10), validade: ha(2), enviadaEm: ha(10) }) // vencida
  await prop({ criadoEm: ha(2) }) // sem validade
  await prop({ resultado: 'SEM_RESPOSTA', criadoEm: ha(40) }) // fora dos 30 dias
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

test('a métrica: aceitas ÷ propostas registradas nos 30 dias', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const agora = new Date()
  const v = await calcular('aceite_propostas', { usuarioId: loja.id, papel: 'DONO', semSuspeitos: true }, { inicio: hojeBrt(new Date(agora.getTime() - 29 * DIA)), fim: hojeBrt(agora) }, agora)
  assert.equal(v.valor, 25); assert.equal(v.amostra, 4)
  assert.deepEqual(v.detalhe, { aceitas: 1, recusadas: 1, semResposta: 0, abertas: 2 })
})

test('GET /cerebro/ofertas: a vitrine do dono, só leitura, sem R$ e sem nome de cliente', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const antes = [await prisma.smMotoEstoque.count({ where: { usuarioId: loja.id } }), await prisma.leadProposta.count({ where: { usuarioId: loja.id } })]
  assert.equal((await pessoa('/cerebro/ofertas', loja.ana)).status, 403)
  const r = await pessoa('/cerebro/ofertas')
  assert.equal(r.status, 200)
  assert.deepEqual(r.corpo.numeros, { aVenda: 2, paradas: 1, paradasSemMidia: 1, semPreco: 1, semFoto: 1, vencidas: 1, semValidade: 1 })
  assert.equal(r.corpo.indicador.valor, 25)
  assert.deepEqual(r.corpo.propostas30dias, { aceitas: 1, recusadas: 1, semResposta: 0, abertas: 2 })
  assert.equal(r.corpo.paradas[0].moto, 'Honda CG 160 Fan 2022'); assert.equal(r.corpo.paradas[0].diasNoEstoque, 90)
  assert.match(r.corpo.proximosPassos[0], /^1 proposta venceu sem resposta/)
  const txt = JSON.stringify(r.corpo)
  assert.ok(!txt.includes('15377') && !txt.includes('preco') && !txt.includes('R$'), 'nenhum valor em R$')
  assert.ok(!txt.includes('Sigiloso'), 'nome do cliente não entra')
  assert.deepEqual([await prisma.smMotoEstoque.count({ where: { usuarioId: loja.id } }), await prisma.leadProposta.count({ where: { usuarioId: loja.id } })], antes, 'nada muda')
})

test('o agente da vitrine lê sem R$ e a estrutura mostra o 03 ativo com o agente ligado', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await agente('/ofertas/vitrine?usuarioId=nao-existe')).status, 404)
  const r = await agente(`/ofertas/vitrine?usuarioId=${loja.id}`)
  assert.equal(r.status, 200); assert.ok(!JSON.stringify(r.corpo).includes('15377'))
  const d = (await pessoa('/cerebro/estrutura')).corpo.departamentos[2]
  assert.equal(d.numero, '03'); assert.equal(d.indicador.metrica, 'aceite_propostas'); assert.equal(d.indicador.valor, 25)
  assert.equal(d.estado, 'ATIVO'); assert.ok(d.agentes.some((a: any) => a.chave === AGENTE_OFERTAS))
  const q = (n: string) => d.entidades.find((x: any) => x.nome === n).quantidade
  assert.equal(q('Motos à venda'), 2); assert.equal(q('Motos paradas (60+ dias)'), 1); assert.equal(q('Propostas vencidas sem resposta'), 1); assert.equal(q('Propostas abertas sem validade'), 1)
})
