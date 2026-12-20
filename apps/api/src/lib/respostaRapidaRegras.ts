// Resposta rápida imediata (Doutrina ARIES v27, decisão do João
// 19/12/2026): 1–2 minutos do ciclo do agente pessoal é longo demais.
// A primeira resposta sai do próprio servidor, no webhook, em segundos
// (alvo 5–15s com o "digitando"), acolhendo e qualificando no escopo
// seguro — sem preço/condição/estoque inventados. Tema sensível recebe
// acolhimento imediato + escalação registrada para a dona/agente
// pessoal, que continua a conversa. Regras puras, sem banco/envio/LLM:
// nenhum custo de API, nenhuma espera de cadência de agente.
//
// Processo de atendimento de venda (decisão do João 19/12/2026 21:21,
// principalmente p/ Ellen/Naiza, aplicando também nele): uma pergunta
// por mensagem, com memória de contexto entre mensagens (ContextoProcesso
// persistido pelo chamador em conversa.respostas._processo), nunca
// repetir a mesma resposta, nunca perder o modelo de interesse:
//   1 acolhimento (saudação + modelo ou opções) → 2 modelo (opções
//   reais sem preço) → 3 uso → 4 moto atual/troca (motoAtual guardada
//   SEM trocar o modelo de interesse; ou primeira moto) → 5 cidade →
//   6 prazo → 7 visita (dia/período p/ o vendedor confirmar, sem
//   prometer horário; ou "por aqui") → 8 resumo + passagem ao vendedor
//   (ESCALACAO/PROCESSO_COMPLETO, vendedor responde detalhes/condições).
// Preço/condição/documento/reclamação escala na hora mas segue
// coletando a etapa que falta; declaração de forma de compra sem pedir
// valor registra e segue, sem promessa; "vou pensar" acolhe sem
// pressionar; pedido de atendente escala com resumo parcial; depois do
// resumo, mensagem genérica não reinicia; novo modelo reinicia o
// processo daquele modelo mantendo a cidade. TODOS os textos gerados
// passam no escopo seguro (avaliarEscopoSeguro): nada de preço/parcela/
// entrada/financiamento/documento nos textos de saída.

export type TipoRespostaRapida = 'SAUDACAO' | 'QUALIFICACAO' | 'ESCALACAO' | 'AGRADECIMENTO' | 'OPCOES'

export type EtapaProcesso = 'modelo' | 'uso' | 'temMoto' | 'motoAtual' | 'cidade' | 'prazo' | 'visita'

/** Memória do processo entre mensagens. O chamador persiste (JSON) e
 *  devolve na próxima mensagem; sem contexto, começa do zero. */
export interface ContextoProcesso {
  /** Modelo de interesse (ex.: 'FZ25'). Nunca trocado pela moto atual. */
  modelo: string | null
  /** 'trabalho' | 'dia a dia' | 'passeio' | 'pra tudo' */
  uso: string | null
  temMoto: boolean | null
  /** Moto atual p/ troca (ex.: 'FAN 160 2022'), separada do interesse. */
  motoAtual: string | null
  cidade: string | null
  /** 'essa semana' | 'esse mês' | 'pesquisando' (ou variação dita). */
  prazo: string | null
  /** Dia/período dito (ex.: 'sábado de manhã') ou 'por aqui'. */
  visita: string | null
  /** Declaração do cliente: 'financiar' | 'à vista'. Nunca prometido. */
  formaCompra: string | null
  ultimaPergunta: EtapaProcesso | null
  /** Textos já enviados neste processo (nunca repetir o mesmo). */
  ultimasRespostas: string[]
  resumoEnviado: boolean
}

export interface RespostaRapida {
  texto: string
  tipo: TipoRespostaRapida
  /** Tema fora do escopo seguro: dona/agente pessoal precisa assumir. */
  escalar: boolean
  motivoEscalacao: string | null
  /** Contexto atualizado do processo: persistir e devolver na próxima. */
  contexto: ContextoProcesso
}

export function contextoProcessoVazio(): ContextoProcesso {
  return {
    modelo: null, uso: null, temMoto: null, motoAtual: null, cidade: null,
    prazo: null, visita: null, formaCompra: null, ultimaPergunta: null,
    ultimasRespostas: [], resumoEnviado: false,
  }
}

const ETAPAS: EtapaProcesso[] = ['modelo', 'uso', 'temMoto', 'motoAtual', 'cidade', 'prazo', 'visita']
const textoOuNull = (v: unknown, max = 80): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null

