'use client'

// Esfera de partículas da área Inteligência (referência do João, 17/12): metade de cima
// em brasa (laranja), metade de baixo em prata, miolo escuro. Canvas 2D, sem WebGL.
// - Gira devagar; "pensando" acelera e pulsa enquanto o ARIES responde.
// - Com "reduzir movimento" no sistema, desenha um quadro parado.
// - Para de desenhar fora da tela e com a aba do navegador escondida.
// - Cores vêm de --intel-quente e --intel-frio (o tema claro escurece a prata).
import { useEffect, useRef } from 'react'

type Ponto = { x: number; y: number; z: number; t: number; b: number }

function pontosDaEsfera(n: number): Ponto[] {
  const pts: Ponto[] = []
  const ouro = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2
    const r = Math.sqrt(1 - y * y)
    const a = i * ouro
    // casca com espessura: um pouco de dispersão para dentro, como poeira
    const casca = 1 - Math.pow(Math.random(), 3) * 0.22
    pts.push({ x: Math.cos(a) * r * casca, y: y * casca, z: Math.sin(a) * r * casca, t: Math.random(), b: 0.55 + Math.random() * 0.45 })
  }
  return pts
}

function corRgb(css: string, reserva: [number, number, number]): [number, number, number] {
  const m = css.trim().match(/^#([0-9a-f]{6})$/i)
  if (!m) return reserva
  const v = parseInt(m[1], 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

export function EsferaAries({ tamanho = 220, pensando = false, rotulo = 'ARIES' }: { tamanho?: number; pensando?: boolean; rotulo?: string }) {
  const tela = useRef<HTMLCanvasElement>(null)
  const pensandoRef = useRef(pensando)
  useEffect(() => { pensandoRef.current = pensando }, [pensando])

  useEffect(() => {
    const canvas = tela.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(tamanho * dpr)
    canvas.height = Math.round(tamanho * dpr)
    ctx.scale(dpr, dpr)
    const n = tamanho >= 200 ? 4200 : 1400
    const pts = pontosDaEsfera(n)
    const estilo = getComputedStyle(canvas)
    const quente = corRgb(estilo.getPropertyValue('--intel-quente'), [255, 150, 70])
    const frio = corRgb(estilo.getPropertyValue('--intel-frio'), [236, 236, 239])
    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)')
    const somar = frio[0] + frio[1] + frio[2] > 540 // fundo escuro: partículas somam luz
    let angulo = 0.6, ultimo = performance.now(), quadro = 0, visivel = true

    const desenhar = (agora: number) => {
      const dt = Math.min(64, agora - ultimo); ultimo = agora
      const ativo = pensandoRef.current
      if (!reduzir.matches) angulo += dt * (ativo ? 0.0012 : 0.00022)
      const pulso = ativo && !reduzir.matches ? 1 + Math.sin(agora / 260) * 0.025 : 1
      const c = tamanho / 2, raio = tamanho * 0.42 * pulso
      ctx.clearRect(0, 0, tamanho, tamanho)
      ctx.globalCompositeOperation = somar ? 'lighter' : 'source-over'
      const cos = Math.cos(angulo), sen = Math.sin(angulo), incl = 0.28, ci = Math.cos(incl), si = Math.sin(incl)
      for (const p of pts) {
        const x = p.x * cos - p.z * sen
        let z = p.x * sen + p.z * cos
        const y = p.y * ci - z * si
        z = p.y * si + z * ci
        const persp = 1 / (1.9 - z * 0.55)
        const px = c + x * raio * persp * 1.45, py = c + y * raio * persp * 1.45
        // topo (y<0 na tela) em brasa, base em prata, faixa do meio apagada
        const altura = -p.y
        const mistura = Math.min(1, Math.max(0, (altura + 0.04) / 0.22))
        const r = frio[0] + (quente[0] - frio[0]) * mistura, g = frio[1] + (quente[1] - frio[1]) * mistura, b = frio[2] + (quente[2] - frio[2]) * mistura
        const meio = (1 - Math.exp(-Math.pow(altura * 4.6, 2)) * 0.92) * (0.7 + 0.65 * Math.abs(altura))
        const brilho = reduzir.matches ? 1 : 0.75 + 0.25 * Math.sin(agora / 700 + p.t * 6.28)
        const alfa = Math.min(1, Math.max(0, (0.42 + (z + 1) * 0.36) * meio * p.b * brilho * (1 + mistura * 0.7)))
        if (alfa < 0.03) continue
        ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${alfa.toFixed(3)})`
        const s = (z > 0.3 ? 1.9 : 1.3) * persp * 1.25
        ctx.fillRect(px, py, s, s)
      }
      if (!reduzir.matches && visivel && !document.hidden) quadro = requestAnimationFrame(desenhar)
    }
    const retomar = () => { cancelAnimationFrame(quadro); ultimo = performance.now(); quadro = requestAnimationFrame(desenhar) }
    const obs = new IntersectionObserver(([e]) => { visivel = e.isIntersecting; if (visivel) retomar() })
    obs.observe(canvas)
    const aoMudarAba = () => { if (!document.hidden) retomar() }
    document.addEventListener('visibilitychange', aoMudarAba)
    reduzir.addEventListener('change', retomar)
    retomar()
    return () => { cancelAnimationFrame(quadro); obs.disconnect(); document.removeEventListener('visibilitychange', aoMudarAba); reduzir.removeEventListener('change', retomar) }
  }, [tamanho])

  return <canvas ref={tela} className="ar-esfera" data-pensando={pensando || undefined} style={{ width: tamanho, height: tamanho }} role="img" aria-label={pensando ? `${rotulo} está pensando` : rotulo} />
}
