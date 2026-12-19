// Ligação-sinal (chamada perdida/alerta) — regras puras (Doutrina ARIES v22,
// 19/12/2026: ligação WhatsApp REAL por fila do motor Baileys na VM do
// Ultron. O /call/offer da Evolution é stub: aceitava sem tocar e o estado
// OFERTADA + mensagem de alerta substituía o toque — isso acabou. Canal
// WHATSAPP_REAL (e o legado WHATSAPP_EVOLUTION, migrado) só cria a
// solicitação PENDENTE_MOTOR; quem disca é o worker do Ultron reivindicando
// pela chave do dono e reportando estado real do motor. OFERTADA nunca mais
// nasce (só histórico antigo). Sem teto WhatsApp (v21); opt-out barra.
//
// Quem dispara: a chave do dono/Ultron (qualquer número do sistema, Twilio
// só para equipe) e, desde a v20, o papel VENDEDOR somente pelo canal
// WhatsApp de emergência e somente para lead/cliente/conversa da própria
// carteira — nunca Twilio, nunca equipe, nunca telefone livre. Status,
// histórico e kill-switch continuam só do dono.
// o destino é qualquer número que já está no sistema dele — equipe ativa,
// lead, cliente ou conversa do WhatsApp comercial — resolvido no servidor
// pelo id do registro (pessoaId/leadId/clienteId/conversaId). Telefone
// livre digitado nunca entra; opt-out/bloqueio barra lead/cliente. Provedor padrão é
// MOCK (simula, registra, zero ligação real, zero custo); o adaptador
// Twilio só ativa com TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN +
// TWILIO_FROM_NUMBER completos no ambiente — sem env completa, mock.
// Sinal não confirma nada: confirmação continua RECEBIDA/CONCLUIDA na
// Central. Canal WhatsApp sem teto de quantidade/intervalo (v21); opt-out
// barra sempre e kill-switch de emergência continua valendo.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const TETOS_LIGACAO_SINAL = {
  maxPessoaDia: 3,
  maxTotalDia: 20,
  /** Trial Twilio: 75 min de voz; contamos 1 sinal discado = 1 unidade. */
  maxTrialTotal: 75,
  intervaloMinimoMinutos: 10,
  /** Toca ~12 s e desliga antes da caixa postal (Twilio Timeout). */
  timeoutSegundos: 12,
} as const

export const ESTADOS_LIGACAO_SINAL = [
  'SIMULADA', 'DISCANDO', 'TOCANDO', 'NAO_ATENDIDA', 'ATENDIDA', 'OCUPADO',
  // OFERTADA: só histórico pré-v22 (stub Evolution); nunca nasce de novo.
  'OFERTADA', 'FALHA', 'BLOQUEADA_TETO', 'BLOQUEADA_KILLSWITCH',
  // v22 fila do motor real: nasce PENDENTE_MOTOR, worker reivindica e
  // reporta CONECTANDO/TOCANDO/ATENDIDA/RECUSADA/SEM_RESPOSTA/FALHA_MOTOR.
  'PENDENTE_MOTOR', 'REIVINDICADA_MOTOR', 'CONECTANDO', 'RECUSADA',
  'SEM_RESPOSTA', 'FALHA_MOTOR', 'BLOQUEADA_OPTOUT',
] as const
export type EstadoLigacaoSinal = (typeof ESTADOS_LIGACAO_SINAL)[number]
/** TWILIO oficial (equipe); WHATSAPP_REAL = motor Baileys via fila (v22).
 * WHATSAPP_EVOLUTION é o canal legado do stub: aceito só para migrar para a
 * fila real — nunca oferta pela Evolution nem manda mensagem no lugar. */
export type ProvedorLigacaoSinal = 'MOCK' | 'TWILIO' | 'WHATSAPP_EVOLUTION' | 'WHATSAPP_REAL'
export type CanalLigacaoSinal = 'TWILIO' | 'WHATSAPP_EVOLUTION' | 'WHATSAPP_REAL'
export const canalWhatsappReal = (canal: CanalLigacaoSinal) =>
  canal === 'WHATSAPP_REAL' || canal === 'WHATSAPP_EVOLUTION'
