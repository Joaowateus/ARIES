'use client'

// Os 15 gráficos aprovados um a um (06-registro-de-decisoes-graficos.md), em SVG/CSS próprios.
// Cor de status é semântica e fixa (var(--ok/--atencao/--critico)); o tema só muda var(--glow).
import type { EixoHome, FaixaHome, PessoaEquipeHome } from '@/lib/proLaboreApi'

export const NOME_EIXO: Record<EixoHome, string> = { atividade: 'Atividade', resposta: 'Resposta', follow_up: 'Follow-up', conversao: 'Conversão', organizacao: 'Organização', constancia: 'Constância' }
export const ORDEM_RADAR: EixoHome[] = ['constancia', 'conversao', 'organizacao', 'follow_up', 'resposta', 'atividade']
const COR_FAIXA: Record<FaixaHome, string> = { EXCELENTE: 'var(--glow)', BOM: 'var(--ok)', ATENCAO: 'var(--atencao)', CRITICO: 'var(--critico)' }
export const NOME_FAIXA: Record<FaixaHome, string> = { EXCELENTE: 'EXCELENTE', BOM: 'BOM', ATENCAO: 'ATENÇÃO', CRITICO: 'CRÍTICO' }
/** Status pela razão valor ÷ meta: ≥ 1 ok, ≥ limite atenção, abaixo crítico. */
export const corPorMeta = (v: number | null, meta: number, limite = 0.78) => (v == null ? 'var(--texto-3)' : v >= meta ? 'var(--ok)' : v >= meta * limite ? 'var(--atencao)' : 'var(--critico)')

/** 1 · Score: dial segmentado, traço do esperado. */
export function DialScore({ score, esperado, faixa }: { score: number | null; esperado: number; faixa: FaixaHome | null }) {
  const n = 54, ini = 135, arco = 270, r = 66, c = 80
  const pos = (v: number) => { const a = ((ini + (v / 100) * arco) * Math.PI) / 180; return [c + r * Math.cos(a), c + r * Math.sin(a)] }
  const cor = faixa ? COR_FAIXA[faixa] : 'var(--texto-3)'
  const [ex, ey] = pos(esperado), [ex2, ey2] = [c + (r + 12) * Math.cos(((ini + (esperado / 100) * arco) * Math.PI) / 180), c + (r + 12) * Math.sin(((ini + (esperado / 100) * arco) * Math.PI) / 180)]
  return (
    <svg viewBox="0 0 160 160" width="170" height="170" role="img" aria-label={score == null ? 'Score sem dados' : `Score ${score}, esperado ${esperado}`}>
      {Array.from({ length: n }, (_, i) => {
        const v = (i / (n - 1)) * 100, a = ((ini + (v / 100) * arco) * Math.PI) / 180
        const on = score != null && v <= score
        return <line key={i} x1={c + (r - 9) * Math.cos(a)} y1={c + (r - 9) * Math.sin(a)} x2={c + r * Math.cos(a)} y2={c + r * Math.sin(a)} stroke={on ? cor : 'rgba(255,255,255,.14)'} strokeWidth="2.6" strokeLinecap="round" />
      })}
      <line x1={ex} y1={ey} x2={ex2} y2={ey2} stroke="var(--atencao)" strokeWidth="3" strokeLinecap="round" />
      <text x={c} y={c + 8} textAnchor="middle" fill="#fff" fontSize="40" fontWeight="850">{score ?? '—'}</text>
      <text x={c} y={c + 27} textAnchor="middle" fill={cor} fontSize="10" fontWeight="800" letterSpacing="1.4">{faixa ? NOME_FAIXA[faixa] : 'SEM DADOS'}</text>
    </svg>
  )
}

