'use client'

// Pergunte ao ARIES: responde qualquer pergunta, como um chat. Sobre a loja, o
// ARIES consulta a Central de Conhecimento (com as permissões de quem pergunta;
// valores em R$ preenchidos pelo sistema, nunca pela IA — PDF 07); sobre outros
// assuntos, usa o próprio conhecimento e a internet, citando as fontes. A conversa
// tem memória das últimas trocas. Sem a IA ligada, cai no Pergunte por regras
// (números do dicionário com período, comparação e link para a tela).
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { filaPensamentoApi, telasApi, type PedidoPensamento, type RespostaAries } from '@/lib/proLaboreApi'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'
import { StatusChip, useTelas } from './Padrao'
import { EsferaAries } from './EsferaAries'
import { CockpitAries } from './CockpitAries'
import { useSegundoCerebro } from './SegundoCerebro'
import { useSearchParams } from 'next/navigation'

// Redesign 01/12: as sugestões vêm em dois grupos, como na proposta.
const SUGESTOES = [
  { grupo: 'Sobre a operação', itens: ['Por onde eu começo hoje?', 'Como está a previsão de fechamento do mês?', 'Quais leads quentes estão parados há mais de 3 dias?', 'Quanto falta para eu bater a meta?', 'Quais motos estão há mais tempo no estoque?'] },
  { grupo: 'Sobre o mundo', itens: ['Como funciona o financiamento com CNH em processo?'] },
]
const saudacao = () => { const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false })) % 24; return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite' }

export function PergunteChat({ inicial, compacto }: { inicial?: string; compacto?: boolean }) {
  const { registrarAcao } = useTelas()
  const { usuario } = useProLaboreAuth()
  const cerebro = useSegundoCerebro()
  const params = useSearchParams()
  const soCerebroHome = cerebro && usuario?.papel === 'DONO' && params.get('cerebro') !== 'antigo'
  const [ola] = useState(saudacao)
  const primeiroNome = usuario?.nome?.trim().split(/\s+/)[0] ?? ''
  const [texto, setTexto] = useState(inicial ?? '')
  const [conversa, setConversa] = useState<RespostaAries[]>([])
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const fim = useRef<HTMLDivElement>(null)
  const enviado = useRef(false)
  async function perguntar(q: string) {
    const p = q.trim()
    if (p.length < 3 || carregando) return
    setErro(null); setCarregando(true)
    try { const r = await telasApi.perguntar(p, conversa.slice(-6).map(x => ({ pergunta: x.pergunta, resposta: x.resposta }))); setConversa(c => [...c, r]); setTexto(''); registrarAcao('pergunte:perguntar') } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível perguntar agora') } finally { setCarregando(false) }
  }
  useEffect(() => { if (inicial && !enviado.current) { enviado.current = true; void perguntar(inicial) } })
  useEffect(() => { if (conversa.length) fim.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }) }, [conversa.length])
  // Tela de entrada (aba cheia, conversa vazia): a visão geral com a esfera, as áreas e a barra de pergunta.
  if (!compacto && conversa.length === 0 && !carregando) return (
    <div data-pergunte>
      <CockpitAries saudacao={`${ola}${primeiroNome ? `, ${primeiroNome}` : ''}`} perguntar={q => void perguntar(q)} carregando={carregando} />
      {erro && <p className="pl-hint" role="alert" style={{ textAlign: 'center' }}>{erro}</p>}
      {!soCerebroHome && <PedidosAoAries />}
    </div>
  )
  return (
    <div data-pergunte className={compacto ? undefined : 'ar-pg-coluna'}>
      {conversa.length === 0 && !carregando && (
        <div className="ar-pg-vazio" style={{ marginBottom: 12 }} data-pergunte-vazio>
          {!compacto && <div className="ar-pg-orbe"><EsferaAries tamanho={300} /></div>}
          <h3>{compacto ? 'Pergunte qualquer coisa' : `${ola}${primeiroNome ? `, ${primeiroNome}` : ''}. O que você quer saber?`}</h3>
          <p>Sobre a sua operação (leads, vendas, metas, estoque, atividades, o seu dia e a sua fila), o ARIES consulta o sistema com o seu acesso e lembra do que você pedir. Sobre qualquer outro assunto, responde como um chat e busca na internet quando precisa, citando as fontes.</p>
          {SUGESTOES.map(g => (
            <div key={g.grupo} className="ar-pg-grupo">
              <span className="ar-pg-grupo-nome">{g.grupo}</span>
              <div className="ar-pg-sugestoes">{g.itens.map(s => <button key={s} type="button" className="pl-btn" onClick={() => void perguntar(s)}>{s}</button>)}</div>
            </div>
          ))}
        </div>
      )}
      <PedidosAoAries />
      {conversa.map(r => <Resposta key={r.id} r={r} compacto={compacto} />)}
      {carregando && <div className="ar-pg-pensando" data-pensando><EsferaAries tamanho={56} pensando /><p className="pl-hint" style={{ margin: 0 }}>O ARIES está pensando e consultando o que precisa…</p></div>}
      {erro && <p className="pl-hint" role="alert">{erro}</p>}
      <div ref={fim} />
      <form onSubmit={e => { e.preventDefault(); void perguntar(texto) }} style={{ display: 'flex', gap: 6, marginTop: 8, position: compacto ? 'sticky' : undefined, bottom: 0, background: 'var(--pl-bg)', paddingTop: 6 }}>
        <input className="pl-input" value={texto} onChange={e => setTexto(e.target.value)} placeholder={conversa.length ? 'Continue a conversa…' : 'Pergunte qualquer coisa ao ARIES'} aria-label="Sua pergunta" maxLength={2000} data-pergunta-campo />
        <button type="submit" className="pl-btn pl-btn-primary" disabled={carregando || texto.trim().length < 3} data-perguntar>Perguntar</button>
      </form>
    </div>
  )
}

