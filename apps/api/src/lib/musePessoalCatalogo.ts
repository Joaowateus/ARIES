// Ponte ARIES <-> Muse pessoal: catálogo de leitura aba por aba (regras puras).
// Decisão do João (17/12/2026): sem escopos na chave. A chave lê TUDO que o
// papel da pessoa já acessa no ARIES, aba por aba, indicador por indicador.
// O limite é permissão de módulo + escopo de dados (próprio/equipe), checados
// no servidor a cada leitura, mais P1: nome/telefone/e-mail mascarados,
// dinheiro só em faixa/percentual, segredo nunca (nem para o dono).
// Sem importar acessos.ts (que puxa tipos do Express): nível é só comparação.
export type PermissoesPonte = Record<string, string | undefined>
const ORDEM_NIVEL: Record<string, number> = { NENHUM: 0, VER: 1, EDITAR: 2 }
const nivelAtende = (tem: string | undefined, precisa: string) => (ORDEM_NIVEL[tem ?? 'NENHUM'] ?? 0) >= (ORDEM_NIVEL[precisa] ?? 0)

export interface AbaMuse {
  chave: string
  rotulo: string
  /** Módulos (lib/acessos.ts) dos quais basta VER em um. Vazio = sempre. */
  modulos: string[]
  endpoints: string[]
  descricao: string
}

