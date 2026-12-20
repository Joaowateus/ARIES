'use client'

// WhatsApp (antes "Assistente Comercial"): conversas, robô, estoque, follow
// e roteiro do número de cada vendedor. A Central de Inteligência da gestão
// fica em Análise.
// ?aba=estoque é a aba Produtos (Vitrine): abre só a vitrine, com o próprio
// título e item do menu, em vez das Conversas com a seção Estoque marcada (01/12).
// ?aba=fluxos abre direto os Fluxos padrão de atendimento (leitura da equipe,
// sem depender da conexão do WhatsApp); dentro de Conversas é a sub-aba
// "Fluxos padrão".
import { useSearchParams } from 'next/navigation'
import { WhatsApp } from '../assistente/_componentes/WhatsApp'
import { Vitrine } from '../assistente/_componentes/Vitrine'
import { FluxosPadrao } from '../assistente/_componentes/FluxosPadrao'

export default function ProLaboreWhatsAppPage() {
  const aba = useSearchParams().get('aba')
  if (aba === 'estoque') return <Vitrine />
  if (aba === 'fluxos') return <FluxosPadrao />
  return <WhatsApp />
}
