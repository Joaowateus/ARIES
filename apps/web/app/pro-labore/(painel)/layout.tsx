'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'
import { disparoApi, proLaboreApi } from '@/lib/proLaboreApi'
import { PLThemeToggle } from '@/lib/proLaboreTheme'
import { AriesBrandMark } from '../AriesBrandMark'
import { NavIcon, NavIconName } from '../icons'
import { Ico, MODULOS, MODULOS_NOVOS, NavAbasContext, NavModulosContext, NovasAbasContext, ParaHojeContext, RepaginadaContext, SinalAbrindo, moduloDoGrupo } from './_padrao/Navegacao'
import { PaisagemNoite } from './hoje/PaisagemNoite'
import { AvisoBanco } from './_banco/AvisoBanco'
import { PaletaComandos } from './_comando/PaletaComandos'
import { AvisoLigacao } from './_ligacoes/AvisoLigacao'
import type { LigacaoAgora } from '@/lib/proLaboreApi'
import { telasApi, type PapelHoje, type VersaoTelas } from '@/lib/proLaboreApi'
import { ABAS, GRUPOS, abaDaRota, type AbaAries } from '@/lib/abasAries'
import { AREAS_NOVAS, DESTINO, ESCONDIDAS_REPAGINADA, ICONE_ABA, abaDaRotaComQuery, destinoDaRotaExtra, foraDoMenuNovo, grupoDaAba, menuNovoVisivel, rotuloBreadcrumb, somaPendentes, visivelDestino, visivelPara } from '@/lib/novasAbas'
import { TelaPadrao, TelasContext } from './_padrao/Padrao'
import { AtalhoAries } from './_padrao/PergunteChat'
import { useSegundoCerebro } from './_padrao/SegundoCerebro'
import { AriesUi } from './_ui/ui'

// `modulo`: chave do módulo nos acessos da equipe (lib/acessos.ts da API).
// paraEquipe: aparece para toda a equipe mesmo sem o módulo (a página mostra a versão pessoal).
// gestao: só dono e supervisor (a página é da gestão, mesmo com o módulo liberado).
interface NavPagina { href: string; label: string; modulo?: string; donoOnly?: boolean; hideFromVendedor?: boolean; paraEquipe?: boolean; gestao?: boolean }
// Item do menu: uma página só ou várias páginas juntas, que viram abas no topo da tela.
interface NavItem extends NavPagina { icon: NavIconName; abas?: NavPagina[]; chave?: string; subsNav?: Array<{ href: string; label: string; chave: string }> }
interface NavGroup { label: string | null; items: NavItem[] }

// Menu enxuto (fase 6): o que é do mesmo trabalho fica num item só, com abas
// no topo — CRM (Funil e Perdidos), Meu dia (Agenda e Ligações), Análise
// (Central de Inteligência, Plano de Crescimento e Indicadores) e Equipe
// (Vendedores, Acessos e Ocorrências). Os endereços antigos continuam valendo.
const NAV_GROUPS: NavGroup[] = [
  { label: null, items: [
    { href: '/pro-labore', label: 'Dashboard', icon: 'home', modulo: 'painel' },
  ] },
  { label: 'Vendas', items: [
    { href: '/pro-labore/leads', label: 'CRM', icon: 'kanban', modulo: 'crm', abas: [
      { href: '/pro-labore/leads', label: 'Funil', modulo: 'crm' },
      { href: '/pro-labore/credito', label: 'Crédito', modulo: 'crm' },
      { href: '/pro-labore/reativacao', label: 'Perdidos (Reativação)', modulo: 'crm' },
    ] },
    // Agenda do dia e os lembretes de ligação (avulsos e cadências), lado a lado.
    { href: '/pro-labore/agenda', label: 'Meu dia', icon: 'calendar', abas: [
      { href: '/pro-labore/agenda', label: 'Agenda', modulo: 'agenda' },
      { href: '/pro-labore/ligacoes', label: 'Ligações', modulo: 'crm' },
    ] },
    // Cada vendedor tem o próprio assistente, ligado ao próprio número (escopo no backend).
    { href: '/pro-labore/whatsapp', label: 'WhatsApp', icon: 'chat', modulo: 'assistente' },
    // Cada pessoa tem o próprio copiloto (o escopo é feito no backend); o dono vê o da equipe.
    { href: '/pro-labore/copiloto', label: 'ARIES', icon: 'spark', modulo: 'copiloto' },
    // Central Ultron: diretivas do centro para a equipe; cada um vê as suas (gestão vê todas).
    { href: '/pro-labore/central-ultron', label: 'Central Ultron', icon: 'spark', paraEquipe: true },
  ] },
  { label: 'Gestão', items: [
    { href: '/pro-labore/vendas', label: 'Vendas', icon: 'cart', modulo: 'vendas', donoOnly: true },
    // Salários, investimentos, custos e outros gastos, com recibo.
    { href: '/pro-labore/financeiro', label: 'Financeiro', icon: 'wallet', modulo: 'financeiro', donoOnly: true },
    { href: '/pro-labore/assistente', label: 'Análise', icon: 'compass', abas: [
      { href: '/pro-labore/assistente', label: 'Relatórios', modulo: 'assistente', gestao: true },
      // PDF 03: Recomendações do ARIES (dono e supervisor).
      { href: '/pro-labore/recomendacoes', label: 'Recomendações', gestao: true },
      { href: '/pro-labore/plano-crescimento', label: 'Plano de Crescimento', modulo: 'planoCrescimento', donoOnly: true },
      { href: '/pro-labore/indicadores', label: 'Indicadores', modulo: 'indicadores', donoOnly: true },
    ] },
  ] },
  { label: 'Marketing', items: [
    // Sem donoOnly: cada pessoa conecta o próprio Instagram e só vê o dela.
    { href: '/pro-labore/social-media', label: 'Social Media', icon: 'at', modulo: 'socialMedia' },
    { href: '/pro-labore/trafego', label: 'Tráfego', icon: 'funnel', modulo: 'trafego', donoOnly: true },
    { href: '/pro-labore/disparo', label: 'Disparo', icon: 'chat', modulo: 'disparo' },
  ] },
  { label: 'Rotina', items: [
    // Bloco pessoal de reuniões/anotações, cada um só vê o próprio (escopo no backend).
    { href: '/pro-labore/reunioes', label: 'Reuniões', icon: 'mic', modulo: 'reunioes' },
    { href: '/pro-labore/anotacoes', label: 'Anotações', icon: 'notebook', modulo: 'anotacoes' },
  ] },
  { label: 'Equipe', items: [
    { href: '/pro-labore/vendedores', label: 'Equipe', icon: 'users', abas: [
      { href: '/pro-labore/vendedores', label: 'Vendedores', modulo: 'vendedores', donoOnly: true },
      { href: '/pro-labore/equipe/acessos', label: 'Acessos e permissões', donoOnly: true },
      // A gestão é do dono e de quem tem o módulo; o resto da equipe vê só as próprias.
      { href: '/pro-labore/ocorrencias', label: 'Ocorrências', modulo: 'ocorrencias', paraEquipe: true },
      // PDF 02: Saúde dos dados e a auditoria — dono vê tudo, supervisor a da equipe.
      { href: '/pro-labore/dados', label: 'Dados e auditoria', gestao: true },
    ] },
  ] },
  { label: 'Sistema', items: [
    { href: '/pro-labore/configuracoes', label: 'Configurações', icon: 'gear', modulo: 'configuracoes', donoOnly: true },
  ] },
]
// Telas que ficam dentro de uma aba (não têm aba própria no menu novo). Sem o menu lateral, a visão
// geral do Pergunte mostra cada uma como ramificação da aba de cima, para nenhuma tela ficar sem caminho.
const SUBPAGINAS: Record<string, Array<{ href: string; nome: string }>> = {
  '/pro-labore/atividades': [{ href: '/pro-labore/agenda', nome: 'Agenda' }, { href: '/pro-labore/ligacoes', nome: 'Ligações' }],
  '/pro-labore/aba/origem-vendas': [{ href: '/pro-labore/indicadores', nome: 'Indicadores' }],
  '/pro-labore/aba/central-conhecimento': [{ href: '/pro-labore/aba/base-conhecimento', nome: 'Base de conhecimento' }],
  '/pro-labore/configuracoes': [{ href: '/pro-labore/equipe/acessos', nome: 'Acessos e permissões' }],
}

