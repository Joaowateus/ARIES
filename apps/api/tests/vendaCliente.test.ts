import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clienteNovoSchema, dadosLeadClienteNovo, validarClienteDaVenda } from '../src/lib/vendaCliente'

test('venda sem cliente é recusada', () => {
  const r = validarClienteDaVenda({}, 'DONO')
  assert.equal(r.ok, false)
  if (!r.ok) assert.equal(r.status, 400)
})

test('lead do CRM ou cliente novo, nunca os dois', () => {
  assert.deepEqual(validarClienteDaVenda({ leadId: 'l1' }, 'VENDEDOR'), { ok: true, modo: 'LEAD' })
  const novo = { nomeCliente: 'Cliente Balcão', origemLista: 'LOJA_FISICA' as const }
  assert.deepEqual(validarClienteDaVenda({ clienteNovo: novo }, 'VENDEDOR'), { ok: true, modo: 'NOVO' })
  assert.equal(validarClienteDaVenda({ leadId: 'l1', clienteNovo: novo }, 'DONO').ok, false)
})

test('importação histórica sem cliente é exceção só do dono', () => {
  assert.deepEqual(validarClienteDaVenda({ importacaoHistorica: true }, 'DONO'), { ok: true, modo: 'HISTORICA' })
  const r = validarClienteDaVenda({ importacaoHistorica: true }, 'SUPERVISOR')
  assert.equal(r.ok, false)
  if (!r.ok) assert.equal(r.status, 403)
  assert.equal(validarClienteDaVenda({ importacaoHistorica: true, leadId: 'l1' }, 'DONO').ok, false)
})

test('cliente novo exige nome e origem válida', () => {
  assert.equal(clienteNovoSchema.safeParse({ nomeCliente: 'A', origemLista: 'LOJA_FISICA' }).success, false)
  assert.equal(clienteNovoSchema.safeParse({ nomeCliente: 'Ana', origemLista: 'ANUNCIO' }).success, false)
  for (const origemLista of ['LOJA_FISICA', 'INDICACAO', 'RETORNO_ESPONTANEO']) {
    assert.equal(clienteNovoSchema.safeParse({ nomeCliente: 'Ana', origemLista }).success, true)
  }
})

test('lead do cliente novo nasce fechado, ligado à venda e com origem', () => {
  const agora = new Date('2026-12-17T15:00:00Z')
  const d = dadosLeadClienteNovo({
    usuarioId: 'u1', vendedorId: 'v1', valorVenda: 20000, vendaId: 'venda1', agora,
    clienteNovo: { nomeCliente: '  Ana  ', telefone: ' 91999990000 ', origemLista: 'INDICACAO' },
  })
  assert.equal(d.nomeCliente, 'Ana')
  assert.equal(d.telefone, '91999990000')
  assert.equal(d.estagio, 'FECHADO')
  assert.equal(d.vendaId, 'venda1')
  assert.equal(d.origemLista, 'INDICACAO')
  assert.equal(d.valorNegociacao, 20000)
  assert.equal(d.fechadoEm, agora)
})
