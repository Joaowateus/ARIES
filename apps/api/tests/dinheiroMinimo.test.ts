// Dinheiro mínimo — regras puras (sem banco, sem produção).
// Rodar: node --require ts-node/register --test tests/dinheiroMinimo.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  calcularIndicadoresDinheiro, custoParaEventoDinheiro, decisaoAvancoDinheiro,
  dinheiroMinimoLigado, mapearMotivoPerdaDinheiro, mapearOrigemDinheiro,
  mqlParaEventoDinheiro, perdaParaEventoDinheiro, vendaParaEventoDinheiro,
} from '../src/lib/dinheiroMinimoRegras'

test('flag desligada por padrão; só DINHEIRO_MINIMO=1 liga (dry-run)', () => {
  assert.equal(dinheiroMinimoLigado({}), false)
  assert.equal(dinheiroMinimoLigado({ DINHEIRO_MINIMO: '0' }), false)
  assert.equal(dinheiroMinimoLigado({ DINHEIRO_MINIMO: 'true' }), false)
  assert.equal(dinheiroMinimoLigado({ DINHEIRO_MINIMO: '1' }), true)
})

test('origem real mapeia; MANUAL/null/LISTA vira desconhecida contada', () => {
  assert.equal(mapearOrigemDinheiro('ANUNCIO'), 'campanha')
  assert.equal(mapearOrigemDinheiro('POST'), 'instagram')
  assert.equal(mapearOrigemDinheiro('DIRECT_COMENTARIO'), 'instagram')
  assert.equal(mapearOrigemDinheiro('LINK_WHATSAPP'), 'whatsapp')
  assert.equal(mapearOrigemDinheiro('INDICACAO'), 'indicacao')
  assert.equal(mapearOrigemDinheiro('LOJA_FISICA'), 'loja')
  assert.equal(mapearOrigemDinheiro('MANUAL'), 'desconhecida')
  assert.equal(mapearOrigemDinheiro(null), 'desconhecida')
})

test('venda: só CONFIRMADA; receita/comissão reais; margem null sem fonte; sem PII', () => {
  const r = vendaParaEventoDinheiro({ id: 'v1', situacao: 'CONFIRMADA', valorVenda: 20000, valorComissao: 600, modelo: 'Titan', lead: { id: 'l1', origemTipo: 'ANUNCIO', origemCampanha: 'c1' } })
  assert.ok('evento' in r)
  if ('evento' in r) {
    assert.equal(r.evento.chave, 'venda:v1')
    assert.equal(r.evento.receitaCentavos, 2000000)
    assert.equal(r.evento.comissaoCentavos, 60000)
    assert.equal(r.evento.margemCentavos, null) // SmMotoEstoque sem valorCompra
    assert.equal(r.evento.origem, 'campanha')
    assert.ok(!JSON.stringify(r.evento).match(/nome|telefone|cpf|placa/i))
  }
  const aguardando = vendaParaEventoDinheiro({ id: 'v2', situacao: 'AGUARDANDO_CONFIRMACAO', valorVenda: 1 })
  assert.ok('recusado' in aguardando && /AGUARDANDO/.test(aguardando.recusado))
  const cancelada = vendaParaEventoDinheiro({ id: 'v3', situacao: 'CANCELADA', valorVenda: 1 })
  assert.ok('recusado' in cancelada)
})

