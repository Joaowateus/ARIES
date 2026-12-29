'use client'

// 01 Estratégia · Big Meta (decisão do João, 29/12/2026): o dono cadastra e edita a Big Meta do mês (vendas) e as
// micrometas que descem dela — por dia, por vendedora e por etapa da jornada (o número da etapa sai da conversão real,
// não é digitado). Vale para qualquer operação: cada conta tem as suas. Editar é cadastrar de novo; a anterior fica
// no histórico. Sem faturamento, margem nem R$. A esfera do centro não muda.
import type React from 'react'
import { useCallback, useEffect, useState } from 'react'
import { cerebroApi, type MetaCerebro, type MetasCerebro } from '@/lib/proLaboreApi'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'
import { PageHeader } from '../../../PageHeader'

const LINHA: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 10 }
const ROTULO: React.CSSProperties = { flex: '1 1 180px', minWidth: 0 }
const NUM: React.CSSProperties = { width: 90 }
const AJUDA: React.CSSProperties = { fontSize: 13, color: 'var(--pl-ink-3)', margin: '4px 0 0' }

const pct = (v: number | null | undefined) => (v == null ? '' : ` (${String(v).replace('.', ',')}%)`)

export default function EstrategiaBigMetaPage() {
  const { usuario } = useProLaboreAuth()
  const [d, setD] = useState<MetasCerebro | null>(null)
  const [pessoas, setPessoas] = useState<{ id: string; nome: string }[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [vendas, setVendas] = useState('')
  const [porDia, setPorDia] = useState('')
  const [porPessoa, setPorPessoa] = useState<Record<string, string>>({})
  const [etapa, setEtapa] = useState('SQL')

  const ler = useCallback(() => {
    cerebroApi.metas().then(r => { setD(r); if (r.bigMeta) setVendas(v => v || String(r.bigMeta!.alvo)) }).catch(x => setErro(x instanceof Error ? x.message : 'Não foi possível ler as metas'))
    cerebroApi.pessoasParaMetas().then(r => setPessoas(r.pessoas)).catch(() => setPessoas([]))
  }, [])
  useEffect(() => { if (usuario?.papel === 'DONO') ler() }, [usuario, ler])

  if (!usuario) return null
  if (usuario.papel !== 'DONO') {
    return <div className="pl-empty pl-card"><h3 style={{ margin: 0 }}>A Big Meta é do dono</h3><p style={{ marginTop: 6 }}>Quem cadastra e edita é o João.</p></div>
  }

  async function salvar(acao: () => Promise<unknown>, msg: string) {
    setOcupado(true); setErro(null); setOk(null)
    try { await acao(); setOk(msg); ler() } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível agora') } finally { setOcupado(false) }
  }
  const big = d?.bigMeta ?? null
  const micro = (chave: string) => d?.micrometas.find(m => m.conta?.chave === chave) ?? null
  const nInt = (v: string) => { const n = Number(v); return Number.isInteger(n) && n >= 1 ? n : null }
  const linha = (m: MetaCerebro, titulo: string) => (
    <li key={m.id} style={{ marginBottom: 8 }}>
      <b>{titulo}: {m.alvo}</b>
      {m.atualHoje != null ? ` · hoje ${m.atualHoje}` : m.atualNoMes != null ? ` · ${m.atualNoMes} até agora${pct(m.pct)}` : ''}
      {m.conta?.explicacao && <div style={{ fontSize: 13, color: 'var(--pl-ink-3)' }}>{m.conta.explicacao}</div>}
    </li>
  )

  return (
    <div data-estrategia-big-meta style={{ maxWidth: '100%', overflowWrap: 'anywhere' }}>
      <PageHeader eyebrow="Cérebro · 01 Estratégia e Inteligência Empresarial" title="Big Meta" subtitle={`Mês ${d?.mes ?? '…'} · vale todo mês e desce para os dias, as vendedoras e as etapas da jornada`} />
      {erro && <p className="pl-card" role="alert" style={{ color: 'var(--pl-danger, #c0392b)' }}>{erro}</p>}
      {ok && <p className="pl-card" role="status">{ok}</p>}

      <section className="pl-card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Big Meta do mês</h3>
        {big ? <p data-big-meta-ativa>{big.alvo} vendas no mês · {big.atualNoMes ?? 0} até agora{pct(big.pct)}</p> : <p data-big-meta-vazia>Sem Big Meta neste mês.</p>}
        <div style={LINHA}>
          <label style={ROTULO} htmlFor="big-vendas">Vendas por mês (motos)</label>
          <input id="big-vendas" className="pl-input" inputMode="numeric" value={vendas} onChange={e => setVendas(e.target.value.replace(/\D/g, ''))} style={NUM} />
          <button className="pl-btn pl-btn-primary" type="button" disabled={ocupado || nInt(vendas) == null} onClick={() => salvar(() => cerebroApi.cadastrarBigMeta(nInt(vendas)!), 'Big Meta salva. Ela vale todo mês e renova sozinha no mês novo.')}>
          {big ? 'Salvar nova Big Meta' : 'Cadastrar Big Meta'}
          </button>
        </div>
        <p style={AJUDA}>Só número de vendas. Faturamento e margem ficam de fora até você definir a trava.</p>
      </section>

      {big && (
        <section className="pl-card" style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Micrometas</h3>
          <div style={LINHA}>
            <label style={ROTULO} htmlFor="micro-dia">Vendas por dia</label>
            <input id="micro-dia" className="pl-input" inputMode="numeric" value={porDia} onChange={e => setPorDia(e.target.value.replace(/\D/g, ''))} placeholder={String(micro('RITMO_DIA')?.alvo ?? '')} style={NUM} />
            <button className="pl-btn" type="button" disabled={ocupado || nInt(porDia) == null} onClick={() => salvar(() => cerebroApi.cadastrarMicrometa({ paiId: big.id, tipo: 'RITMO_DIA', alvo: nInt(porDia)! }), 'Ritmo por dia salvo.')}>Salvar</button>
          </div>
          {pessoas.map(p => (
            <div key={p.id} style={LINHA}>
              <label style={ROTULO} htmlFor={`micro-${p.id}`}>{p.nome} · vendas no mês</label>
              <input id={`micro-${p.id}`} className="pl-input" inputMode="numeric" value={porPessoa[p.id] ?? ''} placeholder={String(micro(`PESSOA:${p.id}`)?.alvo ?? '')} onChange={e => setPorPessoa(x => ({ ...x, [p.id]: e.target.value.replace(/\D/g, '') }))} style={NUM} />
              <button className="pl-btn" type="button" disabled={ocupado || nInt(porPessoa[p.id] ?? '') == null} onClick={() => salvar(() => cerebroApi.cadastrarMicrometa({ paiId: big.id, tipo: 'PESSOA', alvo: nInt(porPessoa[p.id])!, vendedorId: p.id }), `Meta de ${p.nome} salva.`)}>Salvar</button>
            </div>
          ))}
          <div style={{ ...LINHA, marginTop: 14 }}>
            <label style={ROTULO} htmlFor="micro-etapa">Etapa da jornada pela conversão real</label>
              <select id="micro-etapa" className="pl-select" value={etapa} onChange={e => setEtapa(e.target.value)} style={{ maxWidth: '100%' }}>
                {(d?.conversoes ?? []).map(c => <option key={c.etapa} value={c.etapa}>{c.nome} ({c.conversao == null ? 'sem conversão medida' : `${String(c.conversao).replace('.', ',')}%`})</option>)}
              </select>
            <button className="pl-btn" type="button" disabled={ocupado} onClick={() => salvar(() => cerebroApi.cadastrarMicrometa({ paiId: big.id, tipo: 'CONVERSAO', etapa }), 'Micrometa da etapa salva pela conversão real.')}>Calcular e salvar</button>
          </div>
          <div>
            <p style={AJUDA}>O número da etapa sai da conversão real dos últimos 90 dias (a mesma do Funil). Sem conversão medida, não entra e o cérebro anota por quê.</p>
          </div>
          <h4 style={{ margin: '18px 0 8px' }}>Valendo agora</h4>
          <ul style={{ paddingLeft: 18, margin: 0 }}>
            {(d?.micrometas ?? []).map(m => linha(m, m.conta?.chave === 'RITMO_DIA' ? 'Por dia' : m.conta?.vendedorNome ? m.conta.vendedorNome : m.nomeEtapa))}
          </ul>
          {(d?.naoFecha.length ?? 0) > 0 && <p style={AJUDA}>Onde não fechou: {[...new Set(d!.naoFecha.map(m => m.conta?.explicacao ?? m.motivo ?? ''))].join(' · ')}</p>}
        </section>
      )}
    </div>
  )
}
