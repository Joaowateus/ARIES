'use client'

import HeroisSocial from './_componentes/HeroisSocial'
import { useCallback, useEffect, useRef, useState } from 'react'
import { proLaboreApi, SocialMediaConta, AnaliseSocialMedia, ResultadoSyncSocialMedia, type OrigemSocial } from '@/lib/proLaboreApi'
import { formatMoeda } from '@/lib/format'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'
import { iniciarLoginInstagram, instagramAppIdConfigurado } from '@/lib/socialMediaOAuth'
import { PageHeader } from '../../PageHeader'
import { FechamentoDiario } from '../_fechamento/FechamentoDiario'
import { BotaoPdf } from '../_pdf/BotaoPdf'
import { relatorioSocial } from './_componentes/pdfSocial'
import { FiltroPeriodo, Periodo, periodoDoPreset } from './_componentes/FiltroPeriodo'
import { KpisSocial } from './_componentes/KpisSocial'
import { EvolucaoDiaria } from './_componentes/EvolucaoDiaria'
import { ComposicaoInteracoes } from './_componentes/ComposicaoInteracoes'
import { RadarImpacto } from './_componentes/RadarImpacto'
import { LequeDiasSemana } from './_componentes/LequeDiasSemana'
import { MapaCalorHorarios, SeguidoresOnline } from './_componentes/Horarios'
import { CrescimentoSeguidores } from './_componentes/CrescimentoSeguidores'
import { FormatosComparativo, OrigemAlcance } from './_componentes/Formatos'
import { CalendarioPublicacoes, TabelaPublicacoes, TopPublicacoes } from './_componentes/Publicacoes'
import { Audiencia } from './_componentes/Audiencia'
import { HashtagsELegendas, Recomendacoes, ReelsEStories } from './_componentes/Conteudo'
import { fmtNum } from './_componentes/viz'
import { BannerQualidade, Consistencia, FunilInstagram } from './_componentes/Consistencia'
import { AvisoConexaoMeta } from '../_conexaoMeta/AvisoConexaoMeta'
import { AvisosSocial, ConectarEmpresa, DiagnosticoEmpresa, HistoricoSincronizacoes, StatusSincronizacao } from './_componentes/ConexaoEmpresa'
import { useConfirmarTexto } from '../_ui/ui'

type Analise = Extract<AnaliseSocialMedia, { conectado: true }>

function Secao({ id, eyebrow, titulo, nota, children }: { id: string; eyebrow: string; titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="pl-sv-section">
      <div className="pl-sv-section-head">
        <div>
          <div className="pl-eyebrow">{eyebrow}</div>
          <h2 className="pl-section-title">{titulo}</h2>
        </div>
        {nota && <div className="pl-section-note">{nota}</div>}
      </div>
      <div className="pl-sv-grid">{children}</div>
    </section>
  )
}

