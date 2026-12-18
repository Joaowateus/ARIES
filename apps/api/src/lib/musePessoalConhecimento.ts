// Base de conhecimento na ponte Muse pessoal (Doutrina v12): a mesma Central
// de Conhecimento das telas, lida pelo agente pessoal de cada pessoa —
// inclusive o Social Media, sem limitação dentro do papel social.
// Reusa buscar/topo/fichas da Central: o recorte é o do papel (papeis de cada
// fonte + regra fina `visiveis`), igual à tela. Anotações nunca vão à IA
// (incluirAnotacoes: false). CRM/vendas/financeiro/tráfego/WhatsApp comercial
// não aparecem para quem não os vê nas telas — para o SM, nem listam.
import { prisma } from './prisma'
import { TUDO, nivelAtende, type Permissoes } from './acessos'
import { leadWhereDe } from './escopoLead'
import { buscar } from './centralConhecimento/indice'
import { NOME_TIPO, type TipoDoc } from './centralConhecimento/fontes'
import { topo } from './centralConhecimento/saude'
import type { CtxCentral } from './centralConhecimento/contexto'
import { fichas, historicoDaFicha, hojeBrt, ler, mesCorrente, type Ficha } from './metricas'
import { formatar } from './pergunte'
import type { CtxPonte, ParamsPonte } from './musePessoalLeituras'

const TIPOS = Object.keys(NOME_TIPO) as TipoDoc[]

/** Papel da Central a partir do contexto da ponte (mesma regra do login). */
export function papelCentralDaPonte(ctx: Pick<CtxPonte, 'papel' | 'sdr' | 'funcao'>): CtxCentral['pessoa']['papel'] {
  if (ctx.papel === 'DONO') return 'DONO'
  if (ctx.papel === 'SOCIAL_MEDIA') return 'SOCIAL_MEDIA'
  if (ctx.funcao === 'GESTOR_TRAFEGO') return 'TRAFEGO'
  if (ctx.funcao === 'FINANCEIRO') return 'FINANCEIRO'
  if (ctx.papel === 'SUPERVISOR') return 'SUPERVISOR'
  return ctx.sdr ? 'SDR' : 'VENDEDOR'
}

/** Contexto da Central montado da chave pessoal (espelha contextoDoPedido). */
export function contextoCentralDaPonte(ctx: CtxPonte): CtxCentral {
  const papel = papelCentralDaPonte(ctx)
  const acessos: Permissoes = ctx.papel === 'DONO'
    ? TUDO
    : ctx.papel === 'SOCIAL_MEDIA'
      // SM não tem módulos da equipe: só o pseudo-módulo conhecimento, para a
      // regra fina das fontes (reuniões/financeiro/ocorrências seguem fechadas).
      ? { ...Object.fromEntries(Object.keys(TUDO).map(k => [k, 'NENHUM'])), conhecimento: 'VER' } as Permissoes
      : ctx.permissoes
  const ve = (m: string) => papel === 'DONO' || nivelAtende(acessos[m], 'VER')
  const pessoal = papel === 'VENDEDOR' || papel === 'SDR'
  const leads = ve('crm') || pessoal
    ? leadWhereDe({ usuarioId: ctx.usuarioId, papel: ctx.papel, sdr: ctx.sdr, vendedorId: ctx.vendedorId })
    : null
  return {
    pessoa: {
      usuarioId: ctx.usuarioId, papel,
      id: ctx.vendedorId ?? ctx.usuarioId, vendedorId: ctx.vendedorId, nome: '',
    },
    acessos, leads, pessoal, ve,
  }
}

const visivel = (f: Ficha, papel: string) => papel === 'DONO' || f.quemVe.includes(papel as Ficha['quemVe'][number])
const dtoFicha = (f: Ficha & { versao: number }) => ({
  chave: f.chave, nome: f.nome, definicao: f.definicao, formula: f.formula, fonte: f.fonte,
  unidade: f.unidade, janela: f.janela, responsavel: f.responsavel, sinonimos: f.sinonimos ?? [],
  versao: f.versao, naoDefinido: f.naoDefinido ?? null, retrato: !!f.retrato,
})

/** Topo da base: números da semana da pessoa + como consultar. */
export async function lerConhecimento(ctx: CtxPonte) {
  const central = contextoCentralDaPonte(ctx)
  const [cabecalho, lista] = await Promise.all([
    topo(central),
    fichas(ctx.usuarioId).then(fs => fs.filter(f => visivel(f, central.pessoa.papel))),
  ])
  return {
    ...cabecalho,
    base: 'Central de Conhecimento do ARIES: conhecimento comercial aprovado, dicionário de métricas/indicadores, pautas e posts sociais, estoque e demais fontes que o seu papel já vê nas telas, com a regra fina de cada fonte. Anotações nunca vão à IA.',
    comoConsultar: {
      busca: 'GET /pro-labore/muse-pessoal/conhecimento/busca?q=termo (opcional: tipos=VERBETE,INDICADOR,PAUTA,POST,REGISTRO)',
      indicadores: 'GET /pro-labore/muse-pessoal/conhecimento/indicadores e /conhecimento/indicadores/:chave (ficha + valor calculado na hora)',
      verbete: 'GET /pro-labore/muse-pessoal/conhecimento/verbete/:id/versoes (histórico do verbete ativo)',
    },
    indicadoresDisponiveis: lista.map(f => ({ chave: f.chave, nome: f.nome })),
  }
}

