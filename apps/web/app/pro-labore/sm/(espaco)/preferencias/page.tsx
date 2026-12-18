'use client'

// Preferências da pessoa (seção 11.1: "Dá para mudar tudo depois em
// Preferências"): como chamar, a concordância da saudação, o tema (seção 15),
// a hora do modo foco, os canais de aviso e os avisos no celular (PWA, seção
// 11.5). As metas da semana ficam com o gestor.
import { useEffect, useReducer, useState } from 'react'
import Link from 'next/link'
import { proLaboreApi, type CpMuseToken, type SmAvisos, type SmGenero, type SmPushChave, type SmTema } from '@/lib/proLaboreApi'
import { usePLTema } from '@/lib/proLaboreTheme'
import {
  Botao, Card, CardEsqueleto, Rotulo, Segmentado, ativarPush, desativarPush, ehIPhone, inscricaoAtual, instaladoComoApp, instalar, permissaoAvisos, podeInstalar, pushSuportado, useToast,
} from '../../_ui'
import { useEspacoSM } from '../EspacoSM'

const HORAS = [7, 8, 9, 10, 11]

export default function PreferenciasPage() {
  const toast = useToast()
  const { eu, recarregar } = useEspacoSM()
  const [carregado, setCarregado] = useState(false)
  const [tratamento, setTratamento] = useState('')
  const [genero, setGenero] = useState<SmGenero | 'N'>('N')
  const [focoHora, setFocoHora] = useState(9)
  const [avisos, setAvisos] = useState<SmAvisos>({ whatsapp: true, celular: true, email: false })
  const [salvando, setSalvando] = useState(false)
  const souSM = eu.visao === 'SOCIAL_MEDIA'
  const plTema = usePLTema()
  const tema: SmTema = plTema?.tema === 'light' ? 'CLARO' : 'ESCURO'

  // O tema muda na hora e fica guardado para a pessoa (vale em qualquer aparelho).
  async function mudarTema(t: SmTema) {
    plTema?.setTema(t === 'CLARO' ? 'light' : 'dark')
    try {
      await proLaboreApi.sm.preferencias.salvar({ tema: t })
      toast({ mensagem: t === 'CLARO' ? 'Tema claro ativado.' : 'Tema escuro ativado.' })
      recarregar()
    } catch (err) { toast({ mensagem: err instanceof Error ? err.message : 'Não foi possível guardar o tema', tom: 'bad' }) }
  }

  useEffect(() => {
    proLaboreApi.sm.preferencias.ver().then(p => {
      setTratamento(p.tratamento ?? ''); setGenero(p.genero ?? 'N'); setFocoHora(p.focoHora); setAvisos(p.avisos); setCarregado(true)
    }).catch(() => setCarregado(true))
  }, [])

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    setSalvando(true)
    try {
      await proLaboreApi.sm.preferencias.salvar({ genero: genero === 'N' ? null : genero, focoHora, avisos, ...(souSM && tratamento.trim() ? { tratamento: tratamento.trim() } : {}) })
      toast({ mensagem: 'Preferências salvas.' })
      recarregar()
    } catch (err) {
      toast({ mensagem: err instanceof Error ? err.message : 'Não foi possível salvar', tom: 'bad' })
    } finally { setSalvando(false) }
  }

  return (
    <>
      <header className="sm-pagina-cab">
        <div>
          <Rotulo>Preferências</Rotulo>
          <h1 className="sm-ttl sm-h1">Do seu jeito</h1>
          <p>Como o sistema te chama, a hora do ritual e por onde avisar.</p>
        </div>
      </header>
      {!carregado ? <CardEsqueleto linhas={5} /> : (
        <form onSubmit={salvar} className="sm-pref">
          <Card titulo="Saudação">
            {souSM && (
              <label className="sm-campo">Como te chamar
                <input className="sm-input" value={tratamento} onChange={e => setTratamento(e.target.value)} maxLength={40} />
              </label>
            )}
            <div className="sm-campo"><span>Concordância</span>
              <Segmentado rotulo="Concordância da saudação" valor={genero} aoMudar={v => setGenero(v)}
                opcoes={[{ valor: 'F', rotulo: 'Bem-vinda' }, { valor: 'M', rotulo: 'Bem-vindo' }, { valor: 'N', rotulo: 'Boas-vindas' }]} />
            </div>
          </Card>
          <Card titulo="Aparência">
            <div className="sm-campo"><span>Tema</span>
              <Segmentado rotulo="Tema" valor={tema} aoMudar={v => mudarTema(v)}
                opcoes={[{ valor: 'ESCURO', rotulo: 'Escuro' }, { valor: 'CLARO', rotulo: 'Claro' }]} />
            </div>
            <span className="sm-legenda">Muda na hora. A escolha vale em qualquer aparelho em que você entrar.</span>
          </Card>
          <Card titulo="Ritmo">
            <label className="sm-campo">Modo foco diário
              <select className="sm-input" value={focoHora} onChange={e => setFocoHora(Number(e.target.value))}>
                {HORAS.map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}h00</option>)}
              </select>
            </label>
            <span className="sm-legenda">Retrospectiva na sexta e planejamento do mês seguinte no dia 25.</span>
            <fieldset className="sm-boas-avisos">
              <legend className="sm-mono">Avisar no</legend>
              {([['whatsapp', 'WhatsApp'], ['celular', 'Celular (app)'], ['email', 'E-mail']] as const).map(([k, r]) => (
                <label key={k}><input type="checkbox" checked={avisos[k]} onChange={e => setAvisos({ ...avisos, [k]: e.target.checked })} /> {r}</label>
              ))}
            </fieldset>
          </Card>
          {souSM && <MeuAgentePessoal />}
          <AvisosNoCelular />
          <Card titulo="Metas da semana">
            <span className="sm-legenda">
              {souSM ? 'As metas combinadas no primeiro acesso ficam com o gestor, que pode ajustar nas regras do Calendário.' : 'As metas ficam nas regras do Calendário.'}
            </span>
            <Link href="/pro-labore/sm/calendario" className="sm-link-botao">Ver no Calendário</Link>
          </Card>
          <div><Botao type="submit" variante="pri" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar preferências'}</Botao></div>
        </form>
      )}
    </>
  )
}

