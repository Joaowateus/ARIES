// Casos numéricos do pacote da Home (05-criterios-de-aceite-e-testes.md), um a um.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  scoreDe, faixaDoScore, scoreEsperado, notaResposta, minutosComerciais, notaAtividade, acoesValidasPorDia, totalDoDia,
  pctFollowNoPrazo, conversaoDaCoorte, organizacao, constancia, carga, faixasDeAtraso, percentil, correlacaoExibivel,
  scoreCorrigindoPiorEixo, projecao, spearman, riscoDoLead, correlacaoAtrasoConversao, saiDaCoorte, escopoHome, type Acao, type LeadOrganizacao,
} from '../src/lib/homeProducao/formulas'

const L = (s: string) => new Date(`${s}-03:00`) // hora local de Belém

test('score: eixos do exemplo → 61,35 → 61, faixa atenção, delta −14 contra 75 (igual ao simulador)', () => {
  const r = scoreDe({ conversao: 68, atividade: 74, follow_up: 42, resposta: 61, organizacao: 56, constancia: 64 })
  assert.equal(r.bruto, 61.35); assert.equal(r.score, 61); assert.equal(r.faixa, 'ATENCAO')
  assert.equal(r.score! - 75, -14)
})

test('score: arredondamento idêntico ao simulador do pacote nos casos de x,5 (paridade 500/500)', () => {
  // Medidos no simulador-score.html: mesma aritmética (peso inteiro, v × w / 100), inclusive o ponto flutuante.
  assert.equal(scoreDe({ atividade: 30, resposta: 86, follow_up: 20, conversao: 84, organizacao: 63, constancia: 3 }).score, 50)
  assert.equal(scoreDe({ atividade: 99, resposta: 41, follow_up: 23, conversao: 69, organizacao: 53, constancia: 4 }).score, 54)
  assert.equal(scoreDe({ atividade: 78, resposta: 42, follow_up: 31, conversao: 60, organizacao: 85, constancia: 19 }).score, 53)
})

test('score: faixas 85/70/50 e eixo sem amostra sai com peso redistribuído (não vira zero)', () => {
  assert.equal(faixaDoScore(85), 'EXCELENTE'); assert.equal(faixaDoScore(84), 'BOM'); assert.equal(faixaDoScore(70), 'BOM')
  assert.equal(faixaDoScore(69), 'ATENCAO'); assert.equal(faixaDoScore(50), 'ATENCAO'); assert.equal(faixaDoScore(49), 'CRITICO')
  const sem = scoreDe({ conversao: 80, atividade: 80, follow_up: 80, resposta: null, organizacao: 80, constancia: 80 })
  assert.equal(sem.score, 80, 'resposta sem amostra não derruba o score')
  assert.deepEqual(scoreDe({}).score, null)
})

test('esperado: 75, ou 60 nos primeiros 30 dias', () => {
  const agora = L('2026-12-15T10:00')
  assert.equal(scoreEsperado(L('2026-12-01T10:00'), agora), 60)
  assert.equal(scoreEsperado(L('2026-10-01T10:00'), agora), 75)
})

test('atividade: média 22,2/dia com meta 30 → 74; 4ª ação no mesmo lead no dia não conta; automática e sem resultado não contam', () => {
  assert.equal(notaAtividade(22.2, 30), 74)
  const a = (h: string, extra: Partial<Acao> = {}): Acao => ({ leadId: 'L1', tipo: 'follow_up', em: L(`2026-12-15T${h}`), resultado: 'falou', automatica: false, ...extra })
  const dias = acoesValidasPorDia([a('09:00'), a('10:00'), a('11:00'), a('12:00'), a('13:00', { leadId: 'L2', tipo: 'ligacao' }), a('14:00', { leadId: 'L3', automatica: true }), a('15:00', { leadId: 'L4', resultado: null }), a('16:00', { leadId: null })])
  const hoje = dias.get('2026-12-15')
  assert.equal(totalDoDia(hoje), 4, '3 do L1 + 1 do L2')
  assert.deepEqual(hoje, { follow_up: 3, ligacao: 1, mensagem: 0 })
})

test('resposta: mediana 12 min → nota 79 pela curva; pontos 5/15/30/60', () => {
  assert.equal(notaResposta(12), 79)
  assert.equal(notaResposta(5), 100); assert.equal(notaResposta(15), 70); assert.equal(notaResposta(30), 40)
  assert.equal(notaResposta(60), 10); assert.equal(notaResposta(61), 0); assert.equal(notaResposta(2), 100)
})

test('SLA: relógio pausa fora de seg–sáb 8h–18h (America/Belem)', () => {
  // Sábado 17h58 → segunda 8h04: 2 min no sábado + 4 min na segunda = 6 (fora do SLA de 5 por 1 min).
  assert.equal(minutosComerciais(L('2026-12-12T17:58'), L('2026-12-14T08:04')), 6)
  // Domingo 10h → segunda 8h03: 3 min comerciais (dentro do SLA).
  assert.equal(minutosComerciais(L('2026-12-13T10:00'), L('2026-12-14T08:03')), 3)
  // Dentro do horário, conta normal.
  assert.equal(minutosComerciais(L('2026-12-15T09:00'), L('2026-12-15T09:12')), 12)
})

