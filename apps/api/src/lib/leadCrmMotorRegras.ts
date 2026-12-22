// Regras puras do lead único do motor + fila única do vendedor (Fase 0,
// desenho 21/12/2026, aprovado pelo João 22/12/2026). Sem banco aqui: o
// serviço (leadCrmMotor.ts) aplica estas regras na transação; os testes
// cobrem esta camada sem tocar produção.
//
// Flag: LEAD_CRM_MOTOR desligada por padrão (ausente ou != '1'). A flag
// controla SÓ a entrada (registrar lead/fila novo): desligada, o motor
// mantém a fila local de hoje. Leitura/assumir/resolver NUNCA dependem da
// flag — rollback drena a fila pendente em vez de trancá-la (correção do
// Crítico, 22/12/2026). Ligar exige também a allowlist de pessoas
// (LEAD_CRM_MOTOR_PESSOAS): vazia = nenhum motor entra, mesmo com flag=1,
// para ligar só o motor do João na prova controlada.

import { createHash } from 'node:crypto'

export const leadCrmMotorLigado = (env: Record<string, string | undefined> = process.env): boolean =>
  env.LEAD_CRM_MOTOR === '1'

export const MOTIVOS_FILA = [
  'CONTATO_NOVO', 'INTENCAO_AMBIGUA', 'POS_VENDA', 'JA_COMPROU', 'INTENCAO_COMPRA', 'PRONTO_PROPOSTA',
] as const
export type MotivoFila = (typeof MOTIVOS_FILA)[number]

export const ORIGENS_FILA = ['WHATSAPP_MOTOR', 'ANUNCIO', 'ORGANICO', 'INDICACAO'] as const
export type OrigemFila = (typeof ORIGENS_FILA)[number]

export const STATUS_FILA = ['AGUARDANDO', 'ASSUMIDO', 'RESOLVIDO', 'EXPIRADO'] as const
export type StatusFila = (typeof STATUS_FILA)[number]

export const DESFECHOS_FILA = ['RESPONDIDO', 'VIROU_FLUXO', 'JA_CLIENTE', 'SEM_INTERESSE', 'DUPLICADO'] as const
export type DesfechoFila = (typeof DESFECHOS_FILA)[number]

/** Motivo que reabre oportunidade de quem já comprou (lead novo de recompra).
 *  Nos demais, lead FECHADO vira só fila pós-venda, sem lead novo/pitch. */
export const motivoReabreCliente = (motivo: MotivoFila): boolean =>
  motivo === 'INTENCAO_COMPRA' || motivo === 'PRONTO_PROPOSTA'

/** Prioridade do motivo na fila: contato que volta com motivo mais forte
 *  SOBE o item aberto (nunca desce, nunca duplica item). */
export const PRIORIDADE_MOTIVO: Record<MotivoFila, number> = {
  CONTATO_NOVO: 10, INTENCAO_AMBIGUA: 20, POS_VENDA: 30,
  JA_COMPROU: 40, INTENCAO_COMPRA: 50, PRONTO_PROPOSTA: 60,
}
export const motivoMaisPrioritario = (atual: MotivoFila, novo: MotivoFila): MotivoFila =>
  PRIORIDADE_MOTIVO[novo] > PRIORIDADE_MOTIVO[atual] ? novo : atual

/**
 * Um item ABERTO por contato/lead: se já há item AGUARDANDO/ASSUMIDO, o
 * contato novo soma ocorrência e sobe o motivo por prioridade — reabertura
 * nunca cria segundo item (nem por outro motivo, nem no dia seguinte, nem
 * por outro motor). Sem item aberto, cria.
 */
export function decisaoFilaAberta(
  aberto: { motivo: MotivoFila } | null, novoMotivo: MotivoFila,
): { acao: 'CRIAR' | 'SOMAR_OCORRENCIA'; motivoFinal: MotivoFila; subiuMotivo: boolean } {
  if (!aberto) return { acao: 'CRIAR', motivoFinal: novoMotivo, subiuMotivo: false }
  const motivoFinal = motivoMaisPrioritario(aberto.motivo, novoMotivo)
  return { acao: 'SOMAR_OCORRENCIA', motivoFinal, subiuMotivo: motivoFinal !== aberto.motivo }
}

