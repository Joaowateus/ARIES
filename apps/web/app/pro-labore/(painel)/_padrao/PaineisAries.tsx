'use client'

// Painéis do "Meu ARIES" (Configurações → Meu ARIES, 18/12, pedido do João): saíram da visão geral
// do Pergunte para ela ficar só com a esfera e as áreas.
// - Perguntas rápidas: abrem o Pergunte já perguntando (?q=).
// - Anotações recentes: abre a anotação; "Nova" cria e já abre.
// - Atalhos da Inteligência: só as telas que a pessoa pode abrir.
import Link from 'next/link'
import { useContext, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { proLaboreApi, type CpAnotacaoPergunte } from '@/lib/proLaboreApi'
import { ABAS } from '@/lib/abasAries'
import { Ico, NavAbasContext, RepaginadaContext } from './Navegacao'
import { ESCONDIDAS_REPAGINADA } from '@/lib/novasAbas'

const RAPIDAS: Array<{ grupo: string; itens: string[] }> = [
  { grupo: 'Sobre a operação', itens: ['Por onde eu começo hoje?', 'Quanto falta para eu bater a meta?', 'Onde eu estou travando?', 'Como está a previsão de fechamento do mês?'] },
  { grupo: 'Sobre o mundo', itens: ['Como funciona o financiamento com CNH em processo?'] },
]

const ATALHOS: Array<{ chave: string; icone: string }> = [
  { chave: 'recomendacoes', icone: 'brilho' },
  { chave: 'playbook', icone: 'aspas' },
  { chave: 'central-conhecimento', icone: 'relatorios' },
  { chave: 'anotacoes', icone: 'nota' },
  { chave: 'central-ultron', icone: 'conversa' },
]

export function PerguntasRapidasPainel() {
  return (
    <section className="ar-ck-painel ar-ma-painel" aria-label="Perguntas rápidas" data-perguntas-rapidas>
      <div className="ar-ck-painel-topo"><Ico n="brilho" className="ar-ck-mini" /><b>Perguntas rápidas</b></div>
      {RAPIDAS.map(g => (
        <div key={g.grupo}>
          <div className="ar-ck-sub">{g.grupo}</div>
          {g.itens.map(q => <Link key={q} href={`/pro-labore/pergunte?q=${encodeURIComponent(q)}`} className="ar-ck-item"><span>{q}</span></Link>)}
        </div>
      ))}
    </section>
  )
}

export function AnotacoesPainel() {
  const router = useRouter()
  const [notas, setNotas] = useState<CpAnotacaoPergunte[] | null>(null)
  const [criando, setCriando] = useState(false)
  useEffect(() => { proLaboreApi.copiloto.anotacoesPergunte().then(setNotas).catch(() => setNotas([])) }, [])
  async function nova() {
    if (criando) return
    setCriando(true)
    try { const n = await proLaboreApi.notas.criar({ pastaId: null }); router.push(`/pro-labore/anotacoes?nota=${n.id}`) }
    catch { router.push('/pro-labore/anotacoes') }
  }
  return (
    <section className="ar-ck-painel ar-ma-painel" aria-label="Anotações">
      <div className="ar-ck-painel-topo">
        <Ico n="nota" className="ar-ck-mini" /><b>Anotações</b>{notas && <span className="ar-ck-conta">{notas.length}</span>}
        <button type="button" className="ar-ck-nova" onClick={() => void nova()} disabled={criando} data-nova-anotacao><Ico n="mais" className="ar-ck-mini" />{criando ? 'Criando…' : 'Nova'}</button>
      </div>
      {notas === null && <p className="ar-ck-vazio">Carregando…</p>}
      {notas?.length === 0 && <p className="ar-ck-vazio">Nenhuma anotação ainda. Anote algo e escolha se ela ensina o ARIES.</p>}
      {notas?.slice(0, 4).map(nt => (
        <Link key={nt.id} href={`/pro-labore/anotacoes?nota=${nt.id}`} className="ar-ck-nota" title={nt.titulo || 'Sem título'}>
          <span className="ar-ck-nota-t"><b>{nt.titulo || 'Sem título'}</b><em className={nt.ensinando ? 'sim' : ''}><i />{nt.ensinando ? 'Ensina o ARIES' : 'Só sua'}</em></span>
          {nt.trecho && <span className="ar-ck-nota-x">{nt.trecho}</span>}
        </Link>
      ))}
    </section>
  )
}

export function AtalhosInteligencia() {
  const abasCtx = useContext(NavAbasContext)
  const repaginada = useContext(RepaginadaContext)
  // Onda 2: o grupo virou Cérebro nas novas abas (Inteligência no menu antigo);
  // itens + ramificações dizem o que a pessoa pode abrir. Com a repaginada
  // ligada, atalho de tela escondida sai daqui — exceção única: Central
  // Ultron, cujo bastidor aprovado é justamente este painel + busca Ctrl+K.
  const permitidas = abasCtx
    ?.filter(g => g.grupo === 'Cérebro' || g.grupo === 'Inteligência')
    .flatMap(g => g.itens.flatMap(i => [i.href, ...(i.subs ?? []).map(sp => sp.href)]))
  const itens = ATALHOS.flatMap(a => {
    const aba = ABAS.find(x => x.chave === a.chave)
    if (!aba) return []
    if (repaginada && ESCONDIDAS_REPAGINADA.has(a.chave) && a.chave !== 'central-ultron') return []
    const bastidorCentral = repaginada && a.chave === 'central-ultron'
    return (!permitidas?.length || permitidas.includes(aba.href) || bastidorCentral) ? [{ ...a, aba }] : []
  })
  if (!itens.length) return null
  return (
    <section className="ar-ck-painel ar-ma-painel" aria-label="Atalhos da Inteligência">
      <div className="ar-ck-painel-topo"><Ico n="inteligencia" className="ar-ck-mini" /><b>Atalhos da Inteligência</b></div>
      <div className="ar-ma-atalhos">
        {itens.map(i => <Link key={i.chave} href={i.aba.href} className="ar-ck-item"><span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}><Ico n={i.icone} className="ar-ck-mini" />{i.aba.nome}</span></Link>)}
      </div>
    </section>
  )
}