/** 2 · Equilíbrio: radar com linha de meta 75 e eixo mais fraco marcado. */
export function Radar({ eixos, meta = 75, onEixo }: { eixos: Record<EixoHome, number | null>; meta?: number; onEixo?: (e: EixoHome) => void }) {
  const c = 130, R = 78
  const ponto = (i: number, v: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 6; return [c + (R * v / 100) * Math.cos(a), 112 + (R * v / 100) * Math.sin(a)] }
  const validos = ORDEM_RADAR.filter(e => eixos[e] != null)
  const fraco = validos.length ? validos.reduce((a, b) => ((eixos[b] as number) < (eixos[a] as number) ? b : a)) : null
  const poli = (vals: number[]) => vals.map((v, i) => ponto(i, v).join(',')).join(' ')
  return (
    <svg viewBox="0 0 260 226" width="100%" style={{ maxHeight: 176 }} role="img" aria-label="Equilíbrio dos 6 eixos contra a meta 75">
      {[25, 50, 75, 100].map(g => <polygon key={g} points={poli(ORDEM_RADAR.map(() => g))} fill="none" stroke="rgba(255,255,255,.08)" />)}
      <polygon points={poli(ORDEM_RADAR.map(() => meta))} fill="none" stroke="var(--atencao)" strokeDasharray="4 4" strokeWidth="1.2" />
      <polygon points={poli(ORDEM_RADAR.map(e => eixos[e] ?? 0))} fill="rgba(236,236,239,.12)" stroke="var(--glow)" strokeWidth="1.6" />
      {ORDEM_RADAR.map((e, i) => {
        const [lx, ly] = ponto(i, 122), v = eixos[e]
        const [px, py] = ponto(i, v ?? 0)
        return (
          <g key={e} onClick={onEixo ? () => onEixo(e) : undefined} style={{ cursor: onEixo ? 'pointer' : 'default' }}
            {...(onEixo ? { tabIndex: 0, role: 'button', 'aria-label': `${NOME_EIXO[e]}: ${v ?? 'sem dados'}. Ver o detalhe`, onKeyDown: (k: React.KeyboardEvent) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); onEixo(e) } } } : {})}>
            {v != null && <circle cx={px} cy={py} r={e === fraco ? 4.5 : 2.6} fill={e === fraco ? 'var(--critico)' : 'var(--glow)'} />}
            <text x={lx} y={ly + 3} textAnchor="middle" fontSize="10.5" fontWeight={e === fraco ? 750 : 500} fill={e === fraco ? 'var(--critico)' : 'var(--texto-2)'}>{NOME_EIXO[e]} {v ?? 's/ dados'}</text>
          </g>
        )
      })}
    </svg>
  )
}

/** 3 · Atividade: barras empilhadas por tipo (follow, ligação, mensagem) + linha de meta. */
export function AtividadeBarras({ dias, meta, hoje }: { dias: Array<{ dia: string; follow_up: number; ligacao: number; mensagem: number }>; meta: number; hoje: string }) {
  const max = Math.max(meta * 1.2, ...dias.map(d => d.follow_up + d.ligacao + d.mensagem), 1)
  const nomeDia = (d: string) => (d === hoje ? 'hoje' : ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(`${d}T12:00:00-03:00`).getUTCDay()])
  return (
    <div role="img" aria-label={`Ações por dia, meta ${meta}: ${dias.map(d => `${nomeDia(d.dia)} ${d.follow_up + d.ligacao + d.mensagem}`).join(', ')}`}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 104, borderBottom: '1px solid rgba(255,255,255,.14)', position: 'relative', marginTop: 12, padding: '0 4px' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: `${(meta / max) * 100}%`, borderTop: '1.6px dashed var(--atencao)' }}><span style={{ position: 'absolute', right: 0, top: -15, fontSize: 9.5, color: 'var(--atencao)', fontWeight: 700 }}>meta {meta}</span></div>
        {dias.map(d => {
          const t = d.follow_up + d.ligacao + d.mensagem
          return (
            <div key={d.dia} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }} title={`${nomeDia(d.dia)}: ${d.follow_up} follow · ${d.ligacao} ligação · ${d.mensagem} mensagem`}>
              <span style={{ fontSize: 10.5, fontWeight: 750, marginBottom: 4 }}>{t}</span>
              <div style={{ width: '100%', maxWidth: 30, height: `${(t / max) * 100}%`, display: 'flex', flexDirection: 'column-reverse', borderRadius: '5px 5px 0 0', overflow: 'hidden' }}>
                <i style={{ flex: d.follow_up, background: 'var(--glow)' }} /><i style={{ flex: d.ligacao, background: 'rgba(236,236,239,.55)' }} /><i style={{ flex: d.mensagem, background: 'rgba(236,236,239,.28)' }} />
              </div>
            </div>
          )
        })}
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '4px 4px 0' }}>{dias.map(d => <span key={d.dia} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: 'var(--texto-3)' }}>{nomeDia(d.dia)}</span>)}</div>
      <div className="hp-legenda"><span><i className="hp-ponto" style={{ background: 'var(--glow)' }} />follow</span><span><i className="hp-ponto" style={{ background: 'rgba(236,236,239,.55)' }} />ligação</span><span><i className="hp-ponto" style={{ background: 'rgba(236,236,239,.28)' }} />mensagem</span></div>
    </div>
  )
}