/**
 * Plano de captura por motivo (correções do Crítico, 22/12/2026):
 * - JA_COMPROU/POS_VENDA: só vincula lead que já existe (aberto, perdido ou
 *   fechado); NUNCA cria lead de venda, nunca cadência, nunca sinal de
 *   retorno. Sem lead nenhum, a fila nasce sem lead (leadId nulo) para o
 *   vendedor decidir — cliente não some e não recebe pitch.
 * - INTENCAO_AMBIGUA/CONTATO_NOVO: lead pode nascer, mas SEM cadência até o
 *   vendedor assumir (humano assumiu, cadência automática não dispara).
 * - INTENCAO_COMPRA/PRONTO_PROPOSTA: captura completa de hoje, com cadência;
 *   recompra mantém o dono original (donoRecompra).
 */
export interface PlanoCapturaMotor {
  criarLeadNovo: boolean
  cadencia: boolean
  sinalRetorno: boolean
  reabreCliente: boolean
}
export function planoCapturaMotor(motivo: MotivoFila): PlanoCapturaMotor {
  if (motivo === 'JA_COMPROU' || motivo === 'POS_VENDA') {
    return { criarLeadNovo: false, cadencia: false, sinalRetorno: false, reabreCliente: false }
  }
  if (motivo === 'INTENCAO_AMBIGUA' || motivo === 'CONTATO_NOVO') {
    return { criarLeadNovo: true, cadencia: false, sinalRetorno: false, reabreCliente: false }
  }
  return { criarLeadNovo: true, cadencia: true, sinalRetorno: true, reabreCliente: true }
}

/** Recompra não troca de dono em silêncio: lead novo de quem já comprou fica
 *  com o vendedor da compra anterior; só cai em quem recebeu se a compra
 *  anterior não tinha dono. */
export const donoRecompra = (vendedorClienteId: string | null | undefined, quemRecebeuId: string): string =>
  vendedorClienteId ?? quemRecebeuId

export type OperacaoFila = 'ENTRADA' | 'LEITURA' | 'ASSUMIR' | 'RESOLVER'
/** Rollback: flag desligada barra só ENTRADA nova; ler/assumir/resolver
 *  seguem sempre, para drenar a fila pendente. */
export const operacaoFilaPermitida = (
  operacao: OperacaoFila, env: Record<string, string | undefined> = process.env,
): boolean => operacao !== 'ENTRADA' || leadCrmMotorLigado(env)

/** Allowlist de motores/pessoas (LEAD_CRM_MOTOR_PESSOAS, ids separados por
 *  vírgula). Vazia/ausente = ninguém entra (fail-closed): ligar a flag sem
 *  allowlist não liga motor nenhum; na prova, entra só o id do João. */
export const pessoasPermitidasLeadMotor = (
  env: Record<string, string | undefined> = process.env,
): string[] => (env.LEAD_CRM_MOTOR_PESSOAS ?? '').split(',').map(s => s.trim()).filter(Boolean)
export const pessoaPermitidaLeadMotor = (
  pessoaId: string, env: Record<string, string | undefined> = process.env,
): boolean => pessoasPermitidasLeadMotor(env).includes(pessoaId)

/** Números de equipe extras (LEAD_CRM_MOTOR_NUMEROS_EQUIPE, separados por
 *  vírgula): cobre número de motor ainda não cadastrado como assistente —
 *  equipe nunca vira lead, mesmo fora do cadastro. */
export const ehNumeroEquipeExtra = (
  telefone: string, env: Record<string, string | undefined> = process.env,
): boolean => {
  const alvo = normalizarTelefoneMotor(telefone)
  return (env.LEAD_CRM_MOTOR_NUMEROS_EQUIPE ?? '')
    .split(',').map(s => normalizarTelefoneMotor(s)).filter(Boolean).includes(alvo)
}

/**
 * Máscara da mensagem NO SERVIDOR (não confiar só no motor): e-mail, CPF/
 * CNPJ formatados e qualquer sequência de 8+ dígitos (telefone, cartão,
 * documento) viram máscara com só os últimos 4. Preço/modelo curtos
 * (ex.: "25.900", "XRE 300") não são atingidos.
 */
