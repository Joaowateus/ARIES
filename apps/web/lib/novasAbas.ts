// Novas abas (23/12/2026, protótipo aprovado pelo João): reagrupamento puro da
// navegação em 8 abas — Hoje, Oferta, Demanda, CRM, Comercial, Cérebro (centro
// da esfera), Equipe e Operação. Dinheiro fora (adiado pelo João).
//
// Regras deste PR (mínimo, sem merge/ligar produção):
// - Nenhuma rota muda de endereço, nenhuma tela é apagada, nenhum conteúdo novo.
// - `ABAS` continua a fonte de chave/href/papeis/modulo/lente: aqui só muda o
//   grupo de cada aba. Permissão por item não alarga (teste de snapshot).
// - Tela que "sai" sai do menu/órbita como item próprio e vira ramificação
//   (sub) da aba dona — continua alcançável em 2 cliques e na busca.
// - Financeiro fica fora do menu novo (Dinheiro adiado), rota mantida e busca
//   mantida para quem já tem acesso.
// - Sem redirect neste PR (nem temporário): link antigo abre a mesma tela.
// - A chave é por usuário, no servidor (telasApi/piloto), padrão desligada.
//   Não existe NEXT_PUBLIC_NOVAS_ABAS nem ?abas= como liberação.
// - Selo só de fonte única declarada (barraLateral: follows, ligações,
//   disparo aguardando aprovação, reuniões); número divergente não vira nó
//   nem selo aqui — nenhum agregado do mapeamento é hardcoded.
import { ABAS, abaDaRota, abaPorChave, type AbaAries } from './abasAries'
import type { PapelHoje } from './proLaboreApi'

export const GRUPOS_NOVOS = ['Hoje', 'Oferta', 'Demanda', 'CRM', 'Comercial', 'Cérebro', 'Equipe', 'Operação'] as const
export type GrupoNovo = (typeof GRUPOS_NOVOS)[number]

export type EstadoDestino = 'fica' | 'funde' | 'sai-do-menu' | 'fora-do-menu' | 'espaco-proprio'

export interface DestinoTela {
  /** Chave da aba em ABAS, ou chave própria para tela sem aba (subpágina). */
  chave: string
  nome: string
  href: string
  /** Grupo novo dono; null só para fora-do-menu/espaco-proprio. */
  grupo: GrupoNovo | null
  estado: EstadoDestino
  /** href do item do menu sob o qual vira ramificação (sai-do-menu). */
  subDe?: string
  /** Tela sem aba em ABAS: regra que o menu antigo (NAV_GROUPS) já aplicava. */
  moduloExtra?: string
  donoOnlyExtra?: boolean
  nota: string
}

