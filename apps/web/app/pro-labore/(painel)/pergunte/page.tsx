'use client'

// PDF 04 · Pergunte ao ARIES como aba: o chat da operação, com a Lente à direita.
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { abaPorChave } from '@/lib/abasAries'
import { Cabecalho } from '../_padrao/Padrao'
import { PergunteChat } from '../_padrao/PergunteChat'

function Conteudo() {
  const q = useSearchParams().get('q') ?? undefined
  const aba = abaPorChave('pergunte')!
  return (
    <div>
      <Cabecalho aba={aba} />
      {/* Anotações que ensinam, Muse e "Como o ARIES responde" foram para Configurações → Meu ARIES (18/12). */}
      <PergunteChat inicial={q} />
    </div>
  )
}
export default function PerguntePage() { return <Suspense fallback={null}><Conteudo /></Suspense> }
