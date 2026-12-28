// Segundo Cérebro · Fase 1 — memória única de conhecimento (arquitetura aprovada pelo João em 23/12/2026).
//
// A Afirmação é a unidade de tudo o que o sistema "sabe". Nesta fase ela é montada a partir das quatro
// memórias que já existem, sem apagar nem alterar nenhuma delas:
//   1. Base do Assistente Comercial (dúvidas, objeções, argumentos, gatilhos);
//   2. Aprendizados da Central Ultron;
//   3. Doutrina ARIES (versões);
//   4. Anotações do dono marcadas como Ideia ou Aprendizado (a captura rápida do centro).
// Anotações de outras pessoas nunca entram: são delas.
//
// A origem continua sendo a fonte da verdade. A afirmação aponta para ela (origemTabela + origemId) e guarda
// o que o Cérebro sabe SOBRE ela: tipo epistêmico, estado no ciclo, confiança com o motivo, versão.
// Quando a origem muda, nasce uma versão nova; quando some, a afirmação é arquivada (nunca apagada).
//
// Confiança (Bloco D, regra explícita e revisável — nunca "a IA acha"):
//   - aguardando revisão: 0,30;
//   - aprovada sem resultado medido: 0,50 (experiência da equipe) ou 0,60 a 0,70 (ensinamento da loja ou do dono);
//   - com pelo menos 10 usos medidos: 0,50 + 0,50 × (usos que fizeram o lead avançar ÷ usos);
//   - decisão do dono: não se aplica (vale por decisão, não por evidência);
//   - arquivada: sem confiança.
import { createHash } from 'crypto'
import { prisma } from './prisma'
import { logger } from './logger'
import { FICHAS_EXTERNAS, RELACOES_EXTERNAS, type FichaExterna } from './cerebroExterno'
import { TODAS_FICHAS_METODOLOGIA, type FichaMetodologia } from './cerebroMetodologia'
import { FICHAS_OPERACAO, NOME_AREA_OPERACAO, lerOperacaoDaConta, type FichaOperacao } from './cerebroOperacao'
import { cartas, textoCarta, type Carta } from './cerebroCartas'
import { licoesDaConta, medirEfeitos } from './cerebroLicoes'

export const TIPOS = ['FATO', 'EVIDENCIA', 'HIPOTESE', 'EXTERNO', 'ENSINAMENTO', 'DECISAO', 'PREFERENCIA', 'EXPERIENCIA'] as const
export const ESTADOS = ['RECEBIDA', 'INVESTIGADA', 'ANALISADA', 'HIPOTESE', 'EM_TESTE', 'VALIDADA', 'APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO', 'ARQUIVADA'] as const
export type TipoAfirmacao = typeof TIPOS[number]
export type EstadoAfirmacao = typeof ESTADOS[number]

export const NOME_TIPO: Record<TipoAfirmacao, string> = {
  FATO: 'Fato do sistema', EVIDENCIA: 'Evidência', HIPOTESE: 'Hipótese', EXTERNO: 'Conhecimento externo',
  ENSINAMENTO: 'Ensinamento', DECISAO: 'Decisão', PREFERENCIA: 'Preferência', EXPERIENCIA: 'Experiência',
}
export const NOME_ESTADO: Record<EstadoAfirmacao, string> = {
  RECEBIDA: 'Recebida', INVESTIGADA: 'Investigada', ANALISADA: 'Analisada', HIPOTESE: 'Hipótese de melhoria',
  EM_TESTE: 'Em teste', VALIDADA: 'Validada', APROVADA: 'Aprovada', DISTRIBUIDA: 'Distribuída',
  RESULTADO_OBSERVADO: 'Resultado observado', ARQUIVADA: 'Arquivada',
}
/** Estados em que a afirmação já passou pela aprovação humana. */
const APROVADOS: readonly string[] = ['APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO']

export const FONTES = {
  ASSISTENTE: { chave: 'assistente-conhecimento', tipo: 'INTERNA', nome: 'Base do Assistente Comercial', tabela: 'pro_labore_assistente_conhecimento' },
  APRENDIZADOS: { chave: 'ultron-aprendizados', tipo: 'AGENTE', nome: 'Aprendizados da Central Ultron', tabela: 'pro_labore_ultron_aprendizados_agentes' },
  DOUTRINA: { chave: 'doutrina', tipo: 'JOAO', nome: 'Doutrina ARIES', tabela: 'pro_labore_ultron_doutrina_versoes' },
  ANOTACOES: { chave: 'anotacoes-dono', tipo: 'JOAO', nome: 'Anotações do dono (ideias e aprendizados)', tabela: 'pro_labore_notas' },
  // Fase 2: fichas de autores e métodos (lib/cerebroExterno.ts). Aqui o próprio Cérebro é a origem, e a aprovação
  // do dono fica guardada na afirmação (a sincronia não a desfaz enquanto o texto da ficha não mudar).
  EXTERNO: { chave: 'conhecimento-externo', tipo: 'EXTERNA', nome: 'Conhecimento externo (fichas de autores e métodos)', tabela: 'cerebro_conhecimento_externo' },
  // Metodologia USE (24/12): seções recebidas, Blueprint Mestre e ramificações propostas (lib/cerebroMetodologia.ts).
  // Como nas fichas externas, a origem é o próprio Cérebro e a aprovação do João fica guardada na afirmação.
  METODOLOGIA: { chave: 'metodologia-use', tipo: 'JOAO', nome: 'Metodologia USE', tabela: 'cerebro_metodologia_use' },
  // Conhecimento da operação (25/12): jornada, métricas, fluxos de atendimento, crédito, metas do funil,
  // decisões do Daily e respostas do Social Media (lib/cerebroOperacao.ts). A aprovação do João fica na afirmação.
  OPERACAO: { chave: 'operacao', tipo: 'INTERNA', nome: 'Conhecimento da operação', tabela: 'cerebro_operacao' },
  CARTAS: { chave: 'cartas', tipo: 'INTERNA', nome: 'Cartas dos agentes', tabela: 'cerebro_cartas' },
  // Etapa 6 (sistemas nervosos): lições tiradas do resultado real (efeito medido, reversões com cálculo,
  // questionamentos fechados, micrometas que não fecham; lib/cerebroLicoes.ts). A aprovação do João fica na afirmação.
  LICOES: { chave: 'licoes', tipo: 'INTERNA', nome: 'Lições do cérebro (resultado real)', tabela: 'cerebro_licoes' },
} as const
type ChaveFonte = keyof typeof FONTES

