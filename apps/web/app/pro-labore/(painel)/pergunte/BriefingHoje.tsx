'use client'

// Inteligência, etapa 1: briefing automático no topo do Pergunte ao ARIES.
// Reusa o relatório do dia do Copiloto (GET /copiloto/hoje, regras + IA já
// configurada): cada pessoa vê o seu, sem pedir nada e sem chamada nova de
// IA. Sem relatório ou sem acesso, o card diz isso em vez de inventar.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { proLaboreApi, type CpHoje } from '@/lib/proLaboreApi'
import { acoesDoBriefing, destinoDaAcao, origemRotulo } from './briefing'

const AJUDA = 'Este card mostra o seu briefing de hoje, montado automaticamente a partir dos seus números no sistema: o resumo do dia, o índice de execução, o foco que mais pesa agora e as próximas ações do plano. Cada ação abre a tela onde ela se resolve. O relatório completo, com estudos e evolução, fica no Copiloto.'

function Interrogacao() {
  const [aberto, setAberto] = useState(false)
  return (
    <span style={{ position: 'relative', flexShrink: 0 }}>
      <span
        tabIndex={0}
        role="note"
        aria-label={AJUDA}
        title={AJUDA}
        onMouseEnter={() => setAberto(true)}
        onMouseLeave={() => setAberto(false)}
        onFocus={() => setAberto(true)}
        onBlur={() => setAberto(false)}
        onClick={() => setAberto(v => !v)}
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 18, height: 18, borderRadius: '50%', border: '1px solid var(--pl-border, #ccc)', color: 'var(--pl-ink-muted)', fontSize: 12, lineHeight: 1, cursor: 'help', userSelect: 'none' }}
      >?</span>
      {aberto && (
        <span role="tooltip" style={{ position: 'absolute', right: 0, top: 24, zIndex: 20, width: 280, maxWidth: '80vw', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--pl-border, #ccc)', background: 'var(--pl-bg, #fff)', color: 'var(--pl-ink-2)', fontSize: 12.5, lineHeight: 1.5, boxShadow: '0 8px 24px rgba(0,0,0,.18)' }}>
          {AJUDA}
        </span>
      )}
    </span>
  )
}

export function BriefingHoje() {
  const [dados, setDados] = useState<CpHoje | null>(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    let cancelado = false
    proLaboreApi.copiloto.hoje()
      .then(d => { if (!cancelado) setDados(d) })
      .catch(e => { if (!cancelado) setErro(e instanceof Error ? e.message : 'Não foi possível carregar o briefing agora') })
      .finally(() => { if (!cancelado) setCarregando(false) })
    return () => { cancelado = true }
  }, [])

  const acoes = dados ? acoesDoBriefing(dados.acoes) : []
  const gargalo = dados?.relatorio.atencao[0] ?? dados?.relatorio.erros[0]

  return (
    <section className="pl-card" aria-label="Seu briefing de hoje" data-briefing-hoje style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <div className="pl-card-title">Seu briefing de hoje</div>
          <div className="pl-card-sub">Entregue automaticamente, com os seus números{dados?.nome ? ` · ${dados.nome}` : ''}</div>
        </div>
        <Interrogacao />
      </div>

      {carregando && <p className="pl-hint" style={{ marginTop: 12 }}>Montando o seu briefing de hoje…</p>}

      {!carregando && (erro || !dados?.relatorio.resumo) && (
        <div style={{ marginTop: 12 }}>
          <p style={{ margin: 0, color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55 }}>
            Ainda não há um briefing seu para mostrar{erro ? `: ${erro}` : ''}. Nada foi inventado aqui: quando o relatório do dia existir, ele aparece neste card. O chat abaixo continua funcionando.
          </p>
          <p style={{ margin: '10px 0 0' }}><Link className="pl-btn" href="/pro-labore/copiloto">Abrir o Copiloto</Link></p>
        </div>
      )}

      {!carregando && dados?.relatorio.resumo && (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div aria-label={`Índice de execução ${dados.indice} de 100`} style={{ textAlign: 'center', minWidth: 72 }}>
              <div style={{ fontSize: 34, fontWeight: 700, lineHeight: 1, color: 'var(--pl-ink-1)' }}>{dados.indice}</div>
              <div className="pl-card-sub">índice do dia</div>
            </div>
            <div style={{ flex: 1, minWidth: 240 }}>
              <p style={{ margin: 0, color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55 }}>{dados.relatorio.resumo}</p>
              <p className="pl-card-sub" style={{ marginTop: 6 }}>
                {origemRotulo(dados.origem, dados.iaLigada, dados.iaPendente)} · atualizado às {new Date(dados.geradoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          </div>

          <p style={{ margin: '14px 0 0', fontSize: 13.5, lineHeight: 1.55, color: 'var(--pl-ink-2)' }}>
            <strong style={{ color: 'var(--pl-ink-1)' }}>Foco de hoje: {dados.foco.nome}.</strong> {dados.foco.descricao}
            {gargalo ? <> Gargalo medido: {gargalo}</> : null}
          </p>

          {acoes.length > 0 ? (
            <ol style={{ margin: '12px 0 0', paddingLeft: 18, display: 'grid', gap: 10 }}>
              {acoes.map(a => {
                const destino = destinoDaAcao(a)
                return (
                  <li key={a.id} style={{ fontSize: 13.5, lineHeight: 1.5, color: 'var(--pl-ink-2)' }}>
                    <span style={{ color: 'var(--pl-ink-1)', fontWeight: 600 }}>{a.texto}</span>
                    {a.porque ? <> — {a.porque}</> : null}{' '}
                    <Link href={destino.href} style={{ whiteSpace: 'nowrap' }}>{destino.rotulo}</Link>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="pl-card-sub" style={{ marginTop: 12 }}>Nenhuma ação pendente no plano de hoje.</p>
          )}

          <p style={{ margin: '14px 0 0' }}>
            <Link className="pl-btn" href="/pro-labore/copiloto">Ver o relatório completo no Copiloto</Link>
          </p>
        </div>
      )}
    </section>
  )
}
