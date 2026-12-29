// Segundo Cérebro · todo o conhecimento num lugar só (ordem do João, 25/12/2026): o centro mostra
// só o cérebro, com o conhecimento da operação, a metodologia, as referências e o que a equipe
// ensinou, agrupado e com o estado de cada ficha. Só leitura, com a mesma regra de quem vê cada
// afirmação (podeVerAfirmacao). A aprovação em grupo é do dono e passa ficha por ficha pela mesma
// função da aprovação individual (versão registrada em cada uma; nada é apagado).
import { prisma } from './prisma'
import { ErroCerebro, decidirAfirmacao, podeVerAfirmacao } from './cerebroMemoria'
import { AREAS_OPERACAO, NOME_AREA_OPERACAO, areaDaChave } from './cerebroOperacao'

/** Grupos na ordem em que o centro mostra: primeiro a operação, depois a base metodológica e o resto. */
const GRUPOS_FONTE: Array<{ tabela: string; nome: string; descricao: string }> = [
  { tabela: 'cerebro_cartas', nome: 'Cartas: o norte', descricao: 'Missão, visão, valores e objetivo de cada departamento, ramificação e agente. Toda melhoria passa por aqui antes de entrar.' },
  { tabela: 'cerebro_licoes', nome: 'Lições do cérebro', descricao: 'O que o resultado real ensinou: efeito medido aos 30 dias, reversões com cálculo, acordos e onde o número não fecha.' },
  { tabela: 'cerebro_metodologia_use', nome: 'Metodologia USE', descricao: 'Seções recebidas, os nove motores do Blueprint e as ramificações propostas.' },
  { tabela: 'cerebro_ensinamentos', nome: 'Ensinamentos do João', descricao: 'O que o João ensinou direto ao ARIES.' },
  { tabela: 'pro_labore_ultron_doutrina_versoes', nome: 'Doutrina ARIES', descricao: 'Regras, diretrizes e informações da doutrina.' },
  { tabela: 'pro_labore_assistente_conhecimento', nome: 'Base do Assistente Comercial', descricao: 'Dúvidas, objeções, argumentos e gatilhos com a resposta aprovada.' },
  { tabela: 'pro_labore_ultron_aprendizados_agentes', nome: 'Aprendizados da Central Ultron', descricao: 'O que os agentes aprenderam na operação.' },
  { tabela: 'pro_labore_notas', nome: 'Anotações do dono', descricao: 'Ideias e aprendizados anotados pelo dono.' },
  { tabela: 'cerebro_conhecimento_externo', nome: 'Referências externas', descricao: 'Autores e métodos de marketing, vendas, processo e gestão.' },
  { tabela: 'cerebro_pesquisa', nome: 'Pesquisa das lacunas', descricao: 'O que foi pesquisado a partir do que o ARIES não soube responder.' },
]
const DESC_AREA: Record<string, string> = {
  JORNADA: 'As 10 etapas, os motivos de perda e o destino de cada um.', METRICAS: 'O dicionário de métricas: definição, fórmula, fonte e responsável.',
  ATENDIMENTO: 'Os fluxos padrão de atendimento v1 e as regras que valem para todos.', CREDITO: 'Simulação de financiamento e pré-análise nos bancos.',
  METAS: 'As metas do funil por etapa.', DECISOES: 'O que foi decidido no Daily.', SOCIAL: 'As respostas rápidas do Social Media.',
}
const APROVAVEIS = new Set(['cerebro_conhecimento_externo', 'cerebro_pesquisa', 'cerebro_metodologia_use', 'cerebro_operacao', 'cerebro_cartas', 'cerebro_licoes'])
const AGUARDANDO = ['RECEBIDA', 'INVESTIGADA']
const APROVADOS = ['APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO']

export interface ItemConhecimento { id: string; enunciado: string; explicacao: string | null; explicacaoCortada: boolean; estado: string; tipo: string; autor: string | null; podeAprovar: boolean }
export interface GrupoConhecimento { chave: string; nome: string; descricao: string; operacao: boolean; total: number; aprovadas: number; aguardando: number; arquivadas: number; itens: ItemConhecimento[] }

const chaveDoGrupo = (a: { origemTabela: string; origemId: string }) =>
  a.origemTabela === 'cerebro_operacao' ? `operacao:${areaDaChave(a.origemId) ?? 'OUTRA'}` : `fonte:${a.origemTabela}`

