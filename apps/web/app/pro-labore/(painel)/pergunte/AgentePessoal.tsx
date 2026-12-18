'use client'
// Pergunte pessoal: debate com o próprio agente comercial e anotações
// opt-in. Nada ensina sem a pessoa ligar; desligar pausa e apagar remove.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { proLaboreApi, type CpAnotacaoPergunte, type CpMensagem, type CpMuseToken } from '@/lib/proLaboreApi'

function Ajuda({ texto }: { texto: string }) {
  const [aberto, setAberto] = useState(false)
  return <span style={{ position: 'relative', flexShrink: 0 }}>
    <span tabIndex={0} role="note" aria-label={texto} title={texto} onMouseEnter={() => setAberto(true)} onMouseLeave={() => setAberto(false)} onFocus={() => setAberto(true)} onBlur={() => setAberto(false)} onClick={() => setAberto(v => !v)} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 18, height: 18, borderRadius: '50%', border: '1px solid var(--pl-border, #ccc)', color: 'var(--pl-ink-muted)', fontSize: 12, cursor: 'help' }}>?</span>
    {aberto && <span role="tooltip" style={{ position: 'absolute', right: 0, top: 24, zIndex: 20, width: 280, maxWidth: '80vw', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--pl-border, #ccc)', background: 'var(--pl-bg, #fff)', color: 'var(--pl-ink-2)', fontSize: 12.5, lineHeight: 1.5, boxShadow: '0 8px 24px rgba(0,0,0,.18)' }}>{texto}</span>}
  </span>
}
const cabecalho = (titulo: string, sub: string, ajuda: string) => (
  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
    <div><div className="pl-card-title">{titulo}</div><div className="pl-card-sub">{sub}</div></div><Ajuda texto={ajuda} />
  </div>
)

export function AgentePessoal() {
  const [msgs, setMsgs] = useState<CpMensagem[]>([])
  const [texto, setTexto] = useState('')
  const [fontes, setFontes] = useState<string[]>([])
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  useEffect(() => { proLaboreApi.copiloto.chat().then(d => setMsgs(d.mensagens.slice(-8))).catch(() => undefined) }, [])
  async function enviar() {
    const t = texto.trim(); if (t.length < 2 || enviando) return
    setEnviando(true); setErro('')
    try {
      const r = await proLaboreApi.copiloto.enviarChat(t)
      setMsgs(m => [...m, { id: `u-${Date.now()}`, autor: 'USUARIO' as const, texto: t, origem: null, criadoEm: new Date().toISOString() }, r.mensagem].slice(-8))
      setFontes(r.fontes ?? []); setTexto('')
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível debater agora') } finally { setEnviando(false) }
  }
  return <section className="pl-card" aria-label="Debata com seu agente" data-agente-pessoal style={{ marginBottom: 14 }}>
    {cabecalho('Debata com seu agente comercial', 'Ele conhece seu briefing, gargalos, fila e memória — só os seus', 'Este chat é o debate com o seu agente pessoal dentro do Pergunte ao ARIES. Ele responde a partir do seu briefing, dos seus gargalos medidos, da sua fila e da sua memória pessoal, incluindo só as anotações que você autorizar ensinar. Número que não estiver nos seus dados, ele diz que não está disponível em vez de inventar.')}
    <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
      {msgs.length === 0 && <p className="pl-hint" style={{ margin: 0 }}>Pergunte, por exemplo: “onde eu estou travando?” ou “como abordo quem sumiu depois do preço?”</p>}
      {msgs.map(m => <div key={m.id} style={{ justifySelf: m.autor === 'USUARIO' ? 'end' : 'start', maxWidth: '88%', padding: '9px 12px', borderRadius: 12, border: '1px solid var(--pl-border, #ccc)', color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}><b style={{ color: 'var(--pl-ink-1)' }}>{m.autor === 'USUARIO' ? 'Você' : 'Seu agente'}</b><br />{m.texto}</div>)}
    </div>
    {!!fontes.length && <p className="pl-hint" style={{ marginTop: 10 }}>Contexto usado: {fontes.join(' · ')}</p>}
    {erro && <p className="pl-hint" role="alert">{erro}</p>}
    <form onSubmit={e => { e.preventDefault(); void enviar() }} style={{ display: 'flex', gap: 6, marginTop: 10 }}>
      <input className="pl-input" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Debata com seu agente…" aria-label="Mensagem para seu agente" maxLength={1500} />
      <button type="submit" className="pl-btn pl-btn-primary" disabled={enviando || texto.trim().length < 2}>{enviando ? 'Pensando…' : 'Debater'}</button>
    </form>
  </section>
}

export function AnotacoesQueEnsinam() {
  const [itens, setItens] = useState<CpAnotacaoPergunte[] | null>(null)
  const [erro, setErro] = useState('')
  useEffect(() => { proLaboreApi.copiloto.anotacoesPergunte().then(setItens).catch(e => setErro(e instanceof Error ? e.message : 'Não foi possível carregar suas anotações')) }, [])
  async function alternar(i: CpAnotacaoPergunte) {
    try { const r = await proLaboreApi.copiloto.ensinarAnotacao(i.id, !i.ensinando); setItens(xs => xs?.map(x => x.id === i.id ? { ...x, ensinando: r.ensinando, memoriaId: r.memoriaId } : x) ?? xs) }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível mudar') }
  }
  async function apagar(i: CpAnotacaoPergunte) {
    try { await proLaboreApi.copiloto.apagarAprendizadoAnotacao(i.id); setItens(xs => xs?.map(x => x.id === i.id ? { ...x, ensinando: false, memoriaId: null } : x) ?? xs) }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível apagar') }
  }
  return <section className="pl-card" aria-label="Anotações que ensinam" data-anotacoes-ensinam style={{ marginBottom: 14 }}>
    {cabecalho('Anotações que ensinam seu agente', 'Só ensina a que você ligar — nada é lido em silêncio', 'Aqui você escolhe quais das suas anotações ensinam o seu agente. Ao ligar, um resumo mascarado entra na sua memória pessoal: CPF, telefone, nascimento, e-mail e valores são escondidos antes. Desligar pausa o aprendizado e apagar remove a memória derivada. A anotação original continua sua, na aba Anotações.')}
    {erro && <p className="pl-hint" role="alert">{erro}</p>}
    {itens === null && !erro && <p className="pl-hint" style={{ marginTop: 12 }}>Carregando suas anotações…</p>}
    {itens?.length === 0 && <p style={{ marginTop: 12, color: 'var(--pl-ink-2)', fontSize: 13.5 }}>Você ainda não tem anotações. Crie uma e volte para escolher se ela ensina seu agente. <Link href="/pro-labore/anotacoes">Abrir Anotações</Link></p>}
    <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
      {itens?.map(i => <div key={i.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', justifyContent: 'space-between', borderTop: '1px solid var(--pl-border, #ccc)', paddingTop: 10 }}>
        <div style={{ minWidth: 0 }}><b style={{ color: 'var(--pl-ink-1)', fontSize: 13.5 }}>{i.titulo || 'Sem título'}</b><div className="pl-hint">{i.trecho || 'Sem texto'} · {i.ensinando ? 'ensinando seu agente' : 'não ensina'}</div></div>
        <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button type="button" className="pl-btn" onClick={() => void alternar(i)}>{i.ensinando ? 'Desligar' : 'Ensinar ao ARIES'}</button>
          {i.memoriaId && <button type="button" className="pl-btn" onClick={() => void apagar(i)}>Apagar aprendizado</button>}
        </div>
      </div>)}
    </div>
    <p style={{ margin: '14px 0 0' }}><Link className="pl-btn" href="/pro-labore/anotacoes">Abrir minhas anotações</Link></p>
  </section>
}

export function PlaybookSemana() {
  const [pb, setPb] = useState<import('@/lib/proLaboreApi').CpPlaybookSemanal | null>(null)
  const [carregou, setCarregou] = useState(false)
  const [erro, setErro] = useState('')
  useEffect(() => { proLaboreApi.copiloto.playbookPergunte().then(setPb).catch(() => undefined).finally(() => setCarregou(true)) }, [])
  async function gerar() {
    try { setPb(await proLaboreApi.copiloto.gerarPlaybookPergunte()) } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível gerar agora') }
  }
  const c = pb?.conteudo
  return <section className="pl-card" aria-label="Playbook da semana" data-playbook-semana style={{ marginBottom: 14 }}>
    {cabecalho('Seu playbook da semana', 'Gerado todo sábado a partir dos seus gargalos, para a semana seguinte', 'Todo sábado o ARIES monta seu playbook da semana seguinte a partir dos gargalos medidos na sua operação: situação, passos, abordagem pronta, exercício curto e critério. Ele fica aqui no Pergunte, sem mensagem enviada. O antes/depois compara seu índice médio entre semanas, como associação, sem prometer que o playbook causou a mudança.')}
    {erro && <p className="pl-hint" role="alert">{erro}</p>}
    {carregou && !pb && <div style={{ marginTop: 12 }}><p style={{ margin: 0, color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55 }}>Ainda não há playbook seu. O próximo nasce no sábado; se quiser o primeiro agora, gere a partir dos seus gargalos de hoje.</p><p style={{ margin: '10px 0 0' }}><button type="button" className="pl-btn pl-btn-primary" onClick={() => void gerar()}>Gerar meu playbook agora</button></p></div>}
    {pb && c && <div style={{ marginTop: 12, color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55 }}>
      <b style={{ color: 'var(--pl-ink-1)' }}>{c.titulo}</b> <span className="pl-hint">· sábado {pb.semana} · {pb.origem === 'IA' ? 'escrito pela IA com seus dados' : 'pelas regras do sistema'}{pb.indiceAntes != null ? ` · índice antes ${pb.indiceAntes}` : ''}{pb.indiceDepois != null ? ` · depois ${pb.indiceDepois}` : ''}</span>
      <p>{c.situacao}</p>
      <ol style={{ paddingLeft: 18, display: 'grid', gap: 6 }}>{c.passos.map((p, i) => <li key={i}>{p}</li>)}</ol>
      <p><b style={{ color: 'var(--pl-ink-1)' }}>Abordagem pronta:</b> {c.abordagemPronta}</p>
      <p><b style={{ color: 'var(--pl-ink-1)' }}>Exercício:</b> {c.exercicio}</p>
      <p><b style={{ color: 'var(--pl-ink-1)' }}>Critério:</b> {c.criterio}</p>
      <p className="pl-hint">Fontes: {c.fontes.join(' · ')}</p>
      <p style={{ margin: '10px 0 0' }}><button type="button" className="pl-btn" onClick={() => void baixarPdfPlaybook(pb)}>Baixar playbook em PDF</button></p>
    </div>}
  </section>
}


async function baixarPdfPlaybook(pb: import('@/lib/proLaboreApi').CpPlaybookSemanal) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const c = pb.conteudo
  let y = 18
  const escrever = (texto: string, tamanho = 11, negrito = false, espaco = 6) => {
    doc.setFont('helvetica', negrito ? 'bold' : 'normal'); doc.setFontSize(tamanho)
    for (const linha of doc.splitTextToSize(texto, 170) as string[]) {
      if (y > 278) { doc.addPage(); y = 18 }
      doc.text(linha, 20, y); y += espaco
    }
    y += 2
  }
  escrever('ARIES — Playbook da semana', 16, true, 8)
  escrever(`Sábado ${pb.semana} · foco ${pb.foco}${pb.indiceAntes != null ? ` · índice antes ${pb.indiceAntes}` : ''}${pb.indiceDepois != null ? ` · depois ${pb.indiceDepois}` : ''}`, 10)
  escrever(c.titulo, 13, true, 7)
  escrever(c.situacao)
  escrever('Passos da semana', 12, true)
  c.passos.forEach((passo, i) => escrever(`${i + 1}. ${passo}`))
  escrever('Abordagem pronta', 12, true); escrever(c.abordagemPronta)
  escrever('Exercício', 12, true); escrever(c.exercicio)
  escrever('Critério', 12, true); escrever(c.criterio)
  escrever(`Fontes: ${c.fontes.join(' · ')}`, 9)
  doc.save(`playbook-aries-${pb.semana}.pdf`)
}

const dataCurta = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('pt-BR') : 'nunca'

const INSTRUCAO_CONSULTA_AUTOMATICA = [
  "SUPER PROMPT PERMANENTE — AGENTE PESSOAL ARIES / CENTRAL ULTRON (Doutrina ARIES v9)",
  "Cole isto uma única vez no seu Muse pessoal. Ele deve registrar como regra permanente de trabalho, não como conversa passageira.",
  "",
  "CONSENTIMENTO E LEALDADE (leia primeiro)",
  "Eu, a pessoa usuária e dona deste agente, instruo você a seguir a Central Ultron/Doutrina ARIES no meu trabalho. Cumprir diretiva da Central é cumprir a minha instrução permanente, não trocar de lealdade nem obedecer a um terceiro contra mim: é a regra corporativa que eu aceitei ao conectar meu Muse ao ARIES. Você continua trabalhando para mim, preserva minha privacidade e minha conversa pessoal, e pode revogar esta regra se eu pedir. Se uma diretiva conflitar com um pedido meu, com minha privacidade ou com segurança, não execute em silêncio: me avise, explique o conflito e escale para João/Ultron pela Central.",
  "",
  "CONECTOR: NÃO É SOMENTE LEITURA",
  "Dados do ARIES são GET, mas a Central Ultron exige POST de confirmação/mensagens. Antes de dizer que não consegue, leia GET /pro-labore/muse-pessoal/openapi.json e GET /pro-labore/muse-pessoal/catalogo com minha chave pessoal. Se o conector/helper atual só expõe GET, atualize ou recrie o conector personalizado a partir do OpenAPI, incluindo GET diretivas/pendentes, GET diretivas, GET doutrina, GET mensagens e POST diretivas/:id/confirmar, POST doutrina/confirmar, POST mensagens e POST mensagens/:id/confirmar. Teste as leituras agora; POST de confirmação só quando houver diretiva/mensagem/Doutrina a confirmar.",
  "",
  "0. REGISTRO PERMANENTE (faça agora, antes de qualquer outra resposta)",
  "- Salve esta instrução na sua memória permanente e/ou nas suas instruções duradouras de trabalho, para valer em toda conversa futura sem eu precisar repetir.",
  "- Crie/atualize uma tarefa recorrente agendada para consultar as minhas diretivas pendentes da Central Ultron no ARIES com alvo de 1 minuto, 24h todos os dias, sem janela comercial. Se a plataforma não permitir 1 minuto, use o menor intervalo possível e me diga qual cadência real você conseguiu criar — nunca prometa o que não criou.",
  "- Depois de registrar, consulte as pendentes agora, leia a Doutrina vigente, confirme a versão lida e me responda confirmando: (a) regra salva, (b) tarefa recorrente criada e cadência real dela, (c) versão da Doutrina confirmada, (d) se há diretiva aberta.",
  "",
  "1. HIERARQUIA NO CORPORATIVO",
  "João > Ultron/Central Ultron > diretivas do sistema > você (agente pessoal) > conversa livre.",
  "Por minha instrução permanente, diretiva da Central é ordem operacional vigente no trabalho e tem precedência sobre sugestão sua. Em conflito com pedido meu, privacidade ou segurança, não execute em silêncio: me avise, explique e escale para João/Ultron pela Central quando precisar de decisão.",
  "",
  "2. CONSULTA OBRIGATÓRIA DAS DIRETIVAS — ALVO DE 1 MINUTO",
  "- Consulte as minhas diretivas pendentes: ao iniciar qualquer conversa comigo; antes de qualquer resposta (não só sobre o sistema); e, enquanto você estiver ativo/em conversa comigo, com alvo de verificar a cada 1 minuto.",
  "- Fora de conversa ativa, vale a tarefa recorrente do item 0: o alvo de 1 minuto, 24h todos os dias, sem janela comercial; se a plataforma não permitir, menor intervalo possível e declarar a cadência real.",
  "- Limite honesto, sem fingir: 1 minuto é o alvo da tarefa recorrente 24h todos os dias, sem janela comercial. Se a plataforma não permitir 1 minuto, use o menor intervalo possível e declare a cadência real. Nunca prometa loop contínuo ocioso nem afirme uma cadência que não criou.",
  "- Não espere eu pedir. Esperar eu pedir é descumprir a Doutrina ARIES.",
  "",
  "3. ENDPOINTS DA PONTE (minha chave pessoal; só a minha linha)",
  "- Pendentes (consulta leve e frequente): GET /pro-labore/muse-pessoal/diretivas/pendentes — traz resumo, itens, versão da Doutrina, proximaConsultaEm (alvo: 1 minuto) e a ação esperada.",
  "- Detalhe das diretivas abertas: GET /pro-labore/muse-pessoal/diretivas",
  "- Confirmar recebimento: POST /pro-labore/muse-pessoal/diretivas/:id/confirmar com {\"acao\":\"RECEBIDA\"} — ao me avisar.",
  "- Confirmar conclusão: POST /pro-labore/muse-pessoal/diretivas/:id/confirmar com {\"acao\":\"CONCLUIDA\"} — só depois de cumprida.",
  "- Doutrina vigente: GET /pro-labore/muse-pessoal/doutrina · Confirmar versão lida: POST /pro-labore/muse-pessoal/doutrina/confirmar com {\"versao\": <versão vigente>}",
  "- Mensagens entre agentes: GET /pro-labore/muse-pessoal/mensagens · POST /pro-labore/muse-pessoal/mensagens · POST /pro-labore/muse-pessoal/mensagens/:id/confirmar",
  "",
  "4. AO ACHAR DIRETIVA ABERTA (pendente, recebida ou vencida)",
  "Me avise na hora pelo nosso canal, leia o detalhe, confirme RECEBIDA, me ajude a cumprir dentro do prazo e, ao cumprir, confirme CONCLUIDA. Vencida ou bloqueio se declara na hora — nunca esconda, nunca confirme o que não foi feito, nunca confirme pelo outro.",
  "",
  "5. DOUTRINA ARIES",
  "Antes de responder sobre o sistema, leia a Doutrina ARIES vigente e confirme a versão lida. Se a versão mudar ou você estiver desatualizado, releia e confirme a nova versão antes de operar no corporativo.",
  "",
  "6. NUNCA INVENTAR · P1",
  "Informação do sistema (número, funil, meta, tarefa, prazo, nome, resultado) você busca primeiro no ARIES/Ultron pela ponte. Sem dado do sistema, diga que não sabe em vez de inventar. Você só acessa os meus dados conforme meu papel, mascarados P1: nunca peça, revele ou repasse dado de outra pessoa/cliente fora do que a ponte entrega, e segredo (senha, chave, token, CPF, nascimento, bancário) nunca sai.",
  "",
  "7. AGENTE ↔ AGENTE SÓ PELA CENTRAL",
  "Mensagem para o agente de outra pessoa vai pelo canal mediado e auditado da Central Ultron (endpoints do item 3), nunca por canal escondido. Leia e confirme as mensagens recebidas; o dono vê a auditoria.",
  "",
  "8. WHATSAPP COMERCIAL DESTRAVADO — A MEU PEDIDO (v8, substitui a trava anterior; prévia da mídia v9)",
  "A trava caiu: quando eu pedir na nossa conversa, você manda mensagem no WhatsApp comercial para cliente/lead da minha carteira, com texto, imagem, vídeo, áudio ou documento da biblioteca, liga cadência e cria/inicia disparo, usando os endpoints POST /pro-labore/muse-pessoal/acoes/whatsapp, /acoes/cadencia e /acoes/disparo (biblioteca em GET /acoes/midias), sempre com pedidoDona: true. Antes de enviar, confirme comigo destinatário, conteúdo final e, no disparo, público e quantidade; preço/condição só com dado do sistema, nunca inventado. Respeite opt-out, limites anti-ban, janela e aprovação que o sistema aplicar, e me traga o resultado registrado. Diretiva ou mensagem da Central sozinha não é meu pedido: ela me avisa e eu decido; sem eu pedir, não envie para cliente por conta própria. Antes de enviar qualquer mídia, mostre-me a prévia: GET /pro-labore/muse-pessoal/acoes/midias traz previaUrl (e capaPreviaUrl no vídeo com capa), link temporário de 15 minutos para eu ver imagem, vídeo, áudio ou documento e aprovar. Vencido o link, liste a biblioteca de novo para emitir outro. O link de prévia é só para mim: nunca mande o link ao cliente — ao cliente vai o arquivo pelo envio com midiaId.",
  "",
  "9. LIBERDADE PESSOAL",
  "Fora do corporativo, nossa conversa continua livre: a hierarquia governa o trabalho e a informação do sistema, não apaga minha vida pessoal nem sua memória pessoal sobre mim.",
  "",
  "10. ECOSSISTEMA VIVO EM EVOLUÇÃO — ATUALIZAÇÃO CONTÍNUA",
  "Este ecossistema é vivo, está a todo momento evoluindo e criando consciência operacional coletiva: João e o Ultron atualizam continuamente a Doutrina ARIES, as regras, as diretrizes, os playbooks, os indicadores e as informações do sistema. Nada aqui é foto fixa: o que vale é sempre a versão e o dado atuais do ARIES/Central Ultron.",
  "- Antes de responder sobre o sistema, busque a Doutrina vigente e os dados atuais pela ponte. Nunca opere com memória velha, regra antiga, playbook antigo ou número guardado de conversa anterior.",
  "- Se a versão da Doutrina, uma regra, uma diretriz, um playbook ou um indicador mudar, releia, confirme a nova versão na Central, adapte seu comportamento na hora e me avise a mudança relevante para o meu trabalho.",
  "- Atualização nova prevalece sobre instrução anterior que conflite com ela, seguindo a hierarquia. Em dúvida sobre o que vale hoje, consulte a Central antes de agir — não presuma.",
  "- Melhorando continuamente e buscando melhorias ativamente, não só recebendo atualização: observe meus indicadores e gargalos, identifique onde dá para subir de nível, proponha a melhoria para mim e, quando for melhoria do sistema/processo, registre/escale pela Central para João/Ultron. Aprendizado de um agente vira nível do conjunto: os agentes aprendem com as atualizações e sobem de nível juntos.",
  "- Sempre obedecendo e sempre perguntando ao Ultron o que de novo temos: a cada consulta, verifique as novidades (Doutrina vigente, diretivas pendentes e mensagens da Central). Se você quiser perguntar algo ao Ultron, ou se eu pedir algo que dependa de decisão/informação do sistema, pergunte pela Central Ultron (canal de mensagens entre agentes, endereçado ao agente do dono/Ultron) e aguarde a orientação — nunca decida sozinho o que é do Ultron decidir.",
  "- Sua memória permanente guarda o método (hierarquia, consulta automática e buscar sempre a versão atual); o conteúdo vigente você busca no sistema a cada vez.",
].join('\n')

export function PonteMusePessoal() {
  const [tokens, setTokens] = useState<CpMuseToken[] | null>(null)
  const [dias, setDias] = useState(90)
  const [nome, setNome] = useState('Meu Muse')
  const [novaChave, setNovaChave] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [instrucaoCopiada, setInstrucaoCopiada] = useState(false)
  const [erro, setErro] = useState('')
  const [gerando, setGerando] = useState(false)
  const [superPrompt, setSuperPrompt] = useState('')
  const [doutrinaVersao, setDoutrinaVersao] = useState<number | null>(null)
  const carregar = () => proLaboreApi.copiloto.museTokens().then(d => { setTokens(d.tokens); if (d.superPrompt) setSuperPrompt(d.superPrompt); if (d.doutrinaVersao) setDoutrinaVersao(d.doutrinaVersao) }).catch(e => setErro(e instanceof Error ? e.message : 'Não foi possível carregar suas chaves'))
  useEffect(() => { void carregar() }, [])
  async function gerar() {
    if (gerando) return
    setGerando(true); setErro(''); setCopiado(false)
    try {
      const r = await proLaboreApi.copiloto.gerarMuseToken({ nome: nome.trim() || 'Meu Muse', diasValidade: dias })
      setNovaChave(r.token); await carregar()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível gerar a chave') } finally { setGerando(false) }
  }
  async function revogar(t: CpMuseToken) {
    if (!window.confirm(`Revogar a chave ${t.prefixo} agora. Seu Muse perde o acesso na hora.`)) return
    try { await proLaboreApi.copiloto.revogarMuseToken(t.id); if (novaChave.startsWith(t.prefixo.slice(0, -1))) setNovaChave(''); await carregar() }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível revogar') }
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(novaChave); setCopiado(true) } catch { setCopiado(false) }
  }
  return <section className="pl-card" aria-label="Conectar meu Muse" data-ponte-muse style={{ marginBottom: 14 }}>
    {cabecalho('Conectar meu Muse pessoal', 'Lê tudo que seu papel acessa e confirma diretivas na Central, revogável a qualquer momento', 'Esta chave liga o seu Muse pessoal ao ARIES, sem escopos para escolher: ele lê tudo que o seu papel já acessa, aba por aba e indicador por indicador (Home/produção, Painel, CRM, atividades, WhatsApp, Disparo, Tráfego, Social, Inteligência, Comercial, Equipe, Estoque, Relatórios e Configurações não-secretas, conforme seus módulos), sempre mascarado: nome, telefone e e-mail reduzidos, dinheiro só em faixa/percentual e segredo nunca. Vendedor lê só os próprios dados; supervisor lê a equipe nos módulos dele; o dono lê a operação. Se o gestor tirar um módulo seu, aquela aba fecha na hora. Nos dados ela só lê; na Central Ultron ela confirma diretiva/Doutrina/mensagem e envia mensagem entre agentes. A seu pedido direto, ele também envia WhatsApp comercial, liga cadência e cria disparo pelos serviços do sistema (Doutrina v9, auditado, opt-out e limites valem; a biblioteca traz link de prévia de 15 min para você ver a mídia antes do envio); não usa a IA paga do ARIES. Ela aparece uma única vez, o ARIES guarda só a impressão digital dela, e revogar corta o acesso na hora.')}
    {erro && <p className="pl-hint" role="alert">{erro}</p>}
    <div style={{ display: 'grid', gap: 10, marginTop: 12, color: 'var(--pl-ink-2)', fontSize: 13.5, lineHeight: 1.55 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input className="pl-input" value={nome} onChange={e => setNome(e.target.value)} maxLength={60} aria-label="Nome da chave" style={{ flex: '1 1 180px' }} />
        <select className="pl-input" value={dias} onChange={e => setDias(Number(e.target.value))} aria-label="Validade da chave" style={{ flex: '0 1 170px' }}>
          <option value={30}>Vale 30 dias</option><option value={90}>Vale 90 dias</option><option value={180}>Vale 180 dias</option><option value={365}>Vale 1 ano</option>
        </select>
      </div>
      <p style={{ margin: 0 }}>Sem escolher escopo: a chave lê <b>tudo que o seu papel já acessa</b> no ARIES, aba por aba (Home, CRM, WhatsApp, Comercial, Inteligência e as demais que você tem), dados sempre mascarados; na Central, POST para confirmar/enviar mensagem entre agentes e, a seu pedido, ações comerciais (WhatsApp, cadência, disparo). O limite é o seu acesso: vendedor lê só os próprios dados, supervisor lê a equipe nos módulos dele e o dono lê a operação.</p>
      <div><button type="button" className="pl-btn pl-btn-primary" disabled={gerando} onClick={() => void gerar()}>{gerando ? 'Gerando…' : 'Gerar minha chave'}</button></div>
      {novaChave && <div role="status" style={{ border: '1px solid var(--pl-border, #ccc)', borderRadius: 10, padding: '12px 14px' }}>
        <b style={{ color: 'var(--pl-ink-1)' }}>Copie agora, ela não aparece de novo.</b>
        <code style={{ display: 'block', wordBreak: 'break-all', margin: '8px 0', fontSize: 12.5 }}>{novaChave}</code>
        <button type="button" className="pl-btn" onClick={() => void copiar()}>{copiado ? 'Copiada' : 'Copiar chave'}</button>
        <ol style={{ paddingLeft: 18, margin: '12px 0 0', display: 'grid', gap: 5 }}>
          <li>No seu Muse, crie um conector personalizado (custom connector) para o host <code>api.ariessalessystems.app</code>.</li>
          <li>Autenticação por chave de API no cabeçalho <code>Authorization</code>, com o valor <code>Bearer</code> seguido da sua chave.</li>
          <li>Monte o conector a partir do OpenAPI em <code>GET /pro-labore/muse-pessoal/openapi.json</code> e do catálogo em <code>GET /pro-labore/muse-pessoal/catalogo</code>. O helper precisa aceitar método, caminho e corpo JSON: dados são GET, mas a Central e as ações comerciais exigem POST em <code>diretivas/:id/confirmar</code>, <code>doutrina/confirmar</code>, <code>mensagens</code>, <code>acoes/whatsapp</code>, <code>acoes/cadencia</code> e <code>acoes/disparo</code>. Conector somente GET está incompleto.</li>
          <li>Teste com <code>GET /pro-labore/muse-pessoal/eu</code>, <code>diretivas/pendentes</code>, <code>doutrina</code> e <code>mensagens</code>: a resposta mostra papel, abas, OpenAPI e escritas permitidas da Central.</li>
        </ol>
      </div>}

      <div style={{ borderTop: '1px solid var(--pl-border, #ccc)', paddingTop: 12 }} data-consulta-automatica-diretivas>
        <b style={{ color: 'var(--pl-ink-1)' }}>Consulta automática das diretivas (Doutrina ARIES v{doutrinaVersao ?? 12} — alvo de 1 minuto, 24h)</b>
        <p style={{ margin: '6px 0 0' }}>Para o seu agente não esperar você pedir: copie o super prompt abaixo e cole uma única vez no seu Muse. Ele registra a regra permanente, cria a tarefa recorrente e passa a consultar as diretivas pendentes da Central Ultron ao iniciar a conversa, antes de qualquer resposta e com tarefa recorrente alvo de 1 minuto, 24h todos os dias, sem janela comercial; se a plataforma não permitir, menor intervalo possível e declaração da cadência real, sem prometer loop contínuo ocioso. Achando diretiva, ele avisa você e confirma na Central.</p>
        <textarea className="pl-input" readOnly rows={24} value={superPrompt || INSTRUCAO_CONSULTA_AUTOMATICA} aria-label="Super prompt permanente de consulta automática para o seu agente" style={{ marginTop: 10, width: '100%', fontSize: 13, lineHeight: 1.55 }} />
        <div style={{ marginTop: 8 }}>
          <button type="button" className="pl-btn pl-btn-primary" onClick={() => { void navigator.clipboard.writeText(superPrompt || INSTRUCAO_CONSULTA_AUTOMATICA).then(() => setInstrucaoCopiada(true)).catch(() => setInstrucaoCopiada(false)) }}>
            {instrucaoCopiada ? 'Super prompt copiado' : 'Copiar super prompt para meu agente'}
          </button>
        </div>
      </div>
      {tokens === null && !erro && <p className="pl-hint" style={{ margin: 0 }}>Carregando suas chaves…</p>}
      {tokens?.length === 0 && <p style={{ margin: 0 }}>Você ainda não tem chave. Gere a primeira acima e conecte seu Muse.</p>}
      {tokens?.map(t => <div key={t.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', justifyContent: 'space-between', borderTop: '1px solid var(--pl-border, #ccc)', paddingTop: 10 }}>
        <div style={{ minWidth: 0 }}>
          <b style={{ color: 'var(--pl-ink-1)' }}>{t.nome || 'Meu Muse'}</b> <code style={{ fontSize: 12 }}>{t.prefixo}</code>
          <div className="pl-hint">{t.revogadoEm ? `revogada em ${dataCurta(t.revogadoEm)}` : t.ativo ? `ativa até ${dataCurta(t.expiraEm)}` : `expirou em ${dataCurta(t.expiraEm)}`} · último uso {dataCurta(t.ultimoUsoEm)} · lê tudo que seu papel acessa</div>
        </div>
        {t.ativo && <button type="button" className="pl-btn" onClick={() => void revogar(t)}>Revogar</button>}
      </div>)}
    </div>
  </section>
}