/** Estados que o worker do motor pode reportar (v22). */
export const ESTADOS_REPORT_MOTOR = [
  'CONECTANDO', 'TOCANDO', 'ATENDIDA', 'RECUSADA', 'SEM_RESPOSTA', 'FALHA_MOTOR',
] as const
export type EstadoReportMotor = (typeof ESTADOS_REPORT_MOTOR)[number]
export const ESTADOS_TERMINAIS_MOTOR: EstadoLigacaoSinal[] = [
  'ATENDIDA', 'RECUSADA', 'SEM_RESPOSTA', 'FALHA_MOTOR', 'BLOQUEADA_OPTOUT',
]
/** Lease da reivindicação do worker: sem report nesse prazo, volta à fila. */
export const LEASE_MOTOR_SEGUNDOS = 180

/** Canal WhatsApp sem teto (v21): só a duração da oferta. */
export const TETOS_WHATSAPP_SINAL = {
  semTeto: true,
  duracaoSegundos: 12,
} as const

/** Tentativa que conta para teto pessoa/dia, total/dia e intervalo. */
// OFERTADA (histórico do stub) NÃO conta como tentativa/sucesso: nunca tocou.
export const ESTADOS_QUE_CONTAM: EstadoLigacaoSinal[] = [
  'SIMULADA', 'DISCANDO', 'TOCANDO', 'NAO_ATENDIDA', 'ATENDIDA', 'OCUPADO', 'FALHA',
  'PENDENTE_MOTOR', 'REIVINDICADA_MOTOR', 'CONECTANDO', 'RECUSADA', 'SEM_RESPOSTA', 'FALHA_MOTOR',
]
/** Discagem real que consome o trial (mock e falha pré-discagem não consomem). */
/** Canal WhatsApp: falha pré-oferta não consome o teto de emergência. */
export const ESTADOS_WHATSAPP_CONTAM: EstadoLigacaoSinal[] = [
  'DISCANDO', 'PENDENTE_MOTOR', 'REIVINDICADA_MOTOR', 'CONECTANDO',
  'TOCANDO', 'ATENDIDA', 'RECUSADA', 'SEM_RESPOSTA', 'FALHA_MOTOR',
]
export const ESTADOS_TRIAL: EstadoLigacaoSinal[] = [
  'DISCANDO', 'TOCANDO', 'NAO_ATENDIDA', 'ATENDIDA', 'OCUPADO',
]
const ESTADOS_TERMINAIS: EstadoLigacaoSinal[] = [
  'SIMULADA', 'NAO_ATENDIDA', 'ATENDIDA', 'OCUPADO', 'OFERTADA', 'FALHA',
  'BLOQUEADA_TETO', 'BLOQUEADA_KILLSWITCH', 'RECUSADA', 'SEM_RESPOSTA',
  'FALHA_MOTOR', 'BLOQUEADA_OPTOUT',
]

/** Só a chave do dono/Ultron lê status/histórico e mexe no kill-switch. */
export const podeLigacaoSinalPelaPonte = (papel: string, pessoaChave: string) =>
  papel === 'DONO' && pessoaChave === 'EQUIPE'

/**
 * V20: agente da vendedora (papel VENDEDOR, chave da própria pessoa) pode
 * disparar SOMENTE sinal WhatsApp de emergência para a própria carteira.
 * Supervisor e Social Media continuam fora; Twilio continua só do dono.
 */
export const podeSinalWhatsappVendedora = (papel: string, pessoaChave: string) =>
  papel === 'VENDEDOR' && !!pessoaChave && pessoaChave !== 'EQUIPE'

export type TipoDestinoSinal = 'EQUIPE' | 'LEAD' | 'CLIENTE' | 'CONVERSA'
export interface EntradaLigacaoSinal {
  pessoaId: string
  tipoDestino: TipoDestinoSinal
  motivo: string
  idempotenciaChave: string
  /** Padrão TWILIO (oficial). WHATSAPP_REAL = fila do motor (v22);
   * WHATSAPP_EVOLUTION legado exige emergencia: true e migra p/ a fila. */
  canal: CanalLigacaoSinal
  emergencia: boolean
  /** Mensagem pós-ligação: só com pedido explícito e só após o resultado
   * real do motor (terminal). Sem isto, nenhuma mensagem acompanha. */
  mensagemPosLigacao: string | null
}

