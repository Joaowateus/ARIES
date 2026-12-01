'use client'

// Números do topo do Tráfego (redesign Vercel, 01/12): calculados no PERÍODO
// escolhido, com a variação contra o período anterior. Substituem os cartões
// do mês (que ficavam em "—" nos primeiros dias, antes do gasto chegar).
// A cor da variação diz se MELHOROU ou PIOROU, não se subiu ou desceu.
import type { AnaliseTrafego } from '@/lib/proLaboreApi'
import { moeda, num, pct } from './formato'

type Bom = 'sobe' | 'desce' | 'neutro'

function variacao(atual: number | null, anterior: number | null, bom: Bom) {
  if (atual == null || anterior == null || anterior === 0) return null
  const v = atual / anterior - 1
  if (Math.abs(v) < 0.005) return { texto: '= estável', classe: 'neutro' }
  const sobe = v > 0
  const classe = bom === 'neutro' ? 'neutro' : sobe === (bom === 'sobe') ? 'melhor' : 'pior'
  return { texto: `${sobe ? '▲' : '▼'} ${pct(Math.abs(v), Math.abs(v) < 0.1 ? 1 : 0)}`, classe }
}

function Heroi({ nome, valor, atual, anterior, bom, nota }: { nome: string; valor: string; atual: number | null; anterior: number | null; bom: Bom; nota: string }) {
  const v = variacao(atual, anterior, bom)
  return (
    <div className="pl-tf-heroi">
      <span className="pl-tf-heroi-nome">{nome}</span>
      <b className="pl-tf-heroi-valor">{valor}</b>
      <span className="pl-tf-heroi-pe">
        {v && <span className={`pl-tf-heroi-var ${v.classe}`}>{v.texto}</span>}
        <span>{v ? 'vs. período anterior' : nota}</span>
      </span>
    </div>
  )
}

export default function Herois({ analise }: { analise: AnaliseTrafego }) {
  const { totais: t, totaisAnterior: ta, derivadas: d, derivadasAnterior: da, crm } = analise
  const c = analise.conta.moeda
  const custoAnt = crm.leadsAnterior ? ta.gasto / crm.leadsAnterior : null
  return (
    <section className="pl-tf-herois" aria-label="Números do período" data-herois-trafego>
      <Heroi nome="Investimento" valor={moeda(t.gasto, c)} atual={t.gasto} anterior={ta.gasto} bom="neutro" nota="no período" />
      {crm.leads != null && <Heroi nome="Leads no CRM" valor={num(crm.leads)} atual={crm.leads} anterior={crm.leadsAnterior} bom="sobe" nota={crm.somenteTrafego ? 'marcados como Tráfego' : 'todos os cadastrados'} />}
      {crm.leads != null && <Heroi nome="Custo por lead (CRM)" valor={moeda(crm.custoReal, c)} atual={crm.custoReal} anterior={custoAnt} bom="desce" nota="investimento ÷ leads no CRM" />}
      {t.conversas > 0 && <Heroi nome="Custo por conversa" valor={moeda(d.custoConversa, c)} atual={d.custoConversa} anterior={da.custoConversa} bom="desce" nota={`${num(t.conversas)} conversas no WhatsApp`} />}
      {t.conversas === 0 && t.leads > 0 && <Heroi nome="Custo por lead (Meta)" valor={moeda(d.cpl, c)} atual={d.cpl} anterior={da.cpl} bom="desce" nota={`${num(t.leads)} leads de formulário`} />}
    </section>
  )
}
