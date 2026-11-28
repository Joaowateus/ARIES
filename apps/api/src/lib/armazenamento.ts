// Armazenamento de arquivos do Pró-Labore. As imagens (ImagemUpload) e as
// mídias das conversas vão, nesta ordem de preferência:
// 1. para o Supabase Storage (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY; bucket
//    privado aries-arquivos, criado sozinho): 1 GB no plano gratuito, fora dos
//    500 MB do banco;
// 2. para o Vercel Blob (BLOB_READ_WRITE_TOKEN, ou BLOB_STORE_ID + OIDC);
// 3. sem nenhum dos dois, para o próprio Postgres.
// São servidas por GET /pro-labore/imagens/:chave com uma chave longa e
// aleatória (a tag <img> não manda o login); o endereço do arquivo nunca sai
// da API. No banco, blobAcesso diz onde está: supabase | private | public.
import crypto from 'crypto'
import { get, put } from '@vercel/blob'
import { prisma } from './prisma'
import { logger } from './logger'

export const tokenBlob = () => process.env.BLOB_READ_WRITE_TOKEN?.trim() || null
// Blob ligado ao projeto: pela chave antiga (BLOB_READ_WRITE_TOKEN) ou pelo jeito novo da Vercel
// (BLOB_STORE_ID + a credencial OIDC que a própria Vercel injeta em cada chamada).
export const vercelBlobConfigurado = () => !!(tokenBlob() || process.env.BLOB_STORE_ID?.trim())
const credencial = () => (tokenBlob() ? { token: tokenBlob()! } : {})
const EXTENSAO: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }

// --- Supabase Storage (API REST, sem dependência nova) ---
const BUCKET = 'aries-arquivos'
const supabase = () => {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, ''), chave = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  return url && chave ? { url, chave } : null
}
export const supabaseConfigurado = () => !!supabase()
/** Algum armazenamento de arquivos fora do banco. */
export const blobConfigurado = () => supabaseConfigurado() || vercelBlobConfigurado()
// Chave nova (sb_secret_...) vai só no apikey; a antiga (JWT service_role) vai também como Bearer.
const cabecalhos = (chave: string) => ({ apikey: chave, ...(chave.startsWith('sb_') ? {} : { Authorization: `Bearer ${chave}` }) })
const caminhoSeguro = (c: string) => c.split('/').map(encodeURIComponent).join('/')
let bucketPronto = false

/**
 * O que a recusa do Supabase quer dizer, em português. 402 é o mais importante: o projeto passou de
 * uma cota do plano (espaço de arquivos ou tráfego de download do mês) e o Supabase bloqueia o
 * armazenamento — gravar e, em geral, ler — até liberar espaço, mudar de plano ou o ciclo virar.
 */
export function explicarRecusaSupabase(status: number, texto = '', acao = 'recusou o arquivo'): string {
  if (status === 402 || /quota|exceed|restricted|payment/i.test(texto) && status >= 400 && status !== 413) return `O Supabase bloqueou o armazenamento de arquivos (${status}): o projeto passou de uma cota do plano (espaço de arquivos ou tráfego de download do mês). Veja em supabase.com › o projeto › Usage. Libere espaço ou mude de plano; no plano gratuito, o bloqueio de tráfego sai quando o ciclo do mês vira.`
  if (status === 413 || /maximum allowed size|too large/i.test(texto)) return `O Supabase ${acao}: arquivo maior que o limite por arquivo do projeto (${status}). No plano gratuito o limite é 50 MB.`
  if (status === 401 || status === 403) return `O Supabase ${acao} (${status}): a chave do armazenamento (SUPABASE_SERVICE_ROLE_KEY) não vale ou não tem permissão.`
  return `O Supabase ${acao} (${status})${texto ? `: ${texto.slice(0, 150)}` : ''}`
}