export function mascararMensagemServidor(texto: string): string {
  return texto
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email mascarado]')
    .replace(/(?:\+?\d[\s()./-]*){7,}\d/g, trecho => {
      const digitos = trecho.replace(/\D/g, '')
      return digitos.length >= 8 ? `****${digitos.slice(-4)}` : trecho
    })
}

/** Nenhum alerta automático de SLA existe nesta fase — nem para contato
 *  novo, nem para os demais. slaVenceEm é meta/ordenação da fila; não
 *  prometer alerta que não existe. */
export const alertaSlaFila = (_motivo: MotivoFila): boolean => false

/** Só dígitos, sem DDI 55 quando o tamanho é de número brasileiro. */
export function normalizarTelefoneMotor(v: string | null | undefined): string {
  let d = String(v ?? '').replace(/\D/g, '')
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2)
  return d
}

export const telefoneMascarado = (v: string | null | undefined): string => {
  const d = normalizarTelefoneMotor(v)
  return d.length >= 4 ? `****${d.slice(-4)}` : '****'
}

/** Dia em America/Belem (UTC-3 fixo, sem horário de verão) p/ idempotência. */
export function diaBelem(agora: Date): string {
  return new Date(agora.getTime() - 3 * 3600e3).toISOString().slice(0, 10)
}

/**
 * Chave de idempotência do registro do motor: mesmo contato + motivo no
 * mesmo dia (Belem) na mesma pessoa = mesmo item de fila (ocorrências
 * somam), nunca lead/fila duplicados por replay ou rajada.
 */
export function chaveIdempotenciaFila(pessoaId: string, telefone: string, motivo: MotivoFila, agora = new Date()): string {
  const base = `${pessoaId}|${normalizarTelefoneMotor(telefone)}|${motivo}|${diaBelem(agora)}`
  return createHash('sha256').update(base).digest('hex')
}

/**
 * Chave do contato (loja + telefone, hash — telefone inteiro nunca mora na
 * fila): é ela que garante UM item aberto por contato, qualquer motivo,
 * qualquer dia, qualquer motor (índice parcial único na migration). Vale
 * também para item sem lead (já-comprou sem vínculo no CRM).
 */
export function chaveContatoFila(lojaId: string, telefone: string): string {
  return createHash('sha256').update(`contato|${lojaId}|${normalizarTelefoneMotor(telefone)}`).digest('hex')
}

/**
 * SLA de 5 min seg–sáb 08–18 America/Belem (meta já aprovada). Fora do
 * horário vence às 08:05 do próximo dia útil (sáb depois das 18h e domingo
 * caem na segunda). Belem é UTC-3 fixo.
 */
export function slaVenceEmFila(agora = new Date()): Date {
  const belem = new Date(agora.getTime() - 3 * 3600e3)
  const dia = belem.getUTCDay() // 0 dom .. 6 sáb
  const hora = belem.getUTCHours()
  const dentro = dia >= 1 && dia <= 6 && hora >= 8 && hora < 18
  if (dentro) return new Date(agora.getTime() + 5 * 60e3)
  const alvo = new Date(belem)
  alvo.setUTCHours(8, 5, 0, 0)
  // Antes das 08h em dia útil: vence hoje 08:05. Depois das 18h ou domingo:
  // próximo dia útil (sáb->seg soma 2, dom->seg soma 1, dia útil soma 1).
  if (dia === 0) alvo.setUTCDate(alvo.getUTCDate() + 1)
  else if (hora >= 18) alvo.setUTCDate(alvo.getUTCDate() + (dia === 6 ? 2 : 1))
  return new Date(alvo.getTime() + 3 * 3600e3)
}

export interface EntradaLeadMotor {
  pessoaId: string
  telefone: string
  nomePerfil: string | null
  motivo: MotivoFila
  origem: OrigemFila
  origemAnuncio: string | null
  modeloInteresse: string | null
  ultimaMensagemMascarada: string | null
  tipoMidia: string | null
  mensagemExternaId: string | null
  idempotencyKey: string | null
}

