// Ponte /estoque com foto/vídeo da unidade (Oferta, 22/12/2026):
// atrás de ESTOQUE_FOTO_PONTE=1, só DISPONIVEL, só caminho da própria
// API; sem preço exato/placa/dado pessoal. Regras puras, sem banco.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  caminhoVideoVitrine, caminhosFotoVitrine, estoqueFotoPonteAtiva, midiaPublicaVitrine,
} from '../src/lib/estoqueFotoRegras'

const CAPA = '/pro-labore/imagens/AbCdEfGhIjKlMnOpQrStUv'
const SEGUNDA = '/pro-labore/imagens/ZyXwVuTsRqPoNmLkJiHgFe'
const VIDEO = '/pro-labore/videos/AbCdEfGhIjKlMnOpQrStUv'
const LIGADA = { ESTOQUE_FOTO_PONTE: '1' } as NodeJS.ProcessEnv
const BASE = 'https://api.ariessalessystems.app'

test('flag: só o valor exato 1 liga; ausente/0/outro desliga', () => {
  assert.equal(estoqueFotoPonteAtiva({}), false)
  assert.equal(estoqueFotoPonteAtiva({ ESTOQUE_FOTO_PONTE: '0' }), false)
  assert.equal(estoqueFotoPonteAtiva({ ESTOQUE_FOTO_PONTE: 'true' }), false)
  assert.equal(estoqueFotoPonteAtiva({ ESTOQUE_FOTO_PONTE: ' 1' }), false)
  assert.equal(estoqueFotoPonteAtiva(LIGADA), true)
})

test('flag desligada: nenhum campo novo (rollback exato)', () => {
  for (const env of [{}, { ESTOQUE_FOTO_PONTE: '0' }] as NodeJS.ProcessEnv[]) {
    assert.deepEqual(midiaPublicaVitrine({ fotos: [CAPA], videoUrl: VIDEO }, 'DISPONIVEL', env), {})
  }
})

test('DISPONIVEL com foto e vídeo: capa, galeria na ordem e vídeo absolutos', () => {
  const r = midiaPublicaVitrine({ fotos: [CAPA, SEGUNDA], videoUrl: VIDEO }, 'DISPONIVEL', LIGADA)
  assert.deepEqual(r, {
    fotoUrl: `${BASE}${CAPA}`,
    fotos: [`${BASE}${CAPA}`, `${BASE}${SEGUNDA}`],
    videoUrl: `${BASE}${VIDEO}`,
  })
})

test('RESERVADA/VENDIDA nunca expõe mídia, mesmo com cadastro', () => {
  for (const situacao of ['RESERVADA', 'VENDIDA', null, undefined, '']) {
    assert.deepEqual(
      midiaPublicaVitrine({ fotos: [CAPA], videoUrl: VIDEO }, situacao, LIGADA),
      { fotoUrl: null, fotos: [], videoUrl: null },
    )
  }
})

test('sem mídia válida: null/[] declarados, sem inventar', () => {
  for (const fotos of [[], null, undefined, 'x', [null, 42, '']]) {
    assert.deepEqual(
      midiaPublicaVitrine({ fotos, videoUrl: null }, 'DISPONIVEL', LIGADA),
      { fotoUrl: null, fotos: [], videoUrl: null },
    )
  }
})

test('só caminho da própria API entra: externa, curta, extra e lixo fora', () => {
  const r = midiaPublicaVitrine({
    fotos: [
      'https://exemplo.com/foto.jpg',
      '/pro-labore/imagens/curta',
      '/pro-labore/imagens/AbCdEfGhIjKlMnOpQrStUv/extra',
      '/pro-labore/imagens/AbCdEfGhIjKlMnOpQrStUv?token=1',
      '../segredo',
      CAPA,
      CAPA,
    ],
    videoUrl: 'https://exemplo.com/video.mp4',
  }, 'DISPONIVEL', LIGADA)
  assert.deepEqual(r, { fotoUrl: `${BASE}${CAPA}`, fotos: [`${BASE}${CAPA}`], videoUrl: null })
  assert.deepEqual(caminhosFotoVitrine('não é lista'), [])
})

test('vídeo: só caminho próprio válido; página/YouTube/externo fora', () => {
  assert.equal(caminhoVideoVitrine(VIDEO), VIDEO)
  for (const v of [
    'https://youtube.com/watch?v=abc', 'https://exemplo.com/v.mp4',
    '/pro-labore/videos/curta', '/pro-labore/imagens/AbCdEfGhIjKlMnOpQrStUv',
    '', null, undefined, 42,
  ]) {
    assert.equal(caminhoVideoVitrine(v), null)
  }
})

test('galeria tem teto por unidade', () => {
  const muitas = Array.from({ length: 15 }, (_, i) => `/pro-labore/imagens/Chave${String(i).padStart(20, '0')}`)
  const r = midiaPublicaVitrine({ fotos: muitas, videoUrl: null }, 'DISPONIVEL', LIGADA)
  assert.equal('fotos' in r && r.fotos.length, 10)
})

test('API_PUBLIC_URL https manda na base, sem barra dupla', () => {
  const env = { ESTOQUE_FOTO_PONTE: '1', API_PUBLIC_URL: 'https://api.exemplo.com/' } as NodeJS.ProcessEnv
  const r = midiaPublicaVitrine({ fotos: [CAPA], videoUrl: null }, 'DISPONIVEL', env)
  assert.equal('fotoUrl' in r && r.fotoUrl, `https://api.exemplo.com${CAPA}`)
})

test('API_PUBLIC_URL inválida/http/com credencial cai no padrão', () => {
  for (const apiPublicUrl of [
    'http://api.exemplo.com', 'lixo', 'https://user:pass@api.exemplo.com',
    'https://api.exemplo.com/?token=1',
  ]) {
    const env = { ESTOQUE_FOTO_PONTE: '1', API_PUBLIC_URL: apiPublicUrl } as NodeJS.ProcessEnv
    const r = midiaPublicaVitrine({ fotos: [CAPA], videoUrl: null }, 'DISPONIVEL', env)
    assert.equal('fotoUrl' in r && r.fotoUrl, `${BASE}${CAPA}`)
  }
})