/** Garante o bucket: confere se já existe; só cria se não existir. Nunca impede a tentativa de gravar. */
async function criarBucket(s: { url: string; chave: string }) {
  const existe = await fetch(`${s.url}/storage/v1/bucket/${BUCKET}`, { headers: cabecalhos(s.chave) }).catch(() => null)
  if (existe?.ok) { bucketPronto = true; return }
  if (existe && existe.status !== 404 && existe.status !== 400) return // ex.: 402 — a gravação mostra o motivo
  const r = await fetch(`${s.url}/storage/v1/bucket`, { method: 'POST', headers: { ...cabecalhos(s.chave), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }) }).catch(() => null)
  if (!r) return
  const texto = r.ok ? '' : await r.text().catch(() => '')
  if (r.ok || r.status === 409 || /already exists|Duplicate/i.test(texto)) { bucketPronto = true; return }
  logger.warn({ status: r.status, texto: texto.slice(0, 200) }, 'armazenamento: não criou o bucket')
}

async function gravarNoSupabase(caminho: string, mime: string, dados: Buffer): Promise<string> {
  const s = supabase()!
  const enviar = () => fetch(`${s.url}/storage/v1/object/${BUCKET}/${caminhoSeguro(caminho)}`, { method: 'POST', headers: { ...cabecalhos(s.chave), 'Content-Type': mime, 'x-upsert': 'true' }, body: new Uint8Array(dados) })
  if (!bucketPronto) await criarBucket(s)
  let r = await enviar()
  if (r.status === 404 || r.status === 400) {
    const texto = await r.text().catch(() => '')
    if (/bucket/i.test(texto)) { bucketPronto = false; await criarBucket(s); r = await enviar() } else throw new Error(explicarRecusaSupabase(r.status, texto))
  }
  if (!r.ok) throw new Error(explicarRecusaSupabase(r.status, await r.text().catch(() => '')))
  return `supabase://${BUCKET}/${caminho}`
}

async function lerDoSupabase(endereco: string): Promise<Buffer | null> {
  const s = supabase()
  if (!s) return null
  const caminho = endereco.replace(/^supabase:\/\//, '')
  const r = await fetch(`${s.url}/storage/v1/object/${caminhoSeguro(caminho)}`, { headers: cabecalhos(s.chave) })
  return r.ok ? Buffer.from(await r.arrayBuffer()) : null
}

/** A última recusa do armazenamento (para explicar na tela o que falta). */
export let ultimoErroBlob: string | null = null

export type Guardado = { blobUrl: string; blobAcesso: 'supabase' | 'private' | 'public' }

/** Grava fora do banco; null = sem armazenamento configurado ou recusado (o arquivo fica no banco). */
export async function gravarNoBlob(caminho: string, mime: string, dados: Buffer, opcoes: { soSupabase?: boolean } = {}): Promise<Guardado | null> {
  if (supabaseConfigurado()) {
    try {
      return { blobUrl: await gravarNoSupabase(`${caminho.replace(/\.[a-z0-9]+$/, '')}-${crypto.randomBytes(6).toString('hex')}${caminho.match(/\.[a-z0-9]+$/)?.[0] ?? ''}`, mime, dados), blobAcesso: 'supabase' }
    } catch (e) {
      ultimoErroBlob = e instanceof Error ? e.message.slice(0, 200) : String(e)
      logger.warn({ err: e }, 'armazenamento: o Supabase recusou o arquivo')
      if (opcoes.soSupabase) return null
    }
  }
  if (opcoes.soSupabase || !vercelBlobConfigurado()) return null
  for (const acesso of ['private', 'public'] as const) {
    try {
      const r = await put(caminho, dados, { access: acesso, ...credencial(), contentType: mime, addRandomSuffix: true })
      return { blobUrl: r.url, blobAcesso: acesso }
    } catch (e) {
      ultimoErroBlob = e instanceof Error ? e.message.slice(0, 200) : String(e)
      logger.warn({ err: e, acesso }, 'armazenamento: o Blob recusou o arquivo')
    }
  }
  return null
}

/** Lê de onde o arquivo estiver (Supabase, Blob privado com credencial, Blob público direto). */
export async function lerDoBlob(blobUrl: string, blobAcesso: string | null): Promise<Buffer | null> {
  if (blobAcesso === 'supabase' || blobUrl.startsWith('supabase://')) return lerDoSupabase(blobUrl)
  if (blobAcesso === 'private') {
    const r = await get(blobUrl, { access: 'private', ...credencial() })
    if (!r || r.statusCode !== 200) return null
    return Buffer.from(await new Response(r.stream).arrayBuffer())
  }
  const r = await fetch(blobUrl)
  return r.ok ? Buffer.from(await r.arrayBuffer()) : null
}

/** Grava uma imagem já validada e devolve a chave. */
export async function criarImagem(usuarioId: string, mime: string, dados: Buffer): Promise<string> {
  const chave = crypto.randomBytes(18).toString('base64url')
  const blob = await gravarNoBlob(`imagens/${usuarioId}/${chave}.${EXTENSAO[mime] ?? 'bin'}`, mime, dados)
  await prisma.imagemUpload.create({ data: { chave, usuarioId, mime, tamanho: dados.length, ...(blob ?? { dados }) } })
  return chave
}

/** O arquivo de uma imagem pela chave, onde quer que esteja. */
export async function imagemPorChave(chave: string): Promise<{ mime: string; dados: Buffer } | null> {
  const img = await prisma.imagemUpload.findUnique({ where: { chave }, select: { mime: true, dados: true, blobUrl: true, blobAcesso: true } })
  if (!img) return null
  if (img.dados) return { mime: img.mime, dados: Buffer.from(img.dados) }
  if (!img.blobUrl) return null
  const dados = await lerDoBlob(img.blobUrl, img.blobAcesso).catch(() => null)
  return dados ? { mime: img.mime, dados } : null
}

// Tipo pelo conteúdo, não pelo que a origem diz. SVG fica de fora de
// propósito: aberto direto no endereço da API, poderia rodar script.
export function tipoPelaAssinatura(b: Buffer): string | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (b.length > 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp'
  if (b.length > 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString('ascii'))) return 'image/gif'
  return null
}