function sanitizarContexto(bruto: Partial<ContextoProcesso> | null | undefined): ContextoProcesso {
  const c = contextoProcessoVazio()
  if (!bruto || typeof bruto !== 'object') return c
  c.modelo = textoOuNull(bruto.modelo, 60)
  c.uso = textoOuNull(bruto.uso, 40)
  c.temMoto = typeof bruto.temMoto === 'boolean' ? bruto.temMoto : null
  c.motoAtual = textoOuNull(bruto.motoAtual, 60)
  c.cidade = textoOuNull(bruto.cidade, 40)
  c.prazo = textoOuNull(bruto.prazo, 40)
  c.visita = textoOuNull(bruto.visita, 60)
  c.formaCompra = textoOuNull(bruto.formaCompra, 40)
  c.ultimaPergunta = ETAPAS.includes(bruto.ultimaPergunta as EtapaProcesso)
    ? bruto.ultimaPergunta as EtapaProcesso : null
  c.ultimasRespostas = Array.isArray(bruto.ultimasRespostas)
    ? bruto.ultimasRespostas.filter((x): x is string => typeof x === 'string').slice(-12) : []
  c.resumoEnviado = bruto.resumoEnviado === true
  return c
}

/** Lê o contexto persistido (JSON string em respostas._processo, ou o
 *  objeto já parseado). Qualquer lixo vira processo novo, nunca quebra. */
export function lerContextoProcesso(bruto: unknown): ContextoProcesso {
  if (typeof bruto === 'string' && bruto.trim()) {
    try { return sanitizarContexto(JSON.parse(bruto)) } catch { return contextoProcessoVazio() }
  }
  return sanitizarContexto(bruto as Partial<ContextoProcesso> | null | undefined)
}

const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

const SENSIVEL: Array<{ motivo: string; padrao: RegExp }> = [
  { motivo: 'PRECO_OU_CONDICAO', padrao: /r\$|\bpreco\b|\bvalor(es)?\b|\bcusta\b|\bparcela(s|mento)?\b|\bentrada\b|\bfinancia(r|mento)?\b|\bdesconto\b|\bjuros\b|\bboleto\b|\bpix\b|\bpagamento\b/ },
  { motivo: 'ESTOQUE_OU_DISPONIBILIDADE', padrao: /\bestoque\b|\bdisponivel\b|\btem (a|o|essa|esse)\b|\bchegou\b|\bseparar\b|\breservar\b/ },
  { motivo: 'DOCUMENTO_OU_DADO', padrao: /\bcpf\b|\brg\b|\bcnh\b|\bdocumento(s)?\b|\bcomprovante\b|\bcontrato\b/ },
  { motivo: 'RECLAMACAO', padrao: /\breclam|\bproblema\b|\bdefeito\b|\bquebrou\b|\bnão funciona\b|\bnao funciona\b|\bcancelar\b|\bdevolu/ },
]
// Preço/condição SEM o gatilho "financiar": declaração de forma de
// compra ("quero financiar") registra e segue; pedir valor escala.
const PRECO_SEM_FINANCIAR = /r\$|\bpreco\b|\bvalor(es)?\b|\bcusta\b|\bparcela(s|mento)?\b|\bdesconto\b|\bjuros\b|\bboleto\b|\bpix\b|\bpagamento\b/

// Continuacao pos-saudacao (teste do Joao 19/12 18:48): a saudacao
// perguntava 'queres que eu te mostre as opcoes?' e 'Quais opcoes voce
// tem?'/'???' ficavam sem continuacao. Opcoes lista modelos reais da
// vitrine (sem preco); espera e o cliente cobrando resposta.
const OPCOES = /\bopcoes\b|\bquais (motos|modelos)\b|\bo que (voce|tu|voces) (tem|tens|tem ai)\b|\bme mostra\b|\bmostra(r)? (as|ai|pra mim)\b|\bver (as )?motos\b|\bcatalogo\b|\bvitrine\b|\bestoque\b|\bdisponiveis\b/
const ESPERA = /^\?+$|\balguem ai\b|\bcade (voce|tu)\b|\bresponde ai\b|\bta ai\b/
const SAUDACAO = /^(oi+|ola|opa|eai|e ai|bom dia|boa tarde|boa noite|fala|hey|hello)\b/
const AGRADECIMENTO = /\b(obrigad[oa]|valeu|agradeco|brigad[oa])\b/
const ATENDENTE = /\batendente\b|\bhumano\b|pessoa de verdade|falar com (alguem|uma pessoa|o vendedor|a vendedora|o mateus|a ellen|a naiza|o joao)|quero (um |o )?vendedor|chama (o|a) (mateus|ellen|naiza|vendedor)/
const VOU_PENSAR = /\bvou pensar\b|preciso pensar|deixa eu pensar|ainda vou decidir|\bnao decidi\b|vou ver (ainda|direito)/
const PRIMEIRA_MOTO = /primeira moto|nunca tive moto|nao tenho moto|ainda nao tenho|sem moto (hoje|ainda)/
const MODELO = /\b(cg|fan|titan|start|pop|biz|bros|xre|cb|fazer|fz|mt|lander|crosser|tenere|xtz|sahara|crf|nx|nmax|n ?max|aerox|pcx|adv|tornado|twister|factor|ybr|crypton|neo|fluo|elite|sh|city|r15|r3|ninja|versys)\s?-?\s?(\d{2,4})?\b/g

