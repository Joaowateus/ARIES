// Cliente da Evolution API (v2) — servidor que mantém a sessão "aparelho
// conectado" de cada vendedor (igual ao WhatsApp Web), aberta por QR Code
// ou código de pareamento. Um servidor só atende todos os números; cada
// vendedor vira uma "instância" lá. A Vercel não segura conexão aberta com
// o WhatsApp, por isso esse pedaço mora fora — aqui só falamos HTTP com ele.
//
// Configuração: EVOLUTION_API_URL (ex.: https://evolution.seudominio.com)
// e EVOLUTION_API_KEY (a AUTHENTICATION_API_KEY global do servidor).

export class ErroWhatsapp extends Error {
  /** O pedido pode ter chegado ao servidor (tempo esgotado ou conexão cortada no meio). */
  talvezEnviado = false
  constructor(message: string, readonly status?: number) {
    super(message)
  }
}

export function evolutionConfigurada(): boolean {
  return !!process.env.EVOLUTION_API_URL && !!process.env.EVOLUTION_API_KEY
}

const TIMEOUT_MS = 15_000

async function chamar<T>(metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', caminho: string, corpo?: unknown, prazoMs = TIMEOUT_MS): Promise<T> {
  const base = (process.env.EVOLUTION_API_URL ?? '').replace(/\/+$/, '')
  const chave = process.env.EVOLUTION_API_KEY ?? ''
  if (!base || !chave) throw new ErroWhatsapp('Servidor do WhatsApp não configurado (EVOLUTION_API_URL / EVOLUTION_API_KEY).')

  const controle = new AbortController()
  const timer = setTimeout(() => controle.abort(), prazoMs)
  let resposta: globalThis.Response
  try {
    resposta = await fetch(`${base}${caminho}`, {
      method: metodo,
      headers: { apikey: chave, 'Content-Type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: controle.signal,
    })
  } catch (e) {
    // Tempo esgotado: o pedido pode ter chegado e a mensagem ter saído (resultado desconhecido).
    // Conexão recusada: o pedido não chegou (pode repetir).
    const err = new ErroWhatsapp(controle.signal.aborted ? 'O servidor do WhatsApp demorou demais pra responder.' : `Não foi possível falar com o servidor do WhatsApp: ${(e as Error).message}`)
    err.talvezEnviado = controle.signal.aborted || /socket hang up|ECONNRESET|other side closed/i.test((e as Error).message ?? '')
    throw err
  } finally {
    clearTimeout(timer)
  }

  const texto = await resposta.text()
  let dados: unknown = null
  try { dados = texto ? JSON.parse(texto) : null } catch { dados = texto }
  if (!resposta.ok) {
    const d = dados as { response?: { message?: unknown }; message?: unknown; error?: unknown } | null
    const bruto = d?.response?.message ?? d?.message ?? d?.error ?? texto
    const msg = Array.isArray(bruto) ? bruto.map(String).join('; ') : String(bruto || `HTTP ${resposta.status}`)
    throw new ErroWhatsapp(msg, resposta.status)
  }
  return dados as T
}

export type EstadoConexao = 'open' | 'connecting' | 'close'

export interface CodigoConexao {
  qrBase64: string | null // data:image/png;base64,... pronto pra <img>
  pairingCode: string | null // código de 8 caracteres pra "conectar com número de telefone"
}

// MESSAGES_UPDATE: entregue e lida (Disparo). Números já conectados recebem o evento novo ao reapontar o aviso.
const EVENTOS_WEBHOOK = ['MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'CONNECTION_UPDATE', 'QRCODE_UPDATED']

function normalizarQr(dados: { base64?: string | null; pairingCode?: string | null; qrcode?: { base64?: string | null; pairingCode?: string | null } } | null): CodigoConexao {
  const qr = dados?.qrcode ?? dados
  const base64 = qr?.base64 ?? null
  return {
    qrBase64: base64 ? (base64.startsWith('data:') ? base64 : `data:image/png;base64,${base64}`) : null,
    pairingCode: qr?.pairingCode ?? null,
  }
}

export async function estadoInstancia(instancia: string): Promise<EstadoConexao | 'inexistente'> {
  try {
    const r = await chamar<{ instance?: { state?: string }; state?: string }>('GET', `/instance/connectionState/${encodeURIComponent(instancia)}`)
    const estado = r.instance?.state ?? r.state
    return estado === 'open' || estado === 'connecting' ? estado : 'close'
  } catch (e) {
    if (e instanceof ErroWhatsapp && e.status === 404) return 'inexistente'
    throw e
  }
}

// Cria a instância (se ainda não existe) já com o webhook apontado pra cá,
// e devolve o QR / código de pareamento pra abrir a sessão.
export async function prepararConexao(instancia: string, webhookUrl: string, numeroPareamento?: string): Promise<CodigoConexao> {
  // Logo depois de desconectar, o servidor ainda está apagando a sessão
  // antiga e recusa mexer nela por uns segundos: espera e tenta de novo.
  for (let tentativa = 0; ; tentativa++) {
    try {
      await garantirInstancia(instancia, webhookUrl)
      break
    } catch (e) {
      if (tentativa >= 3 || !(e instanceof ErroWhatsapp) || e.status === 401) throw e
      await new Promise(r => setTimeout(r, 2000))
    }
  }
  const numero = numeroPareamento?.replace(/\D/g, '')
  const caminho = `/instance/connect/${encodeURIComponent(instancia)}${numero ? `?number=${numero}` : ''}`
  // A sessão leva alguns segundos para receber o QR do WhatsApp (sobretudo
  // na primeira conexão do servidor): pergunta de novo antes de devolver
  // vazio, senão a tela ficaria sem imagem até a próxima renovação.
  let codigo = normalizarQr(await chamar<Parameters<typeof normalizarQr>[0]>('GET', caminho))
  for (let tentativa = 0; tentativa < 3 && !codigo.qrBase64 && !codigo.pairingCode; tentativa++) {
    await new Promise(r => setTimeout(r, 1500))
    if ((await estadoInstancia(instancia)) === 'open') break
    codigo = normalizarQr(await chamar<Parameters<typeof normalizarQr>[0]>('GET', caminho))
  }
  return codigo
}

async function garantirInstancia(instancia: string, webhookUrl: string): Promise<void> {
  if ((await estadoInstancia(instancia)) !== 'inexistente') {
    await configurarWebhook(instancia, webhookUrl)
    return
  }
  await chamar('POST', '/instance/create', {
    instanceName: instancia,
    integration: 'WHATSAPP-BAILEYS',
    qrcode: false,
    // Sem histórico antigo e sem grupos: o assistente só precisa das
    // mensagens novas que chegarem depois de conectado.
    syncFullHistory: false,
    groupsIgnore: true,
    readMessages: false,
    alwaysOnline: false,
    webhook: { url: webhookUrl, byEvents: false, base64: false, events: EVENTOS_WEBHOOK },
  })
}

/** Para onde o servidor do WhatsApp manda os avisos desta instância (null = nenhum webhook configurado). */
export async function webhookDaInstancia(instancia: string): Promise<{ url: string | null; ativo: boolean; eventos: string[] } | null> {
  const r = await chamar<{ url?: string | null; enabled?: boolean; events?: string[]; webhook?: { url?: string | null; enabled?: boolean; events?: string[] } } | null>('GET', `/webhook/find/${encodeURIComponent(instancia)}`)
  const w = r?.webhook ?? r
  if (!w || (!w.url && w.enabled === undefined)) return null
  return { url: w.url ?? null, ativo: w.enabled !== false, eventos: Array.isArray(w.events) ? w.events.map(String) : [] }
}

/**
 * O aviso (webhook) da instância manda "entregue" e "lida" (MESSAGES_UPDATE)? Números conectados antes
 * do Disparo não mandavam. Se faltar, reaponta para o MESMO endereço com a lista completa de eventos.
 * Devolve true se precisou corrigir.
 */
export async function garantirEventosDoWebhook(instancia: string): Promise<boolean> {
  const w = await webhookDaInstancia(instancia)
  if (!w?.url) return false
  const eventos = w.eventos.map(e => e.toUpperCase().replace(/\./g, '_'))
  if (w.ativo && (!eventos.length || EVENTOS_WEBHOOK.every(e => eventos.includes(e)))) return false
  await configurarWebhook(instancia, w.url)
  return true
}

export async function configurarWebhook(instancia: string, webhookUrl: string): Promise<void> {
  await chamar('POST', `/webhook/set/${encodeURIComponent(instancia)}`, {
    webhook: { enabled: true, url: webhookUrl, byEvents: false, base64: false, events: EVENTOS_WEBHOOK },
  })
}

export interface PerfilInstancia { numero: string | null; nome: string | null; fotoUrl: string | null }

export async function perfilInstancia(instancia: string): Promise<PerfilInstancia> {
  const r = await chamar<unknown>('GET', `/instance/fetchInstances?instanceName=${encodeURIComponent(instancia)}`)
  const lista = Array.isArray(r) ? r : [r]
  const item = (lista[0] ?? {}) as {
    ownerJid?: string | null; profileName?: string | null; profilePicUrl?: string | null
    instance?: { owner?: string | null; profileName?: string | null; profilePictureUrl?: string | null }
  }
  const dono = item.ownerJid ?? item.instance?.owner ?? null
  return {
    numero: dono ? dono.split('@')[0].split(':')[0].replace(/\D/g, '') || null : null,
    nome: item.profileName ?? item.instance?.profileName ?? null,
    fotoUrl: item.profilePicUrl ?? item.instance?.profilePictureUrl ?? null,
  }
}

// Perfil do número (nome, recado e foto) — usado pelo Aries, o agente da
// conta, para aparecer no WhatsApp com a logo e o nome da loja. Cada parte é
// independente: uma falha (ex.: foto recusada) não impede as outras.
export async function atualizarPerfil(instancia: string, perfil: { nome?: string; recado?: string; fotoUrl?: string }): Promise<{ nome: boolean; recado: boolean; foto: boolean }> {
  const tentar = async (caminho: string, corpo: unknown) => { try { await chamar('POST', `${caminho}/${encodeURIComponent(instancia)}`, corpo); return true } catch { return false } }
  return {
    nome: perfil.nome ? await tentar('/chat/updateProfileName', { name: perfil.nome }) : false,
    recado: perfil.recado ? await tentar('/chat/updateProfileStatus', { status: perfil.recado }) : false,
    foto: perfil.fotoUrl ? await tentar('/chat/updateProfilePicture', { picture: perfil.fotoUrl }) : false,
  }
}

// Desconecta o aparelho e apaga a instância (o próximo "Conectar" começa do
// zero, com QR novo). Erro de "não existe" é ignorado — o objetivo já foi
// atingido.
/**
 * Reinicia a sessão da instância no servidor (sem desconectar o número nem pedir QR de novo).
 * Resolve o "Connection Closed": o servidor diz "open", mas a ligação com o WhatsApp caiu por baixo.
 * Evolution v2 usa POST; versões antigas, PUT.
 */
export async function reiniciarInstancia(instancia: string): Promise<void> {
  const caminho = `/instance/restart/${encodeURIComponent(instancia)}`
  try { await chamar('POST', caminho, undefined, 10_000) } catch (e) {
    if (e instanceof ErroWhatsapp && (e.status === 404 || e.status === 405)) { await chamar('PUT', caminho, undefined, 10_000); return }
    throw e
  }
}

export async function removerInstancia(instancia: string, prazoMs = 10_000): Promise<void> {
  // Logout com a sessão morta falha ("Connection Closed"): não pode impedir de apagar a instância,
  // senão o número fica preso, sem como gerar um QR novo. Atenção: com a sessão morta e o estado
  // "open", o servidor também pode recusar apagar (400 "precisa estar desconectada"): quem chama
  // confere com estadoInstancia se sumiu de verdade.
  try { await chamar('DELETE', `/instance/logout/${encodeURIComponent(instancia)}`, undefined, prazoMs) } catch { /* segue para apagar */ }
  try { await chamar('DELETE', `/instance/delete/${encodeURIComponent(instancia)}`, undefined, prazoMs) } catch (e) {
    if (!(e instanceof ErroWhatsapp) || (e.status !== 404 && e.status !== 400)) throw e
  }
}

/** A conexão funciona de verdade? (o servidor às vezes diz "open" com a sessão morta por baixo).
 * Faz uma consulta que passa pelo WhatsApp. true = viva; false = caída; null = não deu para saber. */
export async function sessaoViva(instancia: string, numero: string | null): Promise<boolean | null> {
  try {
    await chamar('POST', `/chat/whatsappNumbers/${encodeURIComponent(instancia)}`, { numbers: [numero?.replace(/\D/g, '') || '5511999999999'] }, 10_000)
    return true
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e)
    if (/connection closed|not connected|disconnected|closed|socket/i.test(m)) return false
    return null
  }
}

// Envia texto. `digitandoMs` faz o WhatsApp mostrar "digitando..." antes
// — deixa a conversa com ritmo humano e reduz o risco de bloqueio por
// resposta instantânea em massa.
export async function enviarTexto(instancia: string, destino: string, texto: string, digitandoMs = 0, prazoMs = TIMEOUT_MS): Promise<string | null> {
  const numero = destino.includes('@') ? destino : destino.replace(/\D/g, '')
  const enviar = (delay: number) => chamar<{ key?: { id?: string } }>('POST', `/message/sendText/${encodeURIComponent(instancia)}`, { number: numero, text: texto, delay }, prazoMs)
  try {
    return (await enviar(Math.max(0, Math.round(digitandoMs))))?.key?.id ?? null
  } catch (e) {
    // O "digitando…" (presença) é um passo a mais antes do envio e é o primeiro a cair com a sessão
    // instável ("Connection Closed"): tenta uma vez sem ele. Sem isso, nada sai do número.
    if (digitandoMs > 0 && e instanceof ErroWhatsapp && !e.talvezEnviado && ehQuedaDeConexao(e.message)) return (await enviar(0))?.key?.id ?? null
    throw e
  }
}

export const ehQuedaDeConexao = (m: string) => /connection closed|not connected|disconnected|conex[aã]o (caiu|fechada)/i.test(m)

/** Envio de verdade para o próprio número (mensagem para si mesmo): prova que o número envia. */
export async function testarEnvio(instancia: string, numeroProprio: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  try {
    await enviarTexto(instancia, numeroProprio, '✅ Teste de conexão do ARIES: este WhatsApp está enviando mensagens normalmente. (Pode apagar esta mensagem.)', 0, 12_000)
    return { ok: true }
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : String(e) }
  }
}

