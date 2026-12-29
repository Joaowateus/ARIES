'use client'

// Segundo Cérebro na visão geral (21/12, plano aprovado pelo João na tarefa tar-mxxmn8yt): uma camada por cima
// da órbita, sem mudar layout, paleta nem navegação. Partículas brancas (conhecimento bruto) saem de cada área
// para a esfera e as douradas (conhecimento melhorado) voltam, sem setas. A busca é a da Central de Conhecimento,
// já filtrada pelo papel no servidor e com R$, CPF e nascimento mascarados; sem resultado, diz que não sabe.
// Chave liga/desliga das FUNÇÕES do centro (pulsos, busca, painel): padrão ligado
// desde 23/12/2026 por ordem do João. Rollback sem deploy de código:
// NEXT_PUBLIC_SEGUNDO_CEREBRO=0 no ambiente ou ?cerebro=0 nesta URL. A esfera e
// a órbita nunca dependem da chave — são o centro intocável do sistema.
import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { centralApi, cerebroApi, getUsuario, proLaboreApi, type ResultadoEnsino, type TipoEnsinoCerebro, type EpisodiosCerebro, type NucleoCerebro, type PesquisaCerebro, type MetodologiaCerebro, type ConhecimentoCerebro, type RelatorioAutonomia, type RelatoriosUltron, type NervosCerebro, type MetasCerebro, type MetaCerebro, type QuestionamentosCerebro, type QuestionamentoCerebro, type Nucleo02Cerebro, type Nucleo04Cerebro, type Nucleo05Cerebro, type Nucleo01Cerebro, type AfirmacaoCerebro, type MemoriaCerebro, type CentralUltronAprendizado, type ResultadoCentral, type SaudeCentral, type TopoCentral } from '@/lib/proLaboreApi'
import { chaveCerebro, estadoDaArea, estadoDaFonte, resumirChecagem, rotuloAprendizado, aprendizadoDourado, ROTULO_ESTADO, type EstadoChecagem } from '@/lib/centroCerebro'

function lerChave(): boolean {
  // A variável do ambiente manda (rollback de verdade): ?cerebro=1/0 vale só
  // nesta URL, sem salvar preferência no navegador que sobreviva ao desligar.
  let q: string | null = null
  try {
    localStorage.removeItem('pl_segundo_cerebro')
    q = new URLSearchParams(window.location.search).get('cerebro')
  } catch { /* sem acesso à URL: vale a chave do ambiente */ }
  return chaveCerebro(process.env.NEXT_PUBLIC_SEGUNDO_CEREBRO, q)
}
const semAssinatura = () => () => undefined

export function useSegundoCerebro(): boolean {
  return useSyncExternalStore(semAssinatura, lerChave, () => false)
}

/** Partículas pelos caminhos centro ↔ áreas. Para com "reduzir movimento" e com a aba em segundo plano. */
export function CamadaCerebro({ pontos }: { pontos: Array<{ x: number; y: number; cor: string }> }) {
  const tela = useRef<HTMLCanvasElement>(null)
  const pontosRef = useRef(pontos)
  useEffect(() => { pontosRef.current = pontos }, [pontos])
  useEffect(() => {
    const c = tela.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    const parado = window.matchMedia('(prefers-reduced-motion: reduce)')
    let w = 0, h = 0, quadro = 0, t0 = performance.now()
    const medir = () => {
      const r = c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = r.width; h = r.height; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const ro = new ResizeObserver(() => { medir(); if (parado.matches) desenhar(0) })
    ro.observe(c); medir()
    // Cada caminho tem 2 brancas indo e 1 dourada voltando, com fase própria (nunca em fila).
    const ponto = (px: number, py: number, raio: number, cor: string, alfa: number) => {
      ctx.globalAlpha = alfa * 0.25; ctx.fillStyle = cor; ctx.beginPath(); ctx.arc(px, py, raio * 2.6, 0, Math.PI * 2); ctx.fill()
      ctx.globalAlpha = alfa; ctx.beginPath(); ctx.arc(px, py, raio, 0, Math.PI * 2); ctx.fill()
    }
    function desenhar(tempo: number) {
      ctx!.clearRect(0, 0, w, h)
      const cx = w / 2, cy = h / 2
      // Raio da esfera: as partículas somem ao entrar nela e nascem na borda ao voltar.
      const rEsfera = Math.min(w, h) * 0.13
      pontosRef.current.forEach((p, i) => {
        const nx = (p.x / 100) * w, ny = (p.y / 100) * h
        const dx = nx - cx, dy = ny - cy, d = Math.hypot(dx, dy) || 1
        const ux = dx / d, uy = dy / d
        // Começa fora do rótulo da área (28px) e termina na borda da esfera.
        const ini = rEsfera, fim = d - 30
        if (fim <= ini) return
        const em = (f: number) => [cx + ux * (ini + (fim - ini) * f), cy + uy * (ini + (fim - ini) * f)] as const
        const base = (tempo / 4200 + i * 0.137) % 1
        for (const fase of [0, 0.5]) {
          const f = 1 - ((base + fase) % 1) // branca: da área para o centro
          const [x, y] = em(f)
          ponto(x, y, 1.6, '#f4f1ea', Math.min(1, f * 3, (1 - f) * 3) * 0.9)
        }
        const g = (base + 0.25) % 1 // dourada: do centro de volta para a área
        const [x, y] = em(g)
        ponto(x, y, 1.9, '#f5b942', Math.min(1, g * 3, (1 - g) * 3))
      })
      ctx!.globalAlpha = 1
    }
    const laco = (agora: number) => { desenhar(agora - t0); quadro = requestAnimationFrame(laco) }
    const ligar = () => {
      cancelAnimationFrame(quadro)
      if (parado.matches || document.hidden) { desenhar(2100); return }
      t0 = performance.now(); quadro = requestAnimationFrame(laco)
    }
    ligar()
    document.addEventListener('visibilitychange', ligar)
    parado.addEventListener('change', ligar)
    return () => { cancelAnimationFrame(quadro); ro.disconnect(); document.removeEventListener('visibilitychange', ligar); parado.removeEventListener('change', ligar) }
  }, [])
  return <canvas ref={tela} className="ar-ck-cerebro" aria-hidden data-camada-cerebro />
}

/** Confiança por extenso: decisão não tem número (vale por decisão), o resto em percentual. */
function rotuloConfianca(c: number | null): string {
  return c === null ? 'sem confiança numérica' : `confiança ${Math.round(c * 100)}%`
}

// Ordem do ciclo (Bloco I da arquitetura): branco até a aprovação, dourado depois dela.
const ORDEM_ESTADOS = ['RECEBIDA', 'INVESTIGADA', 'ANALISADA', 'HIPOTESE', 'EM_TESTE', 'VALIDADA', 'APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO', 'ARQUIVADA']
const DOURADOS = ['APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO']

const NOMES_ENSINO: Record<TipoEnsinoCerebro, string> = { ENSINAMENTO: 'Ensinamento', DECISAO: 'Decisão', PREFERENCIA: 'Preferência', HIPOTESE: 'Ideia a testar' }
const lerPapel = () => getUsuario()?.papel ?? null

/**
 * Ensinar o ARIES (Fase 3, só o dono): vira afirmação na hora. O sistema diz como guardou, pergunta quando
 * o tipo não está claro e mostra o que contradiz a memória — nada é sobrescrito sem o João decidir.
 */
function EnsinarAries({ aoMudar }: { aoMudar: () => void }) {
  const papel = useSyncExternalStore(semAssinatura, lerPapel, () => null)
  const [texto, setTexto] = useState('')
  const [tipo, setTipo] = useState<TipoEnsinoCerebro | 'CLASSIFICAR'>('CLASSIFICAR')
  const [privado, setPrivado] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [r, setR] = useState<ResultadoEnsino | null>(null)
  const [avisos, setAvisos] = useState<string[]>([])
  if (papel !== 'DONO') return null
  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (texto.trim().length < 8 || salvando) return
    setSalvando(true); setErro(null); setAvisos([])
    try { setR(await cerebroApi.ensinar({ texto: texto.trim(), tipo, privado })); setTexto(''); aoMudar() }
    catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível guardar agora') }
    finally { setSalvando(false) }
  }
  async function resolver(dados: { tipo?: TipoEnsinoCerebro; acao?: 'MANTER_AMBAS' | 'SUBSTITUI' | 'DESCARTAR' }) {
    if (!r) return
    setSalvando(true); setErro(null)
    try {
      const out = await cerebroApi.resolverEnsino(r.afirmacao.id, { tipo: dados.tipo ?? r.classificacao.tipo, acao: dados.acao })
      setAvisos(out.avisos)
      setR({ ...r, afirmacao: out.afirmacao, conflitos: dados.acao ? [] : r.conflitos, classificacao: { ...r.classificacao, tipo: (dados.tipo ?? r.classificacao.tipo), certeza: 'ALTA', pergunta: null } })
      aoMudar()
    } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível registrar agora') }
    finally { setSalvando(false) }
  }
  const pendente = r && r.afirmacao.estado === 'RECEBIDA'
  return (
    <section aria-label="Ensinar o ARIES" data-ensinar>
      <h3>Ensinar o ARIES <small>o que você ensina vira conhecimento na hora, com tipo e histórico · o sistema avisa se contradiz algo</small></h3>
      <form className="ar-ck-ensinar" onSubmit={enviar}>
        <textarea value={texto} onChange={e => setTexto(e.target.value)} placeholder="Ex.: Cliente de 125 cc decide pela parcela, não pelo preço." aria-label="O que você quer ensinar ao ARIES" maxLength={2000} rows={3} />
        <div className="ar-ck-ensinar-linha">
          <select value={tipo} onChange={e => setTipo(e.target.value as TipoEnsinoCerebro | 'CLASSIFICAR')} aria-label="Tipo do que você está ensinando">
            <option value="CLASSIFICAR">Deixar o ARIES classificar</option>
            {(Object.keys(NOMES_ENSINO) as TipoEnsinoCerebro[]).map(t => <option key={t} value={t}>{NOMES_ENSINO[t]}</option>)}
          </select>
          <label><input type="checkbox" checked={privado} onChange={e => setPrivado(e.target.checked)} /> Só para mim</label>
          <button type="submit" disabled={salvando || texto.trim().length < 8}>{salvando ? 'Guardando…' : 'Ensinar'}</button>
        </div>
      </form>
      {erro && <p className="ar-ck-vazio" role="status">{erro}</p>}
      {r && (
        <div className="ar-ck-ensino-resultado" role="status" data-ensino-resultado data-estado={r.afirmacao.estado}>
          <p><b>Guardado:</b> “{r.afirmacao.enunciado}” <small>{r.afirmacao.tipoNome} · {r.afirmacao.estadoNome} · {rotuloConfianca(r.afirmacao.confianca)} · {r.afirmacao.confiancaMotivo}</small></p>
          {pendente && r.classificacao.pergunta && (
            <div className="ar-ck-ensino-pergunta" data-pergunta>
              <p>{r.classificacao.pergunta}</p>
              <span className="ar-ck-ficha-acoes">
                {(Object.keys(NOMES_ENSINO) as TipoEnsinoCerebro[]).map(t => <button key={t} type="button" disabled={salvando} onClick={() => resolver({ tipo: t })} data-tipo={t} aria-pressed={r.classificacao.tipo === t}>{NOMES_ENSINO[t]}</button>)}
              </span>
            </div>
          )}
          {r.conflitos.length > 0 && (
            <div className="ar-ck-ensino-conflito" data-conflitos>
              <p><b>Contradiz o que a memória já tem:</b></p>
              <ul>{r.conflitos.map(c => <li key={c.id}>“{c.enunciado}” <small>{c.fonteNome} · {c.motivo}</small></li>)}</ul>
              {/* Com o tipo em dúvida, primeiro o João diz o tipo; só então decide o conflito (nada grava com tipo chutado). */}
              {r.classificacao.pergunta && <p className="ar-ck-vazio">Primeiro diga o tipo acima; depois decida o conflito.</p>}
              <span className="ar-ck-ficha-acoes">
                <button type="button" disabled={salvando || !!r.classificacao.pergunta} onClick={() => resolver({ acao: 'SUBSTITUI' })} data-acao="SUBSTITUI">Esta substitui a antiga</button>
                <button type="button" disabled={salvando || !!r.classificacao.pergunta} onClick={() => resolver({ acao: 'MANTER_AMBAS' })} data-acao="MANTER_AMBAS">As duas valem</button>
                <button type="button" disabled={salvando} onClick={() => resolver({ acao: 'DESCARTAR' })} data-acao="DESCARTAR">Descartar esta</button>
              </span>
            </div>
          )}
          {r.relacionadas.length > 0 && r.conflitos.length === 0 && <p className="ar-ck-vazio">Relacionado na memória: {r.relacionadas.map(x => `“${x.enunciado}”`).join(' · ')}</p>}
          {avisos.map(a => <p key={a} className="ar-ck-vazio">{a}</p>)}
        </div>
      )}
    </section>
  )
}

const ORDEM_RESULTADOS = ['AVANCOU', 'NAO_AVANCOU', 'AGUARDANDO', 'SEM_LEAD', 'ACEITA', 'RECUSADA', 'SEM_RESULTADO']
/**
 * Experiências (Fase 4): cada atuação registrada com o resultado medido. A cobertura é o critério da fase:
 * das atuações do Assistente com mais de 3 dias, quantas têm resultado (meta: 80%).
 */