const CAMPOS_PROIBIDOS = [
  'telefone', 'numero', 'numeroWhatsapp', 'whatsapp', 'celular', 'phone',
  'contatoId', 'destino', 'to',
]
const CAMPOS_ACEITOS = ['pessoaId', 'leadId', 'clienteId', 'conversaId', 'motivo', 'idempotenciaChave', 'canal', 'emergencia', 'mensagemPosLigacao', 'enviarMensagemPosLigacao']

/**
 * Entrada estrita: um identificador de registro do sistema (pessoaId da
 * equipe, leadId, clienteId ou conversaId) + motivo + idempotência.
 * Telefone livre é recusado explicitamente; campo desconhecido também.
 */
export function validarEntradaLigacaoSinal(
  body: unknown,
): { ok: true; dados: EntradaLigacaoSinal } | { ok: false; erro: string } {
  const b = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>
  for (const campo of CAMPOS_PROIBIDOS) {
    if (campo in b) {
      return { ok: false, erro: `Campo "${campo}" não entra: o número é resolvido no servidor pelo registro do sistema (pessoaId da equipe, leadId, clienteId ou conversaId). Telefone livre é recusado.` }
    }
  }
  for (const campo of Object.keys(b)) {
    if (!CAMPOS_ACEITOS.includes(campo)) {
      return { ok: false, erro: `Campo desconhecido "${campo}": ligação-sinal aceita só pessoaId/leadId/clienteId/conversaId, motivo, idempotenciaChave, canal, emergencia e mensagemPosLigacao/enviarMensagemPosLigacao.` }
    }
  }
  const identificadores: Array<[TipoDestinoSinal, unknown]> = [
    ['EQUIPE', b.pessoaId], ['LEAD', b.leadId], ['CLIENTE', b.clienteId], ['CONVERSA', b.conversaId],
  ]
  const informados = identificadores.filter(([, v]) => v !== undefined && v !== null && v !== '')
  if (informados.length !== 1) {
    return { ok: false, erro: 'Informe exatamente um destino do sistema: pessoaId (equipe ativa ou EQUIPE para o dono), leadId, clienteId ou conversaId.' }
  }
  const [tipoDestino, brutoId] = informados[0]
  const pessoaId = typeof brutoId === 'string' ? brutoId.trim() : ''
  if (!pessoaId || pessoaId.length > 64 || /\s/.test(pessoaId)) {
    return { ok: false, erro: 'Identificador de destino inválido: use o id do registro no sistema (equipe, lead, cliente ou conversa).' }
  }
  // Identificador que parece telefone é telefone livre disfarçado: recusa.
  if (/^\+?\d{8,}$/.test(pessoaId.replace(/[\s()-]/g, ''))) {
    return { ok: false, erro: 'Destino não pode ser telefone: use o id do registro no sistema (equipe, lead, cliente ou conversa).' }
  }
  const motivo = typeof b.motivo === 'string' ? b.motivo.trim().replace(/\s+/g, ' ') : ''
  if (motivo.length < 3 || motivo.length > 80) {
    return { ok: false, erro: 'Motivo deve ter de 3 a 80 caracteres (ex.: DIRETIVA_PENDENTE, LEAD_SEM_RESPOSTA, TESTE).' }
  }
  if (/\d{8,}/.test(motivo.replace(/\D/g, '')) && /\d[\d\s()-]{7,}\d/.test(motivo)) {
    return { ok: false, erro: 'Motivo não pode conter telefone nem dado pessoal.' }
  }
  const idempotenciaChave = typeof b.idempotenciaChave === 'string' ? b.idempotenciaChave.trim() : ''
  if (!/^[A-Za-z0-9._:-]{8,120}$/.test(idempotenciaChave)) {
    return { ok: false, erro: 'idempotenciaChave obrigatória (8–120 caracteres: letras, números, ponto, hífen, sublinhado, dois-pontos). Repetir a mesma chave não disca de novo.' }
  }
  const canalBruto = b.canal === undefined ? 'TWILIO' : b.canal
  if (canalBruto !== 'TWILIO' && canalBruto !== 'WHATSAPP_EVOLUTION' && canalBruto !== 'WHATSAPP_REAL') {
    return { ok: false, erro: 'canal deve ser TWILIO (oficial, padrão) ou WHATSAPP_REAL (ligação WhatsApp real pela fila do motor, v22). WHATSAPP_EVOLUTION é legado e migra para a mesma fila.' }
  }
  const canal = canalBruto as CanalLigacaoSinal
  if (b.emergencia !== undefined && typeof b.emergencia !== 'boolean') {
    return { ok: false, erro: 'emergencia deve ser true ou false.' }
  }
  const emergencia = b.emergencia === true
  if (tipoDestino !== 'EQUIPE' && !canalWhatsappReal(canal)) {
    return { ok: false, erro: 'Lead/cliente/conversa só recebe ligação pelo WhatsApp real (canal WHATSAPP_REAL, fila do motor), nunca por ligação telefônica/Twilio.' }
  }
  if (canal === 'WHATSAPP_EVOLUTION' && !emergencia) {
    return { ok: false, erro: 'MOTOR_REAL_NAO_INTEGRADO: o canal WHATSAPP_EVOLUTION (oferta Evolution) foi desativado na v22 — ele aceitava sem tocar. Use canal WHATSAPP_REAL: a solicitação entra PENDENTE_MOTOR na fila do motor real, sem mensagem substituindo o toque. (Legado com emergencia: true migra para a mesma fila.)' }
  }
  // Mensagem pós-ligação: explícita ou nenhuma. Texto sem a flag (ou flag
  // sem texto) é erro claro, para nunca sair mensagem "automática".
  const querMensagem = b.enviarMensagemPosLigacao === true
  if (b.enviarMensagemPosLigacao !== undefined && typeof b.enviarMensagemPosLigacao !== 'boolean') {
    return { ok: false, erro: 'enviarMensagemPosLigacao deve ser true ou false.' }
  }
  const mensagemPosLigacao = typeof b.mensagemPosLigacao === 'string'
    ? b.mensagemPosLigacao.trim().replace(/\s+/g, ' ') : ''
  if (querMensagem && (mensagemPosLigacao.length < 3 || mensagemPosLigacao.length > 500)) {
    return { ok: false, erro: 'enviarMensagemPosLigacao: true exige mensagemPosLigacao de 3 a 500 caracteres (enviada só após o resultado real do motor).' }
  }
  if (!querMensagem && mensagemPosLigacao) {
    return { ok: false, erro: 'mensagemPosLigacao sem enviarMensagemPosLigacao: true não envia nada. Confirme explicitamente ou remova o texto.' }
  }
  if (querMensagem && !canalWhatsappReal(canal)) {
    return { ok: false, erro: 'Mensagem pós-ligação só no canal WHATSAPP_REAL (fila do motor).' }
  }
  if (mensagemPosLigacao && /\d[\d\s()-]{7,}\d/.test(mensagemPosLigacao)) {
    return { ok: false, erro: 'mensagemPosLigacao não pode conter telefone.' }
  }
  return { ok: true, dados: { pessoaId, tipoDestino, motivo, idempotenciaChave, canal, emergencia, mensagemPosLigacao: querMensagem ? mensagemPosLigacao : null } }
}