// Envia uma foto (em base64, sem depender de endereço público) com legenda.
export async function enviarImagem(instancia: string, destino: string, imagem: { mime: string; dados: Buffer }, legenda: string, digitandoMs = 0): Promise<string | null> {
  const numero = destino.includes('@') ? destino : destino.replace(/\D/g, '')
  const r = await chamar<{ key?: { id?: string } }>('POST', `/message/sendMedia/${encodeURIComponent(instancia)}`, {
    number: numero, mediatype: 'image', mimetype: imagem.mime, caption: legenda, media: imagem.dados.toString('base64'),
    fileName: imagem.mime === 'image/png' ? 'moto.png' : 'moto.jpg', delay: Math.max(0, Math.round(digitandoMs)),
  })
  return r?.key?.id ?? null
}

// Envia mídia de qualquer tipo (imagem, vídeo, documento) em base64, com legenda; áudio vai como
// mensagem de voz. Usado pelo Disparo (a vitrine continua com enviarImagem).
export async function enviarMidia(instancia: string, destino: string, midia: { tipo: 'image' | 'video' | 'audio' | 'document'; mime: string; dados?: Buffer | null; url?: string | null; nomeArquivo: string }, legenda: string, digitandoMs = 0, prazoMs = TIMEOUT_MS): Promise<string | null> {
  const numero = destino.includes('@') ? destino : destino.replace(/\D/g, '')
  // Arquivo de até 16 MB vai em base64 (o servidor do WhatsApp não baixa do armazenamento a cada contato,
  // o que gerava saída de dados no Supabase); maior que isso, o servidor baixa pelo link temporário.
  const direto = !!midia.dados && midia.dados.length <= 16 * 1024 * 1024
  const conteudo = direto ? midia.dados!.toString('base64') : midia.url ?? midia.dados?.toString('base64') ?? ''
  if (midia.tipo === 'audio') {
    const r = await chamar<{ key?: { id?: string } }>('POST', `/message/sendWhatsAppAudio/${encodeURIComponent(instancia)}`, {
      number: numero, audio: conteudo, delay: Math.max(0, Math.round(digitandoMs)),
    }, prazoMs)
    return r?.key?.id ?? null
  }
  const enviar = (delay: number, media = conteudo) => chamar<{ key?: { id?: string } }>('POST', `/message/sendMedia/${encodeURIComponent(instancia)}`, {
    number: numero, mediatype: midia.tipo, mimetype: midia.mime === 'video/quicktime' ? 'video/mp4' : midia.mime, caption: legenda, media,
    fileName: midia.nomeArquivo, delay,
  }, prazoMs)
  try { return (await enviar(Math.max(0, Math.round(digitandoMs))))?.key?.id ?? null } catch (e) {
    // O servidor do WhatsApp recusou o tamanho do pedido (nada foi enviado): manda pelo link.
    if (direto && midia.url && e instanceof ErroWhatsapp && e.status === 413) return (await enviar(Math.max(0, Math.round(digitandoMs)), midia.url))?.key?.id ?? null
    if (digitandoMs > 0 && e instanceof ErroWhatsapp && !e.talvezEnviado && ehQuedaDeConexao(e.message)) return (await enviar(0))?.key?.id ?? null
    throw e
  }
}

