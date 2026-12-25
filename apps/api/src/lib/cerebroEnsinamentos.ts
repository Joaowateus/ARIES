// Segundo Cérebro · Fase 3 — ensinamentos do João (arquitetura aprovada em 23/12/2026, Bloco D).
//
// O dono ensina o ARIES direto no centro. O ensinamento vira afirmação NA HORA (sem esperar rotina):
//   1. Tipo: o que o João escolher (ensinamento, decisão, preferência, hipótese). Se ele pedir para o
//      sistema classificar, a classificação é por regras explícitas sobre o texto (não depende de IA) e
//      diz a certeza; com certeza baixa o sistema PERGUNTA em vez de decidir.
//   2. Contradição: o texto é comparado com o que a memória já tem. Mesmo assunto com sentido oposto
//      (uma diz "nunca", a outra não) ou com números diferentes ("7 dias" × "10 dias") vira conflito: a
//      afirmação nova fica aguardando o João, nada é sobrescrito, e a relação CONTRADIZ é registrada.
//   3. Autoridade: ensinamento, decisão e preferência do dono entram aprovados (ele é quem aprova);
//      hipótese entra como hipótese (precisa de teste). Preferência nunca vira fato.
// Tudo vira versão; nada é apagado.
import { createHash } from 'crypto'
import { prisma } from './prisma'
import { ErroCerebro, NOME_TIPO, lerAfirmacao, type TipoAfirmacao } from './cerebroMemoria'

export const FONTE_ENSINAMENTOS = { chave: 'ensinamentos-joao', tipo: 'JOAO', nome: 'Ensinamentos do João', tabela: 'cerebro_ensinamentos' } as const
export const TIPOS_ENSINO = ['ENSINAMENTO', 'DECISAO', 'PREFERENCIA', 'HIPOTESE'] as const
export type TipoEnsino = typeof TIPOS_ENSINO[number]

