'use client'

// Central Ultron: o Ultron é o centro na relação com o sistema. O dono (ou o
// supervisor) envia diretivas para uma pessoa, a equipe ou todos; cada pessoa
// vê as suas aqui e o Muse pessoal dela lê/confirma pela ponte. WhatsApp comercial destravado a pedido da dona (v8).
import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import { abaPorChave } from '@/lib/abasAries'
import { proLaboreApi, type CentralUltronDiretiva, type CentralUltronPainel } from '@/lib/proLaboreApi'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'
import { Cabecalho, Detalhes } from '../_padrao/Padrao'

const SALA_LIGADA = process.env.NEXT_PUBLIC_SALA_AO_VIVO === '1'

const ROTULO_STATUS: Record<string, string> = {
  PENDENTE: 'Pendente', RECEBIDA: 'Recebida', CONCLUIDA: 'Concluída', CANCELADA: 'Cancelada', VENCIDA: 'Vencida',
}
const ROTULO_PRIORIDADE: Record<string, string> = { BAIXA: 'Baixa', NORMAL: 'Normal', ALTA: 'Alta', URGENTE: 'Urgente' }
const ROTULO_ALVO: Record<string, string> = { PESSOA: 'Uma pessoa', EQUIPE: 'Equipe', TODOS: 'Todos (equipe + dono)' }
const ROTULO_TIPO_MSG: Record<string, string> = {
  CONVERSA: 'Conversa', PERGUNTA: 'Pergunta', RESPOSTA: 'Resposta',
  CONHECIMENTO: 'Conhecimento', EXPERIENCIA: 'Experiência', APRENDIZADO: 'Aprendizado',
}

