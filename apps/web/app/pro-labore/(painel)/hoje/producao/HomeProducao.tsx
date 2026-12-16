'use client'

// Home de produção (pacote aprovado em 15/12/2026): a produção DO USUÁRIO, não a da loja.
// Grade bento de 12 colunas: herói (score 3 · equilíbrio 4 · insights 5) → ação (fila 8 · carga 4) →
// indicadores com spans assimétricos. Sem dado = "sem dados", nunca zero. Regras do servidor: vendedor
// só recebe a própria produção; o bloco de equipe nem vem na resposta.
import './producao.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { homeProducaoApi, proLaboreApi, type DeltaHome, type EixoHome, type HomeProducao as Dados, type ItemFilaProducao, type ResultadoLigacao } from '@/lib/proLaboreApi'
import { linkTel } from '../../_ligacoes/Ligacoes'
import * as G from './graficos'
import { MetasEquipe } from './MetasEquipe'

type Glow = 'prata' | 'ambar' | 'vermelho' | 'ciano'
const GLOWS: Array<{ id: Glow; cor: string; nome: string }> = [
  { id: 'prata', cor: '#ececef', nome: 'Prata neutro' }, { id: 'ambar', cor: '#e8b84b', nome: 'Âmbar' },
  { id: 'vermelho', cor: '#e5484d', nome: 'Vermelho Aries' }, { id: 'ciano', cor: '#35c4d8', nome: 'Ciano' },
]
const CHAVE_GLOW = 'aries_home_glow'
type FiltroFila = 'todos' | 'aguardando' | 'atrasados' | 'hoje' | 'amanha' | 'proximos'
const NOME_FILTRO: Record<FiltroFila, string> = { todos: 'Tudo de hoje', aguardando: 'Aguardando', atrasados: 'Atrasados', hoje: 'Vence hoje', amanha: 'Amanhã', proximos: 'Próx. 7 dias' }