const textoOuNull = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null

/** Valida o corpo do POST lead-motor. Telefone inteiro só entra aqui (motor
 *  -> servidor, chave do dono); nunca volta em resposta/log. */
export function validarEntradaLeadMotor(
  body: unknown,
): { ok: true; dados: EntradaLeadMotor } | { ok: false; erro: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const pessoaId = textoOuNull(b.pessoaId, 64)
  if (!pessoaId) return { ok: false, erro: 'pessoaId é obrigatório (dono do motor que recebeu o contato).' }
  const telefone = normalizarTelefoneMotor(typeof b.telefone === 'string' ? b.telefone : '')
  if (telefone.length < 10 || telefone.length > 11) {
    return { ok: false, erro: 'telefone deve ter DDD + número (10 ou 11 dígitos, com ou sem 55).' }
  }
  const motivo = textoOuNull(b.motivo, 32)
  if (!motivo || !(MOTIVOS_FILA as readonly string[]).includes(motivo)) {
    return { ok: false, erro: `motivo deve ser um de: ${MOTIVOS_FILA.join(', ')}.` }
  }
  const origemBruta = textoOuNull(b.origem, 32) ?? 'WHATSAPP_MOTOR'
  if (!(ORIGENS_FILA as readonly string[]).includes(origemBruta)) {
    return { ok: false, erro: `origem deve ser uma de: ${ORIGENS_FILA.join(', ')}.` }
  }
  return {
    ok: true,
    dados: {
      pessoaId,
      telefone,
      nomePerfil: textoOuNull(b.nomePerfil, 120),
      motivo: motivo as MotivoFila,
      origem: origemBruta as OrigemFila,
      origemAnuncio: textoOuNull(b.origemAnuncio, 64),
      modeloInteresse: textoOuNull(b.modeloInteresse, 80),
      // Mascarada de novo NO SERVIDOR (não confiar só no motor); teto curto
      // p/ não virar depósito de texto.
      ultimaMensagemMascarada: (() => {
        const t = textoOuNull(b.ultimaMensagemMascarada, 280)
        return t ? mascararMensagemServidor(t) : null
      })(),
      tipoMidia: textoOuNull(b.tipoMidia, 32),
      mensagemExternaId: textoOuNull(b.mensagemExternaId, 128),
      idempotencyKey: textoOuNull(b.idempotencyKey, 128),
    },
  }
}

export interface ItemFilaRegra {
  status: string
  vendedorId: string
  assumidoPorId: string | null
}

/** Quem enxerga o item: gestão (dono/supervisor) tudo; vendedor só a fila
 *  dele (dono do lead/motor) ou o que ele mesmo assumiu. */
export const podeVerItemFila = (
  item: ItemFilaRegra, quem: { gestao: boolean; vendedorId: string | null },
): boolean => quem.gestao || (!!quem.vendedorId && (item.vendedorId === quem.vendedorId || item.assumidoPorId === quem.vendedorId))

/** Assumir é condicional: só AGUARDANDO; quem já assumiu recebe 409 com o
 *  nome de quem pegou (a trava de verdade é o update condicional no banco). */
export function decisaoAssumir(
  item: ItemFilaRegra, quemId: string,
): { ok: true; jaEraMeu: boolean } | { ok: false; status: 409; assumidoPorId: string | null } {
  if (item.status === 'AGUARDANDO') return { ok: true, jaEraMeu: false }
  if (item.status === 'ASSUMIDO' && item.assumidoPorId === quemId) return { ok: true, jaEraMeu: true }
  return { ok: false, status: 409, assumidoPorId: item.assumidoPorId }
}

/** Resolver: só quem assumiu ou a gestão; item já resolvido é idempotente. */
export function decisaoResolver(
  item: ItemFilaRegra, quem: { gestao: boolean; id: string },
): { ok: true; jaResolvido: boolean } | { ok: false; status: 409 } {
  if (item.status === 'RESOLVIDO') return { ok: true, jaResolvido: true }
  if (quem.gestao || item.assumidoPorId === quem.id) return { ok: true, jaResolvido: false }
  return { ok: false, status: 409 }
}