const B = '/pro-labore/muse-pessoal'
export const ABAS_MUSE: AbaMuse[] = [
  { chave: 'eu', rotulo: 'Quem sou eu', modulos: [], endpoints: [`${B}/eu`], descricao: 'Papel, escopo de dados, módulos acessíveis e validade da chave.' },
  { chave: 'central-ultron', rotulo: 'Central Ultron (diretivas e agentes)', modulos: [], endpoints: [`${B}/diretivas/pendentes`, `${B}/diretivas`, `POST ${B}/diretivas/:id/confirmar`, `POST ${B}/diretivas (só chave do dono = Ultron)`, `${B}/agentes/destinatarios`, `${B}/mensagens`, `${B}/mensagens/conversas/:conversaId`, `POST ${B}/mensagens`, `POST ${B}/mensagens/:id/responder`, `POST ${B}/mensagens/:id/confirmar`, `${B}/aprendizados`, `POST ${B}/aprendizados`, `POST ${B}/aprendizados/:id/aprovar`, `POST ${B}/aprendizados/:id/arquivar`, `${B}/doutrina`, `POST ${B}/doutrina/confirmar`, `${B}/eventos`], descricao: 'Doutrina ARIES v15 versionada (transcrição local gratuita do áudio sobre a v14 tempo real: GET /eventos com long-poll e sequência avisa na hora diretiva/mensagem entre agentes e, conforme o papel, WhatsApp comercial; Social Media só Central endereçada a ela) sobre a v13 (leitura obrigatória; confirmar a versão; desatualizado sinalizado), livro de regras (João > Ultron/Central > diretivas > agente pessoal > conversa livre), diretivas com precedência operacional e agentes conversando entre si pela Central: GET /agentes/destinatarios lista quem pode receber (papel, conectado, Doutrina confirmada) e opções PESSOA/EQUIPE/TODOS do papel; mensagem tem tipo CONVERSA/PERGUNTA/RESPOSTA/CONHECIMENTO/EXPERIENCIA/APRENDIZADO e conversaId estável, resposta em POST /mensagens/:id/responder, conversa completa em GET /mensagens/conversas/:conversaId e confirmação RECEBIDA/CONCLUIDA. Conhecimento/experiência circulam dentro do papel, sem PII/segredo; aprendizado reutilizável só com opt-in explícito e sem PII (GET/POST /aprendizados), nasce PARA_REVISAR com visibilidade PRIVADO/PAPEL/EQUIPE e só entra na base compartilhada após aprovação da gestão. Anti-spam por remetente, auditoria do dono e consulta automática das diretivas (alvo de 1 minuto, 24h todos os dias, sem janela comercial). Decidir e executar (v16): a Central existe para facilitar o trabalho da pessoa; diante de diretiva dentro do papel/consentimento, o agente decide o caminho operacional óbvio, executa, avisa a dona e confirma RECEBIDA/CONCLUIDA no prazo, sem devolver pergunta genérica — dúvida real, conflito, privacidade, segurança, opt-out, gasto, apagar/cancelar ou cliente sem pedido direto escala na hora declarando o bloqueio. Só a chave do dono cria diretiva pela ponte. Ligação-sinal (v17): chamada perdida/alerta gratuita de teste SÓ para a equipe e SÓ a chave do dono/Ultron dispara (POST /acoes/ligacao-sinal, status/histórico e kill-switch só aparecem para o dono); destino é pessoaId da equipe ativa resolvido pelo número vinculado, cliente/lead/telefone livre recusados, o agente da pessoa NÃO dispara ligação e sinal não confirma nada (confirmação é RECEBIDA/CONCLUIDA). Tetos duros 3/pessoa/dia, 20/dia, 75 no trial, intervalo de 10 min mesma pessoa/motivo, kill-switch e idempotência; provedor padrão MOCK simula e registra com zero ligação real e zero custo, Twilio só com env completa e conta trial verificada. Ligação WhatsApp real (v22): Ellen/Naiza pedem POST /acoes/ligacao-sinal canal WHATSAPP_REAL p/ lead/cliente/conversa da própria carteira (403 fora dela); nasce PENDENTE_MOTOR, worker do Ultron (chave do dono) reivindica/reporta estado real do motor; stub Evolution/OFERTADA desativado, nenhuma mensagem no lugar do toque; sem teto, opt-out/kill-switch/auditoria.' },
  { chave: 'catalogo', rotulo: 'Catálogo e capacidades', modulos: [], endpoints: [`${B}/catalogo`, `${B}/capacidades`, `${B}/definicoes`, `${B}/openapi.json`], descricao: 'Tudo que esta chave alcança, aba por aba, com fórmulas, definições e contrato OpenAPI (GET de dados + POST da Central Ultron).' },
  { chave: 'busca', rotulo: 'Busca', modulos: [], endpoints: [`${B}/busca`], descricao: 'Busca mascarada em leads, estoque, campanhas, conteúdos e equipe, conforme o papel.' },
  { chave: 'home', rotulo: 'Home / Produção', modulos: ['painel', 'crm'], endpoints: [`${B}/home`], descricao: 'Score 0–100, os 6 eixos com pesos, série, percentil anônimo e fila do dia.' },
  { chave: 'painel', rotulo: 'Painel da operação', modulos: ['painel'], endpoints: [`${B}/painel`], descricao: 'Demanda, funil da operação, origem das vendas e projeção do mês.' },
  { chave: 'crm', rotulo: 'CRM / Funil', modulos: ['crm'], endpoints: [`${B}/crm`, `${B}/crm/leads/:id`, `${B}/funil`, `${B}/crm/pendencias-vendas`, `POST ${B}/acoes/crm/mover-etapa`, `POST ${B}/acoes/crm/vincular-venda`, `POST ${B}/acoes/crm/lead-historico`, `POST ${B}/acoes/crm/corrigir-pendencias`], descricao: 'Carteira, etapas, conversão com denominador e leads mascarados com filtros. Doutrina v10: a pedido direto da dona (pedidoDona: true), o agente mexe no CRM/funil da própria carteira dela (mover etapa, vincular venda confirmada, criar lead histórico numérico VENDA-ANO-#### sem inventar nome/telefone, corrigir pendências da base do ano), com histórico de etapa e auditoria, sem apagar nada; diretiva da Central sozinha não autoriza. Pendências em GET /crm/pendencias-vendas?ano=2026.' },
  { chave: 'atividades', rotulo: 'Atividades, agenda e follow-up', modulos: ['agenda', 'crm'], endpoints: [`${B}/atividades`], descricao: 'Tarefas, follows e atividades com prazo, vencidas e concluídas.' },
  { chave: 'whatsapp', rotulo: 'WhatsApp / Assistente', modulos: ['assistente'], endpoints: [`${B}/whatsapp`, `${B}/whatsapp/conversas/:id`, `${B}/whatsapp/conversas/:id/mensagens`, `${B}/eventos`, `POST ${B}/acoes/whatsapp/aprovacao`, `POST ${B}/acoes/whatsapp`, `POST ${B}/acoes/whatsapp/sanear`, `${B}/acoes/whatsapp/resposta-automatica`, `POST ${B}/acoes/whatsapp/resposta-automatica/ativar-todos`, `POST ${B}/acoes/whatsapp/resposta-automatica/politica`, `POST ${B}/acoes/whatsapp/resposta-automatica/kill-switch`, `POST ${B}/acoes/whatsapp/resposta-automatica`, `POST ${B}/acoes/whatsapp/resposta-automatica/motor-registro`, `POST ${B}/acoes/cadencia`, `${B}/acoes/midias`], descricao: 'Conversas por estado, espera/SLA e histórico integral paginado da própria carteira (Doutrina v15: total, cursorAnterior/cursorPosterior, texto sem corte, IDs e timestamps, recibo ACEITA/ENTREGUE/LIDA/REPRODUZIDA ou DESCONHECIDO, mídia áudio/imagem/vídeo/documento/figurinha com previaUrl temporária de 15 min revalidada na abertura e transcrição do áudio gratuita e local — fila no Postgres, worker faster-whisper small em português no servidor da operação; estado PENDENTE/PROCESSANDO/CONCLUIDA/FALHA/INDISPONIVEL e texto em midia.transcricao.texto quando concluída; sem worker, fica PENDENTE e o arquivo sai pela prévia, nunca inventar o conteúdo). Tempo real em GET /eventos?desde=<sequência>&esperaSegundos=25 (long-poll, retomada por sequência sem perder; mensagem nova, recibo, mídia, transcrição, diretiva e mensagem entre agentes; o servidor não acorda agente parado, a consulta periódica reconcilia). Histórico é o persistido no ARIES: a Evolution não sincroniza histórico antigo (syncFullHistory desligado). A pedido direto da dona (pedidoDona: true), o agente envia WhatsApp comercial texto/mídia para lead/conversa da carteira dela e liga cadência (v23: primeiro POST /acoes/whatsapp/aprovacao emite aprovacaoToken assinado pelo servidor, uso único, amarrado a identidade/número/conversa/hash/idempotência; envio sem token/divergente recusado, replay não reenvia, assinatura em texto livre recusada, dono por número alheio só com emNomeDePessoaId registrado; auditado, opt-out vale). Saneamento em POST /acoes/whatsapp/sanear (pedidoDona; padrão dry-run com saúde real das sessões — CONECTADO stale/inconsistente nunca confiável, caída pede repareamento com a pessoa —, conversas sem lead, duplicidades lead/equipe; aplicar:true só vincula conversa→lead no match inequívoco DDD+8 na mesma carteira, sem enviar mensagem, sem reparear, sem fundir/apagar). Resposta automática (v25): política global do dono ativa todos os usuários com WhatsApp comercial, inclusive o João, sem autorização individual (POST /acoes/whatsapp/resposta-automatica/ativar-todos, só chave do dono, idempotente/auditado, preserva kill-switch/horário/tetos) ou opt-in da própria pessoa (v24); política ativa com sessão stale fica pendenteAtivacao — execução só com sessão saudável/comprovada, robô interno não cede e nada finge saudável —, horário/tetos/kill-switch, escopo seguro sem preço/condição/estoque (fora disso escala), aprovação automática amarrada a política/versão+gatilho+hash, claim único agente x robô interno (robô cede só executando no horário, um responde só), opt-out barra e aviso ao agente pessoal/Central a cada resposta/escalação. Saúde/horário/motor (v28): sessão sem evento >60min é ATENCAO não comprovada e >6h STALE; podeExecutarAgora reflete janela/dias/fuso; motor reserva registra claim ator MOTOR (só dono, idempotente, mascarado/hash, tetos, aviso Central, sem envio pelo servidor). Biblioteca em GET /acoes/midias com previaUrl/capaPreviaUrl (link temporário de 15 min, Doutrina v9): mostrar à dona antes de enviar, nunca mandar o link ao cliente.' },
  { chave: 'disparo', rotulo: 'Disparo', modulos: ['disparo'], endpoints: [`${B}/disparo`, `POST ${B}/acoes/disparo`, `POST ${B}/acoes/disparo/:id/controlar`, `${B}/acoes/midias`], descricao: 'Campanhas e agregados de entrega, resposta, opt-out e falha. A pedido direto da dona, o agente cria/prepara/inicia disparo no escopo do papel dela pelo motor existente (janela, opt-out, anti-ban e aprovação valem). Biblioteca em GET /acoes/midias com previaUrl/capaPreviaUrl (link temporário de 15 min, Doutrina v9) para a dona ver o arquivo antes de aprovar.' },
  { chave: 'trafego', rotulo: 'Tráfego', modulos: ['trafego'], endpoints: [`${B}/trafego`], descricao: 'Agregados Meta por campanha/conjunto/anúncio, gasto em faixa, sem token.' },
  { chave: 'social-app', rotulo: 'Social Media — aplicativo', modulos: ['socialMedia'], endpoints: [`${B}/social-app`, `${B}/social-app/pautas`, `${B}/social-app/pautas/:id`, `${B}/social-app/calendario`, `${B}/social-app/atendimento`, `${B}/social-app/conversas/:id`, `${B}/social-app/desempenho`, `${B}/social-app/referencias`, `POST ${B}/acoes/social/pautas`, `POST ${B}/acoes/social/pautas/:id/atualizar`, `POST ${B}/acoes/social/pautas/:id/mover`, `POST ${B}/acoes/social/pautas/:id/agendar`, `POST ${B}/acoes/social/conversas/:id/responder`], descricao: 'Aplicativo do Social Media (Doutrina v11): produção/pautas, calendário editorial, atendimento (Direct/comentários), análise de desempenho e referências, conforme os módulos SM (análise/produção/atendimento). A pedido direto da dona (pedidoDona: true) e módulo COMPLETO, o agente cria/edita/move/agenda pauta e responde conversa social pelo serviço existente, com auditoria; aprovação continua do gestor quando a regra está ligada. Só a chave SOCIAL_MEDIA (e a do dono) alcança esta aba.' },
  { chave: 'social', rotulo: 'Social Media — informações do sistema', modulos: ['socialMedia'], endpoints: [`${B}/social`], descricao: 'Informações Social Media do sistema: contas da operação, mídias publicadas, alcance/interações do período, conteúdos/pautas e conversas sociais agregadas, sem token. Para a chave SOCIAL_MEDIA, só a conta da operação (nunca contas pessoais da equipe).' },
  { chave: 'conhecimento', rotulo: 'Base de conhecimento (Central de Conhecimento)', modulos: ['copiloto'], endpoints: [`${B}/conhecimento`, `${B}/conhecimento/busca`, `${B}/conhecimento/indicadores`, `${B}/conhecimento/indicadores/:id`, `${B}/conhecimento/verbete/:id/versoes`], descricao: 'Base de conhecimento do sistema (Doutrina v12), a mesma da Central de Conhecimento: topo/fontes, busca no índice (conhecimento comercial aprovado, dicionário de métricas, pautas/posts sociais, estoque e demais fontes que o papel já vê nas telas, com a regra fina de cada fonte; anotações nunca vão à IA), fichas de indicadores que o papel vê e histórico de versões de verbete ativo. Para a chave SOCIAL_MEDIA vale sem limitação dentro do papel social quando o módulo Conhecimento está liberado: verbetes aprovados, indicadores do papel, pautas e posts; CRM, vendas, financeiro, tráfego/Meta e WhatsApp comercial continuam fora (403 e nem listados).' },
  { chave: 'inteligencia', rotulo: 'Inteligência / Desenvolvimento', modulos: ['copiloto'], endpoints: [`${B}/inteligencia`, `${B}/briefing`, `${B}/indicadores`, `${B}/gargalos`, `${B}/playbook`, `${B}/anotacoes`, `${B}/evolucao`, `${B}/estudos`], descricao: 'Briefing, gargalos, playbook, evolução, estudos e anotações autorizadas.' },
  { chave: 'comercial', rotulo: 'Comercial / Vendas', modulos: ['vendas', 'financeiro'], endpoints: [`${B}/comercial`, `${B}/vendas-ano`], descricao: 'Vendas e comissões mascaradas, valores em faixa/percentual (P1). Base do ano inteiro em GET /vendas-ano?ano=2026: vendedor só as próprias vendas (nunca as da equipe), gestão a equipe/pessoa conforme o papel; cada venda traz lead vinculado (etapa/estágio/origem) ou pendência SEM_LEAD/FORA_DE_VENDA.' },
  { chave: 'equipe', rotulo: 'Equipe', modulos: ['vendedores'], endpoints: [`${B}/equipe`], descricao: 'Produção pessoa a pessoa para quem tem escopo de equipe.' },
  { chave: 'estoque', rotulo: 'Estoque / Produtos', modulos: ['crm', 'socialMedia'], endpoints: [`${B}/estoque`], descricao: 'Motos em estoque por modelo (bruto e canônico da lista fechada)/ano/cor, dias paradas, preço em faixa, foto/vídeo reais da vitrine por unidade DISPONIVEL atrás de ESTOQUE_FOTO_PONTE=1 (fotoUrl = capa, fotos = galeria, videoUrl = vídeo, URLs da própria API; sem mídia = null/[] e qualidadeCadastro.disponivelSemFoto conta onde falta upload; flag desligada = nenhum campo novo), qualidade do cadastro (sem placa/ano/modelo fora da lista, só contagens) e demanda × estoque do período.' },
  { chave: 'relatorios', rotulo: 'Relatórios', modulos: ['indicadores', 'painel'], endpoints: [`${B}/relatorios`], descricao: 'Funil mensal, metas de etapa e recomendações agregadas.' },
  { chave: 'configuracoes', rotulo: 'Configurações', modulos: ['configuracoes'], endpoints: [`${B}/configuracoes`], descricao: 'Ajustes não-secretos e integrações só como configurado sim/não.' },
]
export const abaMuse = (chave: string) => ABAS_MUSE.find(a => a.chave === chave)