/** Normaliza número brasileiro vinculado para E.164 (+55...). Null = inválido. */
export function normalizarTelefoneBR(bruto: string | null | undefined): string | null {
  if (!bruto) return null
  const d = bruto.replace(/\D/g, '')
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return `+${d}`
  if (d.length === 10 || d.length === 11) return `+55${d}`
  return null
}

/** Só os últimos 4 dígitos aparecem/guardam: "** ****-**1234". */
export const mascararTelefoneSinal = (e164: string) => `** ****-**${e164.replace(/\D/g, '').slice(-4)}`

/** Hash do número (nunca o número puro no registro do sinal). */
export function hashTelefoneSinal(e164: string, segredo?: string | null): string {
  const digitos = e164.replace(/\D/g, '')
  return segredo
    ? createHmac('sha256', segredo).update(`aries-ligacao-sinal:${digitos}`).digest('hex')
    : createHash('sha256').update(`aries-ligacao-sinal:${digitos}`).digest('hex')
}

// ---------- Kill-switch ----------

const verdadeEnv = (v: string | undefined) => ['1', 'true', 'sim', 'on'].includes((v ?? '').trim().toLowerCase())
const falsidadeEnv = (v: string | undefined) => ['0', 'false', 'nao', 'não', 'off'].includes((v ?? '').trim().toLowerCase())