const FORMULA: Record<EixoHome, string> = {
  atividade: 'min(100, ações válidas por dia útil ÷ meta × 100). Ação válida: follow feito, ligação registrada ou mensagem humana, com lead e resultado; até 3 por lead/dia; automática não conta. Média dos últimos 7 dias úteis.',
  resposta: 'Mediana do tempo até a primeira resposta humana, em minutos comerciais (seg–sáb 8h–18h, America/Belem). Nota: ≤5 min = 100, 15 = 70, 30 = 40, 60 = 10, >60 = 0, interpolando entre os pontos.',
  follow_up: 'Follow-ups concluídos até o vencimento ÷ vencidos nos últimos 7 dias úteis. Remarcado antes do vencimento com motivo sai da conta; depois, conta atrasado. Meta 90%.',
  conversao: 'Coorte dos leads dos últimos 30 dias. Metas: Lead→Abordado 70%, Abordado→Negociação 40%, Negociação→Vendido 20%. Nota = média de min(100, taxa ÷ meta × 100) com pesos 1/2/3. Descarte com motivo válido sai da coorte.',
  organizacao: 'Por lead ativo: próxima ação definida 40 + etapa atualizada 25 + dados essenciais 20 + interação nos últimos 14 dias 15. Nota = média. Meta ≥95.',
  constancia: 'Dias úteis com atividade ≥60% da meta ÷ dias úteis da janela (5 semanas). Ausência justificada sai da janela. Meta ≥90%.',
}
const PERDA: Record<string, string> = { proxima_acao: 'leads sem próxima ação', etapa: 'etapa desatualizada', dados: 'dados incompletos', interacao: 'sem interação em 14 dias' }
const NOME_ETAPA: Record<string, string> = { lead: 'Lead', abordado: 'Abordado', negociacao: 'Negociação', vendido: 'Vendido' }
const num = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
const pluralDias = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`
const sinal = (n: number) => (n > 0 ? `+${n}` : String(n))
const irParaFila = () => document.getElementById('hp-fila')?.scrollIntoView({ behavior: 'smooth', block: 'center' })

/** Frase do aviso depois de concluir na fila, montada do delta que o servidor devolveu. */
function textoDelta(dl: DeltaHome | null) {
  if (!dl) return 'Feito.'
  const partes: string[] = []
  const a = dl.atividade_hoje
  if (a.antes != null && a.depois != null) partes.push(`ações hoje ${a.antes} → ${a.depois}`)
  const f = dl.follow_up_pct
  if (f.antes !== f.depois) partes.push(`follow-up no prazo ${f.antes ?? '—'}% → ${f.depois ?? '—'}%`)
  const s = dl.score
  partes.push(s.antes !== s.depois ? `score ${s.antes ?? '—'} → ${s.depois ?? '—'}` : `score ${s.depois ?? '—'} (atividade entra na média a partir de amanhã)`)
  return `Feito · ${partes.join(' · ')}`
}

/** visaoInicial: dono e gestor abrem na visão Equipe (a home completa com a produção do time) e alternam para Eu. */
export function HomeProducao({ visaoInicial = 'eu', focoFila = false }: { visaoInicial?: 'eu' | 'equipe'; focoFila?: boolean }) {
  const [visao, setVisao] = useState<'eu' | 'equipe'>(visaoInicial)
  const [pessoaId, setPessoaId] = useState<string | null>(null)
  const [d, setD] = useState<Dados | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<FiltroFila>('todos')
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null)
  // Tema: escolha guardada no navegador (seletor de teste no rodapé); sem escolha, o padrão do servidor.
  // A home só monta no cliente (o Início lê o papel do navegador antes), então ler aqui não quebra a hidratação.
  const [glow, setGlow] = useState<Glow | null>(() => { try { const g = localStorage.getItem(CHAVE_GLOW) as Glow | null; return g && GLOWS.some(x => x.id === g) ? g : null } catch { return null } })
  const [scoreAberto, setScoreAberto] = useState(false)
  const pedido = useRef(0)
  const timerAviso = useRef<ReturnType<typeof setTimeout> | null>(null)

  const carregar = useCallback(() => {
    const n = ++pedido.current
    homeProducaoApi.ver(visao, pessoaId)
      .then(x => {
        if (n !== pedido.current) return
        // Dono sem produção própria abre direto na visão Equipe.
        if (x.sem_producao_propria && x.usuario.pode_equipe && x.visao === 'eu' && !pessoaId) { setVisao('equipe'); return }
        setD(x); setErro(null)
      })
      .catch(e => { if (n === pedido.current) setErro(e instanceof Error ? e.message : 'Não foi possível carregar') })
  }, [visao, pessoaId])
  useEffect(() => { carregar() }, [carregar])
  // A fila muda ao longo do dia: atualiza a cada 2 min com a aba visível.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') carregar() }, 120_000)
    return () => clearInterval(t)
  }, [carregar])
  useEffect(() => () => { if (timerAviso.current) clearTimeout(timerAviso.current) }, [])
  // Veio de "Minha fila": rola até a fila assim que a home chega (uma vez).
  const rolouFila = useRef(false)
  useEffect(() => {
    if (!focoFila || !d || rolouFila.current) return
    rolouFila.current = true
    requestAnimationFrame(() => document.getElementById('hp-fila')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [focoFila, d])

  const mostrarAviso = (texto: string, ehErro = false) => {
    setAviso({ texto, erro: ehErro })
    if (timerAviso.current) clearTimeout(timerAviso.current)
    timerAviso.current = setTimeout(() => setAviso(null), 7000)
  }
  const trocarGlow = (g: Glow) => { setGlow(g); try { localStorage.setItem(CHAVE_GLOW, g) } catch { /* sem armazenamento */ } }
  const abrirPessoa = (id: string) => { setPessoaId(id); setVisao('eu'); setFiltro('todos'); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const irPara = (eixo: EixoHome) => document.getElementById(`hp-eixo-${eixo}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  const filtrar = (f: FiltroFila) => { setFiltro(f); irParaFila() }

  const glowAtivo: Glow = glow ?? d?.parametros?.glow_padrao ?? 'prata'
  const glowAttr = glowAtivo === 'prata' ? undefined : glowAtivo

  if (!d) {
    return (
      <div className="hp" data-glow={glowAttr} aria-busy={!erro} data-home-producao>
        {erro ? (
          <div className="hp-card" role="alert" style={{ textAlign: 'center' }}>
            <p className="hp-vazio">Não deu para montar a sua home agora: {erro}</p>
            <button type="button" className="hp-btn cheio" onClick={carregar}>Tentar de novo</button>
          </div>
        ) : <Esqueleto />}
      </div>
    )
  }

  const vendoOutro = !!pessoaId && !!d.pessoa
  return (
    <div className="hp" data-glow={glowAttr} data-home-producao data-visao={d.visao}>
      <Barra d={d} visao={visao} vendoOutro={vendoOutro} onVisao={v => { setVisao(v); setPessoaId(null); setFiltro('todos') }} onVoltar={() => setPessoaId(null)} />
      {aviso && <div className={`hp-aviso${aviso.erro ? ' erro' : ''}`} role="status" aria-live="polite">{aviso.texto}<button type="button" className="hp-acao-link" onClick={() => setAviso(null)} aria-label="Fechar o aviso">✕</button></div>}
      {erro && <div className="hp-aviso erro" role="alert">Não deu para atualizar: {erro} <button type="button" className="hp-acao-link" onClick={carregar}>Tentar de novo</button></div>}
      {d.visao === 'equipe' ? (
        <>
          {d.comparativo && (
            <VisaoEu d={d} ehEquipe filtro={filtro} filtrar={filtrar} setFiltro={setFiltro} irPara={irPara} somenteLeitura onPessoa={abrirPessoa}
              scoreVisivel abrirScore={() => setScoreAberto(true)} aoConcluir={(home, delta) => { setD(home); mostrarAviso(textoDelta(delta)) }} aoAgir={(texto) => { carregar(); mostrarAviso(texto) }} />
          )}
          <VisaoEquipe d={d} onPessoa={abrirPessoa} aoAtualizar={carregar} />
        </>
      )
        : d.sem_producao_propria ? (
          <div className="hp-card"><p className="hp-vazio">{d.mensagem}</p></div>
        ) : (
          <VisaoEu d={d} filtro={filtro} filtrar={filtrar} setFiltro={setFiltro} irPara={irPara} somenteLeitura={vendoOutro} onPessoa={abrirPessoa}
            scoreVisivel={d.parametros?.score_sempre_visivel !== false || scoreAberto} abrirScore={() => setScoreAberto(true)}
            aoConcluir={(home, delta) => { setD(home); mostrarAviso(textoDelta(delta)) }}
            aoAgir={(texto) => { carregar(); mostrarAviso(texto) }} />
        )}
      <div className="hp-rodape">
        <span>Atualizado às {new Date(d.gerado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Belem' })} · fuso America/Belem · horário comercial seg–sáb 8h–18h</span>
        <span className="hp-temas" role="group" aria-label="Cor do destaque (teste)">
          Tema
          {GLOWS.map(g => <button key={g.id} type="button" title={`${g.nome}${g.id === (d.parametros?.glow_padrao ?? 'prata') ? ' (padrão)' : ''}`} aria-label={`Cor do destaque: ${g.nome}`} aria-pressed={glowAtivo === g.id} style={{ background: g.cor }} onClick={() => trocarGlow(g.id)} />)}
        </span>
      </div>
    </div>
  )
}

function Esqueleto() {
  const blocos: Array<[string, boolean?]> = [['c3', true], ['c4', true], ['c5', true], ['c8', true], ['c4', true], ['c5'], ['c3'], ['c4'], ['c4'], ['c8'], ['c4'], ['c4']]
  return (
    <>
      <div className="hp-esqueleto" style={{ minHeight: 38 }} aria-hidden />
      <div className="hp-bento" aria-label="Calculando a sua produção">
        {blocos.map(([c, alto], i) => <div key={i} className={`hp-esqueleto ${c}${alto ? ' alto' : ''}`} aria-hidden />)}
      </div>
    </>
  )
}

function Barra({ d, visao, vendoOutro, onVisao, onVoltar }: { d: Dados; visao: 'eu' | 'equipe'; vendoOutro: boolean; onVisao: (v: 'eu' | 'equipe') => void; onVoltar: () => void }) {
  const c = d.comparativo
  const titulo = d.visao === 'equipe' ? 'Produção da equipe' : vendoOutro ? `Produção de ${d.pessoa?.nome}` : 'Minha produção'
  return (
    <div className="hp-barra">
      <div>
        <h1>{titulo}</h1>
        <span className="hp-sub">{new Date(d.gerado_em).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', timeZone: 'America/Belem' })}</span>
      </div>
      {d.usuario.pode_equipe && (
        <div className="hp-toggle" role="group" aria-label="Visão">
          <button type="button" aria-pressed={visao === 'eu' && !vendoOutro} onClick={() => onVisao('eu')}>Eu</button>
          <button type="button" aria-pressed={visao === 'equipe'} onClick={() => onVisao('equipe')}>Equipe</button>
        </div>
      )}
      {vendoOutro && <button type="button" className="hp-btn" onClick={onVoltar}>← Voltar para a minha</button>}
      {d.periodo && <span className="hp-periodo" title={`Eixos: ${d.periodo.eixos} · conversão e tendência: ${d.periodo.conversao} · constância: ${d.periodo.constancia} · ${d.periodo.horario}`}>Período: {d.periodo.eixos} · {d.periodo.conversao}</span>}
      {d.visao === 'eu' && c && (
        <span className="hp-cmp" data-comparativo>
          Produção <b>{c.score ?? '—'}</b> · esperado {c.esperado}
          {c.delta != null && <> · <span className={c.delta >= 0 ? 'hp-ok' : 'hp-cr'}>{sinal(c.delta)}</span></>}
        </span>
      )}
      {d.visao === 'equipe' && d.equipe && (
        <span className="hp-cmp" data-comparativo>
          {c && <>Produção da equipe <b>{c.score ?? '—'}</b> · esperado {c.esperado}{c.delta != null && <> · <span className={c.delta >= 0 ? 'hp-ok' : 'hp-cr'}>{sinal(c.delta)}</span></>} · </>}
          média das pessoas {d.equipe.media ?? '—'}{d.equipe.em_risco > 0 && <> · <span className="hp-cr">{d.equipe.em_risco} em risco</span></>}
        </span>
      )}
    </div>
  )
}

function Titulo({ texto, formula, extra, amostraPequena }: { texto: string; formula?: string; extra?: React.ReactNode; amostraPequena?: boolean }) {
  return <h3><span title={formula}>{texto}{formula && ' ⓘ'}{amostraPequena && <span className="hp-tag">amostra pequena</span>}</span>{extra}</h3>
}

/** Ação do card quando o indicador está ruim (sempre leva a algo executável). */
function AcaoRuim({ children, onClick, href }: { children: React.ReactNode; onClick?: () => void; href?: string }) {
  return <p className="hp-acao-card">→ {href ? <a className="hp-acao-link" href={href}>{children}</a> : <button type="button" className="hp-acao-link" onClick={onClick}>{children}</button>}</p>
}

function VisaoEu({ d, ehEquipe = false, filtro, filtrar, setFiltro, irPara, somenteLeitura, onPessoa, scoreVisivel, abrirScore, aoConcluir, aoAgir }: {
  d: Dados; ehEquipe?: boolean; filtro: FiltroFila; filtrar: (f: FiltroFila) => void; setFiltro: (f: FiltroFila) => void; irPara: (e: EixoHome) => void; somenteLeitura: boolean; onPessoa: (id: string) => void
  scoreVisivel: boolean; abrirScore: () => void; aoConcluir: (home: Dados, delta: DeltaHome | null) => void; aoAgir: (texto: string) => void
}) {
  const c = d.comparativo!, eixos = d.eixos!, ind = d.indicadores!, carga = d.carga!
  const semAmostra = new Set(d.eixos_sem_amostra ?? [])
  const nomePrimeiro = ehEquipe ? 'Equipe' : (d.pessoa?.nome ?? d.usuario.nome).split(' ')[0]
  const at = ind.atividade, re = ind.resposta, fu = ind.follow_up, cv = ind.conversao, og = ind.organizacao, ct = ind.constancia, tend = ind.tendencia, mud = ind.mudanca_semana, cor = ind.correlacao
  const agora = new Date(d.gerado_em).getTime()
  const hoje = new Date(agora - 3 * 3_600_000).toISOString().slice(0, 10)
  const pior = useMemo(() => {
    const v = G.ORDEM_RADAR.filter(e => eixos[e] != null)
    return v.length ? v.reduce((a, b) => ((eixos[b] as number) < (eixos[a] as number) ? b : a)) : null
  }, [eixos])
  const [pergunta, setPergunta] = useState('')
  const perguntaPadrao = `Como subo o meu score de produção? Hoje está em ${c.score ?? 'sem dados'}${pior ? `, e o eixo mais fraco é ${G.NOME_EIXO[pior]} (${eixos[pior]})` : ''}.`
  const perguntar = () => window.dispatchEvent(new CustomEvent('ar-abrir-pergunte', { detail: { pergunta: pergunta.trim() || perguntaPadrao } }))
  const piorQueda = mud.sem_historico ? null : G.ORDEM_RADAR.filter(e => (mud[e] ?? 0) < 0).sort((a, b) => (mud[a] ?? 0) - (mud[b] ?? 0))[0] ?? null
  const ehRuim = (e: EixoHome, limite = 70) => eixos[e] != null && (eixos[e] as number) < limite

  return (
    <div className="hp-bento">
      {/* ---------- Herói ---------- */}
      <section className="hp-card hp-dial c3 o-score" data-card="score" aria-label="Score de produção">
        <Titulo texto={ehEquipe ? 'Score da equipe' : 'Score de produção'} formula={`0,25·Conversão + 0,20·Atividade + 0,20·Follow-up + 0,15·Resposta + 0,10·Organização + 0,10·Constância. Eixo com amostra pequena sai e o peso é redistribuído. Faixas: ≥85 excelente, 70–84 bom, 50–69 atenção, <50 crítico.${ehEquipe ? ' Equipe: as mesmas fórmulas sobre os dados de todo o time (ações somadas contra a meta somada, follow-ups, respostas, coorte e carteira de todos); não é a média das notas.' : ''}`} />
        {scoreVisivel ? <G.DialScore score={c.score} esperado={c.esperado} faixa={c.faixa} />
          : <button type="button" className="hp-btn hp-mostrar-score" onClick={abrirScore}>Mostrar meu score</button>}
        <p className="hp-leitura">
          {c.score == null ? 'Ainda sem dados suficientes para o score.' : <>Esperado <b>{c.esperado}</b>{c.delta != null && <> · <b className={c.delta >= 0 ? 'hp-ok' : 'hp-cr'}>{c.delta >= 0 ? `${c.delta} acima` : `${Math.abs(c.delta)} abaixo`}</b></>}</>}
          {c.delta_semana != null && <> · <b className={c.delta_semana >= 0 ? 'hp-ok' : 'hp-cr'}>{c.delta_semana >= 0 ? '▲' : '▼'} {Math.abs(c.delta_semana)}</b> na semana</>}
          {c.percentil != null && <><br />Acima de <b>{c.percentil}%</b> da operação (anônimo)</>}
          {semAmostra.size > 0 && <><br />Amostra pequena: {[...semAmostra].map(e => G.NOME_EIXO[e]).join(', ')} (fora da conta).</>}
        </p>
      </section>

      <section className="hp-card c4 o-radar" data-card="radar" aria-label="Equilíbrio dos eixos">
        <Titulo texto="Equilíbrio" formula="Cada eixo de 0 a 100 contra a linha da meta 75. O ponto vermelho é o eixo mais fraco. Clique (ou Enter) num eixo para ver o detalhe." extra={pior && <b className="hp-cr">mais fraco: {G.NOME_EIXO[pior]}</b>} />
        <G.Radar eixos={eixos} onEixo={irPara} />
      </section>

      <section className="hp-card c5 heroi-insights o-insights" data-card="insights" aria-label="Insights do ARIES">
        <Titulo texto={`${nomePrimeiro}, o que mais rende agora`} formula="Até 3 frases por regra, a partir dos indicadores: pior eixo, clientes aguardando, fila atrasada e correlação." />
        {(d.insights ?? []).length === 0 && <p className="hp-vazio">Nada urgente. Siga a fila de hoje.</p>}
        {(d.insights ?? []).map((i, k) => (
          <div key={k} className="hp-insight">
            {i.texto}{' '}
            {i.acao?.tipo === 'abrir_eixo' && i.acao.eixo && <button type="button" className="hp-acao-link" onClick={() => irPara(i.acao!.eixo as EixoHome)}>Ver o detalhe</button>}
            {i.acao?.tipo === 'filtrar_fila' && <button type="button" className="hp-acao-link" onClick={() => filtrar(i.acao!.filtro as FiltroFila)}>Mostrar na fila</button>}
          </div>
        ))}
        <form className="hp-pergunte" onSubmit={e => { e.preventDefault(); perguntar() }}>
          <input value={pergunta} onChange={e => setPergunta(e.target.value)} placeholder="Pergunte ao ARIES…" aria-label="Pergunte ao ARIES" />
          <button type="submit" className="hp-btn">Perguntar</button>
        </form>
      </section>

      {/* ---------- Ação ---------- */}
      <FilaDeHoje agora={agora} d={d} ehEquipe={ehEquipe} filtro={filtro} setFiltro={setFiltro} somenteLeitura={somenteLeitura} onPessoa={onPessoa} aoConcluir={aoConcluir} aoAgir={aoAgir} />

      <section className="hp-card c4 carga o-carga" data-card="carga" aria-label="Carga de trabalho">
        <Titulo texto="Carga" formula="Pendências abertas: atrasadas, de hoje e dos próximos 7 dias. Dias de fila = total ÷ meta diária. Alerta com atrasadas acima de 10% do total ou mais de 20." extra={<b>{carga.total} {carga.total === 1 ? 'ação' : 'ações'}</b>} />
        {carga.total === 0 ? <p className="hp-vazio">Sem pendências abertas.</p> : <>
          <div className="hp-carga">
            <G.Waffle atrasadas={carga.atrasadas} hoje={carga.hoje} proximos={carga.proximos_7d} />
            <div>
              <div className="hp-legenda" style={{ flexDirection: 'column', gap: 5 }}><span><i className="hp-ponto" style={{ background: 'rgba(255,133,137,.78)' }} />atrasadas <b>{carga.atrasadas}</b></span><span><i className="hp-ponto" style={{ background: 'rgba(236,236,239,.92)' }} />hoje <b>{carga.hoje}</b></span><span><i className="hp-ponto" style={{ background: 'rgba(236,236,239,.3)' }} />próximos 7 dias <b>{carga.proximos_7d}</b></span></div>
              <p className="hp-leitura">
                {carga.dias_de_fila != null ? <><b>{num(carga.dias_de_fila)} {carga.dias_de_fila === 1 ? 'dia' : 'dias'}</b> de fila</> : 'Sem ritmo medido'} · <b className={carga.alerta ? 'hp-cr' : 'hp-ok'}>{carga.pct_atrasadas}%</b> atrasada.
                {carga.atrasadas > 0 && <> Zerar em 5 dias: <b>{carga.acoes_dia_para_zerar_em_5}</b> {carga.acoes_dia_para_zerar_em_5 === 1 ? 'ação' : 'ações'}/dia.</>}
              </p>
            </div>
          </div>
          {carga.alerta && carga.atrasadas > 0 && <AcaoRuim onClick={() => filtrar('atrasados')}>Atacar os {carga.atrasadas} atrasados</AcaoRuim>}
        </>}
      </section>

      {/* ---------- Indicadores (bento) ---------- */}
      <section className="hp-card c5 o-resto" id="hp-eixo-atividade" data-card="atividade">
        <Titulo texto="Atividade" formula={FORMULA.atividade} amostraPequena={semAmostra.has('atividade')} extra={<b>hoje {at.hoje} / {at.meta}</b>} />
        {at.amostra === 0 ? <p className="hp-vazio">Sem ações registradas nos últimos dias.</p> : <G.AtividadeBarras dias={at.dias} meta={at.meta} hoje={hoje} />}
        <p className="hp-leitura">Média de <b>{num(at.media_7d)}</b> ações por dia útil · nota <b>{eixos.atividade ?? '—'}</b>{d.config?.personalizada && <> · meta ajustada pelo gestor</>}{(d.config?.ausencias_na_janela ?? 0) > 0 && <> · {d.config!.ausencias_na_janela} {d.config!.ausencias_na_janela === 1 ? 'dia de ausência fora' : 'dias de ausência fora'} da conta</>}.</p>
        {ehRuim('atividade') && !somenteLeitura && <AcaoRuim onClick={() => filtrar('todos')}>Faltam {Math.max(0, at.meta - at.hoje)} ações hoje: abrir a fila</AcaoRuim>}
      </section>

      <section className="hp-card c3 o-resto" id="hp-eixo-resposta" data-card="resposta">
        <Titulo texto="Resposta" formula={FORMULA.resposta} amostraPequena={!!re.amostra_pequena} extra={re.mediana_min != null ? <b>{re.mediana_min} min</b> : undefined} />
        {re.sem_dados || re.mediana_min == null ? <p className="hp-vazio">Sem dados de resposta nos últimos 7 dias.</p> : <>
          <G.BulletSla mediana={re.mediana_min} sla={re.sla_min} />
          <p className="hp-leitura">{re.pct_no_sla != null && <><b>{re.pct_no_sla}%</b> no SLA de {re.sla_min} min · </>}nota <b>{eixos.resposta ?? '—'}</b>.</p>
        </>}
        <p className="hp-leitura">{re.aguardando_agora > 0 ? <><b className="hp-cr">{re.aguardando_agora}</b> {re.aguardando_agora === 1 ? 'aguarda' : 'aguardam'} agora.</> : 'Ninguém aguardando agora.'}</p>
        {re.aguardando_agora > 0 && !somenteLeitura && <AcaoRuim onClick={() => filtrar('aguardando')}>Responder quem espera</AcaoRuim>}
      </section>

      <section className="hp-card c4 o-resto" id="hp-eixo-follow_up" data-card="follow">
        <Titulo texto="Follow-up" formula={FORMULA.follow_up} amostraPequena={fu.amostra_pequena && fu.vencidos > 0} extra={<b className={fu.pct_no_prazo == null || fu.amostra_pequena ? '' : fu.pct_no_prazo >= fu.meta ? 'hp-ok' : 'hp-cr'}>{fu.pct_no_prazo == null || fu.amostra_pequena ? `meta ${fu.meta}%` : `${fu.pct_no_prazo}% · meta ${fu.meta}%`}</b>} />
        {(() => { const max = Math.max(fu.atrasados, fu.hoje, fu.amanha, fu.proximos_7d, 1); return <>
          <G.Linha rotulo="Atrasados" valor={fu.atrasados} max={max} cor="var(--critico)" onClick={() => filtrar('atrasados')} />
          <G.Linha rotulo="Hoje" valor={fu.hoje} max={max} cor="var(--glow)" onClick={() => filtrar('hoje')} />
          <G.Linha rotulo="Amanhã" valor={fu.amanha} max={max} cor="rgba(236,236,239,.55)" onClick={() => filtrar('amanha')} />
          <G.Linha rotulo="Próx. 7 dias" valor={fu.proximos_7d} max={max} cor="rgba(236,236,239,.3)" onClick={() => filtrar('proximos')} />
        </> })()}
        <p className="hp-leitura">{fu.vencidos === 0 ? 'Nenhum follow-up venceu nos últimos 7 dias úteis.' : <>{fu.no_prazo} de {fu.vencidos} vencidos feitos no prazo{fu.amostra_pequena && ' · amostra pequena, fora do score'}. Clique numa faixa para ver a lista.</>}</p>
      </section>

      <section className="hp-card c4 r2 o-resto" id="hp-eixo-conversao" data-card="conversao">
        <Titulo texto="Conversão" formula={FORMULA.conversao} amostraPequena={cv.amostra_pequena && cv.etapas[0]?.qtd > 0} extra={<b>nota {cv.nota ?? '—'}</b>} />
        {cv.etapas[0]?.qtd ? <G.Funil etapas={cv.etapas} taxas={cv.taxas} metas={cv.metas} gargalo={cv.gargalo} /> : <p className="hp-vazio">Sem leads novos nos últimos 30 dias.</p>}
        {cv.gargalo && <p className="hp-leitura">O gargalo é <b className="hp-cr">{cv.gargalo}</b>: é a passagem mais longe da meta.</p>}
        {cv.gargalo === 'Lead→Abordado' && !somenteLeitura && <AcaoRuim onClick={() => filtrar('todos')}>Abordar os leads novos da fila</AcaoRuim>}
        {cv.gargalo && cv.gargalo !== 'Lead→Abordado' && <AcaoRuim href="/pro-labore/leads">Abrir o funil no CRM</AcaoRuim>}
      </section>

      <section className="hp-card c8 o-resto" data-card="tendencia">
        <Titulo texto="Tendência e projeção" formula="Score dos últimos 30 dias (área). Projeção: tendência dos últimos 14 dias levada a +30 dias, limitada a 0–100. Cenário alternativo: o score com o pior eixo na meta." extra={tend.projecao_ritmo != null ? <b className={tend.projecao_ritmo >= (tend.esperado ?? c.esperado) ? 'hp-ok' : 'hp-cr'}>{tend.projecao_ritmo} em 30 dias</b> : undefined} />
        {tend.sem_historico || !tend.serie_30d || tend.serie_30d.length < 2 ? <p className="hp-vazio">Sem histórico ainda{tend.dias_gravados != null ? ` (${pluralDias(tend.dias_gravados)} gravados)` : ''}. O score é gravado todo fim de dia; a curva aparece a partir do 2º dia.</p>
          : <>
            <G.Tendencia serie={tend.serie_30d.map(p => p.score)} ritmo={tend.projecao_ritmo ?? null} corrigindo={tend.projecao_corrigindo_pior_eixo ?? null} esperado={tend.esperado ?? c.esperado} />
            {tend.projecao_ritmo != null && tend.projecao_ritmo < (tend.esperado ?? c.esperado) && tend.eixo_corrigido && <AcaoRuim onClick={() => irPara(tend.eixo_corrigido!)}>Sem correção, fica em {tend.projecao_ritmo}. Corrigir {G.NOME_EIXO[tend.eixo_corrigido]}</AcaoRuim>}
          </>}
      </section>

      <section className="hp-card c4 o-resto" id="hp-eixo-organizacao" data-card="organizacao">
        <Titulo texto="Organização do CRM" formula={FORMULA.organizacao} extra={<b className={og.nota == null ? '' : og.nota >= 95 ? 'hp-ok' : og.nota >= 80 ? 'hp-at' : 'hp-cr'}>{og.nota ?? '—'} · meta 95</b>} />
        {og.sem_dados || !og.criterios ? <p className="hp-vazio">Sem leads ativos na carteira.</p> : <>
          <G.BarraPontos criterios={og.criterios} />
          <div className="hp-legenda"><span>próxima ação {og.criterios.proxima_acao[0]}/{og.criterios.proxima_acao[1]}</span><span>etapa {og.criterios.etapa[0]}/{og.criterios.etapa[1]}</span><span>dados {og.criterios.dados[0]}/{og.criterios.dados[1]}</span><span>interação {og.criterios.interacao[0]}/{og.criterios.interacao[1]}</span></div>
          <p className="hp-leitura">Maior perda: <b>{PERDA[og.maiorPerda ?? ''] ?? og.maiorPerda}</b>{(og.semProximaAcao ?? 0) > 0 && <> · <b className="hp-at">{og.semProximaAcao}</b> de {og.leads_ativos} sem próxima ação</>}.</p>
          {(og.sem_acao ?? []).length > 0 && (og.nota ?? 100) < 95 && (
            <ul className="hp-lista" aria-label="Leads sem próxima ação">
              {og.sem_acao!.slice(0, 4).map(l => <li key={l.lead_id}><a href={`/pro-labore/leads?lead=${l.lead_id}`}>{l.nome}</a><small>{NOME_ETAPA[l.etapa] ?? l.etapa} · definir próxima ação</small></li>)}
            </ul>
          )}
        </>}
      </section>

      <section className="hp-card c4 o-resto" id="hp-eixo-constancia" data-card="constancia">
        <Titulo texto="Constância" formula={FORMULA.constancia} extra={<b className={ct.pct == null ? '' : ct.pct >= ct.meta ? 'hp-ok' : ct.pct >= 70 ? 'hp-at' : 'hp-cr'}>{ct.pct == null ? 'sem dados' : `${ct.pct}%`} · meta {ct.meta}%</b>} />
        {ct.semanas.length === 0 ? <p className="hp-vazio">Sem dados.</p> : <G.Colunas rotulo="Constância por semana" itens={ct.semanas.map((v, i) => ({ rotulo: i === ct.semanas.length - 1 ? 'esta' : `−${ct.semanas.length - 1 - i}s`, valor: v, cor: G.corPorMeta(v, ct.meta) }))} meta={ct.meta} sufixo="%" altura={92} />}
        <p className="hp-leitura">{ct.sequencia_dias > 0 ? <>Sequência atual: <b>{pluralDias(ct.sequencia_dias)}</b> úteis produtivos.</> : 'Dia produtivo = 60% da meta. Bata hoje para começar a sequência.'}</p>
      </section>

      <section className="hp-card c5 o-resto" data-card="risco">
        <Titulo texto="Leads em risco" formula="Risco = atraso normalizado (÷30 dias) × peso da etapa (Lead 1, Abordado 2, Negociação 3) × valor potencial normalizado (sem valor: neutro), em 0–100. Um por lead." extra={<b>{ind.risco_resumo.alto} em risco alto de {ind.risco_resumo.ativos} ativos</b>} />
        {ind.risco_top5.length === 0 ? <p className="hp-vazio">Nenhum lead com pendência atrasada.</p>
          : ind.risco_top5.map(r => <G.Linha key={r.lead_id} rotulo={r.nome} valor={r.risco} max={100} cor={r.risco >= 60 ? 'var(--critico)' : r.risco >= 30 ? 'var(--atencao)' : 'var(--ok)'} onClick={() => { window.location.href = `/pro-labore/leads?lead=${r.lead_id}` }} />)}
        {ind.risco_top5.length > 0 && <p className="hp-leitura">O mais arriscado: <b>{ind.risco_top5[0].nome}</b> · {NOME_ETAPA[ind.risco_top5[0].etapa] ?? ind.risco_top5[0].etapa} · {pluralDias(ind.risco_top5[0].dias_atraso)} de atraso. Clique no nome para abrir.</p>}
      </section>

      <section className="hp-card c3 o-resto" data-card="atraso">
        <Titulo texto="Distribuição do atraso" formula="Ações vencidas por idade do atraso. Meta: ≥80% em até 7 dias; 30+ pede mutirão ou descarte com motivo." extra={<b className={ind.atraso.pct_ate_7d == null ? '' : ind.atraso.pct_ate_7d >= 80 ? 'hp-ok' : 'hp-cr'}>{ind.atraso.pct_ate_7d == null ? '—' : `${ind.atraso.pct_ate_7d}% ≤7d`}</b>} />
        {ind.atraso.faixas.every(f => f === 0) ? <p className="hp-vazio">Nada atrasado.</p>
          : <G.Colunas rotulo="Ações atrasadas por faixa" itens={['0–1d', '2–7d', '8–30d', '30d+'].map((r, i) => ({ rotulo: r, valor: ind.atraso.faixas[i], cor: i === 0 ? 'var(--ok)' : i === 1 ? 'var(--atencao)' : 'var(--critico)' }))} altura={92} />}
        {ind.atraso.pct_ate_7d != null && ind.atraso.pct_ate_7d < 80 && !somenteLeitura && <AcaoRuim onClick={() => filtrar('atrasados')}>Ver os atrasados</AcaoRuim>}
      </section>

      <section className="hp-card c4 o-resto" data-card="correlacao">
        <Titulo texto="Atraso × conversão" formula="Leads das últimas 12 semanas pelo maior atraso das ações vencidas deles: % que chegou à negociação em cada faixa. Spearman lead a lead; só aparece com 8 semanas ou 30 leads e |r| ≥ 0,3." extra={cor.r != null && !cor.sem_padrao ? <b>r = {num(cor.r)}</b> : undefined} />
        {cor.sem_padrao || !cor.conversao_por_faixa_atraso ? <p className="hp-vazio">{cor.motivo ?? 'Sem padrão claro ainda.'}</p> : <>
          <G.Colunas rotulo="Conversão por faixa de atraso" itens={['0–1d', '2–7d', '8–30d', '30d+'].map((r, i) => ({ rotulo: r, valor: cor.conversao_por_faixa_atraso![i], cor: 'var(--glow)' }))} sufixo="%" altura={92} />
          <p className="hp-leitura">{(() => {
            const t = cor.conversao_por_faixa_atraso!
            if (t[0] == null || t[3] == null) return null
            return t[3] > 0 ? <>Responder em até 1 dia converte <b>{num(Math.round((t[0] / t[3]) * 10) / 10)}×</b> mais que com 30+ dias. </> : <>Em até 1 dia: <b>{t[0]}%</b>; com 30+ dias: nenhum. </>
          })()}Base: {cor.amostra_leads} leads em {cor.amostra_semanas} semanas.</p>
        </>}
      </section>

      <section className="hp-card c4 o-resto" data-card="mudanca">
        <Titulo texto="Mudança na semana" formula="Cada eixo hoje contra o mesmo dia útil da semana passada (score gravado no fim do dia)." extra={c.delta_semana != null ? <b className={c.delta_semana >= 0 ? 'hp-ok' : 'hp-cr'}>score {sinal(c.delta_semana)}</b> : undefined} />
        {mud.sem_historico ? <p className="hp-vazio">Sem semana anterior gravada ainda{mud.dias_gravados != null ? ` (${pluralDias(mud.dias_gravados)} de 7)` : ''}.</p>
          : <>
            <G.Divergente deltas={G.ORDEM_RADAR.map(e => ({ rotulo: G.NOME_EIXO[e], delta: mud[e] ?? null }))} />
            {piorQueda && <AcaoRuim onClick={() => irPara(piorQueda)}>{G.NOME_EIXO[piorQueda]} caiu {Math.abs(mud[piorQueda] ?? 0)}: ver o detalhe</AcaoRuim>}
          </>}
      </section>

      {d.equipe && (ehEquipe || !somenteLeitura) ? (
        <section className="hp-card c8 o-resto" data-card="equipe">
          <Titulo texto="Score da equipe" formula="Score de cada pessoa contra o esperado e a média do time. Só gestor e dono veem; nunca vira ranking para a equipe. Clique numa pessoa para abrir a home dela." extra={<b>média {d.equipe.media ?? '—'}{d.equipe.em_risco > 0 && <span className="hp-cr"> · {d.equipe.em_risco} em risco</span>}</b>} />
          {d.equipe.pessoas.length ? <G.Lollipop pessoas={d.equipe.pessoas} esperado={d.equipe.esperado} onPessoa={onPessoa} /> : <p className="hp-vazio">Sem pessoas na equipe.</p>}
        </section>
      ) : (
        <section className="hp-card c8 o-resto" data-card="proximos">
          <Titulo texto="Próximos 7 dias" formula="Follow-ups e ligações agendados de amanhã até 7 dias, em ordem de data." extra={<b>{(d.proximos ?? []).length} {(d.proximos ?? []).length === 1 ? 'ação' : 'ações'}</b>} />
          {(d.proximos ?? []).length === 0 ? <p className="hp-vazio">Nada agendado para os próximos dias. Defina a próxima ação dos seus leads.</p> : (
            <ul className="hp-lista">
              {d.proximos!.slice(0, 6).map(p => <li key={`${p.origem}-${p.id}`}>{p.lead_id ? <a href={`/pro-labore/leads?lead=${p.lead_id}`}>{p.nome}</a> : <span>{p.nome}</span>}<small>{p.origem === 'ligacao' ? 'Ligação' : 'Follow-up'} · {new Date(p.quando).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Belem' })}</small></li>)}
            </ul>
          )}
          {(d.proximos ?? []).length > 6 && <AcaoRuim onClick={() => filtrar('proximos')}>Ver os {d.proximos!.length}</AcaoRuim>}
        </section>
      )}
    </div>
  )
}

/** Início do dia em Belém (UTC−3): atrasado = venceu antes de hoje, a mesma régua da carga e do servidor. */
const inicioDoDia = (agora: number) => Date.parse(`${new Date(agora - 3 * 3_600_000).toISOString().slice(0, 10)}T00:00:00-03:00`)
const ehAtrasado = (i: ItemFilaProducao, agora: number) => i.origem !== 'conversa' && new Date(i.quando).getTime() < inicioDoDia(agora)

function quandoTexto(i: ItemFilaProducao, agora: number) {
  const t = new Date(i.quando).getTime()
  const hora = new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Belem' })
  if (i.origem === 'conversa') return null
  const ini = inicioDoDia(agora)
  if (t < ini) {
    const dias = Math.max(1, Math.round((ini - inicioDoDia(t)) / 86_400_000))
    return { texto: `atrasado ${pluralDias(dias)}`, atrasado: true }
  }
  if (t < ini + 86_400_000) return { texto: t < agora ? `hoje · passou das ${hora}` : `hoje ${hora}`, atrasado: false }
  return { texto: new Date(t).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Belem' }), atrasado: false }
}

function FilaDeHoje({ agora, d, ehEquipe = false, filtro, setFiltro, somenteLeitura, onPessoa, aoConcluir, aoAgir }: { agora: number; d: Dados; ehEquipe?: boolean; filtro: FiltroFila; setFiltro: (f: FiltroFila) => void; somenteLeitura: boolean; onPessoa: (id: string) => void; aoConcluir: (home: Dados, delta: DeltaHome | null) => void; aoAgir: (texto: string) => void }) {
  const hojeItens = d.fila_hoje ?? []
  const proximos = d.proximos ?? []
  const visiveis: ItemFilaProducao[] = filtro === 'amanha' || filtro === 'proximos' ? proximos.filter(p => p.faixa === filtro || (filtro === 'proximos'))
    : hojeItens.filter(i => filtro === 'aguardando' ? i.origem === 'conversa'
      : filtro === 'atrasados' ? ehAtrasado(i, agora)
        : filtro === 'hoje' ? i.origem !== 'conversa' && !ehAtrasado(i, agora) : true)
  const atrasados = hojeItens.filter(i => ehAtrasado(i, agora)).length
  const titulo = (filtro === 'amanha' || filtro === 'proximos' ? 'Próximas ações' : 'Fila de hoje') + (ehEquipe ? ' da equipe' : '')
  return (
    <section className="hp-card c8 fila o-fila" id="hp-fila" data-card="fila" aria-label="Fila de hoje">
      <Titulo texto={titulo} formula="Clientes aguardando resposta primeiro; depois follow-ups e ligações atrasados e de hoje, pelo risco (atraso × etapa × valor) e pelo vencimento." extra={<b>{visiveis.length} {visiveis.length === 1 ? 'item' : 'itens'}{filtro === 'todos' && atrasados > 0 && <span className="hp-cr"> · {atrasados} atrasados</span>}</b>} />
      <div className="hp-filtros" role="group" aria-label="Filtrar a fila">
        {(Object.keys(NOME_FILTRO) as FiltroFila[]).map(f => <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)}>{NOME_FILTRO[f]}</button>)}
      </div>
      {somenteLeitura && <p className="hp-leitura" style={{ marginTop: 6 }}>{ehEquipe ? 'Fila de todo o time, com o responsável de cada item (só leitura: quem age é o responsável; clique no nome para abrir a home da pessoa).' : 'Você está vendo a fila de outra pessoa: só leitura.'}</p>}
      <div className="hp-fila">
        {visiveis.length === 0 && <p className="hp-vazio">{filtro !== 'todos' ? 'Nada neste filtro.' : 'Fila zerada para hoje.'}</p>}
        {visiveis.map(i => <LinhaFila key={`${i.origem}-${i.id}`} agora={agora} i={i} somenteLeitura={somenteLeitura} onPessoa={onPessoa} aoConcluir={aoConcluir} aoAgir={aoAgir} />)}
      </div>
    </section>
  )
}

const RESULTADOS_FOLLOW = ['Falei com o cliente', 'Mandei mensagem', 'Sem resposta', 'Cliente pediu para retornar depois']
const RESULTADOS_LIGACAO: Array<[ResultadoLigacao, string]> = [['ATENDEU', 'Atendeu'], ['NAO_ATENDEU', 'Não atendeu'], ['CAIXA_POSTAL', 'Caixa postal'], ['OCUPADO', 'Ocupado'], ['NUMERO_ERRADO', 'Número errado']]

function LinhaFila({ agora, i, somenteLeitura, onPessoa, aoConcluir, aoAgir }: { agora: number; i: ItemFilaProducao; somenteLeitura: boolean; onPessoa: (id: string) => void; aoConcluir: (home: Dados, delta: DeltaHome | null) => void; aoAgir: (texto: string) => void }) {
  const [painel, setPainel] = useState<null | 'whatsapp' | 'concluir'>(null)
  const [texto, setTexto] = useState('')
  const [conversa, setConversa] = useState<{ ok: boolean; motivo: string | null } | null>(null)
  const [atendeu, setAtendeu] = useState<{ min: string; resumo: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const q = quandoTexto(i, agora)
  const tel = linkTel(i.telefone)
  // Concluir pela home: o servidor executa (mesma auditoria das outras telas) e devolve o delta e a home nova.
  const concluir = async (corpo: Parameters<typeof homeProducaoApi.concluir>[0]) => {
    setOcupado(true); setErro(null)
    try { const r = await homeProducaoApi.concluir(corpo); setPainel(null); aoConcluir(r.home, r.delta) } catch (e) { setErro(e instanceof Error ? e.message : 'Não deu certo') } finally { setOcupado(false) }
  }
  const enviarWhatsapp = async () => {
    setOcupado(true); setErro(null)
    try { await proLaboreApi.follows.enviarWhatsapp(i.id, { texto: texto.trim() }); setPainel(null); aoAgir('Mensagem enviada pelo WhatsApp e follow concluído.') } catch (e) { setErro(e instanceof Error ? e.message : 'Não deu para enviar') } finally { setOcupado(false) }
  }
  const abrirWhatsapp = async () => {
    if (painel === 'whatsapp') { setPainel(null); return }
    setPainel('whatsapp'); setErro(null); setConversa(null)
    try { const w = await proLaboreApi.follows.whatsapp(i.id); setTexto(w.sugestao); setConversa({ ok: !!w.conversaId, motivo: w.motivo }) } catch (e) { setErro(e instanceof Error ? e.message : 'Não deu para abrir o WhatsApp') }
  }
  return (
    <div data-fila-item={i.origem}>
      <div className="hp-linha">
        <span title={`Risco ${i.risco} de 100`} aria-label={`Risco ${i.risco}`} role="img" style={{ width: 7, height: 7, borderRadius: 2, flex: 'none', background: i.origem === 'conversa' || i.risco >= 60 ? 'var(--critico)' : q?.atrasado || i.risco >= 30 ? 'var(--atencao)' : 'var(--ok)' }} />
        <div className="hp-quem">
          {i.lead_id ? <a href={`/pro-labore/leads?lead=${i.lead_id}`} style={{ color: 'inherit', textDecoration: 'none', fontWeight: 650 }}>{i.nome}</a> : <b>{i.nome}</b>}
          <small>{(i.origem === 'conversa' ? ['WhatsApp', i.motivo] : [i.origem === 'ligacao' ? 'Ligação' : 'Follow-up', i.etapa ? NOME_ETAPA[i.etapa] ?? i.etapa : null, q?.texto, q?.atrasado ? null : i.motivo.replace(/^vence hoje · /, '')]).filter(Boolean).join(' · ')}</small>
        </div>
        {!somenteLeitura && i.acoes.includes('responder') && <a className="hp-btn cheio" href={`/pro-labore/whatsapp?conversa=${i.id}`}>Responder</a>}
        {!somenteLeitura && i.acoes.includes('whatsapp') && <button type="button" className="hp-btn cheio" aria-expanded={painel === 'whatsapp'} onClick={abrirWhatsapp}>WhatsApp</button>}
        {!somenteLeitura && i.acoes.includes('ligar') && tel && <a className="hp-btn" href={tel} onClick={() => { if (i.origem === 'ligacao') { proLaboreApi.ligacoes.discar(i.id).catch(() => undefined); setPainel('concluir') } }}>Ligar</a>}
        {!somenteLeitura && i.acoes.includes('concluir') && <button type="button" className="hp-btn" aria-expanded={painel === 'concluir'} onClick={() => setPainel(p => (p === 'concluir' ? null : 'concluir'))}>Concluir</button>}
        {i.responsavel && (i.responsavel_id ? <button type="button" className="hp-resp" onClick={() => onPessoa(i.responsavel_id!)} title={`Abrir a home de ${i.responsavel}`}>{i.responsavel.split(' ')[0]}</button> : <span className="hp-resp">{i.responsavel}</span>)}
        {somenteLeitura && q?.atrasado && <span className="hp-cr" style={{ fontSize: 11 }}>atrasado</span>}
      </div>
      {painel === 'whatsapp' && (
        <div className="hp-mini">
          {!conversa && !erro && <span className="hp-leitura">Preparando a mensagem…</span>}
          {conversa && !conversa.ok && <span className="hp-leitura">{conversa.motivo ?? 'Este lead ainda não tem conversa no WhatsApp do sistema.'} Use “Concluir” depois de falar por outro canal.</span>}
          {conversa?.ok && <>
            <textarea rows={3} value={texto} onChange={e => setTexto(e.target.value)} aria-label="Mensagem do WhatsApp" />
            <button type="button" className="hp-btn cheio" disabled={ocupado || texto.trim().length < 2} onClick={enviarWhatsapp}>{ocupado ? 'Enviando…' : 'Enviar e concluir'}</button>
            <button type="button" className="hp-btn" onClick={() => setPainel(null)}>Cancelar</button>
          </>}
        </div>
      )}
      {painel === 'concluir' && i.origem === 'follow' && (
        <div className="hp-mini" role="group" aria-label="Como foi?">
          {RESULTADOS_FOLLOW.map(r => <button key={r} type="button" className="hp-btn" disabled={ocupado} onClick={() => concluir({ origem: 'follow', id: i.id, resultado: r })}>{r}</button>)}
        </div>
      )}
      {painel === 'concluir' && i.origem === 'ligacao' && (
        <div className="hp-mini" role="group" aria-label="Resultado da ligação">
          {!atendeu && RESULTADOS_LIGACAO.map(([v, r]) => <button key={v} type="button" className="hp-btn" disabled={ocupado} onClick={() => (v === 'ATENDEU' ? setAtendeu({ min: '', resumo: '' }) : concluir({ origem: 'ligacao', id: i.id, registro: { resultado: v } }))}>{r}</button>)}
          {atendeu && <>
            <input type="number" min={1} inputMode="numeric" placeholder="Duração em minutos" value={atendeu.min} onChange={e => setAtendeu({ ...atendeu, min: e.target.value })} aria-label="Duração em minutos" style={{ flex: '1 1 120px' }} />
            <textarea rows={2} placeholder="Resumo da conversa (mín. 10 caracteres)" value={atendeu.resumo} onChange={e => setAtendeu({ ...atendeu, resumo: e.target.value })} aria-label="Resumo da ligação" />
            <button type="button" className="hp-btn cheio" disabled={ocupado || !(Number(atendeu.min) > 0) || atendeu.resumo.trim().length < 10} onClick={() => concluir({ origem: 'ligacao', id: i.id, registro: { resultado: 'ATENDEU', duracaoSeg: Math.round(Number(atendeu.min) * 60), resumo: atendeu.resumo.trim() } })}>Registrar</button>
            <button type="button" className="hp-btn" onClick={() => setAtendeu(null)}>Voltar</button>
          </>}
        </div>
      )}
      {erro && <p className="hp-leitura hp-cr" style={{ marginTop: 0 }} role="alert">{erro}</p>}
    </div>
  )
}

const corNota = (v: number | null | undefined) => (v == null ? 'var(--texto-3)' : v >= 70 ? 'var(--ok)' : v >= 50 ? 'var(--atencao)' : 'var(--critico)')

function VisaoEquipe({ d, onPessoa, aoAtualizar }: { d: Dados; onPessoa: (id: string) => void; aoAtualizar: () => void }) {
  const e = d.equipe
  if (!e) return <div className="hp-card"><p className="hp-vazio">Sem dados da equipe.</p></div>
  const maxAtr = Math.max(1, ...e.pessoas.map(p => p.atrasadas))
  const emRisco = e.pessoas.filter(p => p.score != null && p.score < 50)
  const t = e.totais
  const kpis: Array<{ rotulo: string; valor: React.ReactNode; detalhe: string; cor?: string }> = t ? [
    { rotulo: 'Média das pessoas', valor: e.media ?? '—', detalhe: `score de cada um · esperado ${e.esperado}`, cor: corNota(e.media) },
    { rotulo: 'Ações hoje', valor: t.acoes_hoje, detalhe: `meta somada ${t.meta_dia}`, cor: t.acoes_hoje >= t.meta_dia ? 'var(--ok)' : undefined },
    { rotulo: 'Atrasadas', valor: t.atrasadas, detalhe: `de ${t.pendencias} pendências`, cor: t.atrasadas > 0 ? 'var(--critico)' : 'var(--ok)' },
    { rotulo: 'Na fila hoje', valor: t.fila, detalhe: 'atrasadas + de hoje + esperando' },
    { rotulo: 'Aguardando resposta', valor: t.aguardando, detalhe: 'clientes no WhatsApp', cor: t.aguardando > 0 ? 'var(--critico)' : 'var(--ok)' },
    { rotulo: 'Em risco', valor: emRisco.length, detalhe: `de ${t.pessoas} pessoas (score < 50)`, cor: emRisco.length > 0 ? 'var(--critico)' : 'var(--ok)' },
  ] : []
  return (
    <>
    <h2 className="hp-extras-titulo">Equipe por pessoa</h2>
    <div className="hp-bento">
      {t && (
        <section className="hp-card c8" data-card="equipe-numeros" aria-label="Números da equipe hoje">
          <Titulo texto="Números da equipe hoje" formula="Somas e médias das pessoas da equipe, pelas mesmas fórmulas da home de cada um. Só gestor e dono veem." />
          <div className="hp-kpis">
            {kpis.map(k => <div key={k.rotulo} className="hp-kpi"><span>{k.rotulo}</span><b style={k.cor ? { color: k.cor } : undefined}>{k.valor}</b><small>{k.detalhe}</small></div>)}
          </div>
        </section>
      )}
      <section className="hp-card c4" data-card="equipe-fila">
        <Titulo texto="Onde a equipe trava" formula="Pendências atrasadas e clientes aguardando a primeira resposta, por pessoa." />
        {e.pessoas.map(p => (
          <div key={p.usuario_id}>
            <G.Linha rotulo={p.nome} valor={p.atrasadas} max={maxAtr} cor={p.atrasadas ? 'var(--critico)' : 'var(--ok)'} onClick={() => onPessoa(p.usuario_id)} />
            {p.aguardando > 0 && <p className="hp-leitura" style={{ margin: '-6px 0 6px 101px' }}><b className="hp-cr">{p.aguardando}</b> aguardando resposta</p>}
          </div>
        ))}
        <p className="hp-leitura">Barras = ações atrasadas. Clique para abrir a home da pessoa.</p>
      </section>
      {e.pessoas.some(p => p.eixos) && (
        <section className="hp-card c12" style={{ gridColumn: 'span 12' }} data-card="equipe-eixos" aria-label="Eixos por pessoa">
          <Titulo texto="Os 6 eixos por pessoa" formula="Nota de 0 a 100 de cada eixo (verde ≥ 70, amarelo 50–69, vermelho < 50). Traço = amostra pequena ou sem dados, nunca zero. Clique numa linha para abrir a home da pessoa." />
          <div className="hp-tabela-rolagem">
            <table className="hp-tabela">
              <thead><tr><th scope="col">Pessoa</th><th scope="col">Score</th><th scope="col">Ações hoje</th>{G.ORDEM_RADAR.map(x => <th key={x} scope="col">{G.NOME_EIXO[x]}</th>)}<th scope="col">Atrasadas</th></tr></thead>
              <tbody>
                {e.pessoas.map(p => (
                  <tr key={p.usuario_id} onClick={() => onPessoa(p.usuario_id)} tabIndex={0} onKeyDown={k => { if (k.key === 'Enter') onPessoa(p.usuario_id) }} aria-label={`Abrir a home de ${p.nome}`}>
                    <th scope="row">{p.nome}</th>
                    <td><b style={{ color: corNota(p.score) }}>{p.score ?? '—'}</b></td>
                    <td>{p.acoes_hoje ?? '—'}{p.meta_dia != null && <small> / {p.meta_dia}</small>}</td>
                    {G.ORDEM_RADAR.map(x => { const v = p.eixos?.[x] ?? null; return <td key={x}><span className="hp-celula" style={{ color: corNota(v), borderColor: v == null ? 'transparent' : corNota(v) }}>{v ?? '—'}</span></td> })}
                    <td><b className={p.atrasadas > 0 ? 'hp-cr' : 'hp-ok'}>{p.atrasadas}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div className="c12" style={{ gridColumn: 'span 12' }}><MetasEquipe aoSalvar={aoAtualizar} /></div>
    </div>
    </>
  )
}