// Mapa completo: as 33 abas de ABAS + as telas sem aba própria que o menu e a
// visão geral já expõem (Agenda, Ligações, Indicadores, Base de conhecimento,
// Acessos e permissões) = as 38 telas mapeadas em 23/12, mais o espaço
// próprio do Social Media e o Dashboard antigo, declarados para não sumirem.
export const DESTINO: DestinoTela[] = [
  // Hoje — vista de entrada, sem agente próprio
  { chave: 'hoje', nome: 'Início (Meu dia)', href: '/pro-labore/hoje', grupo: 'Hoje', estado: 'fica', nota: 'Meu dia continua sendo a entrada' },
  { chave: 'painel', nome: 'Painel', href: '/pro-labore/hoje?sub=painel', grupo: 'Hoje', estado: 'funde', nota: 'Produção detalhada dentro de Hoje; item mantido neste PR, sem redirect' },
  { chave: 'atividades', nome: 'Atividades', href: '/pro-labore/atividades', grupo: 'Hoje', estado: 'sai-do-menu', subDe: '/pro-labore/hoje', nota: 'Fila única do dia: ramificação de Hoje, rota mantida' },
  { chave: 'agenda', nome: 'Agenda', href: '/pro-labore/agenda', grupo: 'Hoje', estado: 'sai-do-menu', subDe: '/pro-labore/hoje', moduloExtra: 'agenda', nota: 'Agenda vira item da fila, sem tela própria no menu' },
  // Oferta — Estoque + Produtos fundem
  { chave: 'vitrine', nome: 'Vitrine', href: '/pro-labore/whatsapp?aba=estoque', grupo: 'Oferta', estado: 'funde', nota: 'Vitrine e unidade moram na Oferta' },
  { chave: 'estoque-demanda', nome: 'Estoque e demanda', href: '/pro-labore/aba/estoque-demanda', grupo: 'Oferta', estado: 'sai-do-menu', subDe: '/pro-labore/whatsapp?aba=estoque', nota: 'Tela-ponte sai do menu; ramificação da Vitrine até virar função' },
  // Demanda — Tráfego + Social + Disparo + Origem + Reativação
  { chave: 'trafego', nome: 'Tráfego', href: '/pro-labore/trafego', grupo: 'Demanda', estado: 'funde', nota: 'Tráfego pago dentro de Demanda' },
  { chave: 'social-media', nome: 'Social Media', href: '/pro-labore/social-media', grupo: 'Demanda', estado: 'funde', nota: 'Social e criativos; espaço próprio do papel SOCIAL_MEDIA mantido (ver sm)' },
  { chave: 'disparo', nome: 'Disparo', href: '/pro-labore/disparo', grupo: 'Demanda', estado: 'funde', nota: 'Disparo nos dois funis' },
  { chave: 'origem-vendas', nome: 'Origem das vendas', href: '/pro-labore/aba/origem-vendas', grupo: 'Demanda', estado: 'funde', nota: 'Casa única da origem' },
  { chave: 'indicadores', nome: 'Indicadores', href: '/pro-labore/indicadores', grupo: 'Demanda', estado: 'sai-do-menu', subDe: '/pro-labore/aba/origem-vendas', moduloExtra: 'indicadores', donoOnlyExtra: true, nota: 'Ramificação da Origem, como já é hoje' },
  { chave: 'reativacao', nome: 'Reativação', href: '/pro-labore/reativacao', grupo: 'Demanda', estado: 'funde', nota: 'Reativação com trilho dentro de Demanda' },
  // CRM — Funil, Crédito, Pós-venda
  { chave: 'crm', nome: 'Funil', href: '/pro-labore/leads', grupo: 'CRM', estado: 'fica', nota: 'Funil continua' },
  { chave: 'credito', nome: 'Crédito', href: '/pro-labore/credito', grupo: 'CRM', estado: 'fica', nota: 'Crédito ligado à etapa, dentro do CRM' },
  { chave: 'pos-venda', nome: 'Pós-venda', href: '/pro-labore/aba/pos-venda', grupo: 'CRM', estado: 'funde', nota: 'Pós-venda na fila do CRM' },
  // Comercial — Conversas, Fluxos, Ligações, Vendas, Metas (Financeiro fora)
  { chave: 'conversas', nome: 'Conversas', href: '/pro-labore/whatsapp', grupo: 'Comercial', estado: 'funde', nota: 'Atendimento mora no Comercial' },
  { chave: 'ligacoes', nome: 'Ligações', href: '/pro-labore/ligacoes', grupo: 'Comercial', estado: 'funde', subDe: '/pro-labore/whatsapp', moduloExtra: 'crm', nota: 'Ramificação das Conversas; rota mantida' },
  { chave: 'fluxos-padrao', nome: 'Fluxos padrão', href: '/pro-labore/whatsapp?aba=fluxos', grupo: 'Comercial', estado: 'funde', nota: 'Fluxos do atendimento (fonte do Cérebro)' },
  { chave: 'vendas-pagamentos', nome: 'Vendas e pagamentos', href: '/pro-labore/vendas', grupo: 'Comercial', estado: 'fica', nota: 'Vendas continua no Comercial' },
  { chave: 'metas-premissas', nome: 'Metas e premissas', href: '/pro-labore/aba/metas-premissas', grupo: 'Comercial', estado: 'funde', nota: 'Casa única de edição das metas' },
  { chave: 'plano-crescimento', nome: 'Plano de Crescimento', href: '/pro-labore/plano-crescimento', grupo: 'Comercial', estado: 'sai-do-menu', subDe: '/pro-labore/aba/metas-premissas', nota: 'Ramificação das Metas até virar cenário com funil real' },
  { chave: 'financeiro', nome: 'Financeiro', href: '/pro-labore/financeiro', grupo: null, estado: 'fora-do-menu', nota: 'Dinheiro adiado pelo João: fora do menu novo, rota e busca mantidas, sem mexer em margem' },
  // Cérebro — centro da esfera; Inteligência + Treino + consolidação
  { chave: 'pergunte', nome: 'Pergunte ao ARIES', href: '/pro-labore/pergunte', grupo: 'Cérebro', estado: 'fica', nota: 'Porta única do Cérebro; a esfera é o clique do centro' },
  { chave: 'central-ultron', nome: 'Central Ultron', href: '/pro-labore/central-ultron', grupo: 'Cérebro', estado: 'funde', nota: 'Agentes e diretivas no Cérebro' },
  { chave: 'recomendacoes', nome: 'Recomendações', href: '/pro-labore/recomendacoes', grupo: 'Cérebro', estado: 'funde', nota: 'Fila única de melhorias' },
  { chave: 'central-conhecimento', nome: 'Central de Conhecimento', href: '/pro-labore/aba/central-conhecimento', grupo: 'Cérebro', estado: 'funde', nota: 'Conhecimento e indicadores' },
  { chave: 'desenvolvimento', nome: 'Desenvolvimento', href: '/pro-labore/copiloto', grupo: 'Cérebro', estado: 'funde', nota: 'Treino no Cérebro; leitura de produção fica em Equipe' },
  { chave: 'relatorios', nome: 'Relatórios', href: '/pro-labore/assistente', grupo: 'Cérebro', estado: 'sai-do-menu', subDe: '/pro-labore/pergunte', nota: 'Relatórios sai como área; cada departamento é dono do seu indicador e o Cérebro consolida' },
  { chave: 'playbook', nome: 'Playbook', href: '/pro-labore/aba/playbook', grupo: 'Cérebro', estado: 'sai-do-menu', subDe: '/pro-labore/aba/central-conhecimento', nota: 'Tela-ponte sai do menu; ramificação do Conhecimento até o Playbook vivo' },
  { chave: 'anotacoes', nome: 'Anotações', href: '/pro-labore/anotacoes', grupo: 'Cérebro', estado: 'sai-do-menu', subDe: '/pro-labore/aba/central-conhecimento', nota: 'Captura rápida: ramificação do Conhecimento, rota mantida' },
  { chave: 'base-conhecimento', nome: 'Base de conhecimento', href: '/pro-labore/aba/base-conhecimento', grupo: 'Cérebro', estado: 'sai-do-menu', subDe: '/pro-labore/aba/central-conhecimento', nota: 'Endereço antigo da Central, ramificação dela' },
  // Equipe — pessoas, ocorrências, reuniões
  { chave: 'equipe', nome: 'Equipe', href: '/pro-labore/vendedores', grupo: 'Equipe', estado: 'fica', nota: 'Pessoas e capacidade' },
  { chave: 'ocorrencias', nome: 'Ocorrências', href: '/pro-labore/ocorrencias', grupo: 'Equipe', estado: 'fica', nota: 'Ocorrências dentro de Equipe' },
  { chave: 'reunioes', nome: 'Reuniões', href: '/pro-labore/reunioes', grupo: 'Equipe', estado: 'fica', nota: 'Casa única das reuniões' },
  // Operação — Sistema + rotina/auditoria
  { chave: 'meu-aries', nome: 'Meu ARIES', href: '/pro-labore/meu-aries', grupo: 'Operação', estado: 'funde', nota: 'Chaves, acessos e ajustes do agente de cada um' },
  { chave: 'configuracoes', nome: 'Configurações', href: '/pro-labore/configuracoes', grupo: 'Operação', estado: 'funde', nota: 'Ajustes, métricas, WhatsApp e segurança' },
  { chave: 'rotina-auditoria', nome: 'Rotina e auditoria', href: '/pro-labore/dados', grupo: 'Operação', estado: 'funde', nota: 'Qualidade de dados e auditoria' },
  { chave: 'equipe-acessos', nome: 'Acessos e permissões', href: '/pro-labore/equipe/acessos', grupo: 'Operação', estado: 'funde', subDe: '/pro-labore/configuracoes', donoOnlyExtra: true, nota: 'Ramificação das Configurações, como já é hoje' },
  // Declarados fora das 8 abas (não somem, não vazam para o menu novo)
  { chave: 'sm', nome: 'Social Media (espaço do papel)', href: '/pro-labore/sm', grupo: null, estado: 'espaco-proprio', nota: 'Decisão registrada: SOCIAL_MEDIA mantém espaço próprio; novas abas não se aplicam ao papel e nada vaza para o menu dele' },
  { chave: 'dashboard-antigo', nome: 'Dashboard (menu atual)', href: '/pro-labore', grupo: null, estado: 'fora-do-menu', nota: 'Entrada do menu atual; na versão nova já redireciona para o Pergunte (comportamento existente)' },
]

