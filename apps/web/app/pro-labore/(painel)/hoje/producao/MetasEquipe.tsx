'use client'

// Metas da home de produção por pessoa (pacote 03 · Usuário/operação): meta de atividade por dia,
// SLA de resposta, score esperado e ausências justificadas. Só gestor e dono (o servidor confere).
// Campo vazio = padrão do papel; ausência tira o dia das janelas de atividade e constância.
// Mora em Configurações (seção Metas e limites), fora da home; importa o próprio CSS para
// funcionar fora do contêiner .hp da home (a classe hp no card traz os tokens).
import './producao.css'
import { useCallback, useEffect, useState } from 'react'
import { homeProducaoApi, type ConfigHome, type ConfigPessoaHome } from '@/lib/proLaboreApi'
import { Ajuda } from './Ajuda'

const diaBR = (d: string) => d.split('-').reverse().slice(0, 2).join('/')
const paraNumero = (v: string) => (v.trim() === '' ? null : Number(v))

export function MetasEquipe({ aoSalvar }: { aoSalvar: () => void }) {
  const [cfg, setCfg] = useState<ConfigHome | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const carregar = useCallback(() => { homeProducaoApi.config().then(c => { setCfg(c); setErro(null) }).catch(e => setErro(e instanceof Error ? e.message : 'Não deu para carregar as metas')) }, [])
  useEffect(() => { carregar() }, [carregar])

  return (
    <section className="hp hp-card" id="metas-equipe" data-card="metas-equipe" aria-label="Metas e ausências da equipe">
      <h3>
        <span className="hp-titulo-texto">Metas e ausências</span>
        <Ajuda titulo="Metas e ausências" texto="Mostra, por pessoa, a meta de ações por dia, o SLA de resposta, o score esperado e as ausências justificadas que alimentam a home de produção. Campo vazio usa o padrão do papel (mostrado no texto abaixo). Ausência justificada tira o dia das janelas de atividade e constância, para ninguém ser cobrado por dia fora. Só gestor e dono veem e ajustam. Em cada linha: Adicionar inclui a ausência escolhida, o chip com ✕ tira uma ausência, e Salvar grava a linha. O botão do rodapé recarrega os valores do servidor." />
      </h3>
      {cfg && <p className="hp-leitura" style={{ marginTop: 4 }}>Campo vazio usa o padrão: <b>{cfg.padrao.meta_vendedor}</b> ações/dia (gestor <b>{cfg.padrao.meta_gestor}</b>) · SLA <b>{cfg.padrao.sla_resposta_min} min</b> · esperado <b>{cfg.padrao.score_esperado}</b> ({cfg.padrao.score_esperado_rampa} nos primeiros 30 dias). Ausência justificada tira o dia da conta de atividade e constância.</p>}
      {erro && <p className="hp-leitura hp-cr">{erro}</p>}
      {!cfg && !erro && <p className="hp-vazio">Carregando as metas…</p>}
      {cfg && (
        <div className="hp-metas">
          <div className="hp-metas-cab" aria-hidden><span>Pessoa</span><span>Ações/dia</span><span>SLA (min)</span><span>Esperado</span><span>Ausências justificadas</span><span /></div>
          {cfg.pessoas.map(p => <LinhaMeta key={p.usuario_id} p={p} padraoMeta={p.papel === 'SUPERVISOR' || p.papel === 'DONO' ? cfg.padrao.meta_gestor : cfg.padrao.meta_vendedor} padrao={cfg.padrao} aoSalvar={() => { carregar(); aoSalvar() }} />)}
          {cfg.pessoas.length === 0 && <p className="hp-vazio">Sem pessoas ativas na equipe.</p>}
        </div>
      )}
      <div className="hp-rodape-acao">
        <span className="hp-rodape-nota">Meta justa por pessoa: padrão do papel, ajuste só com motivo.</span>
        <button type="button" className="hp-btn" onClick={carregar}>Recarregar metas</button>
      </div>
    </section>
  )
}

function LinhaMeta({ p, padraoMeta, padrao, aoSalvar }: { p: ConfigPessoaHome; padraoMeta: number; padrao: ConfigHome['padrao']; aoSalvar: () => void }) {
  const [meta, setMeta] = useState(p.meta_atividade_dia?.toString() ?? '')
  const [sla, setSla] = useState(p.sla_resposta_min?.toString() ?? '')
  const [esperado, setEsperado] = useState(p.score_esperado?.toString() ?? '')
  const [ausencias, setAusencias] = useState<string[]>(p.ausencias)
  const [novoDia, setNovoDia] = useState('')
  const [estado, setEstado] = useState<null | 'salvando' | 'salvo' | string>(null)
  const mudou = meta !== (p.meta_atividade_dia?.toString() ?? '') || sla !== (p.sla_resposta_min?.toString() ?? '') || esperado !== (p.score_esperado?.toString() ?? '') || ausencias.join() !== p.ausencias.join()
  const adicionar = () => { if (novoDia && !ausencias.includes(novoDia)) setAusencias([...ausencias, novoDia].sort()); setNovoDia('') }
  const salvar = async () => {
    setEstado('salvando')
    try {
      await homeProducaoApi.salvarConfig(p.usuario_id, { meta_atividade_dia: paraNumero(meta), sla_resposta_min: paraNumero(sla), score_esperado: paraNumero(esperado), ausencias })
      setEstado('salvo'); aoSalvar()
    } catch (e) { setEstado(e instanceof Error ? e.message : 'Não deu para salvar') }
  }
  return (
    <div className="hp-metas-linha" data-meta-pessoa={p.usuario_id}>
      <span className="nome" title={p.atualizado_por ? `Ajustado por ${p.atualizado_por}` : 'Usando o padrão do papel'}>{p.nome}</span>
      <label className="campo"><small>Ações/dia</small><input type="number" min={1} max={200} inputMode="numeric" value={meta} placeholder={String(padraoMeta)} onChange={e => setMeta(e.target.value)} aria-label={`Meta de ações por dia de ${p.nome}`} /></label>
      <label className="campo"><small>SLA (min)</small><input type="number" min={1} max={240} inputMode="numeric" value={sla} placeholder={String(padrao.sla_resposta_min)} onChange={e => setSla(e.target.value)} aria-label={`SLA de resposta em minutos de ${p.nome}`} /></label>
      <label className="campo"><small>Esperado</small><input type="number" min={30} max={95} inputMode="numeric" value={esperado} placeholder={String(padrao.score_esperado)} onChange={e => setEsperado(e.target.value)} aria-label={`Score esperado de ${p.nome}`} /></label>
      <div className="aus">
        <small className="rot-movel">Ausências justificadas</small>
        {ausencias.map(d => <button key={d} type="button" className="hp-chip" onClick={() => setAusencias(ausencias.filter(x => x !== d))} aria-label={`Tirar a ausência de ${diaBR(d)}`} title="Tirar">{diaBR(d)} ✕</button>)}
        <input type="date" value={novoDia} onChange={e => setNovoDia(e.target.value)} aria-label={`Nova ausência de ${p.nome}`} />
        <button type="button" className="hp-btn" disabled={!novoDia} onClick={adicionar}>Adicionar</button>
      </div>
      <span className="acoes">
        <button type="button" className="hp-btn cheio" disabled={!mudou || estado === 'salvando'} onClick={salvar}>{estado === 'salvando' ? 'Salvando…' : 'Salvar'}</button>
        {estado === 'salvo' && !mudou && <small className="hp-ok">salvo</small>}
        {estado && estado !== 'salvando' && estado !== 'salvo' && <small className="hp-cr">{estado}</small>}
      </span>
    </div>
  )
}
