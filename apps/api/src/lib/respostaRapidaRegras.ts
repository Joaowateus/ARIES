// Resposta rápida imediata (Doutrina ARIES v27, decisão do João
// 19/12/2026): 1–2 minutos do ciclo do agente pessoal é longo demais.
// A primeira resposta sai do próprio servidor, no webhook, em segundos
// (alvo 5–15s com o "digitando"), acolhendo e qualificando no escopo
// seguro — sem preço/condição/estoque inventados. Tema sensível recebe
// acolhimento imediato + escalação registrada para a dona/agente
// pessoal, que continua a conversa. Regras puras, sem banco/envio/LLM:
// nenhum custo de API, nenhuma espera de cadência de agente.

export type TipoRespostaRapida = 'SAUDACAO' | 'QUALIFICACAO' | 'ESCALACAO' | 'AGRADECIMENTO'

export interface RespostaRapida {
  texto: string
  tipo: TipoRespostaRapida
  /** Tema fora do escopo seguro: dona/agente pessoal precisa assumir. */
  escalar: boolean
  motivoEscalacao: string | null
}

const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

const SENSIVEL: Array<{ motivo: string; padrao: RegExp }> = [
  { motivo: 'PRECO_OU_CONDICAO', padrao: /r\$|\bpreco\b|\bvalor(es)?\b|\bcusta\b|\bparcela(s|mento)?\b|\bentrada\b|\bfinancia(r|mento)?\b|\bdesconto\b|\bjuros\b|\bboleto\b|\bpix\b|\bpagamento\b/ },
  { motivo: 'ESTOQUE_OU_DISPONIBILIDADE', padrao: /\bestoque\b|\bdisponivel\b|\btem (a|o|essa|esse)\b|\bchegou\b|\bseparar\b|\breservar\b/ },
  { motivo: 'DOCUMENTO_OU_DADO', padrao: /\bcpf\b|\brg\b|\bcnh\b|\bdocumento(s)?\b|\bcomprovante\b|\bcontrato\b/ },
  { motivo: 'RECLAMACAO', padrao: /\breclam|\bproblema\b|\bdefeito\b|\bquebrou\b|\bnão funciona\b|\bnao funciona\b|\bcancelar\b|\bdevolu/ },
]

const SAUDACAO = /^(oi+|ola|opa|eai|e ai|bom dia|boa tarde|boa noite|fala|hey|hello)\b/
const AGRADECIMENTO = /\b(obrigad[oa]|valeu|agradeco|brigad[oa])\b/
const MODELO = /\b(cg|fan|titan|start|pop|biz|bros|xre|cb|fazer|fz|mt|lander|crosser|nmax|pcx|adv|tornado|twister|factor|ybr|crypton|neo|fluo|elite|sh|city|n ?max)\s?(\d{2,3})?\b/

function saudacaoPorHora(agora: Date): string {
  const hora = Number(new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Belem', hour: 'numeric', hour12: false,
  }).format(agora))
  if (hora < 12) return 'Bom dia'
  if (hora < 18) return 'Boa tarde'
  return 'Boa noite'
}

const primeiroNome = (nome: string | null | undefined): string | null => {
  const limpo = (nome ?? '').trim().split(/\s+/)[0]
  // Nome de perfil que é telefone/identificador não vira vocativo.
  if (!limpo || /^\+?\d[\d\s()-]*$/.test(limpo) || limpo.length < 2) return null
  return limpo.charAt(0).toUpperCase() + limpo.slice(1)
}

/**
 * Gera a resposta rápida da mensagem que acabou de chegar. Determinística
 * por conteúdo (sem sorteio): saudação pura acolhe e pergunta o que a
 * pessoa procura; modelo citado qualifica em cima dele; tema sensível
 * acolhe e escala sem inventar; resto acolhe e propõe próximo passo.
 */
export function gerarRespostaRapida(args: {
  texto: string
  nomeContato?: string | null
  nomeVendedor: string
  conversaNova: boolean
  agora?: Date
}): RespostaRapida {
  const agora = args.agora ?? new Date()
  const t = normalizar(args.texto.trim())
  const nome = primeiroNome(args.nomeContato)
  const vocativo = nome ? `, ${nome}` : ''
  const vendedor = primeiroNome(args.nomeVendedor) ?? args.nomeVendedor

  for (const s of SENSIVEL) {
    if (s.padrao.test(t)) {
      return {
        tipo: 'ESCALACAO', escalar: true, motivoEscalacao: s.motivo,
        texto: `${saudacaoPorHora(agora)}${vocativo}! Já recebi tua mensagem e já estou verificando isso pra ti com ${vendedor === 'João' || vendedor === 'Joao' ? 'o Mateus' : vendedor}. Me confirma só: é sobre qual moto que tu estás falando?`,
      }
    }
  }
  if (AGRADECIMENTO.test(t) && t.length < 60) {
    return {
      tipo: 'AGRADECIMENTO', escalar: false, motivoEscalacao: null,
      texto: `Imagina${vocativo}! Qualquer coisa, me chama por aqui que eu te ajudo.`,
    }
  }
  const modelo = t.match(MODELO)
  if (modelo) {
    const rotulo = modelo[0].trim().toUpperCase().replace(/\s+/, ' ')
    return {
      tipo: 'QUALIFICACAO', escalar: false, motivoEscalacao: null,
      texto: `${saudacaoPorHora(agora)}${vocativo}! Vi que tu tens interesse na ${rotulo}. Ela seria pra trabalho, pro dia a dia ou pra passeio? E tu já tens moto hoje?`,
    }
  }
  if (SAUDACAO.test(t) && t.length < 40) {
    return {
      tipo: 'SAUDACAO', escalar: false, motivoEscalacao: null,
      texto: args.conversaNova
        ? `${saudacaoPorHora(agora)}${vocativo}! Aqui é da loja, eu te ajudo por aqui. Tu estás procurando alguma moto específica ou queres que eu te mostre as opções?`
        : `${saudacaoPorHora(agora)}${vocativo}! Como posso te ajudar hoje?`,
    }
  }
  return {
    tipo: 'QUALIFICACAO', escalar: false, motivoEscalacao: null,
    texto: `Recebido${vocativo}! Já estou vendo isso pra ti. Me conta um pouco mais: tu estás procurando uma moto pra comprar agora ou ainda estás pesquisando?`,
  }
}
