'use client'

// O assistente do WhatsApp de cada vendedor (pré-atendimento, conversas e
// roteiro). Vendedores veem só esta parte; a gestão vê como uma aba da Central.
import { useContext, useEffect, useState } from 'react'
import { proLaboreApi, type ConfigAssistenteResposta, type ResumoAssistente, type Vendedor } from '@/lib/proLaboreApi'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'
import { PageHeader } from '../../../PageHeader'
import { Conexao } from './Conexao'
import { DiagnosticoWhatsappCard } from './Diagnostico'
import { AtendimentosPorDia, DesfechoEOrigem, FunilCrm, FunilRoteiro, HorarioChegada, KpisAssistente } from './Desempenho'
import { Conversas } from './Conversas'
import { Roteiro } from './Roteiro'
import { Conhecimento } from './Conhecimento'
import { Vitrine } from './Vitrine'
import { Follow } from './Follow'
import { Simulacao } from './Simulacao'
import { Processo } from './Processo'
import { FluxosPadrao } from './FluxosPadrao'
import { nomeProprio } from './util'
import { Segmentado } from '../../_ui/ui'
import { RepaginadaContext } from '../../_padrao/Navegacao'

type Aba = 'visao' | 'conversas' | 'processo' | 'fluxos' | 'conhecimento' | 'estoque' | 'simulacao' | 'follow' | 'roteiro'
const ABAS: Array<{ valor: Aba; rotulo: string }> = [
  { valor: 'visao', rotulo: 'Desempenho' },
  { valor: 'conversas', rotulo: 'Conversas' },
  // O guia de atendimento da loja (links, fluxo, respostas prontas, regras).
  { valor: 'processo', rotulo: 'Processo' },
  // Padrão de atendimento aprovado e versionado (leitura da equipe).
  { valor: 'fluxos', rotulo: 'Fluxos padrão' },
  { valor: 'conhecimento', rotulo: 'Conhecimento' },
  { valor: 'estoque', rotulo: 'Estoque' },
  { valor: 'simulacao', rotulo: 'Simulação' },
  { valor: 'follow', rotulo: 'Follow' },
  { valor: 'roteiro', rotulo: 'Roteiro e teste' },
]
const PERIODOS = [7, 30, 90] as const

const COMO_FUNCIONA = [
  { titulo: 'Lead novo chama', texto: 'Veio de anúncio, mandou a frase da campanha ou é a primeira conversa com o vendedor.' },
  { titulo: 'Assistente qualifica', texto: 'Se apresenta como assistente e faz as perguntas do roteiro, uma por vez.' },
  { titulo: 'Vai pro CRM + aviso', texto: 'O lead é criado com as respostas e o vendedor recebe o resumo no próprio WhatsApp.' },
  { titulo: 'Vendedor assume', texto: 'Assim que o vendedor responde, o assistente sai de cena naquela conversa.' },
]

