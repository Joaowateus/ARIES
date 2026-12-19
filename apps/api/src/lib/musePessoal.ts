// Ponte ARIES <-> Muse pessoal de cada usuário: regras puras (sem banco).
// A chave pessoal é só leitura e revogável, SEM escopos (decisão do João,
// 17/12/2026): ela lê tudo que o papel da pessoa já acessa, aba por aba
// (catálogo em musePessoalCatalogo.ts). O banco guarda apenas o SHA-256 da
// chave; o texto puro aparece uma única vez, na criação. Nenhuma rota desta
// ponte escreve dado da operação, chama IA paga ou manda mensagem: ela só
// lê o que a pessoa já pode ver no papel dela, mascarado (P1).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { mascararTextoP1 } from './perguntePessoal'

export const PREFIXO_TOKEN_MUSE = 'ar_muse_'
/** Legado: chaves antigas guardam escopos na coluna, mas eles são IGNORADOS
 * na leitura desde 17/12/2026 (vale o papel). Mantido só para compatibilidade
 * de rollback; nenhuma tela escolhe escopo e nenhuma rota exige escopo. */
export const ESCOPOS_MUSE = ['briefing', 'indicadores', 'funil', 'gargalos', 'playbook', 'anotacoes', 'evolucao', 'estudos'] as const
export type EscopoMuse = (typeof ESCOPOS_MUSE)[number]
export const ROTULO_ESCOPO_MUSE: Record<EscopoMuse, string> = {
  briefing: 'Briefing do dia', indicadores: 'Indicadores', funil: 'Funil', gargalos: 'Gargalos',
  playbook: 'Playbook da semana', anotacoes: 'Anotações autorizadas', evolucao: 'Evolução', estudos: 'Estudos',
}
export const MAX_TOKENS_ATIVOS_MUSE = 5
export const DIAS_VALIDADE_PADRAO = 90
export const DIAS_VALIDADE_MAX = 365

const FORMATO_TOKEN = /^ar_muse_[A-Za-z0-9_-]{43}$/
export const tokenMuseValidoFormato = (t: unknown): t is string => typeof t === 'string' && FORMATO_TOKEN.test(t)
export const hashTokenMuse = (token: string): string => createHash('sha256').update(token, 'utf8').digest('hex')

/** Gera a chave pura (mostrada uma vez) e o que pode ir para o banco. */
export function gerarTokenMuse(): { token: string; tokenHash: string; prefixoVisivel: string } {
  const token = PREFIXO_TOKEN_MUSE + randomBytes(32).toString('base64url')
  return { token, tokenHash: hashTokenMuse(token), prefixoVisivel: `${token.slice(0, PREFIXO_TOKEN_MUSE.length + 6)}…` }
}

/** Comparação em tempo constante entre o hash guardado e o da chave apresentada. */
export function hashConfere(hashGuardado: string, tokenApresentado: string): boolean {
  if (!tokenMuseValidoFormato(tokenApresentado) || !/^[0-9a-f]{64}$/.test(hashGuardado)) return false
  return timingSafeEqual(Buffer.from(hashGuardado, 'hex'), Buffer.from(hashTokenMuse(tokenApresentado), 'hex'))
}

/** Só escopos conhecidos, sem repetição, na ordem oficial. Vazio = inválido. */
export function limparEscoposMuse(entrada: unknown): EscopoMuse[] {
  if (!Array.isArray(entrada)) return []
  const pedidos = new Set(entrada.filter((x): x is string => typeof x === 'string'))
  return ESCOPOS_MUSE.filter(e => pedidos.has(e))
}
export const temEscopoMuse = (escopos: readonly string[], escopo: EscopoMuse) => escopos.includes(escopo)

export function diasValidadeMuse(entrada: unknown): number | null {
  if (entrada === undefined || entrada === null) return DIAS_VALIDADE_PADRAO
  const n = Number(entrada)
  return Number.isInteger(n) && n >= 1 && n <= DIAS_VALIDADE_MAX ? n : null
}

export interface EstadoTokenMuse { revogadoEm: Date | null; expiraEm: Date }
export const tokenMuseAtivo = (t: EstadoTokenMuse, agora = new Date()) => !t.revogadoEm && t.expiraEm.getTime() > agora.getTime()

/**
 * De quem são os dados da chave, pelo papel de quem criou:
 * dono = equipe inteira ("EQUIPE"); vendedor/supervisor/SDR = só ele mesmo.
 * Sem vendedor vinculado não há pessoa: a chave não nasce.
 */
