'use client'

// Pergunte ao ARIES · tela de entrada em "visão geral" (referências do João, 18/12):
// 1. a esfera do ARIES no centro, com anéis de painel e as áreas do sistema em órbita
//    (só as que a pessoa vê). Clicar numa área abre o "foco": a área sobe para o centro e as
//    abas dela (as mesmas do menu lateral) se abrem em ramificações; clicar numa aba abre a tela;
// 2. painel de perguntas rápidas (canto esquerdo);
// 3. painel das anotações (canto direito), com atalho para criar uma nova;
// 4. barra de baixo com o campo de pergunta e os atalhos da Inteligência.
// Quando a conversa começa, o PergunteChat volta ao layout de chat.
import Link from 'next/link'
import { useContext, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { proLaboreApi, type CpAnotacaoPergunte } from '@/lib/proLaboreApi'
import { ABAS } from '@/lib/abasAries'
import { NavIcon, type NavIconName } from '../../icons'
import { EsferaAries } from './EsferaAries'
import { Ico, MODULOS, NavAbasContext, NavModulosContext } from './Navegacao'

// Cor e pergunta de cada área (a cor só marca o ícone; o texto fica na cor do texto).
const AREAS: Record<string, { cor: string; pergunta: string }> = {
  inteligencia: { cor: '#ff9a4d', pergunta: 'O que o ARIES recomenda que eu faça hoje?' },
  inicio: { cor: '#5b8def', pergunta: 'Por onde eu começo hoje?' },
  crm: { cor: '#f0605d', pergunta: 'Quais leads quentes estão parados há mais de 3 dias?' },
  trafego: { cor: '#e86fb5', pergunta: 'Como estão as campanhas de tráfego esta semana?' },
  comercial: { cor: '#3ecf8e', pergunta: 'Como está a previsão de fechamento do mês?' },
  estoque: { cor: '#f59e3b', pergunta: 'Quais motos estão há mais tempo no estoque?' },
  produtos: { cor: '#a78bfa', pergunta: 'Quais modelos estão vendendo mais este mês?' },
  equipe: { cor: '#38bdf8', pergunta: 'Como está a equipe em relação à meta do mês?' },
  relatorios: { cor: '#d6c48a', pergunta: 'Faça um resumo do mês até agora.' },
  sistema: { cor: '#9aa4b2', pergunta: 'Como o sistema está configurado?' },
}

const RAPIDAS: Array<{ texto: string; area: string }> = [
  { texto: 'Por onde eu começo hoje?', area: 'inicio' },
  { texto: 'Quanto falta para eu bater a meta?', area: 'equipe' },
  { texto: 'Onde eu estou travando?', area: 'crm' },
  { texto: 'Como está a previsão de fechamento do mês?', area: 'comercial' },
]
const MUNDO = 'Como funciona o financiamento com CNH em processo?'

const DOCK: Array<{ chave: string; icone: string }> = [
  { chave: 'recomendacoes', icone: 'brilho' },
  { chave: 'playbook', icone: 'aspas' },
  { chave: 'central-conhecimento', icone: 'relatorios' },
  { chave: 'anotacoes', icone: 'nota' },
  { chave: 'central-ultron', icone: 'conversa' },
]

const grupoDe = (chave: string) => chave === 'sistema' ? 'Sistema' : MODULOS.find(x => x.chave === chave)?.grupo ?? ''
const icoDe = (chave: string) => chave === 'sistema' ? 'engrenagem' : chave

export function CockpitAries({ saudacao, perguntar, texto, setTexto, carregando }: {
  saudacao: string
  perguntar: (q: string) => void
  texto: string
  setTexto: (t: string) => void
  carregando: boolean
}) {
  const visiveis = useContext(NavModulosContext) ?? MODULOS
  const abasCtx = useContext(NavAbasContext)
  // Ramificações = as abas do menu lateral, com as permissões e os pendentes de quem vê.
  const abasDe = (chave: string) => abasCtx
    ? abasCtx.find(g => g.grupo === grupoDe(chave))?.itens ?? []
    : ABAS.filter(a => a.grupo === grupoDe(chave)).map(a => ({ href: a.href, nome: a.nome, icone: 'file', pendentes: 0, subs: [] as Array<{ href: string; nome: string; pendentes: number }> }))
  // Sistema (Configurações) não é um módulo da tela inicial, mas entra na órbita para toda aba ter caminho.
  const sistema = abasCtx?.find(g => g.grupo === 'Sistema')?.itens[0]
  const areas = [...visiveis.filter(m => AREAS[m.chave] && m.chave !== 'inteligencia'), ...(sistema ? [{ chave: 'sistema', nome: 'Sistema', href: sistema.href, rota: 'Configurações' }] : [])]
  const temInteligencia = visiveis.some(m => m.chave === 'inteligencia')
  const navegaveis = [...(temInteligencia ? ['inteligencia'] : []), ...areas.map(a => a.chave)]
  const totalTelas = navegaveis.reduce((n, c) => n + abasDe(c).reduce((t, a) => t + 1 + (a.subs?.length ?? 0), 0), 0)
  // A área aberta fica no endereço (?area=crm): voltar de uma aba ou recarregar reabre a mesma área.
  const router = useRouter()
  const params = useSearchParams()
  const areaUrl = params.get('area')
  const [focoEstado, setFocoEstado] = useState<string | null>(areaUrl && AREAS[areaUrl] ? areaUrl : null)
  // Área sem acesso (endereço antigo ou trocado à mão) volta para a visão geral.
  const foco = focoEstado && navegaveis.includes(focoEstado) ? focoEstado : null
  const setFoco = (f: string | null | ((x: string | null) => string | null)) => setFocoEstado(atual => {
    const novo = typeof f === 'function' ? f(atual && navegaveis.includes(atual) ? atual : null) : f
    const url = new URL(window.location.href)
    if (novo) url.searchParams.set('area', novo); else url.searchParams.delete('area')
    window.history.replaceState(null, '', url.pathname + url.search)
    return novo
  })
  const [criando, setCriando] = useState(false)
  async function novaAnotacao() {
    if (criando) return
    setCriando(true)
    try { const n = await proLaboreApi.notas.criar({ pastaId: null }); router.push(`/pro-labore/anotacoes?nota=${n.id}`) }
    catch { router.push('/pro-labore/anotacoes') }
  }
  const [notas, setNotas] = useState<CpAnotacaoPergunte[] | null>(null)
  useEffect(() => { proLaboreApi.copiloto.anotacoesPergunte().then(setNotas).catch(() => setNotas([])) }, [])
  useEffect(() => {
    if (!foco) return
    const tecla = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; const url = new URL(window.location.href); url.searchParams.delete('area'); window.history.replaceState(null, '', url.pathname + url.search); setFocoEstado(null) }
    window.addEventListener('keydown', tecla); return () => window.removeEventListener('keydown', tecla)
  }, [foco])
  const nomeArea = (chave: string) => chave === 'inteligencia' ? 'Inteligência' : areas.find(m => m.chave === chave)?.nome
  const andar = (passo: number) => setFoco(f => { const i = navegaveis.indexOf(f ?? ''); return navegaveis[(i + passo + navegaveis.length) % navegaveis.length] })

  // Posições na elipse: começa no alto e segue no sentido do relógio.
  const n = areas.length
  const pos = areas.map((m, i) => {
    const ang = -Math.PI / 2 + (i / Math.max(n, 1)) * Math.PI * 2
    return { m, ang, x: 50 + Math.cos(ang) * 39, y: 50 + Math.sin(ang) * 37 }
  })

  const ramos = foco ? abasDe(foco) : []
  const pendentesFoco = ramos.reduce((t, r) => t + r.pendentes + (r.subs ?? []).reduce((x, sp) => x + sp.pendentes, 0), 0)
  const telasFoco = ramos.reduce((t, r) => t + 1 + (r.subs?.length ?? 0), 0)
  const corFoco = foco ? AREAS[foco].cor : ''

  return (
    <section className="ar-cockpit" data-cockpit data-foco={foco ?? undefined} aria-label="Visão geral do ARIES">
      <div className="ar-ck-grade" aria-hidden />
      <header className="ar-ck-topo">
        {foco ? (
          <>
            <button type="button" className="ar-ck-voltar" onClick={() => setFoco(null)} data-voltar-visao><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M15 6l-6 6 6 6" /></svg>Visão geral</button>
            <div className="ar-ck-titulo">
              <button type="button" className="ar-ck-seta" onClick={() => andar(-1)} aria-label="Área anterior"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M15 6l-6 6 6 6" /></svg></button>
              <h2>{nomeArea(foco)}</h2>
              <button type="button" className="ar-ck-seta" onClick={() => andar(1)} aria-label="Próxima área"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M9 6l6 6-6 6" /></svg></button>
            </div>
            <p><span className="ar-ck-ponto" style={{ background: corFoco }} />{telasFoco} {telasFoco === 1 ? 'tela' : 'telas'}{pendentesFoco > 0 && <><span className="ar-ck-ponto" style={{ background: '#f5c542' }} />{pendentesFoco} {pendentesFoco === 1 ? 'pendência' : 'pendências'} para hoje ou atrasadas</>}</p>
          </>
        ) : (
          <>
            <h2>Visão geral</h2>
            <p>{saudacao} · {navegaveis.length} áreas e {totalTelas} telas conectadas ao ARIES</p>
          </>
        )}
      </header>

      {/* 1 · esfera e áreas em órbita, ou a área em foco com as abas em ramificações */}
      {foco ? (
        <div className="ar-ck-orbita ar-ck-ramos" style={{ ['--cor' as string]: corFoco, ['--n' as string]: ramos.length }} key={foco}>
          <svg className="ar-ck-linhas" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            {ramos.map((r, i) => { const x = ((i + 0.5) / ramos.length) * 100; return <polyline key={r.href} points={`${x},27 ${x},34 50,46 50,60`} style={{ animationDelay: `${i * 40}ms` }} /> })}
          </svg>
          <div className="ar-ck-galhos">
            {ramos.map((r, i) => (
              <div key={r.href} className="ar-ck-galho" style={{ animationDelay: `${i * 40}ms` }}>
                <Link href={r.href} className="ar-ck-galho-alvo" data-ramo={r.nome}>
                  <span className="ar-ck-galho-icone"><NavIcon name={r.icone as NavIconName} /></span>
                  <b>{r.nome}</b>
                  {r.pendentes > 0 && <small>{r.pendentes} {r.pendentes === 1 ? 'pendência' : 'pendências'}</small>}
                </Link>
                {!!r.subs?.length && (
                  <span className="ar-ck-subs">
                    {r.subs.map(sp => (
                      <Link key={sp.href} href={sp.href} className="ar-ck-sub-ramo" data-subramo={sp.nome}>
                        {sp.nome}{sp.pendentes > 0 && <em>{sp.pendentes}</em>}
                      </Link>
                    ))}
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="ar-ck-hub">
            <span className="ar-ck-hub-icone">{foco === 'inteligencia' ? <Ico n="inteligencia" className="ar-ck-svg" /> : <Ico n={icoDe(foco)} className="ar-ck-svg" />}</span>
            <span className="ar-ck-nome">{nomeArea(foco)}</span>
            <button type="button" className="ar-ck-perguntar" onClick={() => perguntar(AREAS[foco].pergunta)} disabled={carregando} title={AREAS[foco].pergunta}>
              <Ico n="brilho" className="ar-ck-mini" />Perguntar ao ARIES
            </button>
          </div>
        </div>
      ) : (
        <div className="ar-ck-orbita">
          <svg className="ar-ck-linhas" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            {pos.map(p => <line key={p.m.chave} x1="50" y1="50" x2={p.x} y2={p.y} />)}
          </svg>
          <div className="ar-ck-centro">
            <AneisHud />
            <button type="button" className="ar-ck-esfera" onClick={() => temInteligencia && setFoco('inteligencia')} aria-label="Abrir a Inteligência" title="Inteligência">
              <EsferaAries tamanho={210} />
            </button>
            <span className="ar-ck-rotulo">ARIES</span>
          </div>
          {pos.map(p => {
            const a = AREAS[p.m.chave]
            const ab = abasDe(p.m.chave)
            const pend = ab.reduce((t, r) => t + r.pendentes, 0)
            const pontos = Math.min(Math.max(ab.length, 2), 8)
            return (
              <div key={p.m.chave} className="ar-ck-no" style={{ left: `${p.x}%`, top: `${p.y}%`, ['--cor' as string]: a.cor }}>
                <span className="ar-ck-rastro" aria-hidden style={{ transform: `rotate(${p.ang}rad)` }}>
                  {Array.from({ length: pontos }, (_, i) => <i key={i} style={{ left: (Math.sin(p.ang) > 0.3 ? 64 : 34) + i * 7, opacity: 1 - i * 0.09 }} />)}
                </span>
                <button type="button" className="ar-ck-icone" onClick={() => setFoco(p.m.chave)} title={`${p.m.nome}: ${ab.length} ${ab.length === 1 ? 'tela' : 'telas'}${pend ? ` · ${pend} ${pend === 1 ? 'pendência' : 'pendências'}` : ''}`} aria-label={`Abrir ${p.m.nome}`} data-area={p.m.chave}>
                  <Ico n={icoDe(p.m.chave)} className="ar-ck-svg" />
                  {pend > 0 && <span className="ar-ck-selo">{pend > 99 ? '99+' : pend}</span>}
                </button>
                <button type="button" className="ar-ck-nome" onClick={() => setFoco(p.m.chave)} tabIndex={-1}>{p.m.nome}</button>
              </div>
            )
          })}
        </div>
      )}

      {/* 2 · perguntas rápidas */}
      <aside className="ar-ck-painel ar-ck-esq" aria-label="Perguntas rápidas">
        <div className="ar-ck-painel-topo"><Ico n="brilho" className="ar-ck-mini" /><b>Perguntas rápidas</b></div>
        <div className="ar-ck-sub">{foco ? `Sobre ${nomeArea(foco)}` : 'Sobre a operação'}</div>
        {foco && (
          <button type="button" className="ar-ck-item" onClick={() => perguntar(AREAS[foco].pergunta)} disabled={carregando}>
            <span>{AREAS[foco].pergunta}</span><em><i style={{ background: corFoco }} />{nomeArea(foco)}</em>
          </button>
        )}
        {RAPIDAS.filter(r => !foco || r.texto !== AREAS[foco].pergunta).slice(0, foco ? 3 : 4).map(r => (
          <button key={r.texto} type="button" className="ar-ck-item" onClick={() => perguntar(r.texto)} disabled={carregando}>
            <span>{r.texto}</span>
            {nomeArea(r.area) && <em><i style={{ background: AREAS[r.area].cor }} />{nomeArea(r.area)}</em>}
          </button>
        ))}
        <div className="ar-ck-sub">Sobre o mundo</div>
        <button type="button" className="ar-ck-item" onClick={() => perguntar(MUNDO)} disabled={carregando}><span>{MUNDO}</span></button>
      </aside>

      {/* 3 · anotações */}
      <aside className="ar-ck-painel ar-ck-dir" aria-label="Anotações">
        <div className="ar-ck-painel-topo">
          <Ico n="nota" className="ar-ck-mini" /><b>Anotações</b>{notas && <span className="ar-ck-conta">{notas.length}</span>}
          <button type="button" className="ar-ck-nova" onClick={() => void novaAnotacao()} disabled={criando} data-nova-anotacao><Ico n="mais" className="ar-ck-mini" />{criando ? 'Criando…' : 'Nova'}</button>
        </div>
        {notas === null && <p className="ar-ck-vazio">Carregando…</p>}
        {notas?.length === 0 && <p className="ar-ck-vazio">Nenhuma anotação ainda. Anote algo e escolha se ela ensina o ARIES.</p>}
        {notas?.slice(0, 3).map(nt => (
          <Link key={nt.id} href={`/pro-labore/anotacoes?nota=${nt.id}`} className="ar-ck-nota" title={nt.titulo || 'Sem título'}>
            <span className="ar-ck-nota-t"><b>{nt.titulo || 'Sem título'}</b><em className={nt.ensinando ? 'sim' : ''}><i />{nt.ensinando ? 'Ensina o ARIES' : 'Só sua'}</em></span>
            {nt.trecho && <span className="ar-ck-nota-x">{nt.trecho}</span>}
          </Link>
        ))}
      </aside>

      {/* 4 · barra: pergunta e atalhos da Inteligência */}
      <div className="ar-ck-dock">
        <form onSubmit={e => { e.preventDefault(); perguntar(texto) }} className="ar-ck-form">
          <Ico n="brilho" className="ar-ck-mini" />
          <input value={texto} onChange={e => setTexto(e.target.value)} placeholder={foco ? `Pergunte ao ARIES sobre ${nomeArea(foco)} ou qualquer coisa` : 'Pergunte qualquer coisa ao ARIES'} aria-label="Sua pergunta" maxLength={2000} data-pergunta-campo />
          <button type="submit" className="pl-btn pl-btn-primary" disabled={carregando || texto.trim().length < 3} data-perguntar>Perguntar</button>
        </form>
        <nav className="ar-ck-atalhos" aria-label="Atalhos da Inteligência">
          {DOCK.map(d => { const aba = ABAS.find(a => a.chave === d.chave); return aba && (!abasCtx || abasDe('inteligencia').some(x => x.href === aba.href)) ? <Link key={d.chave} href={aba.href} title={aba.nome} aria-label={aba.nome}><Ico n={d.icone} className="ar-ck-svg" /></Link> : null })}
        </nav>
      </div>
    </section>
  )
}

/** Anéis de painel em volta da esfera: marcas de régua e arcos girando devagar (param com "reduzir movimento"). */
function AneisHud() {
  const marcas = Array.from({ length: 72 }, (_, i) => i)
  return (
    <svg className="ar-ck-hud" viewBox="0 0 400 400" aria-hidden>
      <circle cx="200" cy="200" r="188" className="h-fino" />
      <g className="h-gira-lento">
        {marcas.map(i => { const a = (i / 72) * Math.PI * 2; const r1 = 176, r2 = i % 6 === 0 ? 166 : 171; return <line key={i} x1={200 + Math.cos(a) * r1} y1={200 + Math.sin(a) * r1} x2={200 + Math.cos(a) * r2} y2={200 + Math.sin(a) * r2} className={i % 6 === 0 ? 'h-marca forte' : 'h-marca'} /> })}
      </g>
      <g className="h-gira">
        <circle cx="200" cy="200" r="154" className="h-arco" pathLength="100" strokeDasharray="18 7 4 7 30 34" />
      </g>
      <g className="h-gira-volta">
        <circle cx="200" cy="200" r="142" className="h-arco2" pathLength="100" strokeDasharray="2 3 2 3 2 38 10 40" />
      </g>
    </svg>
  )
}
