'use client'

// Centro do Segundo Cérebro na Visão Geral (João, 23/12/2026, referências:
// reel "JARVIS — Segundo Cérebro" e reel "System check.").
// - NucleoVivo: nuvem oca de partículas em vórtice, que gira, pulsa e muda de
//   forma devagar, com núcleo branco brilhante. Branco = conhecimento bruto
//   entrando (de fora para o núcleo); dourado = conhecimento aprovado voltando
//   (do núcleo para fora). Azul e vermelho só como brilho de apoio na borda.
//   Nós pequenos ligados por linhas finas, sem setas. Arrastar gira a esfera
//   sem abrir nada; o clique é tratado por quem usa o componente.
// - CampoFilamentos: filamentos finos e curvos saindo do núcleo, cada um com um
//   nó brilhante na ponta (como o "dente-de-leão" da referência), alguns indo até
//   cada área da órbita. Partículas brancas correm para dentro, douradas para fora.
// Os dois param com "reduzir movimento" (um quadro parado) e com a aba escondida.
import { useEffect, useRef } from 'react'

type Particula = { dx: number; dy: number; dz: number; u: number; v: number; tipo: 0 | 1 | 2 | 3; b: number }
const BRANCO: [number, number, number] = [244, 242, 236]
const DOURADO: [number, number, number] = [245, 185, 66]
const AZUL: [number, number, number] = [120, 165, 255]
const VERMELHO: [number, number, number] = [255, 84, 84]
const COR = [BRANCO, DOURADO, AZUL, VERMELHO]

function direcao(): [number, number, number] {
  const z = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - z * z)
  return [r * Math.cos(a), z, r * Math.sin(a)]
}

/** Forma viva: o raio da casca muda devagar com a direção e o tempo (nuvem orgânica). */
function forma(dx: number, dy: number, dz: number, t: number): number {
  return 1 + 0.085 * Math.sin(3 * dx + t * 0.00055) * Math.cos(2.4 * dy - t * 0.0004) + 0.05 * Math.sin(4 * dz + 1.7 * dx + t * 0.0009)
}

/** Laço de desenho: para com "reduzir movimento" (um quadro parado), fora da tela e com a aba escondida. */
function iniciarLaco(el: HTMLCanvasElement, desenhar: (t: number) => void): () => void {
  const parado = window.matchMedia('(prefers-reduced-motion: reduce)')
  let quadro = 0, visivel = true
  const laco = (agora: number) => { desenhar(agora); if (visivel && !document.hidden && !parado.matches) quadro = requestAnimationFrame(laco) }
  const ligar = () => { cancelAnimationFrame(quadro); if (parado.matches || document.hidden || !visivel) { desenhar(6000); return } quadro = requestAnimationFrame(laco) }
  const obs = new IntersectionObserver(([e]) => { visivel = e.isIntersecting; ligar() })
  obs.observe(el)
  document.addEventListener('visibilitychange', ligar)
  parado.addEventListener('change', ligar)
  ligar()
  return () => { cancelAnimationFrame(quadro); obs.disconnect(); document.removeEventListener('visibilitychange', ligar); parado.removeEventListener('change', ligar) }
}