export function pessoaDaSessaoMuse(u: { papel: string; vendedorId?: string | null }): string | null {
  if (u.papel === 'DONO') return 'EQUIPE'
  // Vendedor/supervisor/SDR e Social Media (cadastro na equipe que não vende):
  // a pessoa da chave é o vendedorId vinculado, resolvido e conferido no
  // servidor a cada pedido (membro SM ativo relido na autenticação da ponte).
  return u.vendedorId ? u.vendedorId : null
}

/** A ponte nunca aceita pedir outra pessoa: parâmetro divergente é negado. */
export function pessoaSolicitadaConfere(pessoaDaChave: string, solicitada: unknown): boolean {
  return solicitada === undefined || solicitada === null || solicitada === '' || solicitada === pessoaDaChave
}

/**
 * Links de prévia temporários emitidos pela própria ponte para a dona da
 * chave: a máscara P1 (telefone/CPF/e-mail) mutilaria a assinatura e o
 * link morreria. Só estes dois campos passam intactos — são temporários
 * (15 min), de uma mídia só, e nunca carregam segredo nem dado de cliente.
 */
// telefoneDestinoE164 (v22): só aparece no claim do worker do motor, que
// exige a chave do dono/Ultron — é o número que o motor vai discar.
const CAMPOS_LINK_PREVIA = new Set(['previaUrl', 'capaPreviaUrl', 'telefoneDestinoE164'])

/** Mascara P1 em toda string da resposta, em qualquer profundidade. */
export function mascararProfundo<T>(valor: T): T {
  if (typeof valor === 'string') return mascararTextoP1(valor) as T
  if (Array.isArray(valor)) return valor.map(v => mascararProfundo(v)) as T
  if (valor && typeof valor === 'object' && !(valor instanceof Date)) {
    return Object.fromEntries(Object.entries(valor as Record<string, unknown>).map(
      ([k, v]) => [k, CAMPOS_LINK_PREVIA.has(k) && typeof v === 'string' ? v : mascararProfundo(v)],
    )) as T
  }
  return valor
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const listaTexto = (v: unknown, max = 6): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max) : [])
const numeroOuNulo = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Briefing/gargalos a partir do dia já gerado: sem ids, sem lista de leads. */
export function briefingDaPonte(dia: { dia: string; indice: number | null; origem: string; relatorio: unknown; achados: unknown },
  acoes: Array<{ tipo: string; texto: string; porque: string; status: string }>) {
  const r = obj(dia.relatorio)
  const dica = obj(r.dica)
  return mascararProfundo({
    dia: dia.dia, indice: dia.indice, origem: dia.origem === 'IA' ? 'IA' : 'MODELO',
    resumo: typeof r.resumo === 'string' ? r.resumo : null,
    indoBem: listaTexto(r.indoBem, 3), atencao: listaTexto(r.atencao, 4), erros: listaTexto(r.erros, 3),
    dica: typeof dica.titulo === 'string' ? { titulo: dica.titulo, tecnica: dica.tecnica ?? null, exemplo: dica.exemplo ?? null } : null,
    reflexao: typeof r.reflexao === 'string' ? r.reflexao : null,
    achados: (Array.isArray(dia.achados) ? dia.achados : []).slice(0, 12).map(a => {
      const x = obj(a); return { tipo: x.tipo ?? null, competencia: x.competencia ?? null, texto: x.texto ?? null }
    }),
    plano: acoes.slice(0, 12).map(a => ({ tipo: a.tipo, texto: a.texto, porque: a.porque, status: a.status })),
  })
}