// Avisos no celular (PWA + Web Push): ligar neste aparelho, testar, desligar e instalar o app.
function AvisosNoCelular() {
  const toast = useToast()
  const [config, setConfig] = useState<SmPushChave | null>(null)
  const [inscrito, setInscrito] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [, atualizar] = useReducer((n: number) => n + 1, 0)
  const suportado = pushSuportado()

  useEffect(() => {
    Promise.all([proLaboreApi.sm.push.chave(), inscricaoAtual().catch(() => null)])
      .then(([c, sub]) => { setConfig(c); setInscrito(!!sub && c.aparelhos > 0) })
      .catch(() => setConfig({ configurado: false, chave: null, aparelhos: 0 }))
    window.addEventListener('sm:pode-instalar', atualizar)
    return () => window.removeEventListener('sm:pode-instalar', atualizar)
  }, [])

  async function ativar() {
    if (!config?.chave) return
    setOcupado(true)
    try {
      const r = await proLaboreApi.sm.push.inscrever(await ativarPush(config.chave))
      setInscrito(true); setConfig(c => c && { ...c, aparelhos: r.aparelhos })
      toast({ mensagem: 'Avisos ligados neste aparelho.' })
    } catch (e) { toast({ mensagem: e instanceof Error ? e.message : 'Não foi possível ligar os avisos', tom: 'bad' }) } finally { setOcupado(false) }
  }
  async function desativar() {
    setOcupado(true)
    try {
      const endpoint = await desativarPush()
      const r = endpoint ? await proLaboreApi.sm.push.desinscrever(endpoint) : null
      setInscrito(false); if (r) setConfig(c => c && { ...c, aparelhos: r.aparelhos })
      toast({ mensagem: 'Avisos desligados neste aparelho.' })
    } catch (e) { toast({ mensagem: e instanceof Error ? e.message : 'Não foi possível desligar', tom: 'bad' }) } finally { setOcupado(false) }
  }
  async function testar() {
    setOcupado(true)
    try { await proLaboreApi.sm.push.teste(); toast({ mensagem: 'Aviso de teste enviado. Deve chegar em instantes.' }) }
    catch (e) { toast({ mensagem: e instanceof Error ? e.message : 'Não foi possível enviar o teste', tom: 'bad' }) } finally { setOcupado(false) }
  }

  const negado = permissaoAvisos() === 'denied'
  let corpo: React.ReactNode
  if (!config) corpo = <span className="sm-legenda">Verificando este aparelho…</span>
  else if (!suportado) {
    corpo = <span className="sm-legenda">{ehIPhone() && !instaladoComoApp()
      ? 'No iPhone, os avisos chegam pelo app instalado: toque em Compartilhar, depois em “Adicionar à Tela de Início”, abra o app e ative aqui.'
      : 'Este navegador não recebe avisos do app. Use o Chrome, o Edge, o Firefox ou o Safari atualizado.'}</span>
  } else if (!config.configurado) {
    corpo = <span className="sm-legenda">Os avisos no celular ainda não foram configurados no servidor. Enquanto isso, eles aparecem no sino do menu.</span>
  } else if (inscrito) {
    corpo = (
      <>
        <div className="sm-status ok" role="status">Ligado neste aparelho{config.aparelhos > 1 ? ` · ${config.aparelhos} aparelhos no total` : ''}</div>
        <div className="sm-acoes-linha">
          <Botao onClick={testar} disabled={ocupado}>Enviar um aviso de teste</Botao>
          <Botao variante="fantasma" onClick={desativar} disabled={ocupado}>Desativar neste aparelho</Botao>
        </div>
      </>
    )
  } else {
    corpo = (
      <>
        {negado && <div className="sm-status warn" role="status">O navegador bloqueou os avisos. Libere nas configurações do site e tente de novo.</div>}
        <div className="sm-acoes-linha"><Botao variante="pri" onClick={ativar} disabled={ocupado}>{ocupado ? 'Ativando…' : 'Ativar neste aparelho'}</Botao></div>
      </>
    )
  }
  return (
    <Card titulo="Avisos no celular">
      <div className="sm-celular-push">
        <span className="sm-legenda">Post decolando na 1ª hora, venda creditada a um post e cliente esperando além da meta. O cliente esperando chega na hora; o resto vem junto, no máximo um aviso a cada 30 min.</span>
        {corpo}
        {instaladoComoApp()
          ? <span className="sm-legenda">App instalado neste aparelho.</span>
          : podeInstalar() && <div className="sm-acoes-linha"><Botao onClick={() => instalar().then(ok => ok && toast({ mensagem: 'App instalado.' }))}>Instalar o app</Botao></div>}
      </div>
    </Card>
  )
}


