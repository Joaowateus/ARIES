'use client'

// Pergunte ao ARIES · tela de entrada em "visão geral" (referências do João, 18/12):
// 1. a esfera do ARIES no centro, com anéis de painel e as áreas do sistema em órbita
//    (só as que a pessoa vê). Clicar numa área abre o "foco": a área sobe para o centro e as
//    abas dela (as mesmas do menu lateral) se abrem em ramificações; clicar numa aba abre a tela;
// Perguntas rápidas, anotações, atalhos e as configurações do agente ficam em Configurações → Meu ARIES
// (pedido do João, 18/12). Para perguntar: o botão "Perguntar ao ARIES" no alto ou o ✦ flutuante (Ctrl+J).
// Quando a conversa começa, o PergunteChat volta ao layout de chat.
import Link from 'next/link'
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'next/navigation'
import { ABAS } from '@/lib/abasAries'
import { getUsuario } from '@/lib/proLaboreApi'
import { AREAS_NOVAS, areaCompativel, somaPendentes } from '@/lib/novasAbas'
import { NavIcon, type NavIconName } from '../../icons'
import { EsferaAries } from './EsferaAries'
import { Ico, MODULOS, NavAbasContext, NavModulosContext, NovasAbasContext } from './Navegacao'
import { BuscaCerebro, PainelCentro, useSegundoCerebro } from './SegundoCerebro'
import { CampoFilamentos, NucleoVivo } from './NucleoCerebro'
import { CerebroPrototipo } from './CerebroPrototipo'