/** 4 · Resposta: bullet de SLA (mediana sobre faixas de gravidade 0–5–15–30–60+). */
export function BulletSla({ mediana, sla }: { mediana: number; sla: number }) {
  const escala = (m: number) => Math.min(100, (Math.min(m, 60) / 60) * 100)
  const faixas: Array<[number, number, string]> = [[0, sla, 'rgba(95,213,152,.75)'], [sla, 15, 'rgba(229,184,77,.55)'], [15, 30, 'rgba(229,140,77,.5)'], [30, 60, 'rgba(255,133,137,.45)']]
  return (
    <div style={{ marginTop: 8 }} role="img" aria-label={`Mediana de primeira resposta: ${mediana} minutos; SLA de ${sla} minutos`}>
      <div style={{ position: 'relative', height: 20, borderRadius: 7, display: 'flex', overflow: 'visible' }}>
        {faixas.map(([a, b, cor], i) => <i key={i} style={{ display: 'block', height: '100%', width: `${escala(b) - escala(a)}%`, background: cor, borderRadius: i === 0 ? '7px 0 0 7px' : i === 3 ? '0 7px 7px 0' : 0 }} />)}
        <span style={{ position: 'absolute', top: -6, left: `calc(${escala(mediana)}% - 2px)`, width: 4, height: 32, background: '#fff', borderRadius: 2, boxShadow: '0 0 10px rgba(255,255,255,.6)' }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--texto-3)', marginTop: 8 }}><span>0</span><span>{sla} · SLA</span><span>15</span><span>30</span><span>60+</span></div>
    </div>
  )
}

/** Linha de barra horizontal reutilizada (follow-up, risco). */
export function Linha({ rotulo, valor, max, cor, sufixo = '', onClick }: { rotulo: string; valor: number; max: number; cor: string; sufixo?: string; onClick?: () => void }) {
  const conteudo = <>
    <span className="lab" title={rotulo}>{rotulo}</span>
    <span className="trilho"><i style={{ width: `${max > 0 ? Math.max(2, (valor / max) * 100) : 0}%`, background: cor }} /></span>
    <b>{valor}{sufixo}</b>
  </>
  return onClick
    ? <button type="button" className="hp-row hp-row-btn" onClick={onClick} title={rotulo} aria-label={`Abrir: ${rotulo} (${valor}${sufixo})`}>{conteudo}</button>
    : <div className="hp-row">{conteudo}</div>
}

