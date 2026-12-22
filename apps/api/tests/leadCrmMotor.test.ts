// Fase 0 — lead único do motor + fila do vendedor: regras puras (sem banco).
// Rodar: node --require ts-node/register --test tests/leadCrmMotor.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  MOTIVOS_FILA, alertaSlaFila, chaveContatoFila, chaveIdempotenciaFila, decisaoAssumir,
  decisaoFilaAberta, decisaoResolver, donoRecompra, ehNumeroEquipeExtra,
  leadCrmMotorLigado, mascararMensagemServidor, motivoMaisPrioritario, motivoReabreCliente,
  normalizarTelefoneMotor, operacaoFilaPermitida, pessoaPermitidaLeadMotor,
  pessoasPermitidasLeadMotor, planoCapturaMotor, podeVerItemFila, slaVenceEmFila,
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

// --- Correções do Crítico Automático (22/12/2026) ---

test('rollback drenando: chave desligada barra só entrada; ler/assumir/resolver seguem', () => {
  for (const env of [{}, { LEAD_CRM_MOTOR: '0' }]) {
    assert.equal(operacaoFilaPermitida('ENTRADA', env), false)
    assert.equal(operacaoFilaPermitida('LEITURA', env), true)
    assert.equal(operacaoFilaPermitida('ASSUMIR', env), true)
    assert.equal(operacaoFilaPermitida('RESOLVER', env), true)
  }
  assert.equal(operacaoFilaPermitida('ENTRADA', { LEAD_CRM_MOTOR: '1' }), true)
})

test('allowlist: vazia ninguém entra; só a pessoa listada (prova = só João)', () => {
  assert.equal(pessoaPermitidaLeadMotor('joao', {}), false)
  assert.equal(pessoaPermitidaLeadMotor('joao', { LEAD_CRM_MOTOR_PESSOAS: '' }), false)
  assert.equal(pessoaPermitidaLeadMotor('joao', { LEAD_CRM_MOTOR_PESSOAS: 'joao' }), true)
  assert.equal(pessoaPermitidaLeadMotor('ellen', { LEAD_CRM_MOTOR_PESSOAS: 'joao' }), false)
  assert.equal(pessoaPermitidaLeadMotor('naiza', { LEAD_CRM_MOTOR_PESSOAS: ' joao , ellen ' }), false)
  assert.deepEqual(pessoasPermitidasLeadMotor({ LEAD_CRM_MOTOR_PESSOAS: ' joao , ellen ' }), ['joao', 'ellen'])
})

test('reabertura não duplica: soma ocorrência e motivo só sobe por prioridade', () => {
  assert.deepEqual(decisaoFilaAberta(null, 'CONTATO_NOVO'),
    { acao: 'CRIAR', motivoFinal: 'CONTATO_NOVO', subiuMotivo: false })
  // Mesmo contato volta com compra: mesmo item, motivo sobe.
  assert.deepEqual(decisaoFilaAberta({ motivo: 'INTENCAO_AMBIGUA' }, 'PRONTO_PROPOSTA'),
    { acao: 'SOMAR_OCORRENCIA', motivoFinal: 'PRONTO_PROPOSTA', subiuMotivo: true })
  // Volta com motivo mais fraco: mesmo item, motivo não desce.
  assert.deepEqual(decisaoFilaAberta({ motivo: 'JA_COMPROU' }, 'CONTATO_NOVO'),
    { acao: 'SOMAR_OCORRENCIA', motivoFinal: 'JA_COMPROU', subiuMotivo: false })
  assert.equal(motivoMaisPrioritario('POS_VENDA', 'JA_COMPROU'), 'JA_COMPROU')
  // Chave do contato não depende de motivo/dia/motor: um aberto por contato.
  assert.equal(chaveContatoFila('loja1', '5591999991234'), chaveContatoFila('loja1', '(91) 99999-1234'))
  assert.notEqual(chaveContatoFila('loja1', '91999991234'), chaveContatoFila('loja2', '91999991234'))
})

test('já-comprou/pós-venda nunca cria lead de venda nem cadência; ambíguo sem cadência', () => {
  for (const m of ['JA_COMPROU', 'POS_VENDA'] as const) {
    assert.deepEqual(planoCapturaMotor(m),
      { criarLeadNovo: false, cadencia: false, sinalRetorno: false, reabreCliente: false })
  }
  for (const m of ['INTENCAO_AMBIGUA', 'CONTATO_NOVO'] as const) {
    const p = planoCapturaMotor(m)
    assert.equal(p.criarLeadNovo, true)
    assert.equal(p.cadencia, false) // até o vendedor assumir
    assert.equal(p.reabreCliente, false)
  }
  for (const m of ['INTENCAO_COMPRA', 'PRONTO_PROPOSTA'] as const) {
    assert.deepEqual(planoCapturaMotor(m),
      { criarLeadNovo: true, cadencia: true, sinalRetorno: true, reabreCliente: true })
  }
})

test('recompra não troca dono em silêncio', () => {
  assert.equal(donoRecompra('ellen', 'joao'), 'ellen')
  assert.equal(donoRecompra(null, 'joao'), 'joao')
  assert.equal(donoRecompra(undefined, 'joao'), 'joao')
})

test('máscara no servidor: telefone/CPF/e-mail somem; preço e modelo ficam', () => {
  const m = mascararMensagemServidor('meu numero 91 99999-1234 cpf 123.456.789-09 email a@b.com quero a XRE 300 de 25.900')
  assert.equal(m.includes('99999'), false)
  assert.equal(m.includes('123.456'), false)
  assert.equal(m.includes('a@b.com'), false)
  assert.equal(m.includes('****1234'), true)
  assert.equal(m.includes('XRE 300'), true)
  assert.equal(m.includes('25.900'), true)
  // E a validação já entrega mascarado, mesmo se o motor mandar cru.
  const v = validarEntradaLeadMotor({
    pessoaId: 'joao', telefone: '91999991234', motivo: 'CONTATO_NOVO',
    ultimaMensagemMascarada: 'liga no 91 98888-7777',
  })
  assert.equal(v.ok, true)
  if (v.ok) assert.equal(v.dados.ultimaMensagemMascarada?.includes('98888'), false)
})

test('equipe extra (motor não cadastrado) e SLA sem alerta prometido', () => {
  const env = { LEAD_CRM_MOTOR_NUMEROS_EQUIPE: '5591988887777, 91 97777-6666' }
  assert.equal(ehNumeroEquipeExtra('91988887777', env), true)
  assert.equal(ehNumeroEquipeExtra('(91) 97777-6666', env), true)
  assert.equal(ehNumeroEquipeExtra('91999991234', env), false)
  assert.equal(ehNumeroEquipeExtra('91988887777', {}), false)
  for (const m of MOTIVOS_FILA) assert.equal(alertaSlaFila(m), false)
})