function Experiencias() {
  const [e, setE] = useState<EpisodiosCerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  useEffect(() => {
    let vivo = true
    cerebroApi.episodios().then(r => { if (vivo) setE(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [])
  const c = e?.cobertura
  return (
    <section aria-label="Experiências" data-experiencias>
      <h3>Experiências <small>cada atuação com o resultado medido · últimos {e?.janelaDias ?? 30} dias · resultado do Assistente = o lead avançou em até 3 dias</small></h3>
      {e === null
        ? <p className="ar-ck-vazio">{falhou ? 'Não foi possível ler as experiências agora.' : 'Lendo…'}</p>
        : !c || c.atuacoesMaduras === 0 && Object.keys(e.porResultado).length === 0
          ? <p className="ar-ck-vazio">Nenhuma atuação registrada ainda para o seu papel.</p>
          : (
            <>
              <p className="ar-ck-cobertura" data-cobertura data-ok={c.pct !== null && c.pct >= c.meta || undefined}>
                <b>{c.pct === null ? '—' : `${c.pct}%`}</b>
                <span>das atuações do Assistente com mais de 3 dias têm resultado medido ({c.comResultado} de {c.atuacoesMaduras}; meta {c.meta}%) · {c.avancou} fizeram o lead avançar</span>
              </p>
              <ul className="ar-ck-estados" aria-label="Atuações por resultado">
                {ORDEM_RESULTADOS.filter(r => e.porResultado[r]).map(r => <li key={r} data-dourado={r === 'AVANCOU' || r === 'ACEITA' || undefined}><b>{e.porResultado[r]}</b><span>{e.nomesResultado[r] ?? r}</span></li>)}
              </ul>
              <ul className="ar-ck-memoria">
                {e.ultimos.map(x => (
                  <li key={x.id} data-dourado={x.resultado === 'AVANCOU' || x.resultado === 'ACEITA' || undefined}>
                    <i aria-hidden />
                    <span><b>{x.acao}</b><small>{x.agenteNome} · {x.contexto} · {x.resultadoNome}{x.conhecimentos ? ` · ${x.conhecimentos} ${x.conhecimentos === 1 ? 'conhecimento usado' : 'conhecimentos usados'}` : ''}</small></span>
                  </li>
                ))}
              </ul>
            </>
          )}
    </section>
  )
}

const NOME_PACOTE: Record<string, string> = { RASCUNHO: 'Hipótese (testes fixos ok)', REPROVADO: 'Reprovado nos testes fixos', EM_TESTE: 'Em teste', ATIVO: 'Distribuído (ativo)', SUBSTITUIDO: 'Substituído', REVERTIDO: 'Revertido' }
const NOME_VEREDITO: Record<string, string> = { INCONCLUSIVO: 'inconclusivo (amostra pequena)', GANHO: 'ganho', PERDA: 'perda', EMPATE: 'empate' }

/**
 * Núcleo 03 · Vendas & Receita (Fase 5, piloto): fichas dos agentes, pacote do Assistente com testes fixos,
 * experimento com um grupo e a decisão do João (distribuir ou reverter). Gestão vê; só o dono age.
 */
function NucleoPiloto() {
  const papel = useSyncExternalStore(semAssinatura, lerPapel, () => null)
  const [n, setN] = useState<NucleoCerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [grupo, setGrupo] = useState<string[]>([])
  const [dias, setDias] = useState(14)
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    if (papel !== 'DONO' && papel !== 'SUPERVISOR') return
    let vivo = true
    cerebroApi.nucleo().then(r => { if (vivo) setN(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [papel, versao])
  if (papel !== 'DONO' && papel !== 'SUPERVISOR') return null
  const dono = papel === 'DONO'
  async function agir(f: () => Promise<unknown>) {
    setOcupado(true); setErro(null)
    try { await f(); setVersao(v => v + 1) } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível agora') } finally { setOcupado(false) }
  }
  const rascunho = n?.pacotes.find(p => p.estado === 'RASCUNHO')
  const ativo = n?.pacotes.find(p => p.estado === 'ATIVO')
  const rodando = n?.experimentos.find(e => e.estado === 'RODANDO')
  return (
    <section aria-label="Núcleo 03 Vendas e Receita" data-nucleo-piloto>
      <h3>Núcleo 03 · Vendas &amp; Receita <small>piloto · fichas dos agentes, pacote do Assistente com testes fixos, experimento e decisão do João</small></h3>
      {n === null ? <p className="ar-ck-vazio">{falhou ? 'Não foi possível ler o núcleo agora.' : 'Lendo…'}</p> : (
        <>
          {erro && <p className="ar-ck-vazio" role="status">{erro}</p>}
          {n.chaveGeral === 'DESLIGADA' && <p className="ar-ck-vazio">Chave geral desligada (CEREBRO_PACOTES=0): o Assistente ignora qualquer pacote.</p>}
          <ul className="ar-ck-memoria" aria-label="Fichas dos agentes">
            {n.agentes.map(a => (
              <li key={a.chave} data-agente={a.chave}>
                <i aria-hidden />
                <details>
                  <summary><b>{a.nome}</b><small>{a.tipo === 'EXECUTOR' ? 'Executor' : a.tipo === 'ANALISTA' ? 'Analista' : 'Pesquisador'} · {a.departamento} · autonomia {a.autonomia} · ficha v{a.versao}</small></summary>
                  <p className="ar-ck-ficha-texto">{`Objetivo: ${a.ficha.objetivo}\nIndicadores: ${a.ficha.indicadores.join('; ')}\nFontes: ${a.ficha.fontes.join('; ')}\nFerramentas: ${a.ficha.ferramentas.join('; ')}\nLimites: ${a.ficha.limites.join('; ')}\nAprende com: ${a.ficha.aprendizado}${a.ficha.notaAutonomia ? `\n${a.ficha.notaAutonomia}` : ''}\nResponsável: ${a.responsavel}`}</p>
                </details>
              </li>
            ))}
          </ul>
          <p className="ar-ck-vazio">Pacote do Assistente: {ativo ? `v${ativo.versao} distribuído — ${ativo.removidos} resposta(s) fora do robô` : 'nenhum ativo — o robô usa a base aprovada inteira'}.</p>
          {dono && !rascunho && !rodando && (
            <button type="button" className="ar-ck-botao" disabled={ocupado} onClick={() => agir(() => cerebroApi.gerarPacote())} data-gerar-pacote>Gerar pacote: tirar respostas de baixo desempenho</button>
          )}
          {dono && ativo && !rodando && <button type="button" className="ar-ck-botao" disabled={ocupado} onClick={() => agir(() => cerebroApi.reverterPacote())} data-reverter-pacote>Reverter o pacote ativo</button>}
          {rascunho && !rodando && (
            <div className="ar-ck-ensino-resultado" data-pacote-rascunho>
              <p><b>Pacote v{rascunho.versao} · {NOME_PACOTE[rascunho.estado]}</b><small>{rascunho.criterio}</small></p>
              <p className="ar-ck-vazio">Sai do robô: {rascunho.removidosNomes.length ? rascunho.removidosNomes.join(' · ') : 'nada (nenhuma resposta abaixo do critério)'}</p>
              {rascunho.testes && <p className="ar-ck-vazio">Testes fixos: reconhecimento com {rascunho.testes.regressao.frases} frases reais de clientes {rascunho.testes.regressao.acertoAtual ?? '—'}% → {rascunho.testes.regressao.acertoNovo ?? '—'}% · {rascunho.testes.regressao.perdas} frase(s) ficam sem resposta da base</p>}
              {dono && (
                <div className="ar-ck-grupo">
                  <span>Grupo do experimento:</span>
                  {n.vendedores.map(v => <label key={v.id}><input type="checkbox" checked={grupo.includes(v.id)} onChange={e => setGrupo(g => e.target.checked ? [...g, v.id] : g.filter(x => x !== v.id))} /> {v.nome}</label>)}
                  <label>Dias <input type="number" min={3} max={60} value={dias} onChange={e => setDias(Number(e.target.value) || 14)} /></label>
                  <button type="button" className="ar-ck-botao" disabled={ocupado || !grupo.length} onClick={() => agir(() => cerebroApi.iniciarExperimento({ pacoteId: rascunho.id, grupo, dias }))} data-iniciar-experimento>Iniciar experimento</button>
                </div>
              )}
            </div>
          )}
          {rodando && (
            <div className="ar-ck-ensino-resultado" data-experimento>
              <p><b>Experimento rodando</b><small>{rodando.hipotese} · grupo: {rodando.grupoNomes.join(', ')} · até {new Date(rodando.fimPrevisto).toLocaleDateString('pt-BR')}</small></p>
              {rodando.resultado && <p className="ar-ck-vazio">Avanço do lead em até 3 dias: grupo {rodando.resultado.grupo.taxa ?? '—'}% ({rodando.resultado.grupo.n}) × resto {rodando.resultado.resto.taxa ?? '—'}% ({rodando.resultado.resto.n}) · {NOME_VEREDITO[rodando.resultado.veredito] ?? rodando.resultado.veredito}{rodando.resultado.veredito === 'INCONCLUSIVO' ? ` — precisa de ${rodando.resultado.amostraMinima} atuações maduras em cada lado` : ''}</p>}
              {dono && (
                <span className="ar-ck-ficha-acoes">
                  <button type="button" disabled={ocupado} onClick={() => agir(() => cerebroApi.concluirExperimento(rodando.id, 'DISTRIBUIR'))} data-aprovar data-distribuir>Distribuir para todos</button>
                  <button type="button" disabled={ocupado} onClick={() => agir(() => cerebroApi.concluirExperimento(rodando.id, 'REVERTER'))} data-reverter>Reverter</button>
                </span>
              )}
            </div>
          )}
          {n.pacotes.length > 0 && (
            <details className="ar-ck-historico">
              <summary>Histórico dos pacotes ({n.pacotes.length})</summary>
              <ul>{n.pacotes.map(p => <li key={p.id}><b>v{p.versao} · {NOME_PACOTE[p.estado] ?? p.estado}</b><small>{p.historico.map(h => h.estado.toLowerCase().replace(/_/g, ' ')).join(' → ')}</small></li>)}</ul>
            </details>
          )}
        </>
      )}
    </section>
  )
}

/**
 * Pesquisa permanente (Fase 6): a pauta sai das lacunas medidas; o agente pesquisa só o que é conceito ou
 * método (dado interno a web não resolve); o resultado entra "Investigado" na fila de aprovação do João.
 */
const NOME_SITUACAO: Record<string, string> = { OK: 'ok', PROBLEMA: 'problema', SEM_MEDIDA: 'sem medida' }
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/**
 * Metodologia USE (ordem do João, 24/12): o cérebro estuda a metodologia contra os números da loja, acha o
 * gargalo pela ordem do Blueprint, lista oportunidades pelos cinco princípios e propõe uma ramificação por
 * motor. Tudo espera a aprovação do João; aprovar não liga agente nenhum. Só o dono vê.
 */
function MetodologiaUse({ aoDecidir }: { aoDecidir: () => void }) {
  const papel = useSyncExternalStore(semAssinatura, lerPapel, () => null)
  const [d, setD] = useState<MetodologiaCerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    if (papel !== 'DONO') return
    let vivo = true
    cerebroApi.metodologia().then(r => { if (vivo) setD(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [papel, versao])
  if (papel !== 'DONO') return null
  async function agir(chave: string, f: () => Promise<unknown>) {
    setOcupado(chave); setErro(null)
    try { await f(); setVersao(v => v + 1); aoDecidir() } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível agora') } finally { setOcupado(null) }
  }
  const pendentes = d ? (d.fichas.porEstado.RECEBIDA ?? 0) + (d.fichas.porEstado.INVESTIGADA ?? 0) : 0
  return (
    <section aria-label="Metodologia USE" data-metodologia>
      <h3>Metodologia USE <small>o cérebro estuda a metodologia contra os números da loja · vira verdade com a sua aprovação ou o consenso dos agentes, com prova e reversão</small></h3>
      {d === null ? <p className="ar-ck-vazio">{falhou ? 'Não foi possível ler o estudo agora.' : 'Lendo…'}</p> : (
        <>
          <p className="ar-ck-vazio" data-metodologia-fichas>{d.fichas.total} fichas da metodologia na memória · {pendentes} esperando a sua aprovação na Memória · {d.ramificacoes.aprovadas} de {d.ramificacoes.total} ramificações aprovadas</p>
          <p className="ar-ck-vazio" data-metodologia-falta><b>Ainda falta no cérebro:</b> {d.faltando.map(f => `${f.item} (com ${f.com})`).join(' · ')}</p>

          <h4>Onde está o gargalo ({d.mes.split('-').reverse().join('/')})</h4>
          <ul className="ar-ck-estados" aria-label="Ordem do gargalo" data-gargalo={d.ordem.gargalo?.chave ?? 'nenhum'}>
            {d.ordem.respostas.map((r, i) => (
              <li key={r.chave} data-situacao={r.situacao}>
                <b>{i + 1}. {NOME_SITUACAO[r.situacao]}</b>
                <span>{r.pergunta} {r.evidencia}{d.ordem.gargalo?.chave === r.chave ? ' · o diagnóstico para aqui' : ''}</span>
              </li>
            ))}
          </ul>
          {d.ordem.primeiroProblema && d.ordem.primeiroProblema.chave !== d.ordem.gargalo?.chave && (
            <p className="ar-ck-vazio" data-primeiro-problema>Primeiro problema que o sistema já mede: {d.ordem.primeiroProblema.pergunta} {d.ordem.primeiroProblema.evidencia}</p>
          )}

          <h4>Oportunidades de melhoria</h4>
          <ul className="ar-ck-memoria" aria-label="Oportunidades">
            {d.oportunidades.map((o, i) => (
              <li key={i} data-oportunidade={o.tipo}><i aria-hidden /><span><b>{o.texto}</b><small>Princípio {o.principio} · prova: {o.prova}</small></span></li>
            ))}
          </ul>

          <h4>Motores e ramificações propostas</h4>
          {erro && <p className="ar-ck-vazio" role="status">{erro}</p>}
          <ul className="ar-ck-memoria" aria-label="Motores">
            {d.motores.map(m => {
              const ramo = m.ramificacao
              const aguardando = ramo && (ramo.estado === 'RECEBIDA' || ramo.estado === 'INVESTIGADA')
              return (
                <li key={m.chave} data-motor={m.chave} data-dourado={ramo?.estado === 'APROVADA' || undefined}>
                  <i aria-hidden />
                  <span>
                    <b>Motor {m.numero} · {m.nome}: {m.pergunta}</b>
                    <small>Dono: {m.dono.length ? m.dono.join(' e ') : 'nenhum departamento ainda'} · {m.medidas} de {m.metricas.length} medidas no sistema{m.alertas.length ? ` · ${m.alertas.length} alerta(s) neste mês` : ''}{m.faltaMedir.length ? ` · falta medir: ${m.faltaMedir.join('; ')}` : ''}</small>
                    {ramo && <small data-ramo-estado={ramo.estado}>{ramo.enunciado} · {ramo.estado === 'APROVADA' ? 'aprovada: pronta para virar ficha de agente no núcleo 03' : ramo.estado === 'ARQUIVADA' ? 'rejeitada' : 'esperando você'}</small>}
                  </span>
                  {aguardando && (
                    <span className="ar-ck-ficha-acoes">
                      <button type="button" disabled={ocupado !== null} onClick={() => agir(ramo.id, () => cerebroApi.decidir(ramo.id, 'APROVAR'))} data-aprovar-ramo>{ocupado === ramo.id ? 'Salvando…' : 'Aprovar'}</button>
                      <button type="button" disabled={ocupado !== null} onClick={() => agir(ramo.id, () => cerebroApi.decidir(ramo.id, 'REJEITAR'))} data-rejeitar-ramo>Rejeitar</button>
                    </span>
                  )}
                </li>
              )
            })}
          </ul>

          <h4>Estudo comentado</h4>
          {d.comentado ? (
            <p className="ar-ck-vazio" data-estudo-comentado>{d.comentado.resposta}<br /><small>Respondido por {d.comentado.respondidoPor === 'CLAUDE' ? 'Claude' : 'Ultron'} em {d.comentado.respondidoEm ? dataHora(d.comentado.respondidoEm) : '—'} · números de {dataHora(d.comentado.numerosDe)}</small></p>
          ) : <p className="ar-ck-vazio">Ainda sem estudo comentado neste mês.</p>}
          {d.pedido ? (
            <p className="ar-ck-vazio" data-estudo-na-fila>Na fila do ARIES até {dataHora(d.pedido.prazoEm)}{d.pedido.atrasada ? ' (passou do prazo)' : ''}.</p>
          ) : (
            <span className="ar-ck-ficha-acoes"><button type="button" disabled={ocupado !== null} onClick={() => agir('pensar', () => cerebroApi.pensarMetodologia())} data-pensar-metodologia>{ocupado === 'pensar' ? 'Mandando…' : 'Mandar o estudo para o ARIES pensar'}</button></span>
          )}
        </>
      )}
    </section>
  )
}

const NOME_ESTADO_FICHA: Record<string, string> = {
  RECEBIDA: 'esperando você', INVESTIGADA: 'pesquisada, esperando você', APROVADA: 'aprovada', DISTRIBUIDA: 'em uso', RESULTADO_OBSERVADO: 'resultado observado',
  HIPOTESE: 'hipótese', EM_TESTE: 'em teste', VALIDADA: 'validada', ANALISADA: 'analisada',
  ARQUIVADA: 'arquivada (descartada; para valer, ensine de novo)',
}


/** Centro só com o cérebro (João, 25/12): todo o conhecimento num lugar, agrupado, com a aprovação do dono. */
const NOME_FAIXA: Record<string, { nome: string; texto: string }> = {
  LIVRE: { nome: 'Livre', texto: 'os agentes fazem sem chamar você' },
  CONSENSO: { nome: 'Com prova e consenso', texto: 'Ultron e Claude de acordo, com teste e reversão pronta; você recebe o relatório' },
  JOAO: { nome: 'Só sua', texto: 'nenhum agente faz' },
}
const NOME_ESTADO_CONSENSO: Record<string, string> = { ABERTO: 'esperando o outro agente', APLICADO: 'aplicado por consenso', DIVERGENTE: 'divergiram · a palavra final é sua', REJEITADO: 'retirado', REVERTIDO: 'revertido' }
const nomeAgente = (a: string | null) => (a === 'ULTRON' ? 'Ultron' : a === 'CLAUDE' ? 'Claude' : '—')

// Autonomia dos agentes (Etapa 1): o que Ultron e Claude fizeram por consenso chega aqui como relatório.
// Você dá a palavra final quando eles divergem e pode reverter qualquer consenso (volta ao estado anterior).
const NOME_TIPO_ITEM: Record<string, string> = {
  CONSENSO_APLICADO: 'Melhoria aplicada', CONSENSO_REVERTIDO: 'Melhoria revertida', META_ATIVA: 'Meta que entrou', META_NAO_FECHA: 'Meta que não fechou',
  QUESTIONAMENTO_ACORDO: 'Acordo entre departamentos', QUESTIONAMENTO_NAO_FECHA: 'Número que não fechou', QUESTIONAMENTO_DECIDIDO: 'Você decidiu',
  EFEITO_MEDIDO: 'Efeito medido aos 30 dias',
}
const dataCurta = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })

// Relatório dos agentes que passa pelo Ultron (Etapa 5): o servidor junta o que os agentes fizeram, o Ultron explica
// cada item e envia; aqui o João lê o relatório já explicado.
function RelatorioDoUltron() {
  const [d, setD] = useState<RelatoriosUltron | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  const [aberto, setAberto] = useState<boolean | null>(null)
  useEffect(() => {
    let vivo = true
    cerebroApi.relatoriosUltron().then(r => { if (vivo) { setD(r); setAberto(a => a ?? r.naoLidos > 0) } }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [versao])
  if (d === null) return falhou ? null : <p className="ar-ck-vazio">Lendo o relatório do Ultron…</p>
  async function lido(id: string) {
    setOcupado(id)
    try { await cerebroApi.relatorioUltronLido(id); setVersao(v => v + 1) } catch { /* fica como estava */ } finally { setOcupado(null) }
  }
  return (
    <details className="ar-ck-ferramentas" data-relatorio-ultron open={aberto || undefined} onToggle={e => setAberto(e.currentTarget.open)}>
      <summary>
        <b>Relatório do Ultron{d.naoLidos ? ` · ${d.naoLidos} novo${d.naoLidos === 1 ? '' : 's'}` : ''}</b>
        <span>{d.esperandoUltron ? `${d.esperandoUltron} melhoria${d.esperandoUltron === 1 ? '' : 's'} esperando o Ultron explicar` : 'nada esperando explicação'} · {d.relatorios.length} relatório{d.relatorios.length === 1 ? '' : 's'}</span>
      </summary>
      {d.relatorios.length === 0 ? <p className="ar-ck-vazio">Nenhum relatório ainda. O que os agentes fazem chega aqui depois que o Ultron explica cada melhoria; reversão só com o cálculo de que valeu a pena.</p> : d.relatorios.map(r => (
        <div key={r.id} data-relatorio={r.estado}>
          <h4>{`De ${dataCurta(r.desde)} a ${dataCurta(r.ate)}${r.estado === 'ENVIADO' ? ' · novo' : ''}`}</h4>
          {r.resumo && <p className="ar-ck-explica" data-resumo-ultron>{`Ultron: ${r.resumo}`}</p>}
          <ul className="ar-ck-memoria">
            {r.itens.map(i => (
              <li key={i.ref} data-item-relatorio={i.tipo} data-dourado={i.tipo === 'CONSENSO_APLICADO' || i.tipo === 'META_ATIVA' || i.tipo === 'QUESTIONAMENTO_ACORDO' || undefined}>
                <i aria-hidden />
                <span>
                  <b>{`${NOME_TIPO_ITEM[i.tipo] ?? i.tipo}: ${i.titulo}`}</b>
                  <small className="ar-ck-explica">{[i.detalhe, i.explicacao ? `Ultron explica: ${i.explicacao}` : null].filter(Boolean).join('\n')}</small>
                </span>
              </li>
            ))}
          </ul>
          {r.estado === 'ENVIADO' && <p className="ar-ck-vazio"><button type="button" disabled={ocupado !== null} onClick={() => lido(r.id)} data-relatorio-ultron-lido>{ocupado === r.id ? 'Salvando…' : 'Marcar como lido'}</button></p>}
        </div>
      ))}
    </details>
  )
}

// Etapa 6: o pulso dos sistemas nervosos do cérebro, com número real dos últimos 30 dias (só o dono).
function SistemasNervosos() {
  const [d, setD] = useState<NervosCerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  useEffect(() => {
    let vivo = true
    cerebroApi.nervos().then(r => { if (vivo) setD(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [])
  if (d === null) return falhou ? null : <p className="ar-ck-vazio">Lendo os sistemas nervosos…</p>
  return (
    <details className="ar-ck-ferramentas" data-nervos>
      <summary>
        <b>{`Sistemas nervosos · ${d.vivos} de ${d.nervos.length} ativos`}</b>
        <span>guardar, aprender, ensinar os agentes, buscar, melhorar e retroalimentar · últimos 30 dias</span>
      </summary>
      <div className="ar-ck-nervos">
        {d.nervos.map(n => (
          <section key={n.chave} data-nervo={n.chave} data-vivo={n.vivo || undefined}>
            <h4><i aria-hidden />{n.nome}<small>{n.vivo ? 'ativo' : 'parado'}</small></h4>
            <p className="ar-ck-explica">{n.frase}</p>
            <dl>{n.numeros.map(x => <div key={x.rotulo}><dt>{x.rotulo}</dt><dd>{x.valor}</dd></div>)}</dl>
            <p className="ar-ck-explica" data-leitura>{n.leitura}</p>
          </section>
        ))}
      </div>
      <h4>Últimos estudos dos agentes</h4>
      {d.ultimasConsultas.length === 0 ? <p className="ar-ck-vazio">Nenhum estudo ainda. Antes de agir, o Ultron e o Claude estudam o tema no cérebro e recebem só o que já é verdade.</p> : (
        <ul className="ar-ck-memoria" data-estudos>
          {d.ultimasConsultas.map(c => (
            <li key={c.id} data-estudo={c.cobertura ? 'com-resposta' : 'sem-resposta'} data-dourado={c.licoes > 0 || undefined}>
              <i aria-hidden />
              <span>
                <b>{`${c.agente} estudou: ${c.tema}`}</b>
                <small className="ar-ck-explica">{[dataCurta(c.em), c.departamento, c.cobertura ? `${c.entregues} conhecimento${c.entregues === 1 ? '' : 's'} entregue${c.entregues === 1 ? '' : 's'}${c.licoes ? `, ${c.licoes} lição${c.licoes === 1 ? '' : 'ões'} do resultado real` : ''}` : 'sem resposta no cérebro: entrou na pauta da pesquisa'].filter(Boolean).join(' · ')}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

function RelatorioAgentes({ aoMudar }: { aoMudar: () => void }) {
  const [d, setD] = useState<RelatorioAutonomia | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [motivo, setMotivo] = useState<Record<string, string>>({})
  const [metrica, setMetrica] = useState<Record<string, string>>({})
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    let vivo = true
    cerebroApi.autonomia().then(r => { if (vivo) setD(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [versao])
  async function agir(chave: string, f: () => Promise<unknown>) {
    setOcupado(chave); setErro(null)
    try { await f(); setVersao(v => v + 1); aoMudar() } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível agora') } finally { setOcupado(null) }
  }
  if (d === null) return falhou ? null : <p className="ar-ck-vazio">Lendo o relatório dos agentes…</p>
  const r = d.resumo
  const atencao = r.naoLidos + r.divergentes
  return (
    <details className="ar-ck-ferramentas" data-relatorio-agentes open={atencao > 0 || undefined}>
      <summary>
        <b>Relatório dos agentes{atencao ? ` · ${atencao} para você ver` : ''}</b>
        <span>{r.aplicados} aplicado{r.aplicados === 1 ? '' : 's'} por consenso · {r.divergentes} divergência{r.divergentes === 1 ? '' : 's'} · {r.abertos} em conversa · {r.revertidos} revertido{r.revertidos === 1 ? '' : 's'}</span>
      </summary>
      <ul className="ar-ck-faixas" aria-label="Autonomia em três faixas" data-faixas>
        {d.faixas.map(f => (
          <li key={f.faixa} data-faixa={f.faixa}>
            <b>{NOME_FAIXA[f.faixa]?.nome ?? f.faixa}</b>
            <small>{NOME_FAIXA[f.faixa]?.texto}</small>
            <span>{f.acoes.map(a => a.nome).join(' · ')}</span>
          </li>
        ))}
      </ul>
      {erro && <p className="ar-ck-vazio" role="alert">{erro}</p>}
      {d.itens.length === 0 ? <p className="ar-ck-vazio">Nenhum consenso ainda. Quando Ultron e Claude concordarem sobre uma ficha, com prova, teste e reversão, ela aparece aqui.</p> : (
        <ul className="ar-ck-memoria" data-consensos>
          {d.itens.map(c => (
            <li key={c.id} data-dourado={c.estado === 'APLICADO' || undefined} data-consenso={c.estado}>
              <i aria-hidden />
              <span>
                <b>{c.ficha?.enunciado ?? 'Ficha'}</b>
                <small className="ar-ck-explica">{`${c.acao === 'ENTRAR_RAMIFICACAO' ? 'Ramificação nova' : 'Conhecimento novo'} · proposto por ${nomeAgente(c.propostoPor)}${c.norteNome ? `\nNorte: ${c.norteNome}${c.comoServe ? ` · ${c.comoServe}` : ''}` : ''}\nProva: ${c.prova}\nTeste: ${c.teste}\nReversão: ${c.reversao}\nUltron: ${c.posicaoUltron?.toLowerCase() ?? 'sem posição'}${c.motivoUltron ? ` (${c.motivoUltron})` : ''} · Claude: ${c.posicaoClaude?.toLowerCase() ?? 'sem posição'}${c.motivoClaude ? ` (${c.motivoClaude})` : ''}${c.motivoReversao ? `\nRevertido por ${c.revertidoPor}: ${c.motivoReversao}` : ''}${c.calculoReversao ? `\nCálculo: ${c.calculoReversao.explicacao}` : ''}${c.estado === 'APLICADO' && c.metricaEfeito ? `\nMétrica de efeito: ${d.metricasEfeito.find(m => m.chave === c.metricaEfeito)?.nome ?? c.metricaEfeito}` : ''}`}</small>
                <small>{NOME_ESTADO_CONSENSO[c.estado] ?? c.estado.toLowerCase()}{c.decididoPor === 'JOAO' ? ' · decidido por você' : ''}{!c.relatorioLidoEm && c.estado !== 'ABERTO' ? ' · novo' : ''}</small>
              </span>
              {(c.estado === 'DIVERGENTE' || c.estado === 'APLICADO') && (
                <span className="ar-ck-ficha-acoes">
                  {c.estado === 'DIVERGENTE' && <>
                    <button type="button" disabled={ocupado !== null} onClick={() => agir(c.id, () => cerebroApi.desempatar(c.id, 'APROVAR'))} data-desempatar="APROVAR">{ocupado === c.id ? 'Salvando…' : 'Aprovar'}</button>
                    <button type="button" disabled={ocupado !== null} onClick={() => agir(c.id, () => cerebroApi.desempatar(c.id, 'REJEITAR'))} data-desempatar="REJEITAR">Rejeitar</button>
                  </>}
                  {c.estado === 'APLICADO' && <>
                    <select aria-label="Métrica para o cálculo (antes × depois)" value={metrica[c.id] ?? c.metricaEfeito ?? ''} onChange={e => setMetrica(m => ({ ...m, [c.id]: e.target.value }))} data-metrica-reversao>
                      <option value="">Sem cálculo</option>
                      {d.metricasEfeito.map(m => <option key={m.chave} value={m.chave}>{m.nome}</option>)}
                    </select>
                    <input aria-label="Motivo para reverter" placeholder="Motivo para reverter" value={motivo[c.id] ?? ''} onChange={e => setMotivo(m => ({ ...m, [c.id]: e.target.value }))} />
                    <button type="button" disabled={ocupado !== null || (motivo[c.id] ?? '').trim().length < 10} onClick={() => agir(c.id, () => cerebroApi.reverterConsenso(c.id, motivo[c.id] ?? '', metrica[c.id] ?? c.metricaEfeito ?? undefined))} data-reverter-consenso>{ocupado === c.id ? 'Revertendo…' : 'Reverter'}</button>
                  </>}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {r.naoLidos > 0 && <p className="ar-ck-vazio"><button type="button" disabled={ocupado !== null} onClick={() => agir('lido', () => cerebroApi.autonomiaLido())} data-relatorio-lido>Marcar o relatório como lido</button></p>}
    </details>
  )
}

const nomeQuem = (a: string | null) => (a === 'ULTRON' ? 'Ultron' : a === 'CLAUDE' ? 'Claude' : a ?? '—')

// Big Meta e micrometas (Etapa 3): a Big Meta é de Ultron e Claude; as micrometas descem pela jornada e só entram
// se a conta fecha com a conversão real da loja (a mesma do Funil). Onde não fecha fica anotado. O João rejeita qualquer uma.
function MetasDoCerebro() {
  const [d, setD] = useState<MetasCerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [motivo, setMotivo] = useState<Record<string, string>>({})
  const [versao, setVersao] = useState(0)
  const [aberto, setAberto] = useState<boolean | null>(null)
  useEffect(() => {
    let vivo = true
    cerebroApi.metas().then(r => { if (vivo) { setD(r); setAberto(a => a ?? (!!r.bigMeta || r.propostas.length > 0)) } }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [versao])
  if (d === null) return falhou ? null : <p className="ar-ck-vazio">Lendo as metas…</p>
  async function rejeitar(id: string) {
    setOcupado(id); setErro(null)
    try { await cerebroApi.rejeitarMeta(id, motivo[id] ?? ''); setVersao(v => v + 1) } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível agora') } finally { setOcupado(null) }
  }
  const linha = (m: MetaCerebro) => (
    <li key={m.id} data-meta={m.tipo} data-camada={m.camada} style={{ marginLeft: `${Math.min(m.camada, 4) * 14}px` }} data-dourado={m.estado === 'ATIVA' || undefined}>
      <i aria-hidden />
      <span>
        <b>{m.tipo === 'BIG' ? `Big Meta: ${m.alvo} vendas no mês` : `${m.nomeEtapa}: ${m.alvo}`}{m.atualNoMes != null ? ` · ${m.atualNoMes} até agora${m.pct != null ? ` (${String(m.pct).replace('.', ',')}%)` : ''}` : ''}</b>
        <small className="ar-ck-explica">{[
          m.tipo === 'BIG' ? `Proposta por ${nomeQuem(m.criadaPor)}${m.confirmadaPor ? `, confirmada por ${nomeQuem(m.confirmadaPor)}` : ''}` : `Criada por ${m.agenteNome ?? nomeQuem(m.criadaPor)} · camada ${m.camada}`,
          m.norteNome ? `Norte: ${m.norteNome}${m.comoServe ? ` · ${m.comoServe}` : ''}` : null,
          m.conta?.explicacao ?? null,
        ].filter(Boolean).join('\n')}</small>
      </span>
      <span className="ar-ck-ficha-acoes">
        <input aria-label="Motivo para rejeitar" placeholder="Motivo para rejeitar" value={motivo[m.id] ?? ''} onChange={e => setMotivo(x => ({ ...x, [m.id]: e.target.value }))} />
        <button type="button" disabled={ocupado !== null || (motivo[m.id] ?? '').trim().length < 5} onClick={() => rejeitar(m.id)} data-rejeitar-meta>{ocupado === m.id ? 'Salvando…' : 'Rejeitar'}</button>
      </span>
    </li>
  )
  // Ordem da árvore: cada meta seguida das que amarram nela.
  const ativas = [...(d.bigMeta ? [d.bigMeta] : []), ...d.micrometas]
  const arvore: MetaCerebro[] = []
  const descer = (pai: string | null) => ativas.filter(m => (pai === null ? m.tipo === 'BIG' : m.paiId === pai)).forEach(m => { arvore.push(m); descer(m.id) })
  descer(null)
  const soltas = ativas.filter(m => !arvore.includes(m))
  return (
    <details className="ar-ck-ferramentas" data-metas-cerebro open={aberto || undefined} onToggle={e => setAberto(e.currentTarget.open)}>
      <summary>
        <b>Big Meta e micrometas{d.bigMeta ? ` · ${d.bigMeta.alvo} vendas` : ''}</b>
        <span>{d.bigMeta ? `${d.micrometas.length} micrometa${d.micrometas.length === 1 ? '' : 's'} · ` : 'sem Big Meta neste mês · '}{d.naoFecha.length} onde a conta não fechou · {d.propostas.length} esperando confirmação</span>
      </summary>
      {erro && <p className="ar-ck-vazio" role="alert">{erro}</p>}
      <p className="ar-ck-vazio"><a href="/pro-labore/cerebro/estrategia" data-cadastrar-big-meta>01 Estratégia · cadastrar ou editar a Big Meta e as micrometas</a></p>
      {arvore.length + soltas.length === 0 ? <p className="ar-ck-vazio">Nenhuma meta ativa neste mês. A Big Meta é proposta por um agente e confirmada pelo outro; as micrometas só entram se a conta fechar com a conversão real.</p> : <ul className="ar-ck-memoria" data-arvore-metas>{[...arvore, ...soltas].map(linha)}</ul>}
      {d.propostas.length > 0 && <><h4>Esperando o outro agente confirmar</h4><ul className="ar-ck-memoria">{d.propostas.map(linha)}</ul></>}
      {d.naoFecha.length > 0 && (
        <>
          <h4>Onde o número não fechou</h4>
          <ul className="ar-ck-memoria" data-nao-fecha>
            {d.naoFecha.map(m => <li key={m.id}><i aria-hidden /><span><b>{m.nomeEtapa}: {m.alvo} (não entrou)</b><small className="ar-ck-explica">{m.conta?.explicacao ?? m.motivo}</small></span></li>)}
          </ul>
        </>
      )}
      <p className="ar-ck-vazio">Conversão real dos últimos 90 dias (a mesma do Funil): {d.conversoes.map(c => `${c.nome} ${c.conversao == null ? '—' : `${String(c.conversao).replace('.', ',')}%`}`).join(' · ')}</p>
    </details>
  )
}

const NOME_ESTADO_Q: Record<QuestionamentoCerebro['estado'], string> = { ABERTO: 'Em conversa', ACORDO: 'Resolveram entre si', NAO_FECHA: 'O número não fechou: você decide', DECIDIDO: 'Decidido por você' }
const numQ = (v: number | null, u: string) => (v == null ? '—' : `${String(Math.round(v * 10) / 10).replace('.', ',')}${u === 'PCT' ? '%' : ''}`)

// Questionamento entre departamentos (Etapa 4): cada fala traz um número que o servidor calculou; eles resolvem entre
// si ou o cérebro anota onde o número não fecha e a palavra final é do João.
function QuestionamentosDoCerebro() {
  const [d, setD] = useState<QuestionamentosCerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [decisao, setDecisao] = useState<Record<string, string>>({})
  const [versao, setVersao] = useState(0)
  // Abre sozinho só na primeira leitura (se há onde o número não fechou); depois fica como a pessoa deixou.
  const [aberto, setAberto] = useState<boolean | null>(null)
  useEffect(() => {
    let vivo = true
    cerebroApi.questionamentos().then(r => { if (vivo) { setD(r); setAberto(a => a ?? r.resumo.naoFecha > 0) } }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [versao])
  if (d === null) return falhou ? null : <p className="ar-ck-vazio">Lendo os questionamentos…</p>
  async function decidir(id: string) {
    setOcupado(id); setErro(null)
    try { await cerebroApi.decidirQuestionamento(id, decisao[id] ?? ''); setVersao(v => v + 1) } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível agora') } finally { setOcupado(null) }
  }
  const { resumo } = d
  return (
    <details className="ar-ck-ferramentas" data-questionamentos open={aberto || undefined} onToggle={e => setAberto(e.currentTarget.open)}>
      <summary>
        <b>Questionamento entre departamentos</b>
        <span>{resumo.naoFecha} onde o número não fechou · {resumo.abertos} em conversa · {resumo.acordos} acordo{resumo.acordos === 1 ? '' : 's'} · {resumo.decididos} decidido{resumo.decididos === 1 ? '' : 's'}</span>
      </summary>
      {erro && <p className="ar-ck-vazio" role="alert">{erro}</p>}
      {d.questionamentos.length === 0 ? <p className="ar-ck-vazio">Nenhum questionamento ainda. Um departamento aperta o outro com um número do sistema, o outro devolve com o seu; resolvem entre si ou o cérebro anota onde o número não fecha.</p> : (
        <ul className="ar-ck-memoria" data-lista-questionamentos>
          {d.questionamentos.map(q => (
            <li key={q.id} data-questionamento={q.estado} data-dourado={q.estado === 'ACORDO' || q.estado === 'DECIDIDO' || undefined}>
              <i aria-hidden />
              <span>
                <b>{q.deNome.replace('Departamento ', '')} questiona {q.paraNome.replace('Departamento ', '')} · {NOME_ESTADO_Q[q.estado]}</b>
                <small className="ar-ck-explica">{[
                  ...q.falas.map(f => `${f.departamentoNome.replace('Departamento ', '')} (${f.agenteNome}): ${f.nome} ${numQ(f.valor, f.unidade)}${f.pedido != null ? `, pede ${numQ(f.pedido, f.unidade)}` : ''}. ${f.texto}${f.acordo ? ` Propõe: ${f.acordo}` : ''}`),
                  q.contaMeta && !q.ondeNaoFecha ? `Conta da Big Meta: ${q.contaMeta.explicacao}` : null,
                  q.estado === 'ABERTO' ? (q.esperandoAceite ? `Esperando ${q.esperandoAceite} aceitar o acordo ou responder.` : `A vez é do ${q.vezDe}.`) : null,
                  q.acordo ? `Acordo: ${q.acordo}` : null,
                  q.ondeNaoFecha ? `Onde o número não fecha: ${q.ondeNaoFecha}` : null,
                  q.decisaoJoao ? `Sua decisão: ${q.decisaoJoao}` : null,
                ].filter(Boolean).join('\n')}</small>
              </span>
              {(q.estado === 'NAO_FECHA' || q.estado === 'ABERTO') && (
                <span className="ar-ck-ficha-acoes">
                  <input aria-label="Sua decisão" placeholder="Sua decisão" value={decisao[q.id] ?? ''} onChange={e => setDecisao(x => ({ ...x, [q.id]: e.target.value }))} />
                  <button type="button" disabled={ocupado !== null || (decisao[q.id] ?? '').trim().length < 5} onClick={() => decidir(q.id)} data-decidir-questionamento>{ocupado === q.id ? 'Salvando…' : 'Decidir'}</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

function ConhecimentoTodo({ aoDecidir }: { aoDecidir: () => void }) {
  const [d, setD] = useState<ConhecimentoCerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    let vivo = true
    cerebroApi.conhecimento().then(r => { if (vivo) setD(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [versao])
  async function agir(chave: string, f: () => Promise<unknown>) {
    setOcupado(chave); setErro(null)
    try { await f(); setVersao(v => v + 1); aoDecidir() } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível agora') } finally { setOcupado(null) }
  }
  const operacao = d?.grupos.filter(g => g.operacao) ?? []
  const base = d?.grupos.filter(g => !g.operacao) ?? []
  const grupo = (g: ConhecimentoCerebro['grupos'][number]) => {
    const aprovaveis = g.itens.filter(i => i.podeAprovar).length
    return (
      <details key={g.chave} className="ar-ck-grupo" data-grupo={g.chave}>
        <summary>
          <b>{g.nome}</b>
          <span>{g.total} {g.total === 1 ? 'ficha' : 'fichas'} · {g.aprovadas} aprovada{g.aprovadas === 1 ? '' : 's'}{g.aguardando ? ` · ${g.aguardando} esperando você` : ''}{g.arquivadas ? ` · ${g.arquivadas} arquivada${g.arquivadas === 1 ? '' : 's'}` : ''}</span>
          <small>{g.descricao}</small>
        </summary>
        {d?.podeAprovar && aprovaveis > 1 && (
          <span className="ar-ck-ficha-acoes">
            <button type="button" disabled={ocupado !== null} onClick={() => agir(g.chave, () => cerebroApi.aprovarGrupo(g.chave))} data-aprovar-grupo={g.chave}>{ocupado === g.chave ? 'Aprovando…' : `Aprovar as ${aprovaveis} de ${g.nome}`}</button>
          </span>
        )}
        <ul className="ar-ck-memoria">
          {g.itens.map(i => (
            <li key={i.id} data-dourado={DOURADOS.includes(i.estado) || undefined} data-estado-ficha={i.estado}>
              <i aria-hidden />
              <span>
                <b>{i.enunciado}</b>
                {i.explicacao && <small className="ar-ck-explica">{i.explicacao}</small>}
                <small>{NOME_ESTADO_FICHA[i.estado] ?? i.estado.toLowerCase()}{i.autor ? ` · ${i.autor}` : ''}</small>
              </span>
              {i.podeAprovar && (
                <span className="ar-ck-ficha-acoes">
                  <button type="button" disabled={ocupado !== null} onClick={() => agir(i.id, () => cerebroApi.decidir(i.id, 'APROVAR'))} data-aprovar-ficha>{ocupado === i.id ? 'Salvando…' : 'Aprovar'}</button>
                  <button type="button" disabled={ocupado !== null} onClick={() => agir(i.id, () => cerebroApi.decidir(i.id, 'REJEITAR'))}>Rejeitar</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </details>
    )
  }
  return (
    <section aria-label="Todo o conhecimento do cérebro" data-conhecimento>
      <h3>Todo o conhecimento <small>a operação, a metodologia e o que a equipe ensinou · dourado é verdade aprovada, branco espera você</small></h3>
      {d === null ? <p className="ar-ck-vazio">{falhou ? 'Não foi possível ler o conhecimento agora.' : 'Lendo…'}</p> : (
        <>
          <ul className="ar-ck-stats" aria-label="Resumo do conhecimento" data-conhecimento-resumo>
            <li><b>{d.total}</b><span>fichas no cérebro</span><small>tudo o que você pode ver</small></li>
            <li><b>{d.aprovadas}</b><span>aprovadas</span><small>verdade para o ARIES usar</small></li>
            <li><b>{d.aguardando}</b><span>esperando você</span><small>vira verdade com o seu OK ou o consenso dos agentes, com prova</small></li>
            <li><b>{d.operacao.total}</b><span>da operação</span><small>em {d.operacao.areas} áreas</small></li>
          </ul>
          {erro && <p className="ar-ck-vazio" role="status">{erro}</p>}
          {operacao.length > 0 && <h4>Operação</h4>}
          <div className="ar-ck-grupos">{operacao.map(grupo)}</div>
          {base.length > 0 && <h4>Base e referências</h4>}
          <div className="ar-ck-grupos">{base.map(grupo)}</div>
          <p className="ar-ck-vazio" data-conhecimento-falta><b>Fora do cérebro, de propósito ou por falta:</b> {d.faltando.join(' · ')}</p>
        </>
      )}
    </section>
  )
}

function PesquisaPermanente({ aoPesquisar }: { aoPesquisar: () => void }) {
  const papel = useSyncExternalStore(semAssinatura, lerPapel, () => null)
  const [d, setD] = useState<PesquisaCerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    if (papel !== 'DONO' && papel !== 'SUPERVISOR') return
    let vivo = true
    cerebroApi.pesquisa().then(r => { if (vivo) setD(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [papel, versao])
  if (papel !== 'DONO' && papel !== 'SUPERVISOR') return null
  async function pesquisar(chave: string) {
    setOcupado(chave); setErro(null)
    try { await cerebroApi.pesquisar(chave); setVersao(v => v + 1); aoPesquisar() } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível pesquisar agora') } finally { setOcupado(null) }
  }
  return (
    <section aria-label="Pesquisa permanente" data-pesquisa>
      <h3>Pesquisa permanente <small>a pauta sai do que o ARIES não soube responder · o resultado sempre espera a sua aprovação</small></h3>
      {d === null ? <p className="ar-ck-vazio">{falhou ? 'Não foi possível ler a pesquisa agora.' : 'Lendo…'}</p> : (
        <>
          <ul className="ar-ck-estados" aria-label="Evolução mês a mês">
            {d.meses.map(m => <li key={m.mes}><b>{m.taxaNaoSei === null ? '—' : `${m.taxaNaoSei}%`}</b><span>“não sei” em {m.mes.split('-').reverse().join('/')} · {m.erradas} errada(s) · {m.buscasVazias}/{m.buscas} buscas vazias</span></li>)}
          </ul>
          <p className="ar-ck-vazio" data-pesquisa-modo={d.agente.modo ?? 'IA'}>Agente pesquisador: {d.agente.modo === 'FILA' ? d.agente.motivo : d.agente.ligado ? `ligado · ${d.agente.semana} de ${d.agente.limiteSemana} pesquisas nesta semana` : d.agente.motivo}</p>
          {erro && <p className="ar-ck-vazio" role="status">{erro}</p>}
          {d.pauta.length === 0 ? <p className="ar-ck-vazio">Nenhuma lacuna medida nos últimos 30 dias.</p> : (
            <ul className="ar-ck-memoria" aria-label="Pauta de lacunas">
              {d.pauta.map(l => (
                <li key={l.chave} data-lacuna={l.tipo} data-dourado={!!l.afirmacaoId || undefined}>
                  <i aria-hidden />
                  <span><b>{l.termo}</b><small>{l.tipo === 'PESQUISA_EXTERNA' ? 'Pesquisa externa' : 'Dado interno (falta a fonte no sistema)'} · peso {l.peso} · {l.origens.join(', ')}{l.pesquisadaEm ? ' · já pesquisada: a ficha espera a sua aprovação na memória' : ''}{l.naFila ? ` · na fila do ARIES até ${new Date(l.naFila.prazoEm).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}${l.naFila.atrasada ? ' (passou do prazo)' : ''}` : ''}</small></span>
                  {papel === 'DONO' && l.tipo === 'PESQUISA_EXTERNA' && !l.afirmacaoId && !l.naFila && d.agente.ligado && (
                    <span className="ar-ck-ficha-acoes"><button type="button" disabled={ocupado !== null} onClick={() => pesquisar(l.chave)} data-pesquisar>{ocupado === l.chave ? (d.agente.modo === 'FILA' ? 'Mandando…' : 'Pesquisando…') : d.agente.modo === 'FILA' ? 'Mandar para o ARIES pesquisar' : 'Pesquisar agora'}</button></span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

/**
 * Núcleo 02 · Marketing & Aquisição (Fase 7): fichas dos agentes, pacote de diretrizes aprovadas que entra no
 * pedido da IA do Social Media, experimento antes × depois (leads orgânicos do Instagram) e a decisão do João.
 */
function Nucleo02() {
  const papel = useSyncExternalStore(semAssinatura, lerPapel, () => null)
  const [n, setN] = useState<Nucleo02Cerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [dias, setDias] = useState(14)
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    if (papel !== 'DONO' && papel !== 'SUPERVISOR') return
    let vivo = true
    cerebroApi.nucleo02().then(r => { if (vivo) setN(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [papel, versao])
  if (papel !== 'DONO' && papel !== 'SUPERVISOR') return null
  const dono = papel === 'DONO'
  async function agir(f: () => Promise<unknown>) {
    setOcupado(true); setErro(null)
    try { await f(); setVersao(v => v + 1) } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível agora') } finally { setOcupado(false) }
  }
  const rascunho = n?.pacotes.find(p => p.estado === 'RASCUNHO')
  const reprovado = n?.pacotes[0]?.estado === 'REPROVADO' ? n.pacotes[0] : null
  const ativo = n?.pacotes.find(p => p.estado === 'ATIVO')
  const rodando = n?.experimentos.find(e => e.estado === 'RODANDO')
  return (
    <section aria-label="Núcleo 02 Marketing e Aquisição" data-nucleo02>
      <h3>Núcleo 02 · Marketing &amp; Aquisição <small>diretrizes aprovadas da loja no pedido da IA do Social Media · experimento antes × depois</small></h3>
      {n === null ? <p className="ar-ck-vazio">{falhou ? 'Não foi possível ler o núcleo agora.' : 'Lendo…'}</p> : (
        <>
          {erro && <p className="ar-ck-vazio" role="status">{erro}</p>}
          <ul className="ar-ck-memoria" aria-label="Fichas dos agentes do núcleo 02">
            {n.agentes.map(a => (
              <li key={a.chave} data-agente={a.chave}>
                <i aria-hidden />
                <details>
                  <summary><b>{a.nome}</b><small>{a.tipo === 'EXECUTOR' ? 'Executor' : 'Analista'} · {a.departamento} · autonomia {a.autonomia} · ficha v{a.versao}</small></summary>
                  <p className="ar-ck-ficha-texto">{`Objetivo: ${a.ficha.objetivo}\nIndicadores: ${a.ficha.indicadores.join('; ')}\nFontes: ${a.ficha.fontes.join('; ')}\nLimites: ${a.ficha.limites.join('; ')}${a.ficha.notaAutonomia ? `\n${a.ficha.notaAutonomia}` : ''}`}</p>
                </details>
              </li>
            ))}
          </ul>
          <p className="ar-ck-vazio">Diretrizes aprovadas candidatas ({n.candidatas.length}): {n.candidatas.length ? n.candidatas.map(c => `“${c.enunciado}”`).join(' · ') : 'nenhuma — ensine preferências de conteúdo no "Ensinar o ARIES" ou aprove fichas de marketing'}</p>
          <p className="ar-ck-vazio">Pacote da IA do Social Media: {ativo ? `v${ativo.versao} distribuído (${ativo.itens.length} diretriz(es))` : 'nenhum ativo — a IA trabalha sem diretrizes do Cérebro'}.</p>
          {reprovado && <p className="ar-ck-vazio">Último pacote reprovado nos testes fixos: {reprovado.testes?.motivos.join('; ')}</p>}
          {dono && !rascunho && !rodando && <button type="button" className="ar-ck-botao" disabled={ocupado} onClick={() => agir(() => cerebroApi.gerarPacote02())} data-gerar-pacote02>Gerar pacote de diretrizes</button>}
          {dono && ativo && !rodando && <button type="button" className="ar-ck-botao" disabled={ocupado} onClick={() => agir(() => cerebroApi.reverterPacote02())} data-reverter-pacote02>Reverter o pacote ativo</button>}
          {rascunho && !rodando && (
            <div className="ar-ck-ensino-resultado" data-pacote02-rascunho>
              <p><b>Pacote v{rascunho.versao} · testes fixos ok</b><small>{rascunho.criterio}</small></p>
              <ol className="ar-ck-diretrizes">{rascunho.itens.map((t, i) => <li key={i}>{t}</li>)}</ol>
              {dono && (
                <div className="ar-ck-grupo">
                  <label>Dias <input type="number" min={7} max={60} value={dias} onChange={e => setDias(Number(e.target.value) || 14)} /></label>
                  <button type="button" className="ar-ck-botao" disabled={ocupado} onClick={() => agir(() => cerebroApi.iniciarExperimento02({ pacoteId: rascunho.id, dias }))} data-iniciar-experimento02>Iniciar experimento antes × depois</button>
                </div>
              )}
            </div>
          )}
          {rodando && (
            <div className="ar-ck-ensino-resultado" data-experimento02>
              <p><b>Experimento rodando</b><small>{rodando.hipotese} · até {new Date(rodando.fimPrevisto).toLocaleDateString('pt-BR')}</small></p>
              {rodando.resultado && <p className="ar-ck-vazio">Leads orgânicos do Instagram por dia: antes {rodando.resultado.antes.porDia ?? '—'} × depois {rodando.resultado.depois.porDia ?? '—'} ({rodando.resultado.depois.dias} dias) · {NOME_VEREDITO[rodando.resultado.veredito] ?? rodando.resultado.veredito}{rodando.resultado.veredito === 'INCONCLUSIVO' ? ` — precisa de ${rodando.resultado.minimos.dias} dias e ${rodando.resultado.minimos.leads} leads` : ''}</p>}
              {dono && (
                <span className="ar-ck-ficha-acoes">
                  <button type="button" disabled={ocupado} onClick={() => agir(() => cerebroApi.concluirExperimento02(rodando.id, 'DISTRIBUIR'))} data-aprovar data-distribuir02>Distribuir</button>
                  <button type="button" disabled={ocupado} onClick={() => agir(() => cerebroApi.concluirExperimento02(rodando.id, 'REVERTER'))} data-reverter02>Reverter</button>
                </span>
              )}
            </div>
          )}
          {n.pacotes.length > 0 && (
            <details className="ar-ck-historico">
              <summary>Histórico dos pacotes ({n.pacotes.length})</summary>
              <ul>{n.pacotes.map(p => <li key={p.id}><b>v{p.versao} · {NOME_PACOTE[p.estado] ?? p.estado}</b><small>{p.historico.map(h => h.estado.toLowerCase().replace(/_/g, ' ')).join(' → ')}</small></li>)}</ul>
            </details>
          )}
        </>
      )}
    </section>
  )
}

const LEITURA_PASSO: Record<string, string> = { FRACO: 'abaixo da média', FORTE: 'acima da média', NA_MEDIA: 'na média', POUCO_VOLUME: 'pouco volume' }
/**
 * Núcleo 04 · Operações & Experiência (Fase 7): o resgate de perdidos manda mensagens a clientes reais, então o
 * Cérebro só diagnostica e propõe; o João aplica a mudança na Reativação e marca "aplicada"; o antes × depois mede.
 */
function Nucleo04() {
  const papel = useSyncExternalStore(semAssinatura, lerPapel, () => null)
  const [n, setN] = useState<Nucleo04Cerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [oQueMudou, setOQueMudou] = useState('')
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    if (papel !== 'DONO' && papel !== 'SUPERVISOR') return
    let vivo = true
    cerebroApi.nucleo04().then(r => { if (vivo) setN(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [papel, versao])
  if (papel !== 'DONO' && papel !== 'SUPERVISOR') return null
  const dono = papel === 'DONO'
  async function agir(f: () => Promise<unknown>) {
    setOcupado(true); setErro(null)
    try { await f(); setVersao(v => v + 1); setOQueMudou('') } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível agora') } finally { setOcupado(false) }
  }
  const rascunho = n?.pacotes.find(p => p.estado === 'RASCUNHO')
  const reprovado = n?.pacotes[0]?.estado === 'REPROVADO' ? n.pacotes[0] : null
  const rodando = n?.experimentos.find(e => e.estado === 'RODANDO')
  return (
    <section aria-label="Núcleo 04 Operações e Experiência" data-nucleo04>
      <h3>Núcleo 04 · Operações &amp; Experiência <small>o Cérebro diagnostica e propõe; mudar o que o resgate manda é sempre você, no Follow do WhatsApp</small></h3>
      {n === null ? <p className="ar-ck-vazio">{falhou ? 'Não foi possível ler o núcleo agora.' : 'Lendo…'}</p> : (
        <>
          {erro && <p className="ar-ck-vazio" role="status">{erro}</p>}
          <ul className="ar-ck-memoria" aria-label="Fichas dos agentes do núcleo 04">
            {n.agentes.map(a => (
              <li key={a.chave} data-agente={a.chave}>
                <i aria-hidden />
                <details>
                  <summary><b>{a.nome}</b><small>{a.tipo === 'EXECUTOR' ? 'Executor' : 'Analista'} · {a.departamento} · autonomia {a.autonomia} · ficha v{a.versao}</small></summary>
                  <p className="ar-ck-ficha-texto">{`Objetivo: ${a.ficha.objetivo}\nIndicadores: ${a.ficha.indicadores.join('; ')}\nLimites: ${a.ficha.limites.join('; ')}${a.ficha.notaAutonomia ? `\n${a.ficha.notaAutonomia}` : ''}`}</p>
                </details>
              </li>
            ))}
          </ul>
          <h4>Resgate por passo · últimos 90 dias · média {n.diagnostico.media}% de {n.diagnostico.total} envios</h4>
          {n.diagnostico.passos.length === 0 ? <p className="ar-ck-vazio">O resgate ainda não mandou mensagens nos últimos 90 dias.</p> : (
            <ul className="ar-ck-memoria" aria-label="Diagnóstico por passo do resgate">
              {n.diagnostico.passos.map(p => (
                <li key={p.passo} data-leitura={p.leitura} data-dourado={p.leitura === 'FORTE' || undefined}>
                  <i aria-hidden />
                  <span><b>Passo {p.passo} · {p.taxa}% responderam ou voltaram</b><small>{LEITURA_PASSO[p.leitura]} · {p.recuperou} de {p.enviados}{p.texto ? ` · “${p.texto.slice(0, 90)}${p.texto.length > 90 ? '…' : ''}”` : ''}</small></span>
                </li>
              ))}
            </ul>
          )}
          <p className="ar-ck-vazio">Conhecimento aprovado do núcleo 04 ({n.embasamento.length}): {n.embasamento.length ? n.embasamento.map(e => `“${e.enunciado}”`).join(' · ') : 'nenhum — ensine no "Ensinar o ARIES" (resgate, pós-venda, entrega, atendimento)'}</p>
          {reprovado && <p className="ar-ck-vazio">Última proposta reprovada nos testes fixos: {reprovado.testes?.motivos.join('; ')}</p>}
          {dono && !rascunho && !rodando && <button type="button" className="ar-ck-botao" disabled={ocupado} onClick={() => agir(() => cerebroApi.gerarProposta04())} data-gerar-proposta04>Gerar proposta</button>}
          {rascunho && !rodando && (
            <div className="ar-ck-ensino-resultado" data-proposta04>
              <p><b>Proposta v{rascunho.versao} · testes fixos ok</b><small>{rascunho.criterio}</small></p>
              <p className="ar-ck-vazio">Faça a mudança você mesmo em WhatsApp → Follow → “Resgate de perdido” e depois marque aqui o que mudou. O Cérebro não altera as mensagens.</p>
              {dono && (
                <div className="ar-ck-grupo">
                  <label>O que você mudou <input type="text" maxLength={400} value={oQueMudou} onChange={e => setOQueMudou(e.target.value)} placeholder="Ex.: reescrevi o passo 2" data-o-que-mudou /></label>
                  <button type="button" className="ar-ck-botao" disabled={ocupado || oQueMudou.trim().length < 5} onClick={() => agir(() => cerebroApi.marcarAplicada04(rascunho.id, { oQueMudou, dias: 30 }))} data-marcar-aplicada04>Marquei: mudança aplicada</button>
                </div>
              )}
            </div>
          )}
          {rodando && (
            <div className="ar-ck-ensino-resultado" data-medicao04>
              <p><b>Medindo a mudança</b><small>{rodando.hipotese} · até {new Date(rodando.fimPrevisto).toLocaleDateString('pt-BR')}</small></p>
              {rodando.resultado && <p className="ar-ck-vazio">Recuperação do resgate: antes {rodando.resultado.antes.taxa ?? '—'}% ({rodando.resultado.antes.envios} envios) × depois {rodando.resultado.depois.taxa ?? '—'}% ({rodando.resultado.depois.envios} envios) · {NOME_VEREDITO[rodando.resultado.veredito] ?? rodando.resultado.veredito}{rodando.resultado.veredito === 'INCONCLUSIVO' ? ` — precisa de ${rodando.resultado.minimos.dias} dias e ${rodando.resultado.minimos.envios} envios de cada lado` : ''}</p>}
              {dono && (
                <span className="ar-ck-ficha-acoes">
                  <button type="button" disabled={ocupado} onClick={() => agir(() => cerebroApi.concluir04(rodando.id, 'MANTER'))} data-aprovar data-manter04>Manter</button>
                  <button type="button" disabled={ocupado} onClick={() => agir(() => cerebroApi.concluir04(rodando.id, 'DESFAZER'))} data-desfazer04>Desfazer</button>
                </span>
              )}
            </div>
          )}
          {n.pacotes.length > 0 && (
            <details className="ar-ck-historico">
              <summary>Histórico das propostas ({n.pacotes.length})</summary>
              <ul>{n.pacotes.map(p => <li key={p.id}><b>v{p.versao} · {NOME_PACOTE[p.estado] ?? p.estado}</b><small>{p.historico.map(h => h.estado.toLowerCase().replace(/_/g, ' ')).join(' → ')}</small></li>)}</ul>
            </details>
          )}
        </>
      )}
    </section>
  )
}

const LEITURA_DETECTOR: Record<string, string> = { RUIDOSO: 'ruidoso (muito alarme fraco)', VALIOSO: 'valioso', NORMAL: 'normal', POUCO_VOLUME: 'pouco volume' }
/**
 * Núcleo 05 · Gestão & Performance (Fase 7): qualidade das recomendações por detector; calibragem dos ruidosos
 * (volume mínimo × 1,5) aplicada só pelo dono, com histórico de parâmetro, antes × depois e reversão exata.
 */
function Nucleo05() {
  const papel = useSyncExternalStore(semAssinatura, lerPapel, () => null)
  const [n, setN] = useState<Nucleo05Cerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    if (papel !== 'DONO' && papel !== 'SUPERVISOR') return
    let vivo = true
    cerebroApi.nucleo05().then(r => { if (vivo) setN(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [papel, versao])
  if (papel !== 'DONO' && papel !== 'SUPERVISOR') return null
  const dono = papel === 'DONO'
  async function agir(f: () => Promise<unknown>) {
    setOcupado(true); setErro(null)
    try { await f(); setVersao(v => v + 1) } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível agora') } finally { setOcupado(false) }
  }
  const rascunho = n?.pacotes.find(p => p.estado === 'RASCUNHO')
  const reprovado = n?.pacotes[0]?.estado === 'REPROVADO' ? n.pacotes[0] : null
  const rodando = n?.experimentos.find(e => e.estado === 'RODANDO')
  const taxa = (v: number | null) => (v === null ? '—' : `${v}%`)
  return (
    <section aria-label="Núcleo 05 Gestão e Performance" data-nucleo05>
      <h3>Núcleo 05 · Gestão &amp; Performance <small>qualidade das recomendações por detector · calibrar só com a sua decisão, com histórico e volta exata</small></h3>
      {n === null ? <p className="ar-ck-vazio">{falhou ? 'Não foi possível ler o núcleo agora.' : 'Lendo…'}</p> : (
        <>
          {erro && <p className="ar-ck-vazio" role="status">{erro}</p>}
          <ul className="ar-ck-memoria" aria-label="Fichas dos agentes do núcleo 05">
            {n.agentes.map(a => (
              <li key={a.chave} data-agente={a.chave}>
                <i aria-hidden />
                <details>
                  <summary><b>{a.nome}</b><small>{a.tipo === 'EXECUTOR' ? 'Executor' : 'Analista'} · {a.departamento} · autonomia {a.autonomia} · ficha v{a.versao}</small></summary>
                  <p className="ar-ck-ficha-texto">{`Objetivo: ${a.ficha.objetivo}\nIndicadores: ${a.ficha.indicadores.join('; ')}\nLimites: ${a.ficha.limites.join('; ')}${a.ficha.notaAutonomia ? `\n${a.ficha.notaAutonomia}` : ''}`}</p>
                </details>
              </li>
            ))}
          </ul>
          <h4>Recomendações por detector · últimos 90 dias</h4>
          {n.qualidade.length === 0 ? <p className="ar-ck-vazio">Nenhuma recomendação nos últimos 90 dias.</p> : (
            <ul className="ar-ck-memoria" aria-label="Qualidade por detector">
              {n.qualidade.map(q => (
                <li key={q.chave} data-leitura={q.leitura} data-dourado={q.leitura === 'VALIOSO' || undefined}>
                  <i aria-hidden />
                  <span><b>{q.nome} · {taxa(q.aproveitamento)} aproveitadas</b><small>{LEITURA_DETECTOR[q.leitura]} · {q.geradas} geradas · {q.descartadas} descartadas · {q.naoPertinentes} não pertinentes · exige {q.volumeMinimo ?? '—'} casos{q.ajusteMensalPendente ? ' · ajuste mensal pendente' : ''}</small></span>
                </li>
              ))}
            </ul>
          )}
          {n.efeitoAjustesMensais.length > 0 && (
            <>
              <h4>Efeito dos ajustes mensais que você aprovou</h4>
              <ul className="ar-ck-memoria" aria-label="Efeito dos ajustes mensais">
                {n.efeitoAjustesMensais.map(a => <li key={`${a.chave}-${a.mes}`}><i aria-hidden /><span><b>{a.nome} · {String(a.de)} → {String(a.para)} casos ({a.mes})</b><small>aproveitamento antes {taxa(a.resultado.antes.taxa)} × depois {taxa(a.resultado.depois.taxa)} · {NOME_VEREDITO[a.resultado.veredito] ?? a.resultado.veredito}</small></span></li>)}
              </ul>
            </>
          )}
          {reprovado && <p className="ar-ck-vazio">Última calibragem reprovada nos testes fixos: {reprovado.testes?.motivos.join('; ')}</p>}
          {dono && !rascunho && !rodando && <button type="button" className="ar-ck-botao" disabled={ocupado} onClick={() => agir(() => cerebroApi.gerarCalibragem05())} data-gerar-calibragem05>Gerar calibragem</button>}
          {rascunho && !rodando && (
            <div className="ar-ck-ensino-resultado" data-calibragem05>
              <p><b>Calibragem v{rascunho.versao} · testes fixos ok</b><small>{rascunho.criterio}</small></p>
              <ol className="ar-ck-diretrizes">{rascunho.itens.map(i => <li key={i.chave}>{i.nome}: exigir {i.volumeNovo} casos (hoje {i.volumeAtual}) — {i.motivo}</li>)}</ol>
              {(rascunho.testes?.foraDoLimite ?? 0) > 0 && <p className="ar-ck-vazio">Mais {rascunho.testes!.foraDoLimite} detector(es) ruidoso(s) ficam para a próxima (até 3 por vez).</p>}
              {dono && <button type="button" className="ar-ck-botao" disabled={ocupado} onClick={() => agir(() => cerebroApi.aplicarCalibragem05(rascunho.id, 30))} data-aplicar05>Aplicar e medir por 30 dias</button>}
            </div>
          )}
          {rodando && (
            <div className="ar-ck-ensino-resultado" data-medicao05>
              <p><b>Medindo a calibragem</b><small>{rodando.hipotese} · até {new Date(rodando.fimPrevisto).toLocaleDateString('pt-BR')}</small></p>
              {rodando.resultado && <p className="ar-ck-vazio">Aproveitamento: antes {taxa(rodando.resultado.antes.taxa)} ({rodando.resultado.antes.fechadas}) × depois {taxa(rodando.resultado.depois.taxa)} ({rodando.resultado.depois.fechadas}) · {NOME_VEREDITO[rodando.resultado.veredito] ?? rodando.resultado.veredito}{rodando.resultado.veredito === 'INCONCLUSIVO' ? ` — precisa de ${rodando.resultado.minimos.dias} dias e ${rodando.resultado.minimos.recomendacoes} recomendações tratadas de cada lado` : ''}</p>}
              {dono && (
                <span className="ar-ck-ficha-acoes">
                  <button type="button" disabled={ocupado} onClick={() => agir(() => cerebroApi.concluir05(rodando.id, 'MANTER'))} data-aprovar data-manter05>Manter</button>
                  <button type="button" disabled={ocupado} onClick={() => agir(() => cerebroApi.concluir05(rodando.id, 'REVERTER'))} data-reverter05>Reverter (volta exata)</button>
                </span>
              )}
            </div>
          )}
          {n.pacotes.length > 0 && (
            <details className="ar-ck-historico">
              <summary>Histórico das calibragens ({n.pacotes.length})</summary>
              <ul>{n.pacotes.map(p => <li key={p.id}><b>v{p.versao} · {NOME_PACOTE[p.estado] ?? p.estado}</b><small>{p.historico.map(h => h.estado.toLowerCase().replace(/_/g, ' ')).join(' → ')}</small></li>)}</ul>
            </details>
          )}
        </>
      )}
    </section>
  )
}

/**
 * Núcleo 01 · Inteligência & Estratégia (Fase 7): diário de decisões (cada decisão vira hipótese com métrica e
 * revisão; antes × depois; manter ou rever) e as decisões vigentes como contexto da leitura executiva (liga/desliga).
 */
function Nucleo01() {
  const papel = useSyncExternalStore(semAssinatura, lerPapel, () => null)
  const [n, setN] = useState<Nucleo01Cerebro | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [escolha, setEscolha] = useState<Record<string, string>>({})
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    if (papel !== 'DONO' && papel !== 'SUPERVISOR') return
    let vivo = true
    cerebroApi.nucleo01().then(r => { if (vivo) setN(r) }).catch(() => { if (vivo) setFalhou(true) })
    return () => { vivo = false }
  }, [papel, versao])
  if (papel !== 'DONO' && papel !== 'SUPERVISOR') return null
  const dono = papel === 'DONO'
  async function agir(f: () => Promise<unknown>) {
    setOcupado(true); setErro(null)
    try { await f(); setVersao(v => v + 1) } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível agora') } finally { setOcupado(false) }
  }
  const abertos = n?.acompanhamentos.filter(a => a.estado === 'RODANDO') ?? []
  const fechados = n?.acompanhamentos.filter(a => a.estado !== 'RODANDO') ?? []
  return (
    <section aria-label="Núcleo 01 Inteligência e Estratégia" data-nucleo01>
      <h3>Núcleo 01 · Inteligência &amp; Estratégia <small>cada decisão vira hipótese com métrica e data de revisão · decisões vigentes na leitura executiva só se você ligar</small></h3>
      {n === null ? <p className="ar-ck-vazio">{falhou ? 'Não foi possível ler o núcleo agora.' : 'Lendo…'}</p> : (
        <>
          {erro && <p className="ar-ck-vazio" role="status">{erro}</p>}
          <ul className="ar-ck-memoria" aria-label="Fichas dos agentes do núcleo 01">
            {n.agentes.map(a => (
              <li key={a.chave} data-agente={a.chave}>
                <i aria-hidden />
                <details>
                  <summary><b>{a.nome}</b><small>{a.tipo === 'EXECUTOR' ? 'Executor' : 'Analista'} · {a.departamento} · autonomia {a.autonomia} · ficha v{a.versao}</small></summary>
                  <p className="ar-ck-ficha-texto">{`Objetivo: ${a.ficha.objetivo}\nIndicadores: ${a.ficha.indicadores.join('; ')}\nLimites: ${a.ficha.limites.join('; ')}${a.ficha.notaAutonomia ? `\n${a.ficha.notaAutonomia}` : ''}`}</p>
                </details>
              </li>
            ))}
          </ul>
          <h4>Diário de decisões</h4>
          {n.decisoes.length === 0 ? <p className="ar-ck-vazio">Nenhuma decisão aprovada ainda — ensine no &quot;Ensinar o ARIES&quot; escolhendo o tipo Decisão.</p> : (
            <ul className="ar-ck-memoria" aria-label="Decisões aprovadas">
              {n.decisoes.map(d => (
                <li key={d.id} data-decisao={d.id} data-dourado={d.acompanhada || undefined}>
                  <i aria-hidden />
                  <span><b>{d.enunciado}</b><small>{d.tipo === 'DECISAO' ? 'Decisão' : 'Estratégia'}{d.aprovadoEm ? ` · desde ${new Date(d.aprovadoEm).toLocaleDateString('pt-BR')}` : ''}{d.acompanhada ? ' · acompanhada' : ''}</small></span>
                  {dono && !d.acompanhada && (
                    <span className="ar-ck-ficha-acoes">
                      <select aria-label="Métrica para acompanhar" value={escolha[d.id] ?? ''} onChange={e => setEscolha(x => ({ ...x, [d.id]: e.target.value }))} data-metrica>
                        <option value="">Métrica…</option>
                        {n.metricas.map(m => <option key={m.chave} value={m.chave}>{m.nome}</option>)}
                      </select>
                      <button type="button" disabled={ocupado || !escolha[d.id]} onClick={() => agir(() => cerebroApi.acompanharDecisao01(d.id, { metrica: escolha[d.id], diasRevisao: 60 }))} data-acompanhar>Acompanhar 60 dias</button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {abertos.map(a => (
            <div key={a.id} className="ar-ck-ensino-resultado" data-acompanhamento01>
              <p><b>{a.enunciado}</b><small>{a.resultado?.nome ?? a.metrica} · revisão em {new Date(a.revisao).toLocaleDateString('pt-BR')}{a.vencida ? ' · revisão vencida' : ''}</small></p>
              {a.resultado && <p className="ar-ck-vazio">Antes {a.resultado.antes ?? '—'} × depois {a.resultado.depois ?? '—'} ({a.resultado.dias} dias) · {NOME_VEREDITO[a.resultado.veredito] ?? a.resultado.veredito}{a.resultado.veredito === 'INCONCLUSIVO' ? ` — precisa de ${a.resultado.minimoDias} dias e dos dois valores` : ''}</p>}
              {dono && (
                <span className="ar-ck-ficha-acoes">
                  <button type="button" disabled={ocupado} onClick={() => agir(() => cerebroApi.reverDecisao01(a.id, 'MANTER', ''))} data-aprovar data-manter01>Manter a decisão</button>
                  <button type="button" disabled={ocupado} onClick={() => agir(() => cerebroApi.reverDecisao01(a.id, 'REVER', ''))} data-rever01>Rever a decisão</button>
                </span>
              )}
            </div>
          ))}
          {fechados.length > 0 && (
            <details className="ar-ck-historico">
              <summary>Decisões revistas ({fechados.length})</summary>
              <ul>{fechados.map(a => <li key={a.id}><b>{a.enunciado} · {a.decisao === 'MANTER' ? 'mantida' : 'em revisão'}</b><small>{a.resultado ? `${a.resultado.nome}: antes ${a.resultado.antes ?? '—'} × depois ${a.resultado.depois ?? '—'} · ${NOME_VEREDITO[a.resultado.veredito] ?? a.resultado.veredito}` : ''}</small></li>)}</ul>
            </details>
          )}
          <h4>Decisões na leitura executiva da Inteligência</h4>
          <p className="ar-ck-vazio">{n.leituraExecutiva.ligada ? `Ligado (v${n.leituraExecutiva.versao}): ${n.leituraExecutiva.itens.map(t => `“${t}”`).join(' · ')}` : `Desligado. Entrariam ${n.leituraExecutiva.candidatas.length}: ${n.leituraExecutiva.candidatas.map(t => `“${t}”`).join(' · ') || 'nenhuma'} (decisões com números ficam de fora: a leitura só cita números dos fatos).`}</p>
          {!n.leituraExecutiva.ligada && !n.leituraExecutiva.testes.aprovado && <p className="ar-ck-vazio">Testes fixos: {n.leituraExecutiva.testes.motivos.join('; ')}</p>}
          {dono && (n.leituraExecutiva.ligada
            ? <button type="button" className="ar-ck-botao" disabled={ocupado} onClick={() => agir(() => cerebroApi.desligarLeitura01())} data-desligar01>Desligar da leitura executiva</button>
            : n.leituraExecutiva.testes.aprovado && <button type="button" className="ar-ck-botao" disabled={ocupado} onClick={() => agir(() => cerebroApi.ligarLeitura01())} data-ligar01>Ligar na leitura executiva</button>)}
        </>
      )}
    </section>
  )
}

/** Memória única no painel do centro: quantas afirmações em cada estado e as mais recentes, com tipo e confiança. */
function MemoriaUnica() {
  const [m, setM] = useState<MemoriaCerebro | null>(null)
  const [fila, setFila] = useState<AfirmacaoCerebro[]>([])
  const [falhou, setFalhou] = useState(false)
  const [decidindo, setDecidindo] = useState<string | null>(null)
  const [erroDecisao, setErroDecisao] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  useEffect(() => {
    let vivo = true
    cerebroApi.memoria({ limite: 6 }).then(r => { if (vivo) setM(r) }).catch(() => { if (vivo) setFalhou(true) })
    // Fila de aprovação (Fase 2): fichas de conhecimento externo aguardando o João. Para outros papéis vem sem podeAprovar.
    // Fase 6: as pesquisas do agente ("Investigada") entram na mesma fila.
    Promise.all([cerebroApi.memoria({ tipo: 'EXTERNO', estado: 'INVESTIGADA', limite: 30 }), cerebroApi.memoria({ tipo: 'EXTERNO', estado: 'RECEBIDA', limite: 30 })])
      .then(([inv, rec]) => { if (vivo) setFila([...inv.itens, ...rec.itens].filter(a => a.podeAprovar)) }).catch(() => undefined)
    return () => { vivo = false }
  }, [versao])
  async function decidir(a: AfirmacaoCerebro, decisao: 'APROVAR' | 'REJEITAR') {
    setDecidindo(a.id); setErroDecisao(null)
    try { await cerebroApi.decidir(a.id, decisao); setVersao(v => v + 1) }
    catch (x) { setErroDecisao(x instanceof Error ? x.message : 'Não foi possível registrar a decisão') }
    finally { setDecidindo(null) }
  }
  return (
    <section aria-label="Memória única" data-memoria-unica>
      <h3>Memória única <small>tudo o que o Cérebro sabe, com tipo, estado e confiança · branco aguarda aprovação, dourado é aprovado</small></h3>
      {m === null
        ? <p className="ar-ck-vazio">{falhou ? 'Não foi possível ler a memória agora.' : 'Lendo…'}</p>
        : m.total === 0
          ? <p className="ar-ck-vazio">Nada na memória ainda para o seu papel.</p>
          : (
            <>
              <ul className="ar-ck-estados" aria-label="Afirmações por estado">
                {ORDEM_ESTADOS.filter(e => m.porEstado[e]).map(e => (
                  <li key={e} data-dourado={DOURADOS.includes(e) || undefined}><b>{m.porEstado[e]}</b><span>{m.nomesEstado[e] ?? e}</span></li>
                ))}
              </ul>
              <p className="ar-ck-vazio">{m.total} {m.total === 1 ? 'afirmação' : 'afirmações'} · {Object.entries(m.porFonte).map(([f, n]) => `${f}: ${n}`).join(' · ')}</p>
              <ul className="ar-ck-memoria">
                {m.itens.map(a => (
                  <li key={a.id} data-dourado={DOURADOS.includes(a.estado) || undefined}>
                    <i aria-hidden />
                    <span><b>{a.enunciado}</b><small>{a.tipoNome} · {a.estadoNome} · {rotuloConfianca(a.confianca)}{a.confiancaMotivo ? ` (${a.confiancaMotivo})` : ''} · {a.fonteNome} · v{a.versao}</small></span>
                  </li>
                ))}
              </ul>
            </>
          )}
      {fila.length > 0 && (
        <div className="ar-ck-fila-aprovacao" data-fila-aprovacao>
          <h4>Aguardando sua aprovação · {fila.length} {fila.length === 1 ? 'ficha' : 'fichas'} de conhecimento externo e pesquisa</h4>
          <p className="ar-ck-vazio">Redigidas pelo Claude a partir do conhecimento geral sobre cada obra, sem conferência página a página. Aprovar torna a ficha dourada (verdade aprovada, ainda sem teste na loja); rejeitar arquiva com histórico.</p>
          {erroDecisao && <p className="ar-ck-vazio" role="status">{erroDecisao}</p>}
          <ul>
            {fila.map(a => (
              <li key={a.id} data-ficha={a.origemId}>
                <details>
                  <summary><b>{a.enunciado}</b><small>{a.fonteNome} · {rotuloConfianca(a.confianca)}</small></summary>
                  {a.explicacao && <p className="ar-ck-ficha-texto">{a.explicacao}</p>}
                </details>
                <span className="ar-ck-ficha-acoes">
                  <button type="button" onClick={() => decidir(a, 'APROVAR')} disabled={decidindo !== null} data-aprovar>Aprovar</button>
                  <button type="button" onClick={() => decidir(a, 'REJEITAR')} disabled={decidindo !== null} data-rejeitar>Rejeitar</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/** Busca citada: cada resultado mostra a fonte e a data; sem cobertura, "não sei". */
export function BuscaCerebro() {
  const [q, setQ] = useState('')
  const [estado, setEstado] = useState<{ termo: string; itens: ResultadoCentral[]; afirmacoes: AfirmacaoCerebro[] } | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const caixa = useRef<HTMLDivElement>(null)
  // Os resultados flutuam por cima da órbita: clicar fora ou Esc fecha, e a órbita volta a responder.
  const aberto = !!estado || !!erro
  useEffect(() => {
    if (!aberto) return
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) { setEstado(null); setErro(null) } }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { setEstado(null); setErro(null) } }
    document.addEventListener('pointerdown', fora); document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', tecla) }
  }, [aberto])
  async function buscar(e: React.FormEvent) {
    e.preventDefault()
    const termo = q.trim()
    if (termo.length < 2) return
    setCarregando(true); setErro(null)
    try {
      // Memória única (o que o Cérebro sabe, com tipo e confiança) + Central (os registros, com a fonte).
      const [central, memoria] = await Promise.allSettled([centralApi.buscar(termo, { mascarar: true }), cerebroApi.memoria({ q: termo, limite: 3 })])
      if (central.status === 'rejected' && memoria.status === 'rejected') throw central.reason
      setEstado({
        termo,
        itens: central.status === 'fulfilled' ? central.value.grupos.flatMap(g => g.itens).slice(0, 5) : [],
        afirmacoes: memoria.status === 'fulfilled' ? memoria.value.itens.filter(a => a.estado !== 'ARQUIVADA').slice(0, 3) : [],
      })
    } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível buscar agora') }
    finally { setCarregando(false) }
  }
  return (
    <div className="ar-ck-busca" data-busca-cerebro ref={caixa}>
      <form onSubmit={buscar} role="search">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar no Segundo Cérebro" aria-label="Buscar no Segundo Cérebro" maxLength={120} />
        <button type="submit" disabled={carregando || q.trim().length < 2}>{carregando ? 'Buscando…' : 'Buscar'}</button>
      </form>
      {erro && <p className="ar-ck-busca-vazio" role="status">{erro}</p>}
      {estado && !erro && (estado.itens.length === 0 && estado.afirmacoes.length === 0
        ? <p className="ar-ck-busca-vazio" role="status" data-nao-sei>Não sei: nada sobre “{estado.termo}” no que você pode ver. <Link href={`/pro-labore/aba/central-conhecimento?q=${encodeURIComponent(estado.termo)}`}>Abrir a Central</Link></p>
        : (
          <ul className="ar-ck-busca-lista" role="status">
            {estado.afirmacoes.map(a => (
              <li key={a.id} data-afirmacao data-estado-afirmacao={a.estado}>
                <span className="ar-ck-afirmacao"><b>{a.enunciado}</b>{a.explicacao && <span>{a.explicacao}</span>}</span>
                <small>{a.tipoNome} · {a.estadoNome} · {rotuloConfianca(a.confianca)} · Fonte: {a.fonteNome}</small>
              </li>
            ))}
            {estado.itens.map(i => (
              <li key={i.id}>
                <Link href={i.link}><b>{i.titulo}</b>{i.resumo && <span>{i.resumo}</span>}</Link>
                <small>Fonte: {i.fonteNome}{i.data ? ` · ${new Date(i.data).toLocaleDateString('pt-BR')}` : ''}{i.fonteAtrasada ? ' · pode estar desatualizada' : ''}</small>
              </li>
            ))}
          </ul>
        ))}
    </div>
  )
}

export interface AreaChecagem { chave: string; nome: string; cor: string; telas: number; pendentes: number }

interface ItemChecagem { chave: string; nome: string; detalhe: string; estado: EstadoChecagem; cor?: string }

/**
 * Painel do centro (clique na esfera, 23/12 — funções dos 3 reels reunidas):
 * 1. Checagem viva um a um: áreas em órbita pelo selo de fonte única e fontes
 *    da Central de Conhecimento pela saúde real (centralApi.saude), com
 *    estado final honesto. Sem dado = "não conferido", nunca verde falso.
 * 2. Memória compartilhada: aprendizados da Central Ultron com fonte, papel
 *    e aprovação — branco aguardando, dourado só aprovado (aprovar aqui
 *    quando a pessoa pode). Certo/errado: respostas erradas e perguntas sem
 *    resposta da saúde da Central, declaradas.
 * 3. Captura rápida: vira nota branca com fonte/data e relações candidatas
 *    da busca citada; relação/melhoria dourada só com prova/aprovação.
 * 4. Estatísticas de fonte única: números do topo da Central, com detalhe;
 *    divergência aparece marcada, nunca somada por cima.
 * Departamentos/agentes novos NÃO nascem aqui: entram um a um depois, por
 * ordem do João — o painel só mostra o que já existe.
 */
/** Centro só com o cérebro: as ferramentas (checagem, núcleos, pesquisa, metodologia…) ficam recolhidas, nada some. */
function Recolher({ ativo, children }: { ativo: boolean; children: React.ReactNode }) {
  if (!ativo) return <>{children}</>
  return (
    <details className="ar-ck-ferramentas" data-ferramentas>
      <summary><b>Ferramentas do cérebro</b><span>metodologia e ramificações, núcleos de agente, pesquisa, experiências, checagem, memória compartilhada, captura e estatísticas</span></summary>
      {children}
    </details>
  )
}

export function PainelCentro({ areas, aoAbrirRamos, aoFechar, soCerebro = false, rolar = true }: {
  areas: AreaChecagem[]
  /** Sem ele (centro só com o cérebro), o botão das ramificações das abas não aparece. */
  aoAbrirRamos?: () => void
  aoFechar: () => void
  /** Centro só com o cérebro (João, 25/12): o conhecimento primeiro; as ferramentas ficam recolhidas. */
  soCerebro?: boolean
  /** Rola até o painel ao abrir (no clique); aberto junto com a tela, não rola. */
  rolar?: boolean
}) {
  const [saude, setSaude] = useState<SaudeCentral | null>(null)
  const [topo, setTopo] = useState<TopoCentral | null>(null)
  const [aprendizados, setAprendizados] = useState<CentralUltronAprendizado[] | null>(null)
  const [erros, setErros] = useState<string[]>([])
  const [captura, setCaptura] = useState('')
  const [capturada, setCapturada] = useState<{ texto: string; em: string; relacoes: ResultadoCentral[] } | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erroCaptura, setErroCaptura] = useState<string | null>(null)
  const [versaoMemoria, setVersaoMemoria] = useState(0)
  // O painel abre abaixo da órbita: rola até ele para o clique no centro ter efeito visível.
  const raiz = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!rolar) return
    const parado = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    raiz.current?.scrollIntoView({ behavior: parado ? 'auto' : 'smooth', block: 'start' })
  }, [rolar])

  useEffect(() => {
    let vivo = true
    const falhas: string[] = []
    Promise.allSettled([centralApi.saude(), centralApi.topo(), proLaboreApi.centralUltron.painel()]).then(([a, b, c]) => {
      if (!vivo) return
      if (a.status === 'fulfilled') setSaude(a.value); else falhas.push('saúde das fontes')
      if (b.status === 'fulfilled') setTopo(b.value); else falhas.push('estatísticas da Central')
      if (c.status === 'fulfilled') setAprendizados(c.value.aprendizados); else falhas.push('memória compartilhada')
      setErros(falhas)
    })
    return () => { vivo = false }
  }, [])

  const itens: ItemChecagem[] = [
    ...areas.map((a): ItemChecagem => ({
      chave: `area-${a.chave}`, nome: a.nome, cor: a.cor, estado: estadoDaArea(a.pendentes),
      detalhe: `${a.telas} ${a.telas === 1 ? 'tela' : 'telas'} · ${a.pendentes > 0 ? `${a.pendentes} ${a.pendentes === 1 ? 'pendência' : 'pendências'} (selo do menu)` : 'sem pendência no selo do menu'}`,
    })),
    ...(saude ? saude.fontes.map((f): ItemChecagem => ({
      chave: `fonte-${f.chave}`, nome: f.nome, estado: estadoDaFonte(f.situacao),
      detalhe: `fonte da Central${f.ultimaAtualizacaoEm ? ` · atualizada ${new Date(f.ultimaAtualizacaoEm).toLocaleString('pt-BR')}` : ' · sem atualização registrada'}${f.pendentes > 0 ? ` · ${f.pendentes} pendentes` : ''}`,
    })) : erros.includes('saúde das fontes')
      ? [{ chave: 'fontes-erro', nome: 'Fontes da Central', estado: 'nao-conferido' as EstadoChecagem, detalhe: 'não foi possível conferir agora' }]
      : [{ chave: 'fontes-carregando', nome: 'Fontes da Central', estado: 'nao-conferido' as EstadoChecagem, detalhe: 'conferindo…' }]),
  ]
  const resumo = resumirChecagem(itens.map(i => i.estado))
  // Checagem um a um (reel 1): revela em sequência; com "reduzir movimento", tudo de uma vez. O passo é
  // derivado (recomeça quando a lista muda) e só o intervalo muda o estado — sem setState síncrono no efeito.
  const chaveChecagem = `${itens.length}|${saude !== null}`
  const [passo, setPasso] = useState<{ chave: string; n: number }>({ chave: '', n: 0 })
  const reduzirMov = useSyncExternalStore(semAssinatura, () => window.matchMedia('(prefers-reduced-motion: reduce)').matches, () => false)
  useEffect(() => {
    if (reduzirMov) return
    const t = setInterval(() => setPasso(p => {
      const n = p.chave === chaveChecagem ? p.n : 0
      if (n >= itens.length) { clearInterval(t); return p.chave === chaveChecagem ? p : { chave: chaveChecagem, n } }
      return { chave: chaveChecagem, n: n + 1 }
    }), 170)
    return () => clearInterval(t)
  }, [chaveChecagem, reduzirMov, itens.length])
  const revelados = reduzirMov ? itens.length : passo.chave === chaveChecagem ? passo.n : 0
  const checagemPronta = revelados >= itens.length && (saude !== null || erros.includes('saúde das fontes'))


  async function capturar(e: React.FormEvent) {
    e.preventDefault()
    const texto = captura.trim()
    if (texto.length < 3 || salvando) return
    setSalvando(true); setErroCaptura(null)
    try {
      const nota = await proLaboreApi.notas.criar({ titulo: texto.slice(0, 80), conteudo: texto, categoria: 'IDEIA' })
      let relacoes: ResultadoCentral[] = []
      try {
        const busca = await centralApi.buscar(texto.split(/\s+/).slice(0, 6).join(' '), { mascarar: true })
        relacoes = busca.grupos.flatMap(g => g.itens).filter(i => !i.link.includes(nota.id)).slice(0, 4)
      } catch { /* relação candidata é apoio; a captura já está salva */ }
      setCapturada({ texto, em: nota.criadoEm, relacoes })
      setCaptura('')
    } catch (x) {
      setErroCaptura(x instanceof Error ? x.message : 'Não foi possível guardar agora')
    } finally { setSalvando(false) }
  }

  async function aprovar(id: string) {
    try {
      const atualizado = await proLaboreApi.centralUltron.aprovarAprendizado(id)
      setAprendizados(lista => lista?.map(a => a.id === id ? atualizado : a) ?? lista)
    } catch { /* sem aprovação silenciosa: o item continua branco */ }
  }

  const dataCurta = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')
  return (
    <div className="ar-ck-painel-centro" data-painel-centro ref={raiz} role="region" aria-label="Segundo Cérebro: checagem, memória e captura">
      <header>
        <b>{soCerebro ? 'Cérebro' : 'Segundo Cérebro'}</b>
        <span>{soCerebro ? 'todo o conhecimento da operação · ensinar · aprovar' : 'checagem viva · memória compartilhada · captura'}</span>
        {aoAbrirRamos && <button type="button" onClick={aoAbrirRamos}>Ramificações do Cérebro</button>}
        <button type="button" onClick={aoFechar} aria-label="Fechar painel do centro">Fechar</button>
      </header>

      {soCerebro && <RelatorioDoUltron />}
      {soCerebro && <SistemasNervosos />}
      {soCerebro && <RelatorioAgentes aoMudar={() => setVersaoMemoria(v => v + 1)} />}
      {soCerebro && <MetasDoCerebro />}
      {soCerebro && <QuestionamentosDoCerebro />}
      {soCerebro && <ConhecimentoTodo aoDecidir={() => setVersaoMemoria(v => v + 1)} />}
      {soCerebro && <EnsinarAries aoMudar={() => setVersaoMemoria(v => v + 1)} />}

      <Recolher ativo={soCerebro}>
      <section aria-label="Checagem do sistema">
        <h3>Checagem do sistema <small>áreas pelo selo do menu · fontes pela saúde da Central</small></h3>
        <ul className="ar-ck-checagem">
          {itens.slice(0, revelados).map(i => (
            <li key={i.chave} data-estado={i.estado}>
              <i aria-hidden style={i.cor ? { background: i.cor } : undefined} />
              <b>{i.nome}</b><span>{i.detalhe}</span>
              <em>{ROTULO_ESTADO[i.estado]}</em>
            </li>
          ))}
        </ul>
        <p className="ar-ck-checagem-final" role="status">
          {checagemPronta ? resumo.frase : `Conferindo um a um… ${Math.min(revelados, itens.length)} de ${itens.length}`}
          {saude && saude.divergencias.length > 0 && <> · <b>{saude.divergencias.length} divergência(s) marcada(s) na Central</b></>}
        </p>
      </section>

      {!soCerebro && <EnsinarAries aoMudar={() => setVersaoMemoria(v => v + 1)} />}

      <MemoriaUnica key={versaoMemoria} />

      <MetodologiaUse aoDecidir={() => setVersaoMemoria(v => v + 1)} />

      <PesquisaPermanente aoPesquisar={() => setVersaoMemoria(v => v + 1)} />

      <Experiencias />

      <NucleoPiloto />

      <Nucleo02 />

      <Nucleo04 />

      <Nucleo05 />

      <Nucleo01 />

      <section aria-label="Memória compartilhada">
        <h3>Memória compartilhada <small>branco aguarda aprovação · dourado é verdade aprovada</small></h3>
        {aprendizados === null
          ? <p className="ar-ck-vazio">{erros.includes('memória compartilhada') ? 'Não foi possível ler a memória agora.' : 'Lendo a memória…'}</p>
          : aprendizados.length === 0
            ? <p className="ar-ck-vazio">Nenhum aprendizado registrado ainda.</p>
            : (
              <ul className="ar-ck-memoria">
                {aprendizados.slice(0, 6).map(a => (
                  <li key={a.id} data-dourado={aprendizadoDourado(a.status) || undefined}>
                    <i aria-hidden />
                    <span><b>{a.titulo}</b><small>{rotuloAprendizado(a.status)} · {a.autorNome} ({a.autorPapel}) · {a.categoria} · {dataCurta(a.criadoEm)}</small></span>
                    {a.podeAprovar && !aprendizadoDourado(a.status) && <button type="button" onClick={() => aprovar(a.id)}>Aprovar</button>}
                  </li>
                ))}
              </ul>
            )}
        {saude && (
          <p className="ar-ck-vazio">
            Aprender com o erro: {saude.respostasErradas.length} resposta(s) marcada(s) errada(s) e {saude.perguntasSemResposta.length} pergunta(s) sem resposta na Central — é daí que o centro aprende o que não repetir.
          </p>
        )}
      </section>

      <section aria-label="Captura rápida">
        <h3>Captura rápida <small>vira partícula branca com fonte e data</small></h3>
        <form className="ar-ck-captura" onSubmit={capturar}>
          <input value={captura} onChange={e => setCaptura(e.target.value)} placeholder="Guardar ideia, projeto ou aprendizado…" aria-label="Captura rápida para o Segundo Cérebro" maxLength={500} />
          <button type="submit" disabled={salvando || captura.trim().length < 3}>{salvando ? 'Guardando…' : 'Guardar'}</button>
        </form>
        {erroCaptura && <p className="ar-ck-vazio" role="status">{erroCaptura}</p>}
        {capturada && (
          <div className="ar-ck-capturada" role="status">
            <p><i aria-hidden /> <b>Branco guardado:</b> “{capturada.texto}” <small>fonte: captura rápida · {new Date(capturada.em).toLocaleString('pt-BR')} · aguarda consolidação/aprovação para virar dourado</small></p>
            {capturada.relacoes.length > 0
              ? <ul>{capturada.relacoes.map(r => <li key={r.id}>relação candidata: <Link href={r.link}>{r.titulo}</Link> <small>({r.fonteNome})</small></li>)}</ul>
              : <p className="ar-ck-vazio">Nenhuma relação candidata encontrada no que você pode ver.</p>}
          </div>
        )}
      </section>

      <section aria-label="Estatísticas">
        <h3>Estatísticas <small>fonte única: topo da Central de Conhecimento</small></h3>
        {topo === null
          ? <p className="ar-ck-vazio">{erros.includes('estatísticas da Central') ? 'Não foi possível ler as estatísticas agora.' : 'Lendo…'}</p>
          : topo.numeros.length === 0
            ? <p className="ar-ck-vazio">Sem números publicados para o seu papel.</p>
            : (
              <ul className="ar-ck-stats">
                {topo.numeros.map(n => (
                  <li key={n.chave}><b>{n.unidade === 'PCT' ? `${n.valor}%` : n.valor}</b><span>{n.nome}</span><small>{n.detalhe}</small></li>
                ))}
              </ul>
            )}
        {saude && <p className="ar-ck-vazio">Cobertura do índice da Central: {saude.cobertura}%{saude.pendentes > 0 ? ` · ${saude.pendentes} pendentes de indexação` : ''}.</p>}
      </section>

      </Recolher>

      <footer>{soCerebro ? 'Daqui nascem, uma a uma e com a sua aprovação, as ramificações, as habilidades e as funções do sistema. As abas da equipe seguem no menu, sem mudança.' : 'Próximo passo, um a um: departamentos, ramificações e agentes ao redor do centro — só o que já existe aparece aqui; nada novo é fingido.'}</footer>
    </div>
  )
}