export interface KillSwitchLigacaoSinal {
  desligada: boolean
  fonte: 'ENV' | 'CONFIG' | null
}

/**
 * Kill-switch: env manda (LIGACAO_SINAL_DESLIGADA=1 ou
 * LIGACAO_SINAL_ATIVA=0 bloqueia tudo, mesmo com config ligada); sem env,
 * vale a config persistida que o dono liga/desliga pela ponte. Padrão:
 * ligada (mock simula; Twilio só com env completa).
 */
export function killSwitchLigacaoSinal(
  env: Record<string, string | undefined>,
  configDesligada: boolean | null | undefined,
): KillSwitchLigacaoSinal {
  if (verdadeEnv(env.LIGACAO_SINAL_DESLIGADA) || falsidadeEnv(env.LIGACAO_SINAL_ATIVA)) {
    return { desligada: true, fonte: 'ENV' }
  }
  if (configDesligada) return { desligada: true, fonte: 'CONFIG' }
  return { desligada: false, fonte: null }
}

/** Kill-switch próprio do canal WhatsApp real (env WHATSAPP_SINAL_*). */
export function killSwitchWhatsappSinal(env: Record<string, string | undefined>): boolean {
  return verdadeEnv(env.WHATSAPP_SINAL_DESLIGADA) || falsidadeEnv(env.WHATSAPP_SINAL_ATIVA)
}

// ---------- Provedor: mock padrão, Twilio só com env completa ----------

export interface ConfigTwilio {
  accountSid: string
  authToken: string
  fromNumber: string
  callbackUrl: string
  twimlUrl: string
  webhookToken: string
}

export const CALLBACK_TWILIO_CAMINHO = '/pro-labore/ligacao-sinal/twilio/status'
export const TWIML_TWILIO_CAMINHO = '/pro-labore/ligacao-sinal/twilio/twiml'

/**
 * Twilio só ativa com as três envs completas e From em E.164 válido.
 * Qualquer peça faltando = null = MOCK (zero ligação real, zero custo).
 * Callback: API_PUBLIC_URL (ou host público conhecido do OpenAPI) +
 * caminho do webhook, com token secreto na URL (env própria ou derivado
 * por HMAC do auth token — nunca uma credencial inventada solta).
 */
export function configTwilio(env: Record<string, string | undefined>): ConfigTwilio | null {
  const accountSid = env.TWILIO_ACCOUNT_SID?.trim() ?? ''
  const authToken = env.TWILIO_AUTH_TOKEN?.trim() ?? ''
  const fromBruto = env.TWILIO_FROM_NUMBER?.trim() ?? ''
  if (!accountSid || !authToken || !fromBruto) return null
  const fromNumber = fromBruto.startsWith('+')
    ? (/^\+\d{8,15}$/.test(fromBruto.replace(/[\s()-]/g, '')) ? fromBruto.replace(/[\s()-]/g, '') : null)
    : normalizarTelefoneBR(fromBruto)
  if (!fromNumber) return null
  const base = (env.API_PUBLIC_URL?.trim() || 'https://api.ariessalessystems.app').replace(/\/+$/, '')
  const webhookToken = env.LIGACAO_SINAL_WEBHOOK_TOKEN?.trim()
    || createHmac('sha256', authToken).update('aries-ligacao-sinal-webhook').digest('hex').slice(0, 48)
  return {
    accountSid, authToken, fromNumber, webhookToken,
    callbackUrl: `${base}${CALLBACK_TWILIO_CAMINHO}?token=${encodeURIComponent(webhookToken)}`,
    twimlUrl: `${base}${TWIML_TWILIO_CAMINHO}`,
  }
}

