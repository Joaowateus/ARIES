// Item 6 auditoria 19/12/2026: regras puras de vendas/CRM.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  etapaEfetiva, divergenciasEtapaEstagio, normalizarModelo, modeloDaObservacao,
  modeloDaVenda, pendenciasDaVenda, filaMutirao,
} from '../src/lib/vendasCrmQualidade'

test('etapaEfetiva: perdido preserva etapa no banco, mas conta como PERDIDO', () => {
  assert.equal(etapaEfetiva({ etapa: 'LEAD', estagio: 'PERDIDO' }), 'PERDIDO')
  assert.equal(etapaEfetiva({ etapa: 'LEVANTAMENTO', estagio: 'ABORDADO' }), 'LEVANTAMENTO')
  assert.equal(etapaEfetiva({ etapa: 'VENDA', estagio: 'FECHADO' }), 'VENDA')
})

test('divergência: mapa legado não é erro; perdido sem data/etapaPerda é', () => {
  assert.deepEqual(divergenciasEtapaEstagio({ etapa: 'LEVANTAMENTO', estagio: 'ABORDADO' }), [])
  assert.deepEqual(divergenciasEtapaEstagio({ etapa: 'AGENDAMENTO', estagio: 'PROPOSTA' }), [])
  assert.deepEqual(
    divergenciasEtapaEstagio({ etapa: 'LEAD', estagio: 'PERDIDO', perdidoEm: null, estagioPerda: null }),
    ['PERDIDO_SEM_DATA', 'PERDIDO_SEM_ETAPA_PERDA'])
  assert.deepEqual(divergenciasEtapaEstagio({ etapa: 'LEAD', estagio: 'NEGOCIACAO' }), ['ETAPA_ESTAGIO_FORA_DO_MAPA'])
})

test('modeloDaObservacao: só texto curto registrado, nunca template de importação', () => {
  assert.equal(modeloDaObservacao('FAN 160'), 'FAN 160')
  assert.equal(modeloDaObservacao('FZ 250/TWN6J72'), 'FZ 250')
  assert.equal(modeloDaObservacao('Importado do sistema antigo'), null)
  assert.equal(modeloDaObservacao('Convertido do lead pelo dono'), null)
  assert.equal(modeloDaObservacao('cliente pediu para entregar na casa da mae dele'), null)
  assert.equal(normalizarModelo('  biz   125 '), 'BIZ 125')
})

const vendaBase = {
  situacao: 'CONFIRMADA', vendedorId: 'v1', motoId: null, modelo: null,
  cidade: null, origem: null, moto: null,
  lead: { etapa: 'VENDA', estagio: 'FECHADO', modeloInteresse: null, origemTipo: 'DESCONHECIDA' },
}

test('pendenciasDaVenda: lista completa sem inventar preenchimento', () => {
  assert.deepEqual(pendenciasDaVenda(vendaBase), ['SEM_MOTO', 'SEM_MODELO', 'SEM_CIDADE', 'SEM_ORIGEM'])
  assert.deepEqual(pendenciasDaVenda({ ...vendaBase, lead: null }), ['SEM_LEAD', 'SEM_MOTO', 'SEM_MODELO', 'SEM_CIDADE', 'SEM_ORIGEM'])
  assert.deepEqual(pendenciasDaVenda({ ...vendaBase, situacao: 'CANCELADA', lead: null }), [])
})

test('modeloDaVenda: fonte honesta, interesse do lead não vira modelo vendido', () => {
  assert.deepEqual(modeloDaVenda({ modelo: null, moto: null, lead: { etapa: 'VENDA', estagio: 'FECHADO', modeloInteresse: 'cg 160', origemTipo: null } }),
    { modelo: 'CG 160', fonte: 'INTERESSE_DO_LEAD' })
  assert.equal(modeloDaVenda({ modelo: 'pop 110', moto: null, lead: null }).fonte, 'REGISTRADO_NA_VENDA')
})

test('filaMutirao: prioridade por etapa/atraso, teto por dia, perdido vai para encerrar', () => {
  const agora = new Date('2026-12-19T12:00:00Z')
  const f = (id: string, etapa: string, estagio: string, dias: number) => ({
    id, leadId: id, vendedorId: 'v1', etapa, estagio,
    agendadoPara: new Date(agora.getTime() - dias * 86_400_000),
    atualizadoEm: new Date(agora.getTime() - dias * 86_400_000),
  })
  const fila = filaMutirao([f('a', 'LEAD', 'LEAD', 30), f('b', 'PROPOSTA', 'PROPOSTA', 5), f('c', 'LEAD', 'PERDIDO', 40)], 1, agora)
  assert.equal(fila.atacarHoje[0].follow.id, 'b')
  assert.equal(fila.encerrar[0].follow.id, 'c')
  assert.equal(fila.diasEstimados, 2)
})
