'use client'

// Sub-aba "Fluxos padrão" de Conversas: o padrão de atendimento aprovado
// (v1, 20/12/2026) para leitura e treino da equipe e reuso em outra loja.
// Somente leitura: a fonte versionada é
// docs/fluxos-atendimento/fluxos-padrao-atendimento-v1-2026-12-20.md e os
// dados exibidos vêm de lib/fluxosAtendimentoPadrao.ts. Não altera o motor
// de resposta automática.
import { useMemo, useState } from 'react'
import { FLUXOS_PADRAO, FLUXOS_PADRAO_VERSAO, MEDIAS_PARCELA_FLUXOS, REGRAS_FLUXOS_PADRAO, STATUS_ATIVACAO_FLUXOS } from '@/lib/fluxosAtendimentoPadrao'

export function FluxosPadrao() {
  const [fluxoId, setFluxoId] = useState(FLUXOS_PADRAO[0].id)
  const [busca, setBusca] = useState('')
  const [copiada, setCopiada] = useState<string | null>(null)
  const fluxo = FLUXOS_PADRAO.find(f => f.id === fluxoId) ?? FLUXOS_PADRAO[0]
  const termo = busca.trim().toLowerCase()
  const mensagens = useMemo(
    () => (termo ? fluxo.mensagens.filter(m => `${m.texto} ${m.nota ?? ''}`.toLowerCase().includes(termo)) : fluxo.mensagens),
    [fluxo, termo],
  )

  async function copiar(chave: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiada(chave)
      setTimeout(() => setCopiada(c => (c === chave ? null : c)), 1600)
    } catch { /* sem área de transferência */ }
  }

  return (
    <div data-fluxos-padrao={FLUXOS_PADRAO_VERSAO.versao}>
      <div className="pl-card" style={{ padding: 18, marginBottom: 14 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'baseline', justifyContent: 'space-between' }}>
          <div>
            <div className="pl-card-title">Fluxos padrão de atendimento</div>
            <div className="pl-card-sub">
              Versão {FLUXOS_PADRAO_VERSAO.versao} · {FLUXOS_PADRAO_VERSAO.data} · {FLUXOS_PADRAO_VERSAO.status}.
              Padrão da operação e base para outra loja: trocar nome da loja, modelos, médias e cupom mantendo a estrutura.
            </div>
          </div>
          <span className="pl-status-badge atencao">{FLUXOS_PADRAO_VERSAO.versao} · leitura da equipe</span>
        </div>
        <details style={{ marginTop: 12 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--pl-ink-1)' }}>Regras finais que valem para todos os fluxos</summary>
          <ul style={{ margin: '10px 0 0', paddingLeft: 18, color: 'var(--pl-ink-2)', lineHeight: 1.55 }}>
            {REGRAS_FLUXOS_PADRAO.map(r => <li key={r} style={{ marginBottom: 6 }}>{r}</li>)}
          </ul>
          <div className="pl-hint" style={{ marginTop: 10 }}>Médias de parcela aprovadas — {MEDIAS_PARCELA_FLUXOS.base}:</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {MEDIAS_PARCELA_FLUXOS.linhas.map(l => (
              <span key={l.modelo} className="pl-chip" title={`${l.modelo}: ${l.dia}/dia · ${l.semana}/semana · ${l.mes}/mês`}>
                {l.modelo}: <b>{l.mes}/mês</b> · {l.dia}/dia · {l.semana}/semana
              </span>
            ))}
          </div>
        </details>
      </div>


      <div className="pl-card" style={{ padding: 18, marginBottom: 14 }} data-status-ativacao-fluxos={STATUS_ATIVACAO_FLUXOS.conferencia}>
        <div className="pl-card-title">Status de ativação por pessoa</div>
        <div className="pl-card-sub" style={{ marginBottom: 12 }}>
          Conferência de {STATUS_ATIVACAO_FLUXOS.conferencia}. {STATUS_ATIVACAO_FLUXOS.nota}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          {STATUS_ATIVACAO_FLUXOS.pessoas.map(p => (
            <article key={p.nome} style={{ border: '1px solid var(--pl-border)', borderRadius: 12, padding: 14 }} data-status-pessoa={`${p.nome}:${p.status}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <b style={{ color: 'var(--pl-ink-1)' }}>{p.nome}</b>
                <span className={`pl-status-badge ${p.status === 'ATIVO' ? 'bom' : p.status === 'PENDENTE' ? 'atencao' : ''}`}>{p.status}</span>
              </div>
              <div className="pl-hint" style={{ marginTop: 6 }}>
                {p.papel}{p.finalWhatsapp ? ` · WhatsApp comercial final ${p.finalWhatsapp}` : ''}
              </div>
              <div style={{ color: 'var(--pl-ink-2)', lineHeight: 1.55, marginTop: 8 }}>{p.detalhe}</div>
            </article>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }} role="tablist" aria-label="Fluxos padrão">
        {FLUXOS_PADRAO.map(f => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={f.id === fluxo.id}
            className={`pl-chip ${f.id === fluxo.id ? 'active' : ''}`}
            onClick={() => setFluxoId(f.id)}
          >
            Fluxo {f.id}
          </button>
        ))}
        <input
          className="pl-input"
          type="search"
          placeholder="Buscar neste fluxo"
          value={busca}
          onChange={e => setBusca(e.target.value)}
          aria-label="Buscar neste fluxo"
          style={{ maxWidth: 240, marginLeft: 'auto' }}
        />
      </div>

      <div className="pl-card" style={{ padding: 18 }}>
        <div className="pl-card-title">{fluxo.titulo}</div>
        <div className="pl-card-sub" style={{ marginBottom: 14 }}>{fluxo.caminho} · {fluxo.mensagens.length} mensagens</div>
        {mensagens.length === 0 ? (
          <div className="pl-hint">Nenhuma mensagem deste fluxo bate com a busca.</div>
        ) : mensagens.map(m => {
          const chave = `${fluxo.id}-${m.numero}`
          return (
            <article key={chave} style={{ borderTop: '1px solid var(--pl-border)', padding: '14px 0' }} data-mensagem-fluxo={chave}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <b style={{ color: 'var(--pl-ink-1)' }}>Mensagem {m.numero}</b>
                <button type="button" className="pl-btn pl-btn-ghost" onClick={() => copiar(chave, m.texto)}>
                  {copiada === chave ? 'Copiada ✓' : 'Copiar texto'}
                </button>
              </div>
              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, color: 'var(--pl-ink-2)', marginTop: 8 }}>{m.texto}</div>
              {m.nota && <div className="pl-hint" style={{ marginTop: 8 }}>↳ {m.nota}</div>}
            </article>
          )
        })}
        <div className="pl-hint" style={{ marginTop: 6 }}>
          Fonte versionada: <code>{FLUXOS_PADRAO_VERSAO.fonte}</code> — nova versão entra como arquivo novo e sobe a versão exibida aqui.
        </div>
      </div>
    </div>
  )
}