test('follow-up: 50 no prazo de 120 vencidos → 42%; reagendado antes com motivo sai do denominador', () => {
  const v = L('2026-12-10T12:00')
  const noPrazo = Array.from({ length: 50 }, () => ({ vencimento: v, concluidoEm: L('2026-12-10T11:00'), reagendadoAntesComMotivo: false }))
  const atrasados = Array.from({ length: 70 }, () => ({ vencimento: v, concluidoEm: L('2026-12-11T11:00'), reagendadoAntesComMotivo: false }))
  assert.equal(pctFollowNoPrazo([...noPrazo, ...atrasados]).pct, 42)
  const comReagendado = pctFollowNoPrazo([...noPrazo, ...atrasados, { vencimento: v, concluidoEm: null, reagendadoAntesComMotivo: true }])
  assert.equal(comReagendado.vencidos, 120)
  assert.equal(pctFollowNoPrazo([]).pct, null, 'sem follow vencido: sem dados, não zero')
})

test('conversão: 83 → 46 → 15 → 3 dá 55% / 33% / 20% e gargalo Lead→Abordado', () => {
  const c = conversaoDaCoorte({ lead: 83, abordado: 46, negociacao: 15, vendido: 3 })
  assert.deepEqual(c.taxas, [55, 33, 20]); assert.deepEqual(c.metas, [70, 40, 20])
  assert.equal(c.gargalo, 'Lead→Abordado')
  assert.equal(conversaoDaCoorte({ lead: 0, abordado: 0, negociacao: 0, vendido: 0 }).nota, null)
})

test('conversão com descarte: motivo válido sai da coorte; perda sem motivo conta como não convertido', () => {
  assert.equal(saiDaCoorte({ destinoPerda: 'DESCARTADA', motivoPerda: 'NAO_E_LEAD' }), true)
  assert.equal(saiDaCoorte({ destinoPerda: 'ENCERRADA', motivoPerda: 'CONTATO_INVALIDO' }), true, 'contato inválido = engano')
  assert.equal(saiDaCoorte({ destinoPerda: null, motivoPerda: 'DUPLICADO' }), true)
  assert.equal(saiDaCoorte({ destinoPerda: null, motivoPerda: null }), false, 'sem motivo fica na coorte')
  assert.equal(saiDaCoorte({ destinoPerda: 'REATIVACAO_INTERESSE', motivoPerda: 'ACHOU_CARO' }), false, 'perda comercial conta como não convertido')
  // 10 leads, 2 descartados com motivo: a coorte vira 8 e a taxa Lead→Abordado sobe de 40% para 50%.
  const leads = [...Array.from({ length: 4 }, () => ({ destinoPerda: null, motivoPerda: null, abordado: true })), ...Array.from({ length: 4 }, () => ({ destinoPerda: null, motivoPerda: null, abordado: false })), { destinoPerda: 'DESCARTADA', motivoPerda: 'NAO_E_LEAD', abordado: false }, { destinoPerda: null, motivoPerda: 'DUPLICADO', abordado: false }]
  const coorte = leads.filter(l => !saiDaCoorte(l))
  assert.deepEqual(conversaoDaCoorte({ lead: coorte.length, abordado: coorte.filter(l => l.abordado).length, negociacao: 0, vendido: 0 }).taxas[0], 50)
})

test('permissão por papel: vendedor nunca vê equipe nem outra pessoa; gestor alterna e abre só quem é da equipe', () => {
  const equipe = ['ana', 'bia']
  const v = escopoHome({ papel: 'VENDEDOR', vendedorId: 'ana' }, { visao: 'equipe', usuario_id: 'bia' }, equipe)
  assert.deepEqual([v.visao, v.alvo, v.gestor], ['eu', 'ana', false], 'pedido de equipe e de outra pessoa ignorado')
  assert.equal(escopoHome({ papel: 'SDR', vendedorId: 'ana' }, { visao: 'equipe' }, equipe).visao, 'eu')
  const g = escopoHome({ papel: 'SUPERVISOR', vendedorId: 'sup' }, { visao: 'equipe' }, equipe)
  assert.deepEqual([g.visao, g.gestor], ['equipe', true])
  assert.equal(escopoHome({ papel: 'SUPERVISOR', vendedorId: 'sup' }, { usuario_id: 'bia' }, equipe).alvo, 'bia')
  assert.equal(escopoHome({ papel: 'DONO', vendedorId: null }, { usuario_id: 'fora' }, equipe).erro, 404, 'fora da equipe')
  assert.equal(escopoHome({ papel: 'DONO', vendedorId: null }, {}, equipe).alvo, null, 'dono sem produção própria')
})

