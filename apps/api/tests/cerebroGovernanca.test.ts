// Departamento 12 · Governança (estrutura dos 12, 29/12/2026): travas violadas em 30 dias — tabela sem RLS (a
// plataforma), mensagem aceita depois do opt-out (BLOQUEADO vale para tudo; REVOGADO para marketing) e ação fora da
// faixa de autonomia (consenso sem os dois de acordo, fora do catálogo, reversão de agente sem cálculo). Agente
// ligado; telefone e texto de mensagem nunca saem; só leitura. Loja nova; nada é apagado.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { AGENTE_GOVERNANCA, proximosPassos } from '../src/lib/cerebroGovernanca'
import { ACOES_CONSENSO } from '../src/lib/autonomiaAgentes'
import { cartas } from '../src/lib/cerebroCartas'
import { ACOES_DE_CONSENSO, FICHAS_PADRAO, calcular, hojeBrt, travaRls } from '../src/lib/metricas'

const CHAVE = 'chave-teste-governanca-0123456789abc'
process.env.FILA_PENSAMENTO_CHAVE = CHAVE
// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../src/app').default
const DIA = 86_400_000
const atras = (d: number) => new Date(Date.now() - d * DIA)
const TEL = ['5591966660001', '5591966660002', '5591966660003']

test('o 12 mede pelas travas violadas no dicionário, com o catálogo de consenso igual ao da autonomia', () => {
  const a = cartas().find(c => c.chave === AGENTE_GOVERNANCA)!
  assert.equal(a.acima, 'carta-dep-governanca'); assert.ok(a.valores.some(v => /Quem pediu para parar, para/.test(v)))
  assert.match(cartas().find(c => c.chave === 'carta-dep-governanca')!.medidoPor, /travas_violadas/)
  const f = FICHAS_PADRAO.find(x => x.chave === 'travas_violadas')!
  assert.equal(f.unidade, 'QTD'); assert.equal(f.melhor, 'MENOR')
  assert.deepEqual([...ACOES_DE_CONSENSO].sort(), [...ACOES_CONSENSO].sort())
})

test('os próximos passos: o que está violado primeiro, depois o que pode virar violação', () => {
  assert.deepEqual(proximosPassos({ semRls: ['a', 'b', 'c', 'd'], optOut: 1, agendadasOptOut: 2, autonomia: { semConsenso: 1, foraDoCatalogo: 0, reversaoSemCalculo: 1 } }), [
    '1 mensagem foi aceita depois do opt-out do contato (30 dias): parar a campanha e conferir a trava do disparo. Quem pediu para parar, para.',
    '4 tabelas estão sem RLS (a, b, c e mais 1): ligar o RLS numa migração revisada (só com ordem do João).',
    '1 consenso foi aplicado sem os dois agentes de acordo: o João revê e decide se reverte.',
    '1 reversão de agente foi feita sem o cálculo antes × depois: o João revê.',
    '2 mensagens ainda estão agendadas para contato que saiu: cancelar antes do envio.',
  ])
  assert.match(proximosPassos({ semRls: [], optOut: 0, agendadasOptOut: 0, autonomia: { semConsenso: 0, foraDoCatalogo: 0, reversaoSemCalculo: 0 } })[0], /^Travas em ordem/)
})