const destinoPorChave = new Map(DESTINO.map(d => [d.chave, d]))
export const destinoDaAba = (chave: string) => destinoPorChave.get(chave) ?? null

/** Ordem dos itens dentro de cada grupo novo (primeiro item por papel é o primeiro visível desta lista). */
const ORDEM: Record<GrupoNovo, string[]> = {
  Hoje: ['hoje', 'painel'],
  Oferta: ['vitrine'],
  Demanda: ['trafego', 'social-media', 'disparo', 'origem-vendas', 'reativacao'],
  CRM: ['crm', 'credito', 'pos-venda'],
  Comercial: ['conversas', 'fluxos-padrao', 'vendas-pagamentos', 'metas-premissas'],
  Cérebro: ['pergunte', 'central-ultron', 'recomendacoes', 'central-conhecimento', 'desenvolvimento'],
  Equipe: ['equipe', 'ocorrencias', 'reunioes'],
  Operação: ['meu-aries', 'configuracoes', 'rotina-auditoria'],
}

/** Ícone de cada aba (fonte única; o teste falha se alguma aba cair no fallback). */
export const ICONE_ABA: Record<string, string> = {
  hoje: 'home', painel: 'chart', pergunte: 'spark', 'central-ultron': 'spark', recomendacoes: 'flag',
  crm: 'kanban', conversas: 'chat', 'fluxos-padrao': 'file', credito: 'shield', atividades: 'calendar',
  reativacao: 'refresh', 'estoque-demanda': 'cart', 'pos-venda': 'file', trafego: 'funnel',
  'social-media': 'at', disparo: 'chat', 'origem-vendas': 'chart', vitrine: 'cart', equipe: 'users',
  desenvolvimento: 'compass', 'rotina-auditoria': 'shield', ocorrencias: 'flag', reunioes: 'mic',
  'vendas-pagamentos': 'cart', financeiro: 'wallet', 'metas-premissas': 'chart',
  'plano-crescimento': 'chart', relatorios: 'file', playbook: 'notebook',
  'central-conhecimento': 'notebook', anotacoes: 'notebook', 'meu-aries': 'spark', configuracoes: 'gear',
  agenda: 'calendar', ligacoes: 'phone', indicadores: 'chart', 'base-conhecimento': 'notebook', 'equipe-acessos': 'shield',
}