/** O que o Cérebro monta a partir de um item de origem (sem ids do banco). */
export interface DadosAfirmacao {
  fonte: ChaveFonte
  origemId: string
  enunciado: string
  explicacao: string | null
  tipo: TipoAfirmacao
  escopo: 'UNIVERSAL' | 'METODOLOGIA' | 'EMPRESA'
  nucleo: string | null
  estado: EstadoAfirmacao
  confianca: number | null
  confiancaMotivo: string
  revisarEm: Date | null
  visibilidade: 'EQUIPE' | 'PAPEL' | 'PRIVADO'
  papelAutor: string | null
  pessoaAutor: string | null
  autor: string | null
  aprovadoPor: string | null
  aprovadoEm: Date | null
  palavrasChave: string[]
}

const r2 = (x: number) => Math.round(x * 100) / 100
const corta = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

// ---------- 1. Base do Assistente Comercial ----------
const NOME_TIPO_ASSISTENTE: Record<string, string> = { DUVIDA: 'Dúvida', OBJECAO: 'Objeção', ARGUMENTO: 'Argumento', GATILHO: 'Gatilho' }
export interface ItemAssistente {
  id: string; tipo: string; titulo: string; resposta: string | null; rascunho: string | null; rascunhoOrigem: string | null
  status: string; origem: string; usos: number; avancos: number; aprovadoPor: string | null; aprovadoEm: Date | null
  validadeAte: Date | null; palavrasChave: string[]; criadoPor: string | null
}
export function deAssistente(c: ItemAssistente): DadosAfirmacao {
  const estado: EstadoAfirmacao = c.status === 'ATIVO' ? 'DISTRIBUIDA' : c.status === 'ARQUIVADO' ? 'ARQUIVADA' : 'RECEBIDA'
  let confianca: number | null, motivo: string
  if (estado === 'ARQUIVADA') { confianca = null; motivo = 'Arquivada pela loja.' }
  else if (estado === 'RECEBIDA') { confianca = 0.3; motivo = 'Aguardando revisão da loja.' }
  else if (c.usos >= 10) {
    const taxa = Math.min(1, c.avancos / c.usos)
    confianca = r2(0.5 + 0.5 * taxa)
    motivo = `Aprovada pela loja; ${c.avancos} de ${c.usos} usos fizeram o lead avançar.`
  } else { confianca = 0.6; motivo = `Aprovada pela loja; ${c.usos} ${c.usos === 1 ? 'uso medido' : 'usos medidos'} (resultado só conta a partir de 10).` }
  const explicacao = c.resposta ? `Resposta aprovada: ${c.resposta}`
    : c.rascunho ? `Rascunho para revisar${c.rascunhoOrigem ? ` (${c.rascunhoOrigem.toLowerCase()})` : ''}: ${c.rascunho}` : null
  return {
    fonte: 'ASSISTENTE', origemId: c.id,
    enunciado: `${NOME_TIPO_ASSISTENTE[c.tipo] ?? 'Conhecimento'}: ${c.titulo}`, explicacao,
    // O que a loja escreveu ou aprovou é ensinamento; o que veio das conversas e ainda não foi aprovado é experiência.
    tipo: c.origem === 'APRENDIDO' && c.status !== 'ATIVO' ? 'EXPERIENCIA' : 'ENSINAMENTO',
    escopo: 'EMPRESA', nucleo: '03', estado, confianca, confiancaMotivo: motivo, revisarEm: c.validadeAte,
    visibilidade: 'EQUIPE', papelAutor: null, pessoaAutor: null, autor: c.criadoPor,
    aprovadoPor: c.aprovadoPor, aprovadoEm: c.aprovadoEm, palavrasChave: c.palavrasChave,
  }
}