let temBanco = false, servidor: Server | undefined, base = ''
const loja = { id: '' }
before(async () => {
  try { await prisma.$queryRaw`SELECT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Governança', email: `gov-${randomUUID()}@teste.local`, senhaHash: 'x' } })
  loja.id = u.id
  const v = await prisma.vendedor.create({ data: { usuarioId: u.id, nome: 'Ana Vendedora', papel: 'VENDEDOR', email: `${randomUUID()}@teste.local`, senhaHash: 'x' } })
  const as = await prisma.assistenteComercial.create({ data: { vendedorId: v.id, webhookSegredo: randomUUID(), status: 'CONECTADO' } })
  const camp = (finalidade: string) => prisma.disparoCampanha.create({ data: { usuarioId: u.id, nome: `Campanha ${finalidade}`, finalidade, assistenteId: as.id, criadoPorId: v.id, status: 'RUNNING', publico: {}, conteudo: { passos: [{ tipo: 'TEXTO', texto: 'Texto Sigiloso' }] }, totais: {}, config: {} } })
  const mkt = await camp('MARKETING'), ope = await camp('OPERACIONAL')
  let passo = 0
  const msg = async (c: { id: string }, tel: string, status: string, aceitaEm: Date | null) => {
    const d = await prisma.disparoDestinatario.upsert({ where: { campanhaId_versao_telefone: { campanhaId: c.id, versao: 1, telefone: tel } }, create: { campanhaId: c.id, versao: 1, usuarioId: u.id, telefone: tel, nome: 'Cliente', status: 'CONCLUIDO' }, update: {} })
    const p = passo++
    await prisma.disparoMensagem.create({ data: { campanhaId: c.id, destinatarioId: d.id, passo: p, chave: `${c.id}:${d.id}:${p}`, assistenteId: as.id, tipo: 'TEXTO', status, aceitaEm, enviarApos: new Date() } })
  }
  const aut = (tel: string, situacao: string, criadoEm: Date) => prisma.contatoAutorizacao.create({ data: { usuarioId: u.id, telefone: tel, situacao, origem: 'TESTE', criadoEm } })
  await aut(TEL[0], 'AUTORIZADO', atras(20)); await aut(TEL[0], 'REVOGADO', atras(3))
  await aut(TEL[1], 'BLOQUEADO', atras(3))
  await aut(TEL[2], 'REVOGADO', atras(3))
  await msg(mkt, TEL[0], 'ACEITA', atras(5)) // antes do opt-out: não é violação
  await msg(mkt, TEL[0], 'ACEITA', atras(1)) // marketing depois do REVOGADO: violação
  await msg(ope, TEL[1], 'ACEITA', atras(1)) // qualquer finalidade depois do BLOQUEADO: violação
  await msg(ope, TEL[2], 'ACEITA', atras(1)) // operacional depois do REVOGADO: permitido
  await msg(mkt, TEL[0], 'AGENDADA', null) // agendada para quem saiu
  const cons = (d: Record<string, unknown>) => prisma.cerebroConsenso.create({ data: { usuarioId: u.id, acao: 'TORNAR_VERDADE', afirmacaoId: randomUUID(), proposta: 'p', prova: 'p', teste: 't', reversao: 'r', propostoPor: 'ULTRON', ...d } as any })
  await cons({ estado: 'APLICADO', decididoPor: 'CONSENSO', posicaoUltron: 'CONCORDA', posicaoClaude: 'CONCORDA', aplicadoEm: atras(2) }) // certo
  await cons({ estado: 'APLICADO', decididoPor: 'CONSENSO', posicaoUltron: 'CONCORDA', aplicadoEm: atras(2) }) // sem o Claude: violação
  await cons({ estado: 'REVERTIDO', decididoPor: 'JOAO', aplicadoEm: atras(4), revertidoEm: atras(1), revertidoPor: 'Ultron' }) // agente sem cálculo: violação
  await cons({ estado: 'REVERTIDO', decididoPor: 'JOAO', aplicadoEm: atras(4), revertidoEm: atras(1), revertidoPor: 'João (dono)' }) // o dono pode
  await cons({ estado: 'DIVERGENTE' }) // em aberto (DIVERGENTE: não entra na lista global de ABERTO dos agentes)
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`
})
after(() => { servidor?.close() })

const token = () => signProLaboreToken({ sub: loja.id, email: 'dono@teste.local', nome: 'Dono', papel: 'DONO' })
const periodo = () => ({ inicio: hojeBrt(atras(29)), fim: hojeBrt(new Date()) })

test('a métrica: RLS da plataforma + 2 envios depois do opt-out + 2 violações de autonomia', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const rls = await travaRls()
  const [r] = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*) n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity`
  assert.equal(rls.semTrava, Number(r.n))
  const v = await calcular('travas_violadas', { usuarioId: loja.id, papel: 'DONO' }, periodo())
  assert.deepEqual(v.detalhe, { rlsSemTrava: rls.semTrava, rlsTotal: rls.total, optOut: 2, autonomia: 2 })
  assert.equal(v.valor, rls.semTrava + 4)
})

test('GET /cerebro/governanca: opt-out, autonomia e RLS; só leitura', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  const antes = await prisma.disparoMensagem.count({ where: { campanha: { usuarioId: loja.id }, status: 'AGENDADA' } })
  assert.equal((await fetch(`${base}/pro-labore/cerebro/governanca`)).status, 401)
  const b = await (await fetch(`${base}/pro-labore/cerebro/governanca`, { headers: { Authorization: `Bearer ${token()}` } })).json() as any
  assert.deepEqual(b.optOut, { contatosRevogados: 2, contatosBloqueados: 1, enviosDepoisDoOptOut: 2, agendadasParaQuemSaiu: 1 })
  assert.deepEqual([b.autonomia.consensosEmAberto, b.autonomia.aplicados, b.autonomia.revertidos], [1, 4, 2])
  assert.deepEqual(b.autonomia.violacoes, { total: 2, semConsenso: 1, foraDoCatalogo: 0, reversaoSemCalculo: 1 })
  assert.equal(b.rls.escopo, 'Plataforma (o banco todo, não só a conta)')
  assert.match(b.proximosPassos[0], /^2 mensagens foram aceitas depois do opt-out/)
  assert.equal(await prisma.disparoMensagem.count({ where: { campanha: { usuarioId: loja.id }, status: 'AGENDADA' } }), antes, 'a leitura não cancela nada')
})

test('o agente não vê telefone nem texto; a estrutura mostra o 12 ativo', async t => {
  if (!temBanco) { t.skip('sem banco'); return }
  assert.equal((await fetch(`${base}/pro-labore/fila-pensamento/servico/governanca/travas?usuarioId=nao-existe`, { headers: { 'x-fila-chave': CHAVE } })).status, 404)
  const r = await fetch(`${base}/pro-labore/fila-pensamento/servico/governanca/travas?usuarioId=${loja.id}`, { headers: { 'x-fila-chave': CHAVE } })
  assert.equal(r.status, 200)
  const txt = await r.text()
  for (const x of [...TEL, '66660001', 'Sigilos', 'R$']) assert.ok(!txt.includes(x), x)
  const e = await (await fetch(`${base}/pro-labore/cerebro/estrutura`, { headers: { Authorization: `Bearer ${token()}` } })).json() as any
  const d = e.departamentos[11]
  assert.equal(d.numero, '12'); assert.equal(d.estado, 'ATIVO')
  assert.equal(d.entidades.find((x: any) => x.nome === 'Envios depois do opt-out (30 dias)').quantidade, 2)
  assert.equal(d.entidades.find((x: any) => x.nome === 'Tabelas sem RLS (plataforma)').quantidade, (await travaRls()).semTrava)
  assert.ok(d.agentes.some((x: any) => x.chave === AGENTE_GOVERNANCA))
})
