// Transcrição local gratuita (Doutrina v15): regras puras do worker —
// token, lease, backoff/teto de tentativas e validação da conclusão.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  backoffSegundosTranscricao, decidirFalhaTranscricao, extrairTokenWorker,
  leaseSegundosTranscricao, tokenTranscricaoWorkerValido,
  transcricaoWorkerConfigurado, validarConclusaoTranscricao, workerIdValido,
} from '../src/lib/transcricaoWorkerRegras'

test('token do worker: sem configuração nada passa; com token, só o exato', () => {
  const anterior = process.env.TRANSCRICAO_WORKER_TOKEN
  try {
    delete process.env.TRANSCRICAO_WORKER_TOKEN
    assert.equal(transcricaoWorkerConfigurado(), false)
    assert.equal(tokenTranscricaoWorkerValido('qualquer-coisa-bem-longa-aqui'), false)
    process.env.TRANSCRICAO_WORKER_TOKEN = 'curto'
    assert.equal(transcricaoWorkerConfigurado(), false) // token fraco não configura
    process.env.TRANSCRICAO_WORKER_TOKEN = 'token-de-teste-com-mais-de-24-caracteres'
    assert.equal(transcricaoWorkerConfigurado(), true)
    assert.equal(tokenTranscricaoWorkerValido('token-de-teste-com-mais-de-24-caracteres'), true)
    assert.equal(tokenTranscricaoWorkerValido('token-de-teste-com-mais-de-24-caractereX'), false)
    assert.equal(tokenTranscricaoWorkerValido(''), false)
    assert.equal(tokenTranscricaoWorkerValido(null), false)
  } finally {
    if (anterior === undefined) delete process.env.TRANSCRICAO_WORKER_TOKEN
    else process.env.TRANSCRICAO_WORKER_TOKEN = anterior
  }
})

test('extrai token de Bearer ou header próprio; workerId é validado', () => {
  assert.equal(extrairTokenWorker({ authorization: 'Bearer abc' }), 'abc')
  assert.equal(extrairTokenWorker({ 'x-transcricao-worker-token': 'xyz' }), 'xyz')
  assert.equal(extrairTokenWorker({}), null)
  assert.equal(workerIdValido('transcricao-worker-1'), 'transcricao-worker-1')
  assert.equal(workerIdValido('worker_2.oracle'), 'worker_2.oracle')
  assert.equal(workerIdValido(''), null)
  assert.equal(workerIdValido('com espaço'), null)
  assert.equal(workerIdValido('a'.repeat(65)), null)
  assert.equal(workerIdValido(42), null)
})

test('lease proporcional à duração com piso e teto; backoff exponencial', () => {
  assert.equal(leaseSegundosTranscricao(null), 660) // 60s padrão: 60*8+180
  assert.equal(leaseSegundosTranscricao(10), 300) // piso de 5 min
  assert.equal(leaseSegundosTranscricao(60), 660)
  assert.equal(leaseSegundosTranscricao(3600), 1800) // teto de 30 min
  assert.equal(backoffSegundosTranscricao(1), 60)
  assert.equal(backoffSegundosTranscricao(2), 120)
  assert.equal(backoffSegundosTranscricao(3), 240)
  assert.equal(backoffSegundosTranscricao(9), 900)
})

test('falha retenta com backoff até 3 tentativas; definitivo fecha em FALHA', () => {
  const agora = new Date('2026-12-18T22:00:00Z')
  const primeira = decidirFalhaTranscricao(1, false, agora)
  assert.equal(primeira.status, 'PENDENTE')
  assert.equal(primeira.proximaTentativaEm?.getTime(), agora.getTime() + 60_000)
  const segunda = decidirFalhaTranscricao(2, false, agora)
  assert.equal(segunda.status, 'PENDENTE')
  assert.equal(segunda.proximaTentativaEm?.getTime(), agora.getTime() + 120_000)
  assert.deepEqual(decidirFalhaTranscricao(3, false, agora), { status: 'FALHA', proximaTentativaEm: null })
  assert.deepEqual(decidirFalhaTranscricao(1, true, agora), { status: 'FALHA', proximaTentativaEm: null })
})

test('conclusão exige texto; modelo/idioma/duração são saneados', () => {
  assert.equal(validarConclusaoTranscricao({ texto: '   ' }).ok, false)
  assert.equal(validarConclusaoTranscricao({}).ok, false)
  assert.equal(validarConclusaoTranscricao({ texto: 'x'.repeat(100_001) }).ok, false)
  const ok = validarConclusaoTranscricao({
    texto: '  Olá, quero saber da moto.  ', idioma: 'pt',
    modelo: 'faster-whisper-small-int8', duracaoSeg: 12.5,
  })
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.equal(ok.dados.texto, 'Olá, quero saber da moto.')
    assert.equal(ok.dados.idioma, 'pt')
    assert.equal(ok.dados.modelo, 'faster-whisper-small-int8')
    assert.equal(ok.dados.duracaoSeg, 12.5)
  }
  const padrao = validarConclusaoTranscricao({ texto: 'oi', duracaoSeg: -1 })
  assert.equal(padrao.ok, true)
  if (padrao.ok) {
    assert.equal(padrao.dados.modelo, 'faster-whisper-small-int8')
    assert.equal(padrao.dados.idioma, null)
    assert.equal(padrao.dados.duracaoSeg, null)
  }
})
