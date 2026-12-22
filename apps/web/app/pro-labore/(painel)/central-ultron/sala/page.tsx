'use client'

// Sala ao vivo: João, Claude e Ultron na mesma conversa. Só o dono, atrás de SALA_AO_VIVO (API).
// A tela só grava e lê: o Claude escuta pelo conector (assinatura do João, sem API paga) e o Ultron, pela ponte.
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { proLaboreApi, type EstadoSala, type MensagemSala, type ParaSala, type PresencaSala } from '@/lib/proLaboreApi'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'
import './sala.css'

const NOME = { JOAO: 'Você', CLAUDE: 'Claude', ULTRON: 'Ultron' } as const
const PARA: Array<{ valor: ParaSala; nome: string }> = [{ valor: 'TODOS', nome: 'Os dois' }, { valor: 'CLAUDE', nome: 'Claude' }, { valor: 'ULTRON', nome: 'Ultron' }]
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const msgErro = (e: unknown, padrao: string) => (e instanceof Error ? e.message : padrao)

export default function SalaPage() {
  const { usuario } = useProLaboreAuth()
  const dono = usuario?.papel === 'DONO'
  const [estado, setEstado] = useState<EstadoSala | null>(null)
  const [desligada, setDesligada] = useState(false)
  const [semConexao, setSemConexao] = useState(false)
  const [erro, setErro] = useState('')
  const [texto, setTexto] = useState('')
  const [para, setPara] = useState<ParaSala>('TODOS')
  const [enviando, setEnviando] = useState(false)
  const lista = useRef<HTMLDivElement>(null)
  const noFim = useRef(true)

  const carregar = useCallback(async () => {
    try { setEstado(await proLaboreApi.sala.estado()); setSemConexao(false); setDesligada(false) }
    catch (e) { if ((e as { codigo?: string }).codigo === 'SALA_DESLIGADA') setDesligada(true); else setSemConexao(true) }
  }, [])

  // Rápido na hora da conversa, devagar quando está parada, e nada com a aba escondida.
  useEffect(() => {
    if (!dono || desligada) return
    let vivo = true
    let relogio: ReturnType<typeof setTimeout> | undefined
    let paradas = 0
    const girar = async () => {
      if (document.visibilityState === 'visible') { await carregar(); paradas++ }
      if (vivo) relogio = setTimeout(() => void girar(), paradas < 60 ? 2000 : 6000)
    }
    const acordar = () => { paradas = 0 }
    void girar()
    window.addEventListener('keydown', acordar); window.addEventListener('pointerdown', acordar)
    return () => { vivo = false; clearTimeout(relogio); window.removeEventListener('keydown', acordar); window.removeEventListener('pointerdown', acordar) }
  }, [dono, desligada, carregar])

  const mensagens = estado?.mensagens ?? []
  const quantas = mensagens.length
  const ultima = mensagens[quantas - 1]?.id
  useEffect(() => { const el = lista.current; if (el && noFim.current) el.scrollTop = el.scrollHeight }, [ultima])

  const juntar = (m: MensagemSala) => setEstado(s => (s && !s.mensagens.some(x => x.id === m.id) ? { ...s, mensagens: [...s.mensagens, m] } : s))

  async function enviar(ev?: FormEvent) {
    ev?.preventDefault()
    const t = texto.trim()
    if (!t || enviando) return
    setEnviando(true); setErro(''); noFim.current = true
    try {
      const m = await proLaboreApi.sala.enviar(t, para)
      juntar(m); setTexto('')
    } catch (e) { setErro(msgErro(e, 'Não foi possível enviar.')) }
    finally { setEnviando(false) }
  }
  const tecla = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void enviar() }
  }

  if (!usuario) return null
  if (!dono) return <p className="pl-hint">A sala ao vivo é só para o dono da operação.</p>
  if (desligada) return <p className="pl-hint">A sala ao vivo está desligada. Ligue SALA_AO_VIVO=1 na API para usar.</p>

  const ultimaDoJoao = [...mensagens].reverse().find(m => m.autor === 'JOAO')
  const espera = (agente: 'CLAUDE' | 'ULTRON') => !!ultimaDoJoao && (ultimaDoJoao.para === 'TODOS' || ultimaDoJoao.para === agente) && !mensagens.some(m => m.autor === agente && m.criadoEm > ultimaDoJoao.criadoEm)
  const presenca = (p?: PresencaSala) => (!p ? '…' : p.naSala ? 'na sala' : p.vistoEm ? `visto às ${hora(p.vistoEm)}` : 'ainda não entrou')

  return (
    <div className="sala">
      <header className="sala-topo">
        <div>
          <Link className="pl-link-action" href="/pro-labore/central-ultron">← Central Ultron</Link>
          <h1>Sala ao vivo</h1>
        </div>
        <ul className="sala-presenca" aria-label="Quem está na sala">
          <li data-on={estado?.claude.naSala ? 1 : 0}>Claude: {presenca(estado?.claude)}</li>
          <li data-on={estado?.ultron.naSala ? 1 : 0}>Ultron: {presenca(estado?.ultron)}</li>
        </ul>
      </header>

      <div className="sala-lista" ref={lista} role="log" aria-live="polite" aria-label="Conversa" tabIndex={0}
        onScroll={e => { const el = e.currentTarget; noFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }}>
        {!estado && <p className="pl-hint">{semConexao ? 'Sem conexão com o sistema. Tentando de novo…' : 'Entrando na sala…'}</p>}
        {estado && quantas === 0 && <p className="pl-hint sala-vazia">Mande a primeira mensagem. O Claude e o Ultron leem a mesma conversa.</p>}
        {mensagens.map(m => (
          <article key={m.id} className="sala-fala" data-autor={m.autor}>
            <div className="sala-quem"><b>{NOME[m.autor]}</b>{m.autor === 'JOAO' && m.para !== 'TODOS' ? ` para ${NOME[m.para]}` : ''} <time dateTime={m.criadoEm}>{hora(m.criadoEm)}</time></div>
            <p>{m.texto}</p>
          </article>
        ))}
        {estado && espera('CLAUDE') && <p className="sala-status" role="status">{estado.claude.naSala ? 'Claude está respondendo…' : 'O Claude está fora. No app do Claude, peça: “entra na sala ao vivo do ARIES”.'}</p>}
        {estado && espera('ULTRON') && <p className="sala-status" role="status">{estado.ultron.naSala ? 'Ultron está respondendo…' : ultimaDoJoao?.ultronAvisado ? 'O Ultron recebeu o aviso.' : 'O Ultron recebe quando consultar o canal.'}</p>}
      </div>

      <form className="sala-envio" onSubmit={ev => void enviar(ev)}>
        <fieldset className="sala-para">
          <legend>Falar com</legend>
          {PARA.map(p => (
            <label key={p.valor}><input type="radio" name="para" value={p.valor} checked={para === p.valor} onChange={() => setPara(p.valor)} /><span>{p.nome}</span></label>
          ))}
        </fieldset>
        <div className="sala-campo">
          <textarea className="pl-input" rows={2} value={texto} onChange={e => setTexto(e.target.value)} onKeyDown={tecla} maxLength={4000} placeholder="Escreva sua mensagem" aria-label="Sua mensagem" />
          <button type="submit" className="pl-btn pl-btn-primary" disabled={enviando || !texto.trim()}>{enviando ? 'Enviando…' : 'Enviar'}</button>
        </div>
        {erro && <p className="sala-falha" role="alert">{erro}</p>}
        {estado && semConexao && <p className="pl-hint" role="status">Conexão instável. Tentando de novo…</p>}
      </form>
    </div>
  )
}