// Quais números têm WhatsApp (o servidor consulta o WhatsApp). Devolve só os confirmados como existentes.
export async function numerosComWhatsapp(instancia: string, numeros: string[]): Promise<Set<string>> {
  const r = await chamar<Array<{ exists?: boolean; number?: string; jid?: string }>>('POST', `/chat/whatsappNumbers/${encodeURIComponent(instancia)}`, { numbers: numeros })
  return new Set((Array.isArray(r) ? r : []).filter(x => x.exists).map(x => (x.number ?? x.jid ?? '').replace(/\D/g, '')).filter(Boolean))
}

// Mensagens que a instância enviou para um contato a partir de um instante (para reconciliar um envio
// cujo resultado ficou desconhecido: o pedido saiu, mas a resposta não voltou).
export async function enviadasParaContato(instancia: string, numero: string, desde: Date): Promise<Array<{ id: string; texto: string; instanteMs: number }>> {
  const r = await chamar<{ messages?: { records?: unknown[] } } | unknown[]>('POST', `/chat/findMessages/${encodeURIComponent(instancia)}`, {
    where: { key: { remoteJid: `${numero}@s.whatsapp.net`, fromMe: true } }, limit: 20,
  })
  const lista = Array.isArray(r) ? r : (r as { messages?: { records?: unknown[] } })?.messages?.records ?? []
  return lista.map(x => {
    const o = x as { key?: { id?: string }; messageTimestamp?: number | string; message?: { conversation?: string; extendedTextMessage?: { text?: string }; imageMessage?: { caption?: string }; videoMessage?: { caption?: string }; documentMessage?: { caption?: string } } }
    const ts = Number(o.messageTimestamp ?? 0)
    const m = o.message ?? {}
    return { id: o.key?.id ?? '', texto: m.conversation ?? m.extendedTextMessage?.text ?? m.imageMessage?.caption ?? m.videoMessage?.caption ?? m.documentMessage?.caption ?? '', instanteMs: ts > 1e12 ? ts : ts * 1000 }
  }).filter(x => x.id && x.instanteMs >= desde.getTime() - 60_000)
}