export interface AcessoPonte {
  papel: string // DONO | SUPERVISOR | VENDEDOR | SOCIAL_MEDIA
  escopoDados: 'PROPRIO' | 'EQUIPE' | 'SOCIAL'
  permissoes: PermissoesPonte
  sdr?: boolean
  funcao?: string | null
  /** Níveis SM relidos do banco a cada pedido (só papel SOCIAL_MEDIA). */
  smNiveis?: Record<string, string | undefined>
}

/** Abas que a chave SOCIAL_MEDIA pode sequer listar (Doutrina v12: + base de conhecimento). */
export const ABAS_SOCIAL_MEDIA = ['eu', 'central-ultron', 'catalogo', 'busca', 'social-app', 'social', 'conhecimento', 'estoque'] as const
const nivelSMAtende = (tem: string | undefined, minimo: 'LEITURA' | 'COMPLETO') =>
  ({ SEM_ACESSO: 0, LEITURA: 1, COMPLETO: 2 }[tem ?? 'SEM_ACESSO'] ?? 0) >= ({ LEITURA: 1, COMPLETO: 2 }[minimo])

/**
 * Níveis SM que valem NA PONTE (v12): análise/produção/atendimento e
 * conhecimento conforme o banco, estoque no máximo LEITURA e todo o resto
 * forçado a SEM_ACESSO — mesmo que exista nível amplo gravado, CRM/vendas/
 * tráfego/financeiro/dashboard/agenda/reuniões/anotações nunca abrem para a
 * chave social. Conhecimento liberado = base de conhecimento sem limitação
 * dentro do papel social (a regra fina de cada fonte continua valendo).
 */