// Guarda uma imagem e devolve o caminho público (relativo à API), ou null
// se o conteúdo não for uma imagem aceita.
export async function guardarImagem(usuarioId: string, dados: Buffer): Promise<string | null> {
  const mime = tipoPelaAssinatura(dados)
  if (!mime) return null
  return `/pro-labore/imagens/${await criarImagem(usuarioId, mime, dados)}`
}

// Lê de volta uma imagem guardada (para mandar no WhatsApp, por exemplo).
const CAMINHO_IMAGEM = /^\/pro-labore\/imagens\/([A-Za-z0-9_-]{20,40})$/
export function chaveDaImagem(caminho: string): string | null {
  return caminho.match(CAMINHO_IMAGEM)?.[1] ?? null
}
export async function lerImagem(caminho: string): Promise<{ mime: string; dados: Buffer } | null> {
  const chave = chaveDaImagem(caminho)
  if (!chave) return null
  return imagemPorChave(chave)
}

// Baixa uma imagem de uma URL (com prazo e limite de tamanho) e guarda.
const MAX_MINIATURA = 1.5 * 1024 * 1024
export async function baixarEGuardarImagem(usuarioId: string, url: string, prazoMs = 6000): Promise<string | null> {
  const controle = new AbortController()
  const timer = setTimeout(() => controle.abort(), prazoMs)
  try {
    const res = await fetch(url, { signal: controle.signal })
    if (!res.ok) return null
    const dados = Buffer.from(await res.arrayBuffer())
    if (!dados.length || dados.length > MAX_MINIATURA) return null
    return await guardarImagem(usuarioId, dados)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

// --- Arquivos de sistema (cópia de segurança): caminho exato, só no Supabase ---

export async function gravarArquivoSistema(caminho: string, mime: string, dados: Buffer) {
  if (!supabaseConfigurado()) throw new Error('O armazenamento do Supabase não está configurado (SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY)')
  return gravarNoSupabase(caminho, mime, dados)
}
export async function lerArquivoSistema(endereco: string) {
  return lerDoSupabase(endereco)
}
/** Link temporário (assinado) para baixar um arquivo privado sem a chave. */
export async function linkTemporario(endereco: string, segundos: number): Promise<string> {
  const s = supabase()
  if (!s) throw new Error('O armazenamento do Supabase não está configurado')
  const caminho = endereco.replace(/^supabase:\/\//, '')
  const r = await fetch(`${s.url}/storage/v1/object/sign/${caminhoSeguro(caminho)}`, { method: 'POST', headers: { ...cabecalhos(s.chave), 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: segundos }) })
  if (!r.ok) throw new Error(explicarRecusaSupabase(r.status, await r.text().catch(() => ''), 'recusou o link'))
  const j = (await r.json()) as { signedURL?: string; signedUrl?: string }
  const rel = j.signedURL ?? j.signedUrl
  if (!rel) throw new Error('Supabase não devolveu o link')
  return /^https?:/.test(rel) ? rel : `${s.url}/storage/v1${rel.startsWith('/') ? '' : '/'}${rel}`
}

// --- Upload direto do navegador e links assinados (vídeos grandes do Disparo) ---
// A Vercel aceita pedidos de até 4,5 MB: arquivo maior vai do navegador direto para o Supabase por um
// link de envio assinado (só serve para aquele caminho, por 2 h). O endereço do armazenamento continua
// privado; a leitura usa links temporários.

async function garantirBucket() {
  const s = supabase()
  if (!s) throw new Error('O armazenamento do Supabase não está configurado')
  if (!bucketPronto) await criarBucket(s)
  return s
}

/** Link para o navegador enviar o arquivo direto ao armazenamento (PUT com o corpo do arquivo). */
export async function linkDeEnvio(caminho: string): Promise<{ url: string; endereco: string }> {
  const s = await garantirBucket()
  const r = await fetch(`${s.url}/storage/v1/object/upload/sign/${BUCKET}/${caminhoSeguro(caminho)}`, { method: 'POST', headers: { ...cabecalhos(s.chave), 'Content-Type': 'application/json', 'x-upsert': 'true' }, body: '{}' })
  if (!r.ok) throw new Error(explicarRecusaSupabase(r.status, await r.text().catch(() => ''), 'recusou o link de envio'))
  const j = (await r.json()) as { url?: string }
  if (!j.url) throw new Error('Supabase não devolveu o link de envio')
  return { url: /^https?:/.test(j.url) ? j.url : `${s.url}/storage/v1${j.url.startsWith('/') ? '' : '/'}${j.url}`, endereco: `supabase://${BUCKET}/${caminho}` }
}

/** Vários links temporários de leitura numa chamada só (null para o que não deu). */
export async function linksTemporarios(enderecos: string[], segundos: number): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const s = supabase()
  const doBucket = [...new Set(enderecos.filter(e => e.startsWith(`supabase://${BUCKET}/`)))]
  if (!s || !doBucket.length) return out
  const caminhos = doBucket.map(e => e.slice(`supabase://${BUCKET}/`.length))
  const r = await fetch(`${s.url}/storage/v1/object/sign/${BUCKET}`, { method: 'POST', headers: { ...cabecalhos(s.chave), 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: segundos, paths: caminhos }) })
  if (!r.ok) return out
  const lista = (await r.json()) as Array<{ path?: string; signedURL?: string; signedUrl?: string; error?: string | null }>
  for (const it of lista) {
    const rel = it.signedURL ?? it.signedUrl
    if (!it.path || !rel || it.error) continue
    out.set(`supabase://${BUCKET}/${it.path}`, /^https?:/.test(rel) ? rel : `${s.url}/storage/v1${rel.startsWith('/') ? '' : '/'}${rel}`)
  }
  return out
}