export interface AreaNova {
  chave: string; nome: string; grupo: GrupoNovo; href: string; rota: string
  cor: string; pergunta: string; icone: string; centro?: boolean
}

// As 8 áreas: Cérebro no centro (esfera clicável), 7 em órbita. Cores herdadas
// das áreas atuais (Inteligência→Cérebro, Início→Hoje, Tráfego→Demanda,
// Produtos→Oferta, Sistema→Operação); CRM, Comercial e Equipe mantêm a sua.
export const AREAS_NOVAS: AreaNova[] = [
  { chave: 'hoje', nome: 'Hoje', grupo: 'Hoje', href: '/pro-labore/hoje', rota: 'O que precisa de você agora', cor: '#5b8def', pergunta: 'Por onde eu começo hoje?', icone: 'inicio' },
  { chave: 'oferta', nome: 'Oferta', grupo: 'Oferta', href: '/pro-labore/whatsapp?aba=estoque', rota: 'Vitrine e unidade', cor: '#a78bfa', pergunta: 'Quais motos estão há mais tempo no estoque?', icone: 'produtos' },
  { chave: 'demanda', nome: 'Demanda', grupo: 'Demanda', href: '/pro-labore/trafego', rota: 'Tráfego, social, disparo e origem', cor: '#e86fb5', pergunta: 'Como estão as campanhas esta semana?', icone: 'trafego' },
  { chave: 'crm', nome: 'CRM', grupo: 'CRM', href: '/pro-labore/leads', rota: 'Leads e negociações', cor: '#f0605d', pergunta: 'Quais leads quentes estão parados há mais de 3 dias?', icone: 'crm' },
  { chave: 'comercial', nome: 'Comercial', grupo: 'Comercial', href: '/pro-labore/whatsapp', rota: 'Conversas virando proposta', cor: '#3ecf8e', pergunta: 'Como está a previsão de fechamento do mês?', icone: 'comercial' },
  { chave: 'cerebro', nome: 'Cérebro', grupo: 'Cérebro', href: '/pro-labore/pergunte', rota: 'Pergunte, conhecimento e aprendizado', cor: '#ff9a4d', pergunta: 'O que o ARIES recomenda que eu faça hoje?', icone: 'inteligencia', centro: true },
  { chave: 'equipe', nome: 'Equipe', grupo: 'Equipe', href: '/pro-labore/vendedores', rota: 'Pessoas e capacidade', cor: '#38bdf8', pergunta: 'Como está a equipe em relação à meta do mês?', icone: 'equipe' },
  { chave: 'operacao', nome: 'Operação', grupo: 'Operação', href: '/pro-labore/meu-aries', rota: 'Ajustes, acessos e saúde', cor: '#9aa4b2', pergunta: 'Como eu ajusto o meu ARIES e o sistema?', icone: 'engrenagem' },
]
export const areaNova = (chave: string) => AREAS_NOVAS.find(a => a.chave === chave) ?? null