/** Todo o conhecimento que a pessoa pode ver, agrupado: operação por área e as demais fontes. */
export async function lerConhecimento(usuarioId: string, papel: string, pessoa: string) {
  const linhas = await prisma.cerebroAfirmacao.findMany({
    where: { usuarioId },
    select: { id: true, origemTabela: true, origemId: true, enunciado: true, explicacao: true, estado: true, tipo: true, autor: true, visibilidade: true, papelAutor: true, pessoaAutor: true, criadoEm: true },
    orderBy: [{ criadoEm: 'asc' }, { origemId: 'asc' }],
  })
  const visiveis = linhas.filter(a => podeVerAfirmacao(papel, pessoa, a))
  const dono = papel === 'DONO'
  const grupos = new Map<string, GrupoConhecimento>()
  for (const area of AREAS_OPERACAO) grupos.set(`operacao:${area}`, { chave: `operacao:${area}`, nome: NOME_AREA_OPERACAO[area], descricao: DESC_AREA[area], operacao: true, total: 0, aprovadas: 0, aguardando: 0, arquivadas: 0, itens: [] })
  for (const g of GRUPOS_FONTE) grupos.set(`fonte:${g.tabela}`, { chave: `fonte:${g.tabela}`, nome: g.nome, descricao: g.descricao, operacao: false, total: 0, aprovadas: 0, aguardando: 0, arquivadas: 0, itens: [] })
  for (const a of visiveis) {
    const g = grupos.get(chaveDoGrupo(a))
    if (!g) continue
    g.total++
    if (a.estado === 'ARQUIVADA') g.arquivadas++ // listada também (sem botão), para o dono ver o que foi descartado
    if (APROVADOS.includes(a.estado)) g.aprovadas++
    if (AGUARDANDO.includes(a.estado)) g.aguardando++
    const exp = a.explicacao ?? null, corte = a.origemTabela === 'cerebro_cartas' ? 1600 : 600
    g.itens.push({
      id: a.id, enunciado: a.enunciado, explicacao: exp && exp.length > corte ? `${exp.slice(0, corte)}…` : exp, explicacaoCortada: !!exp && exp.length > corte,
      estado: a.estado, tipo: a.tipo, autor: a.autor, podeAprovar: dono && APROVAVEIS.has(a.origemTabela) && AGUARDANDO.includes(a.estado),
    })
  }
  const lista = [...grupos.values()].filter(g => g.total > 0)
  const soma = (k: 'total' | 'aprovadas' | 'aguardando' | 'arquivadas', op?: boolean) => lista.filter(g => op === undefined || g.operacao === op).reduce((n, g) => n + g[k], 0)
  return {
    total: soma('total'), aprovadas: soma('aprovadas'), aguardando: soma('aguardando'),
    operacao: { total: soma('total', true), aprovadas: soma('aprovadas', true), aguardando: soma('aguardando', true), areas: lista.filter(g => g.operacao).length },
    // O que ainda não está no cérebro, dito com todas as letras (nada inventado no lugar).
    faltando: [
      'Seções 1 a 8 da USE e a estrutura original do João (com João).',
      'Valores em reais (preços, médias de parcela, faturamento, custos): ficam nas telas, nunca no cérebro (P1).',
      'Números do mês (metas de vendas por pessoa, resultados): calculados na hora pelas telas e pelo estudo da metodologia, não copiados como ficha.',
      'Conversas com clientes, CPF e dados pessoais: nunca entram.',
    ],
    podeAprovar: dono,
    grupos: lista,
  }
}

/** O dono aprova de uma vez tudo o que espera aprovação num grupo (ficha por ficha, cada uma com a sua versão). */
export async function aprovarGrupo(usuarioId: string, papel: string, pessoa: string, chave: string) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono aprova conhecimento no Cérebro.')
  const [tipo, alvo] = chave.split(':')
  let where
  if (tipo === 'operacao' && (AREAS_OPERACAO as readonly string[]).includes(alvo)) where = { usuarioId, origemTabela: 'cerebro_operacao', origemId: { startsWith: `${alvo.toLowerCase()}-` } }
  else if (tipo === 'fonte' && APROVAVEIS.has(alvo) && alvo !== 'cerebro_operacao') where = { usuarioId, origemTabela: alvo }
  else throw new ErroCerebro(400, 'Grupo desconhecido ou que se aprova na origem.')
  const pendentes = await prisma.cerebroAfirmacao.findMany({ where: { ...where, estado: { in: AGUARDANDO } }, select: { id: true } })
  for (const p of pendentes) await decidirAfirmacao(usuarioId, papel, pessoa, p.id, 'APROVAR')
  return { grupo: chave, aprovadas: pendentes.length }
}