/** Os primeiros bytes e o tamanho total de um arquivo do armazenamento (confere o tipo sem baixar tudo). */
export async function inicioDoArquivo(endereco: string, bytes = 64): Promise<{ inicio: Buffer; tamanho: number | null } | null> {
  const s = supabase()
  if (!s || !endereco.startsWith('supabase://')) return null
  const caminho = endereco.replace(/^supabase:\/\//, '')
  const r = await fetch(`${s.url}/storage/v1/object/${caminhoSeguro(caminho)}`, { headers: { ...cabecalhos(s.chave), Range: `bytes=0-${bytes - 1}` } })
  if (!r.ok) return null
  const total = r.headers.get('content-range')?.match(/\/(\d+)$/)?.[1] ?? (r.status === 200 ? r.headers.get('content-length') : null)
  const inicio = Buffer.from(await r.arrayBuffer()).subarray(0, bytes)
  return { inicio, tamanho: total ? Number(total) : null }
}

/** Grava num caminho exato do bucket (partes do envio em pedaços e o arquivo montado). */
export async function gravarExato(caminho: string, mime: string, dados: Buffer): Promise<string> {
  await garantirBucket()
  return gravarNoSupabase(caminho, mime, dados)
}

/** Remove arquivos temporários (partes de um envio já montado). Nunca usado para arquivos do usuário. */
export async function removerTemporarios(enderecos: string[]): Promise<void> {
  const s = supabase()
  if (!s || !enderecos.length) return
  const caminhos = enderecos.filter(e => e.startsWith(`supabase://${BUCKET}/disparo-partes/`)).map(e => e.slice(`supabase://${BUCKET}/`.length))
  if (!caminhos.length) return
  await fetch(`${s.url}/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers: { ...cabecalhos(s.chave), 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: caminhos }) }).catch(() => undefined)
}

/**
 * Teste real do armazenamento (Configurações › Espaço): lê o bucket e grava um arquivo de 2 bytes
 * (sempre o mesmo caminho, sobrescrito). Diz se está tudo certo, bloqueado pela cota (402) ou com erro.
 */
export async function testarArmazenamento(): Promise<{ situacao: 'OK' | 'BLOQUEADO' | 'ERRO' | 'SEM_CONFIG'; leitura: number | null; gravacao: number | null; mensagem: string }> {
  const s = supabase()
  if (!s) return { situacao: 'SEM_CONFIG', leitura: null, gravacao: null, mensagem: 'O armazenamento do Supabase não está configurado (SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY): os arquivos ficam no banco ou no Vercel Blob.' }
  const ler = await fetch(`${s.url}/storage/v1/bucket/${BUCKET}`, { headers: cabecalhos(s.chave) }).catch(() => null)
  const gravar = await fetch(`${s.url}/storage/v1/object/${BUCKET}/diagnostico/teste.txt`, { method: 'POST', headers: { ...cabecalhos(s.chave), 'Content-Type': 'text/plain', 'x-upsert': 'true' }, body: 'ok' }).catch(() => null)
  const textoG = gravar && !gravar.ok ? await gravar.text().catch(() => '') : ''
  const textoL = ler && !ler.ok ? await ler.text().catch(() => '') : ''
  if (!ler && !gravar) return { situacao: 'ERRO', leitura: null, gravacao: null, mensagem: 'O Supabase não respondeu (rede ou endereço SUPABASE_URL).' }
  if (gravar?.ok) { bucketPronto = true; return { situacao: 'OK', leitura: ler?.status ?? null, gravacao: gravar.status, mensagem: 'Gravando e lendo normalmente.' } }
  const st = gravar?.status ?? ler!.status
  const bloqueado = st === 402 || ler?.status === 402 || /quota|exceed|restricted|payment/i.test(`${textoG} ${textoL}`)
  if (gravar?.status === 404 && /bucket/i.test(textoG)) return { situacao: 'ERRO', leitura: ler?.status ?? null, gravacao: gravar.status, mensagem: 'O bucket aries-arquivos ainda não existe: ele é criado sozinho na primeira gravação.' }
  return { situacao: bloqueado ? 'BLOQUEADO' : 'ERRO', leitura: ler?.status ?? null, gravacao: gravar?.status ?? null, mensagem: explicarRecusaSupabase(bloqueado ? 402 : st, textoG || textoL, 'recusou a gravação de teste') }
}