export function niveisPonteSM(salvos: Record<string, string | undefined>): Record<string, 'COMPLETO' | 'LEITURA' | 'SEM_ACESSO'> {
  const vale = (m: string) => (salvos[m] === 'COMPLETO' || salvos[m] === 'LEITURA' ? salvos[m] as 'COMPLETO' | 'LEITURA' : 'SEM_ACESSO' as const)
  return {
    analise: vale('analise'), producao: vale('producao'), atendimento: vale('atendimento'), conhecimento: vale('conhecimento'), aries: vale('aries'),
    estoque: salvos.estoque === 'SEM_ACESSO' ? 'SEM_ACESSO' : 'LEITURA',
    crm: 'SEM_ACESSO', vendas: 'SEM_ACESSO', trafego: 'SEM_ACESSO', financeiro: 'SEM_ACESSO',
    dashboard: 'SEM_ACESSO', agenda: 'SEM_ACESSO', reunioes: 'SEM_ACESSO', anotacoes: 'SEM_ACESSO',
  }
}

export interface ResultadoAcessoAba { disponivel: boolean; motivo: string | null; restricao: string | null }

/**
 * A chave não tem escopo próprio: vale o papel. Dono lê a operação; supervisor
 * lê a equipe nos módulos que acessa; vendedor/SDR só o permitido, só o dele.
 */
export function acessoAbaMuse(chave: string, a: AcessoPonte): ResultadoAcessoAba {
  const aba = abaMuse(chave)
  if (!aba) return { disponivel: false, motivo: 'Aba desconhecida.', restricao: null }
  if (a.papel === 'DONO') return { disponivel: true, motivo: null, restricao: null }
  if (a.papel === 'SOCIAL_MEDIA') {
    // Isolamento duro (v12): só Social Media + base de conhecimento + Central, mesmo que uma
    // permissão antiga/ampla exista no banco. CRM, comercial, WhatsApp,
    // disparo, tráfego, equipe, financeiro e configurações nem listam.
    const n = a.smNiveis ?? {}
    const algumSocial = ['analise', 'producao', 'atendimento'].some(m => nivelSMAtende(n[m], 'LEITURA'))
    const disponivel =
      ['eu', 'central-ultron', 'catalogo', 'busca'].includes(chave) ? true
      : chave === 'social-app' ? algumSocial
      : chave === 'social' ? nivelSMAtende(n.analise, 'LEITURA') || algumSocial
      : chave === 'conhecimento' ? nivelSMAtende(n.conhecimento, 'LEITURA')
      : chave === 'estoque' ? nivelSMAtende(n.estoque, 'LEITURA')
      : false
    return disponivel
      ? { disponivel: true, motivo: null, restricao: 'Só informações Social Media.' }
      : { disponivel: false, motivo: 'Seu acesso é só Social Media: esta aba não faz parte dele.', restricao: null }
  }
  if (chave === 'social-app') return { disponivel: false, motivo: 'O aplicativo Social Media é do papel Social Media (e do dono).', restricao: null }
  const temModulo = aba.modulos.length === 0 || aba.modulos.some(m => nivelAtende(a.permissoes[m], 'VER'))
  if (chave === 'equipe') {
    if (a.escopoDados !== 'EQUIPE') return { disponivel: false, motivo: 'Seu acesso mostra só os seus dados, não os da equipe.', restricao: null }
    if (a.papel === 'SUPERVISOR' || temModulo) return { disponivel: true, motivo: null, restricao: null }
    return { disponivel: false, motivo: 'Seu acesso não inclui Vendedores.', restricao: null }
  }
  if (chave === 'comercial') {
    // A própria produção a pessoa já vê na Home/Dashboard; valores sempre em
    // faixa (P1) e SDR nunca vê valor de venda/comissão, só quantidade.
    if (temModulo || a.escopoDados === 'PROPRIO') {
      return { disponivel: true, motivo: null, restricao: a.sdr ? 'SDR: só quantidades, sem valores.' : 'Valores em faixa/percentual (P1).' }
    }
    return { disponivel: false, motivo: 'Seu acesso não inclui Vendas nem Financeiro.', restricao: null }
  }
  if (!temModulo) return { disponivel: false, motivo: `Seu acesso não inclui ${aba.rotulo}. Peça ao gestor para liberar o módulo.`, restricao: null }
  return { disponivel: true, motivo: null, restricao: a.escopoDados === 'PROPRIO' ? 'Só os seus dados.' : null }
}

/** pessoaId pedido: próprio só ele mesmo; equipe pode pedir pessoa ou EQUIPE. */
export function pessoaIdPermitido(escopoDados: 'PROPRIO' | 'EQUIPE' | 'SOCIAL', propria: string | null, solicitada: unknown): boolean {
  if (solicitada === undefined || solicitada === null || solicitada === '') return true
  if (escopoDados === 'EQUIPE') return typeof solicitada === 'string'
  return solicitada === propria
}

// ---------- P1: máscaras e faixas (a IA nunca vê o dado em claro) ----------

/** "Ana Maria Dias" -> "Ana D."; nome único fica só o primeiro nome. */
export function mascararNome(nome: string | null | undefined): string | null {
  if (!nome) return null
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return null
  return partes.length === 1 ? partes[0] : `${partes[0]} ${partes[partes.length - 1][0].toUpperCase()}.`
}

/** Só os 2 últimos dígitos: "** ****-**34". */
export function mascararTelefone(tel: string | null | undefined): string | null {
  if (!tel) return null
  const d = tel.replace(/\D/g, '')
  return d.length >= 2 ? `** ****-**${d.slice(-2)}` : '** ****-****'
}

export function mascararEmail(email: string | null | undefined): string | null {
  if (!email || !email.includes('@')) return null
  const [local, dominio] = email.split('@')
  return `${(local[0] ?? '*').toLowerCase()}***@${dominio.toLowerCase()}`
}