// ---------- 2. Aprendizados da Central Ultron ----------
const NUCLEO_DA_CATEGORIA: Record<string, string> = { SOCIAL_MEDIA: '02', OBJECAO: '03', ARGUMENTO: '03', OPERACAO: '04' }
export interface ItemAprendizado {
  id: string; titulo: string; conteudo: string; categoria: string; autorPessoa: string; autorPapel: string
  visibilidade: string; status: string; aprovadoPorPessoa: string | null; aprovadoEm: Date | null; palavrasChave: string[]
}
export function deAprendizado(a: ItemAprendizado): DadosAfirmacao {
  const estado: EstadoAfirmacao = a.status === 'APROVADO' ? 'DISTRIBUIDA' : a.status === 'ARQUIVADO' ? 'ARQUIVADA' : 'RECEBIDA'
  const doDono = a.autorPapel === 'DONO'
  const confianca = estado === 'ARQUIVADA' ? null : estado === 'RECEBIDA' ? 0.3 : doDono ? 0.7 : 0.5
  const motivo = estado === 'ARQUIVADA' ? 'Arquivado.' : estado === 'RECEBIDA' ? 'Aguardando aprovação da gestão.'
    : doDono ? 'Ensinamento do dono, aprovado; sem resultado medido ainda.' : 'Experiência aprovada pela gestão; sem resultado medido ainda.'
  const vis = a.visibilidade === 'PRIVADO' || a.visibilidade === 'PAPEL' ? a.visibilidade : 'EQUIPE'
  return {
    fonte: 'APRENDIZADOS', origemId: a.id, enunciado: a.titulo, explicacao: a.conteudo,
    tipo: doDono ? 'ENSINAMENTO' : 'EXPERIENCIA', escopo: 'EMPRESA', nucleo: NUCLEO_DA_CATEGORIA[a.categoria] ?? null,
    estado, confianca, confiancaMotivo: motivo, revisarEm: null,
    visibilidade: vis, papelAutor: a.autorPapel, pessoaAutor: a.autorPessoa, autor: a.autorPapel,
    aprovadoPor: a.aprovadoPorPessoa, aprovadoEm: a.aprovadoEm, palavrasChave: a.palavrasChave,
  }
}

// ---------- 3. Doutrina ARIES ----------
export interface ItemDoutrina { id: string; versao: number; titulo: string; regras: string; diretrizes: string; informacoes: string; ativa: boolean; criadoEm: Date }
export function deDoutrina(d: ItemDoutrina): DadosAfirmacao {
  const partes = [['Regras', d.regras], ['Diretrizes', d.diretrizes], ['Informações', d.informacoes]].filter(([, t]) => t.trim()).map(([n, t]) => `${n}:\n${t.trim()}`)
  return {
    fonte: 'DOUTRINA', origemId: d.id, enunciado: `Doutrina ARIES v${d.versao}: ${d.titulo}`, explicacao: partes.join('\n\n') || null,
    tipo: 'DECISAO', escopo: 'EMPRESA', nucleo: null, estado: d.ativa ? 'DISTRIBUIDA' : 'ARQUIVADA',
    confianca: null, confiancaMotivo: d.ativa ? 'Decisão do dono: vale por decisão, não por evidência.' : 'Versão substituída por uma mais nova.',
    revisarEm: null, visibilidade: 'EQUIPE', papelAutor: 'DONO', pessoaAutor: 'EQUIPE', autor: 'DONO',
    aprovadoPor: 'EQUIPE', aprovadoEm: d.criadoEm, palavrasChave: [],
  }
}

// ---------- 4. Anotações do dono (Ideia / Aprendizado) ----------
export interface ItemNota { id: string; titulo: string | null; conteudo: string; categoria: string; criadoEm: Date }
export function deNota(n: ItemNota): DadosAfirmacao {
  const texto = n.conteudo.trim()
  return {
    fonte: 'ANOTACOES', origemId: n.id, enunciado: corta((n.titulo?.trim() || texto.split('\n')[0] || 'Anotação'), 200), explicacao: texto || null,
    // Ideia é hipótese até ser testada; aprendizado escrito pelo dono é ensinamento.
    tipo: n.categoria === 'APRENDIZADO' ? 'ENSINAMENTO' : 'HIPOTESE', escopo: 'EMPRESA', nucleo: null,
    estado: 'RECEBIDA', confianca: 0.3, confiancaMotivo: 'Anotação do dono, ainda não analisada.', revisarEm: null,
    // Só o dono vê as próprias anotações.
    visibilidade: 'PRIVADO', papelAutor: 'DONO', pessoaAutor: 'EQUIPE', autor: 'DONO', aprovadoPor: null, aprovadoEm: null, palavrasChave: [],
  }
}

