'use client'

// Interrogação explicativa única por card/bloco (regra do João, 17/12/2026 — regras-design-sistema.md):
// UM "?" no cantinho do título, nunca em botão/chip/rodapé. O tooltip explica o bloco inteiro:
// o que mostra, como ler, qual decisão gera e o que cada botão do bloco faz.
// Abre no hover, no foco do teclado e no toque/clique; fecha com Esc, clique fora ou ao sair.
// Clicar no "?" nunca dispara a ação ao lado (stopPropagation) e o tooltip é preso à tela (clamp).
import { useEffect, useId, useRef, useState } from 'react'

export function Ajuda({ titulo, texto }: { titulo: string; texto: string }) {
  const [aberto, setAberto] = useState(false)
  const [fixo, setFixo] = useState(false) // aberto por clique/toque: só fecha com Esc, clique fora ou novo clique
  const [deslocamento, setDeslocamento] = useState(0)
  const [paraCima, setParaCima] = useState(false)
  const raiz = useRef<HTMLSpanElement>(null)
  const balao = useRef<HTMLSpanElement>(null)
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')

  // Mantém o balão dentro da tela: desloca na horizontal e vira para cima perto do rodapé.
  useEffect(() => {
    if (!aberto || !balao.current) return
    const r = balao.current.getBoundingClientRect()
    const margem = 8
    let d = 0
    if (r.right > window.innerWidth - margem) d = window.innerWidth - margem - r.right
    if (r.left + d < margem) d = margem - r.left
    setDeslocamento(d)
    setParaCima(r.bottom > window.innerHeight - margem && r.top > r.height + margem)
  }, [aberto, texto])

  useEffect(() => {
    if (!aberto) return
    const fora = (e: PointerEvent) => { if (!raiz.current?.contains(e.target as Node)) { setAberto(false); setFixo(false) } }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAberto(false); setFixo(false) } }
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', tecla) }
  }, [aberto])

  const fecharSeNaoFixo = () => { if (!fixo) setAberto(false) }
  return (
    <span
      ref={raiz}
      className="hp-ajuda"
      onMouseEnter={() => setAberto(true)}
      onMouseLeave={fecharSeNaoFixo}
      onFocus={() => setAberto(true)}
      onBlur={fecharSeNaoFixo}
    >
      <button
        type="button"
        className="hp-ajuda-btn"
        aria-label={`O que é: ${titulo}`}
        aria-expanded={aberto}
        aria-describedby={aberto ? id : undefined}
        onClick={e => {
          e.stopPropagation()
          e.preventDefault()
          if (fixo) { setFixo(false); setAberto(false) } else { setFixo(true); setAberto(true) }
        }}
      >
        ?
      </button>
      {aberto && (
        <span
          ref={balao}
          id={id}
          role="tooltip"
          className={`hp-ajuda-balao${paraCima ? ' para-cima' : ''}`}
          style={{ transform: `translateX(${deslocamento}px)` }}
          onClick={e => e.stopPropagation()}
        >
          {texto}
        </span>
      )}
    </span>
  )
}
