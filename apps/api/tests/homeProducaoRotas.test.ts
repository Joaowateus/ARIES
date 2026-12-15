// Home de produção pela API: números reais calculados do banco e as regras de acesso do pacote
// (vendedor nunca recebe equipe nem dado de outro; sem amostra = sem dados, nunca zero).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'crypto'
import type { Server } from 'http'
import type { AddressInfo } from 'net'
import { prisma } from '../src/lib/prisma'
import { signProLaboreToken } from '../src/lib/jwtProLabore'
import { registrarScoresDoDia } from '../src/lib/homeProducao/historico'
import app from '../src/app'

let temBanco = false
let servidor: Server
let base = ''
const loja = { id: '', ana: '', bia: '', sup: '' }
const DIA = 864e5

before(async () => {
  try { await prisma.$queryRaw`SELECT 1 FROM pro_labore_home_score_dia LIMIT 1`; temBanco = true } catch { return }
  const u = await prisma.proLaboreUsuario.create({ data: { nome: 'Loja Home', email: `home-${randomUUID()}@t.local`, senhaHash: 'x' } })
  loja.id = u.id
  const cria = (nome: string, papel: string) => prisma.vendedor.create({ data: { usuarioId: u.id, nome, papel, email: `${randomUUID()}@t.local`, senhaHash: 'x' } })
  loja.ana = (await cria('Ana', 'VENDEDOR')).id
  loja.bia = (await cria('Bia', 'VENDEDOR')).id
  loja.sup = (await cria('Sara', 'SUPERVISOR')).id
  const agora = Date.now()
  // Ana: 12 leads novos (coorte), 8 abordados, 3 em negociação; follows: 6 feitos com resultado hoje e 4 atrasados.
  for (let i = 0; i < 12; i++) {
    const etapa = i < 3 ? 'NEGOCIACAO' : i < 8 ? 'ABORDADO' : 'LEAD'
    const l = await prisma.lead.create({ data: { usuarioId: u.id, vendedorId: loja.ana, nomeCliente: `Cliente ${i}`, telefone: `9199000${String(i).padStart(4, '0')}`, modeloInteresse: i % 2 ? 'CG 160' : null, etapa, estagio: etapa === 'LEAD' ? 'LEAD' : etapa === 'ABORDADO' ? 'ABORDADO' : 'NEGOCIACAO', criadoEm: new Date(agora - (i + 1) * DIA) } })
    if (i < 6) await prisma.leadFollow.create({ data: { usuarioId: u.id, leadId: l.id, vendedorId: loja.ana, agendadoPara: new Date(agora - 3600e3), status: 'FEITO', feitoEm: new Date(agora - 1800e3), resultado: 'falou com o cliente' } })
    else if (i < 10) await prisma.leadFollow.create({ data: { usuarioId: u.id, leadId: l.id, vendedorId: loja.ana, agendadoPara: new Date(agora - (i - 4) * DIA), status: 'PENDENTE' } })
  }
  // Bia: um lead com follow atrasado (não pode aparecer para a Ana).
  const lb = await prisma.lead.create({ data: { usuarioId: u.id, vendedorId: loja.bia, nomeCliente: 'Cliente da Bia', telefone: '91990009999', etapa: 'LEAD' } })
  await prisma.leadFollow.create({ data: { usuarioId: u.id, leadId: lb.id, vendedorId: loja.bia, agendadoPara: new Date(agora - 5 * DIA), status: 'PENDENTE' } })
  servidor = app.listen(0)
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/pro-labore`
})
after(async () => { servidor?.close() })

const token = (quem: 'DONO' | 'ANA' | 'SUP') => quem === 'DONO'
  ? signProLaboreToken({ sub: loja.id, email: 'd@t.local', nome: 'Dono', papel: 'DONO' })
  : signProLaboreToken({ sub: loja.id, email: 'x@t.local', nome: quem, papel: quem === 'SUP' ? 'SUPERVISOR' : 'VENDEDOR', vendedorId: quem === 'SUP' ? loja.sup : loja.ana })
async function home(quem: 'DONO' | 'ANA' | 'SUP', qs = '') {
  const r = await fetch(`${base}/home${qs}`, { headers: { authorization: `Bearer ${token(quem)}` } })
  return { status: r.status, corpo: await r.json() as Record<string, any> }
}

test('vendedora: só a própria produção; pedir Equipe ou outra pessoa não traz nada de outro', async t => {
  if (!temBanco) return t.skip('sem banco de teste')
  const r = await home('ANA')
  assert.equal(r.status, 200)
  assert.equal(r.corpo.pessoa.id, loja.ana)
  assert.equal(r.corpo.equipe, undefined, 'sem bloco de equipe')
  assert.ok(!JSON.stringify(r.corpo).includes('Cliente da Bia'), 'nenhum lead da Bia')
  const eq = await home('ANA', '?visao=equipe')
  assert.equal(eq.corpo.equipe, undefined); assert.equal(eq.corpo.pessoa.id, loja.ana)
  const outra = await home('ANA', `?usuario_id=${loja.bia}`)
  assert.equal(outra.corpo.pessoa.id, loja.ana, 'pedido de outra pessoa é ignorado')
  assert.equal(r.corpo.usuario.pode_equipe, false)
})

test('números calculados do banco: atividade de hoje, carga, fila, conversão e "sem dados" onde não há amostra', async t => {
  if (!temBanco) return t.skip('sem banco de teste')
  const c = (await home('ANA')).corpo
  assert.equal(c.indicadores.atividade.hoje, 6, '6 follows feitos com resultado hoje')
  assert.equal(c.carga.atrasadas, 4); assert.equal(c.indicadores.follow_up.atrasados, 4)
  assert.equal(c.fila_hoje.length, 4); assert.ok(c.fila_hoje[0].risco >= c.fila_hoje[3].risco, 'fila por risco')
  assert.deepEqual(c.indicadores.conversao.etapas.map((e: { qtd: number }) => e.qtd), [12, 8, 3, 0])
  assert.deepEqual(c.indicadores.conversao.taxas, [67, 38, 0])
  assert.equal(c.eixos.resposta, null, 'sem respostas: sem dados, não zero')
  assert.equal(c.indicadores.resposta.sem_dados, true)
  assert.ok(c.eixos_sem_amostra.includes('resposta'))
  assert.equal(c.indicadores.organizacao.leads_ativos, 12)
  assert.equal(typeof c.comparativo.score, 'number')
  assert.equal(c.comparativo.percentil, null, 'menos de 5 pessoas: sem percentil')
  assert.equal(c.indicadores.tendencia.sem_historico, true)
})

test('gestor: alterna Eu | Equipe e abre a home de uma pessoa; dono sem produção própria vê a orientação', async t => {
  if (!temBanco) return t.skip('sem banco de teste')
  const eq = await home('SUP', '?visao=equipe')
  assert.equal(eq.corpo.visao, 'equipe')
  assert.deepEqual(eq.corpo.equipe.pessoas.map((p: { nome: string }) => p.nome).sort(), ['Ana', 'Bia', 'Sara'])
  // Sara não tem carteira nem nenhum registro: "sem dados" (null), nunca score 0.
  const sara = eq.corpo.equipe.pessoas.find((p: { nome: string }) => p.nome === 'Sara')
  assert.equal(sara.score, null); assert.equal(sara.faixa, null)
  assert.equal(eq.corpo.equipe.media, Math.round(eq.corpo.equipe.pessoas.filter((p: { score: number | null }) => p.score != null).reduce((s: number, p: { score: number }) => s + p.score, 0) / 2), 'média só de quem tem score')
  const daAna = await home('SUP', `?usuario_id=${loja.ana}`)
  assert.equal(daAna.corpo.pessoa.id, loja.ana)
  const dono = await home('DONO')
  assert.equal(dono.corpo.sem_producao_propria, true)
  assert.equal((await home('SUP')).corpo.equipe.pessoas.length, 3, 'gestor vê a equipe também na visão Eu')
  assert.equal((await home('DONO', '?visao=equipe')).corpo.equipe.pessoas.length, 3)
  // Números da equipe: totais do dia batem com a soma das pessoas; cada pessoa traz os 6 eixos.
  const tot = eq.corpo.equipe.totais
  assert.equal(tot.pessoas, 3)
  assert.equal(tot.atrasadas, eq.corpo.equipe.pessoas.reduce((s: number, p: { atrasadas: number }) => s + p.atrasadas, 0))
  assert.equal(tot.acoes_hoje, eq.corpo.equipe.pessoas.reduce((s: number, p: { acoes_hoje: number }) => s + p.acoes_hoje, 0))
  assert.deepEqual(Object.keys(eq.corpo.equipe.pessoas[0].eixos).sort(), ['atividade', 'constancia', 'conversao', 'follow_up', 'organizacao', 'resposta'])
  // Visão Equipe = a mesma home completa com a produção do time: fila, carga e conversão somam as pessoas.
  assert.equal(eq.corpo.pessoa.id, 'equipe')
  assert.equal(eq.corpo.carga.atrasadas, tot.atrasadas, 'carga da equipe = soma das atrasadas de cada um')
  assert.ok(eq.corpo.fila_hoje.some((f: { responsavel?: string }) => f.responsavel === 'Bia'), 'a fila da equipe traz o responsável de cada item')
  assert.equal(eq.corpo.indicadores.conversao.etapas[0].qtd, 13, 'coorte da equipe: 12 da Ana + 1 da Bia')
  assert.equal(eq.corpo.indicadores.atividade.meta, 30 + 30 + 15, 'meta da equipe = soma das metas')
  assert.equal(eq.corpo.comparativo.percentil, null, 'equipe não tem percentil')
  assert.equal(typeof eq.corpo.comparativo.score, 'number')
  assert.equal((await home('SUP', '?usuario_id=inexistente')).status, 404)
})

test('retrato do dia grava o score e a home passa a mostrar a tendência', async t => {
  if (!temBanco) return t.skip('sem banco de teste')
  await registrarScoresDoDia(new Date())
  const ontem = await prisma.homeScoreDia.findFirst({ where: { vendedorId: loja.ana } })
  assert.ok(ontem, 'retrato gravado')
  const c = (await home('ANA')).corpo
  assert.ok(Array.isArray(c.indicadores.tendencia.serie_30d), 'com 2 pontos já há série')
  await registrarScoresDoDia(new Date())
  assert.equal(await prisma.homeScoreDia.count({ where: { vendedorId: loja.ana } }), 1, 'rodar de novo atualiza, não duplica')
})

async function chamar(quem: 'DONO' | 'ANA' | 'SUP', metodo: string, caminho: string, corpo?: unknown) {
  const r = await fetch(`${base}${caminho}`, { method: metodo, headers: { authorization: `Bearer ${token(quem)}`, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined })
  return { status: r.status, corpo: await r.json() as Record<string, any> }
}

test('follow remarcado: antes do vencimento com motivo sai da conta; depois do vencimento conta como não feito no prazo', async t => {
  if (!temBanco) return t.skip('sem banco de teste')
  const agora = Date.now()
  const antes = (await home('SUP', `?usuario_id=${loja.bia}`)).corpo.indicadores.follow_up
  const l = await prisma.lead.create({ data: { usuarioId: loja.id, vendedorId: loja.bia, nomeCliente: 'Remarcações', telefone: '91990001111', etapa: 'ABORDADO', estagio: 'ABORDADO' } })
  await prisma.leadFollow.create({ data: { usuarioId: loja.id, leadId: l.id, vendedorId: loja.bia, agendadoPara: new Date(agora - 2 * DIA), status: 'CANCELADO', resultado: 'Reagendado: cliente viajando', reagendadoEm: new Date(agora - 3 * DIA), motivoReagendamento: 'cliente viajando' } })
  await prisma.leadFollow.create({ data: { usuarioId: loja.id, leadId: l.id, vendedorId: loja.bia, agendadoPara: new Date(agora - 2 * DIA), status: 'CANCELADO', resultado: 'Reagendado', reagendadoEm: new Date(agora - 1 * DIA) } })
  await prisma.leadFollow.create({ data: { usuarioId: loja.id, leadId: l.id, vendedorId: loja.bia, agendadoPara: new Date(agora - 2 * DIA), status: 'CANCELADO', resultado: 'Cancelado' } })
  const depois = (await home('SUP', `?usuario_id=${loja.bia}`)).corpo.indicadores.follow_up
  assert.equal(depois.vencidos, antes.vencidos + 1, 'só o remarcado depois de vencer entra; o com motivo e o cancelado ficam fora')
  assert.equal(depois.no_prazo, antes.no_prazo)

  // A API grava quando e por que o follow foi trocado.
  const l2 = await prisma.lead.create({ data: { usuarioId: loja.id, vendedorId: loja.bia, nomeCliente: 'Remarca pela API', telefone: '91990002222', etapa: 'LEAD', estagio: 'LEAD' } })
  const velho = await prisma.leadFollow.create({ data: { usuarioId: loja.id, leadId: l2.id, vendedorId: loja.bia, agendadoPara: new Date(agora + 2 * DIA), status: 'PENDENTE' } })
  const r = await chamar('DONO', 'POST', `/leads/${l2.id}/follows`, { agendadoPara: new Date(agora + 5 * DIA).toISOString(), motivoReagendamento: 'pediu para falar depois do pagamento' })
  assert.equal(r.status, 201)
  const trocado = await prisma.leadFollow.findUnique({ where: { id: velho.id } })
  assert.equal(trocado!.status, 'CANCELADO'); assert.ok(trocado!.reagendadoEm)
  assert.equal(trocado!.motivoReagendamento, 'pediu para falar depois do pagamento')
  assert.equal(trocado!.resultado, 'Reagendado: pediu para falar depois do pagamento')
})

test('metas por pessoa: só gestor ajusta; meta, SLA, esperado e ausências entram no cálculo', async t => {
  if (!temBanco) return t.skip('sem banco de teste')
  assert.equal((await chamar('ANA', 'GET', '/home/config')).status, 403, 'vendedora não vê as metas da equipe')
  assert.equal((await chamar('ANA', 'PUT', `/home/config/${loja.ana}`, { meta_atividade_dia: 1, sla_resposta_min: null, score_esperado: null, ausencias: [] })).status, 403)
  assert.equal((await chamar('SUP', 'PUT', `/home/config/${loja.ana}`, { meta_atividade_dia: 0, sla_resposta_min: null, score_esperado: null, ausencias: [] })).status, 400)
  assert.equal((await chamar('SUP', 'PUT', '/home/config/outra-loja', { meta_atividade_dia: 10, sla_resposta_min: null, score_esperado: null, ausencias: [] })).status, 404)

  const antes = (await home('ANA')).corpo
  assert.equal(antes.config.personalizada, false); assert.equal(antes.indicadores.atividade.meta, 30)
  // Ausência: os 3 últimos dias úteis saem da janela de atividade (a média deixa de contar esses dias).
  const dias: string[] = []
  for (let t2 = Date.now() - DIA; dias.length < 3; t2 -= DIA) { const d = new Date(t2 - 3 * 3600e3); if (d.getUTCDay() !== 0) dias.push(d.toISOString().slice(0, 10)) }
  const put = await chamar('SUP', 'PUT', `/home/config/${loja.ana}`, { meta_atividade_dia: 10, sla_resposta_min: 10, score_esperado: 70, ausencias: [dias[0], dias[1], dias[2], dias[0]] })
  assert.equal(put.status, 200); assert.equal(put.corpo.ausencias.length, 3, 'datas repetidas viram uma')
  const lista = await chamar('SUP', 'GET', '/home/config')
  assert.equal(lista.corpo.pessoas.find((p: { usuario_id: string }) => p.usuario_id === loja.ana).meta_atividade_dia, 10)

  const depois = (await home('ANA')).corpo
  assert.equal(depois.config.personalizada, true)
  assert.equal(depois.indicadores.atividade.meta, 10)
  assert.equal(depois.indicadores.resposta.sla_min, 10)
  assert.equal(depois.comparativo.esperado, 70)
  assert.equal(depois.config.ausencias_na_janela, 3)
  assert.ok(!depois.indicadores.atividade.dias.some((d: { dia: string }) => dias.includes(d.dia)), 'dia de ausência fora do gráfico da semana')
  await chamar('SUP', 'PUT', `/home/config/${loja.ana}`, { meta_atividade_dia: null, sla_resposta_min: null, score_esperado: null, ausencias: [] })
  assert.equal((await home('ANA')).corpo.indicadores.atividade.meta, 30, 'limpar volta ao padrão do papel')
})

test('correlação real: com pouca amostra explica por quê, nunca mostra zero', async t => {
  if (!temBanco) return t.skip('sem banco de teste')
  const c = (await home('ANA')).corpo.indicadores.correlacao
  assert.equal(c.sem_padrao, true)
  assert.match(c.motivo, /Sem padrão ainda: faltam 8 semanas ou 30 leads acompanhados \(\d+ leads? em \d+ semanas?\)/)
  assert.equal(c.conversao_por_faixa_atraso, undefined)
})

test('concluir na fila: executa sem sair da home e devolve o delta; não alcança item de outra pessoa', async t => {
  if (!temBanco) return t.skip('sem banco de teste')
  const c0 = (await home('ANA')).corpo
  const follow = c0.fila_hoje.find((f: { origem: string }) => f.origem === 'follow')
  assert.ok(follow, 'a Ana tem follow atrasado na fila')
  const r = await chamar('ANA', 'POST', '/home/fila/concluir', { origem: 'follow', id: follow.id, resultado: 'Falei com o cliente' })
  assert.equal(r.status, 200)
  assert.equal(r.corpo.delta.atividade_hoje.depois, r.corpo.delta.atividade_hoje.antes + 1, '+1 ação válida hoje')
  assert.equal(r.corpo.delta.fila.depois, r.corpo.delta.fila.antes - 1, 'sai da fila')
  assert.equal(r.corpo.delta.atrasadas.depois, r.corpo.delta.atrasadas.antes - 1)
  assert.ok('antes' in r.corpo.delta.score && 'antes' in r.corpo.delta.follow_up_pct)
  assert.equal(r.corpo.home.pessoa.id, loja.ana, 'devolve a home nova da própria pessoa')
  assert.equal((await chamar('ANA', 'POST', '/home/fila/concluir', { origem: 'follow', id: follow.id, resultado: 'de novo' })).status, 409, 'não conclui duas vezes')

  // Follow da Bia: a Ana não alcança (nem para concluir).
  const daBia = await prisma.leadFollow.findFirst({ where: { vendedorId: loja.bia, status: 'PENDENTE' } })
  assert.equal((await chamar('ANA', 'POST', '/home/fila/concluir', { origem: 'follow', id: daBia!.id, resultado: 'tentativa' })).status, 404)

  // Ligação: mesma validação da tela de ligações (atendeu exige duração e resumo).
  const lead = await prisma.lead.findFirst({ where: { vendedorId: loja.ana } })
  const lig = await prisma.ligacaoTarefa.create({ data: { usuarioId: loja.id, leadId: lead!.id, vendedorId: loja.ana, agendadaPara: new Date(Date.now() - 3600e3) } })
  assert.equal((await chamar('ANA', 'POST', '/home/fila/concluir', { origem: 'ligacao', id: lig.id, registro: { resultado: 'ATENDEU' } })).status, 400)
  const ok = await chamar('ANA', 'POST', '/home/fila/concluir', { origem: 'ligacao', id: lig.id, registro: { resultado: 'ATENDEU', duracaoSeg: 180, resumo: 'Quer ver a moto no sábado' } })
  assert.equal(ok.status, 200)
  const feita = await prisma.ligacaoTarefa.findUnique({ where: { id: lig.id } })
  assert.equal(feita!.status, 'FEITA'); assert.equal(feita!.registradaPor, 'ANA')
})

test('parâmetros das decisões em aberto: glow, score visível e percentil nunca abaixo de 5 pessoas', async t => {
  const { parametrosHome } = await import('../src/lib/homeProducao/parametros')
  assert.deepEqual(parametrosHome({}), { glow_padrao: 'prata', score_sempre_visivel: true, percentil_ativo: true, percentil_minimo_usuarios: 5 })
  const p = parametrosHome({ HOME_GLOW_PADRAO: 'ciano', HOME_SCORE_SEMPRE_VISIVEL: 'nao', HOME_PERCENTIL_MINIMO: '2' })
  assert.equal(p.glow_padrao, 'ciano'); assert.equal(p.score_sempre_visivel, false)
  assert.equal(p.percentil_minimo_usuarios, 5, 'a regra do pacote não deixa baixar de 5')
  assert.equal(parametrosHome({ HOME_GLOW_PADRAO: 'roxo' }).glow_padrao, 'prata', 'valor desconhecido volta ao padrão')
  if (!temBanco) return
  const c = (await home('ANA')).corpo
  assert.equal(c.parametros.glow_padrao, 'prata'); assert.ok(Array.isArray(c.proximos))
})
