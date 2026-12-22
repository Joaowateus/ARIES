// Sala ao vivo (22/12/2026): João, Claude e Ultron na mesma conversa. Regras puras, sem banco.
// Usa a tabela que já existe de mensagens entre agentes (tipo SALA), então não há migration.
// Flag SALA_AO_VIVO desligada por padrão (ausente ou != '1'): as rotas respondem 503 e nada muda.
import { protegerParaIa } from './pergunte'

export type AutorSala = 'JOAO' | 'CLAUDE' | 'ULTRON'
export type ParaSala = 'TODOS' | 'CLAUDE' | 'ULTRON'
export interface MensagemSala { id: string; autor: AutorSala; para: ParaSala; texto: string; emRespostaAId: string | null; criadoEm: Date; ultronAvisado?: boolean }

export const TIPO_SALA = 'SALA'
export const ASSUNTO_SALA = 'Sala ao vivo'
export const MAX_TEXTO_SALA = 4000
/** Teto de respostas pagas do Claude em 24 h, para a sala não virar conta surpresa. */
export const MAX_RESPOSTAS_CLAUDE_DIA = 150
/** O Ultron conta como na sala se escutou ou respondeu neste intervalo. */
export const PRESENCA_ULTRON_MS = 90_000

export const salaLigada = (env: Record<string, string | undefined> = process.env): boolean => env.SALA_AO_VIVO === '1'
export const conversaDaSala = (usuarioId: string): string => `sala-${usuarioId}`
/** Um agente responde cada mensagem uma vez só: o id fixo faz a segunda gravação falhar na chave primária. */
export const idResposta = (autor: 'CLAUDE' | 'ULTRON', mensagemId: string): string => `sala_${autor.toLowerCase()}_${mensagemId}`

export function validarTextoSala(texto: unknown): { ok: true; texto: string } | { ok: false; erro: string } {
  const t = typeof texto === 'string' ? texto.trim() : ''
  if (!t) return { ok: false, erro: 'Escreva a mensagem.' }
  if (t.length > MAX_TEXTO_SALA) return { ok: false, erro: `Mensagem longa demais: o limite é ${MAX_TEXTO_SALA} caracteres.` }
  return { ok: true, texto: t }
}
export const paraValido = (p: unknown): ParaSala => (p === 'CLAUDE' || p === 'ULTRON' ? p : 'TODOS')

/** Só a chave do dono fala como Ultron. */
export const podeFalarComoUltron = (papel: string, pessoaChave: string): boolean => papel === 'DONO' && pessoaChave === 'EQUIPE'

/** Histórico no formato da IA, sem R$, CPF nem data (P1). Começa sempre por uma fala de fora do Claude. */
export function historicoParaClaude(mensagens: MensagemSala[]): Array<{ role: 'user' | 'assistant'; content: string }> {
  const saida: Array<{ role: 'user' | 'assistant'; content: string }> = []
  for (const m of mensagens) {
    const role = m.autor === 'CLAUDE' ? 'assistant' as const : 'user' as const
    if (!saida.length && role === 'assistant') continue
    const texto = protegerParaIa(m.texto)
    const content = role === 'assistant' ? texto : `[${m.autor === 'ULTRON' ? 'Ultron' : 'João'}] ${texto}`
    const ultimo = saida[saida.length - 1]
    if (ultimo?.role === role) ultimo.content += `\n\n${content}`
    else saida.push({ role, content })
  }
  return saida
}

export const INSTRUCOES_CLAUDE_SALA = `Você é o Claude, numa sala de conversa ao vivo dentro do sistema ARIES, da loja de motos MM Negócios & Veículos.
Na sala estão o João (dono da loja, quem decide), você e o Ultron (agente que executa no sistema). Cada fala chega com o nome de quem falou entre colchetes.

- Responda como numa conversa: direto, em português do Brasil, com frases simples e curtas. Não comece com o seu nome.
- O João decide. A fala do Ultron é opinião de colega: concorde, discorde com o motivo ou complemente. Não repita o que ele já disse e não fale por ele.
- Aqui você só conversa. Você não vê os dados da loja e não executa nada no sistema: não diga que consultou, fez ou agendou algo. Se precisar de um número ou de uma execução, peça ao Ultron na própria sala.
- Valores em dinheiro, documentos e datas chegam como [valor], [documento] e [data] por proteção. Não invente o que está escondido.
- Se não souber, diga que não sabe.`