export const provedorLigacaoSinal = (env: Record<string, string | undefined>): ProvedorLigacaoSinal =>
  configTwilio(env) ? 'TWILIO' : 'MOCK'

export const provedorDoCanal = (
  canal: CanalLigacaoSinal, env: Record<string, string | undefined>,
): ProvedorLigacaoSinal => canalWhatsappReal(canal) ? 'WHATSAPP_REAL' : provedorLigacaoSinal(env)

/** TwiML curto: se a pessoa atender o sinal, identifica o ARIES e desliga. */
export const TWIML_LIGACAO_SINAL =
  '<Response><Say language="pt-BR">Aqui é o ARIES, sinal de alerta. Confere teu WhatsApp e a Central Ultron.</Say><Hangup/></Response>'

/**
 * Corpo form-urlencoded do POST Calls.json.
 * Conta trial (doc Twilio "Try out Voice"): só aceita `to`, a Url de um
 * template TwiML da própria Twilio e `statusCallback` — From, Timeout,
 * Method, StatusCallbackEvent e Twiml inline retornam erro 0
 * ("limited parameter access"), confirmado em produção 19/12/2026.
 * O número de origem é o trial atribuído pela Twilio ao destinatário
 * verificado; sem Timeout, o toque segue o padrão da Twilio.
 */
export const TWILIO_TEMPLATE_VOZ_URL =
  'https://webhooks.twilio.com/v1/Voice/Template/voice_text_to_speech'

export function corpoChamadaTwilio(cfg: ConfigTwilio, destinoE164: string): URLSearchParams {
  const corpo = new URLSearchParams()
  corpo.set('To', destinoE164)
  corpo.set('Url', TWILIO_TEMPLATE_VOZ_URL)
  corpo.set('StatusCallback', cfg.callbackUrl)
  return corpo
}

/** Status do Twilio -> estado do sinal. Desconhecido = null (não inventa). */
export function estadoDoStatusTwilio(status: string | null | undefined): EstadoLigacaoSinal | null {
  switch ((status ?? '').trim().toLowerCase()) {
    case 'queued': case 'initiated': return 'DISCANDO'
    case 'ringing': return 'TOCANDO'
    case 'in-progress': case 'answered': case 'completed': return 'ATENDIDA'
    case 'busy': return 'OCUPADO'
    case 'no-answer': case 'canceled': case 'cancelled': return 'NAO_ATENDIDA'
    case 'failed': return 'FALHA'
    default: return null
  }
}

const ORDEM_ESTADO: Record<string, number> = {
  PENDENTE_MOTOR: 0, REIVINDICADA_MOTOR: 1, CONECTANDO: 2, DISCANDO: 2, TOCANDO: 3,
  NAO_ATENDIDA: 4, OCUPADO: 4, FALHA: 4, RECUSADA: 4, SEM_RESPOSTA: 4,
  FALHA_MOTOR: 4, BLOQUEADA_OPTOUT: 4, OFERTADA: 4, ATENDIDA: 5,
  SIMULADA: 6, BLOQUEADA_TETO: 6, BLOQUEADA_KILLSWITCH: 6,
}

/** Transição do report do motor: nunca regride, terminal não volta (v22). */
export function proximoEstadoMotor(atual: string, novo: EstadoReportMotor): EstadoLigacaoSinal {
  return proximoEstadoLigacaoSinal(atual, novo)
}