/** Busca na base (mesmo índice e recorte da tela; sem anotações para a IA). */
export async function lerConhecimentoBusca(ctx: CtxPonte, p: ParamsPonte, tiposBrutos?: string) {
  const central = contextoCentralDaPonte(ctx)
  const termo = (p.q ?? '').trim()
  if (termo.length < 2) return { grupos: [], total: 0, aviso: 'Informe q com pelo menos 2 caracteres.' }
  const tipos = String(tiposBrutos ?? '').split(',').filter((t): t is TipoDoc => (TIPOS as string[]).includes(t))
  const r = await buscar(central, termo, { tipos, incluirAnotacoes: false, limitePorTipo: Math.min(p.limite, 20) })
  await prisma.centralPesquisa.create({
    data: { usuarioId: ctx.usuarioId, pessoaId: central.pessoa.id, papel: central.pessoa.papel, termo, resultados: r.total },
  }).catch(() => undefined)
  return r
}

/** Fichas de indicadores que o papel vê (dicionário de métricas). */
export async function lerConhecimentoIndicadores(ctx: CtxPonte) {
  const central = contextoCentralDaPonte(ctx)
  const lista = (await fichas(ctx.usuarioId)).filter(f => visivel(f, central.pessoa.papel))
  return { fichas: lista.map(dtoFicha) }
}

/** Uma ficha com o valor calculado na hora, no escopo de quem pergunta. */
export async function lerConhecimentoIndicador(ctx: CtxPonte, chave: string) {
  const central = contextoCentralDaPonte(ctx)
  const f = (await fichas(ctx.usuarioId)).find(x => x.chave === chave)
  if (!f || !visivel(f, central.pessoa.papel)) return { erro: 'NAO_ENCONTRADO' }
  const agora = new Date()
  const periodo = f.retrato ? { inicio: hojeBrt(agora), fim: hojeBrt(agora) } : mesCorrente(agora)
  const vendedorId = central.pessoal ? central.pessoa.vendedorId ?? '__nenhum__' : null
  let valor: { valor: number | null; texto: string; anterior: string | null; variacao: number | null; faixa: string | null; periodo: typeof periodo; erro?: string } | null = null
  if (!f.naoDefinido) {
    try {
      const l = await ler(f.chave, { usuarioId: ctx.usuarioId, papel: central.pessoa.papel, vendedorId }, periodo, agora)
      valor = { valor: l.valor, texto: formatar(l.valor, f.unidade), anterior: l.anterior ? formatar(l.anterior.valor, f.unidade) : null, variacao: l.variacao, faixa: l.faixa, periodo }
    } catch (e) { valor = { valor: null, texto: 'sem dados', anterior: null, variacao: null, faixa: null, periodo, erro: e instanceof Error ? e.message : 'Falha no cálculo' } }
  }
  const versoes = await historicoDaFicha(ctx.usuarioId, f.chave)
  return {
    ficha: dtoFicha(f), valor, escopo: vendedorId ? 'você' : 'a loja',
    versoes: versoes.map(v => ({ versao: v.versao, situacao: v.situacao, justificativa: v.justificativa, aprovadoPor: v.aprovadoPor, aprovadoEm: v.aprovadoEm, criadoEm: v.criadoEm })),
  }
}

/** Histórico de versões de um verbete (ativo para todos; gestão vê qualquer um). */
export async function lerConhecimentoVerbeteVersoes(ctx: CtxPonte, id: string) {
  const central = contextoCentralDaPonte(ctx)
  const v = await prisma.assistenteConhecimento.findFirst({
    where: { id, usuarioId: ctx.usuarioId }, select: { id: true, status: true, titulo: true },
  })
  const gestao = central.pessoa.papel === 'DONO' || central.pessoa.papel === 'SUPERVISOR'
  if (!v || (!gestao && v.status !== 'ATIVO')) return { erro: 'NAO_ENCONTRADO' }
  const versoes = await prisma.assistenteConhecimentoVersao.findMany({ where: { conhecimentoId: v.id }, orderBy: { versao: 'desc' } })
  return { verbete: { id: v.id, titulo: v.titulo, status: v.status }, versoes }
}
