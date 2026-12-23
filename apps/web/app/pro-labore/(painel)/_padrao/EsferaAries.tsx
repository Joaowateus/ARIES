'use client'

// Esfera de partículas da área Inteligência (referência do João, 17/12): metade de cima
// em brasa (laranja), metade de baixo em prata, miolo escuro. Canvas 2D, sem WebGL.
// - Gira devagar; "pensando" acelera e pulsa enquanto o ARIES responde.
// - Com "reduzir movimento" no sistema, desenha um quadro parado.
// - Para de desenhar fora da tela e com a aba do navegador escondida.
// - Cores vêm de --intel-quente e --intel-frio (o tema claro escurece a prata).
// - Modo centro (23/12, reels do João): esfera oca viva de partículas brancas
//   (conhecimento bruto) e amarelas/douradas (melhorado pelo centro), vórtice,
//   nós pequenos ligados por linhas finas, pulso contínuo e arrastar para
//   explorar. Azul/vermelho só como brilho de apoio, sem quebrar a paleta.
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

export function EsferaAries({ tamanho = 220, pensando = false, rotulo = 'ARIES', centro = false, aoArrastar }: { tamanho?: number; pensando?: boolean; rotulo?: string; centro?: boolean; aoArrastar?: () => void }) {
  const tela = useRef<HTMLCanvasElement>(null)
  const pensandoRef = useRef(pensando)
  useEffect(() => { pensandoRef.current = pensando }, [pensando])
  // Arrastar para explorar (reel 2): deslocamento soma à rotação/inclinação.
  const giroExtra = useRef(0), inclExtra = useRef(0), arrasto = useRef<{ x: number; y: number; moveu: boolean } | null>(null)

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
    if (centro) for (const p of pts) { const d = Math.hypot(p.x, p.y, p.z) || 1; const oca = 0.86 + (d - 0.78) * 0.55; p.x = p.x / d * oca; p.y = p.y / d * oca; p.z = p.z / d * oca }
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
      const pulso = reduzir.matches ? 1 : ativo ? 1 + Math.sin(agora / 260) * 0.025 : centro ? 1 + Math.sin(agora / 900) * 0.014 : 1
      const c = tamanho / 2, raio = tamanho * 0.42 * pulso
      ctx.clearRect(0, 0, tamanho, tamanho)
      ctx.globalCompositeOperation = somar ? 'lighter' : 'source-over'
      const cos = Math.cos(angulo + giroExtra.current), sen = Math.sin(angulo + giroExtra.current), incl = 0.28 + inclExtra.current, ci = Math.cos(incl), si = Math.sin(incl)
      const nos: Array<[number, number, number]> = []
      let indice = 0
      for (const p of pts) {
        indice++
        // Vórtice do centro: a casca torce conforme a altura, como nuvem viva.
        const torce = centro && !reduzir.matches ? Math.sin(agora / 2400) * 0.16 * p.y : 0
        const ct = Math.cos(torce), st = Math.sin(torce)
        const bx = p.x * ct - p.z * st, bz = p.x * st + p.z * ct
        const x = bx * cos - bz * sen
        let z = bx * sen + bz * cos
        const y = p.y * ci - z * si
        z = p.y * si + z * ci
        const persp = 1 / (1.9 - z * 0.55)
        const px = c + x * raio * persp * 1.45, py = c + y * raio * persp * 1.45
        // topo (y<0 na tela) em brasa, base em prata, faixa do meio apagada
        const altura = -p.y
        const mistura = Math.min(1, Math.max(0, (altura + 0.04) / 0.22))
        let r = frio[0] + (quente[0] - frio[0]) * mistura, g = frio[1] + (quente[1] - frio[1]) * mistura, b = frio[2] + (quente[2] - frio[2]) * mistura
        if (centro) {
          // Branco = bruto entrando; dourado = melhorado; apoio azul/vermelho raro.
          if (p.t < 0.42) { r = 244; g = 241; b = 234 }
          else if (p.t < 0.92) { r = 245; g = 185; b = 66 }
          else if (p.t < 0.97) { r = 120; g = 165; b = 255 }
          else { r = 255; g = 90; b = 90 }
        }
        const meio = (1 - Math.exp(-Math.pow(altura * 4.6, 2)) * 0.92) * (0.7 + 0.65 * Math.abs(altura))
        const brilho = reduzir.matches ? 1 : 0.75 + 0.25 * Math.sin(agora / 700 + p.t * 6.28)
        const alfa = Math.min(1, Math.max(0, (0.42 + (z + 1) * 0.36) * meio * p.b * brilho * (1 + mistura * 0.7)))
        if (alfa < 0.03) continue
        ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${alfa.toFixed(3)})`
        const s = (z > 0.3 ? 1.9 : 1.3) * persp * 1.25
        ctx.fillRect(px, py, s, s)
        if (centro && indice % 150 === 0 && z > -0.2) nos.push([px, py, alfa])
      }
      if (centro && nos.length > 1) {
        // Nós ligados por linhas finas (grafo do reel 3), sem setas.
        ctx.lineWidth = 0.6
        for (let i = 0; i < nos.length; i++) {
          const a = nos[i], b2 = nos[(i + 1) % nos.length]
          ctx.strokeStyle = `rgba(245,185,66,${(Math.min(a[2], b2[2]) * 0.28).toFixed(3)})`
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke()
          ctx.fillStyle = `rgba(255,240,210,${Math.min(1, a[2] + 0.25).toFixed(3)})`
          ctx.beginPath(); ctx.arc(a[0], a[1], 2.1, 0, Math.PI * 2); ctx.fill()
        }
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
  }, [tamanho, centro])

  return (
    <canvas ref={tela} className="ar-esfera" data-pensando={pensando || undefined} data-centro-vivo={centro || undefined}
      style={{ width: tamanho, height: tamanho, touchAction: centro ? 'none' : undefined, cursor: centro ? 'grab' : undefined }}
      role="img" aria-label={pensando ? `${rotulo} está pensando` : rotulo}
      onPointerDown={centro ? e => { arrasto.current = { x: e.clientX, y: e.clientY, moveu: false } } : undefined}
      onPointerMove={centro ? e => {
        const a = arrasto.current; if (!a) return
        const dx = e.clientX - a.x, dy = e.clientY - a.y
        if (Math.abs(dx) + Math.abs(dy) > 6) { a.moveu = true; aoArrastar?.() }
        giroExtra.current += dx * 0.008
        inclExtra.current = Math.max(-0.7, Math.min(0.7, inclExtra.current + dy * 0.004))
        a.x = e.clientX; a.y = e.clientY
      } : undefined}
      onPointerUp={centro ? () => { arrasto.current = null } : undefined}
      onPointerLeave={centro ? () => { arrasto.current = null } : undefined}
    />
  )
}