/** Webhook fora de ordem não regride estado; terminal não volta. */
export function proximoEstadoLigacaoSinal(
  atual: string, novo: EstadoLigacaoSinal,
): EstadoLigacaoSinal {
  if (ESTADOS_TERMINAIS.includes(atual as EstadoLigacaoSinal)) return atual as EstadoLigacaoSinal
  return (ORDEM_ESTADO[novo] ?? 0) >= (ORDEM_ESTADO[atual] ?? 0) ? novo : (atual as EstadoLigacaoSinal)
}

/**
 * Assinatura X-Twilio-Signature: HMAC-SHA1(base64) de URL + parâmetros
 * ordenados concatenados. Comparação em tempo constante.
 */
export function assinaturaTwilioValida(
  authToken: string, url: string, params: Record<string, string>, assinatura: string | null | undefined,
): boolean {
  if (!authToken || !assinatura) return false
  const dados = url + Object.keys(params).sort().map(k => `${k}${params[k]}`).join('')
  const esperada = createHmac('sha1', authToken).update(dados).digest('base64')
  const a = Buffer.from(esperada)
  const b = Buffer.from(assinatura.trim())
  return a.length === b.length && timingSafeEqual(a, b)
}

export const tokenWebhookValido = (esperado: string, recebido: unknown): boolean => {
  if (!esperado || typeof recebido !== 'string' || !recebido) return false
  const a = Buffer.from(esperado)
  const b = Buffer.from(recebido)
  return a.length === b.length && timingSafeEqual(a, b)
}

// ---------- Tetos ----------

export interface ContadoresLigacaoSinal {
  pessoaDia: number
  totalDia: number
  trialTotal: number
  ultimoMesmoMotivoEm: Date | null
  /** Contadores só do canal WhatsApp de emergência. */
  whatsappPessoaDia?: number
  whatsappTotalDia?: number
  whatsappUltimoMesmoMotivoEm?: Date | null
}

export type BloqueioLigacaoSinal =
  | { bloqueado: false }
  | { bloqueado: true; estado: 'BLOQUEADA_TETO'; teto: 'PESSOA_DIA' | 'TOTAL_DIA' | 'TRIAL_TOTAL' | 'INTERVALO'; erro: string }

/**
 * Tetos do canal Twilio/mock avaliados antes de discar/simular; canal
 * WhatsApp sem teto desde a v21 (opt-out é conferido antes, no destino). Trial só
 * trava discagem real (Twilio); mock não consome trial, mas respeita
 * pessoa/dia, total/dia e intervalo para o teste valer como ensaio.
 */
export function avaliarTetosLigacaoSinal(
  contadores: ContadoresLigacaoSinal, provedor: ProvedorLigacaoSinal, agora: Date,
): BloqueioLigacaoSinal {
  if (provedor === 'WHATSAPP_REAL' || provedor === 'WHATSAPP_EVOLUTION') {
    // v21/v22: WhatsApp real sem teto por pessoa/dia, total/dia ou intervalo.
    return { bloqueado: false }
  }
  if (contadores.pessoaDia >= TETOS_LIGACAO_SINAL.maxPessoaDia) {
    return { bloqueado: true, estado: 'BLOQUEADA_TETO', teto: 'PESSOA_DIA', erro: `Teto de ${TETOS_LIGACAO_SINAL.maxPessoaDia} sinais por pessoa/dia atingido. Nada foi discado.` }
  }
  if (contadores.totalDia >= TETOS_LIGACAO_SINAL.maxTotalDia) {
    return { bloqueado: true, estado: 'BLOQUEADA_TETO', teto: 'TOTAL_DIA', erro: `Teto de ${TETOS_LIGACAO_SINAL.maxTotalDia} sinais/dia no total atingido. Nada foi discado.` }
  }
  if (provedor === 'TWILIO' && contadores.trialTotal >= TETOS_LIGACAO_SINAL.maxTrialTotal) {
    return { bloqueado: true, estado: 'BLOQUEADA_TETO', teto: 'TRIAL_TOTAL', erro: `Teto de ${TETOS_LIGACAO_SINAL.maxTrialTotal} sinais do trial atingido. Nada foi discado.` }
  }
  const ultimo = contadores.ultimoMesmoMotivoEm
  if (ultimo && agora.getTime() - ultimo.getTime() < TETOS_LIGACAO_SINAL.intervaloMinimoMinutos * 60_000) {
    return { bloqueado: true, estado: 'BLOQUEADA_TETO', teto: 'INTERVALO', erro: `Intervalo mínimo de ${TETOS_LIGACAO_SINAL.intervaloMinimoMinutos} minutos para a mesma pessoa/motivo. Nada foi discado.` }
  }
  return { bloqueado: false }
}

