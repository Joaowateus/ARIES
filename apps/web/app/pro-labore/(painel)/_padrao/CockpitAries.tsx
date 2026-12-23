'use client'

// Pergunte ao ARIES · tela de entrada em "visão geral" (referências do João, 18/12):
// 1. a esfera do ARIES no centro, com anéis de painel e as áreas do sistema em órbita
//    (só as que a pessoa vê). Clicar numa área abre o "foco": a área sobe para o centro e as
//    abas dela (as mesmas do menu lateral) se abrem em ramificações; clicar numa aba abre a tela;
// Perguntas rápidas, anotações, atalhos e as configurações do agente ficam em Configurações → Meu ARIES
// (pedido do João, 18/12). Para perguntar: o botão "Perguntar ao ARIES" no alto ou o ✦ flutuante (Ctrl+J).
// Quando a conversa começa, o PergunteChat volta ao layout de chat.
import Link from 'next/link'
import { useContext, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ABAS } from '@/lib/abasAries'
import { AREAS_NOVAS, areaCompativel, somaPendentes } from '@/lib/novasAbas'
import { NavIcon, type NavIconName } from '../../icons'
import { EsferaAries } from './EsferaAries'
import { Ico, MODULOS, NavAbasContext, NavModulosContext, NovasAbasContext, RepaginadaContext } from './Navegacao'
import { BuscaCerebro, CamadaCerebro, useSegundoCerebro } from './SegundoCerebro'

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
  sistema: { cor: '#9aa4b2', pergunta: 'Como eu ajusto o meu ARIES e o sistema?' },
}

const grupoDe = (chave: string, novas = false) => novas
  ? AREAS_NOVAS.find(x => x.chave === chave)?.grupo ?? ''
  : chave === 'sistema' ? 'Sistema' : MODULOS.find(x => x.chave === chave)?.grupo ?? ''
const icoDe = (chave: string) => chave === 'sistema' ? 'engrenagem' : chave
/** Cor e pergunta da área: nas novas abas vêm da fonte única (lib/novasAbas). */
const areaInfo = (chave: string, novas: boolean) => novas
  ? AREAS_NOVAS.find(a => a.chave === chave) ?? AREAS[chave]
  : AREAS[chave]