function Resposta({ r, compacto }: { r: RespostaAries; compacto?: boolean }) {
  const { registrarAcao } = useTelas()
  const [acao, setAcao] = useState(r.acaoProposta)
  const [criada, setCriada] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [errada, setErrada] = useState(false)
  async function marcarErrada() {
    try { await telasApi.marcarErrada(r.id); setErrada(true); registrarAcao('pergunte:resposta-errada') } catch (e) { setMsg(e instanceof Error ? e.message : 'Não foi possível') }
  }
  async function criar() {
    if (!acao) return
    try { const a = await telasApi.criarAcaoPergunta(r.id, acao.texto, acao.prazo); setCriada(a.codigo ?? 'criada'); registrarAcao('pergunte:criar-atividade') } catch (e) { setMsg(e instanceof Error ? e.message : 'Não foi possível') }
  }
  return (
    <>
      <div className="ar-pergunte-bolha ar-eu">{r.pergunta}</div>
      <div className="ar-pergunte-bolha" data-resposta={r.naoSabe ? 'nao-sabe' : 'numeros'}>
        <div style={{ fontSize: '.72rem', color: 'var(--pl-ink-muted)', marginBottom: 4 }}>ARIES</div>
        <TextoAries texto={r.resposta} />
        {r.semIa && <div className="pl-hint" style={{ marginTop: 6 }} data-sem-ia>Respondido pelas regras, sem a IA paga. Os detalhes ficam na Saúde da Central.</div>}
        {!r.usouIa && <PensarAries id={r.id} />}
        {!!r.origens?.length && (
          <div className="ar-pergunte-origens" data-origens>
            {r.origens.map(o => (
              <div key={o.fonte} className="pl-hint" data-origem={o.fonte}>
                <b>{o.nome}</b> · {o.tipo}{o.atualizadoEm ? ` · atualizado ${new Date(o.atualizadoEm).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}
                {o.atrasada && <span className="pl-status-badge atencao" style={{ marginLeft: 6 }}>pode estar desatualizado</span>}
                {o.tela && <> · <Link href={o.tela} onClick={() => registrarAcao('pergunte:abrir-origem')}>Abrir a tela →</Link></>}
              </div>
            ))}
          </div>
        )}
        {!r.origens?.length && !!r.consultas?.length && <div className="pl-hint" style={{ marginTop: 6 }} data-consultas>Consultou: {r.consultas.join(' · ')}</div>}
        {!!r.fontes?.length && (
          <div className="ar-pergunte-fontes" data-fontes>
            <span className="pl-hint">Fontes:</span>
            {r.fontes.map((f, i) => <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer" className="pl-hint" title={f.url}>{i + 1}. {f.titulo || f.url}</a>)}
          </div>
        )}
        {r.numeros.map(n => (
          <div className="ar-pergunte-num" key={n.id} data-numero-resposta={n.chave}>
            <span><b>{n.nome}</b> · {n.escopo} · {n.periodoTexto}</span><span><b>{n.valorTexto}</b> <StatusChip status={n.faixa} /></span>
            <span className="pl-hint">{n.comparacao ? `Mesmo intervalo anterior: ${n.comparacao.valorTexto}${n.comparacao.variacao != null ? ` (${n.comparacao.variacao > 0 ? '+' : ''}${n.comparacao.variacao.toLocaleString('pt-BR')}%)` : ''}` : 'Sem comparação (retrato de agora)'}{n.meta ? ` · meta ${n.meta.valorTexto}` : ''}</span>
            <Link href={n.link} className="pl-hint" data-link-origem onClick={() => registrarAcao('pergunte:abrir-origem')}>Abrir a tela →</Link>
            {n.aviso && <span className="pl-hint" style={{ gridColumn: '1 / -1', color: 'var(--ar-estado-atencao)' }} data-aviso-qualidade>{n.aviso}</span>}
          </div>
        ))}
        {acao && !criada && (
          <div style={{ marginTop: 8, borderTop: '1px solid var(--pl-border)', paddingTop: 8 }} data-acao-proposta>
            <div className="pl-hint" style={{ marginBottom: 4 }}>Ação sugerida (vira uma atividade só depois que você confirmar):</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: compacto ? 'wrap' : 'nowrap' }}>
              <input className="pl-input" value={acao.texto} onChange={e => setAcao({ ...acao, texto: e.target.value })} aria-label="O que fazer" />
              <button type="button" className="pl-btn pl-btn-primary" onClick={() => void criar()}>Criar a atividade</button>
            </div>
          </div>
        )}
        {criada && <p className="pl-hint" role="status" style={{ margin: '8px 0 0' }}>Atividade {criada} criada para você.</p>}
        {msg && <p className="pl-hint" role="alert">{msg}</p>}
        <div style={{ marginTop: 6 }}>
          {errada
            ? <span className="pl-hint" role="status">Obrigado: a resposta foi para a Saúde da Central, para o dono revisar.</span>
            : <button type="button" className="pl-link-action" onClick={() => void marcarErrada()} data-resposta-errada>Resposta errada?</button>}
        </div>
      </div>
    </>
  )
}

const QUEM: Record<string, string> = { ULTRON: 'Ultron', CLAUDE: 'Claude' }
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
function situacaoTexto(p: PedidoPensamento): string {
  if (p.situacao === 'RESPONDIDA') return `Respondido por ${QUEM[p.respondidoPor ?? ''] ?? 'ARIES'} em ${dataHora(p.respondidoEm!)} · números de ${dataHora(p.numerosDe)}`
  if (p.situacao === 'EXPIRADA') return 'Ninguém conseguiu pensar a tempo. Vale a resposta pelas regras; se quiser, pergunte de novo.'
  return `${p.situacao === 'EM_ANDAMENTO' ? `${QUEM[p.respondidoPor ?? ''] ?? 'O ARIES'} está pensando` : 'Na fila do ARIES'} · resposta ${p.prazoTexto ?? 'em breve'}${p.atrasada ? ' · passou do prazo, ainda na fila' : ''}`
}

/**
 * IA sem custo novo: a resposta saiu pelas regras na hora; a pessoa pode mandar a pergunta para o ARIES
 * pensar (Ultron ou Claude, pela fila, sem API paga). O prazo é dito antes; a resposta chega nesta tela.
 */
function PensarAries({ id }: { id: string }) {
  const { registrarAcao } = useTelas()
  const [pedido, setPedido] = useState<PedidoPensamento | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  async function pensar() {
    setOcupado(true); setMsg(null)
    try { setPedido(await filaPensamentoApi.pensarPergunta(id)); registrarAcao('pergunte:mandar-pensar') } catch (e) { setMsg(e instanceof Error ? e.message : 'Não foi possível mandar agora') } finally { setOcupado(false) }
  }
  async function atualizar() {
    try { const r = await filaPensamentoApi.minhas(); const p = r.itens.find(i => i.id === pedido?.id); if (p) setPedido(p) } catch { /* segue com o que tem */ }
  }
  if (!pedido) return (
    <div style={{ marginTop: 8 }} data-pensar>
      <button type="button" className="pl-btn" onClick={() => void pensar()} disabled={ocupado} data-mandar-pensar>{ocupado ? 'Mandando…' : 'Mandar para o ARIES pensar'}</button>
      <span className="pl-hint" style={{ marginLeft: 8 }}>Uma resposta mais pensada, em até 4 horas (fora do horário pode passar disso).</span>
      {msg && <p className="pl-hint" role="alert">{msg}</p>}
    </div>
  )
  return (
    <div className="pl-hint" style={{ marginTop: 8 }} data-pedido-pensar={pedido.situacao} role="status">
      {situacaoTexto(pedido)}
      {pedido.situacao === 'RESPONDIDA' && pedido.resposta && <div style={{ marginTop: 6, color: 'var(--pl-ink)' }}><TextoAries texto={pedido.resposta} /></div>}
      {(pedido.situacao === 'ABERTA' || pedido.situacao === 'EM_ANDAMENTO') && <> · <button type="button" className="pl-link-action" onClick={() => void atualizar()} data-atualizar-pedido>Ver se já respondeu</button></>}
    </div>
  )
}

/** Pedidos de pergunta que a pessoa mandou para o ARIES pensar (as respostas chegam aqui depois). */
function PedidosAoAries() {
  const [itens, setItens] = useState<PedidoPensamento[] | null>(null)
  useEffect(() => {
    let vivo = true
    filaPensamentoApi.minhas().then(r => { if (vivo) setItens(r.itens.filter(i => i.tipo === 'PERGUNTA').slice(0, 5)) }).catch(() => { if (vivo) setItens([]) })
    return () => { vivo = false }
  }, [])
  if (!itens?.length) return null
  const respondidas = itens.filter(i => i.situacao === 'RESPONDIDA').length
  return (
    <details className="ar-pergunte-bolha" style={{ marginBottom: 10 }} data-pedidos-aries>
      <summary style={{ cursor: 'pointer' }}>Perguntas que você mandou o ARIES pensar · {respondidas} respondida(s)</summary>
      {itens.map(p => (
        <div key={p.id} style={{ marginTop: 8, borderTop: '1px solid var(--pl-border)', paddingTop: 8 }} data-pedido-aries={p.situacao}>
          <b>{p.pedido}</b>
          <div className="pl-hint">{situacaoTexto(p)}</div>
          {p.situacao === 'RESPONDIDA' && p.resposta && <TextoAries texto={p.resposta} />}
        </div>
      ))}
    </details>
  )
}

/** Texto da resposta com o básico de formatação (negrito, listas, títulos, links internos). */
function TextoAries({ texto }: { texto: string }) {
  const blocos: ReactNode[] = []
  let lista: { ordenada: boolean; itens: string[] } | null = null
  const fecharLista = () => {
    if (!lista) return
    const Tag = lista.ordenada ? 'ol' : 'ul'
    blocos.push(<Tag key={blocos.length} style={{ margin: '4px 0', paddingLeft: 20 }}>{lista.itens.map((t, i) => <li key={i}>{inline(t)}</li>)}</Tag>)
    lista = null
  }
  for (const linha of texto.split('\n')) {
    const l = linha.trimEnd()
    const item = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(l)
    if (item) {
      const ordenada = !!item[2]
      if (!lista || lista.ordenada !== ordenada) { fecharLista(); lista = { ordenada, itens: [] } }
      lista.itens.push(item[3])
      continue
    }
    fecharLista()
    if (!l.trim()) continue
    const titulo = /^#{1,4}\s+(.*)$/.exec(l)
    blocos.push(titulo ? <p key={blocos.length} style={{ margin: '8px 0 2px', fontWeight: 600 }}>{inline(titulo[1])}</p> : <p key={blocos.length} style={{ margin: '4px 0' }}>{inline(l)}</p>)
  }
  fecharLista()
  return <div className="ar-pergunte-texto" data-texto-resposta>{blocos}</div>
}

function inline(t: string): ReactNode {
  const partes = t.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\)|\/pro-labore\/[\w\-/?=&%.]+)/g)
  return partes.map((p, i) => {
    const negrito = /^\*\*([^*]+)\*\*$/.exec(p)
    if (negrito) return <b key={i}>{negrito[1]}</b>
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p)
    if (link) return link[2].startsWith('/') ? <Link key={i} href={link[2]}>{link[1]}</Link> : <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a>
    if (p.startsWith('/pro-labore/')) return <Link key={i} href={p}>{p}</Link>
    return <Fragment key={i}>{p}</Fragment>
  })
}

/** Atalho acessível de qualquer tela: abre o Pergunte ao ARIES numa gaveta. */
export function AtalhoAries() {
  const [aberto, setAberto] = useState(false)
  // Pergunta pronta (ex.: "Preparar com o ARIES" no painel do lead): abre a gaveta já perguntando.
  const [pronta, setPronta] = useState<{ texto: string; n: number } | null>(null)
  useEffect(() => {
    const abrir = (e: Event) => { const q = (e as CustomEvent<{ pergunta?: string } | undefined>).detail?.pergunta; if (q) setPronta(x => ({ texto: q, n: (x?.n ?? 0) + 1 })); setAberto(true) }
    const tecla = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); setAberto(a => !a) } if (e.key === 'Escape') setAberto(false) }
    window.addEventListener('ar-abrir-pergunte', abrir); window.addEventListener('keydown', tecla)
    return () => { window.removeEventListener('ar-abrir-pergunte', abrir); window.removeEventListener('keydown', tecla) }
  }, [])
  return (
    <>
      {!aberto && (
        <button type="button" className="ar-atalho-aries" onClick={() => setAberto(true)} data-atalho-pergunte title="Pergunte ao ARIES (Ctrl+J)" aria-label="Pergunte ao ARIES">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z" /><path d="M18 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></svg>
        </button>
      )}
      {aberto && (
        <div className="ar-gaveta" role="dialog" aria-label="Pergunte ao ARIES" data-gaveta-pergunte>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderBottom: '1px solid var(--pl-border)' }}>
            <b>Pergunte ao ARIES</b>
            <div style={{ display: 'flex', gap: 6 }}><Link className="pl-btn" href="/pro-labore/pergunte" onClick={() => setAberto(false)}>Abrir a aba</Link><button type="button" className="pl-btn ar-gaveta-recolher" onClick={() => setAberto(false)} aria-label="Recolher" title="Recolher (Esc)" data-recolher-gaveta><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>Recolher</button></div>
          </div>
          <div className="ar-gaveta-corpo"><PergunteChat key={pronta?.n ?? 0} compacto inicial={pronta?.texto} /></div>
        </div>
      )}
    </>
  )
}
