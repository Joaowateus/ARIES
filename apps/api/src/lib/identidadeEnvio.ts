// Identidade/assinatura de envio (auditoria 19/12/2026, itens 2-3):
// assinatura é do SERVIDOR, nunca texto livre do agente. O envio comercial
// exige aprovação registrada: token HMAC de uso único (15 min) amarrado a
// pessoa da chave, papel, dona da instância/número remetente, conversa,
// hash do conteúdo exato e chave de idempotência. Conteúdo/destino/
// identidade alterados depois da aprovação invalidam o token; replay da
// mesma idempotência é barrado pela unicidade de providerId/origem.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const APROVACAO_ENVIO_SEGUNDOS = 15 * 60

const segredo = () =>
  process.env.MUSE_PESSOAL_APROVACAO_SEGREDO?.trim()
  || process.env.PRO_LABORE_JWT_SECRET?.trim()
  || process.env.JWT_SECRET?.trim() || ''

export interface ConteudoEnvio {
  conversaId: string
  leadId: string | null
  texto: string | null
  midiaId: string | null
  legenda: string | null
}

/** Hash canônico do conteúdo exato aprovado (ordem fixa, sem ambiguidade). */
export const hashConteudoEnvio = (c: ConteudoEnvio): string =>
  createHash('sha256').update(JSON.stringify([
    c.conversaId, c.leadId ?? '', c.texto ?? '', c.midiaId ?? '', c.legenda ?? '',
  ])).digest('hex')

/** Chave de dedupe gravada em origem/providerId (único no banco). */
export const chaveDedupeEnvio = (usuarioId: string, pessoaChave: string, idempotenciaChave: string): string =>
  `agente:${createHash('sha256').update(`${usuarioId}:${pessoaChave}:${idempotenciaChave}`).digest('hex').slice(0, 48)}`

export interface CargaAprovacaoEnvio {
  v: 1
  usuarioId: string
  pessoaChave: string
  papel: string
  /** Dona da instância/número que vai assinar o envio no WhatsApp. */
  instanciaVendedorId: string
  numeroRemetenteHash: string
  conversaId: string
  hashConteudo: string
  idempotenciaChave: string
  /** Vínculo da aprovação automática (v24/v25): política registrada + gatilho.
   *  Ausente no envio a pedido direto da dona; presente, só o caminho
   *  automático com o mesmo vínculo consegue usar o token. */
  politicaId?: string
  politicaVersao?: number
  mensagemGatilhoId?: string
  aprovadaEm: number
  expiraEm: number
}

export const hashNumeroRemetente = (numero: string): string =>
  createHash('sha256').update(numero.replace(/\D/g, '')).digest('hex').slice(0, 32)

export const mascararNumeroRemetente = (numero: string): string => {
  const d = numero.replace(/\D/g, '')
  return d.length >= 4 ? `** ****-**${d.slice(-4)}` : '**'
}

const assinar = (cargaB64: string): string =>
  createHmac('sha256', segredo()).update(`aprovacao-envio:${cargaB64}`).digest('base64url')

export function emitirTokenAprovacaoEnvio(
  carga: Omit<CargaAprovacaoEnvio, 'v' | 'aprovadaEm' | 'expiraEm'>,
  agora = new Date(),
): { token: string; expiraEm: Date } | null {
  if (!segredo()) return null
  const completa: CargaAprovacaoEnvio = {
    ...carga, v: 1,
    aprovadaEm: agora.getTime(),
    expiraEm: agora.getTime() + APROVACAO_ENVIO_SEGUNDOS * 1000,
  }
  const b64 = Buffer.from(JSON.stringify(completa)).toString('base64url')
  return { token: `${b64}.${assinar(b64)}`, expiraEm: new Date(completa.expiraEm) }
}

export function verificarTokenAprovacaoEnvio(
  token: unknown, agora = new Date(),
): CargaAprovacaoEnvio | null {
  if (!segredo() || typeof token !== 'string') return null
  const [b64, assinatura, ...resto] = token.split('.')
  if (!b64 || !assinatura || resto.length) return null
  const esperada = Buffer.from(assinar(b64))
  const recebida = Buffer.from(assinatura)
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null
  try {
    const carga = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as CargaAprovacaoEnvio
    if (carga.v !== 1 || typeof carga.expiraEm !== 'number' || carga.expiraEm <= agora.getTime()) return null
    return carga
  } catch { return null }
}

/** Confere a carga contra o envio real: qualquer divergência barra. */
export function aprovacaoConfere(
  carga: CargaAprovacaoEnvio,
  esperado: Omit<CargaAprovacaoEnvio, 'v' | 'aprovadaEm' | 'expiraEm'>,
): boolean {
  return carga.usuarioId === esperado.usuarioId
    && carga.pessoaChave === esperado.pessoaChave
    && carga.papel === esperado.papel
    && carga.instanciaVendedorId === esperado.instanciaVendedorId
    && carga.numeroRemetenteHash === esperado.numeroRemetenteHash
    && carga.conversaId === esperado.conversaId
    && carga.hashConteudo === esperado.hashConteudo
    && carga.idempotenciaChave === esperado.idempotenciaChave
    && (carga.politicaId ?? null) === (esperado.politicaId ?? null)
    && (carga.politicaVersao ?? null) === (esperado.politicaVersao ?? null)
    && (carga.mensagemGatilhoId ?? null) === (esperado.mensagemGatilhoId ?? null)
}

/**
 * Identidade do remetente: quem assina é a dona da instância. Vendedora só
 * sai pelo próprio número; dono/Ultron só sai pelo número de outra pessoa
 * declarando emNomeDePessoaId == dona da instância (registrado, nunca
 * implícito/fuzzy). Supervisor idem ao dono.
 */
export function identidadeEnvioValida(args: {
  papel: string
  vendedorIdChave: string | null
  instanciaVendedorId: string
  emNomeDePessoaId: string | null
}): { ok: true } | { ok: false; erro: string } {
  const { papel, vendedorIdChave, instanciaVendedorId, emNomeDePessoaId } = args
  if (emNomeDePessoaId && emNomeDePessoaId !== instanciaVendedorId) {
    return { ok: false, erro: 'IDENTIDADE_DIVERGENTE: emNomeDePessoaId não é a dona da instância/número remetente desta conversa. Nada foi enviado.' }
  }
  if (papel === 'VENDEDOR') {
    if (!vendedorIdChave || vendedorIdChave !== instanciaVendedorId) {
      return { ok: false, erro: 'IDENTIDADE_DIVERGENTE: vendedora só envia pelo próprio WhatsApp comercial. Nada foi enviado.' }
    }
    return { ok: true }
  }
  if (vendedorIdChave && vendedorIdChave === instanciaVendedorId) return { ok: true }
  if (!emNomeDePessoaId) {
    return { ok: false, erro: 'IDENTIDADE_NAO_DECLARADA: envio pelo número de outra pessoa exige emNomeDePessoaId igual à dona da instância (identidade registrada no servidor). Nada foi enviado.' }
  }
  return { ok: true }
}