// Nomes antigos que a busca (Ctrl+K) continua achando.
const APELIDOS: Record<string, string[]> = {
  '/pro-labore/whatsapp': ['Conversas'],
  '/pro-labore/copiloto': ['Desenvolvimento'],
  '/pro-labore/reativacao': ['Reativação'],
  '/pro-labore/assistente': ['Relatórios da operação'],
}
// Ícone de cada aba: fonte única em lib/novasAbas (ICONE_ABA), com teste de cobertura.
const paginasDo = (item: NavItem): NavPagina[] => item.abas ?? [item]
const bate = (pathname: string, href: string) => pathname === href || (href !== '/pro-labore' && pathname.startsWith(`${href}/`))

// Aviso no topo quando o acesso à área é só para ver.
const AVISO_SO_VER: Record<string, string> = {
  agenda: 'Você pode ver e concluir as suas tarefas. Criar e mudar tarefas depende do gestor.',
}

// Módulo da página aberta: a página do menu com o caminho mais longo que bate.
function itemDaPagina(pathname: string): NavPagina | undefined {
  return NAV_GROUPS.flatMap(g => g.items.flatMap(paginasDo))
    .filter(i => bate(pathname, i.href))
    .sort((a, b) => b.href.length - a.href.length)[0]
}

// O Social Media abre no painel só a Agenda, as Reuniões e as Anotações liberadas.
function smPodeAbrir(acessos: Record<string, string> | undefined, pathname: string) {
  const liberado = (k: string) => !!acessos?.[k] && acessos[k] !== 'NENHUM'
  // Telas do painel que o gestor abriu para o papel (18/12): Tráfego, Central de Conhecimento e o ARIES.
  if (pathname === '/pro-labore/trafego' || pathname.startsWith('/pro-labore/trafego/')) return liberado('trafego')
  if (pathname.startsWith('/pro-labore/aba/central-conhecimento')) return liberado('conhecimento')
  if (pathname === '/pro-labore/pergunte' || pathname === '/pro-labore/meu-aries') return liberado('aries')
  const modulo = itemDaPagina(pathname)?.modulo
  return !!modulo && ['agenda', 'reunioes', 'anotacoes'].includes(modulo) && liberado(modulo)
}

// Área da órbita do Social Media para cada grupo do painel (o nome do grupo no topo volta para ela).
const AREA_SM: Record<string, string> = { trafego: 'trafego', inteligencia: 'conhecimento', relatorios: 'conhecimento', sistema: 'sistema' }
const CHAVE_SIDEBAR_COLAPSADA = 'pl_sidebar_colapsada'
// Telas novas (18/12, pedido do João): o menu lateral fica escondido e a visão geral do Pergunte é a
// navegação principal. O menu abre como gaveta pelo botão do topo e pode ser fixado de volta ao lado.
const CHAVE_MENU_FIXO = 'pl_menu_lateral_fixo'
const iniciaisDe = (nome: string) => nome.trim().split(/\s+/).slice(0, 2).map(p => p.charAt(0).toUpperCase()).join('') || '?'
const CHAVE_GRUPOS_COLAPSADOS = 'pl_sidebar_grupos_colapsados'

// A sub-aba do Início (?sub=painel) define qual item do menu fica aceso; useSearchParams
// pede um Suspense em volta.
export default function ProLaborePainelLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={null}><PainelLayout>{children}</PainelLayout></Suspense>
}