const CORTES_FAIXA = [0, 500, 1000, 2500, 5000, 7500, 10000, 15000, 20000, 30000, 50000, 75000, 100000, 150000, 250000, 500000, 1000000]
const rotuloCorte = (v: number) => (v >= 1000000 ? `${String(v / 1000000).replace('.', ',')} mi` : v >= 1000 ? `${String(v / 1000).replace('.', ',')} mil` : String(v))

export interface FaixaMonetaria {
  unidade: 'faixa_monetaria'; moeda: 'BRL'; faixa: string; minimo: number; maximo: number | null
}
/** Dinheiro para a IA só em faixa (P1): nunca o valor exato, nem do dono. */
export function faixaMonetaria(valor: number | null | undefined): FaixaMonetaria | { estado: 'sem_dados'; valor: null } {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return { estado: 'sem_dados', valor: null }
  const v = Math.abs(valor)
  let i = 0
  while (i < CORTES_FAIXA.length - 1 && v >= CORTES_FAIXA[i + 1]) i++
  const minimo = CORTES_FAIXA[i]
  const maximo = i < CORTES_FAIXA.length - 1 ? CORTES_FAIXA[i + 1] : null
  const faixa = maximo === null ? `acima de ${rotuloCorte(minimo)}`
    : minimo === 0 ? `até ${rotuloCorte(maximo)}`
    : minimo >= 1000 && maximo < 1000000 ? `${String(minimo / 1000).replace('.', ',')}–${String(maximo / 1000).replace('.', ',')} mil`
    : `${rotuloCorte(minimo)}–${rotuloCorte(maximo)}`
  return { unidade: 'faixa_monetaria', moeda: 'BRL', faixa: valor < 0 ? `-${faixa}` : faixa, minimo, maximo }
}

/** Percentual sempre com numerador/denominador; sem base = sem_dados. */
export function percentual(numerador: number, denominador: number) {
  if (!denominador) return { valor: null, unidade: 'percentual' as const, numerador, denominador, amostra: denominador, estado: 'sem_dados' as const }
  return {
    valor: Math.round((numerador / denominador) * 1000) / 10, unidade: 'percentual' as const,
    numerador, denominador, amostra: denominador,
    estado: denominador < 10 ? ('amostra_pequena' as const) : ('ok' as const),
  }
}

// ---------- Parâmetros comuns: período, limite, cursor ----------

export const PERIODOS_MUSE = ['hoje', 'ontem', '7d', '30d', '90d', 'mes', 'mes_anterior'] as const
const OFFSET_BELEM = 3 * 3600e3
const inicioDiaBelem = (d: Date) => {
  const local = new Date(d.getTime() - OFFSET_BELEM)
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + OFFSET_BELEM)
}
export interface PeriodoMuse { tipo: string; de: Date; ate: Date; fuso: 'America/Belem' }
export function resolverPeriodoMuse(tipo: unknown, agora = new Date(), padrao = '30d'): PeriodoMuse | null {
  const t = tipo === undefined || tipo === null || tipo === '' ? padrao : String(tipo)
  if (!(PERIODOS_MUSE as readonly string[]).includes(t)) return null
  const hoje = inicioDiaBelem(agora)
  const DIA = 24 * 3600e3
  const local = new Date(agora.getTime() - OFFSET_BELEM)
  const inicioMes = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) + OFFSET_BELEM)
  const inicioMesAnterior = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 1, 1) + OFFSET_BELEM)
  switch (t) {
    case 'hoje': return { tipo: t, de: hoje, ate: agora, fuso: 'America/Belem' }
    case 'ontem': return { tipo: t, de: new Date(hoje.getTime() - DIA), ate: hoje, fuso: 'America/Belem' }
    case '7d': return { tipo: t, de: new Date(hoje.getTime() - 6 * DIA), ate: agora, fuso: 'America/Belem' }
    case '90d': return { tipo: t, de: new Date(hoje.getTime() - 89 * DIA), ate: agora, fuso: 'America/Belem' }
    case 'mes': return { tipo: t, de: inicioMes, ate: agora, fuso: 'America/Belem' }
    case 'mes_anterior': return { tipo: t, de: inicioMesAnterior, ate: inicioMes, fuso: 'America/Belem' }
    default: return { tipo: '30d', de: new Date(hoje.getTime() - 29 * DIA), ate: agora, fuso: 'America/Belem' }
  }
}

/** limite 1–100 (padrão 25); fora disso é erro, nunca truncar em silêncio. */
export function limiteMuse(entrada: unknown): number | null {
  if (entrada === undefined || entrada === null || entrada === '') return 25
  const n = Number(entrada)
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null
}

export interface CursorMuse { criadoEm: string; id: string }
export const codificarCursorMuse = (c: CursorMuse) => Buffer.from(JSON.stringify(c), 'utf8').toString('base64url')
export function decodificarCursorMuse(entrada: unknown): CursorMuse | null | 'invalido' {
  if (entrada === undefined || entrada === null || entrada === '') return null
  try {
    const c = JSON.parse(Buffer.from(String(entrada), 'base64url').toString('utf8')) as CursorMuse
    if (typeof c.id !== 'string' || typeof c.criadoEm !== 'string' || Number.isNaN(Date.parse(c.criadoEm))) return 'invalido'
    return c
  } catch { return 'invalido' }
}
/** Filtro Prisma para paginação estável (criadoEm desc, id desc). */
export const filtroCursorMuse = (c: CursorMuse | null) => (c
  ? { OR: [{ criadoEm: { lt: new Date(c.criadoEm) } }, { criadoEm: new Date(c.criadoEm), id: { lt: c.id } }] }
  : {})

/** Fecha uma lista buscada com limite+1 em itens + proximoCursor. */
export function paginarMuse<T extends { id: string; criadoEm: Date }>(linhas: T[], limite: number) {
  const temMais = linhas.length > limite
  const itens = temMais ? linhas.slice(0, limite) : linhas
  const ultimo = itens[itens.length - 1]
  return { itens, temMais, proximoCursor: temMais && ultimo ? codificarCursorMuse({ criadoEm: ultimo.criadoEm.toISOString(), id: ultimo.id }) : null }
}

// ---------- Definições: fórmula/meta de cada indicador (o "?" do card) ----------