// Conectar meu Muse pessoal (Doutrina v12): o Social Media conecta o agente
// igual às demais pessoas — mesmo card do Meu ARIES, aqui nas Preferências.
// Gera/revoga a própria chave, copia o super prompt vigente (vindo da API) e
// o agente lê, sem limitação dentro do papel social, o aplicativo SM, as
// informações sociais do sistema e a base de conhecimento, mais a Central
// Ultron. A chave aparece uma única vez; revogar corta na hora.
function MeuAgentePessoal() {
  const toast = useToast()
  const [chaves, setChaves] = useState<CpMuseToken[] | null>(null)
  const [novaChave, setNovaChave] = useState('')
  const [nome, setNome] = useState('Meu Muse')
  const [dias, setDias] = useState(365)
  const [superPrompt, setSuperPrompt] = useState('')
  const [doutrinaVersao, setDoutrinaVersao] = useState<number | null>(null)
  const [promptCopiado, setPromptCopiado] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const carregar = () => proLaboreApi.sm.agentePessoal.chaves()
    .then(d => { setChaves(d.tokens); if (d.superPrompt) setSuperPrompt(d.superPrompt); if (d.doutrinaVersao) setDoutrinaVersao(d.doutrinaVersao) })
    .catch(() => setChaves([]))
  useEffect(() => { carregar() }, [])
  async function gerar() {
    setOcupado(true)
    try {
      const r = await proLaboreApi.sm.agentePessoal.gerarChave({ nome: nome.trim() || 'Meu Muse', diasValidade: dias })
      setNovaChave(r.token); await carregar()
      toast({ mensagem: 'Chave gerada. Copie agora: ela não aparece de novo.' })
    } catch (e) { toast({ mensagem: e instanceof Error ? e.message : 'Não foi possível gerar a chave', tom: 'bad' }) } finally { setOcupado(false) }
  }
  async function revogar(c: CpMuseToken) {
    if (!window.confirm(`Revogar a chave ${c.prefixo} agora? Seu Muse perde o acesso na hora.`)) return
    setOcupado(true)
    try {
      await proLaboreApi.sm.agentePessoal.revogarChave(c.id)
      if (novaChave.startsWith(c.prefixo.slice(0, -1))) setNovaChave('')
      await carregar(); toast({ mensagem: 'Chave revogada. O acesso cortou na hora.' })
    } catch (e) { toast({ mensagem: e instanceof Error ? e.message : 'Não foi possível revogar', tom: 'bad' }) } finally { setOcupado(false) }
  }
  return (
    <Card titulo="Conectar meu Muse pessoal">
      <span className="sm-legenda">
        Conecte seu Muse pessoal ao ARIES com esta chave, igual ao resto da equipe (o mesmo card também está em Meu ARIES).
        Sem escolher escopo: ele lê tudo que o seu papel Social Media acessa — produção e pautas, calendário, atendimento,
        desempenho, referências, as informações sociais do sistema (contas, mídias e alcance) e a base de conhecimento
        (Central de Conhecimento: verbetes, indicadores e busca) — e recebe as diretivas da Central Ultron.
        CRM, vendas, WhatsApp comercial, tráfego e financeiro não fazem parte do seu acesso.
        A chave aparece uma única vez; o sistema guarda só a impressão digital dela, e revogar corta o acesso na hora.
      </span>
      <label className="sm-campo">Nome da chave
        <input className="sm-input" value={nome} onChange={e => setNome(e.target.value)} maxLength={60} />
      </label>
      <label className="sm-campo">Validade
        <select className="sm-input" value={dias} onChange={e => setDias(Number(e.target.value))}>
          <option value={30}>Vale 30 dias</option><option value={90}>Vale 90 dias</option>
          <option value={180}>Vale 180 dias</option><option value={365}>Vale 1 ano</option>
        </select>
      </label>
      {novaChave && (
        <>
          <label className="sm-campo">Sua chave (copie agora, ela não aparece de novo)
            <input className="sm-input" readOnly value={novaChave} onFocus={e => e.target.select()} />
          </label>
          <span className="sm-legenda">
            1. No seu Muse, crie um conector personalizado para o host api.ariessalessystems.app.
            2. Autenticação por chave de API no cabeçalho Authorization, com o valor Bearer seguido da sua chave.
            3. Monte o conector a partir do OpenAPI em GET /pro-labore/muse-pessoal/openapi.json e do catálogo em
            GET /pro-labore/muse-pessoal/catalogo (dados são GET; a Central exige POST de confirmação — conector só GET está incompleto).
            4. Teste com GET /pro-labore/muse-pessoal/eu, diretivas/pendentes, doutrina, mensagens e conhecimento.
          </span>
        </>
      )}
      <div className="sm-acoes-linha">
        <Botao variante="pri" onClick={gerar} disabled={ocupado}>{ocupado ? 'Gerando…' : 'Gerar minha chave'}</Botao>
        {novaChave && <Botao onClick={() => navigator.clipboard?.writeText(novaChave).then(() => toast({ mensagem: 'Chave copiada.' }))}>Copiar chave</Botao>}
      </div>
      {superPrompt && (
        <>
          <span className="sm-legenda">
            <b>Consulta automática das diretivas (Doutrina ARIES v{doutrinaVersao ?? 12} — alvo de 1 minuto, 24h).</b>{' '}
            Copie o super prompt abaixo e cole uma única vez no seu Muse: ele registra a regra permanente,
            cria a tarefa recorrente e passa a consultar as diretivas pendentes da Central Ultron sem esperar você pedir.
          </span>
          <label className="sm-campo">Super prompt para meu agente
            <textarea className="sm-input" readOnly rows={14} value={superPrompt} onFocus={e => e.target.select()} />
          </label>
          <div className="sm-acoes-linha">
            <Botao variante="pri" onClick={() => navigator.clipboard?.writeText(superPrompt).then(() => { setPromptCopiado(true); toast({ mensagem: 'Super prompt copiado.' }) })}>
              {promptCopiado ? 'Super prompt copiado' : 'Copiar super prompt para meu agente'}
            </Botao>
          </div>
        </>
      )}
      {chaves === null && <span className="sm-legenda">Carregando suas chaves…</span>}
      {chaves?.length === 0 && <span className="sm-legenda">Você ainda não tem chave. Gere a primeira acima e conecte seu Muse.</span>}
      {chaves?.map(c => (
        <div key={c.id} className="sm-acoes-linha" style={{ justifyContent: 'space-between' }}>
          <span className="sm-legenda">
            {c.nome ?? 'Meu Muse'} · {c.prefixo} · {c.ativo ? `ativa até ${new Date(c.expiraEm).toLocaleDateString('pt-BR')}` : 'revogada/expirada'}
            {c.ultimoUsoEm ? ` · último uso ${new Date(c.ultimoUsoEm).toLocaleDateString('pt-BR')}` : ' · nunca usada'}
          </span>
          {c.ativo && <Botao variante="fantasma" onClick={() => revogar(c)} disabled={ocupado}>Revogar</Botao>}
        </div>
      ))}
    </Card>
  )
}