// Arquivo de um áudio/foto que passou pela instância (recebido ou enviado
// pelo celular), pelo ID da mensagem no WhatsApp. O servidor busca a mídia
// no WhatsApp e devolve em base64; com o tempo o WhatsApp apaga o arquivo e
// aí não tem mais como baixar (null).
export async function baixarMidiaDaMensagem(instancia: string, providerId: string): Promise<{ mime: string; dados: Buffer } | null> {
  const r = await chamar<{ base64?: string; mimetype?: string } | null>('POST', `/chat/getBase64FromMediaMessage/${encodeURIComponent(instancia)}`, {
    message: { key: { id: providerId } }, convertToMp4: false,
  })
  const base64 = (r?.base64 ?? '').replace(/^data:[^;]+;base64,/, '')
  if (!base64) return null
  const dados = Buffer.from(base64, 'base64')
  return dados.length ? { mime: (r?.mimetype ?? 'application/octet-stream').split(';')[0].trim(), dados } : null
}

// Quantas mensagens o servidor tem guardadas com esse contato (limitado a
// uma página pequena — só interessa saber se existe conversa anterior).
export async function contarMensagensComContato(instancia: string, jid: string): Promise<number> {
  return (await historicoDoContato(instancia, jid)).total
}

/** Últimas mensagens trocadas com o contato (mais recentes primeiro), como vêm do servidor. */
export async function mensagensDoContato(instancia: string, jid: string, limite = 20, prazoMs = TIMEOUT_MS): Promise<{ total: number; registros: unknown[] }> {
  const r = await chamar<unknown>('POST', `/chat/findMessages/${encodeURIComponent(instancia)}`, {
    where: { key: { remoteJid: jid } }, limit: limite, offset: limite, page: 1,
  }, prazoMs)
  const d = r as { messages?: { records?: unknown[]; total?: number } } | unknown[]
  if (Array.isArray(d)) return { total: d.length, registros: d }
  const registros = d.messages?.records ?? []
  return { total: d.messages?.total ?? registros.length, registros }
}