export function NucleoVivo({ tamanho, pensando = false, aoArrastar }: { tamanho: number; pensando?: boolean; aoArrastar?: () => void }) {
  const tela = useRef<HTMLCanvasElement>(null)
  const pensandoRef = useRef(pensando)
  useEffect(() => { pensandoRef.current = pensando }, [pensando])
  const giro = useRef(0), vel = useRef(0), incl = useRef(0.22)
  const arrasto = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const c = tela.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    c.width = Math.round(tamanho * dpr); c.height = Math.round(tamanho * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const n = tamanho >= 260 ? 4600 : 2600
    const pts: Particula[] = Array.from({ length: n }, () => {
      const [dx, dy, dz] = direcao()
      const s = Math.random()
      const tipo: Particula['tipo'] = s < 0.55 ? 0 : s < 0.96 ? 1 : s < 0.98 ? 2 : 3
      return { dx, dy, dz, u: Math.random(), v: 0.00004 + Math.random() * 0.00006, tipo, b: 0.55 + Math.random() * 0.45 }
    })
    const nos = Array.from({ length: tamanho >= 260 ? 46 : 30 }, () => direcao())
    const e = { ultimo: performance.now(), angulo: 0 }
    return iniciarLaco(c, (agora) => {
    const dt = Math.min(64, agora - e.ultimo); e.ultimo = agora
    const ativo = pensandoRef.current
    e.angulo += dt * (ativo ? 0.0009 : 0.00028)
    if (!arrasto.current) { giro.current += vel.current * dt; vel.current *= Math.pow(0.996, dt) }
    const c = tamanho / 2
    const pulso = 1 + Math.sin(agora / (ativo ? 320 : 950)) * (ativo ? 0.03 : 0.018)
    const R = tamanho * 0.3 * pulso
    ctx.clearRect(0, 0, tamanho, tamanho)

    // Brilho de apoio: vermelho sutil de um lado, azul do outro (sem roubar a cena).
    ctx.globalCompositeOperation = 'lighter'
    const halo = (x: number, y: number, r: number, cor: [number, number, number], a: number) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, `rgba(${cor[0]},${cor[1]},${cor[2]},${a})`); g.addColorStop(1, `rgba(${cor[0]},${cor[1]},${cor[2]},0)`)
      ctx.fillStyle = g; ctx.fillRect(0, 0, tamanho, tamanho)
    }
    halo(c - R * 0.55, c + R * 0.35, R * 1.15, VERMELHO, 0.07)
    halo(c + R * 0.6, c - R * 0.3, R * 1.05, AZUL, 0.06)

    const ang = e.angulo + giro.current, inc = incl.current
    const cs = Math.cos(ang), sn = Math.sin(ang), ci = Math.cos(inc), si = Math.sin(inc)
    const projetar = (x0: number, y0: number, z0: number, r: number): [number, number, number, number] => {
      // Vórtice: quanto mais perto do núcleo, mais torce.
      const tor = (1 - r) * 1.6 + Math.sin(agora * 0.00035) * 0.25 * y0
      const ct = Math.cos(tor), st = Math.sin(tor)
      const bx = x0 * ct - z0 * st, bz = x0 * st + z0 * ct
      const x = bx * cs - bz * sn
      let z = bx * sn + bz * cs
      const y = y0 * ci - z * si
      z = y0 * si + z * ci
      const p = 1 / (1.9 - z * 0.5)
      return [c + x * R * r * p * 1.4, c + y * R * r * p * 1.4, z, p]
    }

    for (const q of pts) {
      if (q.tipo < 2) q.u = (q.u + q.v * dt * (ativo ? 2.2 : 1)) % 1
      // Branco entra (casca → núcleo); dourado sai (núcleo → casca). Apoio fica na borda.
      // Passa mais tempo perto da casca, para a esfera oca ficar bem desenhada.
      const r = q.tipo === 0 ? 1.02 - 0.78 * q.u * q.u : q.tipo === 1 ? 0.24 + 0.78 * Math.sqrt(q.u) : 1.05
      const f = forma(q.dx, q.dy, q.dz, agora)
      const [px, py, z, p] = projetar(q.dx * f, q.dy * f, q.dz * f, r)
      // Oca: a casca brilha mais; perto do núcleo apaga (o núcleo tem brilho próprio).
      const casca = Math.min(1, Math.max(0.15, (r - 0.2) / 0.6))
      const entra = q.tipo < 2 ? Math.min(1, q.u * 6, (1 - q.u) * 6) : 0.55
      const alfa = Math.min(1, (0.3 + (z + 1) * 0.36) * casca * entra * q.b)
      if (alfa < 0.02) continue
      const cor = COR[q.tipo]
      ctx.fillStyle = `rgba(${cor[0]},${cor[1]},${cor[2]},${alfa.toFixed(3)})`
      const s = (z > 0.2 ? 1.8 : 1.2) * p * 1.3
      ctx.fillRect(px - s / 2, py - s / 2, s, s)
    }

    // Núcleo branco brilhante, pulsando.
    const g = ctx.createRadialGradient(c, c, 0, c, c, R * 0.6)
    g.addColorStop(0, `rgba(255,252,245,${(0.95 * (ativo ? 1 : 0.9)).toFixed(2)})`)
    g.addColorStop(0.18, 'rgba(255,240,215,0.55)')
    g.addColorStop(0.5, 'rgba(245,185,66,0.16)')
    g.addColorStop(1, 'rgba(245,185,66,0)')
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, R * 0.6, 0, Math.PI * 2); ctx.fill()
    // Corpo da nuvem (volume quente por dentro) e borda azul fraca, como na referência "System check".
    const corpo = ctx.createRadialGradient(c - R * 0.1, c - R * 0.12, R * 0.1, c, c, R * 0.82)
    corpo.addColorStop(0, 'rgba(255,214,160,0.16)'); corpo.addColorStop(0.7, 'rgba(245,185,66,0.07)'); corpo.addColorStop(1, 'rgba(245,185,66,0)')
    ctx.fillStyle = corpo; ctx.beginPath(); ctx.arc(c, c, R * 0.82, 0, Math.PI * 2); ctx.fill()
    const borda = ctx.createRadialGradient(c + R * 0.12, c, R * 0.6, c, c, R * 0.95)
    borda.addColorStop(0, 'rgba(120,165,255,0)'); borda.addColorStop(0.75, 'rgba(120,165,255,0.07)'); borda.addColorStop(1, 'rgba(120,165,255,0)')
    ctx.fillStyle = borda; ctx.beginPath(); ctx.arc(c, c, R * 0.95, 0, Math.PI * 2); ctx.fill()

    // Nós pequenos na casca, ligados aos vizinhos por linhas finas (sem setas).
    const proj = nos.map(([dx, dy, dz]) => { const f = forma(dx, dy, dz, agora); return projetar(dx * f, dy * f, dz * f, 1) })
    ctx.lineWidth = 0.7
    for (let i = 0; i < proj.length; i++) {
      const a = proj[i]
      const viz = proj.map((b, j) => [j, Math.hypot(a[0] - b[0], a[1] - b[1])] as const).filter(([j]) => j !== i).sort((x, y) => x[1] - y[1]).slice(0, 2)
      for (const [j, d] of viz) {
        if (j < i || d > R * 0.75) continue
        const b = proj[j], al = Math.max(0, Math.min(a[2], b[2]) + 0.6) * 0.32
        ctx.strokeStyle = i % 3 === 0 ? `rgba(245,185,66,${al.toFixed(3)})` : `rgba(226,230,238,${al.toFixed(3)})`
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke()
      }
      const al = Math.max(0.1, Math.min(1, (a[2] + 1) * 0.55))
      ctx.fillStyle = i % 3 === 0 ? `rgba(255,214,140,${al.toFixed(3)})` : `rgba(255,255,255,${al.toFixed(3)})`
      ctx.beginPath(); ctx.arc(a[0], a[1], 1.7 * a[3] * 1.3, 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'
    })
  }, [tamanho])

  return (
    <canvas ref={tela} className="ar-esfera ar-nucleo-vivo" data-nucleo-vivo data-pensando={pensando || undefined}
      style={{ width: tamanho, height: tamanho, touchAction: 'none', cursor: 'grab' }}
      role="img" aria-label="Segundo Cérebro: arraste para explorar, clique no centro para abrir"
      onPointerDown={ev => { arrasto.current = { x: ev.clientX, y: ev.clientY }; vel.current = 0 }}
      onPointerMove={ev => {
        const a = arrasto.current; if (!a) return
        const dx = ev.clientX - a.x, dy = ev.clientY - a.y
        if (Math.abs(dx) + Math.abs(dy) > 4) aoArrastar?.()
        giro.current += dx * 0.009; vel.current = dx * 0.0006
        incl.current = Math.max(-0.9, Math.min(0.9, incl.current + dy * 0.005))
        a.x = ev.clientX; a.y = ev.clientY
      }}
      onPointerUp={() => { arrasto.current = null }}
      onPointerCancel={() => { arrasto.current = null }}
      onPointerLeave={() => { arrasto.current = null }}
    />
  )
}