/** Compatibilidade do ?area= antigo da visão geral com as áreas novas. */
const AREA_ANTIGA_PARA_NOVA: Record<string, string> = {
  inteligencia: 'cerebro', inicio: 'hoje', crm: 'crm', trafego: 'demanda',
  comercial: 'comercial', estoque: 'oferta', produtos: 'oferta', equipe: 'equipe',
  relatorios: 'cerebro', sistema: 'operacao',
}
export const areaCompativel = (area: string | null, novas: boolean): string | null =>
  !area ? null : novas ? (AREA_ANTIGA_PARA_NOVA[area] ?? (areaNova(area) ? area : null)) : area

/** Grupo exibido da aba: o novo quando a chave da pessoa está ligada, o atual caso contrário. */
export const grupoDaAba = (aba: AbaAries, novas: boolean): string => {
  if (!novas) return aba.grupo
  const d = destinoDaAba(aba.chave)
  // Financeiro (Dinheiro adiado): sem grupo novo — quem chama mostra o rótulo
  // honesto de fora-do-menu (rotuloBreadcrumb), nunca uma área inventada.
  return d ? (d.grupo ?? '') : aba.grupo
}

/** Abas que viram item do menu/ramificação principal no reagrupamento (ordem declarada). */
export function abasDoMenuNovo(): Array<{ grupo: GrupoNovo; abas: AbaAries[] }> {
  return GRUPOS_NOVOS.map(grupo => ({
    grupo,
    abas: ORDEM[grupo].map(chave => abaPorChave(chave)).filter((a): a is AbaAries => !!a),
  }))
}