/** Quantas mensagens há com o contato e em que instantes (ms) as mais recentes foram trocadas. */
export async function historicoDoContato(instancia: string, jid: string, prazoMs = 6000): Promise<{ total: number; instantes: number[] }> {
  // Prazo curto: roda dentro do aviso da mensagem (30 s na Vercel), antes de responder o cliente.
  const { total, registros } = await mensagensDoContato(instancia, jid, 20, prazoMs)
  const instantes = registros.map(r => Number((r as { messageTimestamp?: unknown }).messageTimestamp)).filter(t => Number.isFinite(t) && t > 0).map(t => (t > 1e12 ? t : t * 1000))
  return { total, instantes }
}

export interface ConversaRecente { jid: string; nome: string | null; atualizadaEm: number | null; salvo: boolean; ultimaDeMim: boolean | null }

/** Conversas com mensagem entre `desde` e `ate` (para a varredura de leads perdidos). */
export async function conversasRecentes(instancia: string, desde: Date, ate: Date, limite = 60): Promise<ConversaRecente[]> {
  const r = await chamar<unknown>('POST', `/chat/findChats/${encodeURIComponent(instancia)}`, {
    where: { messageTimestamp: { gte: desde.toISOString(), lte: ate.toISOString() } }, take: limite,
  })
  const lista = Array.isArray(r) ? r : Array.isArray((r as { chats?: unknown[] })?.chats) ? (r as { chats: unknown[] }).chats : []
  return lista.map(c => {
    const o = (c ?? {}) as { remoteJid?: string; pushName?: string | null; updatedAt?: string; isSaved?: boolean; lastMessage?: { key?: { fromMe?: boolean }; messageTimestamp?: number } }
    const ts = Number(o.lastMessage?.messageTimestamp)
    const atualizada = Number.isFinite(ts) && ts > 0 ? (ts > 1e12 ? ts : ts * 1000) : o.updatedAt ? Date.parse(o.updatedAt) : NaN
    return { jid: o.remoteJid ?? '', nome: o.pushName ?? null, atualizadaEm: Number.isFinite(atualizada) ? atualizada : null, salvo: o.isSaved === true, ultimaDeMim: typeof o.lastMessage?.key?.fromMe === 'boolean' ? o.lastMessage.key.fromMe : null }
  }).filter(c => c.jid && !/@(g\.us|broadcast|newsletter)$/.test(c.jid))
}