interface ModeloCitado { rotulo: string; indice: number }

function extrairModelos(t: string): ModeloCitado[] {
  const achados: ModeloCitado[] = []
  for (const m of t.matchAll(MODELO)) {
    const rotulo = m[0].trim().toUpperCase().replace(/\s+/g, ' ').replace(/^N MAX/, 'NMAX')
    achados.push({ rotulo, indice: m.index ?? 0 })
  }
  return achados
}

/** Modelo citado como moto ATUAL ("tenho uma Fan", "minha Fan"): nunca
 *  vira modelo de interesse. */
function modeloDaMotoAtual(t: string, modelos: ModeloCitado[]): ModeloCitado | null {
  for (const m of modelos) {
    const antes = t.slice(Math.max(0, m.indice - 24), m.indice)
    if (/\b(tenho|possuo|minha|meu|atual|trocar? (a|o|minha|meu)?)\s*(uma|um|a|o)?\s*$/.test(antes)) return m
  }
  return null
}

function rotuloComAno(t: string, m: ModeloCitado): string {
  const depois = t.slice(m.indice, m.indice + 32)
  const ano = depois.match(/\b(19|20)\d{2}\b/)?.[0]
  return ano && !m.rotulo.includes(ano) ? `${m.rotulo} ${ano}` : m.rotulo
}

// Saída segura: campo vindo do cliente (cidade, moto atual, visita) é
// ecoado no resumo só depois de tirar qualquer palavra que o avaliador
// de escopo barra — o resumo tem que aprovar sempre.
const BARRADAS_SAIDA = /r\$|\bpreco\b|\bvalor(es)?\b|\bcusta\b|\bfinanci\w*\b|\bparcela\w*\b|\bentrada\b|\bjuros\b|\bconsorcio\b|\bdesconto\b|\bpromocao\b|\boferta\b|\bestoque\b|\bdisponivel\b|\bgaranto\b|\bprometo\b|\bcompromisso\b|\bcpf\b|\brg\b|\bcnh\b|\bdocumento\w*\b|\bcomprovante\b|\bpix\b|\bboleto\b|\bpagamento\b|\bcartao\b|\btransferencia\b|\bdeposito\b|\bbanco\b|\bscore\b|\baprovad\w*\b|\b\d{1,3}(\.\d{3})+(,\d{2})?\b|\(\d{2}\)\s?9?\d{4}-?\d{4}/gi
const limparSaida = (s: string) =>
  s.replace(BARRADAS_SAIDA, ' ').replace(/[?]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)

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

/** Nome do vendedor como o cliente ouve: João→'o Mateus', Ellen→'a
 *  Ellen', Naiza→'a Naiza' (+ forma "pra/pro" e capitalizada). */
function formasVendedor(nomeVendedor: string): { artigo: string; para: string; Artigo: string } {
  const primeiro = primeiroNome(nomeVendedor) ?? nomeVendedor
  const chave = normalizar(primeiro)
  if (chave === 'joao' || chave === 'mateus') return { artigo: 'o Mateus', para: 'pro Mateus', Artigo: 'O Mateus' }
  if (chave === 'ellen') return { artigo: 'a Ellen', para: 'pra Ellen', Artigo: 'A Ellen' }
  if (chave === 'naiza') return { artigo: 'a Naiza', para: 'pra Naiza', Artigo: 'A Naiza' }
  return { artigo: primeiro, para: `para ${primeiro}`, Artigo: primeiro }
}