function PainelLayout({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams()
  const subInicio = searchParams.get('sub')
  const abaQuery = searchParams.get('aba')
  const cerebroLigado = useSegundoCerebro()
  const { usuario, loading, logout, recarregar } = useProLaboreAuth()
  const router = useRouter()
  const pathname = usePathname()
  const [menuAberto, setMenuAberto] = useState(false)
  const smConferido = useRef<string | null>(null)

  // Colapso da sidebar inteira (vira uma trilha só de ícones) e colapso
  // independente de cada grupo (Operação/Equipe/Sistema) — cada um com a
  // própria preferência salva, lida só depois de montar pra não conflitar
  // com a renderização inicial do servidor (que não tem acesso ao localStorage).
  const [sidebarColapsada, setSidebarColapsada] = useState(false)
  const [menuFixo, setMenuFixo] = useState(false)
  // Apresentação ao vivo agora (aba Reuniões): selo no menu pra equipe
  // descobrir que começou, de qualquer tela do sistema.
  const [reunioesAoVivo, setReunioesAoVivo] = useState(0)
  // Pedidos da equipe pra apresentar esperando o dono responder.
  const [pedidosReuniao, setPedidosReuniao] = useState(0)
  // Avisos do Instagram da empresa (ex.: falha de sincronização) ainda
  // abertos: selo no menu, visível de qualquer tela. Some sozinho quando a
  // sincronização volta a funcionar.
  const [avisosSocial, setAvisosSocial] = useState<string[]>([])
  // Follows do CRM atrasados ou marcados para hoje: lembrete no menu.
  const [followsDia, setFollowsDia] = useState({ atrasados: 0, hoje: 0 })
  // Ligações atrasadas e de hoje: selo no item Ligações.
  const [ligacoesDia, setLigacoesDia] = useState({ atrasadas: 0, hoje: 0 })
  // Ligações da própria pessoa que chegaram na hora: aviso na tela (e no computador).
  const [ligacoesAgora, setLigacoesAgora] = useState<LigacaoAgora[]>([])
  // ARIES Disparo: campanhas esperando aprovação (selo) e envio pendente. Com envio pendente, qualquer
  // tela aberta do ARIES pede uma rodada do envio: a campanha não depende só da rotina automática nem
  // de alguém estar com a tela da campanha aberta (o servidor deixa uma rodada por vez).
  const [disparoAprovar, setDisparoAprovar] = useState(0)
  const disparoEmRodada = useRef(false)
  // Ligou, registrou ou adiou pelo aviso: busca os selos de novo na hora.
  const [versaoBarra, setVersaoBarra] = useState(0)
  // Uma chamada só para os selos, e nenhuma enquanto a aba do navegador está
  // escondida (volta a buscar quando a pessoa reabre a aba).
  useEffect(() => {
    if (!usuario) return
    let cancelado = false
    const buscar = () => {
      if (document.hidden) return
      proLaboreApi.barraLateral().then(b => {
        if (cancelado) return
        setReunioesAoVivo(b.aoVivo)
        setPedidosReuniao(b.pedidosReuniao)
        if (b.follows) setFollowsDia(b.follows)
        if (b.ligacoes) { setLigacoesDia({ atrasadas: b.ligacoes.atrasadas, hoje: b.ligacoes.hoje }); setLigacoesAgora(b.ligacoes.agora ?? []) }
        setAvisosSocial(b.avisosSocial)
        setDisparoAprovar(b.disparo?.aprovar ?? 0)
        if (b.disparo?.ativo && !disparoEmRodada.current) {
          disparoEmRodada.current = true
          disparoApi.processar().catch(() => undefined).finally(() => { disparoEmRodada.current = false })
        }
      }).catch(() => undefined)
    }
    buscar()
    const t = setInterval(buscar, 45_000)
    document.addEventListener('visibilitychange', buscar)
    return () => { cancelado = true; clearInterval(t); document.removeEventListener('visibilitychange', buscar) }
  }, [usuario, versaoBarra])
  const [gruposColapsados, setGruposColapsados] = useState<string[]>([])
  const [modulosAbertos, setModulosAbertos] = useState<string[]>([])
  // Módulo da página aberta: a pessoa pode recolher a lista dele pela seta.
  const [modulosFechados, setModulosFechados] = useState<string[]>([])
  // Ao trocar de página, só o módulo da página aberta fica com a lista à vista (o menu não vai crescendo).
  const [rotaDosModulos, setRotaDosModulos] = useState(pathname)
  if (rotaDosModulos !== pathname) { setRotaDosModulos(pathname); setModulosAbertos([]); setModulosFechados([]) }
  // PDF 04 · piloto: versão das telas desta pessoa (nova ou atual) e o registro de uso de cada aba.
  const [telas, setTelas] = useState<VersaoTelas | null>(null)
  const [usoId, setUsoId] = useState<string | null>(null)
  const [alternandoNovasAbas, setAlternandoNovasAbas] = useState(false)
  const [erroNovasAbas, setErroNovasAbas] = useState<string | null>(null)
  // Revalida a versão/chave: rollback do piloto (tirar a pessoa, desligar) vale
  // na sessão aberta em até 60s ou ao focar a aba — sem precisar recarregar.
  useEffect(() => {
    if (!usuario || usuario.papel === 'SOCIAL_MEDIA') return
    let cancelado = false
    const buscar = () => {
      telasApi.versao()
        .then(v => { if (!cancelado) setTelas(t => (JSON.stringify(t) === JSON.stringify(v) ? t : v)) })
        .catch(() => undefined) // falha transitória mantém o estado; o próximo ciclo tenta de novo
    }
    buscar()
    const t = setInterval(() => { if (!document.hidden) buscar() }, 60_000)
    window.addEventListener('focus', buscar)
    document.addEventListener('visibilitychange', buscar)
    return () => { cancelado = true; clearInterval(t); window.removeEventListener('focus', buscar); document.removeEventListener('visibilitychange', buscar) }
  }, [usuario])
  // Social Media (18/12): as telas do painel abertas para o papel usam sempre o visual novo.
  const ehSM = usuario?.papel === 'SOCIAL_MEDIA'
  const nova = telas?.versao === 'NOVA' || ehSM
  // Novas abas (23/12): chave por usuário no servidor, padrão desligada. Só vale
  // na versão nova das telas e nunca para o SOCIAL_MEDIA (espaço próprio).
  const novasAbasAtiva = nova && !ehSM && telas?.novasAbas?.ativa === true
  // Repaginada onda 1: só com as novas abas ligadas e só para quem a chave libera (dono).
  const repaginadaAtiva = novasAbasAtiva && telas?.repaginada?.ativa === true
  const versaoTelas = telas?.versao
  useEffect(() => {
    if (!usuario || usuario.papel === 'SOCIAL_MEDIA' || !versaoTelas) return
    const aba = abaDaRota(pathname)
    let vivo = true
    telasApi.usoAbrir(aba?.chave || pathname.replace('/pro-labore', '') || 'inicio', versaoTelas).then(r => { if (vivo) setUsoId(r.id) }).catch(() => undefined)
    return () => { vivo = false }
  }, [pathname, versaoTelas, usuario])
  // Versão nova: a tela inicial é o Hoje do papel.
  useEffect(() => { if (nova && pathname === '/pro-labore') router.replace('/pro-labore/pergunte') }, [nova, pathname, router])
  // Página aberta direto com ?parâmetros (atualizar, link colado): o roteador guarda o endereço sem o "?…" e
  // um clique para o mesmo caminho sem parâmetros (ex.: Início › Painel → Início) era ignorado. Sincroniza uma vez.
  const enderecoSincronizado = useRef(false)
  useEffect(() => {
    if (enderecoSincronizado.current) return
    enderecoSincronizado.current = true
    if (window.location.search) router.replace(window.location.pathname + window.location.search + window.location.hash, { scroll: false })
  }, [router])

  useEffect(() => {
    if (localStorage.getItem(CHAVE_SIDEBAR_COLAPSADA) === '1') setSidebarColapsada(true)
    if (localStorage.getItem(CHAVE_MENU_FIXO) === '1') setMenuFixo(true)
    const salvos = localStorage.getItem(CHAVE_GRUPOS_COLAPSADOS)
    if (salvos) {
      try { setGruposColapsados(JSON.parse(salvos)) } catch { /* ignora preferência corrompida */ }
    }
  }, [])

  function fixarMenu(fixo: boolean) {
    setMenuFixo(fixo); setMenuAberto(false)
    try { localStorage.setItem(CHAVE_MENU_FIXO, fixo ? '1' : '0') } catch { /* sem armazenamento: vale só nesta visita */ }
  }
  function alternarSidebar() {
    setSidebarColapsada(atual => {
      const novo = !atual
      localStorage.setItem(CHAVE_SIDEBAR_COLAPSADA, novo ? '1' : '0')
      return novo
    })
  }

  function alternarGrupo(label: string) {
    setGruposColapsados(atual => {
      const novo = atual.includes(label) ? atual.filter(l => l !== label) : [...atual, label]
      localStorage.setItem(CHAVE_GRUPOS_COLAPSADOS, JSON.stringify(novo))
      return novo
    })
  }

  useEffect(() => {
    if (!loading && !usuario) router.replace('/pro-labore/login')
    // O papel Social Media tem espaço próprio; aqui ele só entra nas
    // ferramentas pessoais que o gestor liberou (a API também barra o resto).
    // Antes de mandar de volta, confere com a API: o gestor pode ter acabado
    // de liberar o módulo e a sessão guardada no navegador ainda não sabe.
    // Confere uma vez só por página (recarregar muda o usuário e roda isto de novo).
    else if (usuario?.papel === 'SOCIAL_MEDIA' && !smPodeAbrir(usuario.acessos, pathname)) {
      if (smConferido.current === pathname) { router.replace('/pro-labore/sm'); return }
      smConferido.current = pathname
      void recarregar().then(u => { if (!smPodeAbrir(u?.acessos, pathname)) router.replace('/pro-labore/sm') })
    }
  }, [usuario, loading, router, pathname, recarregar])

  // Sem o Dashboard liberado, a entrada do sistema vira o primeiro módulo que a pessoa tem.
  useEffect(() => {
    const a = usuario && usuario.papel !== 'DONO' ? usuario.acessos : null
    if (!a || nova || pathname !== '/pro-labore' || (a.painel ?? 'NENHUM') !== 'NENHUM') return
    const primeiro = NAV_GROUPS.flatMap(g => g.items).find(i => i.modulo && (a[i.modulo] ?? 'NENHUM') !== 'NENHUM')
    if (primeiro) router.replace(primeiro.href)
  }, [usuario, pathname, router, nova])

  // fecha a gaveta (mobile) ao trocar de página
  useEffect(() => { setMenuAberto(false) }, [pathname])

  // trava o scroll do fundo enquanto a gaveta está aberta, e fecha com Esc
  useEffect(() => {
    if (!menuAberto) return
    document.body.style.overflow = 'hidden'
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuAberto(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = ''
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuAberto])

  if (loading) {
    return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--pl-ink-muted)', fontSize: 13 }}>Carregando...</div>
  }

  if (!usuario || (usuario.papel === 'SOCIAL_MEDIA' && !smPodeAbrir(usuario.acessos, pathname))) return null

  const isDono = usuario.papel === 'DONO'
  const isVendedor = usuario.papel === 'VENDEDOR'
  // Acessos da equipe: o menu mostra só os módulos liberados para esse login.
  // Sem o mapa (sessão antiga em cache), vale a regra fixa de antes.
  const acessos = isDono ? null : usuario.acessos ?? null
  const nivelDe = (item?: NavPagina) => (!item?.modulo || !acessos ? null : acessos[item.modulo] ?? 'NENHUM')
  const daEquipe = usuario.papel === 'VENDEDOR' || usuario.papel === 'SUPERVISOR'
  const podeVerItem = (item: NavPagina) => {
    if (item.gestao && !isDono && usuario.papel !== 'SUPERVISOR') return false
    if (isDono) return true
    if (item.paraEquipe && daEquipe) return true
    if (acessos) return item.modulo ? nivelDe(item) !== 'NENHUM' : !item.donoOnly
    return !item.donoOnly && (!item.hideFromVendedor || !isVendedor)
  }
  const itemAtual = itemDaPagina(pathname)
  const nivelModulo = nivelDe(itemAtual)
  // Sem o módulo, a aba "para a equipe" abre na versão pessoal em vez de bloquear.
  const nivelAtual = nivelModulo === 'NENHUM' && itemAtual?.paraEquipe && daEquipe ? null : nivelModulo
  // PDF 04 · menu novo: 7 grupos com os nomes aprovados (versão do piloto e, depois da liberação, de todos).
  const papelHoje: PapelHoje | null = telas?.papel ?? null
  const podeAba = (a: AbaAries) => ehSM ? smPodeAbrir(usuario.acessos, a.href) : visivelPara(a, papelHoje, acessos, isDono)
  const itemDaAba = (a: AbaAries) => ({ href: a.href, label: a.nome, icon: (ICONE_ABA[a.chave] ?? 'home') as NavIconName, modulo: a.modulo } as NavItem)
  // Reagrupamento das novas abas: mesmos itens/permissões, só o grupo muda
  // (lib/novasAbas). Desligada, o menu é exatamente o de hoje.
  // Mesmo mapa resolvido por pessoa (lib/novasAbas): ramificação com pai
  // invisível é promovida a item do grupo — menu, faixa, órbita e busca iguais.
  const gruposNovos = novasAbasAtiva
    ? menuNovoVisivel(papelHoje, acessos, isDono, repaginadaAtiva).map(g => ({
        label: g.grupo as string | null,
        items: g.itens.map(i => ({ href: i.href, label: i.nome, icon: i.icone as NavIconName, modulo: i.modulo, chave: i.chave, subsNav: i.subs.map(sp => ({ href: sp.href, label: sp.nome, chave: sp.chave })) } as NavItem)),
      }))
    : GRUPOS.map(g => ({ label: g as string | null, items: ABAS.filter(a => a.grupo === g && podeAba(a)).map(itemDaAba) })).filter(g => g.items.length)
  const gruposAntigos = [
    // Social Media: volta para o espaço dele, acima das ferramentas liberadas.
    ...(usuario.papel === 'SOCIAL_MEDIA' ? [{ label: null, items: [{ href: '/pro-labore/sm', label: 'Social Media', icon: 'at' as NavIconName }] }] : []),
    ...NAV_GROUPS.map(grupo => ({
      ...grupo,
      // Item com abas: aparece se alguma aba é liberada e abre na primeira liberada.
      items: grupo.items.flatMap((item): NavItem[] => {
        // Social Media: só as telas que o gestor abriu para o papel.
        if (usuario.papel === 'SOCIAL_MEDIA' && !item.abas) return smPodeAbrir(usuario.acessos, item.href) ? [item] : []
        if (!item.abas) return podeVerItem(item) ? [item] : []
        const abas = item.abas.filter(podeVerItem)
        return abas.length ? [{ ...item, href: abas[0].href, abas }] : []
      }),
    })),
  ].filter(grupo => grupo.items.length > 0)
  const grupos = nova ? gruposNovos : gruposAntigos
  const itensVisiveis = grupos.flatMap(g => g.items)
  const paginasVisiveis = itensVisiveis.flatMap(paginasDo)
  const itemDoMenuAtual = itemAtual ? itensVisiveis.find(i => paginasDo(i).some(p => p.href === itemAtual.href)) : undefined
  const abaAtual = nova ? abaDaRotaComQuery(pathname, subInicio, abaQuery, novasAbasAtiva) : null
  // Tela sem aba própria (Ligações, Agenda…): nas novas abas manda o destino
  // dela (Ligações é Comercial), não o grupo da aba que a rota herdava.
  const destinoExtra = novasAbasAtiva ? destinoDaRotaExtra(pathname) : null
  const ativo = (item: NavItem) => (nova
    ? (!!abaAtual && item.href === abaAtual.href && !destinoExtra) || item.href === destinoExtra?.href || !!item.subsNav?.some(sp => sp.href === pathname)
    : item === itemDoMenuAtual)
  const paginaAtual = itemAtual && bate(pathname, itemAtual.href) ? paginasVisiveis.find(p => p.href === itemAtual.href) : undefined
  const grupoAtual = nova
    ? (destinoExtra?.grupo ?? (abaAtual ? grupoDaAba(abaAtual, novasAbasAtiva) || null : null))
    : grupos.find(g => g.items.includes(itemDoMenuAtual as NavItem))?.label ?? null
  const rotuloGrupoAtual = nova ? rotuloBreadcrumb(pathname, abaAtual, novasAbasAtiva) : grupoAtual
  const tituloAtual = nova ? destinoExtra?.nome ?? abaAtual?.nome ?? 'ARIES' : itemDoMenuAtual?.label ?? 'ARIES' 
  const abasDoTopo = !nova && itemDoMenuAtual?.abas && itemDoMenuAtual.abas.length > 1 ? itemDoMenuAtual.abas : null
  const semLateral = nova && !menuFixo
  // Subpáginas liberadas para a pessoa (mesma regra do menu antigo; sem regra própria, vale a aba de cima).
  const paginasPermitidas = new Set(NAV_GROUPS.flatMap(g => g.items.flatMap(paginasDo)).filter(podeVerItem).map(p => p.href))
  const paginasConhecidas = new Set(NAV_GROUPS.flatMap(g => g.items.flatMap(paginasDo)).map(p => p.href))
  const subpaginasDe = (href: string) => {
    if (novasAbasAtiva) {
      const item = gruposNovos.flatMap(g => g.items).find(i => i.href === href)
      return (item?.subsNav ?? []).map(sp => ({ href: sp.href, nome: sp.label, pendentes: contagem({ href: sp.href, label: sp.label, icon: 'file' } as NavItem) }))
    }
    return (SUBPAGINAS[href] ?? [])
      .filter(sp => !paginasConhecidas.has(sp.href) || paginasPermitidas.has(sp.href))
      .map(sp => ({ href: sp.href, nome: sp.nome, pendentes: contagem({ href: sp.href, label: sp.nome, icon: 'file' } as NavItem) }))
  }
  const chaveDoGrupo = novasAbasAtiva
    ? AREAS_NOVAS.find(a => a.grupo === grupoAtual)?.chave
    : grupoAtual === 'Inteligência' ? 'inteligencia' : ehSM && grupoAtual === 'Sistema' ? 'sistema' : MODULOS.find(m => m.grupo === grupoAtual)?.chave
  // Sem o menu ao lado, as abas irmãs da área aparecem numa faixa no alto (o Pergunte já mostra a visão geral).
  const itensDoGrupoAtual = gruposNovos.find(g => g.label === grupoAtual)?.items ?? []
  const faixaDoGrupo = semLateral && !pathname.startsWith('/pro-labore/pergunte')
    ? itensDoGrupoAtual.flatMap(i => [{ href: i.href, label: i.label, sub: false }, ...(novasAbasAtiva ? (i.subsNav ?? []).map(sp => ({ href: sp.href, label: sp.label, sub: true })) : [])])
    : []
  const abasDoGrupo = faixaDoGrupo.length > 1 ? faixaDoGrupo : null
  const temPagina = (item: NavItem, href: string) => paginasDo(item).some(p => p.href === href)
  // Menu pelos 9 módulos (17/11): selos somados no módulo fechado; o módulo da página aberta fica aberto.
  const contagem = (item: NavItem) => (temPagina(item, '/pro-labore/leads') ? followsDia.atrasados + followsDia.hoje : 0) + (temPagina(item, '/pro-labore/ligacoes') ? ligacoesDia.atrasadas + ligacoesDia.hoje : 0) + (item.href === '/pro-labore/reunioes' && reunioesAoVivo === 0 ? pedidosReuniao : 0) + (item.href === '/pro-labore/disparo' ? disparoAprovar : 0)
  const atrasado = (itens: NavItem[]) => itens.some(i => (temPagina(i, '/pro-labore/leads') && followsDia.atrasados > 0) || (temPagina(i, '/pro-labore/ligacoes') && ligacoesDia.atrasadas > 0))
  const modulosVisiveis = (novasAbasAtiva ? MODULOS_NOVOS : MODULOS).flatMap(m => { const g = gruposNovos.find(x => x.label === m.grupo); return g ? [{ chave: m.chave, nome: m.nome, rota: m.rota, href: m.chave === 'inicio' || m.chave === 'hoje' ? '/pro-labore/hoje' : g.items[0].href }] : [] })
  // Seta do módulo: abre/recolhe a lista sem sair da tela (também no módulo da página aberta).
  const alternarModulo = (label: string, aberto: boolean) => {
    if (aberto) { setModulosFechados(m => [...new Set([...m, label])]); setModulosAbertos(m => m.filter(x => x !== label)) }
    else { setModulosFechados(m => m.filter(x => x !== label)); setModulosAbertos(m => [...new Set([...m, label])]) }
  }
  const podeCrm = paginasVisiveis.some(item => item.href === '/pro-labore/leads')
  const abrirPaleta = () => { setMenuAberto(false); window.dispatchEvent(new Event('pl-abrir-paleta')) }
  const rotuloPapel = usuario.papel === 'SUPERVISOR' ? 'supervisor' : usuario.papel === 'VENDEDOR' ? 'vendedor' : usuario.papel === 'SOCIAL_MEDIA' ? 'social media' : null

  // Ordem do João (28/12/2026): home do dono é SÓ o cérebro — sem menu, topo,
  // busca, selos, rodapé ou atalho flutuante ao redor. Só nesta rota e só para
  // o dono; equipe, outras rotas, dados e funções intactos. Rollback imediato:
  // ?cerebro=antigo volta à tela anterior completa, com todo o entorno.
  const soCerebroHome = isDono && cerebroLigado && pathname === '/pro-labore/pergunte'
    && searchParams.get('cerebro') !== 'antigo' && !searchParams.get('q')
  if (soCerebroHome) return (
    <div data-so-cerebro-home style={{ height: '100dvh', background: '#050506', overflow: 'hidden' }}>
      <RepaginadaContext.Provider value={repaginadaAtiva}>
      <NovasAbasContext.Provider value={novasAbasAtiva}>
      <NavModulosContext.Provider value={modulosVisiveis}>
      <NavAbasContext.Provider value={gruposNovos.map(g => ({ grupo: g.label ?? '', itens: g.items.map(i => ({ href: i.href, nome: i.label, icone: i.icon, pendentes: contagem(i), subs: subpaginasDe(i.href) })) }))}>
      <ParaHojeContext.Provider value={{ followsHoje: followsDia.hoje, followsAtrasados: followsDia.atrasados, ligacoesHoje: ligacoesDia.hoje, ligacoesAtrasadas: ligacoesDia.atrasadas }}>
      <TelasContext.Provider value={{ versao: nova ? 'NOVA' : 'ATUAL', usoId, registrarAcao: (acao: string) => { if (usoId) void telasApi.usoAcao(usoId, acao).catch(() => undefined) } }}>
        <AriesUi>{children}</AriesUi>
        {/* Rota discreta de saída: ponto dourado no canto leva à tela
            completa (menu, sair, tema) — dono nunca fica trancado. */}
        <Link href="/pro-labore/pergunte?cerebro=antigo" aria-label="Abrir tela completa com menu"
          title="Tela completa (menu, sair, tema)"
          style={{ position: 'fixed', right: 6, bottom: 6, width: 44, height: 44, zIndex: 60,
            display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#D9B45C', opacity: 0.4 }} />
        </Link>
      </TelasContext.Provider>
      </ParaHojeContext.Provider>
      </NavAbasContext.Provider>
      </NavModulosContext.Provider>
      </NovasAbasContext.Provider>
      </RepaginadaContext.Provider>
    </div>
  )

  return (
    <div className={`pl-app-shell${semLateral ? ' pl-sem-lateral' : nova ? ' pl-menu-fixo' : ''}`}>
      {nova && <><PaisagemNoite className="pl-fundo-app" /><div className="pl-fundo-veu" aria-hidden="true" /></>}
      <aside className={`pl-sidebar ${menuAberto ? 'open' : ''} ${sidebarColapsada ? 'collapsed' : ''}`}>
        <div className="pl-sidebar-brand">
          <AriesBrandMark size={28} />
          <div className="pl-sidebar-brand-text">
            <div className="pl-brand-name">ARIES <span className="pl-sb-papel">{rotuloPapel ?? 'gestor'}</span></div>
            <div className="pl-brand-sub">Gestão comercial</div>
          </div>
          <button
            type="button"
            className="pl-sidebar-collapse-toggle"
            onClick={semLateral ? () => fixarMenu(true) : alternarSidebar}
            aria-label={semLateral ? 'Fixar o menu ao lado' : sidebarColapsada ? 'Expandir menu' : 'Recolher menu'}
            title={semLateral ? 'Fixar o menu ao lado' : sidebarColapsada ? 'Expandir menu' : 'Recolher menu'}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M9.5 4.5v15" />
            </svg>
          </button>
          <button type="button" className="pl-menu-toggle pl-sidebar-close" onClick={() => setMenuAberto(false)} aria-label="Fechar menu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        <button type="button" className="pl-sb-buscar" onClick={abrirPaleta} aria-label="Buscar aba, lead ou ação (atalho F)" title={sidebarColapsada ? 'Buscar (F)' : undefined} data-abrir-paleta-menu>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <span>Buscar</span>
          <kbd>F</kbd>
        </button>

        {nova ? (
          <nav className="pl-sidebar-nav pl-nav-modulos" aria-label="Módulos">
            {grupos.map(grupo => {
              const mod = moduloDoGrupo(grupo.label, novasAbasAtiva)
              const unico = grupo.items.length === 1
              // Grupo único com ramificação (Oferta: Vitrine + Estoque e demanda)
              // também abre: a sub nunca fica escondida atrás do cabeçalho-link.
              const temSubs = novasAbasAtiva && grupo.items.some(i => i.subsNav?.length)
              const contemAtivo = grupo.items.some(ativo)
              const aberto = !sidebarColapsada && (!unico || temSubs) && !modulosFechados.includes(grupo.label ?? '')
                && (contemAtivo || (unico && temSubs) || modulosAbertos.includes(grupo.label ?? ''))
              const somaSelos = somaPendentes(grupo.items.map(it => ({ pendentes: contagem(it), subs: subpaginasDe(it.href) })), novasAbasAtiva)
              const cabeca = (
                <>
                  <Ico n={mod} />
                  <span className="pl-sidebar-link-label">{grupo.label === 'Sistema' ? grupo.items[0].label : grupo.label}</span>
                  {!aberto && somaSelos > 0 && <span className={`pl-nav-pedidos ${atrasado(grupo.items) ? 'pl-nav-follow-atrasado' : ''}`}>{somaSelos}</span>}
                  <SinalAbrindo />
                </>
              )
              return (
                <div key={grupo.label ?? 'x'} className={`pl-modulo${contemAtivo ? ' tem-ativo' : ''}`} data-modulo-menu={mod}>
                  {(unico && !temSubs) || sidebarColapsada
                    ? <Link href={grupo.items[0].href} className={`pl-sidebar-link${contemAtivo ? ' active' : ''}`} title={sidebarColapsada ? (grupo.label === 'Sistema' ? grupo.items[0].label : grupo.label ?? undefined) : undefined} aria-current={contemAtivo ? 'page' : undefined}>{cabeca}</Link>
                    : (
                      <div className="pl-modulo-cab">
                        {contemAtivo && !unico
                          // Módulo da página aberta: o nome recolhe/abre a lista (antes o clique era ignorado).
                          ? <button type="button" className="pl-sidebar-link pl-modulo-botao active" aria-expanded={aberto} onClick={() => alternarModulo(grupo.label ?? '', aberto)}>{cabeca}</button>
                          // Outro módulo (ou grupo único com ramificação): o nome abre a primeira aba dele na hora.
                          : <Link href={grupo.items[0].href} className={`pl-sidebar-link pl-modulo-botao${contemAtivo ? ' active' : ''}`} data-abrir-modulo>{cabeca}</Link>}
                        <button type="button" className="pl-mod-alternar" aria-label={`${aberto ? 'Recolher' : 'Mostrar'} as abas de ${grupo.label}`} aria-expanded={aberto} onClick={() => alternarModulo(grupo.label ?? '', aberto)}>
                          <svg className={`pl-mod-seta${aberto ? ' aberto' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                        </button>
                      </div>
                    )}
                  {aberto && (
                    <div className="pl-sublinks">
                      {grupo.items.map(item => (
                        <span key={item.href} className="pl-sublink-bloco">
                          <Link href={item.href} className={`pl-sublink${ativo(item) && pathname !== item.subsNav?.find(sp => sp.href === pathname)?.href ? ' active' : ''}`} aria-current={ativo(item) && !item.subsNav?.some(sp => sp.href === pathname) ? 'page' : undefined}>
                            <span>{item.label}</span>
                            <SinalAbrindo />
                            {contagem(item) > 0 && <span className={`pl-nav-pedidos ${atrasado([item]) ? 'pl-nav-follow-atrasado' : ''}`}>{contagem(item)}</span>}
                            {item.href === '/pro-labore/reunioes' && reunioesAoVivo > 0 && <span className="pl-nav-aovivo" title="Apresentação ao vivo agora"><span className="pl-ap-pulso" aria-hidden="true" />AO VIVO</span>}
                            {item.href === '/pro-labore/social-media' && avisosSocial.length > 0 && <span className="pl-nav-alerta" title={avisosSocial.join(' · ')}>!</span>}
                          </Link>
                          {novasAbasAtiva && item.subsNav?.map(sp => {
                            const pend = contagem({ href: sp.href, label: sp.label, icon: 'file' } as NavItem)
                            return (
                              <Link key={sp.href} href={sp.href} className={`pl-sublink pl-sublink-ramo${pathname === sp.href ? ' active' : ''}`} aria-current={pathname === sp.href ? 'page' : undefined} data-sub-menu={sp.chave}>
                                <span>{sp.label}</span>
                                <SinalAbrindo />
                                {pend > 0 && <span className="pl-nav-pedidos">{pend}</span>}
                              </Link>
                            )
                          })}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </nav>
        ) : (
        <nav className="pl-sidebar-nav">
          {grupos.map((grupo, i) => {
            const colapsado = !!grupo.label && gruposColapsados.includes(grupo.label)
            return (
              <div key={grupo.label ?? `grupo-${i}`}>
                {grupo.label && (
                  <button
                    type="button"
                    className="pl-sidebar-group-label"
                    onClick={() => alternarGrupo(grupo.label!)}
                    aria-expanded={!colapsado}
                  >
                    <span>{grupo.label}</span>
                    <svg className={`pl-sidebar-group-chevron ${colapsado ? 'collapsed' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </button>
                )}
                {(sidebarColapsada || !colapsado) && grupo.items.map(item => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`pl-sidebar-link ${ativo(item) ? 'active' : ''}`}
                    title={sidebarColapsada ? item.label : undefined}
                  >
                    <NavIcon name={item.icon} />
                    <span className="pl-sidebar-link-label">{item.label}</span>
                    {item.href === '/pro-labore/reunioes' && reunioesAoVivo > 0 && (
                      <span className="pl-nav-aovivo" title="Apresentação ao vivo agora"><span className="pl-ap-pulso" aria-hidden="true" />{!sidebarColapsada && 'AO VIVO'}</span>
                    )}
                    {item.href === '/pro-labore/social-media' && avisosSocial.length > 0 && (
                      <span className="pl-nav-alerta" title={avisosSocial.join(' · ')} aria-label={`${avisosSocial.length} ${avisosSocial.length === 1 ? 'aviso' : 'avisos'} do Instagram`}>!</span>
                    )}
                    {temPagina(item, '/pro-labore/leads') && followsDia.atrasados + followsDia.hoje > 0 && (
                      <span className={`pl-nav-pedidos ${followsDia.atrasados > 0 ? 'pl-nav-follow-atrasado' : ''}`} title={[followsDia.atrasados && `${followsDia.atrasados} follow${followsDia.atrasados > 1 ? 's' : ''} atrasado${followsDia.atrasados > 1 ? 's' : ''}`, followsDia.hoje && `${followsDia.hoje} para hoje`].filter(Boolean).join(' · ')} data-follows-menu>{followsDia.atrasados + followsDia.hoje}</span>
                    )}
                    {temPagina(item, '/pro-labore/ligacoes') && ligacoesDia.atrasadas + ligacoesDia.hoje > 0 && (
                      <span className={`pl-nav-pedidos ${ligacoesDia.atrasadas > 0 ? 'pl-nav-follow-atrasado' : ''}`} title={[ligacoesDia.atrasadas && `${ligacoesDia.atrasadas} atrasada${ligacoesDia.atrasadas > 1 ? 's' : ''}`, ligacoesDia.hoje && `${ligacoesDia.hoje} para hoje`].filter(Boolean).join(' · ')} data-ligacoes-menu>{ligacoesDia.atrasadas + ligacoesDia.hoje}</span>
                    )}
                    {item.href === '/pro-labore/disparo' && disparoAprovar > 0 && (
                      <span className="pl-nav-pedidos" title={`${disparoAprovar} ${disparoAprovar === 1 ? 'campanha esperando' : 'campanhas esperando'} aprovação`} data-disparo-aprovar>{disparoAprovar}</span>
                    )}
                    {item.href === '/pro-labore/reunioes' && reunioesAoVivo === 0 && pedidosReuniao > 0 && (
                      <span className="pl-nav-pedidos" title={`${pedidosReuniao} ${pedidosReuniao === 1 ? 'pedido' : 'pedidos'} da equipe pra apresentar`}>{pedidosReuniao}</span>
                    )}
                  </Link>
                ))}
              </div>
            )
          })}
        </nav>
        )}

        <div className="pl-sidebar-footer">
          {(followsDia.atrasados + followsDia.hoje + ligacoesDia.atrasadas + ligacoesDia.hoje > 0) && (
            <Link href="/pro-labore/atividades" className="pl-sidebar-destaque pl-sb-uso" data-destaque-menu title="Abrir as atividades">
              <span className="pl-sb-uso-cab">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5 1.5 21h21L12 2.5Zm-1 7h2v6h-2v-6Zm0 8h2v2h-2v-2Z" /></svg>
                <span>Para hoje{followsDia.atrasados + ligacoesDia.atrasadas > 0 ? `: ${followsDia.atrasados + ligacoesDia.atrasadas} ${followsDia.atrasados + ligacoesDia.atrasadas === 1 ? 'atrasado' : 'atrasados'}` : ''}</span>
              </span>
              {followsDia.atrasados + ligacoesDia.atrasadas > 0 && <span className="pl-sb-uso-linha" style={{ color: 'var(--pl-critical)' }}><i aria-hidden="true" /><span>Atrasados</span><b>{followsDia.atrasados + ligacoesDia.atrasadas}</b></span>}
              {followsDia.hoje + followsDia.atrasados > 0 && <span className="pl-sb-uso-linha" style={{ color: 'var(--pl-warning)' }}><i aria-hidden="true" /><span>{followsDia.hoje + followsDia.atrasados === 1 ? 'Follow' : 'Follows'}</span><b>{followsDia.hoje + followsDia.atrasados}</b></span>}
              {ligacoesDia.hoje + ligacoesDia.atrasadas > 0 && <span className="pl-sb-uso-linha" style={{ color: 'var(--pl-info)' }}><i aria-hidden="true" /><span>{ligacoesDia.hoje + ligacoesDia.atrasadas === 1 ? 'Ligação' : 'Ligações'}</span><b>{ligacoesDia.hoje + ligacoesDia.atrasadas}</b></span>}
            </Link>
          )}
          <div className="pl-sidebar-tema"><span>Tema</span><PLThemeToggle /></div>
          <div className="pl-sidebar-user" title={`${usuario.nome}${rotuloPapel ? ` (${rotuloPapel})` : ''}`}>
            <span className="pl-sb-avatar" aria-hidden="true">{iniciaisDe(usuario.nome)}</span>
            <span className="pl-sidebar-user-texto"><b>{usuario.nome}</b><small>{rotuloPapel ?? 'gestor'}</small></span>
            <button className="pl-logout" onClick={logout} title="Sair" aria-label="Sair">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <path d="M16 17l5-5-5-5" />
                <path d="M21 12H9" />
              </svg>
            </button>
          </div>
        </div>
      </aside>

      {menuAberto && <div className="pl-sidebar-backdrop" onClick={() => setMenuAberto(false)} />}
      <PaletaComandos itens={[
        ...itensVisiveis.map(({ href, label }) => ({ href, label })),
        ...itensVisiveis.flatMap(i => (i.abas && i.abas.length > 1 ? i.abas.map(a => ({ href: a.href, label: `${i.label} · ${a.label}` })) : [])),
        // Novas abas: ramificação e tela fora do menu continuam acháveis na busca.
        ...(novasAbasAtiva ? itensVisiveis.flatMap(i => subpaginasDe(i.href).map(sp => ({ href: sp.href, label: sp.nome }))) : []),
        ...(novasAbasAtiva ? foraDoMenuNovo().filter(d => visivelDestino(d, papelHoje, acessos, isDono)).map(d => ({ href: d.href, label: d.nome })) : []),
        // Repaginada: tela escondida do menu continua achável na busca (quem já tem acesso).
        ...(repaginadaAtiva ? DESTINO.filter(d => ESCONDIDAS_REPAGINADA.has(d.chave) && visivelDestino(d, papelHoje, acessos, isDono)).map(d => ({ href: d.href, label: d.nome })) : []),
        ...paginasVisiveis.flatMap(p => (APELIDOS[p.href] ?? []).map(label => ({ href: p.href, label }))),
      ]} podeCrm={podeCrm} />
      <AvisoLigacao itens={ligacoesAgora} onMudou={() => setVersaoBarra(v => v + 1)} />

      <div className="pl-main">
        <header className="pl-topbar-v2">
          <div className="pl-topo-esq">
          <button type="button" className="pl-menu-toggle" onClick={() => (nova && menuFixo ? fixarMenu(false) : setMenuAberto(true))} aria-label={nova && menuFixo ? 'Esconder o menu' : 'Abrir menu'} title={nova && menuFixo ? 'Esconder o menu' : 'Menu'} aria-expanded={menuAberto} data-abrir-menu>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          {semLateral && (
            <Link href={ehSM ? '/pro-labore/sm' : '/pro-labore/pergunte'} className="pl-topo-marca" title="Visão geral do ARIES" aria-label="Visão geral do ARIES" data-topo-visao>
              <AriesBrandMark size={24} />
            </Link>
          )}
          <div className="pl-breadcrumb">
            {semLateral && chaveDoGrupo && !pathname.startsWith('/pro-labore/pergunte')
              ? <Link href={ehSM ? `/pro-labore/sm?area=${AREA_SM[chaveDoGrupo] ?? ''}` : `/pro-labore/pergunte?area=${chaveDoGrupo}`} title={`Ver ${grupoAtual} na visão geral`} data-topo-area>{grupoAtual}</Link>
              : <span>{rotuloGrupoAtual ?? 'ARIES'}</span>}
          </div>
          </div>
          <div className="pl-topo-titulo" aria-live="polite">
            {tituloAtual}
            {abasDoTopo && paginaAtual ? ` · ${paginaAtual.label}` : ''}
          </div>
          <div className="pl-topbar-acoes">
            <button type="button" className="pl-topo-busca" onClick={abrirPaleta} aria-label="Buscar aba, lead ou ação" data-abrir-paleta>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <span>Buscar…</span>
              <kbd>Ctrl K</kbd>
            </button>
            {telas?.podeAlternar && (
              <button type="button" className="pl-btn" style={{ padding: '4px 10px', fontSize: '.78rem' }} data-alternar-versao
                onClick={() => { void telasApi.alternarVersao(nova ? 'ATUAL' : 'NOVA').then(v => { setTelas(t => (t ? { ...t, ...v } : t)); router.push(v.versao === 'NOVA' ? '/pro-labore/pergunte' : '/pro-labore') }) }}
                title={telas.piloto ? 'Você está no piloto das telas novas' : 'Alternar entre a versão nova e a atual (piloto)'}>
                {nova ? 'Voltar às telas atuais' : 'Ver as telas novas'}
              </button>
            )}
            {nova && !ehSM && telas?.novasAbas?.podeAlternar && (
              <>
                <button type="button" className="pl-btn pl-novas-abas-btn" data-novas-abas={novasAbasAtiva ? 'ligadas' : 'desligadas'}
                  aria-pressed={novasAbasAtiva} aria-busy={alternandoNovasAbas} disabled={alternandoNovasAbas}
                  onClick={() => {
                    if (alternandoNovasAbas) return
                    setAlternandoNovasAbas(true); setErroNovasAbas(null)
                    void telasApi.alternarNovasAbas(!novasAbasAtiva)
                      .then(v => setTelas(t => (t ? { ...t, novasAbas: v.novasAbas } : t)))
                      .catch((e: unknown) => setErroNovasAbas(e instanceof Error ? e.message : 'Não foi possível alternar as novas abas agora. Tente de novo.'))
                      .finally(() => setAlternandoNovasAbas(false))
                  }}
                  title="Novas abas: reagrupa o menu e a visão geral só para você; desligar volta na hora, sem sair da tela">
                  {alternandoNovasAbas ? 'Novas abas: alternando…' : novasAbasAtiva ? 'Novas abas: ligadas' : 'Novas abas: desligadas'}
                </button>
                {erroNovasAbas && <span className="pl-novas-abas-erro" role="alert">{erroNovasAbas}</span>}
              </>
            )}
            {novasAbasAtiva && telas?.repaginada?.podeAlternar && (
              <button type="button" className="pl-btn pl-novas-abas-btn" data-repaginada={repaginadaAtiva ? 'ligada' : 'desligada'}
                aria-pressed={repaginadaAtiva}
                onClick={() => { void telasApi.alternarRepaginada(!repaginadaAtiva).then(v => setTelas(t => (t ? { ...t, repaginada: v.repaginada } : t))).catch(() => undefined) }}
                title="Repaginada: menu enxuto e Hoje sem bloco vazio, só para você; desligar volta na hora">
                {repaginadaAtiva ? 'Repaginada: ligada' : 'Repaginada: desligada'}
              </button>
            )}
            {paginasVisiveis.some(p => p.href === '/pro-labore/pergunte') && !pathname.startsWith('/pro-labore/pergunte') && (
              <Link href="/pro-labore/pergunte" className="pl-topo-agente" data-topo-pergunte>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /><path d="m6 6 2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></svg>
                <span>Pergunte ao ARIES</span>
              </Link>
            )}
            <PLThemeToggle />
          </div>
        </header>

        <div className="pl-shell" data-grupo={grupoAtual === 'Cérebro' ? 'Inteligência' : grupoAtual ?? undefined}>
          {nivelAtual === 'NENHUM' ? (
            <div className="pl-card pl-sem-acesso" role="alert">
              <div className="pl-card-title">Seu acesso não inclui {itemAtual?.label}</div>
              <p className="pl-card-sub">Peça ao gestor para liberar essa área em Acessos e permissões.{grupos[0]?.items[0] ? <> Enquanto isso, você pode usar <Link href={grupos[0].items[0].href}>{grupos[0].items[0].label}</Link>.</> : null}</p>
            </div>
          ) : (
            <>
              {isDono && <AvisoBanco />}
              {nivelAtual === 'VER' && itemAtual?.modulo !== 'painel' && (
                <div className="pl-alert pl-so-ver" role="status">{AVISO_SO_VER[itemAtual!.modulo!] ?? `Seu acesso a ${itemAtual!.label} é só para ver: dá para consultar, mas não mudar nada.`}</div>
              )}
              {!abasDoTopo && abasDoGrupo && (
                <nav className="pl-hub-abas pl-abas-grupo" aria-label={grupoAtual ?? 'Abas'} data-abas-grupo>
                  {abasDoGrupo.map(a => {
                    const ativaFaixa = a.href === pathname || (!a.sub && !destinoExtra && a.href === abaAtual?.href)
                    const pendFaixa = contagem({ href: a.href, label: a.label, icon: 'file' } as NavItem)
                    return (
                      <Link key={a.href} href={a.href} className={`${ativaFaixa ? 'ativo' : ''}${a.sub ? ' pl-abas-sub' : ''}`} aria-current={ativaFaixa ? 'page' : undefined} data-faixa-sub={a.sub || undefined}>
                        {a.label}
                        {pendFaixa > 0 && <span className="pl-hub-abas-n">{pendFaixa}</span>}
                      </Link>
                    )
                  })}
                </nav>
              )}
              {abasDoTopo && (
                <nav className="pl-hub-abas" aria-label={itemDoMenuAtual!.label} data-abas-topo>
                  {abasDoTopo.map(a => (
                    <Link key={a.href} href={a.href} className={a.href === itemAtual?.href ? 'ativo' : ''} aria-current={a.href === itemAtual?.href ? 'page' : undefined}>
                      {a.label}
                      {a.href === '/pro-labore/ligacoes' && ligacoesDia.atrasadas + ligacoesDia.hoje > 0 && <span className="pl-hub-abas-n">{ligacoesDia.atrasadas + ligacoesDia.hoje}</span>}
                    </Link>
                  ))}
                </nav>
              )}
              <RepaginadaContext.Provider value={repaginadaAtiva}>
              <NovasAbasContext.Provider value={novasAbasAtiva}>
              <NavModulosContext.Provider value={modulosVisiveis}>
              <NavAbasContext.Provider value={gruposNovos.map(g => ({ grupo: g.label ?? '', itens: g.items.map(i => ({ href: i.href, nome: i.label, icone: i.icon, pendentes: contagem(i), subs: subpaginasDe(i.href) })) }))}>
              <ParaHojeContext.Provider value={{ followsHoje: followsDia.hoje, followsAtrasados: followsDia.atrasados, ligacoesHoje: ligacoesDia.hoje, ligacoesAtrasadas: ligacoesDia.atrasadas }}>
              <TelasContext.Provider value={{ versao: nova ? 'NOVA' : 'ATUAL', usoId, registrarAcao: (acao: string) => { if (usoId) void telasApi.usoAcao(usoId, acao).catch(() => undefined) } }}>
                <AriesUi>{nova && abaAtual && !abaAtual.proprio && !pathname.startsWith('/pro-labore/aba/') ? <TelaPadrao aba={abaAtual}>{children}</TelaPadrao> : children}</AriesUi>
                {(ehSM ? smPodeAbrir(usuario.acessos, '/pro-labore/pergunte') : nova || pathname.startsWith('/pro-labore/pergunte')) && <AtalhoAries /> /* no Pergunte é o jeito de perguntar na visão geral; some quando a conversa abre (CSS) */}
              </TelasContext.Provider>
              </ParaHojeContext.Provider>
              </NavAbasContext.Provider>
              </NavModulosContext.Provider>
              </NovasAbasContext.Provider>
              </RepaginadaContext.Provider>
            </>
          )}

          <div className="pl-footer">
            <span>ARIES — gestão comercial.</span>
          </div>
        </div>
      </div>
    </div>
  )
}
