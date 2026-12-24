'use client'
// Fase 0 · números oficiais (parte 2): Funil e conversão iguais entre as telas, com o porquê de cada leitura
// diferente por definição, e o histórico do teste diário (rotina das 6h de Brasília).
import { useEffect, useState } from 'react'
import { proLaboreApi, type ConferenciaNumeros as Conferencia } from '@/lib/proLaboreApi'

const fmt = (v: number | null, u: 'QTD' | 'PCT' = 'QTD') => (v == null ? '—' : u === 'PCT' ? `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%` : v.toLocaleString('pt-BR'))

export function ConferenciaNumeros() {
  const [c, setC] = useState<Conferencia | null>(null)
  const [falhou, setFalhou] = useState(false)
  useEffect(() => {
    let vivo = true
    proLaboreApi.sistema.conferenciaNumeros().then(r => { if (vivo) setC(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [])
  return (
    <section className="pl-card" style={{ marginTop: 20 }} data-conferencia-numeros aria-label="Conferência dos números entre telas">
      <div className="pl-card-title" style={{ marginBottom: 4 }}>Conferência dos números entre telas</div>
      <div className="pl-card-sub" style={{ marginBottom: 14 }}>Funil e conversão do mês até hoje: o que precisa bater em todas as telas e por que algumas leituras são diferentes de propósito</div>
      {!c ? <p className="pl-hint">{falhou ? 'Não foi possível conferir agora.' : 'Conferindo…'}</p> : (
        <>
          <div className={`pl-alert ${c.divergencias ? 'pl-alert-error' : 'pl-alert-success'}`} style={{ marginBottom: 14 }} data-divergencias={c.divergencias}>
            {c.divergencias ? `${c.divergencias} ${c.divergencias === 1 ? 'número não bate' : 'números não batem'} entre as telas em ${c.mes.split('-').reverse().join('/')}.` : `Tudo batendo em ${c.mes.split('-').reverse().join('/')} (até ${c.ate.split('-').reverse().join('/')}).`}
          </div>
          <div style={{ display: 'grid', gap: 10, marginBottom: 18 }}>
            {c.pares.map(p => (
              <div key={p.chave} data-par={p.chave} data-bate={p.bate} style={{ borderLeft: `3px solid ${p.bate ? 'var(--pl-ok, #3fb950)' : 'var(--pl-erro, #f85149)'}`, paddingLeft: 10 }}>
                <b>{p.nome}</b> · {p.bate ? 'bate' : 'não bate'}
                <div className="pl-hint" style={{ fontSize: 13 }}>{p.telas.map(t => `${t.tela}: ${fmt(t.valor, p.chave === 'conversao_lead_venda' ? 'PCT' : 'QTD')}`).join(' · ')}</div>
                <div className="pl-hint" style={{ fontSize: 13 }}>{p.explicacao}</div>
              </div>
            ))}
          </div>
          <div className="pl-card-title" style={{ fontSize: 14, marginBottom: 6 }}>Leituras diferentes por definição</div>
          <div style={{ display: 'grid', gap: 10, marginBottom: 14 }}>
            {c.leituras.map(l => (
              <div key={l.chave} data-leitura={l.chave}>
                <b>{l.tela}: {fmt(l.valor, l.unidade)}</b>
                <div className="pl-hint" style={{ fontSize: 13 }}>{l.definicao} {l.porQueDifere}</div>
              </div>
            ))}
          </div>
          <div className="pl-hint" style={{ fontSize: 12 }}>
            Teste diário: {c.historico.length ? `${c.historico.filter(h => h.divergencias === 0).length} de ${c.historico.length} dias sem divergência nos últimos 30` : 'o primeiro registro sai na rotina de amanhã cedo'}.
          </div>
        </>
      )}
    </section>
  )
}