export function WhatsApp({ cabecalho = true }: { cabecalho?: boolean }) {
  const repaginada = useContext(RepaginadaContext)
  const { usuario } = useProLaboreAuth()
  const isDono = usuario?.papel === 'DONO'

  const [vendedores, setVendedores] = useState<Vendedor[] | null>(null)
  // Link do painel do lead no CRM: ?conversa=...&vendedor=... abre direto na conversa.
  const [linkConversa] = useState(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('conversa')))
  const [vendedorEscolhido, setVendedorEscolhido] = useState(() => (typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('vendedor') ?? ''))
  // ?aba=estoque (Produtos, na tela inicial) abre direto a Vitrine.
  const [aba, setAba] = useState<Aba>(() => { const q = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('aba'); return q === 'estoque' ? 'estoque' : q === 'fluxos' ? 'fluxos' : linkConversa ? 'conversas' : 'visao' })
  const [dias, setDias] = useState<(typeof PERIODOS)[number]>(30)
  const [versao, setVersao] = useState(0)
  const [config, setConfig] = useState<{ chave: string; dados: ConfigAssistenteResposta } | null>(null)
  const [resumo, setResumo] = useState<{ chave: string; dados: ResumoAssistente } | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!isDono) return
    proLaboreApi.vendedores.listar().then(vs => setVendedores(vs.filter(v => v.ativo))).catch(() => setVendedores([]))
  }, [isDono])

  const vendedorId = isDono ? (vendedorEscolhido || vendedores?.[0]?.id) : undefined
  const pronto = !isDono || !!vendedorId
  const chaveConfig = `${vendedorId ?? 'eu'}|${versao}`

  useEffect(() => {
    if (!pronto) return
    let cancelado = false
    proLaboreApi.assistente.config(vendedorId)
      .then(dados => { if (!cancelado) { setConfig({ chave: chaveConfig, dados }); setErro('') } })
      .catch(e => { if (!cancelado) setErro((e as Error).message) })
    return () => { cancelado = true }
  }, [pronto, vendedorId, chaveConfig])

  const chaveResumo = `${vendedorId ?? 'eu'}|${dias}|${versao}`
  useEffect(() => {
    if (!pronto || aba !== 'visao') return
    let cancelado = false
    proLaboreApi.assistente.resumo({ vendedorId, dias })
      .then(dados => { if (!cancelado) setResumo({ chave: chaveResumo, dados }) })
      .catch(() => undefined)
    return () => { cancelado = true }
  }, [pronto, aba, vendedorId, dias, chaveResumo])

  // Mantém os números da fila ("esperando você") atualizados enquanto a
  // aba está aberta.
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) setVersao(v => v + 1) }, 60_000)
    return () => clearInterval(id)
  }, [])

  const dados = config?.dados
  const doVendedorAtual = !!config && config.chave.startsWith(`${vendedorId ?? 'eu'}|`)
  const assistente = doVendedorAtual ? dados?.assistente ?? null : null
  const nomeVendedor = nomeProprio((doVendedorAtual && dados?.vendedor?.nome) || vendedores?.find(v => v.id === vendedorId)?.nome || usuario?.nome || 'vendedor')
  const conectado = assistente?.status === 'CONECTADO'
  const resumoAtual = resumo && resumo.chave.startsWith(`${vendedorId ?? 'eu'}|`) ? resumo.dados : null
  const recarregandoResumo = !!resumo && resumo.chave !== chaveResumo
  const atualizar = () => setVersao(v => v + 1)

  return (
    <div className="pl-as">
      {cabecalho && (
        <PageHeader
          eyebrow="Vendas"
          title="Conversas"
          subtitle="Um assistente no WhatsApp de cada vendedor: pré-atende os leads novos, qualifica com o seu roteiro, joga no CRM e avisa o vendedor na hora certa"
        />
      )}

      {isDono && vendedores && vendedores.length > 0 && (
        <div className="pl-as-seletor">
          <span className="pl-hint">Vendedor</span>
          <select className="pl-select ar-select-curto" value={vendedorId} onChange={e => setVendedorEscolhido(e.target.value)} aria-label="Escolher vendedor">
            {vendedores.map(v => <option key={v.id} value={v.id}>{v.nome}</option>)}
          </select>
        </div>
      )}

      {isDono && vendedores && vendedores.length === 0 ? (
        <div className="pl-empty pl-card" style={{ marginTop: 16 }}>
          <div className="pl-emoji">🧑‍💼</div>
          <h3 style={{ margin: 0, color: 'var(--pl-ink-1)', fontWeight: 600 }}>Cadastre um vendedor primeiro</h3>
          <p style={{ margin: '6px 0 0' }}>Cada vendedor tem o próprio assistente, ligado ao WhatsApp dele.</p>
        </div>
      ) : erro ? (
        <div className="pl-alert pl-alert-error" style={{ marginTop: 16 }}>{erro}</div>
      ) : !dados || !doVendedorAtual ? (
        <div className="pl-hint" style={{ marginTop: 16 }}>Carregando…</div>
      ) : (
        <>
          <Conexao
            key={`conexao-${vendedorId ?? 'eu'}`}
            assistente={assistente}
            vendedorId={vendedorId}
            nomeVendedor={nomeVendedor}
            servidorConfigurado={dados.servidorConfigurado}
            isDono={isDono}
            onAtualizar={atualizar}
          />
          {isDono && <DiagnosticoWhatsappCard />}

          {/* Redesign 26/11: a explicação fica recolhida (antes ocupava o topo enquanto o número não conectava). */}
          {!conectado && (
            <details className="dp-detalhes ar-como-funciona">
              <summary>Como o assistente funciona</summary>
              <ol className="pl-as-como">
                {COMO_FUNCIONA.map((p, i) => (
                  <li key={p.titulo}>
                    <span className="pl-sv-num">{String(i + 1).padStart(2, '0')}</span>
                    <b>{p.titulo}</b>
                    <span>{p.texto}</span>
                  </li>
                ))}
              </ol>
            </details>
          )}

          <div className="pl-as-abas">
            <div className="pl-sv-tabs" role="tablist" aria-label="Seções do assistente">
              {/* Repaginada onda 2: Estoque aqui é a Vitrine repetida (mesmo componente);
                  a aba sai da faixa e a Vitrine segue no menu Oferta. ?aba=estoque
                  continua abrindo direto, sem perder o link profundo. */}
              {ABAS.filter(a => !repaginada || a.valor !== 'estoque').map(a => (
                <button key={a.valor} type="button" role="tab" aria-selected={aba === a.valor} className={aba === a.valor ? 'ativo' : ''} onClick={() => setAba(a.valor)}>
                  {a.rotulo}
                  {a.valor === 'conversas' && (resumoAtual?.totais.aguardandoAgora ?? 0) > 0 && <span className="pl-as-badge">{resumoAtual!.totais.aguardandoAgora}</span>}
                </button>
              ))}
            </div>
            {aba === 'visao' && (
              <div className="pl-as-periodos"><Segmentado rotulo="Período" pequeno valor={dias} mudar={setDias} opcoes={PERIODOS.map(p => ({ valor: p, rotulo: `${p} dias` }))} /></div>
            )}
          </div>

          {aba === 'visao' && (
            !resumoAtual ? <div className="pl-hint">Carregando…</div> : (
              <div className="pl-as-visao">
                <KpisAssistente resumo={resumoAtual} vendedorId={vendedorId} />
                {resumoAtual.totais.aguardandoAgora > 0 && (
                  <button type="button" className="pl-as-fila" onClick={() => setAba('conversas')}>
                    <b>{resumoAtual.totais.aguardandoAgora} lead{resumoAtual.totais.aguardandoAgora > 1 ? 's' : ''} esperando resposta</b>
                    <span>Quanto antes o vendedor responder, maior a chance de venda — abrir conversas →</span>
                  </button>
                )}
                <div className="pl-sv-grid pl-sv-grid-2">
                  <AtendimentosPorDia resumo={resumoAtual} recarregando={recarregandoResumo} />
                  <FunilRoteiro resumo={resumoAtual} recarregando={recarregandoResumo} />
                </div>
                <DesfechoEOrigem resumo={resumoAtual} recarregando={recarregandoResumo} />
                <div className="pl-sv-grid pl-sv-grid-2-eq">
                  <HorarioChegada resumo={resumoAtual} recarregando={recarregandoResumo} />
                  <FunilCrm resumo={resumoAtual} recarregando={recarregandoResumo} />
                </div>
              </div>
            )
          )}

          {aba === 'conversas' && (
            <Conversas
              key={`conversas-${vendedorId ?? 'eu'}`}
              vendedorId={vendedorId}
              conectado={conectado}
              nomeVendedor={nomeVendedor}
              focoInicial={linkConversa ? '' : (resumoAtual?.totais.aguardandoAgora ?? 0) > 0 ? 'AGUARDANDO_VENDEDOR' : ''}
              conversaInicial={linkConversa}
              onMudou={atualizar}
            />
          )}

          {aba === 'processo' && <Processo />}

          {aba === 'fluxos' && <FluxosPadrao />}

          {aba === 'conhecimento' && <Conhecimento />}

          {aba === 'estoque' && <Vitrine />}

          {aba === 'simulacao' && <Simulacao nomeVendedor={nomeVendedor} />}

          {aba === 'follow' && <Follow />}

          {aba === 'roteiro' && (
            <Roteiro
              key={`roteiro-${vendedorId ?? 'eu'}`}
              vendedorId={vendedorId}
              salva={assistente?.configuracao ?? dados.configuracaoPadrao}
              padrao={dados.configuracaoPadrao}
              nomeVendedor={nomeVendedor}
              onSalvo={atualizar}
            />
          )}
        </>
      )}
    </div>
  )
}
