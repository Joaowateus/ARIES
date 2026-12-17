'use client'
// Pergunte pessoal: debate com o próprio agente comercial e anotações
// opt-in. Nada ensina sem a pessoa ligar; desligar pausa e apagar remove.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { proLaboreApi, type CpAnotacaoPergunte, type CpMensagem } from '@/lib/proLaboreApi'

function Ajuda({ texto }: { texto: string }) {
  const [aberto, setAberto] = useState(false)
  return <span style={{ position: 'relative', flexShrink: 0 }}>
    <span tabIndex={0} role="note" aria-label={texto} title={texto} onMouseEnter={() => setAberto(true)} onMouseLeave={() => setAberto(false)} onFocus={() => setAberto(true)} onBlur={() => setAberto(false)} onClick={() => setAberto(v => !v)} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 18, height: 18, borderRadius: '50%', border: '1px solid var(--pl-border, #ccc)', color: 'var(--pl-ink-muted)', fontSize: 12, cursor: 'help' }}>?</span>
    {aberto && <span role="tooltip" style={{ position: 'absolute', right: 0, top: 24, zIndex: 20, width: 280, maxWidth: '80vw', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--pl-border, #ccc)', background: 'var(--pl-bg, #fff)', color: 'var(--pl-ink-2)', fontSize: 12.5, lineHeight: 1.5, boxShadow: '0 8px 24px rgba(0,0,0,.18)' }}>{texto}</span>}
  </span>
}
const cabecalho = (titulo: string, sub: string, ajuda: string) => (
  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
    <div><div className="pl-card-title">{titulo}</div><div className="pl-card-sub">{sub}</div></div><Ajuda texto={ajuda} />
  </div>
)

export function AgentePessoal() {
  const [msgs, setMsgs] = useState<CpMensagem[]>([])
  const [texto, setTexto] = useState('')
  const [fontes, setFontes] = useState<string[]>([])
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  useEffect(() => { proLaboreApi.copiloto.chat().then(d => setMsgs(d.mensagens.slice(-8))).catch(() => undefined) }, [])
  async function enviar() {
    const t = texto.trim(); if (t.length < 2 || enviando) return
    setEnviando(true); setErro('')
    try {
      const r = await proLaboreApi.copiloto.enviarChat(t)
      setMsgs(m => [...m, { id: `u-${Date.now()}`, autor: 'USUARIO' as const, texto: t, origem: null, criadoEm: new Date().toISOString() }, r.mensagem].slice(-8))
      setFontes(r.fontes ?? []); setTexto('')
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível debater agora') } finally { setEnviando(false) }
  }
  return <section className="pl-card" aria-label="Debata com seu agente" data-agente-pessoal style={{ marginBottom: 14 }}>
    {cabecalho('Debata com seu agente comercial', 'Ele conhece seu briefing, gargalos, fila e memória — só os seus', 'Este chat é o debate com o seu agente pessoal dentro do Pergunte ao ARIES. Ele responde a partir do seu briefing, dos seus gargalos medidos, da sua fila e da sua memória pessoal, incluindo só as anotações que você autorizar ensinar. Número que não estiver nos seus dados, ele diz que não está disponível em vez de inventar.')}
    <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
      {msgs.length === 0 && <p className="pl-hint" style={{ margin: 0 }}>Pergunte, por exemplo: “onde eu estou travando?” ou “como abordo quem sumiu depois do preço?”</p>}
      {msgs.map(m => <div key={m.id} style={{ justifySelf: m.autor === 'USUARIO' ? 'end' : 'start', maxWidth: '88%', padding: '9px 12px', borderRadius: 12, border: '1px solid var(--pl-border, #ccc)', color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}><b style={{ color: 'var(--pl-ink-1)' }}>{m.autor === 'USUARIO' ? 'Você' : 'Seu agente'}</b><br />{m.texto}</div>)}
    </div>
    {!!fontes.length && <p className="pl-hint" style={{ marginTop: 10 }}>Contexto usado: {fontes.join(' · ')}</p>}
    {erro && <p className="pl-hint" role="alert">{erro}</p>}
    <form onSubmit={e => { e.preventDefault(); void enviar() }} style={{ display: 'flex', gap: 6, marginTop: 10 }}>
      <input className="pl-input" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Debata com seu agente…" aria-label="Mensagem para seu agente" maxLength={1500} />
      <button type="submit" className="pl-btn pl-btn-primary" disabled={enviando || texto.trim().length < 2}>{enviando ? 'Pensando…' : 'Debater'}</button>
    </form>
  </section>
}

export function AnotacoesQueEnsinam() {
  const [itens, setItens] = useState<CpAnotacaoPergunte[] | null>(null)
  const [erro, setErro] = useState('')
  useEffect(() => { proLaboreApi.copiloto.anotacoesPergunte().then(setItens).catch(e => setErro(e instanceof Error ? e.message : 'Não foi possível carregar suas anotações')) }, [])
  async function alternar(i: CpAnotacaoPergunte) {
    try { const r = await proLaboreApi.copiloto.ensinarAnotacao(i.id, !i.ensinando); setItens(xs => xs?.map(x => x.id === i.id ? { ...x, ensinando: r.ensinando, memoriaId: r.memoriaId } : x) ?? xs) }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível mudar') }
  }
  async function apagar(i: CpAnotacaoPergunte) {
    try { await proLaboreApi.copiloto.apagarAprendizadoAnotacao(i.id); setItens(xs => xs?.map(x => x.id === i.id ? { ...x, ensinando: false, memoriaId: null } : x) ?? xs) }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível apagar') }
  }
  return <section className="pl-card" aria-label="Anotações que ensinam" data-anotacoes-ensinam style={{ marginBottom: 14 }}>
    {cabecalho('Anotações que ensinam seu agente', 'Só ensina a que você ligar — nada é lido em silêncio', 'Aqui você escolhe quais das suas anotações ensinam o seu agente. Ao ligar, um resumo mascarado entra na sua memória pessoal: CPF, telefone, nascimento, e-mail e valores são escondidos antes. Desligar pausa o aprendizado e apagar remove a memória derivada. A anotação original continua sua, na aba Anotações.')}
    {erro && <p className="pl-hint" role="alert">{erro}</p>}
    {itens === null && !erro && <p className="pl-hint" style={{ marginTop: 12 }}>Carregando suas anotações…</p>}
    {itens?.length === 0 && <p style={{ marginTop: 12, color: 'var(--pl-ink-2)', fontSize: 13.5 }}>Você ainda não tem anotações. Crie uma e volte para escolher se ela ensina seu agente. <Link href="/pro-labore/anotacoes">Abrir Anotações</Link></p>}
    <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      {itens?.map(i => <div key={i.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', justifyContent: 'space-between', borderTop: '1px solid var(--pl-border, #ccc)', paddingTop: 10 }}>
        <div style={{ minWidth: 0 }}><b style={{ color: 'var(--pl-ink-1)', fontSize: 13.5 }}>{i.titulo || 'Sem título'}</b><div className="pl-hint">{i.trecho || 'Sem texto'} · {i.ensinando ? 'ensinando seu agente' : 'não ensina'}</div></div>
        <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button type="button" className="pl-btn" onClick={() => void alternar(i)}>{i.ensinando ? 'Desligar' : 'Ensinar ao ARIES'}</button>
          {i.memoriaId && <button type="button" className="pl-btn" onClick={() => void apagar(i)}>Apagar aprendizado</button>}
        </div>
      </div>)}
    </div>
    <p style={{ margin: '14px 0 0' }}><Link className="pl-btn" href="/pro-labore/anotacoes">Abrir minhas anotações</Link></p>
  </section>
}

export function PlaybookSemana() {
  const [pb, setPb] = useState<import('@/lib/proLaboreApi').CpPlaybookSemanal | null>(null)
  const [carregou, setCarregou] = useState(false)
  const [erro, setErro] = useState('')
  useEffect(() => { proLaboreApi.copiloto.playbookPergunte().then(setPb).catch(() => undefined).finally(() => setCarregou(true)) }, [])
  async function gerar() {
    try { setPb(await proLaboreApi.copiloto.gerarPlaybookPergunte()) } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível gerar agora') }
  }
  const c = pb?.conteudo
  return <section className="pl-card" aria-label="Playbook da semana" data-playbook-semana style={{ marginBottom: 14 }}>
    {cabecalho('Seu playbook da semana', 'Gerado todo sábado a partir dos seus gargalos, para a semana seguinte', 'Todo sábado o ARIES monta seu playbook da semana seguinte a partir dos gargalos medidos na sua operação: situação, passos, abordagem pronta, exercício curto e critério. Ele fica aqui no Pergunte, sem mensagem enviada. O antes/depois compara seu índice médio entre semanas, como associação, sem prometer que o playbook causou a mudança.')}
    {erro && <p className="pl-hint" role="alert">{erro}</p>}
    {carregou && !pb && <div style={{ marginTop: 12 }}><p style={{ margin: 0, color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55 }}>Ainda não há playbook seu. O próximo nasce no sábado; se quiser o primeiro agora, gere a partir dos seus gargalos de hoje.</p><p style={{ margin: '10px 0 0' }}><button type="button" className="pl-btn pl-btn-primary" onClick={() => void gerar()}>Gerar meu playbook agora</button></p></div>}
    {pb && c && <div style={{ marginTop: 12, color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55 }}>
      <b style={{ color: 'var(--pl-ink-1)' }}>{c.titulo}</b> <span className="pl-hint">· sábado {pb.semana} · {pb.origem === 'IA' ? 'escrito pela IA com seus dados' : 'pelas regras do sistema'}{pb.indiceAntes != null ? ` · índice antes ${pb.indiceAntes}` : ''}{pb.indiceDepois != null ? ` · depois ${pb.indiceDepois}` : ''}</span>
      <p>{c.situacao}</p>
      <ol style={{ paddingLeft: 18, display: 'grid', gap: 6 }}>{c.passos.map((p, i) => <li key={i}>{p}</li>)}</ol>
      <p><b style={{ color: 'var(--pl-ink-1)' }}>Abordagem pronta:</b> {c.abordagemPronta}</p>
      <p><b style={{ color: 'var(--pl-ink-1)' }}>Exercício:</b> {c.exercicio}</p>
      <p><b style={{ color: 'var(--pl-ink-1)' }}>Critério:</b> {c.criterio}</p>
      <p className="pl-hint">Fontes: {c.fontes.join(' · ')}</p>
    </div>}
  </section>
}