// ---------- Texto ----------
const VAZIAS = new Set(['a', 'o', 'as', 'os', 'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'nos', 'nas', 'um', 'uma', 'uns', 'umas', 'que', 'para', 'pra', 'por', 'com', 'sem', 'se', 'ao', 'aos', 'ou', 'mais', 'menos', 'muito', 'pouco', 'ser', 'sao', 'esta', 'isso', 'isto', 'esse', 'essa', 'ele', 'ela', 'eles', 'elas', 'lhe', 'seu', 'sua', 'como', 'quando', 'onde', 'mas', 'tambem', 'ja', 'so', 'sempre', 'nunca', 'nao', 'jamais', 'vale', 'valer', 'deve', 'devem', 'fica', 'ficar'])
const NEGACOES = /\b(nao|nunca|jamais|proibid[oa]s?|vedad[oa]s?|nem)\b/
export const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
export function palavras(t: string): string[] {
  return [...new Set(normalizar(t).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !VAZIAS.has(w) && !/^\d+$/.test(w)))]
}
const numeros = (t: string) => [...new Set((normalizar(t).match(/\d+(?:[.,]\d+)?/g) ?? []).map(n => n.replace(',', '.')))]
const temNegacao = (t: string) => NEGACOES.test(normalizar(t))

// ---------- 1. Classificação por regras ----------
const SINAIS: Array<{ tipo: TipoEnsino; re: RegExp; nome: string }> = [
  { tipo: 'DECISAO', nome: 'regra ou ordem', re: /\b(decidi|decidimos|a partir de (hoje|agora|amanha)|regra|fica (proibido|definido|valendo)|esta proibido|obrigatori[oa]|tem que|tem de|nao pode|e proibido|vale (ate|por)|prazo (e|de)|politica)\b/ },
  { tipo: 'PREFERENCIA', nome: 'gosto ou estilo', re: /\b(prefiro|preferimos|gosto (de|que|mais)|nao gosto|quero que|acho mais bonito|estilo|tom de voz)\b/ },
  { tipo: 'HIPOTESE', nome: 'ideia a testar', re: /\b(acho que|talvez|sera que|hipotese|testar|vamos testar|pode ser que|aposto|suspeito|quem sabe|provavelmente)\b/ },
  { tipo: 'ENSINAMENTO', nome: 'como funciona ou como fazer', re: /\b(cliente (de|que|quando)|funciona|costuma|normalmente|geralmente|na pratica|aprendi|o segredo|o certo e|quando o cliente|sempre que)\b/ },
]
export interface Classificacao { tipo: TipoEnsino; certeza: 'ALTA' | 'BAIXA'; sinais: string[]; pergunta: string | null }
export function classificar(texto: string): Classificacao {
  const t = normalizar(texto)
  const achados = SINAIS.filter(s => s.re.test(t))
  const tipos = [...new Set(achados.map(a => a.tipo))]
  const sinais = achados.map(a => `${NOME_TIPO[a.tipo as TipoAfirmacao]}: ${a.nome}`)
  if (tipos.length === 1) return { tipo: tipos[0], certeza: 'ALTA', sinais, pergunta: null }
  if (tipos.length === 0) {
    return { tipo: 'ENSINAMENTO', certeza: 'BAIXA', sinais, pergunta: 'Não achei sinal claro no texto. Isso é um ensinamento (como as coisas funcionam), uma decisão (regra que vale na loja), uma preferência sua ou uma ideia a testar?' }
  }
  // Mais de um tipo: decisão pesa mais que ensinamento; hipótese e preferência pedem confirmação.
  const ordem: TipoEnsino[] = ['DECISAO', 'HIPOTESE', 'PREFERENCIA', 'ENSINAMENTO']
  const tipo = ordem.find(o => tipos.includes(o))!
  return {
    tipo, certeza: 'BAIXA', sinais,
    pergunta: `O texto tem sinais de ${tipos.map(x => NOME_TIPO[x as TipoAfirmacao].toLowerCase()).join(' e de ')}. Qual vale: ${tipos.map(x => NOME_TIPO[x as TipoAfirmacao].toLowerCase()).join(' ou ')}?`,
  }
}

// ---------- 2. Contradição ----------
export interface Conflito { id: string; enunciado: string; fonteNome: string; motivo: string }
export interface Candidato { id: string; enunciado: string; fonteNome: string }
/** Mesmo assunto (≥ 2 palavras em comum e ≥ 50% do menor) com sentido oposto ou números diferentes. */
export function detectarConflitos(texto: string, candidatos: Candidato[]): { conflitos: Conflito[]; relacionadas: Candidato[] } {
  const p = palavras(texto), n = numeros(texto), neg = temNegacao(texto)
  const conflitos: Conflito[] = [], relacionadas: Candidato[] = []
  if (p.length < 2) return { conflitos, relacionadas }
  for (const c of candidatos) {
    const q = palavras(c.enunciado)
    if (q.length < 2) continue
    const comuns = p.filter(w => q.includes(w))
    if (comuns.length < 2 || comuns.length / Math.min(p.length, q.length) < 0.5) continue
    const m = numeros(c.enunciado)
    if (neg !== temNegacao(c.enunciado)) {
      conflitos.push({ ...c, motivo: `Mesmo assunto (${comuns.slice(0, 4).join(', ')}), mas uma diz que sim e a outra que não.` })
    } else if (n.length && m.length && n.join('|') !== m.join('|')) {
      conflitos.push({ ...c, motivo: `Mesmo assunto (${comuns.slice(0, 4).join(', ')}), com números diferentes: ${n.join(', ')} × ${m.join(', ')}.` })
    } else relacionadas.push(c)
  }
  return { conflitos: conflitos.slice(0, 5), relacionadas: relacionadas.slice(0, 5) }
}

// ---------- 3. Estado e confiança pelo tipo ----------
export function estadoDoEnsino(tipo: TipoEnsino, pendente: string | null): { estado: string; confianca: number | null; motivo: string } {
  if (pendente) return { estado: 'RECEBIDA', confianca: 0.3, motivo: `Aguardando confirmação do João: ${pendente}` }
  switch (tipo) {
    case 'DECISAO': return { estado: 'APROVADA', confianca: null, motivo: 'Decisão do dono: vale por decisão, não por evidência.' }
    case 'PREFERENCIA': return { estado: 'APROVADA', confianca: null, motivo: 'Preferência do dono: vale como diretriz, nunca como fato.' }
    case 'HIPOTESE': return { estado: 'HIPOTESE', confianca: 0.3, motivo: 'Hipótese do dono: precisa de teste antes de virar regra.' }
    default: return { estado: 'APROVADA', confianca: 0.7, motivo: 'Ensinamento do dono; sem resultado medido ainda.' }
  }
}

const NOME_FONTE_ORIGEM: Record<string, string> = {
  pro_labore_assistente_conhecimento: 'Base do Assistente Comercial', pro_labore_ultron_aprendizados_agentes: 'Aprendizados da Central Ultron',
  pro_labore_ultron_doutrina_versoes: 'Doutrina ARIES', pro_labore_notas: 'Anotações do dono', cerebro_conhecimento_externo: 'Conhecimento externo', cerebro_metodologia_use: 'Metodologia USE', cerebro_operacao: 'Conhecimento da operação', cerebro_cartas: 'Cartas dos agentes',
  [FONTE_ENSINAMENTOS.tabela]: FONTE_ENSINAMENTOS.nome,
}

async function candidatosDaConta(usuarioId: string, excetoId?: string): Promise<Candidato[]> {
  const linhas = await prisma.cerebroAfirmacao.findMany({
    where: { usuarioId, estado: { not: 'ARQUIVADA' }, ...(excetoId ? { id: { not: excetoId } } : {}) },
    select: { id: true, enunciado: true, origemTabela: true, autor: true }, take: 3000, orderBy: { atualizadoEm: 'desc' },
  })
  return linhas.map(l => ({ id: l.id, enunciado: l.enunciado, fonteNome: (l.origemTabela === 'cerebro_conhecimento_externo' || l.origemTabela === 'cerebro_metodologia_use' || l.origemTabela === 'cerebro_operacao' || l.origemTabela === 'cerebro_cartas') && l.autor ? l.autor : NOME_FONTE_ORIGEM[l.origemTabela] ?? l.origemTabela }))
}

const corta = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

/** O dono ensina: vira afirmação na hora, com tipo, conflitos e pergunta quando houver dúvida. */
/**
 * Núcleo pelo assunto (Fase 7): leva o ensinamento ao núcleo que o usa (02 Marketing, 03 Vendas, 04 Operações).
 * Sem palavra clara, fica sem núcleo (vale para todos e não entra em pacote de núcleo).
 */
const NUCLEO_POR_ASSUNTO: Array<[string, RegExp]> = [
  ['01', /\b(estrat[eé]gi\w*|posicionamento|concorr\w*|mercado|p[uú]blico[- ]alvo|modelo de neg[oó]cio|mix de produtos|nova loja|expans[aã]o|oferta da loja)\b/i],
  ['04', /\b(resgate|reativa\w*|perdid[oa]s?|p[oó]s[- ]venda|entrega\w*|estoque|revis[aã]o|garantia|atendimento|documenta\w*|emplacamento)\b/i],
  ['02', /\b(post\w*|instagram|reels?|stories|an[uú]ncio\w*|conte[uú]do|tr[aá]fego|campanha\w*|legenda\w*|criativo\w*|seguidor\w*)\b/i],
  ['03', /\b(obje[cç][aã]o|obje[cç][oõ]es|negocia\w*|fechamento|fechar|proposta|abordagem|follow[- ]?up|vend[ae]\w*|lead\w*)\b/i],
]
export function nucleoDoTexto(texto: string): string | null {
  for (const [n, re] of NUCLEO_POR_ASSUNTO) if (re.test(texto)) return n
  return null
}

export async function ensinar(usuarioId: string, papel: string, pessoa: string, entrada: { texto: string; tipo: TipoEnsino | 'CLASSIFICAR'; privado?: boolean }) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono ensina o ARIES por aqui.')
  const texto = entrada.texto.trim()
  if (texto.length < 8) throw new ErroCerebro(400, 'Escreva o ensinamento com pelo menos 8 caracteres.')
  const classificacao: Classificacao = entrada.tipo === 'CLASSIFICAR' ? classificar(texto) : { tipo: entrada.tipo, certeza: 'ALTA', sinais: ['escolhido pelo João'], pergunta: null }
  const { conflitos, relacionadas } = detectarConflitos(texto, await candidatosDaConta(usuarioId))
  const pendente = conflitos.length ? `conflito com ${conflitos.length} ${conflitos.length === 1 ? 'afirmação' : 'afirmações'} da memória.` : classificacao.certeza === 'BAIXA' ? 'o tipo não ficou claro no texto.' : null
  const e = estadoDoEnsino(classificacao.tipo, pendente)
  const fonte = await prisma.cerebroFonte.upsert({
    where: { usuarioId_chave: { usuarioId, chave: FONTE_ENSINAMENTOS.chave } },
    create: { usuarioId, chave: FONTE_ENSINAMENTOS.chave, tipo: FONTE_ENSINAMENTOS.tipo, nome: FONTE_ENSINAMENTOS.nome }, update: {}, select: { id: true },
  })
  const origemId = createHash('sha256').update(`${usuarioId}|${Date.now()}|${texto}`).digest('hex').slice(0, 24)
  const linhas = texto.split('\n')
  const enunciado = corta(linhas[0].trim(), 240)
  const explicacao = linhas.length > 1 || texto.length > 240 ? texto : null
  const agora = new Date()
  const aprovada = e.estado === 'APROVADA'
  const nova = await prisma.$transaction(async tx => {
    const a = await tx.cerebroAfirmacao.create({
      data: {
        usuarioId, enunciado, explicacao, tipo: classificacao.tipo, escopo: 'EMPRESA', nucleo: nucleoDoTexto(texto), estado: e.estado, confianca: e.confianca, confiancaMotivo: e.motivo,
        fonteId: fonte.id, origemTabela: FONTE_ENSINAMENTOS.tabela, origemId, origemHash: origemId,
        visibilidade: entrada.privado ? 'PRIVADO' : 'EQUIPE', papelAutor: 'DONO', pessoaAutor: pessoa, autor: 'DONO',
        aprovadoPor: aprovada ? pessoa : null, aprovadoEm: aprovada ? agora : null, palavrasChave: palavras(texto).slice(0, 12), versao: 1,
      }, select: { id: true },
    })
    await tx.cerebroAfirmacaoVersao.create({ data: { afirmacaoId: a.id, usuarioId, versao: 1, enunciado, explicacao, tipo: classificacao.tipo, estado: e.estado, confianca: e.confianca, motivo: entrada.tipo === 'CLASSIFICAR' ? `Ensinado pelo João; tipo classificado pelo sistema (certeza ${classificacao.certeza.toLowerCase()})` : 'Ensinado pelo João; tipo escolhido por ele' } })
    if (conflitos.length) await tx.cerebroRelacao.createMany({ data: conflitos.map(c => ({ usuarioId, deId: a.id, paraId: c.id, tipo: 'CONTRADIZ', motivo: c.motivo, criadoPor: 'DETECTOR' })), skipDuplicates: true })
    return a
  })
  return { afirmacao: await lerAfirmacao(usuarioId, papel, pessoa, nova.id), classificacao, conflitos, relacionadas }
}