/** 6 · Conversão: funil com taxas entre etapas, metas e gargalo. */
export function Funil({ etapas, taxas, metas, gargalo, onEtapa }: { etapas: Array<{ etapa: string; qtd: number }>; taxas: Array<number | null>; metas: number[]; gargalo: string | null; onEtapa?: (etapa: string) => void }) {
  const nomes: Record<string, string> = { lead: 'Lead', abordado: 'Abordado', negociacao: 'Negociação', vendido: 'Vendido' }
  const verbos = ['avançaram', 'avançaram', 'fecharam']
  const passagens = ['Lead→Abordado', 'Abordado→Negociação', 'Negociação→Vendido']
  const max = Math.max(1, etapas[0]?.qtd ?? 1)
  return (
    <div className="hp-funil" role={onEtapa ? 'group' : 'img'} aria-label={`Funil: ${etapas.map(e => `${nomes[e.etapa]} ${e.qtd}`).join(', ')}; taxas ${taxas.map(t => (t == null ? 'sem dados' : `${t}%`)).join(', ')}${gargalo ? `; gargalo ${gargalo}` : ''}`}>
      {etapas.map((e, i) => (
        <div key={e.etapa}>
          {onEtapa
            ? <button type="button" className="hp-etapa hp-etapa-btn" style={{ width: `${Math.max(34, (e.qtd / max) * 100)}%`, background: e.etapa === 'vendido' ? 'rgba(95,213,152,.18)' : 'rgba(255,255,255,.09)' }} onClick={() => onEtapa(e.etapa)} aria-label={`Abrir a etapa ${nomes[e.etapa]} (${e.qtd})`}>{nomes[e.etapa]} <b>{e.qtd}</b></button>
            : <div className="hp-etapa" style={{ width: `${Math.max(34, (e.qtd / max) * 100)}%`, background: e.etapa === 'vendido' ? 'rgba(95,213,152,.18)' : 'rgba(255,255,255,.09)' }}>{nomes[e.etapa]} <b>{e.qtd}</b></div>}
          {i < 3 && (
            <div className="hp-passo">
              <b style={{ color: corPorMeta(taxas[i], metas[i], 0.75) }}>{taxas[i] == null ? '—' : `${taxas[i]}%`}</b> {verbos[i]} · meta {metas[i]}%{gargalo === passagens[i] && <b className="hp-cr"> · gargalo</b>}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

/** 7 · Organização: barra de pontos por critério + perda. */
export function BarraPontos({ criterios }: { criterios: Record<'proxima_acao' | 'etapa' | 'dados' | 'interacao', [number, number]> }) {
  const ordem: Array<keyof typeof criterios> = ['proxima_acao', 'etapa', 'dados', 'interacao']
  const tons = ['rgba(236,236,239,.95)', 'rgba(236,236,239,.7)', 'rgba(236,236,239,.5)', 'rgba(236,236,239,.35)']
  // Clamp 0–100: ponto fora da faixa (dado torto) nunca vira segmento negativo
  // nem estoura a barra; o que falta é rotulado "faltam X", não "−X".
  const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), Math.max(max, 0))
  const pontos = ordem.map(k => clamp(criterios[k][0], criterios[k][1]))
  const ganho = Math.min(pontos.reduce((s, n) => s + n, 0), 100)
  const faltam = 100 - ganho
  return (
    <div style={{ position: 'relative', height: 30, borderRadius: 9, display: 'flex', overflow: 'hidden', marginTop: 16 }} role="img" aria-label={`Organização: ${ganho} de 100 pontos, faltam ${faltam}`}>
      {ordem.map((k, i) => pontos[i] > 0 && <i key={k} title={`${k.replace('_', ' ')}: ${pontos[i]} de ${criterios[k][1]}`} style={{ width: `${pontos[i]}%`, background: tons[i], display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10.5, fontWeight: 750, color: '#0a0b0e', fontStyle: 'normal' }}>{pontos[i]}</i>)}
      {faltam > 0 && <i title={`Faltam ${faltam} pontos para 100`} style={{ flex: 1, background: 'rgba(255,133,137,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10.5, fontWeight: 750, color: '#ffd0d2', fontStyle: 'normal', whiteSpace: 'nowrap' }}>{faltam >= 18 ? `faltam ${faltam}` : faltam}</i>}
    </div>
  )
}

/** 8 · Constância e 12 · Atraso: colunas simples com rótulo e, opcional, linha de meta. */
/** Coluna sem dado (valor null) mostra "—", nunca 0. */
export function Colunas({ itens, meta, sufixo = '', altura = 110, rotulo = 'Colunas' }: { itens: Array<{ rotulo: string; valor: number | null; cor: string; onClick?: () => void }>; meta?: number; sufixo?: string; altura?: number; rotulo?: string }) {
  const max = Math.max(meta ?? 0, ...itens.map(i => i.valor ?? 0), 1) * 1.08
  return (
    <div role={itens.some(i => i.onClick) ? 'group' : 'img'} aria-label={`${rotulo}: ${itens.map(i => `${i.rotulo} ${i.valor == null ? 'sem dados' : `${i.valor}${sufixo}`}`).join(', ')}${meta != null ? `; meta ${meta}${sufixo}` : ''}`}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: altura, borderBottom: '1px solid rgba(255,255,255,.14)', position: 'relative', marginTop: 16, padding: '0 4px' }}>
        {meta != null && <div style={{ position: 'absolute', left: 0, right: 0, bottom: `${(meta / max) * 100}%`, borderTop: '1.6px dashed var(--atencao)' }}><span style={{ position: 'absolute', left: 0, top: -15, fontSize: 9.5, color: 'var(--atencao)', fontWeight: 700, background: 'var(--bg)', paddingRight: 4 }}>meta {meta}{sufixo}</span></div>}
        {itens.map((it, i) => {
          const coluna = <>
            <span style={{ fontSize: 10.5, fontWeight: 750, marginBottom: 4, color: it.valor == null ? 'var(--texto-3)' : undefined }} title={it.valor == null ? 'Sem dados nesta faixa' : undefined}>{it.valor == null ? '—' : `${it.valor}${sufixo}`}</span>
            <i style={{ display: 'block', width: '100%', maxWidth: 30, height: `${((it.valor ?? 0) / max) * 100}%`, minHeight: (it.valor ?? 0) > 0 ? 3 : 0, background: it.cor, borderRadius: '5px 5px 0 0' }} />
          </>
          const estilo: React.CSSProperties = { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }
          return it.onClick
            ? <button key={i} type="button" className="hp-coluna-btn" style={estilo} onClick={it.onClick} aria-label={`${rotulo}: ${it.rotulo} ${it.valor == null ? 'sem dados' : `${it.valor}${sufixo}`}. Abrir`}>{coluna}</button>
            : <div key={i} style={estilo}>{coluna}</div>
        })}
      </div>
      <div style={{ display: 'flex', gap: 12, padding: '4px 4px 0' }}>{itens.map((it, i) => <span key={i} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: 'var(--texto-3)' }}>{it.rotulo}</span>)}</div>
    </div>
  )
}

/** 9 · Carga: waffle 10×10 na proporção atrasadas / hoje / próximos 7 dias. */
export function Waffle({ atrasadas, hoje, proximos }: { atrasadas: number; hoje: number; proximos: number }) {
  const total = atrasadas + hoje + proximos
  const q = (n: number) => (total ? Math.round((n / total) * 100) : 0)
  const a = q(atrasadas), h = Math.min(100 - a, q(hoje)), p = total ? 100 - a - h : 0
  return (
    <div className="hp-waffle" role="img" aria-label={`Carga: ${atrasadas} atrasadas, ${hoje} hoje, ${proximos} nos próximos 7 dias`}>
      {Array.from({ length: 100 }, (_, i) => <i key={i} style={{ background: i < a ? 'rgba(255,133,137,.78)' : i < a + h ? 'rgba(236,236,239,.92)' : i < a + h + p ? 'rgba(236,236,239,.3)' : 'rgba(255,255,255,.06)' }} />)}
    </div>
  )
}

/** 11 · Tendência: área de 30 dias + cenários (ritmo atual × corrigindo o pior eixo). */
export function Tendencia({ serie, ritmo, corrigindo, esperado }: { serie: number[]; ritmo: number | null; corrigindo: number | null; esperado: number }) {
  // Proporção larga: o card tem 8 colunas; o texto fica no tamanho do resto da home.
  const W = 620, H = 150, x0 = 10, xHoje = 400, x1 = 610
  const y = (v: number) => H - 14 - (v / 100) * (H - 30)
  const pts = serie.map((v, i) => [x0 + (serie.length === 1 ? 0 : (i / (serie.length - 1)) * (xHoje - x0)), y(v)])
  const ult = pts[pts.length - 1]
  return (
    <svg viewBox={`0 0 ${W} ${H + 14}`} width="100%" style={{ maxHeight: 210, display: 'block' }} role="img" aria-label={`Tendência do score: hoje ${serie[serie.length - 1]}, esperado ${esperado}${ritmo != null ? `; em 30 dias no ritmo atual ${ritmo}` : ''}${corrigindo != null ? `; corrigindo o pior eixo ${corrigindo}` : ''}`}>
      <line x1={x0} x2={x1} y1={y(esperado)} y2={y(esperado)} stroke="var(--atencao)" strokeDasharray="5 4" />
      <text x={x0} y={y(esperado) - 5} fontSize="9.5" fill="var(--atencao)" fontWeight="700">esperado {esperado}</text>
      <polygon points={`${x0},${H - 14} ${pts.map(p => p.join(',')).join(' ')} ${ult[0]},${H - 14}`} fill="rgba(236,236,239,.10)" />
      <polyline points={pts.map(p => p.join(',')).join(' ')} fill="none" stroke="var(--glow)" strokeWidth="1.8" />
      {corrigindo != null && <><line x1={ult[0]} y1={ult[1]} x2={x1} y2={y(corrigindo)} stroke="var(--ok)" strokeDasharray="4 4" strokeWidth="1.6" /><text x={x1 - 2} y={y(corrigindo) - 6} textAnchor="end" fontSize="9.5" fill="var(--ok)" fontWeight="700">{corrigindo} corrigindo o pior eixo</text></>}
      {ritmo != null && <><line x1={ult[0]} y1={ult[1]} x2={x1} y2={y(ritmo)} stroke="var(--critico)" strokeDasharray="4 4" strokeWidth="1.6" /><text x={x1 - 2} y={y(ritmo) + 13} textAnchor="end" fontSize="9.5" fill="var(--critico)" fontWeight="700">{ritmo} no ritmo atual</text></>}
      <circle cx={ult[0]} cy={ult[1]} r="3.5" fill="#fff" />
      <text x={x0} y={H + 10} fontSize="9.5" fill="var(--texto-3)">−{serie.length - 1} {serie.length === 2 ? 'dia' : 'dias'}</text>
      <text x={xHoje} y={H + 10} textAnchor="middle" fontSize="9.5" fill="var(--texto-3)">hoje</text>
      <text x={x1} y={H + 10} textAnchor="end" fontSize="9.5" fill="var(--texto-3)">+30 dias</text>
    </svg>
  )
}

/** 13 · Mudança na semana: barras divergentes por eixo (±). */
export function Divergente({ deltas }: { deltas: Array<{ rotulo: string; delta: number | null; onClick?: () => void }> }) {
  const max = Math.max(5, ...deltas.map(d => Math.abs(d.delta ?? 0)))
  return (
    <div style={{ marginTop: 8 }} role={deltas.some(d => d.onClick) ? 'group' : 'img'} aria-label={`Mudança na semana: ${deltas.map(d => `${d.rotulo} ${d.delta == null ? 'sem dados' : d.delta > 0 ? `+${d.delta}` : d.delta}`).join(', ')}`}>
      {deltas.map(d => {
        const conteudo = <>
          <span className="lab">{d.rotulo}</span>
          <span style={{ flex: 1, position: 'relative', height: 14 }}>
            <span style={{ position: 'absolute', left: '50%', top: -3, width: 1.6, height: 20, background: 'rgba(255,255,255,.3)' }} />
            {d.delta != null && d.delta !== 0 && <i style={{ position: 'absolute', top: 0, height: 14, borderRadius: 4, background: d.delta > 0 ? 'var(--ok)' : 'var(--critico)', left: d.delta > 0 ? '50%' : `${50 - (Math.abs(d.delta) / max) * 50}%`, width: `${(Math.abs(d.delta) / max) * 50}%` }} />}
          </span>
          <b style={{ color: d.delta == null ? 'var(--texto-3)' : d.delta > 0 ? 'var(--ok)' : d.delta < 0 ? 'var(--critico)' : 'var(--texto-2)' }}>{d.delta == null ? '—' : d.delta > 0 ? `+${d.delta}` : d.delta}</b>
        </>
        return d.onClick
          ? <button key={d.rotulo} type="button" className="hp-row hp-row-btn" onClick={d.onClick} aria-label={`Abrir o detalhe de ${d.rotulo}`}>{conteudo}</button>
          : <div key={d.rotulo} className="hp-row">{conteudo}</div>
      })}
    </div>
  )
}

/** 15 · Equipe: lollipop ordenado (HTML, acompanha a largura), linha do esperado, clique abre a home da pessoa. */
export function Lollipop({ pessoas, esperado, onPessoa }: { pessoas: PessoaEquipeHome[]; esperado: number; onPessoa: (id: string) => void }) {
  return (
    <div className="hp-lolli" role="list" aria-label="Score de cada pessoa da equipe">
      <div className="hp-lolli-esperado" style={{ left: `calc(var(--lolli-x) + (100% - var(--lolli-x) - 40px) * ${esperado / 100})` }}><span>esperado {esperado}</span></div>
      {pessoas.map(p => {
        const cor = p.faixa ? COR_FAIXA[p.faixa] : 'var(--texto-3)'
        return (
          <button key={p.usuario_id} type="button" role="listitem" className="hp-lolli-linha hp-pessoa" onClick={() => onPessoa(p.usuario_id)} aria-label={`Abrir a home de ${p.nome}: score ${p.score ?? 'sem dados'}`}>
            <span className="nome">{p.nome}</span>
            <span className="trilho">{p.score != null && <><i style={{ width: `${p.score}%`, background: cor }} /><em style={{ left: `${p.score}%`, background: cor }} /></>}{p.score == null && <small>sem dados</small>}</span>
            <b>{p.score ?? '—'}</b>
          </button>
        )
      })}
    </div>
  )
}
