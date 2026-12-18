'use client'

// Pergunte ao ARIES · tela de entrada em "visão geral" (referência do João, 18/12):
// 1. a esfera do ARIES no centro, com as áreas do sistema em órbita (só as que a pessoa vê);
//    clicar numa área já pergunta ao ARIES sobre ela;
// 2. painel de perguntas rápidas (canto esquerdo);
// 3. painel das anotações (canto direito), com atalho para criar uma nova;
// 4. barra de baixo com o campo de pergunta e os atalhos da Inteligência.
// Quando a conversa começa, o PergunteChat volta ao layout de chat.
import Link from 'next/link'
import { useContext, useEffect, useState } from 'react'
import { proLaboreApi, type CpAnotacaoPergunte } from '@/lib/proLaboreApi'
import { ABAS } from '@/lib/abasAries'
import { EsferaAries } from './EsferaAries'
import { Ico, MODULOS, NavModulosContext } from './Navegacao'

// Cor e pergunta de cada área (a cor só marca o ícone; o texto fica na cor do texto).
const AREAS: Record<string, { cor: string; pergunta: string }> = {
  inicio: { cor: '#5b8def', pergunta: 'Por onde eu começo hoje?' },
  crm: { cor: '#f0605d', pergunta: 'Quais leads quentes estão parados há mais de 3 dias?' },
  trafego: { cor: '#e86fb5', pergunta: 'Como estão as campanhas de tráfego esta semana?' },
  comercial: { cor: '#3ecf8e', pergunta: 'Como está a previsão de fechamento do mês?' },
  estoque: { cor: '#f59e3b', pergunta: 'Quais motos estão há mais tempo no estoque?' },
  produtos: { cor: '#a78bfa', pergunta: 'Quais modelos estão vendendo mais este mês?' },
  equipe: { cor: '#38bdf8', pergunta: 'Como está a equipe em relação à meta do mês?' },
  relatorios: { cor: '#d6c48a', pergunta: 'Faça um resumo do mês até agora.' },
}

const RAPIDAS: Array<{ texto: string; area: string }> = [
  { texto: 'Por onde eu começo hoje?', area: 'inicio' },
  { texto: 'Quanto falta para eu bater a meta?', area: 'equipe' },
  { texto: 'Onde eu estou travando?', area: 'crm' },
  { texto: 'Como está a previsão de fechamento do mês?', area: 'comercial' },
]
const MUNDO = 'Como funciona o financiamento com CNH em processo?'

const DOCK: Array<{ chave: string; icone: string }> = [
  { chave: 'recomendacoes', icone: 'brilho' },
  { chave: 'playbook', icone: 'aspas' },
  { chave: 'central-conhecimento', icone: 'relatorios' },
  { chave: 'anotacoes', icone: 'nota' },
  { chave: 'central-ultron', icone: 'conversa' },
]

