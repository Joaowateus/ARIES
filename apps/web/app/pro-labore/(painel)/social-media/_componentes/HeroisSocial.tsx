'use client'

// Números do topo do Social Media (redesign Vercel, 01/12): do PERÍODO escolhido.
// Substituem os cartões do mês, que ficavam em 0 nos primeiros dias.
import type { AnaliseSocialMedia } from '@/lib/proLaboreApi'

type Analise = Extract<AnaliseSocialMedia, { conectado: true }>
const n = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('pt-BR'))
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

export default function HeroisSocial({ analise }: { analise: Analise }) {
  const k = analise.kpis
  const rv = analise.relacaoVendas
  const conv = rv.leadsGerados > 0 ? (rv.leadsGanhos / rv.leadsGerados) * 100 : null
  const cartoes = [
    { nome: 'Publicações no feed', valor: n(k.publicacoes.atual), pe: `${k.publicacoes.anterior.toLocaleString('pt-BR')} no período anterior${k.stories.atual ? ` · e ${n(k.stories.atual)} stories` : ''}` },
    { nome: 'Leads gerados', valor: n(rv.leadsGerados), pe: 'canal Orgânico no CRM' },
    { nome: 'Vendas', valor: n(rv.leadsGanhos), pe: conv != null ? `${conv.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% dos leads${rv.valorNegociadoTotal ? ` · ${brl(rv.valorNegociadoTotal)}` : ''}` : 'sem leads no período' },
    { nome: 'Alcance único', valor: n(analise.funil.alcanceUnico), pe: analise.funil.alcanceUnico == null ? (analise.funil.alcanceUnicoMotivo ?? 'sem dado') : 'contas diferentes no período' },
  ]
  return (
    <section className="pl-tf-herois" aria-label="Números do período" data-herois-social>
      {cartoes.map(c => (
        <div key={c.nome} className="pl-tf-heroi">
          <span className="pl-tf-heroi-nome">{c.nome}</span>
          <b className="pl-tf-heroi-valor">{c.valor}</b>
          <span className="pl-tf-heroi-pe"><span>{c.pe}</span></span>
        </div>
      ))}
    </section>
  )
}