export function CockpitAries({ saudacao, perguntar, carregando }: {
  saudacao: string
  perguntar: (q: string) => void
  carregando: boolean
}) {
  const novas = useContext(NovasAbasContext)
  const repaginada = useContext(RepaginadaContext)
  const centro = novas ? 'cerebro' : 'inteligencia'
  const visiveis = useContext(NavModulosContext) ?? MODULOS
  const abasCtx = useContext(NavAbasContext)
  // Ramificações = as abas do menu lateral, com as permissões e os pendentes de quem vê.
  const abasDe = (chave: string) => abasCtx
    ? abasCtx.find(g => g.grupo === grupoDe(chave, novas))?.itens ?? []
    : ABAS.filter(a => a.grupo === grupoDe(chave, novas)).map(a => ({ href: a.href, nome: a.nome, icone: 'file', pendentes: 0, subs: [] as Array<{ href: string; nome: string; pendentes: number }> }))
  // Sistema (Configurações) não é um módulo da tela inicial, mas entra na órbita para toda aba ter caminho.
  const sistema = novas ? undefined : abasCtx?.find(g => g.grupo === 'Sistema')?.itens[0]
  // Novas abas: Cérebro no centro (esfera) e 7 áreas em órbita; Dinheiro fora.
  const areas = [...visiveis.filter(m => areaInfo(m.chave, novas) && m.chave !== centro), ...(sistema ? [{ chave: 'sistema', nome: 'Configurações', href: sistema.href, rota: 'Configurações' }] : [])]
  const temCentro = visiveis.some(m => m.chave === centro)
  const navegaveis = [...(temCentro ? [centro] : []), ...areas.map(a => a.chave)]
  const totalTelas = navegaveis.reduce((n, c) => n + abasDe(c).reduce((t, a) => t + 1 + (a.subs?.length ?? 0), 0), 0)
  // A área aberta fica no endereço (?area=crm): voltar de uma aba ou recarregar reabre a mesma área.
  const params = useSearchParams()
  const areaUrl = params.get('area')
  const areaInicial = areaCompativel(areaUrl, novas)
  const [focoEstado, setFocoEstado] = useState<string | null>(areaInicial && areaInfo(areaInicial, novas) ? areaInicial : null)
  // Área sem acesso (endereço antigo ou trocado à mão) volta para a visão geral.
  const foco = focoEstado && navegaveis.includes(focoEstado) ? focoEstado : null
  const setFoco = (f: string | null | ((x: string | null) => string | null)) => setFocoEstado(atual => {
    const novo = typeof f === 'function' ? f(atual && navegaveis.includes(atual) ? atual : null) : f
    const url = new URL(window.location.href)
    if (novo) url.searchParams.set('area', novo); else url.searchParams.delete('area')
    window.history.replaceState(null, '', url.pathname + url.search)
    return novo
  })
  useEffect(() => {
    if (!foco) return
    const tecla = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; const url = new URL(window.location.href); url.searchParams.delete('area'); window.history.replaceState(null, '', url.pathname + url.search); setFocoEstado(null) }
    window.addEventListener('keydown', tecla); return () => window.removeEventListener('keydown', tecla)
  }, [foco])
  const nomeArea = (chave: string) => chave === centro ? (novas ? 'Cérebro' : 'Inteligência') : areas.find(m => m.chave === chave)?.nome
  const andar = (passo: number) => setFoco(f => { const i = navegaveis.indexOf(f ?? ''); return navegaveis[(i + passo + navegaveis.length) % navegaveis.length] })

  // Posições na elipse: começa no alto e segue no sentido do relógio.
  const n = areas.length
  const pos = areas.map((m, i) => {
    const ang = -Math.PI / 2 + (i / Math.max(n, 1)) * Math.PI * 2
    return { m, ang, x: 50 + Math.cos(ang) * 39, y: 50 + Math.sin(ang) * 37 }
  })

  const cerebro = useSegundoCerebro()
  const ramos = foco ? abasDe(foco) : []
  const pendentesFoco = somaPendentes(ramos, novas)
  const telasFoco = ramos.reduce((t, r) => t + 1 + (r.subs?.length ?? 0), 0)
  const corFoco = foco ? areaInfo(foco, novas).cor : ''

  // Repaginada visual (23/12/2026): Visão Geral de comando, não órbita.
  // Uma ação principal (a tela com mais pendências reais, mesma fonte dos
  // selos — sem somar selos, que contaria o mesmo lead duas vezes), grade de
  // áreas em cards grandes e a esfera como entrada rotulada do Cérebro.
  // Desligada, a órbita atual renderiza idêntica; troca exclusiva, nunca as duas.
  if (repaginada && !foco) {
    const cartoes = areas.map(m => {
      const ab = abasDe(m.chave)
      return { m, cor: areaInfo(m.chave, novas).cor, telas: ab.reduce((t, a) => t + 1 + (a.subs?.length ?? 0), 0), pend: somaPendentes(ab, novas) }
    })
    const quente = cartoes.flatMap(c => abasDe(c.m.chave).map(a => ({ area: c.m.nome, nome: a.nome, href: a.href, pend: a.pendentes }))).sort((a, b) => b.pend - a.pend)[0]
    const quenteOk = quente && quente.pend > 0 ? quente : null
    return (
      <section data-cockpit data-repaginada="visual" aria-label="Visão geral do ARIES" style={{ display: 'flex', flexDirection: 'column', gap: 20, padding: '8px 2px 24px' }}>
        <header style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <p style={{ margin: 0, fontSize: 13, opacity: .65 }}>{saudacao} · {navegaveis.length} áreas · {totalTelas} telas</p>
          <h2 style={{ margin: 0, fontSize: 'clamp(28px, 4vw, 40px)', fontWeight: 850, letterSpacing: '-.02em', lineHeight: 1.1 }}>Por onde começar?</h2>
          {quenteOk ? (
            <p style={{ margin: 0, fontSize: 16, opacity: .85 }}>
              <b style={{ color: '#ff8589' }}>{quenteOk.pend} {quenteOk.pend === 1 ? 'pendência' : 'pendências'}</b> em {quenteOk.nome} ({quenteOk.area}) — é a tela mais quente agora.
            </p>
          ) : <p style={{ margin: 0, fontSize: 16, opacity: .85 }}>Nenhuma pendência nas áreas. Dia limpo para atacar a fila.</p>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
            {quenteOk
              ? <Link href={quenteOk.href} data-acao-principal style={{ background: '#ececef', color: '#0a0b0e', fontWeight: 800, fontSize: 15, padding: '13px 20px', borderRadius: 10, textDecoration: 'none', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>Abrir {quenteOk.nome} →</Link>
              : <Link href="/pro-labore/hoje" data-acao-principal style={{ background: '#ececef', color: '#0a0b0e', fontWeight: 800, fontSize: 15, padding: '13px 20px', borderRadius: 10, textDecoration: 'none', minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>Abrir o Hoje →</Link>}
            <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('ar-abrir-pergunte'))} data-abrir-chat style={{ background: 'transparent', color: 'inherit', border: '1px solid rgba(255,255,255,.25)', fontWeight: 700, fontSize: 14, padding: '12px 16px', borderRadius: 10, cursor: 'pointer', minHeight: 44 }}>
              Perguntar ao ARIES
            </button>
            {cerebro && <BuscaCerebro />}
          </div>
        </header>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
          {cartoes.map(c => (
            <button key={c.m.chave} type="button" onClick={() => setFoco(c.m.chave)} data-area={c.m.chave} aria-label={`Abrir ${c.m.nome}: ${c.telas} ${c.telas === 1 ? 'tela' : 'telas'}${c.pend ? `, ${c.pend} pendências` : ', em dia'}`}
              style={{ textAlign: 'left', background: 'rgba(255,255,255,.038)', border: '1px solid rgba(255,255,255,.09)', borderRadius: 14, padding: 18, cursor: 'pointer', color: 'inherit', font: 'inherit', display: 'flex', flexDirection: 'column', gap: 8, minHeight: 118 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ color: c.cor, display: 'inline-flex' }}><Ico n={icoDe(c.m.chave)} className="ar-ck-svg" /></span>
                <b style={{ fontSize: 19, letterSpacing: '-.01em' }}>{c.m.nome}</b>
              </span>
              <span style={{ fontSize: 13, opacity: .65 }}>{c.telas} {c.telas === 1 ? 'tela' : 'telas'}</span>
              {c.pend > 0
                ? <span style={{ fontSize: 15, fontWeight: 800, color: '#ff8589' }}>{c.pend} {c.pend === 1 ? 'pendência' : 'pendências'}</span>
                : <span style={{ fontSize: 13, opacity: .5 }}>em dia</span>}
            </button>
          ))}
          {temCentro && (
            <button type="button" onClick={() => setFoco(centro)} data-centro={centro} aria-label={novas ? 'Abrir o Cérebro' : 'Abrir a Inteligência'}
              style={{ textAlign: 'left', background: 'rgba(255,255,255,.038)', border: '1px solid rgba(255,255,255,.09)', borderRadius: 14, padding: 18, cursor: 'pointer', color: 'inherit', font: 'inherit', display: 'flex', alignItems: 'center', gap: 14, minHeight: 118 }}>
              <EsferaAries tamanho={64} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <b style={{ fontSize: 19, letterSpacing: '-.01em' }}>{novas ? 'Cérebro' : 'Inteligência'}</b>
                <span style={{ fontSize: 13, opacity: .65 }}>conhecimento e recomendações</span>
              </span>
            </button>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className="ar-cockpit" data-cockpit data-novas-abas={novas ? 'ligadas' : undefined} data-foco={foco ?? undefined} aria-label="Visão geral do ARIES">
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
            <p>{saudacao} · {navegaveis.length} áreas e {totalTelas} {novas ? 'telas nas áreas (Financeiro fora do menu novo, só pela busca)' : 'telas conectadas ao ARIES'}</p>
            <button type="button" className="ar-ck-perguntar ar-ck-perguntar-topo" onClick={() => window.dispatchEvent(new CustomEvent('ar-abrir-pergunte'))} data-abrir-chat>
              <Ico n="brilho" className="ar-ck-mini" />Perguntar ao ARIES<kbd>Ctrl J</kbd>
            </button>
            {cerebro && <BuscaCerebro />}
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
            <span className="ar-ck-hub-icone"><Ico n={icoDe(foco)} className="ar-ck-svg" /></span>
            <span className="ar-ck-nome">{nomeArea(foco)}</span>
            <button type="button" className="ar-ck-perguntar" onClick={() => perguntar(areaInfo(foco, novas).pergunta)} disabled={carregando} title={areaInfo(foco, novas).pergunta}>
              <Ico n="brilho" className="ar-ck-mini" />Perguntar ao ARIES
            </button>
          </div>
        </div>
      ) : (
        <div className="ar-ck-orbita">
          <svg className="ar-ck-linhas" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            {pos.map(p => <line key={p.m.chave} x1="50" y1="50" x2={p.x} y2={p.y} />)}
          </svg>
          {cerebro && <CamadaCerebro pontos={pos.map(p => ({ x: p.x, y: p.y, cor: areaInfo(p.m.chave, novas).cor }))} />}
          <div className="ar-ck-centro">
            <AneisHud />
            <button type="button" className="ar-ck-esfera" onClick={() => temCentro && setFoco(centro)} aria-label={novas ? 'Abrir o Cérebro' : 'Abrir a Inteligência'} title={novas ? 'Cérebro' : 'Inteligência'} data-centro={centro}>
              <EsferaAries tamanho={210} />
            </button>
            <span className="ar-ck-rotulo">{novas ? 'CÉREBRO' : 'ARIES'}</span>
          </div>
          {pos.map(p => {
            const a = areaInfo(p.m.chave, novas)
            const ab = abasDe(p.m.chave)
            // Selo só de fonte única real (barraLateral via menu): número exato, sem
            // 99+. Ramificações só somam com as novas abas ligadas — desligada, a
            // órbita soma o mesmo que o cabeçalho do menu (sem divergência).
            const pend = somaPendentes(ab, novas)
            const pontos = Math.min(Math.max(ab.length, 2), 8)
            return (
              <div key={p.m.chave} className="ar-ck-no" style={{ left: `${p.x}%`, top: `${p.y}%`, ['--cor' as string]: a.cor }}>
                <span className="ar-ck-rastro" aria-hidden style={{ transform: `rotate(${p.ang}rad)` }}>
                  {Array.from({ length: pontos }, (_, i) => <i key={i} style={{ left: (Math.sin(p.ang) > 0.3 ? 64 : 34) + i * 7, opacity: 1 - i * 0.09 }} />)}
                </span>
                <button type="button" className="ar-ck-icone" onClick={() => setFoco(p.m.chave)} title={`${p.m.nome}: ${ab.reduce((t, a) => t + 1 + (a.subs?.length ?? 0), 0)} ${ab.reduce((t, a) => t + 1 + (a.subs?.length ?? 0), 0) === 1 ? 'tela' : 'telas'}${pend ? ` · ${pend} ${pend === 1 ? 'pendência' : 'pendências'}` : ''}`} aria-label={`Abrir ${p.m.nome}`} data-area={p.m.chave}>
                  <Ico n={icoDe(p.m.chave)} className="ar-ck-svg" />
                  {pend > 0 && <span className="ar-ck-selo" title={`${pend} ${pend === 1 ? 'pendência real' : 'pendências reais'} (follows, ligações, disparo ou reuniões)`}>{pend}</span>}
                </button>
                <button type="button" className="ar-ck-nome" onClick={() => setFoco(p.m.chave)} tabIndex={-1}>{p.m.nome}</button>
              </div>
            )
          })}
        </div>
      )}

    </section>
  )
}

/** Anéis de painel em volta da esfera: marcas de régua e arcos girando devagar (param com "reduzir movimento"). */
export function AneisHud() {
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
