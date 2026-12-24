// Modelo da IA para o sistema inteiro (Social Media e Copiloto Comercial).
// Padrão: Claude Haiku 4.5, o mais barato da Anthropic (US$ 1 / US$ 5 por
// milhão de tokens de entrada / saída), que cobre o que o sistema pede:
// textos curtos sobre números prontos e saída estruturada (JSON validado).
// Para trocar sem mexer no código: IA_MODELO na Vercel (ou SM_IA_MODELO /
// COPILOTO_IA_MODELO para trocar só uma das partes), por exemplo
// claude-sonnet-5-5 (melhor e mais caro) ou claude-opus-5-5.
import Anthropic from '@anthropic-ai/sdk'

// ---------- Trava da API paga (ordem do João: nada de API paga no sistema) ----------
// A IA da Anthropic só liga com as DUAS coisas no ambiente: IA_MODO=API e a
// ANTHROPIC_API_KEY. Sem IA_MODO=API (o padrão), nenhuma chamada sai, mesmo
// que a chave continue na Vercel: cada tela segue com o texto por regra.
// Toda conexão com a Anthropic nasce em clienteAnthropic(), que recusa com a
// trava fechada — nenhum outro arquivo cria o cliente (o teste test:ia confere).

export function iaLigada(): boolean {
  return (process.env.IA_MODO ?? '').trim().toUpperCase() === 'API' && !!process.env.ANTHROPIC_API_KEY?.trim()
}

/** Por que a IA está desligada (null quando está ligada). */
export function motivoIaDesligada(): string | null {
  if ((process.env.IA_MODO ?? '').trim().toUpperCase() !== 'API') return 'a IA paga está desligada por ordem do João: falta IA_MODO=API no servidor (a ANTHROPIC_API_KEY sozinha não liga) e nenhuma chamada sai para a Anthropic'
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return 'a chave da IA (ANTHROPIC_API_KEY) não está configurada no servidor da API'
  return null
}

export class IaDesligada extends Error {
  constructor() { super(motivoIaDesligada() ?? 'IA desligada'); this.name = 'IaDesligada' }
}

const clientes = new Map<number, Anthropic>()
/** O único jeito de falar com a Anthropic: com a trava fechada, lança IaDesligada antes de qualquer rede. */
export function clienteAnthropic(timeout: number): Anthropic {
  if (!iaLigada()) throw new IaDesligada()
  let c = clientes.get(timeout)
  // A chave (e o ANTHROPIC_BASE_URL dos testes locais) vem do ambiente. Sem nova tentativa:
  // a função da Vercel tem 30 s no total e, sem resposta a tempo, o texto por regra assume.
  if (!c) { c = new Anthropic({ timeout, maxRetries: 0 }); clientes.set(timeout, c) }
  return c
}

export const MODELO_PADRAO = 'claude-haiku-4-5'

export function modeloDa(parte: 'SM' | 'COPILOTO'): string {
  const especifico = parte === 'SM' ? process.env.SM_IA_MODELO : process.env.COPILOTO_IA_MODELO
  return especifico?.trim() || process.env.IA_MODELO?.trim() || MODELO_PADRAO
}

// Os modelos Haiku e os da geração 4.5 e anteriores não têm o parâmetro de
// esforço nem a busca na web com filtro dinâmico (só a versão básica).
const GERACAO_ANTIGA = /haiku|claude-(opus|sonnet)-4-(0|1|5)\b|claude-3/

/** Esforço baixo onde o modelo aceita (pouco raciocínio: só redigir sobre fatos prontos). */
export function esforco(modelo: string): { effort?: 'low' } {
  return GERACAO_ANTIGA.test(modelo) ? {} : { effort: 'low' }
}

/** `output_config` só com o esforço, ou nada (sem campo vazio) quando o modelo não tem o parâmetro. */
export function saidaSimples(modelo: string): { output_config?: { effort: 'low' } } {
  return GERACAO_ANTIGA.test(modelo) ? {} : { output_config: { effort: 'low' } }
}

/** Ferramenta de busca na web na versão que o modelo aceita. */
export function ferramentaBusca(modelo: string): Anthropic.ToolUnion {
  const local = { type: 'approximate' as const, country: 'BR' }
  return GERACAO_ANTIGA.test(modelo)
    ? { type: 'web_search_20250305', name: 'web_search', max_uses: 3, user_location: local }
    : { type: 'web_search_20260209', name: 'web_search', max_uses: 3, allowed_callers: ['direct'], user_location: local }
}