/** Início do dia em America/Belem (UTC-3, mesmo padrão do catálogo). */
export function inicioDiaBelemSinal(agora: Date): Date {
  const OFFSET = 3 * 3600e3
  const local = new Date(agora.getTime() - OFFSET)
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + OFFSET)
}

/** Erro do provedor sem PII: sequências longas de dígitos viram máscara. */
export const sanitizarErroProvedor = (texto: string) =>
  texto.replace(/\+?\d[\d\s()-]{6,}\d/g, '**').slice(0, 300)

/**
 * Classificação honesta p/ agente/dona (auditoria itens 2-3): sucesso de
 * ligação real é SÓ ATENDIDA provada pelo motor. TOCANDO/RECUSADA/
 * SEM_RESPOSTA provam toque, não atendimento. OFERTADA histórica é falha
 * do stub — nunca sucesso, nunca tocou, nunca atendida.
 */
export function classificacaoLigacao(estado: string, detalhe?: unknown) {
  const d = (detalhe && typeof detalhe === 'object' ? detalhe : {}) as Record<string, unknown>
  const tocouMotor = d.tocou === true
  const tocouComprovado = tocouMotor
    && ['TOCANDO', 'ATENDIDA', 'RECUSADA', 'SEM_RESPOSTA'].includes(estado)
  const sucesso = estado === 'ATENDIDA' && tocouComprovado
  const classificacao =
    estado === 'OFERTADA' ? 'OFERTADA_HISTORICA_NAO_E_LIGACAO'
    : sucesso ? 'ATENDIDA'
    : estado === 'ATENDIDA' ? 'ATENDIDA_SEM_PROVA_DE_TOQUE'
    : estado === 'RECUSADA' && tocouComprovado ? 'TOCOU_RECUSADA'
    : estado === 'SEM_RESPOSTA' && tocouComprovado ? 'TOCOU_SEM_RESPOSTA'
    : estado === 'TOCANDO' && tocouComprovado ? 'TOCANDO'
    : ['PENDENTE_MOTOR', 'REIVINDICADA_MOTOR', 'CONECTANDO', 'DISCANDO'].includes(estado) ? 'AGUARDANDO_MOTOR'
    : estado.startsWith('BLOQUEADA_') ? 'BLOQUEADA'
    : estado === 'SIMULADA' ? 'SIMULADA'
    : 'FALHA'
  return { sucesso, tocouComprovado, classificacao }
}

/** Report do motor precisa ser internamente consistente com o toque. */
export function reportMotorConsistente(
  estado: EstadoReportMotor, tocou: boolean | undefined, states: string[],
): { ok: true; tocou: boolean } | { ok: false; erro: string } {
  const estados = states.map(x => x.toLowerCase())
  const provaToque = estados.some(x => ['ringing', 'active', 'answered', 'connecting'].includes(x))
  if (['TOCANDO', 'ATENDIDA', 'RECUSADA', 'SEM_RESPOSTA'].includes(estado)) {
    if (tocou === false) return { ok: false, erro: `Report inconsistente: ${estado} exige tocou=true provado pelo motor. OFERTADA/sem toque nunca vira ${estado}.` }
    if (tocou === undefined && !provaToque) return { ok: false, erro: `Report sem prova: ${estado} exige tocou=true ou states do motor (ringing/active).` }
    return { ok: true, tocou: true }
  }
  if (estado === 'FALHA_MOTOR' && tocou === true) {
    return { ok: false, erro: 'Report inconsistente: tocou=true não é FALHA_MOTOR; reporte SEM_RESPOSTA/RECUSADA/ATENDIDA conforme o motor.' }
  }
  return { ok: true, tocou: false }
}