// ---------- 5. Conhecimento externo (Fase 2) ----------
export function referenciaDe(f: FichaExterna): string {
  return `${f.autor} — ${f.obra}${f.ano ? ` (${f.ano})` : ''}`
}
export function deExterna(f: FichaExterna): DadosAfirmacao {
  const explicacao = [
    `Ideia central: ${f.ideia}`, `Quando usar: ${f.quandoUsar}`, `Limites: ${f.limites}`,
    `Tensões e compatibilidades: ${f.tensoes}`, `${f.hipoteseMM}`,
    `Métodos: ${f.metodos.join(', ')}. Ficha redigida pelo Claude a partir do conhecimento geral sobre a obra, sem conferência página a página.`,
  ].join('\n\n')
  return {
    fonte: 'EXTERNO', origemId: f.chave, enunciado: f.enunciado, explicacao,
    tipo: 'EXTERNO', escopo: 'UNIVERSAL', nucleo: f.nucleo, estado: 'RECEBIDA', confianca: f.conceitoDeMercado ? 0.2 : 0.3,
    confiancaMotivo: f.conceitoDeMercado
      ? 'Conceito de mercado sem obra única de referência; ficha ainda não aprovada pelo João.'
      : 'Ficha redigida pelo Claude, sem conferência na obra; aguardando aprovação do João.',
    revisarEm: null, visibilidade: 'EQUIPE', papelAutor: null, pessoaAutor: null, autor: referenciaDe(f),
    aprovadoPor: null, aprovadoEm: null, palavrasChave: f.palavrasChave,
  }
}
// ---------- 6. Metodologia USE ----------
export function deMetodologia(f: FichaMetodologia): DadosAfirmacao {
  const ramo = f.chave.startsWith('ramo-'), doJoao = f.chave.startsWith('use-')
  return {
    fonte: 'METODOLOGIA', origemId: f.chave, enunciado: f.enunciado, explicacao: f.explicacao,
    // Texto do João é ensinamento dele; o Blueprint foi escrito por um Claude; a ramificação é hipótese.
    tipo: ramo ? 'HIPOTESE' : doJoao ? 'ENSINAMENTO' : 'EXTERNO', escopo: 'METODOLOGIA', nucleo: f.nucleo,
    estado: 'RECEBIDA', confianca: doJoao ? 0.3 : 0.2,
    confiancaMotivo: ramo ? 'Proposta do Claude a partir do Blueprint Mestre; aguardando aprovação do João.'
      : doJoao ? `Texto do João (${f.secao}) recebido em resumo pelo Ultron; aguardando aprovação do João.${f.decididoEm ? ` Decidido por ele em ${f.decididoEm}.` : ''}`
      : 'Blueprint Mestre v1 escrito por um Claude sobre a estrutura original do João; aguardando aprovação do João.',
    revisarEm: null, visibilidade: 'EQUIPE', papelAutor: null, pessoaAutor: null,
    autor: ramo ? 'Proposta do Claude (ramificação)' : doJoao ? `USE · João Mateus (${f.secao})` : 'USE · Blueprint Mestre v1 (23/12)',
    aprovadoPor: null, aprovadoEm: null, palavrasChave: f.palavrasChave,
  }
}
const TIPO_DA_AREA: Record<FichaOperacao['area'], TipoAfirmacao> = { JORNADA: 'FATO', METRICAS: 'FATO', CREDITO: 'FATO', ATENDIMENTO: 'ENSINAMENTO', SOCIAL: 'ENSINAMENTO', METAS: 'DECISAO', DECISOES: 'DECISAO' }
const NUCLEO_DA_AREA: Record<FichaOperacao['area'], string> = { JORNADA: '04', ATENDIMENTO: '04', CREDITO: '04', METRICAS: '05', METAS: '05', DECISOES: '01', SOCIAL: '02' }
const NOME_TIPO_CARTA: Record<Carta['tipo'], string> = { DEPARTAMENTO: 'departamento', RAMIFICACAO: 'ramificação', AGENTE: 'agente' }
/** Carta (missão, visão, valores, objetivo) de departamento, ramificação ou agente: o norte de toda melhoria. */
export function deCarta(c: Carta): DadosAfirmacao {
  const t = textoCarta(c)
  return {
    fonte: 'CARTAS', origemId: c.chave, enunciado: t.enunciado, explicacao: t.explicacao,
    tipo: 'DECISAO', escopo: 'EMPRESA', nucleo: c.nucleo, estado: 'RECEBIDA', confianca: null,
    confiancaMotivo: `Rascunho da carta do ${NOME_TIPO_CARTA[c.tipo]}; entra pelo OK do João ou pelo consenso Ultron + Claude${c.acima ? ' depois que a carta de cima for verdade' : ''}.`,
    revisarEm: null, visibilidade: 'EQUIPE', papelAutor: null, pessoaAutor: null,
    autor: `Carta · ${NOME_TIPO_CARTA[c.tipo]}`, aprovadoPor: null, aprovadoEm: null, palavrasChave: t.palavrasChave,
  }
}

/** Conhecimento da operação: regra que o sistema já aplica ou que já foi aprovada fora do cérebro; entra esperando o OK do João. */
export function deOperacao(f: FichaOperacao): DadosAfirmacao {
  return {
    fonte: 'OPERACAO', origemId: f.chave, enunciado: f.enunciado, explicacao: `${f.explicacao}\nOnde vive: ${f.ondeVive}.`,
    tipo: TIPO_DA_AREA[f.area], escopo: 'EMPRESA', nucleo: NUCLEO_DA_AREA[f.area], estado: 'RECEBIDA', confianca: f.emVigor ? 0.4 : 0.3,
    confiancaMotivo: f.emVigor ? 'Regra que o sistema já aplica (ou já aprovada fora do cérebro); aguardando o OK do João no cérebro.' : 'Registrada, mas ainda sem fonte no sistema; aguardando o OK do João.',
    revisarEm: null,
    // A mesma regra das telas: métrica que a equipe não vê fica só com o dono; resposta do Social Media vai ao papel dele.
    visibilidade: f.visivel === 'EQUIPE' ? 'EQUIPE' : f.visivel === 'SOCIAL_MEDIA' ? 'PAPEL' : 'PRIVADO',
    papelAutor: f.visivel === 'SOCIAL_MEDIA' ? 'SOCIAL_MEDIA' : f.visivel === 'DONO' ? 'DONO' : null, pessoaAutor: null,
    autor: `Operação · ${NOME_AREA_OPERACAO[f.area]}`, aprovadoPor: null, aprovadoEm: null, palavrasChave: f.palavrasChave,
  }
}
/** Fontes cuja origem é o próprio Cérebro: a aprovação do dono vive na afirmação. */
const FONTES_DO_CEREBRO: readonly ChaveFonte[] = ['EXTERNO', 'METODOLOGIA', 'OPERACAO', 'CARTAS', 'LICOES']

