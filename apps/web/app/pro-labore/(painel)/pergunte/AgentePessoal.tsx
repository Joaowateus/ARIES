'use client'
// Pergunte pessoal: debate com o próprio agente comercial e anotações
// opt-in. Nada ensina sem a pessoa ligar; desligar pausa e apagar remove.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { proLaboreApi, type CpAnotacaoPergunte, type CpMensagem, type CpMuseToken } from '@/lib/proLaboreApi'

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
      <p style={{ margin: '10px 0 0' }}><button type="button" className="pl-btn" onClick={() => void baixarPdfPlaybook(pb)}>Baixar playbook em PDF</button></p>
    </div>}
  </section>
}


async function baixarPdfPlaybook(pb: import('@/lib/proLaboreApi').CpPlaybookSemanal) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const c = pb.conteudo
  let y = 18
  const escrever = (texto: string, tamanho = 11, negrito = false, espaco = 6) => {
    doc.setFont('helvetica', negrito ? 'bold' : 'normal'); doc.setFontSize(tamanho)
    for (const linha of doc.splitTextToSize(texto, 170) as string[]) {
      if (y > 278) { doc.addPage(); y = 18 }
      doc.text(linha, 20, y); y += espaco
    }
    y += 2
  }
  escrever('ARIES — Playbook da semana', 16, true, 8)
  escrever(`Sábado ${pb.semana} · foco ${pb.foco}${pb.indiceAntes != null ? ` · índice antes ${pb.indiceAntes}` : ''}${pb.indiceDepois != null ? ` · depois ${pb.indiceDepois}` : ''}`, 10)
  escrever(c.titulo, 13, true, 7)
  escrever(c.situacao)
  escrever('Passos da semana', 12, true)
  c.passos.forEach((passo, i) => escrever(`${i + 1}. ${passo}`))
  escrever('Abordagem pronta', 12, true); escrever(c.abordagemPronta)
  escrever('Exercício', 12, true); escrever(c.exercicio)
  escrever('Critério', 12, true); escrever(c.criterio)
  escrever(`Fontes: ${c.fontes.join(' · ')}`, 9)
  doc.save(`playbook-aries-${pb.semana}.pdf`)
}

const ESCOPOS_MUSE_UI: Array<{ chave: string; rotulo: string }> = [
  { chave: 'briefing', rotulo: 'Briefing do dia' }, { chave: 'indicadores', rotulo: 'Indicadores' },
  { chave: 'funil', rotulo: 'Funil' }, { chave: 'gargalos', rotulo: 'Gargalos' },
  { chave: 'playbook', rotulo: 'Playbook da semana' }, { chave: 'anotacoes', rotulo: 'Anotações autorizadas' },
  { chave: 'evolucao', rotulo: 'Evolução' }, { chave: 'estudos', rotulo: 'Estudos' },
]
const dataCurta = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('pt-BR') : 'nunca'