/** Ramificações (subs) de um item no reagrupamento: telas que saíram do menu, sob a aba dona. */
export function subsDoMenuNovo(href: string): Array<{ href: string; nome: string; chave: string }> {
  return DESTINO.filter(d => d.subDe === href && d.estado !== 'fora-do-menu')
    .map(d => ({ href: d.href, nome: d.nome, chave: d.chave }))
}

/** Telas fora do menu novo que a busca continua achando (quem já tem acesso). */
export const foraDoMenuNovo = () => DESTINO.filter(d => d.estado === 'fora-do-menu' && d.chave !== 'dashboard-antigo')

/**
 * Quem vê a aba no menu (mesma regra do layout, extraída para teste de matriz
 * papel × chave). Não alarga nada: papeis e modulo são os de ABAS, intactos.
 * SOCIAL_MEDIA não entra aqui: o espaço próprio dele é tratado no layout.
 */
export function visivelPara(aba: AbaAries, papel: PapelHoje | null, acessos: Record<string, string> | null, isDono: boolean): boolean {
  if (isDono) return true
  if (aba.papeis && (!papel || !aba.papeis.includes(papel))) return false
  if (aba.modulo && acessos) return (acessos[aba.modulo] ?? 'NENHUM') !== 'NENHUM'
  return true
}

/**
 * Aba da página aberta, incluindo os links profundos com query já existentes.
 * Desligada é neutra: ?aba=fluxos continua caindo em Conversas (título e ficha
 * de hoje); só com as novas abas ligadas ele acende Fluxos padrão. Painel e
 * Vitrine já eram reconhecidos antes deste PR e valem nos dois estados.
 */
export function abaDaRotaComQuery(pathname: string, sub: string | null, abaQuery: string | null, novas = false): AbaAries | null {
  if (pathname === '/pro-labore/hoje' && sub === 'painel') return abaPorChave('painel')
  if (pathname === '/pro-labore/whatsapp' && abaQuery === 'estoque') return abaPorChave('vitrine')
  if (novas && pathname === '/pro-labore/whatsapp' && abaQuery === 'fluxos') return abaPorChave('fluxos-padrao')
  return abaDaRota(pathname)
}

/** Telas sem aba própria: destino pela rota (breadcrumb/título/faixa nas novas abas). */
const EXTRA_POR_ROTA: Record<string, string> = {
  '/pro-labore/agenda': 'agenda',
  '/pro-labore/ligacoes': 'ligacoes',
  '/pro-labore/indicadores': 'indicadores',
  '/pro-labore/aba/base-conhecimento': 'base-conhecimento',
  '/pro-labore/equipe/acessos': 'equipe-acessos',
}
export function destinoDaRotaExtra(pathname: string): DestinoTela | null {
  const chave = EXTRA_POR_ROTA[pathname]
  return chave ? destinoDaAba(chave) : null
}

/**
 * Rótulo do breadcrumb: nas novas abas, Ligações é Comercial (não Hoje, que é
 * o grupo da aba Atividades que a rota herdava) e Financeiro se declara fora
 * do menu novo, sem fingir uma área Dinheiro. Desligada, o grupo de hoje.
 */
export function rotuloBreadcrumb(pathname: string, aba: AbaAries | null, novas: boolean): string | null {
  if (!novas) return aba?.grupo ?? null
  const extra = destinoDaRotaExtra(pathname)
  if (extra?.grupo) return extra.grupo
  if (aba?.chave === 'financeiro') return 'Financeiro (fora do menu novo)'
  return aba ? grupoDaAba(aba, true) || null : null
}

