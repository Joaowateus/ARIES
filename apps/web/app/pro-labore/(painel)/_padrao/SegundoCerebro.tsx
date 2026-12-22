'use client'

// Segundo Cérebro na visão geral (21/12, plano aprovado pelo João na tarefa tar-mxxmn8yt): uma camada por cima
// da órbita, sem mudar layout, paleta nem navegação. Partículas brancas (conhecimento bruto) saem de cada área
// para a esfera e as douradas (conhecimento melhorado) voltam, sem setas. A busca é a da Central de Conhecimento,
// já filtrada pelo papel no servidor e com R$, CPF e nascimento mascarados; sem resultado, diz que não sabe.
// Chave liga/desliga: NEXT_PUBLIC_SEGUNDO_CEREBRO=1 liga para todos; ?cerebro=1 ou ?cerebro=0 vale só neste
// navegador (para revisar sem ligar em produção). Desligar = voltar à visão geral de antes, sem deploy de código.
import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { centralApi, type ResultadoCentral } from '@/lib/proLaboreApi'

function lerChave(): boolean {
  // A variável do ambiente manda (rollback de verdade): ?cerebro=1/0 vale só
  // nesta URL, sem salvar preferência no navegador que sobreviva ao desligar.
  const ambiente = process.env.NEXT_PUBLIC_SEGUNDO_CEREBRO === '1'
  try {
    localStorage.removeItem('pl_segundo_cerebro')
    const q = new URLSearchParams(window.location.search).get('cerebro')
    if (q === '1') return true
    if (q === '0') return false
  } catch { /* sem acesso à URL: vale a chave do ambiente */ }
  return ambiente
}
const semAssinatura = () => () => undefined

export function useSegundoCerebro(): boolean {
  return useSyncExternalStore(semAssinatura, lerChave, () => false)
}