/** Resolver o que ficou pendente: confirmar o tipo e decidir o conflito. Nada é apagado. */
export async function resolverEnsino(usuarioId: string, papel: string, pessoa: string, id: string, entrada: { tipo?: TipoEnsino; acao?: 'MANTER_AMBAS' | 'SUBSTITUI' | 'DESCARTAR' }) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono decide os próprios ensinamentos.')
  const a = await prisma.cerebroAfirmacao.findFirst({ where: { id, usuarioId, origemTabela: FONTE_ENSINAMENTOS.tabela }, select: { id: true, tipo: true, estado: true, versao: true, enunciado: true, explicacao: true } })
  if (!a) throw new ErroCerebro(404, 'Ensinamento não encontrado')
  if (a.estado === 'ARQUIVADA') throw new ErroCerebro(409, 'Este ensinamento já foi descartado.')
  const tipo = (entrada.tipo ?? a.tipo) as TipoEnsino
  if (!(TIPOS_ENSINO as readonly string[]).includes(tipo)) throw new ErroCerebro(400, 'Tipo inválido')
  const contradiz = await prisma.cerebroRelacao.findMany({ where: { usuarioId, deId: a.id, tipo: 'CONTRADIZ' }, select: { id: true, paraId: true } })
  const avisos: string[] = []
  const agora = new Date(), versao = a.versao + 1
  let motivoVersao: string
  let dados: { estado: string; confianca: number | null; confiancaMotivo: string; aprovadoPor: string | null; aprovadoEm: Date | null; tipo: string }
  if (entrada.acao === 'DESCARTAR') {
    dados = { estado: 'ARQUIVADA', confianca: null, confiancaMotivo: 'Descartado pelo João.', aprovadoPor: null, aprovadoEm: null, tipo }
    motivoVersao = 'Descartado pelo João'
  } else if (!entrada.acao && contradiz.length > 0 && a.estado === 'RECEBIDA') {
    // Só confirmar o tipo não resolve o conflito: continua aguardando a decisão do João.
    const e = estadoDoEnsino(tipo, 'conflito ainda aberto: decida se substitui a antiga, se as duas valem ou se descarta esta.')
    dados = { estado: e.estado, confianca: e.confianca, confiancaMotivo: e.motivo, aprovadoPor: null, aprovadoEm: null, tipo }
    motivoVersao = `João confirmou o tipo (${NOME_TIPO[tipo as TipoAfirmacao]}); conflito ainda aberto`
  } else {
    const e = estadoDoEnsino(tipo, null)
    dados = { estado: e.estado, confianca: e.confianca, confiancaMotivo: e.motivo, aprovadoPor: e.estado === 'APROVADA' ? pessoa : null, aprovadoEm: e.estado === 'APROVADA' ? agora : null, tipo }
    motivoVersao = entrada.acao === 'SUBSTITUI' ? 'João confirmou: substitui o que contradizia' : entrada.acao === 'MANTER_AMBAS' ? 'João confirmou: as duas valem (contextos diferentes)' : `João confirmou o tipo: ${NOME_TIPO[tipo as TipoAfirmacao]}`
  }
  await prisma.$transaction(async tx => {
    await tx.cerebroAfirmacao.update({ where: { id: a.id }, data: { ...dados, versao } })
    await tx.cerebroAfirmacaoVersao.create({ data: { afirmacaoId: a.id, usuarioId, versao, enunciado: a.enunciado, explicacao: a.explicacao, tipo: dados.tipo, estado: dados.estado, confianca: dados.confianca, motivo: motivoVersao } })
    if (entrada.acao === 'MANTER_AMBAS') {
      for (const r of contradiz) await tx.cerebroRelacao.update({ where: { id: r.id }, data: { motivo: `João manteve as duas em ${agora.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}: valem em contextos diferentes.` } })
    }
    if (entrada.acao === 'SUBSTITUI') {
      for (const r of contradiz) {
        await tx.cerebroRelacao.createMany({ data: [{ usuarioId, deId: a.id, paraId: r.paraId, tipo: 'SUBSTITUI', motivo: 'Confirmado pelo João', criadoPor: 'JOAO' }], skipDuplicates: true })
        const velha = await tx.cerebroAfirmacao.findUnique({ where: { id: r.paraId }, select: { id: true, origemTabela: true, versao: true, enunciado: true, explicacao: true, tipo: true, estado: true } })
        if (!velha || velha.estado === 'ARQUIVADA') continue
        // Só o que o próprio Cérebro origina é arquivado aqui; o que vem de outra memória se ajusta na origem.
        if (velha.origemTabela === FONTE_ENSINAMENTOS.tabela || velha.origemTabela === 'cerebro_conhecimento_externo' || velha.origemTabela === 'cerebro_metodologia_use' || velha.origemTabela === 'cerebro_operacao' || velha.origemTabela === 'cerebro_cartas') {
          await tx.cerebroAfirmacao.update({ where: { id: velha.id }, data: { estado: 'ARQUIVADA', confianca: null, confiancaMotivo: 'Substituída por um ensinamento mais novo do João.', versao: velha.versao + 1 } })
          await tx.cerebroAfirmacaoVersao.create({ data: { afirmacaoId: velha.id, usuarioId, versao: velha.versao + 1, enunciado: velha.enunciado, explicacao: velha.explicacao, tipo: velha.tipo, estado: 'ARQUIVADA', confianca: null, motivo: 'Substituída por ensinamento do João' } })
        } else {
          avisos.push(`"${corta(velha.enunciado, 80)}" vem de ${NOME_FONTE_ORIGEM[velha.origemTabela] ?? 'outra memória'}: ajuste lá para não voltar na próxima sincronização.`)
        }
      }
    }
  })
  return { afirmacao: await lerAfirmacao(usuarioId, papel, pessoa, a.id), avisos }
}