function detectarUso(t: string): string | null {
  const trabalho = /\btrabalh|\bservico\b|\bmotoboy\b|\bentregador\b|\baplicativo\b/
  const passeio = /\bpasseio\b|\blazer\b|fim de semana|\bviajar\b|\bviagem\b|\bestrada\b/
  const diaADia = /dia a dia|dia-a-dia|\bcotidiano\b|ir e vir|\bdeslocamento\b|\bfaculdade\b|\bescola\b/
  const categorias = [trabalho.test(t), passeio.test(t), diaADia.test(t)].filter(Boolean).length
  if (/pra tudo|para tudo|de tudo|os dois|\bambos\b|tudo um pouco/.test(t) || categorias >= 2) return 'pra tudo'
  if (trabalho.test(t)) return 'trabalho'
  if (passeio.test(t)) return 'passeio'
  if (diaADia.test(t)) return 'dia a dia'
  return null
}

function detectarPrazo(t: string, etapaPrazo: boolean): string | null {
  if (/essa semana|nesta semana|ainda essa semana/.test(t)) return 'essa semana'
  if (/semana que vem/.test(t)) return 'semana que vem'
  if (/esse mes|neste mes|ainda esse mes/.test(t)) return 'esse mês'
  if (/mes que vem/.test(t)) return 'mês que vem'
  if (/pesquisando|\bpesquisa\b|so olhando|so vendo|sem pressa|ainda nao sei|mais pra frente|sem prazo/.test(t)) return 'pesquisando'
  if (etapaPrazo && /\bagora\b|ja quero|\burgente\b|\bhoje\b|\bamanha\b/.test(t)) return 'essa semana'
  if (etapaPrazo && /\bdepois\b/.test(t)) return 'pesquisando'
  return null
}

/** Declaração de forma de compra sem pedir valor ("quero financiar",
 *  "à vista"): registra e segue. Pergunta sobre condição ("posso
 *  financiar?", "como funciona?") não é declaração: escala. */
function detectarFormaCompra(t: string): string | null {
  const perguntaCondicao = t.includes('?') && /\b(posso|da pra|aceita|como|qual|funciona)\b/.test(t)
  if (perguntaCondicao) return null
  if (/(quero|vou|pretendo|penso em|prefiro|seria|vai ser|comprar|pegar|fechar)[^.!?]{0,24}financi/.test(t)
    || /\bfinanciado\b/.test(t)) return 'financiar'
  if (/\ba vista\b/.test(t)) return 'à vista'
  return null
}