/** Gargalos medidos: agregados do dia, sem nome de lead nem id. */
export function gargalosDaPonte(fatos: unknown, achados: unknown) {
  const f = obj(fatos); const parados = obj(f.parados); const whatsapp = obj(f.whatsapp); const agenda = obj(f.agenda)
  const equipe = Array.isArray(f.equipe) ? f.equipe.slice(0, 30).map(l => {
    const x = obj(l)
    return { nome: x.nome ?? null, carteira: numeroOuNulo(x.carteira), parados: numeroOuNulo(x.parados), semAbordar: numeroOuNulo(x.semAbordar), movimentos7d: numeroOuNulo(x.movimentos7d), esperandoWhatsapp: numeroOuNulo(x.esperandoWhatsapp), indice: numeroOuNulo(x.indice) }
  }) : null
  return mascararProfundo({
    dia: typeof f.dia === 'string' ? f.dia : null,
    parados: { total: numeroOuNulo(parados.total), semAbordar: numeroOuNulo(parados.semAbordar), porEstagio: obj(parados.porEstagio) },
    whatsapp: { esperandoAgora: numeroOuNulo(whatsapp.esperandoAgora), esperaMaisAntigaHoras: numeroOuNulo(whatsapp.esperaMaisAntigaHoras), semResposta: numeroOuNulo(whatsapp.semResposta) },
    agenda: { percentual: numeroOuNulo(agenda.percentual), previstas7d: numeroOuNulo(agenda.previstas7d), concluidas7d: numeroOuNulo(agenda.concluidas7d) },
    achados: (Array.isArray(achados) ? achados : []).filter(a => obj(a).tipo !== 'FORTE').slice(0, 12)
      .map(a => { const x = obj(a); return { tipo: x.tipo ?? null, competencia: x.competencia ?? null, texto: x.texto ?? null } }),
    equipe,
  })
}

/** Indicadores do dia já medidos: quantidades e percentuais, nunca R$. */
export function indicadoresDaPonte(fatos: unknown, indice: number | null) {
  const f = obj(fatos); const carteira = obj(f.carteira); const vendas = obj(f.vendas); const agenda = obj(f.agenda); const whatsapp = obj(f.whatsapp)
  return mascararProfundo({
    dia: typeof f.dia === 'string' ? f.dia : null, indice,
    carteira: { LEAD: numeroOuNulo(carteira.LEAD), ABORDADO: numeroOuNulo(carteira.ABORDADO), NEGOCIACAO: numeroOuNulo(carteira.NEGOCIACAO), PROPOSTA: numeroOuNulo(carteira.PROPOSTA), total: numeroOuNulo(carteira.total) },
    leadsNovos: obj(f.leadsNovos), movimentos: obj(f.movimentos), conversao: obj(f.conversao),
    tempoAbordagemHoras: numeroOuNulo(f.tempoAbordagemHoras),
    vendasQuantidade: { mes: numeroOuNulo(vendas.mes), semana: numeroOuNulo(vendas.semana), percentualMeta: numeroOuNulo(vendas.percentualMeta), percentualMesDecorrido: numeroOuNulo(vendas.percentualMesDecorrido) },
    agenda: { percentual: numeroOuNulo(agenda.percentual), previstas7d: numeroOuNulo(agenda.previstas7d), concluidas7d: numeroOuNulo(agenda.concluidas7d) },
    whatsapp: { esperandoAgora: numeroOuNulo(whatsapp.esperandoAgora), semResposta: numeroOuNulo(whatsapp.semResposta), tempoAssumirMinutos: numeroOuNulo(whatsapp.tempoAssumirMinutos), qualificados7d: numeroOuNulo(whatsapp.qualificados7d), qualificadosAvancaram: numeroOuNulo(whatsapp.qualificadosAvancaram) },
    diasAtivos7d: numeroOuNulo(f.diasAtivos7d),
  })
}

export const ETAPAS_FUNIL_MUSE = ['LEAD', 'ABORDADO', 'LEVANTAMENTO', 'MQL', 'SQL', 'NEGOCIACAO', 'PROPOSTA', 'AGENDAMENTO', 'VISITA', 'VENDA'] as const
export const ESTAGIOS_FUNIL_MUSE = ['LEAD', 'ABORDADO', 'NEGOCIACAO', 'PROPOSTA', 'FECHADO', 'PERDIDO'] as const

/** Funil só em contagens, a partir de linhas já recortadas por usuarioId+pessoa. */
export function funilDaPonte(linhas: Array<{ etapa: string | null; estagio: string; _count: { _all: number } }>) {
  const porEtapa: Record<string, number> = Object.fromEntries(ETAPAS_FUNIL_MUSE.map(e => [e, 0]))
  const porEstagio: Record<string, number> = Object.fromEntries(ESTAGIOS_FUNIL_MUSE.map(e => [e, 0]))
  let semEtapa = 0; let total = 0
  for (const l of linhas) {
    const n = l._count._all; total += n
    if (l.etapa && l.etapa in porEtapa) porEtapa[l.etapa] += n; else semEtapa += n
    if (l.estagio in porEstagio) porEstagio[l.estagio] += n
  }
  return { total, porEtapa, semEtapa, porEstagio, abertos: porEstagio.LEAD + porEstagio.ABORDADO + porEstagio.NEGOCIACAO + porEstagio.PROPOSTA }
}
