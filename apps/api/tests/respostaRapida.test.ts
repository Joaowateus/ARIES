// Doutrina ARIES v27: resposta rápida imediata do servidor (segundos,
// alvo 5-15s), escopo seguro, escalação sem inventar preço/condição.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gerarRespostaRapida } from '../src/lib/respostaRapidaRegras'
import { avaliarEscopoSeguro } from '../src/lib/respostaAutomaticaRegras'

// Sábado 19/12/2026 16:04 em Belém (-03) = 19:04Z.
const TARDE = new Date('2026-12-19T19:04:00Z')
const base = { nomeVendedor: 'João Mateus Costa da Silva', conversaNova: true, agora: TARDE }

test('saudação pura acolhe na hora e pergunta o que procura', () => {
  const r = gerarRespostaRapida({ ...base, texto: 'Opa! Boa tarde', nomeContato: 'Carlos' })
  assert.equal(r.tipo, 'SAUDACAO')
  assert.equal(r.escalar, false)
  assert.match(r.texto, /Boa tarde, Carlos!/)
  assert.equal(avaliarEscopoSeguro(r.texto).seguro, true)
})

test('modelo citado qualifica em cima dele, sem preço', () => {
  const r = gerarRespostaRapida({ ...base, texto: 'quero saber da Fazer 250', nomeContato: null })
  assert.equal(r.tipo, 'QUALIFICACAO')
  assert.match(r.texto, /FAZER 250/)
  assert.equal(avaliarEscopoSeguro(r.texto).seguro, true)
})

test('preço/parcela acolhe e escala, nunca inventa valor', () => {
  const r = gerarRespostaRapida({ ...base, texto: 'qual o preço e a parcela dela?', nomeContato: 'Ana' })
  assert.equal(r.tipo, 'ESCALACAO')
  assert.equal(r.escalar, true)
  assert.equal(r.motivoEscalacao, 'PRECO_OU_CONDICAO')
  assert.doesNotMatch(r.texto, /R\$|\d+\s*(reais|mil)/i)
  assert.match(r.texto, /Mateus/)
})

test('agradecimento responde curto sem escalar', () => {
  const r = gerarRespostaRapida({ ...base, conversaNova: false, texto: 'obrigado!', nomeContato: 'Ana' })
  assert.equal(r.tipo, 'AGRADECIMENTO')
  assert.equal(r.escalar, false)
})

test('nome de perfil que é telefone não vira vocativo', () => {
  const r = gerarRespostaRapida({ ...base, texto: 'oi', nomeContato: '91999998888' })
  assert.doesNotMatch(r.texto, /91999998888/)
})