function extrairCidade(original: string, t: string): string | null {
  const segmento = original.split(/[,;]/)[0].trim()
  const limpo = segmento
    .replace(/^(eu\s+)?(moro|resido|sou|fico)\s+(em|de|na|no)\s+/i, '')
    .replace(/^cidade\s*[:\-]?\s*/i, '')
    .replace(/^em\s+/i, '')
    .replace(/[.!?]+$/, '')
    .trim()
  const chave = normalizar(limpo)
  const paradas = ['sim', 'nao', 'ok', 'obrigado', 'obrigada', 'valeu', 'preco', 'valor', 'quero', 'depois']
  if (limpo.length < 2 || limpo.length > 40 || paradas.includes(chave)) return null
  if (!/^[a-zà-ÿ'’ -]+$/i.test(limpo) || t.includes('?') && chave.split(' ').length > 3) return null
  const minusculas = new Set(['de', 'da', 'do', 'das', 'dos', 'e'])
  return limparSaida(limpo.split(/\s+/)
    .map((p, i) => i > 0 && minusculas.has(normalizar(p)) ? p.toLowerCase()
      : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join(' ')) || null
}

function extrairVisita(original: string, t: string): string | null {
  if (/por aqui|pelo whatsapp|\bonline\b|nao quero ir|prefiro aqui|melhor aqui/.test(t)) return 'por aqui'
  if (/^(nao|não)[.!]*$/.test(t.trim())) return 'por aqui'
  const temDia = /\b(segunda|terca|quarta|quinta|sexta|sabado|domingo|hoje|amanha)\b/.test(t)
  if (!temDia) return null
  const segmento = original.split(/[,;]/)[0]
    .replace(/^(eu\s+)?(quero|posso|prefiro|consigo|vou)\s+(ir|passar|ver)?\s*/i, '')
    .replace(/^(ver de perto|passar ai|passar aí)\s*/i, '')
    .replace(/^(no|na|em)\s+/i, '')
    .replace(/[.!?]+$/, '')
    .trim()
  const limpo = limparSaida(segmento)
  return limpo ? limpo.charAt(0).toLowerCase() + limpo.slice(1) : null
}

function proximaEtapa(c: ContextoProcesso): EtapaProcesso | null {
  if (!c.modelo) return 'modelo'
  if (!c.uso) return 'uso'
  if (c.temMoto === null) return 'temMoto'
  if (c.temMoto && !c.motoAtual) return 'motoAtual'
  if (!c.cidade) return 'cidade'
  if (!c.prazo) return 'prazo'
  if (!c.visita) return 'visita'
  return null
}

function partesResumo(c: ContextoProcesso): string[] {
  const partes: string[] = []
  if (c.modelo) partes.push(`interesse na ${limparSaida(c.modelo)}`)
  if (c.uso) partes.push(`uso ${c.uso === 'pra tudo' ? 'pra tudo' : c.uso}`)
  if (c.motoAtual) partes.push(`troca da ${limparSaida(c.motoAtual)}`)
  else if (c.temMoto === false) partes.push('primeira moto')
  else if (c.temMoto === true) partes.push('já tem moto')
  if (c.cidade) partes.push(`cidade ${limparSaida(c.cidade)}`)
  if (c.prazo) partes.push(`prazo ${c.prazo}`)
  if (c.visita) partes.push(`visita ${limparSaida(c.visita)}`)
  if (c.formaCompra) partes.push('jeito de compra já anotado')
  return partes
}

/**
 * Gera a resposta rápida da mensagem que acabou de chegar, avançando o
 * processo de atendimento de venda. Determinística por conteúdo (sem
 * sorteio). Contexto opcional: sem ele, o processo começa do zero e o
 * retorno traz o contexto atualizado p/ o chamador persistir e devolver
 * na próxima mensagem (é assim que a memória atravessa as mensagens).
 */
export function gerarRespostaRapida(args: {
  texto: string
  nomeContato?: string | null
  nomeVendedor: string
  conversaNova: boolean
  /** Rotulos reais da vitrine (modelo ano cor), sem preco. */
  opcoesEstoque?: string[] | null
  /** Memória do processo (persistida pelo chamador). */
  contexto?: ContextoProcesso | null
  agora?: Date
}): RespostaRapida {
  const agora = args.agora ?? new Date()
  const original = args.texto.trim()
  const t = normalizar(original)
  const nome = primeiroNome(args.nomeContato)
  const vocativo = nome ? `, ${nome}` : ''
  const vendedor = formasVendedor(args.nomeVendedor)
  const ctx = sanitizarContexto(args.contexto)
  const etapaAntes = ctx.ultimaPergunta
  const resumoEnviadoAntes = ctx.resumoEnviado
  const iniciadoAntes = ctx.ultimasRespostas.length > 0 || !!ctx.modelo

  // Fecha a resposta: uma pergunta só, nunca repetir texto já enviado,
  // contexto atualizado registrado p/ persistência.
  const finalizar = (
    texto: string, tipo: TipoRespostaRapida, escalar: boolean,
    motivoEscalacao: string | null, ultimaPergunta: EtapaProcesso | null,
  ): RespostaRapida => {
    let final = texto
    if (ctx.ultimasRespostas.includes(final)) {
      for (const prefixo of ['Anotado! ', 'Perfeito! ', 'Entendi! ', 'Certo! ']) {
        if (!ctx.ultimasRespostas.includes(prefixo + final)) { final = prefixo + final; break }
      }
    }
    ctx.ultimaPergunta = ultimaPergunta
    ctx.ultimasRespostas = [...ctx.ultimasRespostas, final].slice(-12)
    return { texto: final, tipo, escalar, motivoEscalacao, contexto: ctx }
  }
  // Pergunta da etapa, variando a formulação p/ nunca repetir a mesma.
  const pergunta = (etapa: EtapaProcesso): string => {
    const modelo = ctx.modelo ? limparSaida(ctx.modelo) : 'ela'
    const variantes: Record<EtapaProcesso, string[]> = {
      modelo: [
        'Tu estás procurando alguma moto específica ou queres que eu te mostre as opções?',
        'Já tens algum modelo em mente ou queres que eu te mostre as opções de hoje?',
        'Me diz: já tens um modelo em mente ou preferes ver as opções primeiro?',
      ],
      uso: [
        `Ela seria pra trabalho, pro dia a dia, pra passeio ou pra tudo um pouco?`,
        `Me conta: tu usarias a ${modelo} mais pra trabalho, no dia a dia, pra passeio ou pra tudo?`,
        `Qual seria o uso principal dela: trabalho, dia a dia, passeio ou pra tudo?`,
      ],
      temMoto: [
        'E hoje tu já tens moto, ou seria a tua primeira?',
        'Tu já tens uma moto hoje ou essa seria a primeira?',
        'Me confirma: já tens moto hoje ou vai ser a primeira?',
      ],
      motoAtual: [
        'Qual é o modelo e o ano da tua moto atual?',
        'Me diz o modelo e o ano dela, por favor?',
        'Qual modelo e ano é a tua moto de hoje?',
      ],
      cidade: [
        'Tu moras em qual cidade?',
        'Qual cidade tu moras?',
        'Me confirma tua cidade, por favor?',
      ],
      prazo: [
        'Tu pensas em resolver isso essa semana, esse mês ou ainda estás pesquisando?',
        'Qual teu momento: essa semana, esse mês ou ainda pesquisando?',
        'Me conta teu prazo: essa semana, esse mês ou ainda na pesquisa?',
      ],
      visita: [
        `Tu queres passar pra ver a ${modelo} de perto? Se sim, me diz um dia e período que eu anoto ${vendedor.para} confirmar contigo; se preferires, seguimos por aqui.`,
        `Queres ver a ${modelo} de perto? Me diz um dia e período que eu anoto ${vendedor.para} confirmar contigo, ou seguimos por aqui se preferires.`,
        `Topas passar pra conhecer a ${modelo} de perto? Me diz um dia e período que eu anoto ${vendedor.para} confirmar, ou a gente segue por aqui.`,
      ],
    }
    const opcoes = variantes[etapa]
    return opcoes.find(v => !ctx.ultimasRespostas.some(r => r.includes(v))) ?? opcoes[0]
  }
  const resumoCompleto = (motivo: string): RespostaRapida => {
    ctx.resumoEnviado = true
    const visitaPresencial = ctx.visita && ctx.visita !== 'por aqui'
    return finalizar(
      `Perfeito${vocativo}, anotei tudo: ${partesResumo(ctx).join(', ')}. Já passei esse resumo ${vendedor.para}, que te responde por aqui com os detalhes e condições${visitaPresencial ? ' e confirma contigo o melhor momento pra visita' : ''}. Obrigado pela confiança!`,
      'ESCALACAO', true, motivo, null,
    )
  }

  // ---- Captura do que a mensagem já entrega (sem perder o modelo) ----
  const formaCompra = detectarFormaCompra(t)
  if (formaCompra) ctx.formaCompra = formaCompra
  const atendente = ATENDENTE.test(t)
  const vouPensar = VOU_PENSAR.test(t)
  const modelos = extrairModelos(t)
  const daAtual = etapaAntes === 'temMoto' || etapaAntes === 'motoAtual'
    ? modelos[0] ?? null : modeloDaMotoAtual(t, modelos)
  const deInteresse = modelos.filter(m => m !== daAtual)
  let capturou = !!formaCompra
  let trocouModelo = false
  let modeloNovo = false

  if (deInteresse.length && !atendente) {
    const novo = deInteresse[0].rotulo
    const intencao = /quero|interesse|gostei|prefiro|na verdade|mudei|ver (a|o)|essa|esse|tem (a|o)/.test(t)
      || t.split(/\s+/).length <= 4
    const mesmoModelo = ctx.modelo !== null
      && novo.replace(/[\s-]/g, '') === ctx.modelo.replace(/[\s-]/g, '')
    if (!ctx.modelo) {
      ctx.modelo = novo; modeloNovo = true; capturou = true
    } else if (!mesmoModelo && (etapaAntes === 'modelo' || resumoEnviadoAntes || intencao)) {
      // Novo modelo reinicia o processo daquele modelo, mantendo a cidade.
      const cidade = ctx.cidade
      Object.assign(ctx, contextoProcessoVazio(), {
        cidade, modelo: novo, ultimasRespostas: ctx.ultimasRespostas,
        formaCompra: ctx.formaCompra,
      })
      trocouModelo = true; capturou = true
    }
  }

  if (!atendente && !vouPensar) {
    // Uso: resposta da etapa ou declaração explícita ("pra trabalho").
    if (!ctx.uso && (etapaAntes === 'uso' || /\bpra\b|\bpara\b|\buso\b/.test(t))) {
      const uso = detectarUso(t)
      if (uso) { ctx.uso = uso; capturou = true }
    }
    // Moto atual/troca: guarda sem tocar no modelo de interesse.
    if (PRIMEIRA_MOTO.test(t)) {
      if (ctx.temMoto !== false) capturou = true
      ctx.temMoto = false; ctx.motoAtual = null
    } else if (daAtual && (etapaAntes === 'temMoto' || etapaAntes === 'motoAtual' || /\btenho\b|\bpossuo\b|\bminha\b/.test(t))) {
      ctx.temMoto = true
      ctx.motoAtual = rotuloComAno(t, daAtual)
      capturou = true
    } else if (etapaAntes === 'temMoto' && !trocouModelo) {
      if (/^(sim|tenho|ja tenho|possuo)\b/.test(t)) { ctx.temMoto = true; capturou = true }
      else if (/^(nao|nunca|nenhuma)\b/.test(t)) { ctx.temMoto = false; capturou = true }
    } else if (etapaAntes === 'motoAtual' && !trocouModelo && t.length >= 3 && !t.includes('?')) {
      const bruto = limparSaida(original.split(/[,;]/)[0])
      if (bruto && !/^(sim|nao)$/i.test(normalizar(bruto))) {
        ctx.temMoto = true; ctx.motoAtual = bruto.toUpperCase(); capturou = true
      }
    }
    if (etapaAntes === 'cidade' && !ctx.cidade && !trocouModelo) {
      const cidade = extrairCidade(original, t)
      if (cidade) { ctx.cidade = cidade; capturou = true }
    }
    if (!ctx.prazo && (etapaAntes === 'prazo' || /essa semana|esse mes|pesquisando|semana que vem|mes que vem/.test(t))) {
      const prazo = detectarPrazo(t, etapaAntes === 'prazo')
      if (prazo) { ctx.prazo = prazo; capturou = true }
    }
    if (etapaAntes === 'visita' && !ctx.visita && !trocouModelo) {
      const visita = extrairVisita(original, t)
      if (visita) { ctx.visita = visita; capturou = true }
    }
  }

  // Tema sensível escala na hora, mas o processo segue coletando.
  // Exceções: declaração de forma de compra (registra e segue) e
  // "dar a moto de entrada" como troca (informação, não condição).
  let sensivel = SENSIVEL.find(s => s.padrao.test(t)) ?? null
  if (sensivel?.motivo === 'PRECO_OU_CONDICAO') {
    const semDeclaracao = !PRECO_SEM_FINANCIAR.test(t) && !!formaCompra
    const entradaTroca = /de entrada/.test(t) && !!ctx.motoAtual
      && !PRECO_SEM_FINANCIAR.test(t.replace(/\bentrada\b/g, ''))
    if (semDeclaracao || entradaTroca) sensivel = null
  }
  const proxima = proximaEtapa(ctx)

  // ---- Pedido de atendente: escala com o resumo (parcial ou completo) ----
  if (atendente) {
    const partes = partesResumo(ctx)
    if (!proxima) ctx.resumoEnviado = true
    return finalizar(
      `Claro${vocativo}! Já passei tua conversa ${vendedor.para}${partes.length ? ` com o que anotei aqui: ${partes.join(', ')}` : ''}. ${vendedor.Artigo} te responde por aqui com os detalhes e condições.`,
      'ESCALACAO', true, 'PEDIDO_ATENDENTE', proxima,
    )
  }
  // ---- "Vou pensar": acolhe sem pressionar, pergunta o que falta ----
  if (vouPensar && !sensivel) {
    return finalizar(
      `Tranquilo${vocativo}, sem pressa nenhuma. O que ainda falta tu decidires pra eu te ajudar melhor?`,
      'QUALIFICACAO', false, null, proxima,
    )
  }
  // ---- Opções reais da vitrine (sem preço), antes do sensível de estoque ----
  if (OPCOES.test(t) && (!sensivel || sensivel.motivo === 'ESTOQUE_OU_DISPONIBILIDADE')) {
    const lista = [...new Set((args.opcoesEstoque ?? []).filter(Boolean).map(o => limparSaida(o)))].filter(Boolean).slice(0, 8)
    if (lista.length) {
      return finalizar(
        `${args.conversaNova && !iniciadoAntes ? saudacaoPorHora(agora) : 'Claro'}${vocativo}! Hoje temos estas opções:\n${lista.map(o => `• ${o}`).join('\n')}\nQual delas te chamou mais atenção?`,
        'OPCOES', false, null, 'modelo',
      )
    }
    return finalizar(
      `${args.conversaNova && !iniciadoAntes ? saudacaoPorHora(agora) : 'Claro'}${vocativo}! Deixa eu confirmar as opções de hoje pra ti. Enquanto isso, já tens algum modelo em mente?`,
      'OPCOES', false, null, 'modelo',
    )
  }
  // ---- Sensível: acolhe, escala e segue coletando a etapa que falta ----
  if (sensivel) {
    if (!proxima && ctx.modelo) return resumoCompleto(sensivel.motivo)
    const abertura = sensivel.motivo === 'RECLAMACAO'
      ? `Sinto muito por isso${vocativo}.`
      : `${iniciadoAntes ? 'Entendi' : saudacaoPorHora(agora)}${vocativo}!`
    return finalizar(
      `${abertura} Já passei isso ${vendedor.para}, que te responde por aqui com os detalhes e condições. ${pergunta(proxima ?? 'modelo')}`,
      'ESCALACAO', true, sensivel.motivo, proxima ?? 'modelo',
    )
  }
  // ---- Processo completo nesta mensagem: resumo + passagem ----
  if (!proxima && !resumoEnviadoAntes) return resumoCompleto('PROCESSO_COMPLETO')
  // ---- Depois do resumo: genérico não reinicia o processo ----
  if (resumoEnviadoAntes && !trocouModelo) {
    if (AGRADECIMENTO.test(t) && t.length < 60) {
      return finalizar(
        `Imagina${vocativo}! Qualquer coisa, me chama por aqui que eu te ajudo.`,
        'AGRADECIMENTO', false, null, null,
      )
    }
    return finalizar(
      `Recebido${vocativo}! Já juntei isso ao resumo que passei ${vendedor.para}, que te responde por aqui com os detalhes e condições.`,
      'QUALIFICACAO', false, null, null,
    )
  }
  // ---- Agradecimento / espera / saudação: acolhe e continua o processo ----
  if (AGRADECIMENTO.test(t) && t.length < 60 && !modeloNovo) {
    if (!iniciadoAntes) {
      return finalizar(
        `Imagina${vocativo}! Qualquer coisa, me chama por aqui que eu te ajudo.`,
        'AGRADECIMENTO', false, null, proxima,
      )
    }
    return finalizar(
      `Imagina${vocativo}! ${pergunta(proxima ?? 'modelo')}`,
      'AGRADECIMENTO', false, null, proxima ?? 'modelo',
    )
  }
  if (ESPERA.test(t)) {
    return finalizar(
      `Estou aqui${vocativo}! Desculpa a demora. ${pergunta(proxima ?? 'modelo')}`,
      'QUALIFICACAO', false, null, proxima ?? 'modelo',
    )
  }
  if (SAUDACAO.test(t) && t.length < 40 && !modeloNovo && !capturou) {
    if (!iniciadoAntes && args.conversaNova) {
      return finalizar(
        `${saudacaoPorHora(agora)}${vocativo}! Aqui é da loja, eu te ajudo por aqui. ${pergunta('modelo')}`,
        'SAUDACAO', false, null, 'modelo',
      )
    }
    return finalizar(
      `${saudacaoPorHora(agora)}${vocativo}! ${iniciadoAntes ? pergunta(proxima ?? 'modelo') : 'Como posso te ajudar hoje?'}`,
      'SAUDACAO', false, null, iniciadoAntes ? proxima ?? 'modelo' : 'modelo',
    )
  }
  // ---- Próxima pergunta do processo (uma só) ----
  const etapa = proxima ?? 'modelo'
  let abertura: string
  if (modeloNovo && !iniciadoAntes) {
    abertura = `${saudacaoPorHora(agora)}${vocativo}! Vi que tu tens interesse na ${limparSaida(ctx.modelo ?? '')}.`
  } else if (trocouModelo) {
    abertura = `Perfeito${vocativo}, vamos de ${limparSaida(ctx.modelo ?? '')} então.${ctx.cidade ? ' Tua cidade já ficou anotada.' : ''}`
  } else if (modeloNovo) {
    abertura = `Perfeito${vocativo}, anotei a ${limparSaida(ctx.modelo ?? '')}.`
  } else if (capturou) {
    abertura = ['Anotado!', 'Perfeito!', 'Entendi!', 'Certo!'][ctx.ultimasRespostas.length % 4]
  } else if (!iniciadoAntes && !args.conversaNova) {
    abertura = `Entendi${vocativo}.`
  } else if (!iniciadoAntes) {
    abertura = `Recebido${vocativo}! Já estou vendo isso pra ti.`
  } else {
    abertura = `Entendi${vocativo}. Só pra eu anotar certinho:`
  }
  return finalizar(
    `${abertura} ${pergunta(etapa)}`,
    'QUALIFICACAO', false, null, etapa,
  )
}