/** Na ficha externa só o conteúdo conta para a versão: a aprovação do dono vive na afirmação. */
function hashConteudo(d: DadosAfirmacao): string {
  return FONTES_DO_CEREBRO.includes(d.fonte) ? hashDe({ ...d, estado: 'RECEBIDA', confianca: null, aprovadoPor: null }) : hashDe(d)
}

/** Impressão digital do que importa: muda → versão nova. */
export function hashDe(d: DadosAfirmacao): string {
  const chave = JSON.stringify([d.enunciado, d.explicacao, d.tipo, d.estado, d.confianca, d.visibilidade, d.aprovadoPor, d.revisarEm?.toISOString() ?? null, d.nucleo])
  return createHash('sha256').update(chave).digest('hex').slice(0, 32)
}

/**
 * Quem lê uma afirmação — a mesma regra dos aprendizados da Central Ultron (lib/centralUltron.ts):
 * dono e autor sempre; aprovada conforme a visibilidade; pendente ou arquivada só a gestão (e nunca a privada de outro).
 */
export function podeVerAfirmacao(papel: string, pessoa: string, a: { visibilidade: string; papelAutor: string | null; pessoaAutor: string | null; estado: string }): boolean {
  if (papel === 'DONO' || (a.pessoaAutor !== null && a.pessoaAutor === pessoa)) return true
  if (!APROVADOS.includes(a.estado)) return papel === 'SUPERVISOR' && a.visibilidade !== 'PRIVADO'
  if (a.visibilidade === 'EQUIPE') return true
  if (a.visibilidade === 'PAPEL') return a.papelAutor === papel
  return false
}

// ---------- Sincronização ----------
async function lerOrigens(usuarioId: string): Promise<DadosAfirmacao[]> {
  const [assistente, aprendizados, doutrina, notas] = await Promise.all([
    prisma.assistenteConhecimento.findMany({
      where: { usuarioId },
      select: { id: true, tipo: true, titulo: true, resposta: true, rascunho: true, rascunhoOrigem: true, status: true, origem: true, usos: true, avancos: true, aprovadoPor: true, aprovadoEm: true, validadeAte: true, palavrasChave: true, criadoPor: true },
    }),
    prisma.ultronAprendizadoAgente.findMany({
      where: { usuarioId },
      select: { id: true, titulo: true, conteudo: true, categoria: true, autorPessoa: true, autorPapel: true, visibilidade: true, status: true, aprovadoPorPessoa: true, aprovadoEm: true, palavrasChave: true },
    }),
    prisma.ultronDoutrinaVersao.findMany({ where: { usuarioId }, select: { id: true, versao: true, titulo: true, regras: true, diretrizes: true, informacoes: true, ativa: true, criadoEm: true } }),
    prisma.nota.findMany({ where: { usuarioId, vendedorId: null, categoria: { in: ['IDEIA', 'APRENDIZADO'] } }, select: { id: true, titulo: true, conteudo: true, categoria: true, criadoEm: true } }),
  ])
  const [operacaoDaConta, licoes] = await Promise.all([lerOperacaoDaConta(prisma, usuarioId), licoesDaConta(usuarioId)])
  return [...assistente.map(deAssistente), ...aprendizados.map(deAprendizado), ...doutrina.map(deDoutrina), ...notas.map(deNota), ...FICHAS_EXTERNAS.map(deExterna), ...TODAS_FICHAS_METODOLOGIA.map(deMetodologia),
    ...FICHAS_OPERACAO.map(deOperacao), ...operacaoDaConta.map(deOperacao), ...cartas().map(deCarta), ...licoes]
}

export interface ResultadoSincronia { criadas: number; versionadas: number; arquivadas: number; iguais: number; relacoes: number }