/** Contagem declarada: 38 mapeadas = 37 nas áreas + Financeiro fora (busca). */
export function contagemTelas() {
  const nasAreas = telasAlcancaveis().length - foraDoMenuNovo().length
  return {
    destinoTotal: DESTINO.length, // 40: as 38 + espaço do SM + Dashboard antigo
    mapeadas: telasAlcancaveis().length, // 38
    nasAreas, // 37: o que a visão geral conta
    foraDoMenu: foraDoMenuNovo().length, // 1: Financeiro, só pela busca
  }
}

/**
 * Selo de fonte única (barraLateral via menu): soma os itens e, só com as
 * novas abas ligadas, as ramificações. Desligada, a órbita soma exatamente o
 * que o cabeçalho do menu soma — sem divergência e sem 99+ (número exato).
 */
export function somaPendentes(itens: Array<{ pendentes: number; subs?: Array<{ pendentes: number }> }>, novas: boolean): number {
  return itens.reduce((t, i) => t + i.pendentes + (novas ? (i.subs ?? []).reduce((x, sp) => x + sp.pendentes, 0) : 0), 0)
}

/** Todas as telas alcançáveis no reagrupamento: item, ramificação ou busca. */
export function telasAlcancaveis(): string[] {
  const hrefs = new Set<string>()
  for (const { abas } of abasDoMenuNovo()) for (const a of abas) {
    hrefs.add(a.href)
    for (const s of subsDoMenuNovo(a.href)) hrefs.add(s.href)
  }
  for (const d of foraDoMenuNovo()) hrefs.add(d.href)
  return [...hrefs]
}

/**
 * Quem vê a tela do mapa: aba de ABAS usa papeis/modulo intactos; tela sem aba
 * usa a regra que o menu antigo já aplicava (moduloExtra/donoOnlyExtra, a
 * mesma leitura de podeVerItem do layout). Nada alarga permissão de página.
 */
export function visivelDestino(d: DestinoTela, papel: PapelHoje | null, acessos: Record<string, string> | null, isDono: boolean): boolean {
  const aba = abaPorChave(d.chave)
  if (aba) return visivelPara(aba, papel, acessos, isDono)
  if (isDono) return true
  if (acessos) return d.moduloExtra ? (acessos[d.moduloExtra] ?? 'NENHUM') !== 'NENHUM' : !d.donoOnlyExtra
  return !d.donoOnlyExtra
}

export interface SubMenuNovo { chave: string; nome: string; href: string; icone: string }
export interface ItemMenuNovo {
  chave: string; nome: string; href: string; icone: string; modulo?: string
  /** Sub cujo pai não é visível para esta pessoa: vira item do grupo dono. */
  promovido: boolean
  subs: SubMenuNovo[]
}
export interface GrupoMenuNovo { grupo: GrupoNovo; itens: ItemMenuNovo[] }

/**
 * Menu das novas abas para uma pessoa (papel × módulos), já resolvido: item
 * principal visível carrega as ramificações visíveis; ramificação visível com
 * pai invisível é PROMOVIDA a item do grupo dono — nenhuma tela some por
 * causa do pai (Estoque e demanda sem módulo assistente, Ligações sem
 * Conversas). Menu lateral/gaveta, faixa de irmãs, visão geral e busca leem
 * daqui: o mesmo mapa em todo lugar.
 */
/**
 * Repaginada onda 1 (23/12/2026, aprovada pelo João; crítico automático com
 * ajustes): chaves que somem do menu/ramificações com a chave da pessoa
 * ligada — rota, busca e permissão intactos, nada apagado. Onda 2
 * (23/12/2026, aprovada pelo João; crítico com portões): Central Ultron entra
 * porque o bastidor é clicável e provado no código — atalhos em Meu ARIES
 * (Operação, 2 cliques) + busca Ctrl+K, que injeta toda chave escondida.
 * Meu ARIES, Metas e Premissas e Reuniões seguem no menu: sem bastidor de
 * 2 cliques provado (Metas ainda promove o Plano ao esconder; Reuniões tem
 * selo ao vivo sem atalho alternativo).
 */