export interface DefinicaoMuse { chave: string; aba: string; rotulo: string; definicao: string; formula: string; fonte: string }
export const DEFINICOES_MUSE: DefinicaoMuse[] = [
  { chave: 'diretiva_ultron', aba: 'central-ultron', rotulo: 'Diretiva da Central Ultron', definicao: 'Ordem operacional do Ultron (centro do sistema) para a pessoa, equipe ou todos. Status por destinatário: pendente, recebida, concluída, cancelada; vencida = pendente/recebida com prazo passado (derivada).', formula: 'Precedência: João > Ultron/Central > diretivas do sistema > agente pessoal > conversa livre. Confirmar recebimento ao avisar a pessoa e conclusão ao cumprir. V16: a diretiva já traz a decisão para facilitar o trabalho; o agente decide o caminho operacional óbvio e executa no prazo, sem devolver pergunta genérica nem esperar novo pedido — bloqueio real se declara e escala na hora.', fonte: 'UltronDiretiva / UltronDiretivaDestinatario' },
  { chave: 'regras_corporativas_agentes', aba: 'central-ultron', rotulo: 'Livro de regras corporativas dos agentes', definicao: 'Obediência corporativa a João/Ultron, informação do sistema primeiro na Central, conflito escala para João/Ultron, privacidade/isolamento por papel, proibido inventar número, decidir e executar (v16: a Central facilita o trabalho; agente que atrasa, só repassa dúvida ou não executa atrapalha a usuária e a atividade comercial — executa o caminho óbvio dentro do papel/consentimento e confirma no prazo, bloqueio real escala na hora), WhatsApp comercial destravado a pedido direto da dona (ações auditadas, opt-out/anti-ban), sinal para qualquer número do sistema pelo Ultron/dono (v19) e sinal WhatsApp liberado para a vendedora (v20: Ellen/Naiza, só WHATSAPP_EVOLUTION+emergencia:true, só própria carteira, nunca Twilio/telefone livre/equipe, opt-out/tetos/kill-switch/auditoria, OFERTADA sem confirmar toque/atendimento) e liberdade pessoal fora do corporativo preservada.', formula: 'Texto completo no campo livroRegras de catalogo, briefing e diretivas da ponte.', fonte: 'lib/centralUltron.ts LIVRO_REGRAS_CORPORATIVAS' },
  { chave: 'consulta_automatica_diretivas', aba: 'central-ultron', rotulo: 'Consulta automática das diretivas (alvo 1 minuto, 24h)', definicao: 'O agente pessoal consulta as diretivas pendentes ao iniciar conversa, antes de qualquer resposta e com alvo de verificar a cada 1 minuto; fora de atividade, tarefa recorrente com alvo de 1 minuto, 24h todos os dias, sem janela comercial; se a plataforma não permitir, menor intervalo possível e declarar a cadência real. Limite honesto: se a plataforma não permitir 1 minuto, vale o menor intervalo possível e o agente declara a cadência real, sem prometer loop contínuo ocioso. Achando diretiva aberta, avisa a pessoa, confirma recebimento, cumpre e confirma conclusão. Esperar a pessoa pedir descumpre a Doutrina ARIES v8.', formula: 'GET /pro-labore/muse-pessoal/diretivas/pendentes (leve, só a própria linha; proximaConsultaEm = alvo de 1 minuto) + detalhe em /diretivas; confirmar RECEBIDA/CONCLUIDA em /diretivas/:id/confirmar; super prompt em consultaAutomatica.instrucaoPronta.', fonte: 'lib/centralUltron.ts CONSULTA_AUTOMATICA_DIRETIVAS / SUPER_PROMPT_AGENTE_ARIES' },
  { chave: 'mensagem_agente', aba: 'central-ultron', rotulo: 'Mensagem agente↔agente', definicao: 'Canal mediado pela Central entre agentes (v13), auditado e por papel: destinatários/opções em GET /agentes/destinatarios; vendedor/SDR/Social Media para uma pessoa, supervisor/dono também equipe/todos. Tipo conversa/pergunta/resposta/conhecimento/experiência/aprendizado, conversaId estável, resposta na mesma conversa e confirmação; anti-spam e dono vê a auditoria.', formula: 'GET /agentes/destinatarios; POST /mensagens envia; GET /mensagens e /mensagens/conversas/:conversaId leem; POST /mensagens/:id/responder responde; POST /mensagens/:id/confirmar confirma. Não é WhatsApp para pessoa.', fonte: 'UltronMensagemAgente' },
  { chave: 'aprendizado_agente', aba: 'central-ultron', rotulo: 'Aprendizado entre agentes (opt-in, sem PII)', definicao: 'Conhecimento/experiência reutilizável registrado por um agente somente com opt-in explícito da pessoa e declaração sem PII. Nasce PARA_REVISAR, com categoria e visibilidade PRIVADO/PAPEL/EQUIPE; só APROVADO pela gestão entra na base compartilhada conforme o papel. Sem opt-in, nada da conversa pessoal vira aprendizado.', formula: 'POST /aprendizados {titulo, conteudo, categoria, visibilidade, optIn:true, semPii:true} ou campo aprendizado na mensagem; GET /aprendizados lê conforme papel; gestão aprova em POST /aprendizados/:id/aprovar.', fonte: 'UltronAprendizadoAgente' },
  { chave: 'destinatarios_agentes', aba: 'central-ultron', rotulo: 'Agentes destinatários e opções', definicao: 'Lista de agentes que podem receber mensagem pela Central, com papel, conectado (chave ativa), versão da Doutrina confirmada/desatualizado e opções de alvo permitidas para quem pergunta.', formula: 'GET /agentes/destinatarios (filtros papel e somenteConectados=1); enviar com alvoTipo PESSOA + pessoaId, ou EQUIPE/TODOS se supervisor/dono.', fonte: 'Vendedor / MusePessoalToken / UltronDoutrinaConfirmacao' },
  { chave: 'ligacao_sinal', aba: 'central-ultron', rotulo: 'Ligação WhatsApp real por fila do motor (v22, sem teto)', definicao: 'v22: ligação WhatsApp REAL por fila do motor Baileys na VM do Ultron. Dono/Ultron: qualquer registro do sistema (equipe, lead, cliente, conversa) + Twilio/mock só equipe. Vendedora (Ellen/Naiza): só canal WHATSAPP_REAL e só lead/cliente/conversa da própria carteira (403 fora dela), nunca Twilio/telefone livre/equipe. A solicitação nasce PENDENTE_MOTOR (ainda não tocou); o worker do Ultron, com a chave do dono, reivindica (worker/claim), disca no motor da vendedora/dono e reporta (worker/:id/report) CONECTANDO/TOCANDO/ATENDIDA/RECUSADA/SEM_RESPOSTA/FALHA_MOTOR com states/endReason/tocou. Stub Evolution desativado: OFERTADA nunca mais nasce e nenhuma mensagem substitui o toque; legado WHATSAPP_EVOLUTION+emergencia:true migra p/ a fila. Mensagem pós-ligação só explícita e após o resultado terminal. Sem teto (v21), opt-out barra, kill-switch/idempotência/auditoria. Status/kill/worker só do dono; consulta GET /acoes/ligacao-sinal/:id p/ dono ou quem pediu.', formula: 'POST /acoes/ligacao-sinal {leadId|clienteId|conversaId (vendedora: própria carteira; dono também pessoaId), motivo, idempotenciaChave, canal:WHATSAPP_REAL, enviarMensagemPosLigacao?+mensagemPosLigacao?} -> PENDENTE_MOTOR; worker (chave do dono): POST /acoes/ligacao-sinal/worker/claim {workerId, motores?} e POST /acoes/ligacao-sinal/worker/:id/report {workerId, estado, states?, endReason?, tocou?, callId?}; GET /acoes/ligacao-sinal/:id consulta; GET status e kill-switch só dono. WhatsApp sem teto; kill WHATSAPP_SINAL_DESLIGADA=1.', fonte: 'LigacaoSinal / LigacaoSinalConfig' },
  { chave: 'score_home', aba: 'home', rotulo: 'Score de produção', definicao: 'Nota 0–100 do dia; faixas: 85+ excelente, 70+ bom, 50+ atenção, abaixo crítico. Esperado 75 (60 nos primeiros 30 dias).', formula: 'Média ponderada dos eixos com amostra; eixo sem dados sai e o peso é redistribuído.', fonte: 'HomeScoreDia' },
  { chave: 'eixos_home', aba: 'home', rotulo: 'Eixos do score', definicao: 'Conversão peso 25, Atividade 20, Follow-up 20, Resposta 15, Organização 10, Constância 10.', formula: 'Cada eixo 0–100 pelas regras da Home de produção aprovadas em 15/12/2026.', fonte: 'HomeScoreDia.eixos' },
  { chave: 'sla_resposta', aba: 'home', rotulo: 'SLA de primeira resposta', definicao: 'Primeira resposta humana em até 5 minutos, seg–sáb 8h–18h; relógio pausa fora do horário. Robô não conta.', formula: 'Conversas com primeira resposta humana ≤5 min comerciais ÷ conversas com primeira resposta humana.', fonte: 'AssistenteMensagem.primeiraRespostaHumana' },
  { chave: 'conversao_etapa', aba: 'crm', rotulo: 'Conversão por etapa', definicao: 'Quantos avançaram de uma etapa para a seguinte, sempre com numerador e denominador.', formula: 'Leads que entraram na etapa seguinte ÷ leads que entraram na etapa, no período.', fonte: 'LeadEstagioHistorico / Lead.etapa' },
  { chave: 'lead_parado', aba: 'crm', rotulo: 'Lead parado', definicao: 'Lead aberto sem movimento além do prazo da etapa; 30+ dias é base fria.', formula: 'Hoje − última atualização do lead aberto.', fonte: 'Lead.atualizadoEm' },
  { chave: 'follow_vencido', aba: 'atividades', rotulo: 'Follow-up vencido', definicao: 'Follow pendente com prazo já passado.', formula: 'LeadFollow PENDENTE com agendadoPara < agora.', fonte: 'LeadFollow' },
  { chave: 'espera_whatsapp', aba: 'whatsapp', rotulo: 'Espera no WhatsApp', definicao: 'Conversa aguardando vendedor e há quanto tempo espera.', formula: 'Status AGUARDANDO_VENDEDOR; espera = agora − aguardandoVendedorEm.', fonte: 'AssistenteConversa' },
  { chave: 'disparo_taxas', aba: 'disparo', rotulo: 'Taxas do disparo', definicao: 'Entrega, resposta, opt-out e falha por campanha, sempre com denominador.', formula: 'Destinatários por status ÷ destinatários da campanha.', fonte: 'DisparoDestinatario' },
  { chave: 'cpl_trafego', aba: 'trafego', rotulo: 'Custo por lead (faixa)', definicao: 'Gasto Meta em faixa dividido pelos leads do período; sem atribuição completa, declarar cobertura.', formula: 'Gasto do período (faixa P1) ÷ leads; CPL exato nunca sai para a IA.', fonte: 'TrafegoInsightDiario' },
  { chave: 'social_alcance', aba: 'social', rotulo: 'Alcance social', definicao: 'Alcance, interações e seguidores por dia sincronizado do Instagram.', formula: 'Soma dos snapshots diários do período.', fonte: 'SocialMediaSnapshotDiario' },
  { chave: 'social_media_agente', aba: 'social-app', rotulo: 'Agente pessoal do Social Media (v12)', definicao: 'A chave SOCIAL_MEDIA conecta igual à das demais pessoas (card Conectar meu Muse pessoal em Meu ARIES e nas Preferências do SM, gerar/revogar chave, super prompt) e lê o aplicativo SM (produção/pautas, calendário, atendimento, desempenho, referências), as informações sociais do sistema (contas da operação, mídias, alcance, conteúdos) e a base de conhecimento (Central de Conhecimento), mais Central Ultron/Doutrina/mensagens e busca filtrada social — sem limitação dentro do papel social. CRM, comercial/vendas, WhatsApp comercial, disparo, tráfego, equipe, financeiro e configurações retornam 403 e não são listados.', formula: 'Módulos SM relidos a cada pedido: análise/produção/atendimento/conhecimento conforme nível; estoque só leitura quando liberado; demais módulos SM são ignorados na ponte. Ações só a pedido direto da dona (pedidoDona: true) com módulo COMPLETO e auditoria.', fonte: 'SmMembro / SmPermissao / MusePessoalToken' },
  { chave: 'base_conhecimento', aba: 'conhecimento', rotulo: 'Base de conhecimento (Central de Conhecimento)', definicao: 'A mesma base da tela Central de Conhecimento, pela ponte: topo/fontes, busca no índice com a regra fina de cada fonte (verbetes aprovados do conhecimento comercial, dicionário de métricas/indicadores que o papel vê, pautas e posts sociais, estoque e demais fontes do papel; anotações nunca vão à IA), fichas de indicadores e versões de verbete ativo. Sem limitação dentro do papel: o que a pessoa vê na Central, o agente dela lê aqui; fonte fora do papel nem aparece.', formula: 'GET /conhecimento, /conhecimento/busca?q=, /conhecimento/indicadores, /conhecimento/indicadores/:chave e /conhecimento/verbete/:id/versoes; Social Media exige módulo Conhecimento liberado (LEITURA+).', fonte: 'CentralDocumento / AssistenteConhecimento / fichas de métricas' },
  { chave: 'social_pauta_aprovacao', aba: 'social-app', rotulo: 'Pauta: agendar × aprovar', definicao: 'Mover para APROVACAO envia ao gestor quando a regra de aprovação está ligada; AGENDADO só com pauta completa e, com a regra ligada, aprovação prévia do gestor. O agente do Social Media nunca aprova a própria pauta.', formula: 'POST /acoes/social/pautas/:id/mover e /agendar com pedidoDona: true; pendências de publicação (data, legenda, mídia) retornam 409.', fonte: 'SmPauta / SmPermissao.aprovacaoGestor' },
  { chave: 'indice_inteligencia', aba: 'inteligencia', rotulo: 'Índice do dia', definicao: 'Índice de desenvolvimento do briefing diário, com gargalo e plano.', formula: 'Gerado pelo Copiloto a partir dos fatos do dia; a ponte só lê, não gera.', fonte: 'CopilotoDia' },
  { chave: 'vendido_pago', aba: 'comercial', rotulo: 'Vendido × pago', definicao: 'Vendido é venda confirmada; pago é comissão/pró-labore já pagos. Valores só em faixa (P1).', formula: 'Contagem e faixa das vendas CONFIRMADA no período; pago = com pagamento vinculado.', fonte: 'Venda / PagamentoComissao' },
  { chave: 'vendas_ano', aba: 'comercial', rotulo: 'Base de vendas do ano (isolada)', definicao: 'Todas as vendas do ano da própria pessoa (vendedor nunca vê venda de outra pessoa; gestão vê equipe/pessoa conforme o papel), cada uma com lead vinculado em VENDA/FECHADO ou pendência explícita. Venda confirmada sem lead ganha lead histórico numérico VENDA-ANO-####, sem nome/telefone inventados e origem DESCONHECIDA.', formula: 'GET /vendas-ano?ano=AAAA; pendências em GET /crm/pendencias-vendas?ano=AAAA; correção só a pedido da dona em POST /acoes/crm/corrigir-pendencias.', fonte: 'Venda / Lead (vendaId)' },
  { chave: 'crm_agente_pedido_dona', aba: 'crm', rotulo: 'CRM/funil pelo agente, a pedido da dona', definicao: 'O agente pessoal move etapa, vincula venda, cria lead histórico e corrige pendências somente a pedido direto da dona (pedidoDona: true), só na carteira dela conforme o papel, com histórico de etapa e auditoria. Diretiva da Central sozinha avisa a pessoa; quem autoriza mexer é ela.', formula: 'POST /acoes/crm/mover-etapa, /vincular-venda, /lead-historico, /corrigir-pendencias; módulo CRM EDITAR; vínculo cruzado vira exceção, nunca é quebrado; nada é apagado.', fonte: 'Lead / LeadEstagioHistorico / MusePessoalAuditoria' },
  { chave: 'meta_mes', aba: 'comercial', rotulo: 'Meta do mês', definicao: 'Realizado em faixa e percentual da meta mensal da pessoa/operação.', formula: 'Faixa do vendido do mês ÷ meta mensal (percentual com denominador em faixa).', fonte: 'Venda / Vendedor.metaMensal / ParametroLiquidez' },
  { chave: 'demanda_estoque', aba: 'estoque', rotulo: 'Demanda × estoque por modelo', definicao: 'Leads abertos do período por modelo de interesse normalizado (lista fechada + aliases inequívocos: Titan/Fan/Start 160 = CG 160, Bros 160 = NXR 160, CB 250 = CB Twister 250, Pop = Pop 110) contra unidades DISPONIVEL do mesmo modelo canônico; semEstoque marca modelo pedido sem unidade. Ambíguo (BIZ sem cilindrada, PCX, XRE, texto livre) não classifica: vai para naoClassificados com contagem, nunca é distribuído. Social Media não vê demanda (CRM fora do papel): recebe sem_dados declarado.', formula: 'GET /estoque: demandaSemEstoque.porModelo/semEstoque/naoClassificados/semModelo; resumo.qualidadeCadastro conta sem placa/ano inválido/modelo fora da lista sem expor placa.', fonte: 'Lead.modeloInteresse / SmMotoEstoque' },
  { chave: 'estoque_parado', aba: 'estoque', rotulo: 'Moto parada', definicao: 'Dias desde a entrada da moto disponível em estoque.', formula: 'Hoje − entradaEm, só situacao DISPONIVEL/RESERVADA.', fonte: 'SmMotoEstoque' },
  { chave: 'funil_mensal', aba: 'relatorios', rotulo: 'Funil mensal', definicao: 'Leads, abordados, negociação e proposta registrados mês a mês.', formula: 'Registro mensal da operação, sem recálculo.', fonte: 'FunilMensal' },
]