export function CockpitAries({ saudacao, perguntar, texto, setTexto, carregando }: {
  saudacao: string
  perguntar: (q: string) => void
  texto: string
  setTexto: (t: string) => void
  carregando: boolean
}) {
  const visiveis = useContext(NavModulosContext) ?? MODULOS
  const areas = visiveis.filter(m => AREAS[m.chave])
  const telas = ABAS.filter(a => areas.some(m => MODULOS.find(x => x.chave === m.chave)?.grupo === a.grupo))
  const [notas, setNotas] = useState<CpAnotacaoPergunte[] | null>(null)
  useEffect(() => { proLaboreApi.copiloto.anotacoesPergunte().then(setNotas).catch(() => setNotas([])) }, [])
  const nomeArea = (chave: string) => visiveis.find(m => m.chave === chave)?.nome

  // Posições na elipse: começa no alto e segue no sentido do relógio.
  const n = areas.length
  const pos = areas.map((m, i) => {
    const ang = -Math.PI / 2 + (i / Math.max(n, 1)) * Math.PI * 2
    return { m, ang, x: 50 + Math.cos(ang) * 39, y: 50 + Math.sin(ang) * 37 }
  })
  const abasDoGrupo = (chave: string) => { const g = MODULOS.find(x => x.chave === chave)?.grupo; return ABAS.filter(a => a.grupo === g).length }

  return (
    <section className="ar-cockpit" data-cockpit aria-label="Visão geral do ARIES">
      <div className="ar-ck-grade" aria-hidden />
      <header className="ar-ck-topo">
        <h2>Visão geral</h2>
        <p>{saudacao} · {areas.length} áreas e {telas.length} telas conectadas ao ARIES</p>
      </header>

      {/* 1 · esfera e áreas em órbita */}
      <div className="ar-ck-orbita">
        <svg className="ar-ck-linhas" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {pos.map(p => <line key={p.m.chave} x1="50" y1="50" x2={p.x} y2={p.y} />)}
        </svg>
        <div className="ar-ck-centro">
          <EsferaAries tamanho={210} />
          <span className="ar-ck-rotulo">ARIES</span>
        </div>
        {pos.map(p => {
          const a = AREAS[p.m.chave]
          const pontos = Math.min(Math.max(abasDoGrupo(p.m.chave), 3), 8)
          return (
            <div key={p.m.chave} className="ar-ck-no" style={{ left: `${p.x}%`, top: `${p.y}%`, ['--cor' as string]: a.cor }}>
              <span className="ar-ck-rastro" aria-hidden style={{ transform: `rotate(${p.ang}rad)` }}>
                {Array.from({ length: pontos }, (_, i) => <i key={i} style={{ left: (Math.sin(p.ang) > 0.3 ? 64 : 34) + i * 7, opacity: 1 - i * 0.09 }} />)}
              </span>
              <button type="button" className="ar-ck-icone" onClick={() => perguntar(a.pergunta)} disabled={carregando} title={`Perguntar: ${a.pergunta}`} aria-label={`${p.m.nome}: ${a.pergunta}`} data-area={p.m.chave}>
                <Ico n={p.m.chave} className="ar-ck-svg" />
              </button>
              <Link href={p.m.href} className="ar-ck-nome" title={`Abrir ${p.m.nome} · ${p.m.rota}`}>{p.m.nome}</Link>
            </div>
          )
        })}
      </div>

      {/* 2 · perguntas rápidas */}
      <aside className="ar-ck-painel ar-ck-esq" aria-label="Perguntas rápidas">
        <div className="ar-ck-painel-topo"><Ico n="brilho" className="ar-ck-mini" /><b>Perguntas rápidas</b></div>
        <div className="ar-ck-sub">Sobre a operação</div>
        {RAPIDAS.map(r => (
          <button key={r.texto} type="button" className="ar-ck-item" onClick={() => perguntar(r.texto)} disabled={carregando}>
            <span>{r.texto}</span>
            {nomeArea(r.area) && <em><i style={{ background: AREAS[r.area].cor }} />{nomeArea(r.area)}</em>}
          </button>
        ))}
        <div className="ar-ck-sub">Sobre o mundo</div>
        <button type="button" className="ar-ck-item" onClick={() => perguntar(MUNDO)} disabled={carregando}><span>{MUNDO}</span></button>
      </aside>

      {/* 3 · anotações */}
      <aside className="ar-ck-painel ar-ck-dir" aria-label="Anotações">
        <div className="ar-ck-painel-topo">
          <Ico n="nota" className="ar-ck-mini" /><b>Anotações</b>{notas && <span className="ar-ck-conta">{notas.length}</span>}
          <Link href="/pro-labore/anotacoes" className="ar-ck-nova"><Ico n="mais" className="ar-ck-mini" />Nova</Link>
        </div>
        {notas === null && <p className="ar-ck-vazio">Carregando…</p>}
        {notas?.length === 0 && <p className="ar-ck-vazio">Nenhuma anotação ainda. Anote algo e escolha se ela ensina o ARIES.</p>}
        {notas?.slice(0, 3).map(nt => (
          <Link key={nt.id} href="/pro-labore/anotacoes" className="ar-ck-nota">
            <span className="ar-ck-nota-t"><b>{nt.titulo || 'Sem título'}</b><em className={nt.ensinando ? 'sim' : ''}><i />{nt.ensinando ? 'Ensina o ARIES' : 'Só sua'}</em></span>
            {nt.trecho && <span className="ar-ck-nota-x">{nt.trecho}</span>}
          </Link>
        ))}
      </aside>

      {/* 4 · barra: pergunta e atalhos da Inteligência */}
      <div className="ar-ck-dock">
        <form onSubmit={e => { e.preventDefault(); perguntar(texto) }} className="ar-ck-form">
          <Ico n="brilho" className="ar-ck-mini" />
          <input value={texto} onChange={e => setTexto(e.target.value)} placeholder="Pergunte qualquer coisa ao ARIES" aria-label="Sua pergunta" maxLength={2000} data-pergunta-campo />
          <button type="submit" className="pl-btn pl-btn-primary" disabled={carregando || texto.trim().length < 3} data-perguntar>Perguntar</button>
        </form>
        <nav className="ar-ck-atalhos" aria-label="Atalhos da Inteligência">
          {DOCK.map(d => { const aba = ABAS.find(a => a.chave === d.chave); return aba ? <Link key={d.chave} href={aba.href} title={aba.nome} aria-label={aba.nome}><Ico n={d.icone} className="ar-ck-svg" /></Link> : null })}
        </nav>
      </div>
    </section>
  )
}
