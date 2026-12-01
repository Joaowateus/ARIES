'use client'

// PDF 04 · 4.1 Abas novas do menu sem tela própria ainda: entram com o que já
// existe hoje (links para onde o trabalho é feito) e com os números do
// dicionário; o restante fica como ponto de extensão, sinalizado na tela.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'
import { proLaboreApi, telasApi } from '@/lib/proLaboreApi'
import { abaPorChave } from '@/lib/abasAries'
import { Agora, Cabecalho, Detalhes, Lente, TelaVazia, fmtValor } from '../../_padrao/Padrao'

const CONTEUDO: Record<string, { hoje: Array<{ texto: string; href: string }>; extensao: string }> = {
  'estoque-demanda': {
    hoje: [{ texto: 'Motos do estoque (Conversas › Estoque)', href: '/pro-labore/whatsapp' }, { texto: 'Estoque no espaço do Social Media', href: '/pro-labore/sm/estoque' }, { texto: 'Modelos que os clientes pedem (CRM)', href: '/pro-labore/leads' }],
    extensao: 'Para mostrar o que está parado e ligar cada moto aos leads interessados, faltam duas regras que precisam da aprovação do dono: o que conta como moto parada e como uma moto fica ligada a um lead.',
  },
  'pos-venda': {
    hoje: [{ texto: 'Etapas de pós-venda de cada cliente (CRM, oportunidades vendidas)', href: '/pro-labore/leads' }, { texto: 'Atividades de entrega e revisão', href: '/pro-labore/atividades' }],
    extensao: 'Os pedidos de indicação e as regras detalhadas do pós-venda ainda precisam da aprovação do dono.',
  },
  'origem-vendas': {
    hoje: [{ texto: 'Funil mensal e gastos com anúncio (Indicadores)', href: '/pro-labore/indicadores' }, { texto: 'Campanhas e anúncios (Tráfego)', href: '/pro-labore/trafego' }],
    extensao: 'O custo por venda de cada origem entra quando os detectores de Marketing forem ligados.',
  },
  'metas-premissas': {
    hoje: [{ texto: 'Meta anual, metas e tetos (Configurações)', href: '/pro-labore/configuracoes' }, { texto: 'Premissas da jornada, régua e detectores (Configurações)', href: '/pro-labore/configuracoes#detectores' }],
    extensao: 'Toda mudança de meta e premissa é aprovada pelo dono e fica no histórico.',
  },
  playbook: {
    hoje: [{ texto: 'Roteiro do robô e respostas prontas (Conversas)', href: '/pro-labore/whatsapp' }],
    extensao: 'O playbook completo da loja ainda não foi definido.',
  },
}

export default function AbaExtensaoPage() {
  const { chave } = useParams<{ chave: string }>()
  const router = useRouter()
  const { usuario } = useProLaboreAuth()
  // PDF 07: a Base de conhecimento virou a Central de Conhecimento (o link antigo continua valendo).
  useEffect(() => { if (chave === 'base-conhecimento') router.replace('/pro-labore/aba/central-conhecimento?sub=comercial') }, [chave, router])
  if (chave === 'base-conhecimento') return <p className="pl-hint">Abrindo a Central de Conhecimento…</p>
  const aba = abaPorChave(chave)
  const c = CONTEUDO[chave]
  if (!aba || !c) return <TelaVazia titulo="Aba não encontrada" passo={<Link className="pl-btn" href="/pro-labore/hoje">Voltar ao Hoje</Link>} />
  return (
    <div data-aba-extensao={chave}>
      <Cabecalho aba={aba} />
      {/* Moldura padrão (redesign 26/11): números numa faixa e a Lente numa linha; o trabalho na largura toda. */}
      <div className="ar-tela-larga ar-tela-compacta">
        {aba.numeros.length > 0 ? <div className="ar-faixa"><Agora chaves={aba.numeros} compacta /><Lente aba={aba.lente} compacta /></div> : <Lente aba={aba.lente} compacta />}
        <div className="ar-trabalho">
          <div className="ar-fila-grupo">O que já existe hoje</div>
          <ul className="ar-fila">{c.hoje.map(l => (
            <li key={l.href + l.texto} className="ar-fila-item"><div className="ar-fila-titulo">{l.texto}</div><Link className="pl-btn" href={l.href}>Abrir</Link></li>
          ))}</ul>
          {chave === 'metas-premissas' && usuario?.papel === 'DONO' && <OrcamentoAnuncio />}
          {/* Texto para quem usa a tela (01/12): sai o termo interno "ponto de extensão". */}
          <div className="ar-vazio" style={{ marginTop: 14, textAlign: 'left' }} data-ponto-extensao><b>{chave === 'metas-premissas' ? 'Como funciona.' : 'O que falta.'}</b> {c.extensao}</div>
          <Detalhes titulo="Sobre esta aba"><p style={{ margin: 0 }}>Para: {aba.paraQuem}. Pergunta: {aba.pergunta} Ação principal: {aba.acaoPrincipal}.</p></Detalhes>
        </div>
      </div>
    </div>
  )
}