/** Todas as instâncias do servidor (nome, número dono e estado): acha o mesmo número aberto em duas. */
export async function listarInstancias(): Promise<Array<{ nome: string; numero: string | null; estado: string | null }>> {
  const r = await chamar<unknown>('GET', '/instance/fetchInstances', undefined, 12_000)
  const lista = Array.isArray(r) ? r : []
  return lista.map(x => {
    const i = x as { name?: string; ownerJid?: string | null; connectionStatus?: string; instance?: { instanceName?: string; owner?: string | null; status?: string } }
    const nome = i.name ?? i.instance?.instanceName ?? ''
    const dono = i.ownerJid ?? i.instance?.owner ?? null
    return { nome, numero: dono ? dono.split('@')[0].split(':')[0].replace(/\D/g, '') || null : null, estado: i.connectionStatus ?? i.instance?.status ?? null }
  }).filter(i => i.nome)
}

/**
 * Oferta de chamada-sinal pelo WhatsApp (Evolution /call/offer) — canal de
 * EMERGÊNCIA, não confiável: a implementação Baileys atual pode responder
 * sucesso sem a chamada tocar de verdade e não confirma atendimento.
 * Quem chama registra estado OFERTADA (nunca TOCANDO/ATENDIDA) e manda a
 * mensagem de alerta em seguida. Só equipe, só Ultron, tetos duros fora daqui.
 */
export async function ofertarChamadaSinalWhatsapp(
  instancia: string, destino: string, duracaoSegundos = 12,
): Promise<{ refId: string | null }> {
  const numero = destino.replace(/\D/g, '')
  const duracao = Math.min(15, Math.max(1, Math.round(duracaoSegundos)))
  const r = await chamar<Record<string, unknown>>(
    'POST', `/call/offer/${encodeURIComponent(instancia)}`,
    { number: numero, isVideo: false, callDuration: duracao }, 15_000,
  )
  const bruto = (r?.id ?? r?.callId ?? (r?.call as { id?: unknown } | undefined)?.id) as unknown
  return { refId: typeof bruto === 'string' || typeof bruto === 'number' ? String(bruto) : null }
}