/** Partículas pelos caminhos centro ↔ áreas. Para com "reduzir movimento" e com a aba em segundo plano. */
export function CamadaCerebro({ pontos }: { pontos: Array<{ x: number; y: number; cor: string }> }) {
  const tela = useRef<HTMLCanvasElement>(null)
  const pontosRef = useRef(pontos)
  useEffect(() => { pontosRef.current = pontos }, [pontos])
  useEffect(() => {
    const c = tela.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    const parado = window.matchMedia('(prefers-reduced-motion: reduce)')
    let w = 0, h = 0, quadro = 0, t0 = performance.now()
    const medir = () => {
      const r = c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = r.width; h = r.height; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const ro = new ResizeObserver(() => { medir(); if (parado.matches) desenhar(0) })
    ro.observe(c); medir()
    // Cada caminho tem 2 brancas indo e 1 dourada voltando, com fase própria (nunca em fila).
    const ponto = (px: number, py: number, raio: number, cor: string, alfa: number) => {
      ctx.globalAlpha = alfa * 0.25; ctx.fillStyle = cor; ctx.beginPath(); ctx.arc(px, py, raio * 2.6, 0, Math.PI * 2); ctx.fill()
      ctx.globalAlpha = alfa; ctx.beginPath(); ctx.arc(px, py, raio, 0, Math.PI * 2); ctx.fill()
    }
    function desenhar(tempo: number) {
      ctx!.clearRect(0, 0, w, h)
      const cx = w / 2, cy = h / 2
      // Raio da esfera: as partículas somem ao entrar nela e nascem na borda ao voltar.
      const rEsfera = Math.min(w, h) * 0.13
      pontosRef.current.forEach((p, i) => {
        const nx = (p.x / 100) * w, ny = (p.y / 100) * h
        const dx = nx - cx, dy = ny - cy, d = Math.hypot(dx, dy) || 1
        const ux = dx / d, uy = dy / d
        // Começa fora do rótulo da área (28px) e termina na borda da esfera.
        const ini = rEsfera, fim = d - 30
        if (fim <= ini) return
        const em = (f: number) => [cx + ux * (ini + (fim - ini) * f), cy + uy * (ini + (fim - ini) * f)] as const
        const base = (tempo / 4200 + i * 0.137) % 1
        for (const fase of [0, 0.5]) {
          const f = 1 - ((base + fase) % 1) // branca: da área para o centro
          const [x, y] = em(f)
          ponto(x, y, 1.6, '#f4f1ea', Math.min(1, f * 3, (1 - f) * 3) * 0.9)
        }
        const g = (base + 0.25) % 1 // dourada: do centro de volta para a área
        const [x, y] = em(g)
        ponto(x, y, 1.9, '#f5b942', Math.min(1, g * 3, (1 - g) * 3))
      })
      ctx!.globalAlpha = 1
    }
    const laco = (agora: number) => { desenhar(agora - t0); quadro = requestAnimationFrame(laco) }
    const ligar = () => {
      cancelAnimationFrame(quadro)
      if (parado.matches || document.hidden) { desenhar(2100); return }
      t0 = performance.now(); quadro = requestAnimationFrame(laco)
    }
    ligar()
    document.addEventListener('visibilitychange', ligar)
    parado.addEventListener('change', ligar)
    return () => { cancelAnimationFrame(quadro); ro.disconnect(); document.removeEventListener('visibilitychange', ligar); parado.removeEventListener('change', ligar) }
  }, [])
  return <canvas ref={tela} className="ar-ck-cerebro" aria-hidden data-camada-cerebro />
}

/** Busca citada: cada resultado mostra a fonte e a data; sem cobertura, "não sei". */
export function BuscaCerebro() {
  const [q, setQ] = useState('')
  const [estado, setEstado] = useState<{ termo: string; itens: ResultadoCentral[] } | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const caixa = useRef<HTMLDivElement>(null)
  // Os resultados flutuam por cima da órbita: clicar fora ou Esc fecha, e a órbita volta a responder.
  const aberto = !!estado || !!erro
  useEffect(() => {
    if (!aberto) return
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) { setEstado(null); setErro(null) } }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { setEstado(null); setErro(null) } }
    document.addEventListener('pointerdown', fora); document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', tecla) }
  }, [aberto])
  async function buscar(e: React.FormEvent) {
    e.preventDefault()
    const termo = q.trim()
    if (termo.length < 2) return
    setCarregando(true); setErro(null)
    try {
      const r = await centralApi.buscar(termo, { mascarar: true })
      setEstado({ termo, itens: r.grupos.flatMap(g => g.itens).slice(0, 6) })
    } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível buscar agora') }
    finally { setCarregando(false) }
  }
  return (
    <div className="ar-ck-busca" data-busca-cerebro ref={caixa}>
      <form onSubmit={buscar} role="search">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar no Segundo Cérebro" aria-label="Buscar no Segundo Cérebro" maxLength={120} />
        <button type="submit" disabled={carregando || q.trim().length < 2}>{carregando ? 'Buscando…' : 'Buscar'}</button>
      </form>
      {erro && <p className="ar-ck-busca-vazio" role="status">{erro}</p>}
      {estado && !erro && (estado.itens.length === 0
        ? <p className="ar-ck-busca-vazio" role="status" data-nao-sei>Não sei: nada sobre “{estado.termo}” no que você pode ver. <Link href={`/pro-labore/aba/central-conhecimento?q=${encodeURIComponent(estado.termo)}`}>Abrir a Central</Link></p>
        : (
          <ul className="ar-ck-busca-lista" role="status">
            {estado.itens.map(i => (
              <li key={i.id}>
                <Link href={i.link}><b>{i.titulo}</b>{i.resumo && <span>{i.resumo}</span>}</Link>
                <small>Fonte: {i.fonteNome}{i.data ? ` · ${new Date(i.data).toLocaleDateString('pt-BR')}` : ''}{i.fonteAtrasada ? ' · pode estar desatualizada' : ''}</small>
              </li>
            ))}
          </ul>
        ))}
    </div>
  )
}
