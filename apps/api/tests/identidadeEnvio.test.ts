// Auditoria 19/12/2026 itens 2-3: identidade/assinatura servidor,
// aprovação registrada, dedupe e OFERTADA nunca sucesso.
import { test } from 'node:test'
import assert from 'node:assert/strict'
process.env.PRO_LABORE_JWT_SECRET = 'segredo-teste-auditoria'
import {
  aprovacaoConfere, chaveDedupeEnvio, emitirTokenAprovacaoEnvio, hashConteudoEnvio,
  hashNumeroRemetente, identidadeEnvioValida, verificarTokenAprovacaoEnvio,
} from '../src/lib/identidadeEnvio'
import { classificacaoLigacao, reportMotorConsistente } from '../src/lib/ligacaoSinalRegras'
import { validarWhatsappAgente } from '../src/lib/centralUltron'

const carga = {
  usuarioId: 'loja1', pessoaChave: 'ellen1', papel: 'VENDEDOR',
  instanciaVendedorId: 'ellen1', numeroRemetenteHash: hashNumeroRemetente('5591999990001'),
  conversaId: 'conv1',
  hashConteudo: hashConteudoEnvio({ conversaId: 'conv1', leadId: 'lead1', texto: 'Oi', midiaId: null, legenda: null }),
  idempotenciaChave: 'envio-12345678',
}

test('aprovação assinada pelo servidor: confere só conteúdo/identidade exatos', () => {
  const agora = new Date('2026-12-19T14:00:00Z')
  const emitido = emitirTokenAprovacaoEnvio(carga, agora)!
  const lida = verificarTokenAprovacaoEnvio(emitido.token, agora)!
  assert.equal(aprovacaoConfere(lida, carga), true)
  // Conteúdo alterado depois da aprovação invalida.
  assert.equal(aprovacaoConfere(lida, { ...carga, hashConteudo: hashConteudoEnvio({ conversaId: 'conv1', leadId: 'lead1', texto: 'Outro', midiaId: null, legenda: null }) }), false)
  // Outra pessoa/instância não usa a aprovação.
  assert.equal(aprovacaoConfere(lida, { ...carga, pessoaChave: 'naiza1', instanciaVendedorId: 'naiza1' }), false)
  // Adulterado e vencido recusados.
  assert.equal(verificarTokenAprovacaoEnvio(emitido.token + 'x', agora), null)
  assert.equal(verificarTokenAprovacaoEnvio(emitido.token, new Date(agora.getTime() + 16 * 60e3)), null)
})

test('identidade: vendedora só próprio número; dono por número alheio só declarado', () => {
  assert.equal(identidadeEnvioValida({ papel: 'VENDEDOR', vendedorIdChave: 'ellen1', instanciaVendedorId: 'ellen1', emNomeDePessoaId: null }).ok, true)
  assert.equal(identidadeEnvioValida({ papel: 'VENDEDOR', vendedorIdChave: 'ellen1', instanciaVendedorId: 'joao1', emNomeDePessoaId: 'joao1' }).ok, false)
  assert.equal(identidadeEnvioValida({ papel: 'DONO', vendedorIdChave: null, instanciaVendedorId: 'ellen1', emNomeDePessoaId: null }).ok, false)
  assert.equal(identidadeEnvioValida({ papel: 'DONO', vendedorIdChave: null, instanciaVendedorId: 'ellen1', emNomeDePessoaId: 'ellen1' }).ok, true)
  assert.equal(identidadeEnvioValida({ papel: 'DONO', vendedorIdChave: null, instanciaVendedorId: 'ellen1', emNomeDePessoaId: 'naiza1' }).ok, false)
})

test('dedupe e validação: idempotência obrigatória, assinatura livre recusada', () => {
  assert.equal(chaveDedupeEnvio('loja1', 'ellen1', 'k1'), chaveDedupeEnvio('loja1', 'ellen1', 'k1'))
  assert.notEqual(chaveDedupeEnvio('loja1', 'ellen1', 'k1'), chaveDedupeEnvio('loja1', 'naiza1', 'k1'))
  assert.equal(validarWhatsappAgente({ pedidoDona: true, leadId: 'l1', texto: 'Oi' }).ok, false)
  assert.equal(validarWhatsappAgente({ pedidoDona: true, leadId: 'l1', texto: 'Oi', idempotenciaChave: 'envio-12345678', assinatura: 'Ellen' }).ok, false)
  assert.equal(validarWhatsappAgente({ pedidoDona: true, leadId: 'l1', texto: 'Oi', idempotenciaChave: 'envio-12345678' }).ok, true)
})

test('ligação: OFERTADA nunca sucesso; sucesso só ATENDIDA com toque provado', () => {
  assert.deepEqual(classificacaoLigacao('OFERTADA', { tocou: true }),
    { sucesso: false, tocouComprovado: false, classificacao: 'OFERTADA_HISTORICA_NAO_E_LIGACAO' })
  assert.equal(classificacaoLigacao('PENDENTE_MOTOR', {}).sucesso, false)
  assert.equal(classificacaoLigacao('ATENDIDA', {}).sucesso, false)
  assert.equal(classificacaoLigacao('ATENDIDA', { tocou: true }).sucesso, true)
  assert.equal(classificacaoLigacao('RECUSADA', { tocou: true }).classificacao, 'TOCOU_RECUSADA')
  assert.equal(reportMotorConsistente('ATENDIDA', false, []).ok, false)
  assert.equal(reportMotorConsistente('TOCANDO', undefined, []).ok, false)
  assert.equal(reportMotorConsistente('TOCANDO', undefined, ['ringing']).ok, true)
  assert.equal(reportMotorConsistente('FALHA_MOTOR', true, []).ok, false)
})