// Orçamento de anúncio planejado do mês (o Hoje do gestor de tráfego compara o gasto com ele).
function OrcamentoAnuncio() {
  const [atual, setAtual] = useState<number | null | undefined>(undefined)
  const [valor, setValor] = useState(''), [just, setJust] = useState(''), [msg, setMsg] = useState<string | null>(null)
  useEffect(() => { telasApi.orcamentoAnuncio().then(r => setAtual(r.orcamentoAnuncioMensal)).catch(() => setAtual(null)) }, [])
  // Sugestão (01/12): a projeção do mês que o Tráfego já calcula, arredondada para cima
  // em centenas. Só preenche o campo; quem salva (e justifica) continua sendo o dono.
  const [sugestao, setSugestao] = useState<{ valor: number; projecao: number; diario: number | null } | null>(null)
  useEffect(() => {
    let vivo = true
    const h = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
    proLaboreApi.trafego.conta()
      .then(c => c.conectada ? proLaboreApi.trafego.analise({ inicio: `${h.slice(0, 8)}01`, fim: h }) : null)
      .then(a => { const r = a?.ritmoMes; if (vivo && r && r.projecao > 0) setSugestao({ valor: Math.ceil(r.projecao / 100) * 100, projecao: r.projecao, diario: r.orcamentoDiarioAtivo }) })
      .catch(() => undefined)
    return () => { vivo = false }
  }, [])
  async function salvar() {
    const v = valor.trim() ? Number(valor.replace(/\./g, '').replace(',', '.')) : null
    if (v != null && (!Number.isFinite(v) || v < 0)) { setMsg('Valor inválido'); return }
    try { const r = await telasApi.salvarOrcamentoAnuncio(v, just); setAtual(r.orcamentoAnuncioMensal); setValor(''); setJust(''); setMsg('Salvo, com o histórico.') } catch (e) { setMsg(e instanceof Error ? e.message : 'Não foi possível salvar') }
  }
  return (
    <section className="pl-card" style={{ marginTop: 14 }} data-orcamento-anuncio>
      <b>Orçamento de anúncio do mês</b>
      <p className="pl-hint" style={{ margin: '4px 0 8px' }}>Atual: {atual === undefined ? '…' : atual == null ? 'não definido' : fmtValor(atual, 'BRL')}. O Hoje do gestor de tráfego compara o gasto do mês com este valor.</p>
      {sugestao && atual !== sugestao.valor && (
        <div className="pl-orc-sugestao" data-orcamento-sugestao>
          <span><b>Sugestão: {fmtValor(sugestao.valor, 'BRL')}.</b> No ritmo atual o Tráfego projeta {fmtValor(sugestao.projecao, 'BRL')} para o mês{sugestao.diario ? ` (${fmtValor(sugestao.diario, 'BRL')}/dia de orçamento ativo)` : ''}.</span>
          <button type="button" className="pl-btn" onClick={() => { setValor(String(sugestao.valor)); if (!just.trim()) setJust('Sugestão do ARIES: projeção do mês no Tráfego') }}>Usar {fmtValor(sugestao.valor, 'BRL')}</button>
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input className="pl-input" style={{ width: 160 }} inputMode="decimal" placeholder="Novo valor (R$)" value={valor} onChange={e => setValor(e.target.value)} aria-label="Orçamento do mês" />
        <input className="pl-input" style={{ flex: 1, minWidth: 200 }} placeholder="Por que mudou" value={just} onChange={e => setJust(e.target.value)} aria-label="Justificativa" />
        <button type="button" className="pl-btn pl-btn-primary" onClick={() => void salvar()}>Salvar</button>
      </div>
      {msg && <p className="pl-hint" role="status" style={{ margin: '6px 0 0' }}>{msg}</p>}
    </section>
  )
}