test('perda: motivos reais da jornada e do legado mapeiam; sem motivo = pendência', () => {
  assert.equal(mapearMotivoPerdaDinheiro('ACHOU_CARO'), 'preco_parcela')
  assert.equal(mapearMotivoPerdaDinheiro('RECUSADO_TODOS_BANCOS'), 'sem_credito')
  assert.equal(mapearMotivoPerdaDinheiro('COMPROU_OUTRO_LUGAR'), 'comprou_outro')
  assert.equal(mapearMotivoPerdaDinheiro('PAROU_DE_RESPONDER'), 'sem_resposta')
  assert.equal(mapearMotivoPerdaDinheiro('MOTO_INDISPONIVEL'), 'estoque')
  assert.equal(mapearMotivoPerdaDinheiro('PRECO'), 'preco_parcela') // legado
  assert.equal(mapearMotivoPerdaDinheiro('SEM_MOTIVO'), null)
  assert.equal(mapearMotivoPerdaDinheiro(null), null)
  const sem = perdaParaEventoDinheiro({ id: 'l1', motivoPerda: null, etapa: 'NEGOCIACAO' })
  assert.ok('recusado' in sem && sem.pendencia === 'PERDIDO_SEM_MOTIVO')
  const com = perdaParaEventoDinheiro({ id: 'l2', motivoPerda: 'ACHOU_CARO', estagioPerda: 'NEGOCIACAO', origemTipo: 'ANUNCIO' })
  assert.ok('evento' in com && com.evento.motivoOriginal === 'ACHOU_CARO' && com.evento.etapaPerda === 'NEGOCIACAO')
})

test('avanço: entrar em MQL emite; pular MQL = pendência sem emitir; à vista não é pendência', () => {
  assert.deepEqual(decisaoAvancoDinheiro('LEVANTAMENTO', 'MQL'), { emitirMql: true, pendencia: null })
  assert.deepEqual(decisaoAvancoDinheiro('LEVANTAMENTO', 'NEGOCIACAO'), { emitirMql: false, pendencia: 'PULOU_MQL' })
  assert.deepEqual(decisaoAvancoDinheiro('LEVANTAMENTO', 'NEGOCIACAO', 'A_VISTA'), { emitirMql: false, pendencia: null })
  assert.deepEqual(decisaoAvancoDinheiro('MQL', 'SQL'), { emitirMql: false, pendencia: null })
  assert.deepEqual(decisaoAvancoDinheiro('NEGOCIACAO', 'MQL'), { emitirMql: false, pendencia: null }) // voltar não reemite
  assert.ok('recusado' in mqlParaEventoDinheiro({ id: 'l1', etapa: 'LEAD' }))
  const mql = mqlParaEventoDinheiro({ id: 'l1', etapa: 'MQL', origemTipo: 'ANUNCIO' })
  assert.ok('evento' in mql && mql.evento.chave === 'mql:l1')
})

test('custo: exato com fonte entra; NENHUM/faixa recusado', () => {
  const ok = custoParaEventoDinheiro('u1', { mes: '2026-12', valor: 3000, fonte: 'TRAFEGO' })
  assert.ok('evento' in ok && ok.evento.custoCentavos === 300000 && ok.evento.fonteCusto === 'meta-ads-trafego')
  const manual = custoParaEventoDinheiro('u1', { mes: '2026-12', valor: 1000, fonte: 'MANUAL' })
  assert.ok('evento' in manual && manual.evento.chave === 'custo:u1:2026-12')
  assert.ok('recusado' in custoParaEventoDinheiro('u1', { mes: '2026-12', valor: 0, fonte: 'NENHUM' }))
})

test('indicadores: circuito fecha com custo; sem custo = null honesto; cobertura declarada', () => {
  const ev = (tipo: string, extra: object = {}) => ({
    tipo, origem: 'campanha', motivoPerda: null, receitaCentavos: null,
    margemCentavos: null, comissaoCentavos: null, custoCentavos: null, ...extra,
  }) as never
  const ind = calcularIndicadoresDinheiro([
    ev('mql'), ev('mql'), ev('venda', { receitaCentavos: 2000000 }),
    ev('perda', { motivoPerda: 'preco_parcela' }), ev('custo', { custoCentavos: 100000 }),
  ])
  assert.equal(ind.custoPorMql.valorCentavos, 50000)
  assert.equal(ind.custoPorVenda.valorCentavos, 100000)
  assert.equal(ind.receita.cobertura, '1/1')
  assert.equal(ind.margem.cobertura, '0/1')
  const semCusto = calcularIndicadoresDinheiro([ev('venda', { receitaCentavos: 1, origem: 'desconhecida' })])
  assert.equal(semCusto.custoPorVenda.valorCentavos, null)
  assert.equal(semCusto.origemDesconhecida, 1)
})
