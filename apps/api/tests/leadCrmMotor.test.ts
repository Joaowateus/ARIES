// Fase 0 — lead único do motor + fila do vendedor: regras puras (sem banco).
// Rodar: node --require ts-node/register --test tests/leadCrmMotor.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  chaveIdempotenciaFila, decisaoAssumir, decisaoResolver, leadCrmMotorLigado,
  motivoReabreCliente, normalizarTelefoneMotor, podeVerItemFila, slaVenceEmFila,
  telefoneMascarado, validarEntradaLeadMotor,
} from '../src/lib/leadCrmMotorRegras'

test('flag desligada por padrão; só LEAD_CRM_MOTOR=1 liga', () => {
  assert.equal(leadCrmMotorLigado({}), false)
  assert.equal(leadCrmMotorLigado({ LEAD_CRM_MOTOR: '0' }), false)
  assert.equal(leadCrmMotorLigado({ LEAD_CRM_MOTOR: 'true' }), false)
  assert.equal(leadCrmMotorLigado({ LEAD_CRM_MOTOR: '1' }), true)
})

test('normalização e máscara nunca expõem o número inteiro', () => {
  assert.equal(normalizarTelefoneMotor('+55 (91) 99999-1234'), '91999991234')
  assert.equal(normalizarTelefoneMotor('(91) 99999-1234'), '91999991234')
  assert.equal(telefoneMascarado('5591999991234'), '****1234')
})

test('idempotência: mesmo contato/motivo/dia = mesma chave entre motores', () => {
  const seg = new Date('2026-12-21T13:00:00Z') // seg 10h Belem
  const a = chaveIdempotenciaFila('loja1', '5591999991234', 'INTENCAO_AMBIGUA', seg)
  const b = chaveIdempotenciaFila('loja1', '(91) 99999-1234', 'INTENCAO_AMBIGUA', new Date('2026-12-21T20:00:00Z'))
  assert.equal(a, b)
  assert.notEqual(a, chaveIdempotenciaFila('loja1', '91999991234', 'JA_COMPROU', seg))
  assert.notEqual(a, chaveIdempotenciaFila('loja1', '91999991234', 'INTENCAO_AMBIGUA', new Date('2026-12-22T13:00:00Z')))
})

test('SLA 5min seg–sáb 8–18 Belem; fora vence 08:05 do próximo dia útil', () => {
  // seg 21/12/2026 10h Belem = 13Z -> +5min
  assert.equal(slaVenceEmFila(new Date('2026-12-21T13:00:00Z')).toISOString(), '2026-12-21T13:05:00.000Z')
  // sáb 19/12 17h Belem = 20Z -> dentro, +5min
  assert.equal(slaVenceEmFila(new Date('2026-12-19T20:00:00Z')).toISOString(), '2026-12-19T20:05:00.000Z')
  // sáb 19h Belem -> seg 08:05 Belem = 11:05Z
  assert.equal(slaVenceEmFila(new Date('2026-12-19T22:00:00Z')).toISOString(), '2026-12-21T11:05:00.000Z')
  // domingo 10h Belem -> seg 08:05 Belem
  assert.equal(slaVenceEmFila(new Date('2026-12-20T13:00:00Z')).toISOString(), '2026-12-21T11:05:00.000Z')
  // seg 07h Belem (antes de abrir) -> hoje 08:05 Belem
  assert.equal(slaVenceEmFila(new Date('2026-12-21T10:00:00Z')).toISOString(), '2026-12-21T11:05:00.000Z')
  // seg 18h30 Belem -> ter 08:05 Belem
  assert.equal(slaVenceEmFila(new Date('2026-12-21T21:30:00Z')).toISOString(), '2026-12-22T11:05:00.000Z')
})

test('validação da entrada: enums fechados e telefone com DDD', () => {
  const ok = validarEntradaLeadMotor({ pessoaId: 'v1', telefone: '5591999991234', motivo: 'JA_COMPROU' })
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.equal(ok.dados.telefone, '91999991234')
    assert.equal(ok.dados.origem, 'WHATSAPP_MOTOR')
  }
  assert.equal(validarEntradaLeadMotor({ telefone: '91999991234', motivo: 'JA_COMPROU' }).ok, false)
  assert.equal(validarEntradaLeadMotor({ pessoaId: 'v1', telefone: '999991234', motivo: 'JA_COMPROU' }).ok, false)
  assert.equal(validarEntradaLeadMotor({ pessoaId: 'v1', telefone: '91999991234', motivo: 'OUTRO' }).ok, false)
  assert.equal(validarEntradaLeadMotor({ pessoaId: 'v1', telefone: '91999991234', motivo: 'CONTATO_NOVO', origem: 'X' }).ok, false)
})

test('pós-venda/já-comprou não reabrem cliente; compra reabre', () => {
  assert.equal(motivoReabreCliente('JA_COMPROU'), false)
  assert.equal(motivoReabreCliente('POS_VENDA'), false)
  assert.equal(motivoReabreCliente('INTENCAO_AMBIGUA'), false)
  assert.equal(motivoReabreCliente('INTENCAO_COMPRA'), true)
  assert.equal(motivoReabreCliente('PRONTO_PROPOSTA'), true)
})

test('fila por papel, assumir 409 e resolver só quem assumiu/gestão', () => {
  const item = { status: 'AGUARDANDO', vendedorId: 'ellen', assumidoPorId: null }
  assert.equal(podeVerItemFila(item, { gestao: true, vendedorId: null }), true)
  assert.equal(podeVerItemFila(item, { gestao: false, vendedorId: 'ellen' }), true)
  assert.equal(podeVerItemFila(item, { gestao: false, vendedorId: 'naiza' }), false)

  assert.deepEqual(decisaoAssumir(item, 'ellen'), { ok: true, jaEraMeu: false })
  const assumido = { status: 'ASSUMIDO', vendedorId: 'ellen', assumidoPorId: 'ellen' }
  assert.deepEqual(decisaoAssumir(assumido, 'ellen'), { ok: true, jaEraMeu: true })
  assert.deepEqual(decisaoAssumir(assumido, 'naiza'), { ok: false, status: 409, assumidoPorId: 'ellen' })

  assert.deepEqual(decisaoResolver(assumido, { gestao: false, id: 'ellen' }), { ok: true, jaResolvido: false })
  assert.deepEqual(decisaoResolver(assumido, { gestao: false, id: 'naiza' }), { ok: false, status: 409 })
  assert.deepEqual(decisaoResolver(assumido, { gestao: true, id: 'dono' }), { ok: true, jaResolvido: false })
  assert.deepEqual(
    decisaoResolver({ status: 'RESOLVIDO', vendedorId: 'ellen', assumidoPorId: 'ellen' }, { gestao: false, id: 'naiza' }),
    { ok: true, jaResolvido: true },
  )
})