/** Lê as quatro memórias de uma conta e atualiza as afirmações. Idempotente; nunca apaga nem altera a origem. */
export async function sincronizarConta(usuarioId: string): Promise<ResultadoSincronia> {
  const fontesIds = new Map<ChaveFonte, string>()
  for (const [k, f] of Object.entries(FONTES) as Array<[ChaveFonte, typeof FONTES[ChaveFonte]]>) {
    const linha = await prisma.cerebroFonte.upsert({
      where: { usuarioId_chave: { usuarioId, chave: f.chave } },
      create: { usuarioId, chave: f.chave, tipo: f.tipo, nome: f.nome }, update: {}, select: { id: true },
    })
    fontesIds.set(k, linha.id)
  }
  // Retroalimentar: antes de ler, mede o efeito das melhorias que fizeram 30 dias (o cálculo fica guardado e vira lição).
  await medirEfeitos(usuarioId).catch(e => logger.warn({ err: e, usuarioId }, 'cérebro: medição de efeito falhou'))
  const dados = await lerOrigens(usuarioId)
  const tabelas = Object.values(FONTES).map(f => f.tabela)
  const existentes = await prisma.cerebroAfirmacao.findMany({
    where: { usuarioId, origemTabela: { in: tabelas } },
    select: { id: true, origemTabela: true, origemId: true, origemHash: true, versao: true, estado: true, enunciado: true, explicacao: true, tipo: true, confianca: true },
  })
  const porOrigem = new Map(existentes.map(e => [`${e.origemTabela}|${e.origemId}`, e]))
  const r: ResultadoSincronia = { criadas: 0, versionadas: 0, arquivadas: 0, iguais: 0, relacoes: 0 }
  const vistos = new Set<string>()
  for (const d of dados) {
    const tabela = FONTES[d.fonte].tabela
    const chave = `${tabela}|${d.origemId}`
    vistos.add(chave)
    const hash = hashConteudo(d)
    const campos = {
      enunciado: d.enunciado, explicacao: d.explicacao, tipo: d.tipo, escopo: d.escopo, nucleo: d.nucleo, estado: d.estado,
      confianca: d.confianca, confiancaMotivo: d.confiancaMotivo, revisarEm: d.revisarEm, fonteId: fontesIds.get(d.fonte) ?? null,
      origemHash: hash, visibilidade: d.visibilidade, papelAutor: d.papelAutor, pessoaAutor: d.pessoaAutor, autor: d.autor,
      aprovadoPor: d.aprovadoPor, aprovadoEm: d.aprovadoEm, palavrasChave: d.palavrasChave,
    }
    const atual = porOrigem.get(chave)
    if (!atual) {
      await prisma.$transaction(async tx => {
        const nova = await tx.cerebroAfirmacao.create({ data: { usuarioId, origemTabela: tabela, origemId: d.origemId, versao: 1, ...campos }, select: { id: true } })
        await tx.cerebroAfirmacaoVersao.create({ data: { afirmacaoId: nova.id, usuarioId, versao: 1, enunciado: d.enunciado, explicacao: d.explicacao, tipo: d.tipo, estado: d.estado, confianca: d.confianca, motivo: `Lida da ${FONTES[d.fonte].nome}` } })
      })
      r.criadas++
    } else if (atual.origemHash !== hash) {
      const versao = atual.versao + 1
      await prisma.$transaction([
        prisma.cerebroAfirmacao.update({ where: { id: atual.id }, data: { ...campos, versao } }),
        prisma.cerebroAfirmacaoVersao.create({ data: { afirmacaoId: atual.id, usuarioId, versao, enunciado: d.enunciado, explicacao: d.explicacao, tipo: d.tipo, estado: d.estado, confianca: d.confianca, motivo: FONTES_DO_CEREBRO.includes(d.fonte) ? (atual.estado !== 'RECEBIDA' ? 'Texto da ficha mudou; volta para aprovação do João' : 'Texto da ficha mudou') : atual.estado !== d.estado ? `Estado na origem: ${NOME_ESTADO[atual.estado as EstadoAfirmacao] ?? atual.estado} → ${NOME_ESTADO[d.estado]}` : 'Conteúdo mudou na origem' } }),
      ])
      r.versionadas++
    } else r.iguais++
  }
  // Origem que deixou de existir: a afirmação fica, arquivada e com o motivo (nada é apagado).
  for (const e of existentes) {
    if (vistos.has(`${e.origemTabela}|${e.origemId}`) || e.estado === 'ARQUIVADA') continue
    const versao = e.versao + 1
    await prisma.$transaction([
      prisma.cerebroAfirmacao.update({ where: { id: e.id }, data: { estado: 'ARQUIVADA', confianca: null, confiancaMotivo: 'O item de origem não existe mais.', versao } }),
      prisma.cerebroAfirmacaoVersao.create({ data: { afirmacaoId: e.id, usuarioId, versao, enunciado: e.enunciado, explicacao: e.explicacao, tipo: e.tipo, estado: 'ARQUIVADA', confianca: null, motivo: 'Origem removida' } }),
    ])
    r.arquivadas++
  }
  // Doutrina: cada versão substitui a anterior.
  const versoesDoutrina = await prisma.cerebroAfirmacao.findMany({ where: { usuarioId, origemTabela: FONTES.DOUTRINA.tabela }, select: { id: true, origemId: true } })
  const numero = new Map((await prisma.ultronDoutrinaVersao.findMany({ where: { usuarioId }, select: { id: true, versao: true } })).map(v => [v.id, v.versao]))
  const ordenadas = versoesDoutrina.filter(v => numero.has(v.origemId)).sort((a, b) => numero.get(a.origemId)! - numero.get(b.origemId)!)
  const pares = ordenadas.slice(1).map((v, i) => ({ usuarioId, deId: v.id, paraId: ordenadas[i].id, tipo: 'SUBSTITUI', motivo: 'Versão mais nova da Doutrina', criadoPor: 'SINCRONIA' }))
  if (pares.length) r.relacoes = (await prisma.cerebroRelacao.createMany({ data: pares, skipDuplicates: true })).count
  // Fichas externas: relações declaradas no catálogo.
  const idDaFicha = new Map((await prisma.cerebroAfirmacao.findMany({ where: { usuarioId, origemTabela: FONTES.EXTERNO.tabela }, select: { id: true, origemId: true } })).map(a => [a.origemId, a.id]))
  const relExt = RELACOES_EXTERNAS.filter(x => idDaFicha.has(x.de) && idDaFicha.has(x.para))
    .map(x => ({ usuarioId, deId: idDaFicha.get(x.de)!, paraId: idDaFicha.get(x.para)!, tipo: x.tipo, motivo: x.motivo, criadoPor: 'CATALOGO' }))
  if (relExt.length) r.relacoes += (await prisma.cerebroRelacao.createMany({ data: relExt, skipDuplicates: true })).count
  return r
}