export function PonteMusePessoal() {
  const [tokens, setTokens] = useState<CpMuseToken[] | null>(null)
  const [escopos, setEscopos] = useState<string[]>(ESCOPOS_MUSE_UI.map(e => e.chave))
  const [dias, setDias] = useState(90)
  const [nome, setNome] = useState('Meu Muse')
  const [novaChave, setNovaChave] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [erro, setErro] = useState('')
  const [gerando, setGerando] = useState(false)
  const carregar = () => proLaboreApi.copiloto.museTokens().then(d => setTokens(d.tokens)).catch(e => setErro(e instanceof Error ? e.message : 'Não foi possível carregar suas chaves'))
  useEffect(() => { void carregar() }, [])
  async function gerar() {
    if (gerando || !escopos.length) return
    setGerando(true); setErro(''); setCopiado(false)
    try {
      const r = await proLaboreApi.copiloto.gerarMuseToken({ nome: nome.trim() || 'Meu Muse', escopos, diasValidade: dias })
      setNovaChave(r.token); await carregar()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível gerar a chave') } finally { setGerando(false) }
  }
  async function revogar(t: CpMuseToken) {
    if (!window.confirm(`Revogar a chave ${t.prefixo} agora. Seu Muse perde o acesso na hora.`)) return
    try { await proLaboreApi.copiloto.revogarMuseToken(t.id); if (novaChave.startsWith(t.prefixo.slice(0, -1))) setNovaChave(''); await carregar() }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível revogar') }
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(novaChave); setCopiado(true) } catch { setCopiado(false) }
  }
  return <section className="pl-card" aria-label="Conectar meu Muse" data-ponte-muse style={{ marginBottom: 14 }}>
    {cabecalho('Conectar meu Muse pessoal', 'Chave só de leitura dos seus dados, revogável a qualquer momento', 'Esta chave liga o seu Muse pessoal ao ARIES em modo somente leitura: briefing, indicadores, funil, gargalos, playbook, evolução, estudos e apenas as anotações que você autorizou ensinar, sempre mascaradas. Vendedor lê só os próprios dados; o dono lê a equipe conforme o papel. A chave não escreve nada, não manda mensagem para ninguém e não usa a IA paga do ARIES. Ela aparece uma única vez, o ARIES guarda só a impressão digital dela, e revogar corta o acesso na hora.')}
    {erro && <p className="pl-hint" role="alert">{erro}</p>}
    <div style={{ display: 'grid', gap: 10, marginTop: 12, color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input className="pl-input" value={nome} onChange={e => setNome(e.target.value)} maxLength={60} aria-label="Nome da chave" style={{ flex: '1 1 180px' }} />
        <select className="pl-input" value={dias} onChange={e => setDias(Number(e.target.value))} aria-label="Validade da chave" style={{ flex: '0 1 170px' }}>
          <option value={30}>Vale 30 dias</option><option value={90}>Vale 90 dias</option><option value={180}>Vale 180 dias</option><option value={365}>Vale 1 ano</option>
        </select>
      </div>
      <fieldset style={{ border: '1px solid var(--pl-border, #ccc)', borderRadius: 10, padding: '10px 12px', margin: 0 }}>
        <legend style={{ padding: '0 6px', fontSize: 12.5 }}>O que seu Muse pode ler</legend>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {ESCOPOS_MUSE_UI.map(e => <label key={e.chave} style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>
            <input type="checkbox" checked={escopos.includes(e.chave)} onChange={ev => setEscopos(xs => ev.target.checked ? [...xs, e.chave] : xs.filter(x => x !== e.chave))} />{e.rotulo}
          </label>)}
        </div>
      </fieldset>
      <div><button type="button" className="pl-btn pl-btn-primary" disabled={gerando || !escopos.length} onClick={() => void gerar()}>{gerando ? 'Gerando…' : 'Gerar minha chave'}</button></div>
      {novaChave && <div role="status" style={{ border: '1px solid var(--pl-border, #ccc)', borderRadius: 10, padding: '12px 14px' }}>
        <b style={{ color: 'var(--pl-ink-1)' }}>Copie agora, ela não aparece de novo.</b>
        <code style={{ display: 'block', wordBreak: 'break-all', margin: '8px 0', fontSize: 12.5 }}>{novaChave}</code>
        <button type="button" className="pl-btn" onClick={() => void copiar()}>{copiado ? 'Copiada' : 'Copiar chave'}</button>
        <ol style={{ paddingLeft: 18, margin: '12px 0 0', display: 'grid', gap: 5 }}>
          <li>No seu Muse, crie um conector personalizado (custom connector) para o host <code>api.ariessalessystems.app</code>.</li>
          <li>Autenticação por chave de API no cabeçalho <code>Authorization</code>, com o valor <code>Bearer</code> seguido da sua chave.</li>
          <li>Peça a leitura completa em <code>GET /pro-labore/muse-pessoal/resumo</code> ou uma parte em <code>briefing</code>, <code>indicadores</code>, <code>funil</code>, <code>gargalos</code>, <code>playbook</code>, <code>anotacoes</code>, <code>evolucao</code> e <code>estudos</code> no mesmo caminho.</li>
          <li>Teste com <code>GET /pro-labore/muse-pessoal/eu</code>: a resposta mostra seu papel, seus escopos e confirma somente leitura.</li>
        </ol>
      </div>}
      {tokens === null && !erro && <p className="pl-hint" style={{ margin: 0 }}>Carregando suas chaves…</p>}
      {tokens?.length === 0 && <p style={{ margin: 0 }}>Você ainda não tem chave. Gere a primeira acima e conecte seu Muse.</p>}
      {tokens?.map(t => <div key={t.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', justifyContent: 'space-between', borderTop: '1px solid var(--pl-border, #ccc)', paddingTop: 10 }}>
        <div style={{ minWidth: 0 }}>
          <b style={{ color: 'var(--pl-ink-1)' }}>{t.nome || 'Meu Muse'}</b> <code style={{ fontSize: 12 }}>{t.prefixo}</code>
          <div className="pl-hint">{t.revogadoEm ? `revogada em ${dataCurta(t.revogadoEm)}` : t.ativo ? `ativa até ${dataCurta(t.expiraEm)}` : `expirou em ${dataCurta(t.expiraEm)}`} · último uso {dataCurta(t.ultimoUsoEm)} · lê {t.escopos.join(', ')}</div>
        </div>
        {t.ativo && <button type="button" className="pl-btn" onClick={() => void revogar(t)}>Revogar</button>}
      </div>)}
    </div>
  </section>
}