const semAssinatura = () => () => undefined
const lerPapel = () => getUsuario()?.papel ?? null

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
  // Centro só com o cérebro (ordem do João, 25/12/2026): para o dono, com o cérebro ligado, a visão geral
  // mostra só a esfera e o conhecimento. Áreas em órbita, ramificações das abas e foco de área saem do
  // caminho dele; nenhuma rota, tela ou função da equipe muda (as abas seguem no menu lateral e na busca).
  const cerebro = useSegundoCerebro()
  const papel = useSyncExternalStore(semAssinatura, lerPapel, () => null)
  const soCerebro = cerebro && papel === 'DONO'
  // Cérebro do protótipo aprovado (ordem do João, 27/12/2026): só o dono, no centro.
  // ?cerebro=antigo é o rollback imediato sem deploy. Equipe não muda nada.
  const cerebroNovo = soCerebro && params.get('cerebro') !== 'antigo'
  // Área sem acesso (endereço antigo ou trocado à mão) volta para a visão geral.
  const foco = !soCerebro && focoEstado && navegaveis.includes(focoEstado) ? focoEstado : null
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

  const ramos = foco ? abasDe(foco) : []
  const pendentesFoco = somaPendentes(ramos, novas)
  const telasFoco = ramos.reduce((t, r) => t + 1 + (r.subs?.length ?? 0), 0)
  const corFoco = foco ? areaInfo(foco, novas).cor : ''

  // REGRA INTOCÁVEL (João, 23/12/2026): a esfera/Segundo Cérebro no centro,
  // com ramificações ao redor, é o centro do sistema. Repaginada visual vale
  // para as outras telas; na Visão Geral nunca vira grade/cards nem ícone,
  // nem atrás de chave (ERR-2026-12-23-007). Clique no centro abre o painel
  // do Segundo Cérebro (checagem/memória/captura); arrastar explora a esfera
  // sem abrir. Sem a chave das funções, o clique abre as ramificações.
  // No centro só com o cérebro o painel do conhecimento já abre com a tela (sem rolar); o clique fecha e reabre.
  const [painelEstado, setPainelEstado] = useState<'auto' | 'aberto' | 'fechado'>('auto')
  const painelCentro = painelEstado === 'aberto' || (painelEstado === 'auto' && soCerebro && !cerebroNovo)
  const setPainelCentro = (f: boolean | ((v: boolean) => boolean)) => setPainelEstado(e => {
    const atual = e === 'aberto' || (e === 'auto' && soCerebro && !cerebroNovo)
    return (typeof f === 'function' ? f(atual) : f) ? 'aberto' : 'fechado'
  })
  // Arrastar não abre: ignora só o clique que fecha o próprio arrasto (até 250 ms
  // depois do último movimento). Antes o "arrastou" ficava preso e engolia o
  // toque seguinte no celular quando o dedo soltava fora da esfera.
  const arrastouEm = useRef(0)
  const clicarCentro = () => {
    if (performance.now() - arrastouEm.current < 250) return
    if (cerebro) setPainelCentro(v => !v)
    else if (temCentro) setFoco(centro)
  }

  // Ordem do João (28/12/2026): na home do dono fica SÓ o cérebro. Sem cabeçalho,
  // saudação, dica, botão Conhecimento, busca ou painel ao redor — tirar tudo.
  // Rollback imediato: ?cerebro=antigo volta à tela anterior completa.
  if (cerebroNovo) return (
    <section aria-label="Segundo Cérebro" data-so-cerebro-home style={{ height: '100dvh', background: '#050506' }}>
      <CerebroPrototipo />
    </section>
  )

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
            <h2>{soCerebro ? 'Cérebro' : 'Visão geral'}</h2>
            <p>{soCerebro ? `${saudacao} · todo o conhecimento da operação no centro · as abas da equipe seguem no menu` : `${saudacao} · ${navegaveis.length} áreas e ${totalTelas} ${novas ? 'telas nas áreas (Financeiro fora do menu novo, só pela busca)' : 'telas conectadas ao ARIES'}`}</p>
            {cerebro && <p className="ar-ck-dica" data-dica-centro>arraste a esfera para explorar · clique no centro para abrir</p>}
            {!cerebroNovo && (
              <button type="button" className="ar-ck-perguntar ar-ck-perguntar-topo" onClick={() => window.dispatchEvent(new CustomEvent('ar-abrir-pergunte'))} data-abrir-chat>
                <Ico n="brilho" className="ar-ck-mini" />Perguntar ao ARIES<kbd>Ctrl J</kbd>
              </button>
            )}
            {cerebroNovo && (
              <button type="button" className="ar-ck-perguntar ar-ck-perguntar-topo" onClick={() => setPainelCentro(v => !v)} data-abrir-conhecimento aria-expanded={painelCentro}>
                Conhecimento · 225/242 fichas
              </button>
            )}
            {cerebro && <BuscaCerebro />}
          </>
        )}
      </header>

      {/* 1 · esfera e áreas em órbita, ou a área em foco com as abas em ramificações */}
      {cerebroNovo && !foco ? (
        <CerebroPrototipo />
      ) : foco ? (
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
        <div className="ar-ck-orbita" data-so-cerebro={soCerebro || undefined}>
          {!soCerebro && (
            <svg className="ar-ck-linhas" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              {pos.map(p => <line key={p.m.chave} x1="50" y1="50" x2={p.x} y2={p.y} />)}
            </svg>
          )}
          {cerebro && !soCerebro && <CampoFilamentos pontos={pos.map(p => ({ x: p.x, y: p.y }))} />}
          <div className="ar-ck-centro" data-nucleo={cerebro || undefined}>
            <AneisHud />
            <button type="button" className="ar-ck-esfera" onClick={clicarCentro} aria-label={cerebro ? 'Segundo Cérebro: abrir checagem, memória e captura' : novas ? 'Abrir o Cérebro' : 'Abrir a Inteligência'} aria-expanded={cerebro ? painelCentro : undefined} title={novas ? 'Cérebro' : 'Inteligência'} data-centro={centro}>
              {cerebro
                ? <NucleoVivo tamanho={340} pensando={painelCentro} aoArrastar={() => { arrastouEm.current = performance.now() }} />
                : <EsferaAries tamanho={210} />}
            </button>
            <span className="ar-ck-rotulo">{novas ? 'CÉREBRO' : 'ARIES'}</span>
          </div>
          {!soCerebro && pos.map(p => {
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

      {cerebro && painelCentro && !foco && (
        <PainelCentro
          areas={pos.map(p => ({ chave: p.m.chave, nome: p.m.nome, cor: areaInfo(p.m.chave, novas).cor, telas: abasDe(p.m.chave).reduce((t, a) => t + 1 + (a.subs?.length ?? 0), 0), pendentes: somaPendentes(abasDe(p.m.chave), novas) }))}
          aoAbrirRamos={soCerebro ? undefined : () => { setPainelCentro(false); if (temCentro) setFoco(centro) }}
          aoFechar={() => setPainelCentro(false)}
          soCerebro={soCerebro}
          rolar={painelEstado === 'aberto'}
        />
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
