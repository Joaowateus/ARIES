'use client'

// Visão geral do Social Media (pedido do João, 18/12): o mesmo cockpit do painel — a esfera do ARIES no
// centro e as áreas do papel em órbita. Clicar numa área abre as telas dela em ramificações. O "Hoje"
// continua em /pro-labore/sm/hoje.
import Link from 'next/link'
import { Suspense, useContext, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { EsferaAries } from '../../(painel)/_padrao/EsferaAries'
import { AneisHud } from '../../(painel)/_padrao/CockpitAries'
import { AreasSMCtx, useEspacoSM } from './EspacoSM'

const abrirPergunta = () => window.dispatchEvent(new Event('sm:abrir-paleta'))

export default function VisaoGeralSM() {
  return <Suspense fallback={null}><Orbita /></Suspense>
}

function Orbita() {
  const { eu } = useEspacoSM()
  const areas = useContext(AreasSMCtx)
  const params = useSearchParams()
  const inicial = params.get('area')
  const [focoEstado, setFocoEstado] = useState<string | null>(inicial)
  const foco = areas.find(a => a.chave === focoEstado) ?? null
  const setFoco = (chave: string | null) => {
    const url = new URL(window.location.href)
    if (chave) url.searchParams.set('area', chave); else url.searchParams.delete('area')
    window.history.replaceState(null, '', url.pathname + url.search)
    setFocoEstado(chave)
  }
  useEffect(() => {
    if (!focoEstado) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[role="dialog"][aria-modal="true"]')) return
      const url = new URL(window.location.href); url.searchParams.delete('area'); window.history.replaceState(null, '', url.pathname + url.search); setFocoEstado(null)
    }
    window.addEventListener('keydown', tecla); return () => window.removeEventListener('keydown', tecla)
  }, [focoEstado])
  const andar = (passo: number) => {
    const i = areas.findIndex(a => a.chave === foco?.chave)
    setFoco(areas[(i + passo + areas.length) % areas.length].chave)
  }
  const totalTelas = areas.reduce((t, a) => t + a.itens.length, 0)
  const h = new Date().getHours()
  const saudacao = `${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}${eu.pessoa?.nome ? `, ${(eu.pessoa.tratamento || eu.pessoa.nome).split(' ')[0]}` : ''}`
  const n = areas.length
  const pos = areas.map((a, i) => {
    const ang = -Math.PI / 2 + (i / Math.max(n, 1)) * Math.PI * 2
    return { a, ang, x: 50 + Math.cos(ang) * 39, y: 50 + Math.sin(ang) * 37 }
  })
  const ramos = foco?.itens ?? []
  const pendFoco = ramos.reduce((t, r) => t + (r.contador ?? 0), 0)

  return (
    <section className="ar-cockpit sm-cockpit" data-cockpit data-foco={foco?.chave} aria-label="Visão geral do Social Media">
      <div className="ar-ck-grade" aria-hidden />
      <header className="ar-ck-topo">
        {foco ? (
          <>
            <button type="button" className="ar-ck-voltar" onClick={() => setFoco(null)} data-voltar-visao><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M15 6l-6 6 6 6" /></svg>Visão geral</button>
            <div className="ar-ck-titulo">
              <button type="button" className="ar-ck-seta" onClick={() => andar(-1)} aria-label="Área anterior"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M15 6l-6 6 6 6" /></svg></button>
              <h2>{foco.rotulo}</h2>
              <button type="button" className="ar-ck-seta" onClick={() => andar(1)} aria-label="Próxima área"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M9 6l6 6-6 6" /></svg></button>
            </div>
            <p><span className="ar-ck-ponto" style={{ background: foco.cor }} />{ramos.length} {ramos.length === 1 ? 'tela' : 'telas'}{pendFoco > 0 && <><span className="ar-ck-ponto" style={{ background: '#f5c542' }} />{pendFoco} {pendFoco === 1 ? 'pendência' : 'pendências'}</>}</p>
          </>
        ) : (
          <>
            <h2>Visão geral</h2>
            <p>{saudacao} · {n} áreas e {totalTelas} telas conectadas ao ARIES</p>
            <button type="button" className="ar-ck-perguntar ar-ck-perguntar-topo" onClick={abrirPergunta} data-abrir-chat>Perguntar ao ARIES<kbd>Ctrl K</kbd></button>
          </>
        )}
      </header>

      {foco ? (
        <div className="ar-ck-orbita ar-ck-ramos" style={{ ['--cor' as string]: foco.cor, ['--n' as string]: ramos.length }} key={foco.chave}>
          <svg className="ar-ck-linhas" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            {ramos.map((r, i) => { const x = ((i + 0.5) / ramos.length) * 100; return <polyline key={r.href} points={`${x},27 ${x},34 50,46 50,60`} style={{ animationDelay: `${i * 40}ms` }} /> })}
          </svg>
          <div className="ar-ck-galhos">
            {ramos.map((r, i) => (
              <div key={r.href} className="ar-ck-galho" style={{ animationDelay: `${i * 40}ms` }}>
                <Link href={r.href} className="ar-ck-galho-alvo" data-ramo={r.rotulo}>
                  <span className="ar-ck-galho-icone">{r.icone}</span>
                  <b>{r.rotulo}</b>
                  {!!r.contador && <small>{r.contador} {r.contador === 1 ? 'pendência' : 'pendências'}</small>}
                </Link>
              </div>
            ))}
          </div>
          <div className="ar-ck-hub">
            <span className="ar-ck-nome">{foco.rotulo}</span>
            <button type="button" className="ar-ck-perguntar" onClick={abrirPergunta}>Perguntar ao ARIES</button>
          </div>
        </div>
      ) : (
        <div className="ar-ck-orbita">
          <svg className="ar-ck-linhas" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            {pos.map(p => <line key={p.a.chave} x1="50" y1="50" x2={p.x} y2={p.y} />)}
          </svg>
          <div className="ar-ck-centro">
            <AneisHud />
            <button type="button" className="ar-ck-esfera" onClick={abrirPergunta} aria-label="Perguntar ao ARIES" title="Perguntar ao ARIES">
              <EsferaAries tamanho={210} />
            </button>
            <span className="ar-ck-rotulo">ARIES</span>
          </div>
          {pos.map(p => {
            const pend = p.a.itens.reduce((t, r) => t + (r.contador ?? 0), 0)
            const pontos = Math.min(Math.max(p.a.itens.length, 2), 8)
            return (
              <div key={p.a.chave} className="ar-ck-no" style={{ left: `${p.x}%`, top: `${p.y}%`, ['--cor' as string]: p.a.cor }}>
                <span className="ar-ck-rastro" aria-hidden style={{ transform: `rotate(${p.ang}rad)` }}>
                  {Array.from({ length: pontos }, (_, i) => <i key={i} style={{ left: (Math.sin(p.ang) > 0.3 ? 64 : 34) + i * 7, opacity: 1 - i * 0.09 }} />)}
                </span>
                <button type="button" className="ar-ck-icone" onClick={() => setFoco(p.a.chave)} aria-label={`Abrir ${p.a.rotulo}`} data-area={p.a.chave}>
                  <span className="ar-ck-svg sm-ck-ico">{p.a.itens[0]?.icone}</span>
                  {pend > 0 && <span className="ar-ck-selo">{pend > 99 ? '99+' : pend}</span>}
                </button>
                <button type="button" className="ar-ck-nome" onClick={() => setFoco(p.a.chave)} tabIndex={-1}>{p.a.rotulo}</button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