type Filamento = { ang: number; len: number; fase: number; ouro: boolean; area: boolean; u: number; v: number; brilho: number }

/** Filamentos do núcleo até a órbita, com nó na ponta e partículas indo e voltando. */
export function CampoFilamentos({ pontos }: { pontos: Array<{ x: number; y: number }> }) {
  const tela = useRef<HTMLCanvasElement>(null)
  const pontosRef = useRef(pontos)
  useEffect(() => { pontosRef.current = pontos }, [pontos])

  useEffect(() => {
    const c = tela.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    const montar = () => {
      const r = c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = r.width, h = r.height
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const cx = w / 2, cy = h / 2
      // Os filamentos comuns param antes das áreas (as pontas desenham a "flor" em volta
      // do núcleo); só os das ramificações chegam até cada área.
      const dists = pontosRef.current.map(p => Math.hypot((p.x / 100) * w - cx, (p.y / 100) * h - cy))
      const lim = Math.max(80, (dists.length ? Math.min(...dists) : Math.min(w, h) * 0.45) - 40)
      const borda = () => lim
      const qtd = w > 600 ? 260 : 150
      const fil: Filamento[] = Array.from({ length: qtd }, () => {
        const ang = Math.random() * Math.PI * 2
        return { ang, len: borda() * (Math.random() < 0.8 ? 0.86 + Math.random() * 0.14 : 0.55 + Math.random() * 0.3), fase: Math.random() * 6.28, ouro: Math.random() < 0.2, area: false, u: Math.random(), v: 0.00005 + Math.random() * 0.00007, brilho: 0.5 + Math.random() * 0.5 }
      })
      // Ramificações até cada área: 3 filamentos mais fortes por área.
      for (const p of pontosRef.current) {
        const nx = (p.x / 100) * w, ny = (p.y / 100) * h
        const ang = Math.atan2(ny - cy, nx - cx), d = Math.hypot(nx - cx, ny - cy) - 30
        for (let k = 0; k < 3; k++) fil.push({ ang: ang + (k - 1) * 0.025, len: d, fase: Math.random() * 6.28, ouro: k === 1, area: true, u: Math.random(), v: 0.00008 + Math.random() * 0.00005, brilho: 1 })
      }
      e = { w, h, fil }
    }
    let e: { w: number; h: number; fil: Filamento[] } = { w: 0, h: 0, fil: [] }
    montar()
    const ro = new ResizeObserver(montar)
    ro.observe(c)
    const parar = iniciarLaco(c, (agora) => {
    const { w, h, fil } = e
    ctx.clearRect(0, 0, w, h)
    const cx = w / 2, cy = h / 2
    const r0 = Math.min(w, h) * 0.1
    ctx.globalCompositeOperation = 'lighter'
    // Fundo: prata no centro e vermelho bem sutil (visual do sistema).
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.55)
    g.addColorStop(0, 'rgba(236,236,239,0.06)'); g.addColorStop(0.55, 'rgba(255,70,70,0.03)'); g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)

    const PASSOS = 14
    const ponto = (f: Filamento, k: number): [number, number] => {
      const s = k / PASSOS
      const r = r0 + (f.len - r0) * s
      // Curva viva: torce perto do núcleo (vórtice) e balança na ponta.
      const a = f.ang + (1 - s) * 0.32 + Math.sin(agora * 0.00032 + f.fase) * 0.09 * Math.pow(s, 1.3) * (f.area ? 0.25 : 1)
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
    }
    // Casca da esfera grande: pontas vizinhas ligadas por linhas finas (rede de nós, sem setas).
    const pontas = fil.filter(f => !f.area).map(f => ({ f, p: ponto(f, PASSOS) })).sort((a, b) => a.f.ang - b.f.ang)
    ctx.lineWidth = 0.5
    for (let i = 0; i < pontas.length; i++) {
      const a = pontas[i], b = pontas[(i + 1) % pontas.length]
      if (Math.abs(a.f.len - b.f.len) > a.f.len * 0.12) continue
      ctx.strokeStyle = a.f.ouro || b.f.ouro ? 'rgba(245,185,66,0.16)' : 'rgba(226,230,238,0.12)'
      ctx.beginPath(); ctx.moveTo(a.p[0], a.p[1]); ctx.lineTo(b.p[0], b.p[1]); ctx.stroke()
    }
    for (const f of fil) {
      const al = (f.area ? 0.3 : 0.07 + 0.14 * f.brilho)
      ctx.strokeStyle = f.ouro ? `rgba(245,185,66,${(al * 0.95).toFixed(3)})` : `rgba(226,230,238,${al.toFixed(3)})`
      ctx.lineWidth = f.area ? 0.9 : 0.6
      ctx.beginPath()
      for (let k = 0; k <= PASSOS; k++) { const [x, y] = ponto(f, k); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y) }
      ctx.stroke()
      if (!f.area) {
        const [tx, ty] = ponto(f, PASSOS)
        const pis = 0.65 + 0.35 * Math.sin(agora * 0.002 + f.fase)
        ctx.fillStyle = f.ouro ? `rgba(255,205,120,${(0.75 * pis * f.brilho).toFixed(3)})` : `rgba(255,255,255,${(0.7 * pis * f.brilho).toFixed(3)})`
        ctx.beginPath(); ctx.arc(tx, ty, 1.3 + f.brilho * 0.8, 0, Math.PI * 2); ctx.fill()
        ctx.globalAlpha = 0.18 * pis; ctx.beginPath(); ctx.arc(tx, ty, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1
      }
      // Partícula viajando: branca para dentro, dourada para fora.
      const u = (agora * f.v + f.u) % 1
      const s = f.ouro ? u : 1 - u
      const k = s * PASSOS, k0 = Math.floor(k), k1 = Math.min(PASSOS, k0 + 1)
      const [x0, y0] = ponto(f, k0), [x1, y1] = ponto(f, k1)
      const fr = k - k0, px = x0 + (x1 - x0) * fr, py = y0 + (y1 - y0) * fr
      const af = Math.min(1, s * 5, (1 - s) * 5) * (f.area ? 1 : 0.8)
      ctx.fillStyle = f.ouro ? `rgba(245,185,66,${af.toFixed(3)})` : `rgba(244,242,236,${af.toFixed(3)})`
      ctx.beginPath(); ctx.arc(px, py, f.area ? 1.9 : 1.3, 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'
    })
    return () => { parar(); ro.disconnect() }
  }, [pontos.length])

  return <canvas ref={tela} className="ar-ck-cerebro" aria-hidden data-camada-cerebro data-filamentos />
}
