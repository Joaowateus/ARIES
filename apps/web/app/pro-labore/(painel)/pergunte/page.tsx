'use client'

// PDF 04 · Pergunte ao ARIES como aba: o chat da operação, com a Lente à direita.
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { abaPorChave } from '@/lib/abasAries'
import { Cabecalho } from '../_padrao/Padrao'
import { PergunteChat } from '../_padrao/PergunteChat'
import { useSegundoCerebro } from '../_padrao/SegundoCerebro'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'

function Conteudo() {
  const params = useSearchParams()
  const q = params.get('q') ?? undefined
  const { usuario } = useProLaboreAuth()
  const cerebro = useSegundoCerebro()
  const soCerebroHome = cerebro && usuario?.papel === 'DONO' && params.get('cerebro') !== 'antigo' && !q
  const aba = abaPorChave('pergunte')!
  return (
    <div>
      {!soCerebroHome && <Cabecalho aba={aba} />}
      {/* Anotações que ensinam, Muse e "Como o ARIES responde" foram para Configurações → Meu ARIES (18/12). */}
      <PergunteChat inicial={q} />
    </div>
  )
}
export default function PerguntePage() { return <Suspense fallback={null}><Conteudo /></Suspense> }
