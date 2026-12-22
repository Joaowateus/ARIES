// Foto/vídeo reais da vitrine por unidade na ponte (Oferta, 22/12/2026).
//
// Fonte real: SmMotoEstoque.fotos (String[], a 1ª é a capa) e
// SmMotoEstoque.videoUrl, caminhos da própria API com chave longa
// aleatória (/pro-labore/imagens/<chave>, /pro-labore/videos/<chave>).
// A foto/vídeo é da unidade; não existe galeria separada nem mídia por
// modelo. Regras puras, sem banco/envio:
// - Atrás da flag ESTOQUE_FOTO_PONTE=1 (desligada por padrão; rollback
//   = flag 0/ausente, e a ponte volta a não expor campo nenhum).
// - Só unidade DISPONIVEL expõe mídia (RESERVADA/VENDIDA: fotoUrl null,
//   fotos [], videoUrl null — nunca anunciar mídia de moto que não
//   está à venda).
// - Só caminho da própria API entra; qualquer outro valor (URL externa,
//   página/YouTube, lixo, chave curta) é descartado, nunca repassado.
//   Vídeo externo direto (mp4 https) NÃO sai por aqui até o formato do
//   cadastro ser confirmado e decidido: hoje videoUrl é 0/22.
// - URL absoluta p/ o motor/agente baixar: API_PUBLIC_URL (só https
//   válida, sem credencial) ou o host público da API.
// - Sem mídia válida = null/[] declarados; quem chama segue só com
//   texto curto, sem inventar imagem de biblioteca/modelo/internet.
// - Preço exato, placa e dado pessoal nunca passam por aqui.

const CAMINHO_FOTO_VITRINE = /^\/pro-labore\/imagens\/[A-Za-z0-9_-]{20,40}$/
const CAMINHO_VIDEO_VITRINE = /^\/pro-labore\/videos\/[A-Za-z0-9_-]{20,40}$/
const MAX_FOTOS_POR_UNIDADE = 10
const BASE_PUBLICA_PADRAO = 'https://api.ariessalessystems.app'

export interface MidiaPublicaVitrine {
  /** Capa (1ª foto válida) em URL absoluta, ou null sem foto/sem estoque. */
  fotoUrl: string | null
  /** Galeria da unidade em URLs absolutas (capa primeiro), [] sem foto. */
  fotos: string[]
  /** Vídeo da unidade em URL absoluta, ou null sem vídeo válido. */
  videoUrl: string | null
}

/** Flag da ponte: só o valor exato '1' liga; qualquer outro desliga. */
export function estoqueFotoPonteAtiva(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ESTOQUE_FOTO_PONTE === '1'
}

/** Caminhos válidos da vitrine, sem repetir, na ordem cadastrada (capa 1ª). */
export function caminhosFotoVitrine(fotos: unknown): string[] {
  if (!Array.isArray(fotos)) return []
  const vistos = new Set<string>()
  const validos: string[] = []
  for (const f of fotos) {
    if (typeof f !== 'string' || !CAMINHO_FOTO_VITRINE.test(f) || vistos.has(f)) continue
    vistos.add(f)
    validos.push(f)
    if (validos.length >= MAX_FOTOS_POR_UNIDADE) break
  }
  return validos
}

/** Caminho de vídeo válido da própria API, ou null. */
export function caminhoVideoVitrine(videoUrl: unknown): string | null {
  return typeof videoUrl === 'string' && CAMINHO_VIDEO_VITRINE.test(videoUrl) ? videoUrl : null
}

function basePublicaApi(env: NodeJS.ProcessEnv): string {
  const bruta = env.API_PUBLIC_URL?.trim()
  if (!bruta) return BASE_PUBLICA_PADRAO
  try {
    const url = new URL(bruta)
    // Só https sem credencial/query/fragmento; http, host estranho com
    // credencial ou lixo caem no padrão em vez de vazar URL errada.
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      return BASE_PUBLICA_PADRAO
    }
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
  } catch {
    return BASE_PUBLICA_PADRAO
  }
}

/**
 * Mídia pública da unidade p/ a ponte (GET /estoque): flag ligada, só
 * DISPONIVEL, só caminho da própria API. Flag desligada = {} (nenhum
 * campo novo na resposta, rollback exato do comportamento anterior).
 */
export function midiaPublicaVitrine(
  midia: { fotos: unknown; videoUrl: unknown },
  situacao: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): MidiaPublicaVitrine | Record<string, never> {
  if (!estoqueFotoPonteAtiva(env)) return {}
  if (situacao !== 'DISPONIVEL') return { fotoUrl: null, fotos: [], videoUrl: null }
  const base = basePublicaApi(env)
  const fotos = caminhosFotoVitrine(midia.fotos).map(caminho => `${base}${caminho}`)
  const video = caminhoVideoVitrine(midia.videoUrl)
  return {
    fotoUrl: fotos[0] ?? null,
    fotos,
    videoUrl: video ? `${base}${video}` : null,
  }
}
