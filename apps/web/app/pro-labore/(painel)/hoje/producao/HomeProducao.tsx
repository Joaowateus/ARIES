'use client'

// Home de produção (pacote aprovado em 15/12/2026): a produção DO USUÁRIO, não a da loja.
// Ordem: barra (Eu | Equipe, comparativo, tema) → herói (score, equilíbrio, insights) →
// ação (fila de hoje executável, carga) → grade dos indicadores. Sem dado = "sem dados", nunca zero.
// Regras do servidor: vendedor só recebe a própria produção; o bloco de equipe nem vem na resposta.
import './producao.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { homeProducaoApi, proLaboreApi, type EixoHome, type HomeProducao as Dados, type ItemFilaProducao, type ResultadoLigacao } from '@/lib/proLaboreApi'
import { linkTel } from '../../_ligacoes/Ligacoes'
import * as G from './graficos'

type Glow = 'prata' | 'ambar' | 'vermelho' | 'ciano'
const GLOWS: Array<{ id: Glow; cor: string; nome: string }> = [
  { id: 'prata', cor: '#ececef', nome: 'Prata neutro' }, { id: 'ambar', cor: '#e8b84b', nome: 'Âmbar' },
  { id: 'vermelho', cor: '#e5484d', nome: 'Vermelho Aries' }, { id: 'ciano', cor: '#35c4d8', nome: 'Ciano' },
]
const CHAVE_GLOW = 'aries_home_glow'
type FiltroFila = null | 'aguardando' | 'atrasados'

const FORMULA: Record<EixoHome, string> = {
  atividade: 'Ações válidas por dia útil (follow feito, ligação feita, mensagem humana com resultado; até 3 por lead/dia) ÷ meta. Média dos últimos 7 dias úteis.',
  resposta: 'Mediana do tempo até a primeira resposta humana, em minutos comerciais (seg–sáb 8h–18h). 5 min = 100, 15 = 70, 30 = 40, 60 = 10.',
  follow_up: '% dos follow-ups vencidos nos últimos 7 dias úteis que foram feitos no prazo. Meta 90%.',
  conversao: 'Coorte dos leads dos últimos 30 dias: Lead→Abordado (meta 70%), Abordado→Negociação (40%), Negociação→Vendido (20%), pesos 1/2/3.',
  organizacao: 'Leads ativos com próxima ação (40), etapa atualizada (25), dados completos (20) e interação em 14 dias (15).',
  constancia: '% dos últimos 30 dias úteis em que bateu a meta de atividade.',
}