export const ESCONDIDAS_REPAGINADA = new Set([
  'estoque-demanda', 'origem-vendas', 'indicadores', 'credito', 'pos-venda',
  'fluxos-padrao', 'ligacoes', 'desenvolvimento', 'playbook', 'anotacoes',
  'base-conhecimento', 'central-ultron',
])

export function menuNovoVisivel(papel: PapelHoje | null, acessos: Record<string, string> | null, isDono: boolean, repaginada = false): GrupoMenuNovo[] {
  const escondida = (chave: string) => repaginada && ESCONDIDAS_REPAGINADA.has(chave)
  return GRUPOS_NOVOS.map(grupo => {
    const itens: ItemMenuNovo[] = ORDEM[grupo]
      .map(chave => abaPorChave(chave))
      .filter((a): a is AbaAries => !!a && !escondida(a.chave) && visivelPara(a, papel, acessos, isDono))
      .map(a => ({ chave: a.chave, nome: a.nome, href: a.href, icone: ICONE_ABA[a.chave] ?? 'home', modulo: a.modulo, promovido: false, subs: [] }))
    for (const d of DESTINO) {
      if (d.grupo !== grupo || !d.subDe || d.estado === 'fora-do-menu') continue
      if (escondida(d.chave)) continue // repaginada: nem ramificação, nem promoção ressuscita
      if (!visivelDestino(d, papel, acessos, isDono)) continue
      const sub: SubMenuNovo = { chave: d.chave, nome: d.nome, href: d.href, icone: ICONE_ABA[d.chave] ?? 'file' }
      const pai = itens.find(i => i.href === d.subDe)
      if (pai) pai.subs.push(sub)
      else itens.push({ chave: d.chave, nome: d.nome, href: d.href, icone: sub.icone, modulo: abaPorChave(d.chave)?.modulo ?? d.moduloExtra, promovido: true, subs: [] })
    }
    return { grupo, itens }
  }).filter(g => g.itens.length > 0)
}

/** Alcance das novas abas: itens + ramificações/promovidos + Financeiro pela busca. */
export function alcanceNovo(papel: PapelHoje | null, acessos: Record<string, string> | null, isDono: boolean): Set<string> {
  const chaves = new Set<string>()
  for (const g of menuNovoVisivel(papel, acessos, isDono)) for (const i of g.itens) {
    chaves.add(i.chave)
    for (const sp of i.subs) chaves.add(sp.chave)
  }
  for (const d of foraDoMenuNovo()) if (visivelDestino(d, papel, acessos, isDono)) chaves.add(d.chave)
  return chaves
}

/**
 * Alcance de hoje (versão nova, chave desligada), só para a comparação
 * antigo × novo do teste: toda aba de ABAS é item do seu grupo antigo e as
 * telas sem aba entram pelas subpáginas já existentes (SUBPAGINAS do layout),
 * sob o pai antigo visível.
 */
const SUBPAGINA_ANTIGA: Record<string, string> = {
  agenda: 'atividades', ligacoes: 'atividades', indicadores: 'origem-vendas',
  'base-conhecimento': 'central-conhecimento', 'equipe-acessos': 'configuracoes',
}
export function alcanceAntigo(papel: PapelHoje | null, acessos: Record<string, string> | null, isDono: boolean): Set<string> {
  const chaves = new Set<string>()
  for (const a of ABAS) if (visivelPara(a, papel, acessos, isDono)) chaves.add(a.chave)
  for (const [chave, paiChave] of Object.entries(SUBPAGINA_ANTIGA)) {
    const d = destinoDaAba(chave)
    const pai = abaPorChave(paiChave)
    if (d && pai && chaves.has(paiChave) && visivelDestino(d, papel, acessos, isDono)) chaves.add(chave)
  }
  return chaves
}

export { ABAS }