test('organização: 16/40 · 18/25 · 13/20 · 8/15 → nota 55, maior perda = próxima ação', () => {
  const leads: LeadOrganizacao[] = Array.from({ length: 300 }, (_, i) => ({ temProximaAcao: i < 120, etapaAtualizada: i < 216, dadosCompletos: i < 195, interacaoRegistrada: i < 160 }))
  const o = organizacao(leads)!
  assert.equal(o.nota, 55)
  assert.deepEqual(o.criterios, { proxima_acao: [16, 40], etapa: [18, 25], dados: [13, 20], interacao: [8, 15] })
  assert.equal(o.maiorPerda, 'proxima_acao'); assert.equal(o.semProximaAcao, 180)
  assert.equal(organizacao([]), null)
})

test('constância: dia conta com ≥60% da meta', () => {
  const dias = Array.from({ length: 10 }, (_, i) => ({ dia: `d${i}`, acoes: i < 6 ? 18 : 17 }))
  assert.equal(constancia(dias, 30), 60)
  assert.equal(constancia([], 30), null)
})

test('carga e atraso: 70/18/40 com meta 30 → 4,3 dias, 55% atrasadas, alerta; faixas 8/19/27/16 → 39% até 7 dias', () => {
  const c = carga(70, 18, 40, 30)
  assert.equal(c.total, 128); assert.equal(c.dias_de_fila, 4.3); assert.equal(c.pct_atrasadas, 55); assert.equal(c.alerta, true)
  const dias = [...Array(8).fill(1), ...Array(19).fill(5), ...Array(27).fill(20), ...Array(16).fill(45)]
  const a = faixasDeAtraso(dias)
  assert.deepEqual(a.faixas, [8, 19, 27, 16]); assert.equal(a.pct_ate_7d, 39)
})

test('amostras mínimas: percentil só com 5+ usuários; correlação só com 8+ semanas ou 30+ leads e |r| ≥ 0,3', () => {
  assert.equal(percentil(61, [50, 60, 70, 80]), null)
  assert.equal(percentil(61, [50, 60, 70, 80, 90]), 40)
  assert.equal(correlacaoExibivel(-0.62, 6, 20), false)
  assert.equal(correlacaoExibivel(-0.62, 12, 0), true)
  assert.equal(correlacaoExibivel(-0.2, 12, 0), false)
})

test('correlação atraso × conversão: taxa por faixa, Spearman e só exibe com amostra e |r| ≥ 0,3', () => {
  // 40 leads em 5 semanas: quem foi atendido rápido avança mais (24% · 17% · 9% · 4% do pacote, em escala).
  const leads = [
    ...Array.from({ length: 10 }, (_, i) => ({ atrasoDias: 0, converteu: i < 5, semana: `s${i % 5}` })),
    ...Array.from({ length: 10 }, (_, i) => ({ atrasoDias: 4, converteu: i < 3, semana: `s${i % 5}` })),
    ...Array.from({ length: 10 }, (_, i) => ({ atrasoDias: 15, converteu: i < 1, semana: `s${i % 5}` })),
    ...Array.from({ length: 10 }, (_, i) => ({ atrasoDias: 40, converteu: false, semana: `s${i % 5}` })),
  ]
  const c = correlacaoAtrasoConversao(leads)
  assert.deepEqual(c.conversao_por_faixa_atraso, [50, 30, 10, 0])
  assert.deepEqual(c.qtd_por_faixa, [10, 10, 10, 10])
  assert.ok(c.r! <= -0.3, `r negativo forte (${c.r})`)
  assert.equal(c.amostra_leads, 40); assert.equal(c.exibir, true, '30+ leads e |r| ≥ 0,3')
  const pouca = correlacaoAtrasoConversao(leads.slice(0, 12))
  assert.equal(pouca.exibir, false, '12 leads em 5 semanas: amostra insuficiente')
  const semPadrao = correlacaoAtrasoConversao(Array.from({ length: 40 }, (_, i) => ({ atrasoDias: i, converteu: i % 2 === 0, semana: 's' })))
  assert.equal(semPadrao.exibir, false, '|r| < 0,3: sem padrão claro')
  assert.equal(correlacaoAtrasoConversao([]).conversao_por_faixa_atraso.every(x => x === null), true, 'sem leads: sem dados, não zero')
})

test('cenários: corrigir o pior eixo e projeção do ritmo', () => {
  const eixos = { conversao: 68, atividade: 74, follow_up: 42, resposta: 61, organizacao: 56, constancia: 64 }
  const c = scoreCorrigindoPiorEixo(eixos)
  assert.equal(c.eixo, 'follow_up'); assert.equal(c.score, 71)
  assert.equal(projecao([70, 70, 70, 70, 70, 70, 70]), 70)
  assert.equal(projecao([80, 79, 78, 77, 76, 75, 74, 73]), 43, 'cai 1/dia: 73 − 30 = 43')
  assert.equal(projecao([70, 70]), null, 'pouco histórico: sem projeção')
  assert.equal(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1)
  assert.ok(riscoDoLead(30, 'negociacao', 100, 100) === 100 && riscoDoLead(0, 'negociacao', 100, 100) === 0)
})