export function HomeProducao() {
  const [visao, setVisao] = useState<'eu' | 'equipe'>('eu')
  const [pessoaId, setPessoaId] = useState<string | null>(null)
  const [d, setD] = useState<Dados | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<FiltroFila>(null)
  // Só monta no cliente (o Início lê o papel do navegador antes), então ler o tema aqui não quebra a hidratação.
  const [glow, setGlow] = useState<Glow>(() => { try { const g = localStorage.getItem(CHAVE_GLOW) as Glow | null; return g && GLOWS.some(x => x.id === g) ? g : 'prata' } catch { return 'prata' } })
  const pedido = useRef(0)

  const trocarGlow = (g: Glow) => { setGlow(g); try { localStorage.setItem(CHAVE_GLOW, g) } catch { /* sem armazenamento */ } }

  const carregar = useCallback(() => {
    const n = ++pedido.current
    homeProducaoApi.ver(visao, pessoaId)
      .then(x => { if (n === pedido.current) { setD(x); setErro(null) } })
      .catch(e => { if (n === pedido.current) setErro(e instanceof Error ? e.message : 'Não foi possível carregar') })
  }, [visao, pessoaId])
  useEffect(() => { carregar() }, [carregar])
  // A fila muda ao longo do dia: atualiza a cada 2 min com a aba visível.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') carregar() }, 120_000)
    return () => clearInterval(t)
  }, [carregar])

  const abrirPessoa = (id: string) => { setPessoaId(id); setVisao('eu'); setFiltro(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const irPara = (eixo: EixoHome) => document.getElementById(`hp-eixo-${eixo}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })

  const glowAttr = glow === 'prata' ? undefined : glow
  if (erro && !d) return <div className="hp" data-glow={glowAttr}><p className="hp-vazio">Não deu para montar a sua home agora: {erro}</p><button type="button" className="hp-btn" onClick={carregar} style={{ alignSelf: 'center' }}>Tentar de novo</button></div>
  if (!d) return <div className="hp" data-glow={glowAttr} aria-busy="true"><p className="hp-vazio">Calculando a sua produção…</p></div>

  const vendoOutro = !!pessoaId && !!d.pessoa
  return (
    <div className="hp" data-glow={glowAttr} data-home-producao data-visao={d.visao}>
      <Barra d={d} visao={visao} vendoOutro={vendoOutro} glow={glow}
        onVisao={v => { setVisao(v); setPessoaId(null); setFiltro(null) }} onVoltar={() => setPessoaId(null)} onGlow={trocarGlow} />
      {d.visao === 'equipe' ? <VisaoEquipe d={d} onPessoa={abrirPessoa} />
        : d.sem_producao_propria ? (
          <div className="hp-card"><p className="hp-vazio">{d.mensagem}</p>{d.usuario.pode_equipe && <p style={{ textAlign: 'center' }}><button type="button" className="hp-btn cheio" onClick={() => setVisao('equipe')}>Abrir a visão Equipe</button></p>}</div>
        ) : <VisaoEu d={d} filtro={filtro} setFiltro={setFiltro} irPara={irPara} somenteLeitura={vendoOutro} aoAgir={carregar} onPessoa={abrirPessoa} />}
      <div className="hp-rodape">
        <span>Atualizado às {new Date(d.gerado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Belem' })} · horário comercial seg–sáb 8h–18h</span>
        <Link href="/pro-labore/hoje?sub=classico">Abrir o Início anterior</Link>
      </div>
    </div>
  )
}

function Barra({ d, visao, vendoOutro, glow, onVisao, onVoltar, onGlow }: { d: Dados; visao: 'eu' | 'equipe'; vendoOutro: boolean; glow: Glow; onVisao: (v: 'eu' | 'equipe') => void; onVoltar: () => void; onGlow: (g: Glow) => void }) {
  const c = d.comparativo
  const titulo = d.visao === 'equipe' ? 'Produção da equipe' : vendoOutro ? `Produção de ${d.pessoa?.nome}` : 'Minha produção'
  return (
    <div className="hp-barra">
      <div>
        <h1>{titulo}</h1>
        <span className="hp-sub">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', timeZone: 'America/Belem' })}</span>
      </div>
      {d.usuario.pode_equipe && (
        <div className="hp-toggle" role="group" aria-label="Visão">
          <button type="button" aria-pressed={visao === 'eu' && !vendoOutro} onClick={() => onVisao('eu')}>Eu</button>
          <button type="button" aria-pressed={visao === 'equipe'} onClick={() => onVisao('equipe')}>Equipe</button>
        </div>
      )}
      {vendoOutro && <button type="button" className="hp-btn" onClick={onVoltar}>← Voltar para a minha</button>}
      {d.visao === 'eu' && c && (
        <span className="hp-cmp" data-comparativo>
          Produção <b>{c.score ?? '—'}</b> · esperado {c.esperado}
          {c.delta != null && <> · <span className={c.delta >= 0 ? 'hp-ok' : 'hp-cr'}>{c.delta >= 0 ? `+${c.delta}` : c.delta}</span> do esperado</>}
          {c.delta_semana != null && <> · <span className={c.delta_semana >= 0 ? 'hp-ok' : 'hp-cr'}>{c.delta_semana >= 0 ? '▲' : '▼'} {Math.abs(c.delta_semana)}</span> na semana</>}
          {c.percentil != null && <> · acima de {c.percentil}% da equipe</>}
        </span>
      )}
      {d.visao === 'equipe' && d.equipe && <span className="hp-cmp">Média <b>{d.equipe.media ?? '—'}</b> · esperado {d.equipe.esperado}{d.equipe.em_risco > 0 && <> · <span className="hp-cr">{d.equipe.em_risco} em risco</span></>}</span>}
      <div className="hp-temas" role="group" aria-label="Cor do destaque" style={d.visao === 'eu' && c ? undefined : { marginLeft: 'auto' }}>
        {GLOWS.map(g => <button key={g.id} type="button" title={g.nome} aria-label={`Cor do destaque: ${g.nome}`} aria-pressed={glow === g.id} style={{ background: g.cor }} onClick={() => onGlow(g.id)} />)}
      </div>
    </div>
  )
}

function Titulo({ texto, formula, extra }: { texto: string; formula?: string; extra?: React.ReactNode }) {
  return <h3><span title={formula}>{texto}{formula && ' ⓘ'}</span>{extra}</h3>
}

const PERDA: Record<string, string> = { proxima_acao: 'leads sem próxima ação', etapa: 'etapa desatualizada', dados: 'dados incompletos', interacao: 'sem interação em 14 dias' }
const num = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
const NOME_ETAPA: Record<string, string> = { lead: 'Lead', abordado: 'Abordado', negociacao: 'Negociação', vendido: 'Vendido' }
const pluralDias = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`

function VisaoEu({ d, filtro, setFiltro, irPara, somenteLeitura, aoAgir, onPessoa }: { d: Dados; filtro: FiltroFila; setFiltro: (f: FiltroFila) => void; irPara: (e: EixoHome) => void; somenteLeitura: boolean; aoAgir: () => void; onPessoa: (id: string) => void }) {
  const c = d.comparativo!, eixos = d.eixos!, ind = d.indicadores!, carga = d.carga!
  const semAmostra = new Set(d.eixos_sem_amostra ?? [])
  const nomePrimeiro = (d.pessoa?.nome ?? d.usuario.nome).split(' ')[0]
  const at = ind.atividade, re = ind.resposta, fu = ind.follow_up, cv = ind.conversao, og = ind.organizacao, ct = ind.constancia, tend = ind.tendencia, mud = ind.mudanca_semana
  const agora = new Date(d.gerado_em).getTime()
  const hoje = new Date(agora - 3 * 3_600_000).toISOString().slice(0, 10)
  const pior = useMemo(() => {
    const v = G.ORDEM_RADAR.filter(e => eixos[e] != null)
    return v.length ? v.reduce((a, b) => ((eixos[b] as number) < (eixos[a] as number) ? b : a)) : null
  }, [eixos])
  const pergunta = `Como subo o meu score de produção? Hoje está em ${c.score ?? 'sem dados'}${pior ? `, e o eixo mais fraco é ${G.NOME_EIXO[pior]} (${eixos[pior]})` : ''}.`

  return (
    <div className="hp-corpo">
      <div className="hp-heroi">
        <section className="hp-card hp-dial hp-ordem-score" data-card="score" aria-label="Score de produção">
          <Titulo texto="Score de produção" formula="Média ponderada dos 6 eixos: Conversão 25%, Atividade 20%, Follow-up 20%, Resposta 15%, Organização 10%, Constância 10%. Eixo sem amostra sai e o peso é redistribuído." />
          <G.DialScore score={c.score} esperado={c.esperado} faixa={c.faixa} />
          <p className="hp-leitura" style={{ marginTop: 4 }}>
            {c.score == null ? 'Ainda sem dados suficientes para o score.' : <>Esperado <b>{c.esperado}</b>{c.delta != null && <> · você está <b className={c.delta >= 0 ? 'hp-ok' : 'hp-cr'}>{c.delta >= 0 ? `${c.delta} acima` : `${Math.abs(c.delta)} abaixo`}</b></>}.</>}
            {semAmostra.size > 0 && <><br />Amostra pequena em {[...semAmostra].map(e => G.NOME_EIXO[e]).join(', ')}: fora da conta por enquanto.</>}
          </p>
        </section>
        <section className="hp-card hp-ordem-radar" data-card="radar" aria-label="Equilíbrio dos eixos">
          <Titulo texto="Equilíbrio" formula="Cada eixo de 0 a 100 contra a linha da meta 75. O ponto vermelho é o eixo mais fraco. Clique num eixo para ver o detalhe." extra={pior && <b className="hp-cr">mais fraco: {G.NOME_EIXO[pior]}</b>} />
          <G.Radar eixos={eixos} onEixo={irPara} />
        </section>
        <section className="hp-card hp-ordem-resto" data-card="insights" aria-label="O que fazer agora">
          <Titulo texto={`${nomePrimeiro}, o que mais rende agora`} />
          {(d.insights ?? []).length === 0 && <p className="hp-vazio">Nada urgente. Siga a fila de hoje.</p>}
          {(d.insights ?? []).map((i, k) => (
            <div key={k} className="hp-insight">
              {i.texto}{' '}
              {i.acao?.tipo === 'abrir_eixo' && i.acao.eixo && <button type="button" className="hp-acao-link" onClick={() => irPara(i.acao!.eixo as EixoHome)}>Ver o detalhe</button>}
              {i.acao?.tipo === 'filtrar_fila' && <button type="button" className="hp-acao-link" onClick={() => { setFiltro(i.acao!.filtro as FiltroFila); document.getElementById('hp-fila')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}>Mostrar na fila</button>}
            </div>
          ))}
          <button type="button" className="hp-pergunte hp-acao-link" style={{ textDecoration: 'none', color: 'var(--texto-3)', fontWeight: 500 }} onClick={() => window.dispatchEvent(new CustomEvent('ar-abrir-pergunte', { detail: { pergunta } }))}>Pergunte ao ARIES como subir o seu score →</button>
        </section>
      </div>

      <div className="hp-acao">
        <FilaDeHoje agora={agora} itens={d.fila_hoje ?? []} filtro={filtro} setFiltro={setFiltro} somenteLeitura={somenteLeitura} aoAgir={aoAgir} />
        <section className="hp-card hp-ordem-resto" data-card="carga" aria-label="Carga de trabalho">
          <Titulo texto="9 · Carga" formula="Pendências abertas: atrasadas, de hoje e dos próximos 7 dias. Dias de fila = total ÷ média de ações por dia útil." extra={<b>{carga.total} pendências</b>} />
          {carga.total === 0 ? <p className="hp-vazio">Sem pendências abertas.</p> : <>
            <div className="hp-carga">
              <G.Waffle atrasadas={carga.atrasadas} hoje={carga.hoje} proximos={carga.proximos_7d} />
              <div>
                <div className="hp-legenda" style={{ flexDirection: 'column', gap: 5 }}><span><i className="hp-ponto" style={{ background: 'rgba(255,133,137,.78)' }} />atrasadas <b>{carga.atrasadas}</b></span><span><i className="hp-ponto" style={{ background: 'rgba(236,236,239,.92)' }} />hoje <b>{carga.hoje}</b></span><span><i className="hp-ponto" style={{ background: 'rgba(236,236,239,.3)' }} />próximos 7 dias <b>{carga.proximos_7d}</b></span></div>
                <p className="hp-leitura">
                  {carga.dias_de_fila != null ? <><b>{num(carga.dias_de_fila)} {carga.dias_de_fila === 1 ? 'dia' : 'dias'}</b> de fila no seu ritmo</> : 'Sem ritmo medido ainda'} · <b className={carga.alerta ? 'hp-cr' : 'hp-ok'}>{carga.pct_atrasadas}%</b> atrasada.
                  {carga.atrasadas > 0 && <> Zerar em 5 dias: <b>{carga.acoes_dia_para_zerar_em_5}</b> {carga.acoes_dia_para_zerar_em_5 === 1 ? 'ação' : 'ações'}/dia.</>}
                  {carga.sem_proxima_acao > 0 && <> <b className="hp-at">{carga.sem_proxima_acao}</b> {carga.sem_proxima_acao === 1 ? 'lead' : 'leads'} sem próxima ação.</>}
                </p>
              </div>
            </div>
          </>}
        </section>
      </div>

      <div className="hp-grade hp-ordem-resto">
        <section className="hp-card" id="hp-eixo-atividade" data-card="atividade">
          <Titulo texto="3 · Atividade" formula={FORMULA.atividade} extra={<b>hoje {at.hoje} / {at.meta}</b>} />
          {at.amostra === 0 ? <p className="hp-vazio">Sem ações registradas nos últimos dias.</p> : <G.AtividadeBarras dias={at.dias} meta={at.meta} hoje={hoje} />}
          <p className="hp-leitura">Média de <b>{at.media_7d}</b> ações por dia útil · nota <b>{eixos.atividade ?? '—'}</b>.</p>
        </section>

        <section className="hp-card" id="hp-eixo-resposta" data-card="resposta">
          <Titulo texto="4 · Resposta" formula={FORMULA.resposta} extra={re.mediana_min != null ? <b>{re.mediana_min} min</b> : undefined} />
          {re.sem_dados || re.mediana_min == null ? <p className="hp-vazio">{re.amostra_pequena ? `Amostra pequena (${re.amostra ?? 0} conversas).` : 'Sem dados de resposta nos últimos 7 dias.'}</p> : <>
            <G.BulletSla mediana={re.mediana_min} sla={re.sla_min} />
            <p className="hp-leitura">Mediana <b>{re.mediana_min} min</b> · {re.pct_no_sla != null && <><b>{re.pct_no_sla}%</b> dentro do SLA de {re.sla_min} min · </>}nota <b>{eixos.resposta ?? '—'}</b>{re.amostra_pequena && ' · amostra pequena'}.</p>
          </>}
          {re.aguardando_agora > 0 && <p className="hp-leitura"><b className="hp-cr">{re.aguardando_agora}</b> {re.aguardando_agora === 1 ? 'cliente aguarda' : 'clientes aguardam'} agora.</p>}
        </section>

        <section className="hp-card" id="hp-eixo-follow_up" data-card="follow">
          <Titulo texto="5 · Follow-up" formula={FORMULA.follow_up} extra={<b className={fu.pct_no_prazo == null || fu.amostra_pequena ? '' : fu.pct_no_prazo >= fu.meta ? 'hp-ok' : 'hp-cr'}>{fu.pct_no_prazo == null || fu.amostra_pequena ? `amostra pequena (${fu.vencidos})` : `${fu.pct_no_prazo}% no prazo`}</b>} />
          {(() => { const max = Math.max(fu.atrasados, fu.hoje, fu.amanha, fu.proximos_7d, 1); return <>
            <G.Linha rotulo="Atrasados" valor={fu.atrasados} max={max} cor="var(--critico)" onClick={fu.atrasados ? () => setFiltro('atrasados') : undefined} />
            <G.Linha rotulo="Hoje" valor={fu.hoje} max={max} cor="var(--glow)" />
            <G.Linha rotulo="Amanhã" valor={fu.amanha} max={max} cor="rgba(236,236,239,.55)" />
            <G.Linha rotulo="Próx. 7 dias" valor={fu.proximos_7d} max={max} cor="rgba(236,236,239,.3)" />
          </> })()}
          <p className="hp-leitura">{fu.vencidos === 0 ? 'Nenhum follow-up venceu nos últimos 7 dias úteis.' : <>{fu.no_prazo} de {fu.vencidos} vencidos feitos no prazo · meta {fu.meta}%{fu.amostra_pequena && ' · amostra pequena, fora do score'}.</>}</p>
        </section>

        <section className="hp-card" id="hp-eixo-conversao" data-card="conversao">
          <Titulo texto="6 · Conversão" formula={FORMULA.conversao} extra={<b>nota {cv.nota ?? '—'}</b>} />
          {cv.etapas[0]?.qtd ? <G.Funil etapas={cv.etapas} taxas={cv.taxas} metas={cv.metas} gargalo={cv.gargalo} /> : <p className="hp-vazio">Sem leads novos nos últimos 30 dias.</p>}
          {cv.amostra_pequena && cv.etapas[0]?.qtd > 0 && <p className="hp-leitura">Amostra pequena ({cv.etapas[0].qtd} leads): leia como tendência.</p>}
        </section>

        <section className="hp-card" id="hp-eixo-organizacao" data-card="organizacao">
          <Titulo texto="7 · Organização" formula={FORMULA.organizacao} extra={<b>{og.nota ?? '—'} / 100</b>} />
          {og.sem_dados || !og.criterios ? <p className="hp-vazio">Sem leads ativos na carteira.</p> : <>
            <G.BarraPontos criterios={og.criterios} />
            <div className="hp-legenda"><span>próxima ação {og.criterios.proxima_acao[0]}/{og.criterios.proxima_acao[1]}</span><span>etapa {og.criterios.etapa[0]}/{og.criterios.etapa[1]}</span><span>dados {og.criterios.dados[0]}/{og.criterios.dados[1]}</span><span>interação {og.criterios.interacao[0]}/{og.criterios.interacao[1]}</span></div>
            <p className="hp-leitura">Maior perda: <b>{PERDA[og.maiorPerda ?? ''] ?? og.maiorPerda}</b>{(og.semProximaAcao ?? 0) > 0 && <> · <b className="hp-at">{og.semProximaAcao}</b> de {og.leads_ativos} leads sem próxima ação</>}.</p>
          </>}
        </section>

        <section className="hp-card" id="hp-eixo-constancia" data-card="constancia">
          <Titulo texto="8 · Constância" formula={FORMULA.constancia} extra={<b>{ct.pct == null ? 'sem dados' : `${ct.pct}%`}</b>} />
          {ct.semanas.length === 0 ? <p className="hp-vazio">Sem dados.</p> : <G.Colunas itens={ct.semanas.map((v, i) => ({ rotulo: i === ct.semanas.length - 1 ? 'esta' : `−${ct.semanas.length - 1 - i}s`, valor: v, cor: G.corPorMeta(v, ct.meta) }))} meta={ct.meta} sufixo="%" />}
          <p className="hp-leitura">{ct.sequencia_dias > 0 ? <>Sequência atual: <b>{pluralDias(ct.sequencia_dias)}</b> úteis batendo a meta.</> : 'Bata a meta hoje para começar uma sequência.'}</p>
        </section>

        <section className="hp-card" data-card="risco">
          <Titulo texto="10 · Leads em risco" formula="Risco = atraso ÷ 30 × peso da etapa (Lead 1, Abordado 2, Negociação 3) ÷ 3 × (0,5 + 0,5 × valor relativo). Um por lead." extra={<b>{ind.risco_resumo.alto} alto de {ind.risco_resumo.ativos}</b>} />
          {ind.risco_top5.length === 0 ? <p className="hp-vazio">Nenhum lead com pendência atrasada.</p>
            : ind.risco_top5.map(r => <G.Linha key={r.lead_id} rotulo={r.nome} valor={r.risco} max={100} sufixo="" cor={r.risco >= 60 ? 'var(--critico)' : r.risco >= 30 ? 'var(--atencao)' : 'var(--ok)'} onClick={() => { window.location.href = `/pro-labore/leads?lead=${r.lead_id}` }} />)}
          {ind.risco_top5.length > 0 && <p className="hp-leitura">Clique no nome para abrir o lead. O mais arriscado está há <b>{pluralDias(ind.risco_top5[0].dias_atraso)}</b> em atraso.</p>}
        </section>

        <section className="hp-card" data-card="tendencia">
          <Titulo texto="11 · Tendência" formula="Score dos últimos 30 dias e projeção linear dos últimos 14 pontos para +30 dias: no ritmo atual e corrigindo o pior eixo." />
          {tend.sem_historico || !tend.serie_30d || tend.serie_30d.length < 2 ? <p className="hp-vazio">Sem histórico ainda{tend.dias_gravados != null ? ` (${pluralDias(tend.dias_gravados)} gravados)` : ''}. O score é gravado todo fim de dia; a curva aparece a partir do 2º dia.</p>
            : <G.Tendencia serie={tend.serie_30d.map(p => p.score)} ritmo={tend.projecao_ritmo ?? null} corrigindo={tend.projecao_corrigindo_pior_eixo ?? null} esperado={tend.esperado ?? c.esperado} />}
        </section>

        <section className="hp-card" data-card="atraso">
          <Titulo texto="12 · Atraso da fila" formula="Pendências atrasadas por idade do atraso. Meta: 80% resolvidas em até 7 dias." extra={<b>{ind.atraso.pct_ate_7d == null ? 'sem atrasos' : `${ind.atraso.pct_ate_7d}% até 7d`}</b>} />
          {ind.atraso.faixas.every(f => f === 0) ? <p className="hp-vazio">Nada atrasado. 👏</p>
            : <G.Colunas itens={['0–1d', '2–7d', '8–30d', '30d+'].map((r, i) => ({ rotulo: r, valor: ind.atraso.faixas[i], cor: i === 0 ? 'var(--ok)' : i === 1 ? 'var(--atencao)' : 'var(--critico)' }))} altura={96} />}
        </section>

        <section className="hp-card" data-card="mudanca">
          <Titulo texto="13 · Mudança na semana" formula="Diferença de cada eixo contra o mesmo dia útil da semana passada (score gravado no fim do dia)." />
          {mud.sem_historico ? <p className="hp-vazio">Sem semana anterior gravada ainda{mud.dias_gravados != null ? ` (${pluralDias(mud.dias_gravados)} de 7)` : ''}.</p>
            : <G.Divergente deltas={G.ORDEM_RADAR.map(e => ({ rotulo: G.NOME_EIXO[e], delta: mud[e] ?? null }))} />}
        </section>

        <section className="hp-card" data-card="correlacao">
          <Titulo texto="14 · Atraso × conversão" formula="Conversão por faixa de atraso do primeiro contato. Só aparece com 8 semanas de histórico ou 30 leads e correlação |r| ≥ 0,3." />
          {ind.correlacao.sem_padrao || !ind.correlacao.conversao_por_faixa_atraso ? <p className="hp-vazio">Sem padrão ainda. {ind.correlacao.motivo}</p>
            : <G.Colunas itens={['0–1d', '2–7d', '8–30d', '30d+'].map((r, i) => ({ rotulo: r, valor: ind.correlacao.conversao_por_faixa_atraso![i], cor: 'var(--glow)' }))} sufixo="%" />}
        </section>

        {d.equipe && !somenteLeitura && (
          <section className="hp-card" data-card="equipe">
            <Titulo texto="15 · Equipe" formula="Score de cada pessoa contra o esperado. Visível só para gestor e dono. Clique numa pessoa para abrir a home dela." extra={<b>média {d.equipe.media ?? '—'}</b>} />
            {d.equipe.pessoas.length ? <G.Lollipop pessoas={d.equipe.pessoas} esperado={d.equipe.esperado} onPessoa={onPessoa} /> : <p className="hp-vazio">Sem pessoas na equipe.</p>}
          </section>
        )}
      </div>
    </div>
  )
}

function quandoTexto(i: ItemFilaProducao, agora: number) {
  const t = new Date(i.quando).getTime()
  const hora = new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Belem' })
  if (i.origem === 'conversa') return null
  if (t < agora) {
    const dias = Math.floor((agora - t) / 86_400_000)
    return { texto: dias >= 1 ? `atrasado ${pluralDias(dias)}` : `atrasado · era ${hora}`, atrasado: true }
  }
  return { texto: `hoje ${hora}`, atrasado: false }
}

function FilaDeHoje({ agora, itens, filtro, setFiltro, somenteLeitura, aoAgir }: { agora: number; itens: ItemFilaProducao[]; filtro: FiltroFila; setFiltro: (f: FiltroFila) => void; somenteLeitura: boolean; aoAgir: () => void }) {
  const [feitos, setFeitos] = useState<Set<string>>(new Set())
  const visiveis = itens.filter(i => !feitos.has(i.id)).filter(i => filtro === 'aguardando' ? i.origem === 'conversa' : filtro === 'atrasados' ? i.origem !== 'conversa' && new Date(i.quando).getTime() < agora : true)
  const marcarFeito = (id: string) => { setFeitos(s => new Set(s).add(id)); aoAgir() }
  return (
    <section className="hp-card hp-ordem-fila" id="hp-fila" data-card="fila" aria-label="Fila de hoje">
      <Titulo texto="Fila de hoje" formula="Clientes aguardando resposta primeiro; depois follow-ups e ligações atrasados e de hoje, pelo risco (atraso × etapa × valor)." extra={
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {filtro && <button type="button" className="hp-btn" onClick={() => setFiltro(null)}>{filtro === 'aguardando' ? 'Aguardando' : 'Atrasados'} ✕</button>}
          <b>{visiveis.length} {visiveis.length === 1 ? 'item' : 'itens'}</b>
        </span>
      } />
      {somenteLeitura && <p className="hp-leitura" style={{ marginTop: 6 }}>Você está vendo a fila de outra pessoa: só leitura.</p>}
      <div className="hp-fila">
        {visiveis.length === 0 && <p className="hp-vazio">{filtro ? 'Nada neste filtro.' : 'Fila zerada para hoje. 👏'}</p>}
        {visiveis.map(i => <LinhaFila key={`${i.origem}-${i.id}`} agora={agora} i={i} somenteLeitura={somenteLeitura} onFeito={() => marcarFeito(i.id)} />)}
      </div>
    </section>
  )
}

const RESULTADOS_FOLLOW = ['Falei com o cliente', 'Mandei mensagem', 'Sem resposta', 'Cliente pediu para retornar depois']
const RESULTADOS_LIGACAO: Array<[ResultadoLigacao, string]> = [['ATENDEU', 'Atendeu'], ['NAO_ATENDEU', 'Não atendeu'], ['CAIXA_POSTAL', 'Caixa postal'], ['OCUPADO', 'Ocupado'], ['NUMERO_ERRADO', 'Número errado']]

function LinhaFila({ agora, i, somenteLeitura, onFeito }: { agora: number; i: ItemFilaProducao; somenteLeitura: boolean; onFeito: () => void }) {
  const [painel, setPainel] = useState<null | 'whatsapp' | 'concluir'>(null)
  const [texto, setTexto] = useState('')
  const [conversa, setConversa] = useState<{ ok: boolean; motivo: string | null } | null>(null)
  const [atendeu, setAtendeu] = useState<{ min: string; resumo: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const q = quandoTexto(i, agora)
  const tel = linkTel(i.telefone)
  const rodar = async (f: () => Promise<unknown>) => {
    setOcupado(true); setErro(null)
    try { await f(); setPainel(null); onFeito() } catch (e) { setErro(e instanceof Error ? e.message : 'Não deu certo') } finally { setOcupado(false) }
  }
  const abrirWhatsapp = async () => {
    if (painel === 'whatsapp') { setPainel(null); return }
    setPainel('whatsapp'); setErro(null); setConversa(null)
    try { const w = await proLaboreApi.follows.whatsapp(i.id); setTexto(w.sugestao); setConversa({ ok: !!w.conversaId, motivo: w.motivo }) } catch (e) { setErro(e instanceof Error ? e.message : 'Não deu para abrir o WhatsApp') }
  }
  return (
    <div data-fila-item={i.origem}>
      <div className="hp-linha">
        <span title={`Risco ${i.risco}`} style={{ width: 7, height: 7, borderRadius: 2, flex: 'none', background: i.origem === 'conversa' || i.risco >= 60 ? 'var(--critico)' : q?.atrasado || i.risco >= 30 ? 'var(--atencao)' : 'var(--ok)' }} />
        <div className="hp-quem">
          {i.lead_id ? <a href={`/pro-labore/leads?lead=${i.lead_id}`} style={{ color: 'inherit', textDecoration: 'none', fontWeight: 650 }}>{i.nome}</a> : <b>{i.nome}</b>}
          <small>{(i.origem === 'conversa' ? ['WhatsApp', i.motivo] : [i.origem === 'ligacao' ? 'Ligação' : 'Follow-up', i.etapa ? NOME_ETAPA[i.etapa] ?? i.etapa : null, q?.texto, q?.atrasado ? null : i.motivo.replace(/^vence hoje · /, '')]).filter(Boolean).join(' · ')}</small>
        </div>
        {!somenteLeitura && i.acoes.includes('responder') && <a className="hp-btn cheio" href={`/pro-labore/whatsapp?conversa=${i.id}`}>Responder</a>}
        {!somenteLeitura && i.acoes.includes('whatsapp') && <button type="button" className="hp-btn cheio" aria-expanded={painel === 'whatsapp'} onClick={abrirWhatsapp}>WhatsApp</button>}
        {!somenteLeitura && i.acoes.includes('ligar') && tel && <a className="hp-btn" href={tel} onClick={() => { if (i.origem === 'ligacao') proLaboreApi.ligacoes.discar(i.id).catch(() => undefined); if (i.origem === 'ligacao') setPainel('concluir') }}>Ligar</a>}
        {!somenteLeitura && i.acoes.includes('concluir') && <button type="button" className="hp-btn" aria-expanded={painel === 'concluir'} onClick={() => setPainel(p => (p === 'concluir' ? null : 'concluir'))}>Concluir</button>}
        {somenteLeitura && q?.atrasado && <span className="hp-cr" style={{ fontSize: 11 }}>atrasado</span>}
      </div>
      {painel === 'whatsapp' && (
        <div className="hp-mini">
          {!conversa && !erro && <span className="hp-leitura">Preparando a mensagem…</span>}
          {conversa && !conversa.ok && <span className="hp-leitura">{conversa.motivo ?? 'Este lead ainda não tem conversa no WhatsApp do sistema.'} Use “Concluir” depois de falar por outro canal.</span>}
          {conversa?.ok && <>
            <textarea rows={3} value={texto} onChange={e => setTexto(e.target.value)} aria-label="Mensagem do WhatsApp" />
            <button type="button" className="hp-btn cheio" disabled={ocupado || texto.trim().length < 2} onClick={() => rodar(() => proLaboreApi.follows.enviarWhatsapp(i.id, { texto: texto.trim() }))}>{ocupado ? 'Enviando…' : 'Enviar e concluir'}</button>
            <button type="button" className="hp-btn" onClick={() => setPainel(null)}>Cancelar</button>
          </>}
        </div>
      )}
      {painel === 'concluir' && i.origem === 'follow' && (
        <div className="hp-mini" role="group" aria-label="Como foi?">
          {RESULTADOS_FOLLOW.map(r => <button key={r} type="button" className="hp-btn" disabled={ocupado} onClick={() => rodar(() => proLaboreApi.follows.encerrar(i.id, { status: 'FEITO', resultado: r }))}>{r}</button>)}
        </div>
      )}
      {painel === 'concluir' && i.origem === 'ligacao' && (
        <div className="hp-mini" role="group" aria-label="Resultado da ligação">
          {!atendeu && RESULTADOS_LIGACAO.map(([v, r]) => <button key={v} type="button" className="hp-btn" disabled={ocupado} onClick={() => (v === 'ATENDEU' ? setAtendeu({ min: '', resumo: '' }) : rodar(() => proLaboreApi.ligacoes.registrar(i.id, { resultado: v })))}>{r}</button>)}
          {atendeu && <>
            <input type="number" min={1} inputMode="numeric" placeholder="Duração em minutos" value={atendeu.min} onChange={e => setAtendeu({ ...atendeu, min: e.target.value })} aria-label="Duração em minutos" style={{ flex: '1 1 120px' }} />
            <textarea rows={2} placeholder="Resumo da conversa (mín. 10 caracteres)" value={atendeu.resumo} onChange={e => setAtendeu({ ...atendeu, resumo: e.target.value })} aria-label="Resumo da ligação" />
            <button type="button" className="hp-btn cheio" disabled={ocupado || !(Number(atendeu.min) > 0) || atendeu.resumo.trim().length < 10} onClick={() => rodar(() => proLaboreApi.ligacoes.registrar(i.id, { resultado: 'ATENDEU', duracaoSeg: Math.round(Number(atendeu.min) * 60), resumo: atendeu.resumo.trim() }))}>Registrar</button>
            <button type="button" className="hp-btn" onClick={() => setAtendeu(null)}>Voltar</button>
          </>}
        </div>
      )}
      {erro && <p className="hp-leitura hp-cr" style={{ marginTop: 0 }}>{erro}</p>}
    </div>
  )
}

function VisaoEquipe({ d, onPessoa }: { d: Dados; onPessoa: (id: string) => void }) {
  const e = d.equipe
  if (!e) return <p className="hp-vazio">Sem dados da equipe.</p>
  const maxAtr = Math.max(1, ...e.pessoas.map(p => p.atrasadas))
  return (
    <div className="hp-acao">
      <section className="hp-card" data-card="equipe">
        <Titulo texto="15 · Score da equipe" formula="Score de cada pessoa contra o esperado. Visível só para gestor e dono; não aparece para os vendedores. Clique numa pessoa para abrir a home dela." extra={<b>média {e.media ?? '—'}</b>} />
        {e.pessoas.length ? <G.Lollipop pessoas={e.pessoas} esperado={e.esperado} onPessoa={onPessoa} /> : <p className="hp-vazio">Sem pessoas na equipe.</p>}
        <p className="hp-leitura">{e.em_risco > 0 ? <><b className="hp-cr">{e.em_risco}</b> {e.em_risco === 1 ? 'pessoa abaixo' : 'pessoas abaixo'} de 50 (crítico).</> : 'Ninguém em faixa crítica.'}</p>
      </section>
      <section className="hp-card" data-card="equipe-fila">
        <Titulo texto="Onde a equipe trava" formula="Pendências atrasadas e clientes aguardando a primeira resposta, por pessoa." />
        {e.pessoas.map(p => (
          <div key={p.usuario_id}>
            <G.Linha rotulo={p.nome} valor={p.atrasadas} max={maxAtr} cor={p.atrasadas ? 'var(--critico)' : 'var(--ok)'} onClick={() => onPessoa(p.usuario_id)} />
            {p.aguardando > 0 && <p className="hp-leitura" style={{ margin: '-6px 0 6px 101px' }}><b className="hp-cr">{p.aguardando}</b> aguardando resposta</p>}
          </div>
        ))}
        <p className="hp-leitura">Barras = pendências atrasadas.</p>
      </section>
    </div>
  )
}
