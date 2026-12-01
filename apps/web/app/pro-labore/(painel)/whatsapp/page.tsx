'use client'

// WhatsApp (antes "Assistente Comercial"): conversas, robô, estoque, follow
// e roteiro do número de cada vendedor. A Central de Inteligência da gestão
// fica em Análise.
// ?aba=estoque é a aba Produtos (Vitrine): abre só a vitrine, com o próprio
// título e item do menu, em vez das Conversas com a seção Estoque marcada (01/12).
import { useSearchParams } from 'next/navigation'
import { WhatsApp } from '../assistente/_componentes/WhatsApp'
import { Vitrine } from '../assistente/_componentes/Vitrine'

export default function ProLaboreWhatsAppPage() {
  const vitrine = useSearchParams().get('aba') === 'estoque'
  return vitrine ? <Vitrine /> : <WhatsApp />
}