/** Todas as contas com alguma das quatro memórias. Respeita o prazo da rotina. */
export async function sincronizarTodas(prazoMs: number): Promise<{ cerebroContas: number; cerebroCriadas: number; cerebroVersionadas: number; cerebroArquivadas: number }> {
  const inicio = Date.now()
  // Toda conta recebe as fichas externas (Fase 2), mesmo sem memória própria ainda.
  const contas = new Set((await prisma.proLaboreUsuario.findMany({ select: { id: true } })).map(u => u.id))
  const total = { cerebroContas: 0, cerebroCriadas: 0, cerebroVersionadas: 0, cerebroArquivadas: 0 }
  for (const u of contas) {
    if (Date.now() - inicio > prazoMs) break
    try {
      const r = await sincronizarConta(u)
      total.cerebroContas++; total.cerebroCriadas += r.criadas; total.cerebroVersionadas += r.versionadas; total.cerebroArquivadas += r.arquivadas
    } catch (e) {
      logger.error({ err: e, usuarioId: u }, 'cérebro: falha na sincronização da memória')
    }
  }
  return total
}

// ---------- Leitura (sempre filtrada pela permissão de quem pede) ----------
const SELECT_LEITURA = {
  id: true, enunciado: true, explicacao: true, tipo: true, escopo: true, nucleo: true, estado: true, confianca: true, confiancaMotivo: true,
  revisarEm: true, origemTabela: true, origemId: true, visibilidade: true, papelAutor: true, pessoaAutor: true, autor: true,
  aprovadoEm: true, versao: true, atualizadoEm: true,
} as const
const NOME_FONTE_TABELA = new Map(Object.values(FONTES).map(f => [f.tabela as string, f.nome as string]))
// Fase 3: ensinamentos do João (origem no próprio Cérebro, fora da sincronia).
NOME_FONTE_TABELA.set('cerebro_ensinamentos', 'Ensinamentos do João')
// Fase 6: resultados do agente pesquisador (aprovados pelo João na mesma fila das fichas externas).
NOME_FONTE_TABELA.set('cerebro_pesquisa', 'Agente pesquisador (web)')
export const APROVAVEIS_NO_CEREBRO = ['cerebro_conhecimento_externo', 'cerebro_pesquisa', 'cerebro_metodologia_use', 'cerebro_operacao', 'cerebro_cartas', 'cerebro_licoes']
/** Anotação do João ligada a departamento (28/12): nasce RECEBIDA na origem de ensinamentos,
 * mas entra no ciclo de absorção (fila dos agentes + consenso ou OK do dono), sem liberar
 * ensinamento comum fora desse caminho. O destino vai no origemId: anotacao-<01..12|N1>-<grupo>. */
export const destinoAnotacao = (origemTabela: string, origemId: string): string | null =>
  origemTabela === 'cerebro_ensinamentos' ? /^anotacao-(0[1-9]|1[0-2]|N1)-[a-f0-9]{16,}$/.exec(origemId)?.[1] ?? null : null
export const ehAnotacaoDepartamento = (a: { origemTabela: string; origemId: string }) => destinoAnotacao(a.origemTabela, a.origemId) !== null
export const podeEntrarAbsorcao = (a: { origemTabela: string; origemId: string }) => APROVAVEIS_NO_CEREBRO.includes(a.origemTabela) || ehAnotacaoDepartamento(a)

function paraLeitura(a: { origemTabela: string; origemId: string; tipo: string; estado: string; explicacao: string | null; autor?: string | null; [k: string]: unknown }, papel?: string) {
  const { visibilidade: _v, papelAutor: _p, pessoaAutor: _pa, ...resto } = a
  const externa = podeEntrarAbsorcao(a)
  return {
    ...resto, explicacao: a.explicacao ? corta(a.explicacao, 1200) : null,
    fonteNome: ehAnotacaoDepartamento(a) ? 'Anotação do João' : externa && a.autor ? a.autor : NOME_FONTE_TABELA.get(a.origemTabela) ?? a.origemTabela,
    // Aprovar/rejeitar aqui só o que o próprio Cérebro origina (fichas externas); o resto se aprova na origem.
    podeAprovar: papel === 'DONO' && externa && (a.estado === 'RECEBIDA' || a.estado === 'INVESTIGADA'),
    tipoNome: NOME_TIPO[a.tipo as TipoAfirmacao] ?? a.tipo, estadoNome: NOME_ESTADO[a.estado as EstadoAfirmacao] ?? a.estado,
  }
}