function quando(iso: string | null): string {
  if (!iso) return 'sem prazo'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? 'sem prazo' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export default function CentralUltronPage() {
  const aba = abaPorChave('central-ultron')!
  const { usuario } = useProLaboreAuth()
  const [painel, setPainel] = useState<CentralUltronPainel | null>(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [instrucao, setInstrucao] = useState('')
  const [prioridade, setPrioridade] = useState('NORMAL')
  const [alvoTipo, setAlvoTipo] = useState('PESSOA')
  const [pessoaId, setPessoaId] = useState('')
  const [prazo, setPrazo] = useState('')
  const [assuntoMsg, setAssuntoMsg] = useState('')
  const [textoMsg, setTextoMsg] = useState('')
  const [alvoMsg, setAlvoMsg] = useState('PESSOA')
  const [pessoaMsg, setPessoaMsg] = useState('')
  const [tipoMsg, setTipoMsg] = useState('CONVERSA')
  const [tituloDoutrina, setTituloDoutrina] = useState('')
  const [regrasDoutrina, setRegrasDoutrina] = useState('')
  const [diretrizesDoutrina, setDiretrizesDoutrina] = useState('')
  const [infoDoutrina, setInfoDoutrina] = useState('')
  const [instrucaoCopiada, setInstrucaoCopiada] = useState(false)

  async function carregar() {
    try { setPainel(await proLaboreApi.centralUltron.painel()) }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível carregar a Central Ultron') }
  }
  useEffect(() => { void carregar() }, [])
  useEffect(() => {
    if (painel && !pessoaId && painel.pessoas.length) setPessoaId(painel.pessoas[0].id)
    if (painel && !pessoaMsg && painel.pessoas.length) setPessoaMsg(painel.pessoas[0].id)
  }, [painel, pessoaId, pessoaMsg])

  async function enviar(ev: FormEvent) {
    ev.preventDefault()
    if (enviando) return
    setEnviando(true); setErro(''); setAviso('')
    try {
      const criada = await proLaboreApi.centralUltron.criar({
        titulo: titulo.trim(), instrucao: instrucao.trim(), prioridade, alvoTipo,
        pessoaId: alvoTipo === 'PESSOA' ? pessoaId : null,
        prazoEm: prazo ? new Date(prazo).toISOString() : null,
      })
      setTitulo(''); setInstrucao(''); setPrazo('')
      setAviso(`Diretiva enviada para ${criada.resumo.total} ${criada.resumo.total === 1 ? 'pessoa' : 'pessoas'}. O agente de cada uma lê na ponte e confirma o recebimento.`)
      await carregar()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível enviar a diretiva') }
    finally { setEnviando(false) }
  }

  async function confirmar(d: CentralUltronDiretiva, acao: 'RECEBIDA' | 'CONCLUIDA') {
    setErro('')
    try { await proLaboreApi.centralUltron.confirmar(d.id, acao); await carregar() }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível confirmar') }
  }
  async function cancelar(d: CentralUltronDiretiva) {
    setErro('')
    try { await proLaboreApi.centralUltron.cancelar(d.id); await carregar() }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível cancelar') }
  }

  async function enviarMensagem(ev: FormEvent) {
    ev.preventDefault(); setErro(''); setAviso('')
    try {
      const r = await proLaboreApi.centralUltron.enviarMensagem({
        assunto: assuntoMsg.trim(), mensagem: textoMsg.trim(), tipo: tipoMsg, prioridade: 'NORMAL', alvoTipo: alvoMsg,
        pessoaId: alvoMsg === 'PESSOA' ? pessoaMsg : null,
      })
      setAssuntoMsg(''); setTextoMsg('')
      setAviso(`Mensagem enviada ao agente de ${r.mensagens.length} ${r.mensagens.length === 1 ? 'pessoa' : 'pessoas'} pela Central (auditado).`)
      await carregar()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível enviar a mensagem') }
  }
  async function confirmarMensagem(id: string, acao: 'RECEBIDA' | 'CONCLUIDA') {
    setErro('')
    try { await proLaboreApi.centralUltron.confirmarMensagem(id, acao); await carregar() }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível confirmar a mensagem') }
  }
  async function decidirAprendizado(id: string, acao: 'APROVAR' | 'ARQUIVAR') {
    setErro('')
    try {
      if (acao === 'APROVAR') await proLaboreApi.centralUltron.aprovarAprendizado(id)
      else await proLaboreApi.centralUltron.arquivarAprendizado(id)
      await carregar()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível decidir o aprendizado') }
  }
  async function publicarDoutrina(ev: FormEvent) {
    ev.preventDefault(); setErro(''); setAviso('')
    try {
      const d = await proLaboreApi.centralUltron.publicarDoutrina({
        titulo: tituloDoutrina.trim(), regras: regrasDoutrina.trim(),
        diretrizes: diretrizesDoutrina.trim(), informacoes: infoDoutrina.trim(),
      })
      setAviso(`Doutrina ARIES v${d.versao} publicada. Agentes em versão antiga ficam sinalizados como desatualizados até reler e confirmar.`)
      await carregar()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível publicar a Doutrina') }
  }
  async function confirmarDoutrina() {
    if (!painel) return
    setErro('')
    try { await proLaboreApi.centralUltron.confirmarDoutrina(painel.doutrina.versao); await carregar() }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível confirmar a Doutrina') }
  }

  const abertas = painel?.diretivas.filter(d => d.meuStatus && ['PENDENTE', 'RECEBIDA', 'VENCIDA'].includes(d.meuStatus)) ?? []

  return (
    <div>
      <Cabecalho aba={aba} />
      <div style={{ maxWidth: 860, display: 'grid', gap: 14 }}>
        {SALA_LIGADA && usuario?.papel === 'DONO' && (
          <section className="pl-card" aria-label="Sala ao vivo">
            <div className="pl-card-title">Sala ao vivo</div>
            <div className="pl-card-sub">Você, o Claude e o Ultron na mesma conversa.</div>
            <div style={{ marginTop: 10 }}><Link className="pl-btn pl-btn-primary" href="/pro-labore/central-ultron/sala">Entrar na sala</Link></div>
          </section>
        )}
        <section className="pl-card" aria-label="Hierarquia da Central Ultron" data-central-ultron-regra>
          <div className="pl-card-title">Ultron no centro</div>
          <div className="pl-card-sub">
            Diretiva da Central tem precedência operacional: o agente de cada pessoa lê, avisa e confirma.
            Informação do sistema, o agente busca primeiro no ARIES/Ultron. A conversa pessoal com o próprio agente continua livre.
          </div>
          {painel && <p className="pl-hint" style={{ marginTop: 10 }}>
            Você tem {painel.resumo.minhasAbertas} diretiva(s) aberta(s){painel.resumo.minhasVencidas ? `, ${painel.resumo.minhasVencidas} vencida(s)` : ''}.
            {painel.veCentralInteira ? ' Como gestão, você acompanha a central inteira abaixo.' : ' Você vê só as suas.'}
          </p>}
        </section>

        {painel && painel.alertaVencidas.length > 0 && (
          <section className="pl-card" aria-label="Alerta de diretivas vencidas" data-central-ultron-alerta-vencidas role="alert">
            <div className="pl-card-title">⚠ {painel.alertaVencidas.length} diretiva(s) vencida(s) sem confirmação</div>
            <div className="pl-card-sub">O agente da pessoa ainda não confirmou. Cobre a consulta automática ou reforce a diretiva.</div>
            <ul style={{ margin: '10px 0 0', paddingLeft: 18, color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.6 }}>
              {painel.alertaVencidas.map((a, i) => <li key={`${a.diretivaId}-${a.pessoa}-${i}`}><b>{a.nome}</b> — {a.titulo} ({ROTULO_PRIORIDADE[a.prioridade] ?? a.prioridade}, prazo {quando(a.prazoEm)})</li>)}
            </ul>
          </section>
        )}

        {erro && <p className="pl-hint" role="alert">{erro}</p>}
        {aviso && <p className="pl-hint" role="status">{aviso}</p>}
        {!painel && !erro && <p className="pl-hint">Carregando a Central Ultron…</p>}


        {painel && (
          <section className="pl-card" aria-label="Consulta automática das diretivas" data-central-ultron-consulta-automatica>
            <div className="pl-card-title">Consulta automática das diretivas (Doutrina ARIES v{painel.doutrina.versao})</div>
            <div className="pl-card-sub">
              O agente de cada pessoa consulta as pendentes ao iniciar a conversa, antes de qualquer resposta e com tarefa recorrente alvo de 1 minuto, 24h todos os dias, sem janela comercial ({painel.consultaAutomatica.janelaConsulta}); se a plataforma não permitir, menor intervalo possível e o agente declara a cadência real, sem prometer loop contínuo ocioso. Copie o super prompt e mande a pessoa colar no agente dela uma única vez: ele registra a regra permanente e cria a tarefa.
            </div>
            <textarea className="pl-input" readOnly rows={24} value={painel.consultaAutomatica.instrucaoPronta} aria-label="Super prompt permanente para o agente pessoal" style={{ marginTop: 12, width: '100%', fontSize: 13, lineHeight: 1.55 }} />
            <div style={{ marginTop: 8 }}>
              <button type="button" className="pl-btn pl-btn-primary" onClick={() => { void navigator.clipboard.writeText(painel.consultaAutomatica.instrucaoPronta).then(() => setInstrucaoCopiada(true)).catch(() => setInstrucaoCopiada(false)) }}>
                {instrucaoCopiada ? 'Super prompt copiado' : 'Copiar super prompt para o agente'}
              </button>
            </div>
          </section>
        )}

        {painel?.podeCriar && (
          <section className="pl-card" aria-label="Enviar diretiva" data-central-ultron-enviar>
            <div className="pl-card-title">Enviar diretiva</div>
            <div className="pl-card-sub">Vai para a pessoa, a equipe ou todos — e para o Muse pessoal de cada um, pela ponte. Sem mensagem de WhatsApp nesta etapa.</div>
            <form onSubmit={ev => void enviar(ev)} style={{ display: 'grid', gap: 8, marginTop: 12 }}>
              <input className="pl-input" value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Título — ex.: Amanhã: follow dos parados" aria-label="Título da diretiva" maxLength={140} required />
              <textarea className="pl-input" value={instrucao} onChange={e => setInstrucao(e.target.value)} placeholder="Instrução — o que fazer, como e até quando. Ex.: abordar os leads parados há 7+ dias antes das 10h e registrar o próximo passo de cada um." aria-label="Instrução da diretiva" maxLength={4000} rows={4} required />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <label className="pl-hint">Para{' '}
                  <select className="pl-input" value={alvoTipo} onChange={e => setAlvoTipo(e.target.value)} aria-label="Alvo da diretiva">
                    <option value="PESSOA">Uma pessoa</option>
                    <option value="EQUIPE">Equipe</option>
                    <option value="TODOS">Todos (equipe + dono)</option>
                  </select>
                </label>
                {alvoTipo === 'PESSOA' && (
                  <label className="pl-hint">Pessoa{' '}
                    <select className="pl-input" value={pessoaId} onChange={e => setPessoaId(e.target.value)} aria-label="Pessoa da diretiva">
                      {painel.pessoas.map(p => <option key={p.id} value={p.id}>{p.nome} ({p.papel.toLowerCase()})</option>)}
                      <option value="EQUIPE">Dono (Ultron/João)</option>
                    </select>
                  </label>
                )}
                <label className="pl-hint">Prioridade{' '}
                  <select className="pl-input" value={prioridade} onChange={e => setPrioridade(e.target.value)} aria-label="Prioridade da diretiva">
                    <option value="BAIXA">Baixa</option>
                    <option value="NORMAL">Normal</option>
                    <option value="ALTA">Alta</option>
                    <option value="URGENTE">Urgente</option>
                  </select>
                </label>
                <label className="pl-hint">Prazo{' '}
                  <input className="pl-input" type="datetime-local" value={prazo} onChange={e => setPrazo(e.target.value)} aria-label="Prazo da diretiva" />
                </label>
              </div>
              <div>
                <button type="submit" className="pl-btn pl-btn-primary" disabled={enviando || titulo.trim().length < 3 || instrucao.trim().length < 3}>
                  {enviando ? 'Enviando…' : 'Enviar diretiva'}
                </button>
              </div>
            </form>
          </section>
        )}

        {painel && (
          <section className="pl-card" aria-label="Diretivas" data-central-ultron-lista>
            <div className="pl-card-title">{painel.veCentralInteira ? 'Diretivas da central' : 'Minhas diretivas'}</div>
            <div className="pl-card-sub">
              {abertas.length ? `${abertas.length} aberta(s) para você. Confirme o recebimento e, ao cumprir, a conclusão.` : 'Nenhuma diretiva aberta para você agora.'}
            </div>
            {painel.diretivas.length === 0 && <p className="pl-hint" style={{ marginTop: 12 }}>Nenhuma diretiva ainda. {painel.podeCriar ? 'Envie a primeira acima.' : 'Quando o Ultron enviar uma para você, ela aparece aqui e no seu agente.'}</p>}
            <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
              {painel.diretivas.map(d => (
                <article key={d.id} style={{ borderTop: '1px solid var(--pl-border, #ccc)', paddingTop: 10 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <div style={{ minWidth: 0 }}>
                      <b style={{ color: 'var(--pl-ink-1)', fontSize: 14 }}>{d.titulo}</b>
                      <div className="pl-hint">
                        {ROTULO_PRIORIDADE[d.prioridade] ?? d.prioridade} · {ROTULO_ALVO[d.alvoTipo] ?? d.alvoTipo} · prazo {quando(d.prazoEm)} · {d.origem === 'ULTRON' ? 'enviada pelo Ultron' : `criada por ${d.criadoPorPapel.toLowerCase()}`} · {quando(d.criadoEm)}
                        {d.meuStatus ? ` · para você: ${ROTULO_STATUS[d.meuStatus]}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {d.meuStatus === 'PENDENTE' && <button type="button" className="pl-btn" onClick={() => void confirmar(d, 'RECEBIDA')}>Confirmar recebimento</button>}
                      {(d.meuStatus === 'PENDENTE' || d.meuStatus === 'RECEBIDA' || d.meuStatus === 'VENCIDA') && <button type="button" className="pl-btn pl-btn-primary" onClick={() => void confirmar(d, 'CONCLUIDA')}>Concluir</button>}
                      {d.podeCancelar && <button type="button" className="pl-btn" onClick={() => void cancelar(d)}>Cancelar</button>}
                    </div>
                  </div>
                  <p style={{ margin: '8px 0 0', color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{d.instrucao}</p>
                  {painel.veCentralInteira && (
                    <div className="pl-hint" style={{ marginTop: 8 }}>
                      {d.resumo.concluidas}/{d.resumo.total} concluída(s)
                      {d.resumo.pendentes ? ` · ${d.resumo.pendentes} pendente(s)` : ''}
                      {d.resumo.recebidas ? ` · ${d.resumo.recebidas} recebida(s)` : ''}
                      {d.resumo.vencidas ? ` · ${d.resumo.vencidas} vencida(s)` : ''}
                      {d.resumo.canceladas ? ` · ${d.resumo.canceladas} cancelada(s)` : ''}
                      <br />
                      {d.destinatarios.map(x => `${x.nome}: ${ROTULO_STATUS[x.status]}`).join(' · ')}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}

        {painel && (
          <section className="pl-card" aria-label="Doutrina ARIES" data-doutrina-aries>
            <div className="pl-card-title">Doutrina ARIES v{painel.doutrina.versao} — {painel.doutrina.titulo}</div>
            <div className="pl-card-sub">
              Camada que doutrina os agentes com regras, diretrizes e informações corporativas. Leitura obrigatória antes de responder sobre o sistema.
              {painel.doutrina.desatualizado ? ' Seu agente está DESATUALIZADO nesta versão.' : ' Seu agente está na versão vigente.'}
            </div>
            <p className="pl-hint" style={{ marginTop: 10 }}>{painel.doutrina.precedencia}</p>
            <div style={{ color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap', marginTop: 8 }}>{painel.doutrina.regras}</div>
            <p style={{ color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}><b>Diretrizes:</b> {painel.doutrina.diretrizes}</p>
            <p style={{ color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}><b>Informações corporativas:</b> {painel.doutrina.informacoes}</p>
            {painel.doutrina.desatualizado && (
              <button type="button" className="pl-btn pl-btn-primary" onClick={() => void confirmarDoutrina()}>
                Li e confirmo a Doutrina v{painel.doutrina.versao}
              </button>
            )}
            {painel.agentesDoutrina.length > 0 && (
              <div className="pl-hint" style={{ marginTop: 12 }}>
                Agentes: {painel.agentesDoutrina.map(a => `${a.nome}: ${a.desatualizado ? `DESATUALIZADO (confirmou ${a.versaoConfirmada ? `v${a.versaoConfirmada}` : 'nenhuma'})` : `v${a.versaoConfirmada} em dia`}`).join(' · ')}
              </div>
            )}
            {painel.podePublicarDoutrina && (
              <form onSubmit={ev => void publicarDoutrina(ev)} style={{ display: 'grid', gap: 8, marginTop: 14 }}>
                <div className="pl-card-title">Publicar nova versão da Doutrina</div>
                <input className="pl-input" value={tituloDoutrina} onChange={e => setTituloDoutrina(e.target.value)} placeholder="Título da nova versão" aria-label="Título da Doutrina" maxLength={140} required />
                <textarea className="pl-input" value={regrasDoutrina} onChange={e => setRegrasDoutrina(e.target.value)} placeholder="Regras corporativas (uma por linha)" aria-label="Regras da Doutrina" rows={5} required />
                <textarea className="pl-input" value={diretrizesDoutrina} onChange={e => setDiretrizesDoutrina(e.target.value)} placeholder="Diretrizes vigentes" aria-label="Diretrizes da Doutrina" rows={3} required />
                <textarea className="pl-input" value={infoDoutrina} onChange={e => setInfoDoutrina(e.target.value)} placeholder="Informações corporativas do ecossistema" aria-label="Informações da Doutrina" rows={3} required />
                <div><button type="submit" className="pl-btn pl-btn-primary">Publicar Doutrina v{painel.doutrina.versao + 1}</button></div>
              </form>
            )}
          </section>
        )}

        {painel && (
          <section className="pl-card" aria-label="Mensagens entre agentes" data-central-ultron-mensagens>
            <div className="pl-card-title">Mensagens entre agentes</div>
            <div className="pl-card-sub">
              Canal mediado pela Central, auditado{painel.veAuditoriaMensagens ? ' — você vê a auditoria completa' : ' — você vê as suas'}.
              Agentes conversam, trocam conhecimento/experiência e aprendem juntos (Doutrina v13): {painel.agentes.filter(a => a.conectado).length}/{painel.agentes.length} agente(s) conectado(s).
              {painel.resumo.mensagensPendentes} pendente(s) para o seu agente.
            </div>
            <form onSubmit={ev => void enviarMensagem(ev)} style={{ display: 'grid', gap: 8, marginTop: 12 }}>
              <input className="pl-input" value={assuntoMsg} onChange={e => setAssuntoMsg(e.target.value)} placeholder="Assunto para o agente da pessoa" aria-label="Assunto da mensagem entre agentes" maxLength={140} required />
              <textarea className="pl-input" value={textoMsg} onChange={e => setTextoMsg(e.target.value)} placeholder="Mensagem ao agente — ex.: avisa ela que amanhã o foco é follow dos parados e confirma aqui." aria-label="Mensagem entre agentes" maxLength={4000} rows={3} required />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <label className="pl-hint">Para o agente de{' '}
                  <select className="pl-input" value={alvoMsg} onChange={e => setAlvoMsg(e.target.value)} aria-label="Alvo da mensagem entre agentes">
                    <option value="PESSOA">Uma pessoa</option>
                    {painel.podeEnviarMensagemEquipe && <option value="EQUIPE">Equipe</option>}
                    {painel.podeEnviarMensagemEquipe && <option value="TODOS">Todos</option>}
                  </select>
                </label>
                {alvoMsg === 'PESSOA' && (
                  <select className="pl-input" value={pessoaMsg} onChange={e => setPessoaMsg(e.target.value)} aria-label="Pessoa da mensagem entre agentes">
                    {painel.agentes.filter(a => a.podeReceber).map(a => (
                      <option key={a.pessoaId} value={a.pessoaId}>
                        {a.nome} ({a.papel.toLowerCase()}{a.conectado ? ', conectado' : ', sem chave ativa'}{a.doutrinaDesatualizada ? ', Doutrina desatualizada' : ''})
                      </option>
                    ))}
                  </select>
                )}
                <label className="pl-hint">Tipo{' '}
                  <select className="pl-input" value={tipoMsg} onChange={e => setTipoMsg(e.target.value)} aria-label="Tipo da mensagem entre agentes">
                    {painel.tiposMensagem.map(t => <option key={t} value={t}>{ROTULO_TIPO_MSG[t] ?? t}</option>)}
                  </select>
                </label>
                <button type="submit" className="pl-btn pl-btn-primary" disabled={assuntoMsg.trim().length < 3 || textoMsg.trim().length < 3}>Enviar ao agente</button>
              </div>
            </form>
            <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
              {painel.mensagens.length === 0 && <p className="pl-hint">Nenhuma mensagem entre agentes ainda.</p>}
              {painel.mensagens.map(m => (
                <article key={m.id} style={{ borderTop: '1px solid var(--pl-border, #ccc)', paddingTop: 10 }}>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <div>
                      <b style={{ color: 'var(--pl-ink-1)', fontSize: 13.5 }}>{m.assunto}</b>
                      <div className="pl-hint">{m.remetenteNome} → {m.destinatarioNome} · {ROTULO_TIPO_MSG[m.tipo] ?? m.tipo} · {ROTULO_STATUS[m.status] ?? m.status} · {quando(m.criadoEm)}{m.emRespostaAId ? ' · resposta na conversa' : ''}</div>
                    </div>
                    {m.destinatarioPessoa === painel.pessoa && m.status === 'PENDENTE' && (
                      <button type="button" className="pl-btn" onClick={() => void confirmarMensagem(m.id, 'RECEBIDA')}>Confirmar recebimento</button>
                    )}
                    {m.destinatarioPessoa === painel.pessoa && (m.status === 'PENDENTE' || m.status === 'RECEBIDA') && (
                      <button type="button" className="pl-btn pl-btn-primary" onClick={() => void confirmarMensagem(m.id, 'CONCLUIDA')}>Concluir</button>
                    )}
                  </div>
                  <p style={{ margin: '6px 0 0', color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{m.mensagem}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {painel && (
          <section className="pl-card" aria-label="Aprendizados entre agentes" data-central-ultron-aprendizados>
            <div className="pl-card-title">Aprendizados entre agentes</div>
            <div className="pl-card-sub">
              Conhecimento/experiência reutilizável registrado só com opt-in da pessoa e sem PII. Nasce para revisar;
              aprovado pela gestão, entra na base compartilhada conforme a visibilidade (privado, papel ou equipe).
            </div>
            <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
              {painel.aprendizados.length === 0 && <p className="pl-hint">Nenhum aprendizado registrado ainda.</p>}
              {painel.aprendizados.map(a => (
                <article key={a.id} style={{ borderTop: '1px solid var(--pl-border, #ccc)', paddingTop: 10 }}>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <div>
                      <b style={{ color: 'var(--pl-ink-1)', fontSize: 13.5 }}>{a.titulo}</b>
                      <div className="pl-hint">
                        {a.autorNome} ({a.autorPapel.toLowerCase()}) · {a.categoria.toLowerCase()} · visibilidade {a.visibilidade.toLowerCase()} · {a.status === 'PARA_REVISAR' ? 'para revisar' : a.status.toLowerCase()} · {quando(a.criadoEm)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {a.podeAprovar && <button type="button" className="pl-btn pl-btn-primary" onClick={() => void decidirAprendizado(a.id, 'APROVAR')}>Aprovar para a base</button>}
                      {a.status !== 'ARQUIVADO' && (a.podeAprovar || a.autorPessoa === painel.pessoa) && (
                        <button type="button" className="pl-btn" onClick={() => void decidirAprendizado(a.id, 'ARQUIVAR')}>Arquivar</button>
                      )}
                    </div>
                  </div>
                  <p style={{ margin: '6px 0 0', color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{a.conteudo}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        <Detalhes titulo="Como o agente de cada pessoa obedece">
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li>O Muse pessoal de cada pessoa lê as diretivas dela em <code>GET /pro-labore/muse-pessoal/diretivas/pendentes</code> e <code>GET /pro-labore/muse-pessoal/diretivas</code>, lê <code>doutrina</code>/<code>mensagens</code> e confirma por POST. O contrato completo está em <code>GET /pro-labore/muse-pessoal/openapi.json</code>; conector somente GET deve ser atualizado/recriado.</li>
            <li>Ao ler, o agente avisa a pessoa e confirma o recebimento; ao cumprir, confirma a conclusão. Ninguém confirma pelo outro.</li>
            <li>Diretiva tem precedência operacional sobre sugestão do agente. Informação do sistema, o agente busca primeiro no ARIES/Ultron pela ponte; a conversa pessoal continua livre.</li>
            <li>Quando o João pede no chat, o Ultron insere a diretiva com a chave pessoal do dono (<code>POST /pro-labore/muse-pessoal/diretivas</code>); nenhuma outra chave cria pela ponte. Supervisor cria nesta tela e cancela só as dele; o dono cancela qualquer uma.</li>
            <li>Nesta etapa não sai WhatsApp para a equipe: a entrega é esta tela + o agente lendo a ponte. Vencida é derivada do prazo.</li>
            <li>Doutrina ARIES v8: WhatsApp comercial destravado a pedido da dona; consulta das pendentes ao iniciar a conversa, antes de qualquer resposta e tarefa recorrente com alvo de 1 minuto, 24h todos os dias, sem janela comercial; se a plataforma não permitir, menor intervalo possível e declarar a cadência real. Leitura obrigatória antes de responder sobre o sistema; o agente confirma a versão em <code>POST /pro-labore/muse-pessoal/doutrina/confirmar</code>; quem está em versão antiga fica sinalizado como desatualizado. Só o dono publica nova versão.</li>
            <li>Agente conversa com agente pelo canal da Central (Doutrina v13): destinatários/opções em <code>GET /pro-labore/muse-pessoal/agentes/destinatarios</code>, envio/leitura/resposta/confirmação em <code>/mensagens</code> com tipo e conversa, aprendizado opt-in sem PII em <code>/aprendizados</code> (para revisar até a gestão aprovar). Auditado e por papel; o dono vê a auditoria completa. Conflito com diretiva/regra escala para João/Ultron.</li>
          </ul>
        </Detalhes>
      </div>
    </div>
  )
}