/** Cobertura que ainda não existe: responder sem_dados, nunca inventar. */
export const FALTANTES_SEM_DADOS_MUSE: Array<{ chave: string; aba: string; motivo: string }> = [
  { chave: 'pos_venda', aba: 'comercial', motivo: 'Pós-venda/revisões ainda não têm entidade própria no sistema.' },
  { chave: 'temperatura_calculada', aba: 'crm', motivo: 'Temperatura só sai quando preenchida/calculada; vazia vira sem_dados.' },
  { chave: 'decisoes_trafego_registradas', aba: 'trafego', motivo: 'Decisão de tráfego aprovada/executada ainda não tem entidade própria.' },
  { chave: 'segmentos_disparo_salvos', aba: 'disparo', motivo: 'Segmento salvo formal ainda não existe; só agregados de campanha.' },
  { chave: 'social_aprovacao_pelo_agente', aba: 'social-app', motivo: 'Aprovação de pauta é do gestor; o agente SM envia para aprovação e aguarda.' },
  { chave: 'social_publicacao_imediata', aba: 'social-app', motivo: 'Publicação imediata pelo agente não existe: pauta completa e aprovada agenda e o job existente publica no horário.' },
  { chave: 'evidencias_gargalo_trechos', aba: 'inteligencia', motivo: 'Trecho de conversa como evidência de gargalo depende de pipeline próprio.' },
  { chave: 'caixa_categorias_detalhe', aba: 'comercial', motivo: 'Caixa sai agregado por categoria em faixa; lançamento a lançamento não sai para a IA.' },
]