const PALAVRAS_VAZIAS = new Set(['o', 'a', 'os', 'as', 'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'que', 'um', 'uma', 'para', 'por', 'com', 'sobre', 'diz', 'qual', 'quais', 'como', 'se'])
/** Palavras da busca sem as vazias ("o que o SPIN diz sobre implicação" → spin, implicação). */
export function palavrasDaBusca(q: string): string[] {
  const t = q.toLowerCase().split(/[^\p{L}\p{N}-]+/u).filter(x => x.length >= 2 && !PALAVRAS_VAZIAS.has(x))
  return t.length ? [...new Set(t)].slice(0, 6) : [q.trim()]
}

export async function lerMemoria(usuarioId: string, papel: string, pessoa: string, filtros: { q?: string | null; tipo?: string | null; estado?: string | null; limite?: number }) {
  const q = filtros.q?.trim()
  const linhas = await prisma.cerebroAfirmacao.findMany({
    where: {
      usuarioId,
      ...(filtros.tipo ? { tipo: filtros.tipo } : {}),
      ...(filtros.estado ? { estado: filtros.estado } : {}),
      // Várias palavras: todas precisam aparecer (no enunciado, na explicação, na referência ou nas palavras-chave).
      ...(q ? { AND: palavrasDaBusca(q).map(t => ({ OR: [{ enunciado: { contains: t, mode: 'insensitive' as const } }, { explicacao: { contains: t, mode: 'insensitive' as const } }, { autor: { contains: t, mode: 'insensitive' as const } }, { palavrasChave: { has: t.toLowerCase() } }] })) } : {}),
    },
    orderBy: [{ atualizadoEm: 'desc' }], take: 500, select: SELECT_LEITURA,
  })
  const visiveis = linhas.filter(a => podeVerAfirmacao(papel, pessoa, a))
  const contar = (campo: 'estado' | 'tipo') => Object.fromEntries([...visiveis.reduce((m, a) => m.set(a[campo], (m.get(a[campo]) ?? 0) + 1), new Map<string, number>())])
  const porFonte = Object.fromEntries([...visiveis.reduce((m, a) => { const n = NOME_FONTE_TABELA.get(a.origemTabela) ?? a.origemTabela; return m.set(n, (m.get(n) ?? 0) + 1) }, new Map<string, number>())])
  return {
    total: visiveis.length, porEstado: contar('estado'), porTipo: contar('tipo'), porFonte,
    nomesEstado: NOME_ESTADO, nomesTipo: NOME_TIPO,
    itens: visiveis.slice(0, Math.min(100, filtros.limite ?? 30)).map(a => paraLeitura(a, papel)),
  }
}

export async function lerAfirmacao(usuarioId: string, papel: string, pessoa: string, id: string) {
  const a = await prisma.cerebroAfirmacao.findFirst({ where: { id, usuarioId }, select: SELECT_LEITURA })
  if (!a || !podeVerAfirmacao(papel, pessoa, a)) return null
  const [versoes, relacoes] = await Promise.all([
    prisma.cerebroAfirmacaoVersao.findMany({ where: { afirmacaoId: a.id }, orderBy: { versao: 'desc' }, take: 20, select: { versao: true, estado: true, confianca: true, motivo: true, criadoEm: true } }),
    prisma.cerebroRelacao.findMany({ where: { usuarioId, OR: [{ deId: a.id }, { paraId: a.id }] }, select: { deId: true, paraId: true, tipo: true, motivo: true } }),
  ])
  return { ...paraLeitura(a, papel), versoes, relacoes }
}

export class ErroCerebro extends Error { constructor(public status: number, msg: string) { super(msg) } }

/** O dono aprova ou rejeita uma ficha externa. Nada é apagado: rejeitar arquiva com o motivo, e tudo vira versão. */
export async function decidirAfirmacao(usuarioId: string, papel: string, pessoa: string, id: string, decisao: 'APROVAR' | 'REJEITAR', motivo?: string | null) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono aprova conhecimento no Cérebro.')
  const a = await prisma.cerebroAfirmacao.findFirst({ where: { id, usuarioId }, select: { id: true, origemTabela: true, origemId: true, estado: true, versao: true, enunciado: true, explicacao: true, tipo: true } })
  if (!a) throw new ErroCerebro(404, 'Não encontrada')
  if (!podeEntrarAbsorcao(a)) throw new ErroCerebro(409, 'Este conhecimento se aprova na origem (base do Assistente ou Central Ultron).')
  if (a.estado !== 'RECEBIDA' && a.estado !== 'INVESTIGADA') throw new ErroCerebro(409, 'Só o que está aguardando aprovação pode ser decidido.')
  const agora = new Date(), versao = a.versao + 1
  const data = decisao === 'APROVAR'
    ? { estado: 'APROVADA', confianca: 0.6, confiancaMotivo: `Aprovada pelo João em ${agora.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}; ainda sem teste no contexto da loja.`, aprovadoPor: pessoa, aprovadoEm: agora }
    : { estado: 'ARQUIVADA', confianca: null, confiancaMotivo: `Rejeitada pelo João${motivo ? `: ${motivo}` : '.'}`, aprovadoPor: null, aprovadoEm: null }
  await prisma.$transaction([
    prisma.cerebroAfirmacao.update({ where: { id: a.id }, data: { ...data, versao } }),
    prisma.cerebroAfirmacaoVersao.create({ data: { afirmacaoId: a.id, usuarioId, versao, enunciado: a.enunciado, explicacao: a.explicacao, tipo: a.tipo, estado: data.estado, confianca: data.confianca, motivo: decisao === 'APROVAR' ? 'Aprovada pelo dono' : `Rejeitada pelo dono${motivo ? `: ${motivo}` : ''}` } }),
  ])
  return lerAfirmacao(usuarioId, papel, pessoa, a.id)
}