export default function ProLaboreSocialMediaPage() {
  const confirmarTexto = useConfirmarTexto()
  const { usuario } = useProLaboreAuth()
  const isDono = usuario?.papel === 'DONO'

  const [carregando, setCarregando] = useState(true)
  const [conta, setConta] = useState<SocialMediaConta | null>(null)
  const [periodo, setPeriodo] = useState<Periodo>(() => periodoDoPreset('30d'))
  // Orgânico por padrão: as comparações usam o orgânico, a menos que a
  // pessoa escolha Pago ou Total (seção 13.2 da especificação).
  const [origem, setOrigem] = useState<OrigemSocial>('ORGANICO')
  // A análise guarda a "chave" (período + última sync) com que foi
  // carregada: enquanto a chave pedida for outra, a tela mostra a análise
  // anterior esmaecida (sem piscar/pular layout) até a nova chegar.
  const [carregada, setCarregada] = useState<{ chave: string; analise: Analise } | null>(null)
  const [erroAnalise, setErroAnalise] = useState('')

  const [tokenInput, setTokenInput] = useState('')
  const [conectando, setConectando] = useState(false)
  const [erroConexao, setErroConexao] = useState('')
  // Login OAuth de verdade (botão "Conectar com Instagram") só aparece
  // quando o app da Meta está configurado (NEXT_PUBLIC_INSTAGRAM_APP_ID); o
  // caminho manual (colar token gerado no painel da Meta) fica sempre
  // disponível como alternativa — atrás de um "mostrar opção avançada"
  // quando o OAuth já está configurado, e aberto direto quando não está.
  const oauthConfigurado = instagramAppIdConfigurado() != null
  const [mostrarManual, setMostrarManual] = useState(!oauthConfigurado)

  const [sincronizando, setSincronizando] = useState(false)
  const [erroSync, setErroSync] = useState('')
  const [resultadoSync, setResultadoSync] = useState<ResultadoSyncSocialMedia | null>(null)
  const primeiraSyncDisparada = useRef(false)
  // Conta da empresa: formulário de conexão/troca de token e diagnóstico.
  const [conectandoEmpresa, setConectandoEmpresa] = useState(false)
  const [verDiagnostico, setVerDiagnostico] = useState(false)
  const [avisoConexao, setAvisoConexao] = useState('')


  const sincronizar = useCallback(async () => {
    setErroSync('')
    setSincronizando(true)
    try {
      const r = await proLaboreApi.socialMedia.sincronizar()
      setConta(r.conta)
      setResultadoSync(r.resultado)
    } catch (err) {
      setErroSync(err instanceof Error ? err.message : 'Erro ao sincronizar')
      const c = await proLaboreApi.socialMedia.conta().catch(() => null)
      if (c) setConta(c)
    } finally {
      setSincronizando(false)
    }
  }, [])

  useEffect(() => {
    proLaboreApi.socialMedia.conta()
      .then(c => setConta(c))
      .finally(() => setCarregando(false))
  }, [])

  // Conta recém-conectada (nunca sincronizada): dispara a primeira
  // sincronização sozinha, em vez de mostrar tudo zerado esperando o dono
  // descobrir o botão.
  useEffect(() => {
    if (conta && !conta.ultimaSincronizacaoEm && !primeiraSyncDisparada.current) {
      primeiraSyncDisparada.current = true
      void sincronizar()
    }
  }, [conta, sincronizar])

  const contaId = conta?.id
  const chaveAnalise = `${contaId}|${periodo.inicio}|${periodo.fim}|${origem}|${conta?.ultimaSincronizacaoEm ?? ''}`
  useEffect(() => {
    if (!contaId) return
    let cancelado = false
    proLaboreApi.socialMedia.resumo({ inicio: periodo.inicio, fim: periodo.fim }, origem)
      .then(r => { if (!cancelado && r.conectado) { setCarregada({ chave: chaveAnalise, analise: r }); setErroAnalise('') } })
      .catch(err => { if (!cancelado) setErroAnalise(err instanceof Error ? err.message : 'Erro ao carregar a análise') })
    return () => { cancelado = true }
  }, [contaId, chaveAnalise, periodo.inicio, periodo.fim, origem])
  const analise = carregada?.analise ?? null
  const recarregando = !!carregada && carregada.chave !== chaveAnalise

  async function conectar(e: React.FormEvent) {
    e.preventDefault()
    setErroConexao('')
    setConectando(true)
    try {
      const c = await proLaboreApi.socialMedia.conectar(tokenInput.trim())
      setTokenInput('')
      setConta(c)
    } catch (err) {
      setErroConexao(err instanceof Error ? err.message : 'Erro ao conectar com o Instagram')
    } finally {
      setConectando(false)
    }
  }

  async function desconectar() {
    if (!(await confirmarTexto('Desconectar a conta do Instagram? Todo o histórico de publicações e métricas sincronizadas será apagado.'))) return
    await proLaboreApi.socialMedia.desconectar()
    setConta(null)
    setCarregada(null)
    primeiraSyncDisparada.current = false
  }

  return (
    <div>
      <PageHeader
        eyebrow="Marketing"
        title="Social Media"
        subtitle={conta?.tipoConexao === 'EMPRESA'
          ? 'Desempenho, conteúdo, audiência e crescimento do Instagram da empresa, conectado pelo Business Manager: não depende do login de ninguém.'
          : 'Desempenho, conteúdo, audiência e crescimento do seu Instagram, puxados direto da conta. Cada pessoa da equipe conecta o próprio e só vê o dela.'}
        actions={conta && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {analise && <BotaoPdf montar={() => relatorioSocial(analise)} />}
            <FechamentoDiario modulo="SOCIAL_MEDIA" />
            {isDono && conta.tipoConexao === 'EMPRESA' && <button type="button" className="pl-btn pl-btn-ghost" onClick={() => setVerDiagnostico(v => !v)}>Diagnosticar conexão</button>}
            {isDono && conta.tipoConexao === 'EMPRESA' && <button type="button" className="pl-btn pl-btn-ghost" onClick={() => setConectandoEmpresa(true)}>Trocar token</button>}
            <button type="button" className="pl-btn pl-btn-ghost" onClick={desconectar}>Desconectar</button>
            <button type="button" className="pl-btn pl-btn-primary" onClick={() => void sincronizar()} disabled={sincronizando}>
              {sincronizando ? 'Sincronizando…' : 'Sincronizar agora'}
            </button>
          </div>
        )}
      />

      {carregando && <div className="pl-hint">Carregando…</div>}

      {isDono && <AvisoConexaoMeta modulo="SOCIAL_MEDIA" versao={conta?.ultimoErroSync ?? ''} onLiberado={() => { if (conta) void sincronizar() }} />}
      {isDono && <AvisosSocial versao={`${conta?.ultimaSincronizacaoEm ?? ''}|${conta?.ultimoErroSync ?? ''}`} />}
      {avisoConexao && <div className="pl-sv-aviso info" role="status"><div>{avisoConexao}</div></div>}

      {isDono && !carregando && (!conta || conectandoEmpresa) && (
        <ConectarEmpresa
          conversao={!!conta && conta.tipoConexao !== 'EMPRESA'}
          onCancelar={conta ? () => setConectandoEmpresa(false) : undefined}
          onConectado={r => {
            setConta(r.conta)
            setConectandoEmpresa(false)
            setAvisoConexao(r.permissoesFaltando.length
              ? `Conectado pela empresa. Ainda faltam permissões para o Atendimento e a publicação: ${r.permissoesFaltando.join(', ')}. A leitura dos dados já funciona.`
              : 'Conectado pela empresa, com todas as permissões.')
          }}
        />
      )}
      {isDono && conta && verDiagnostico && (
        <DiagnosticoEmpresa onFechar={() => setVerDiagnostico(false)} onTrocarToken={() => { setVerDiagnostico(false); setConectandoEmpresa(true) }} />
      )}
      {isDono && conta && conta.tipoConexao !== 'EMPRESA' && !conectandoEmpresa && (
        <div className="pl-sv-aviso info" role="note">
          <div style={{ flex: 1 }}><b>Essa conta depende do seu login pessoal do Instagram.</b> Passe para a conexão pela empresa (usuário do sistema do Business Manager): ela não expira com o login de ninguém e é a que o acesso do Social Media vai usar. O histórico continua.</div>
          <button type="button" className="pl-btn pl-btn-primary" onClick={() => setConectandoEmpresa(true)}>Conectar pela empresa</button>
        </div>
      )}

      {!carregando && !conta && (
        <div className="pl-card" style={{ maxWidth: 580 }}>
          <div className="pl-card-head">
            <div>
              <div className="pl-card-title">{isDono ? 'Ou conectar com o seu login do Instagram' : 'Conectar o seu Instagram'}</div>
              <div className="pl-card-sub">Precisa ser uma conta profissional (comercial ou criador de conteúdo). O login é feito direto no Instagram — sem passar pelo Facebook. Só você vê os dados da sua conta aqui.</div>
            </div>
          </div>

          {oauthConfigurado && (
            <button type="button" className="pl-btn pl-btn-primary" style={{ width: '100%', marginBottom: 14 }} onClick={iniciarLoginInstagram}>
              Conectar com Instagram
            </button>
          )}

          {oauthConfigurado && (
            <div className="pl-sv-aviso" style={{ marginBottom: 14, fontSize: 12.5, lineHeight: 1.55 }}>
              {isDono
                ? <>Enquanto o app da Meta não passa pela revisão, cada Instagram da equipe precisa ser convidado como <b>Testador do Instagram</b> no painel da Meta (Funções do app) e aceitar o convite em instagram.com/accounts/manage_access.</>
                : <>Se o Instagram mostrar um erro ao entrar, sua conta ainda não foi liberada: peça pro responsável adicionar o seu @ como testador do app e aceite o convite em <b>instagram.com/accounts/manage_access</b> (aba “Convites do testador”).</>}
            </div>
          )}

          {!oauthConfigurado && (
            <div style={{ fontSize: 12.5, color: 'var(--pl-ink-muted)', marginBottom: 14 }}>
              O login com um clique ainda não está disponível nesse ambiente (falta configurar o app da Meta) — use o caminho manual abaixo por enquanto.
            </div>
          )}

          {isDono && oauthConfigurado && !mostrarManual && (
            <button type="button" className="pl-link-action" style={{ fontSize: 12.5 }} onClick={() => setMostrarManual(true)}>
              Prefiro colar um token manualmente
            </button>
          )}

          {(isDono || !oauthConfigurado) && mostrarManual && (
            <>
              {oauthConfigurado && <div className="pl-card-sub" style={{ margin: '4px 0 10px' }}>Caminho manual (avançado)</div>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '0 0 14px' }}>
                {[
                  <>No <a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer">painel de apps da Meta</a>, abra o app e vá em Casos de uso → Personalizar → <b>Configuração da API com login do Instagram</b>.</>,
                  <>Em &quot;Gerar tokens de acesso&quot;, clique em &quot;Adicionar conta&quot;, entre com a conta do Instagram e copie o token gerado.</>,
                  <>Cole o token abaixo — a gente troca ele automaticamente por um de longa duração (~60 dias, renovado sozinho).</>,
                ].map((texto, i) => (
                  <div key={i} style={{ display: 'flex', gap: 8, fontSize: 13, color: 'var(--pl-ink-2)', lineHeight: 1.5 }}>
                    <span style={{ flexShrink: 0, fontWeight: 700, color: 'var(--pl-ink-muted)' }}>{i + 1}.</span>
                    <span>{texto}</span>
                  </div>
                ))}
              </div>
              <form onSubmit={conectar}>
                <textarea
                  className="pl-input"
                  style={{ width: '100%', minHeight: 80, fontFamily: 'var(--pl-font-mono)', fontSize: 12 }}
                  placeholder="Cole aqui o token gerado no painel da Meta"
                  value={tokenInput}
                  onChange={e => setTokenInput(e.target.value)}
                  required
                />
                {erroConexao && <div style={{ color: 'var(--pl-critical)', fontSize: 12.5, marginTop: 8 }}>{erroConexao}</div>}
                <button type="submit" className="pl-btn pl-btn-primary" style={{ marginTop: 10 }} disabled={conectando}>
                  {conectando ? 'Conectando…' : 'Conectar'}
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {!carregando && conta && (
        <>
          <div className="pl-card pl-sv-perfil" style={{ marginBottom: 16 }}>
            {conta.fotoUrl
              ? <img className="pl-sv-avatar" src={conta.fotoUrl} alt="" referrerPolicy="no-referrer" />
              : <div className="pl-sv-avatar" />}
            <div style={{ minWidth: 0 }}>
              <div className="pl-sv-perfil-nome">
                @{conta.nomeUsuario}
                {conta.tipoConta && <span className="pl-sv-badge">{conta.tipoConta === 'MEDIA_CREATOR' ? 'Criador' : 'Comercial'}</span>}
                {conta.tipoConexao === 'EMPRESA' && <span className="pl-sv-badge empresa" title={conta.paginaNome ? `Página ${conta.paginaNome}` : undefined}>Conta da empresa</span>}
              </div>
              {conta.nomeExibicao && <div style={{ fontSize: 13, color: 'var(--pl-ink-1)', fontWeight: 600, marginTop: 2 }}>{conta.nomeExibicao}</div>}
              {conta.biografia && <div className="pl-sv-bio">{conta.biografia}</div>}
              {conta.site && <a href={conta.site} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, color: 'var(--sv-1)', fontWeight: 600 }}>{conta.site.replace(/^https?:\/\//, '')}</a>}
              <StatusSincronizacao conta={conta} sincronizando={sincronizando} />
              {isDono && <HistoricoSincronizacoes versao={`${conta.ultimaSincronizacaoEm ?? ''}|${conta.ultimoErroSync ?? ''}`} />}
            </div>
            <div className="pl-sv-perfil-stats">
              <div className="pl-sv-perfil-stat"><b>{fmtNum(conta.seguidores)}</b><span>Seguidores</span></div>
              <div className="pl-sv-perfil-stat"><b>{fmtNum(conta.seguindo)}</b><span>Seguindo</span></div>
              <div className="pl-sv-perfil-stat"><b>{fmtNum(conta.publicacoesTotal)}</b><span>Publicações</span></div>
            </div>
          </div>

          {/* A falha registrada na conta já aparece no status do cartão acima;
              aqui só o erro de um clique em "Sincronizar agora" que ainda não
              chegou à conta. */}
          {erroSync && erroSync !== conta.ultimoErroSync && !sincronizando && (
            <div className="pl-sv-aviso erro" role="alert">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 2 21h20L12 3Zm0 6v5m0 3v.5" /></svg>
              <div><b>A última sincronização falhou.</b> {erroSync} Os números abaixo são da última sincronização bem-sucedida.</div>
            </div>
          )}
          {sincronizando && !conta.ultimaSincronizacaoEm && (
            <div className="pl-sv-aviso info" role="status">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
              <div>Fazendo a primeira sincronização: posts, reels, stories, métricas dos últimos 30 dias e audiência. Pode levar até 30 segundos.</div>
            </div>
          )}
          {resultadoSync && resultadoSync.insightsPendentes > 0 && !sincronizando && (
            <div className="pl-sv-aviso info" role="status">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-9v.5" /></svg>
              <div>{resultadoSync.insightsPendentes} publicações ainda estão sem métricas (a sincronização tem um tempo máximo por rodada). Clique em &quot;Sincronizar agora&quot; de novo pra completar.</div>
            </div>
          )}
          {erroAnalise && <div className="pl-sv-aviso erro" role="alert"><div>{erroAnalise}</div></div>}

          {analise && (
            <>
              <FiltroPeriodo
                periodo={periodo}
                onChange={setPeriodo}
                comparacao={{ inicio: analise.periodo.anteriorInicio, fim: analise.periodo.anteriorFim }}
              />
              <div className="pl-sv-origem">
                <div role="group" aria-label="Origem das métricas dos posts" className="pl-sv-origem-seg">
                  {([['ORGANICO', 'Orgânico'], ['PAGO', 'Pago'], ['TOTAL', 'Total']] as const).map(([v, r]) => (
                    <button key={v} type="button" aria-pressed={origem === v} className={origem === v ? 'ativo' : ''} onClick={() => setOrigem(v)}>{r}</button>
                  ))}
                </div>
                <span className="pl-sv-origem-nota">
                  {origem === 'PAGO'
                    ? (analise.origem.temPago ? `Só os ${analise.origem.postsImpulsionados} posts usados em anúncio no período, com o resultado vindo do Tráfego.` : 'Nenhum post usado em anúncio: o pago aparece aqui quando o Tráfego estiver conectado e algum anúncio usar um post do Instagram.')
                    : origem === 'TOTAL' ? 'Orgânico + pago nos posts. O alcance de posts impulsionados é estimado (≈): a mesma pessoa pode ter visto pelos dois caminhos.'
                      : `Métricas dos posts sem anúncios${analise.origem.postsImpulsionados ? ` (${analise.origem.postsImpulsionados} posts foram impulsionados no período)` : ''}.`}
                  {analise.origem.fracaoAlcanceAnunciosConta != null && analise.origem.fracaoAlcanceAnunciosConta > 0 && ` As métricas diárias da conta (alcance por dia, visualizações, interações) não separam: ${Math.round(analise.origem.fracaoAlcanceAnunciosConta * 100)}% do alcance dos últimos 30 dias veio de anúncios.`}
                </span>
              </div>
              <BannerQualidade qualidade={analise.qualidade} />
              <HeroisSocial analise={analise} />

              <Secao id="sv-visao" eyebrow="Visão geral" titulo="Como a conta está indo" nota="Variações sempre comparadas com o período anterior de mesma duração">
                <KpisSocial analise={analise} />
                <div>
                  <div className="pl-card-sub" style={{ margin: '6px 0 10px', fontWeight: 600, color: 'var(--pl-ink-2)' }}>O que os dados dizem · próximos passos</div>
                  <Recomendacoes itens={analise.recomendacoes} />
                </div>
                <div className="pl-sv-grid pl-sv-grid-2-eq">
                  <Consistencia consistencia={analise.consistencia} recarregando={recarregando} />
                  <FunilInstagram funil={analise.funil} recarregando={recarregando} />
                </div>
                <div className="pl-sv-grid pl-sv-grid-2">
                  <EvolucaoDiaria serie={analise.serie} serieAnterior={analise.serieAnterior} recarregando={recarregando} />
                  <ComposicaoInteracoes composicao={analise.composicaoInteracoes} recarregando={recarregando} />
                </div>
              </Secao>

              <Secao id="sv-conteudo" eyebrow="Conteúdo" titulo="O que funciona e o que não funciona">
                <RadarImpacto
                  posts={analise.publicacoes}
                  medianaReferencia={analise.radar.medianaReferencia}
                  diasReferencia={analise.radar.diasReferencia}
                  periodo={analise.periodo}
                  recarregando={recarregando}
                />
                <div className="pl-sv-grid pl-sv-grid-2">
                  <FormatosComparativo porFormato={analise.porFormato} recarregando={recarregando} />
                  <OrigemAlcance distribuicao={analise.distribuicaoAlcance} recarregando={recarregando} />
                </div>
                <TopPublicacoes posts={analise.publicacoes} recarregando={recarregando} />
                <HashtagsELegendas analise={analise} recarregando={recarregando} />
                <ReelsEStories analise={analise} recarregando={recarregando} />
              </Secao>

              <Secao id="sv-horarios" eyebrow="Quando postar" titulo="Dias e horários de melhor resposta" nota="Horários em Brasília">
                <div className="pl-sv-grid pl-sv-grid-2-eq">
                  <LequeDiasSemana porDiaSemana={analise.porDiaSemana} recarregando={recarregando} />
                  <MapaCalorHorarios heatmap={analise.heatmap} recarregando={recarregando} />
                </div>
                <div className="pl-sv-grid pl-sv-grid-2-eq">
                  <SeguidoresOnline valores={analise.seguidoresOnline} recarregando={recarregando} />
                  <CalendarioPublicacoes posts={analise.publicacoes} periodo={analise.periodo} recarregando={recarregando} />
                </div>
              </Secao>

              <Secao id="sv-crescimento" eyebrow="Crescimento" titulo="Entradas, saídas e evolução da base">
                <CrescimentoSeguidores serie={analise.serie} kpis={analise.kpis} recarregando={recarregando} />
              </Secao>

              <Secao id="sv-audiencia" eyebrow="Audiência" titulo="Quem acompanha o perfil">
                <Audiencia demografia={analise.demografia} recarregando={recarregando} />
              </Secao>

              <Secao id="sv-comercial" eyebrow="Resultado comercial" titulo="Do Instagram até a venda" nota="Leads com canal Orgânico no CRM, criados no período">
                <div className="pl-sv-grid">
                  <div className="pl-card">
                    <div className="pl-card-head">
                      <div>
                        <div className="pl-card-title">Relação com vendas</div>
                        <div className="pl-card-sub">Leads de canal orgânico criados no período</div>
                      </div>
                    </div>
                    <div className="pl-sv-mini-stats">
                      <div className="pl-sv-mini-stat"><span>Leads gerados</span><b>{fmtNum(analise.relacaoVendas.leadsGerados)}</b></div>
                      <div className="pl-sv-mini-stat"><span>Viraram venda</span><b>{fmtNum(analise.relacaoVendas.leadsGanhos)}</b><small>{analise.relacaoVendas.leadsGerados > 0 ? `${((analise.relacaoVendas.leadsGanhos / analise.relacaoVendas.leadsGerados) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% de conversão` : '—'}</small></div>
                      <div className="pl-sv-mini-stat"><span>Valor negociado</span><b style={{ fontSize: 15 }}>{formatMoeda(analise.relacaoVendas.valorNegociadoTotal)}</b></div>
                      <div className="pl-sv-mini-stat"><span>Lead por visita</span><b>{analise.funil.visitasPerfil ? `${((analise.relacaoVendas.leadsGerados / analise.funil.visitasPerfil) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—'}</b><small>leads ÷ visitas ao perfil</small></div>
                    </div>
                  </div>
                </div>
              </Secao>

              <Secao id="sv-publicacoes" eyebrow="Detalhe" titulo="Todas as publicações">
                <TabelaPublicacoes posts={analise.publicacoes} periodo={analise.periodo} recarregando={recarregando} />
              </Secao>
            </>
          )}
          {!analise && !erroAnalise && <div className="pl-hint">Carregando análise…</div>}
        </>
      )}
    </div>
  )
}
