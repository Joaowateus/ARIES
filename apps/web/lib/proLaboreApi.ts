const BASE = process.env.NEXT_PUBLIC_API_URL_TESTE || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

function getToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('pro_labore_token')
}

export function setToken(token: string) {
  localStorage.setItem('pro_labore_token', token)
}

export function clearToken() {
  localStorage.removeItem('pro_labore_token')
  localStorage.removeItem('pro_labore_usuario')
  definirVerComoSocialMedia(false)
}

export function getUsuario(): ProLaboreUsuario | null {
  if (typeof window === 'undefined') return null
  const raw = localStorage.getItem('pro_labore_usuario')
  return raw ? JSON.parse(raw) : null
}

export function setUsuario(usuario: ProLaboreUsuario) {
  localStorage.setItem('pro_labore_usuario', JSON.stringify(usuario))
}

export type ProLaborePapel = 'DONO' | 'VENDEDOR' | 'SUPERVISOR' | 'SOCIAL_MEDIA'

// "Ver como Social Media" (tela 07): o dono navega no espaço do papel com o
// próprio token e este cabeçalho; a API aplica os mesmos filtros do papel,
// só leitura. Fica na aba do navegador (sessionStorage), não na conta.
const CHAVE_VER_COMO = 'pl_sm_ver_como'
export function verComoSocialMediaAtivo(): boolean {
  if (typeof window === 'undefined') return false
  try { return sessionStorage.getItem(CHAVE_VER_COMO) === '1' } catch { return false }
}
export function definirVerComoSocialMedia(ligado: boolean) {
  try { if (ligado) sessionStorage.setItem(CHAVE_VER_COMO, '1'); else sessionStorage.removeItem(CHAVE_VER_COMO) } catch { /* sem storage: segue sem pré-visualização */ }
}

// Financeiro: pagamentos fora das vendas, cada um com recibo numerado.
export type CategoriaFinanceira = 'SALARIO' | 'ADIANTAMENTO' | 'BONIFICACAO' | 'REEMBOLSO' | 'INVESTIMENTO' | 'CUSTO' | 'OUTRO'
export type FormaPagamentoFinanceiro = 'PIX' | 'DINHEIRO' | 'TRANSFERENCIA' | 'BOLETO' | 'CARTAO' | 'OUTRO'
export interface CategoriaFinanceiraInfo { chave: CategoriaFinanceira; rotulo: string; plural: string; equipe: boolean; titulo: string; referente: string }
export interface ItemRecibo { descricao: string; valor: number; desconto: boolean }
export interface LancamentoFinanceiro {
  id: string; categoria: CategoriaFinanceira; numero: number; vendedorId: string | null; favorecido: string; documento: string | null
  pagador: string; descricao: string; competencia: string | null; itens: ItemRecibo[]; valorTotal: number; pagoEm: string
  formaPagamento: FormaPagamentoFinanceiro | null; observacao: string | null; canceladoEm: string | null; criadoEm: string
}
export interface PessoaFinanceiro { id: string; nome: string; vende: boolean; salarioBase: number | null; documento?: string | null }
export interface PainelFinanceiro {
  mes: string; categorias: CategoriaFinanceiraInfo[]; formas: FormaPagamentoFinanceiro[]; lancamentos: LancamentoFinanceiro[]
  totais: { porCategoria: Record<CategoriaFinanceira, number>; total: number }
  vendas: { comissoes: number; proLabore: number } | null
  equipe: PessoaFinanceiro[]; pagador: string; podeEditar: boolean
}
export interface SalariosDoMes { competencia: string; pagador: string; equipe: Array<PessoaFinanceiro & { pago: { id: string; numero: number; valorTotal: number } | null }> }
export interface NovoLancamento {
  categoria: CategoriaFinanceira; vendedorId?: string | null; favorecido?: string | null; documento?: string | null; descricao?: string | null
  competencia?: string | null; itens: ItemRecibo[]; pagoEm: string; formaPagamento?: FormaPagamentoFinanceiro | null; pagador: string; observacao?: string | null
}
export type ReciboFinanceiro = LancamentoFinanceiro & { categoriaInfo: CategoriaFinanceiraInfo }

// Acessos da equipe: nível por módulo (ver lib/acessos.ts da API).
export type NivelAcesso = 'NENHUM' | 'VER' | 'EDITAR'
export type EscopoAcesso = 'PROPRIO' | 'EQUIPE'
export interface ModuloAcesso { chave: string; rotulo: string; grupo: string; descricao: string; ver?: string; niveis: NivelAcesso[] }
export interface PerfilAcesso { chave: string; rotulo: string; descricao: string; escopo: EscopoAcesso; vende: boolean; permissoes: Record<string, NivelAcesso> }
export interface AcessoEquipe { id: string; nome: string; email: string | null; documento: string | null; ativo: boolean; vende: boolean; escopo: EscopoAcesso; permissoes: Record<string, NivelAcesso>; perfil: string | null; criadoEm: string }
export interface PainelAcessos { modulos: ModuloAcesso[]; perfis: PerfilAcesso[]; acessos: AcessoEquipe[]; semLogin: { id: string; nome: string }[] }
export interface NovoAcesso { vendedorId?: string; nome?: string; email: string; documento?: string | null; senha: string; escopo: EscopoAcesso; vende: boolean; permissoes: Record<string, NivelAcesso> }

/** O login abre o módulo nesse nível? O dono abre tudo; sem o mapa, nada além do básico. */
export function temAcesso(u: Pick<ProLaboreUsuario, 'papel' | 'acessos'> | null | undefined, modulo: string, nivel: 'VER' | 'EDITAR' = 'VER'): boolean {
  if (!u) return false
  if (u.papel === 'DONO') return true
  const n = u.acessos?.[modulo]
  return nivel === 'VER' ? !!n && n !== 'NENHUM' : n === 'EDITAR'
}

export interface ProLaboreUsuario {
  id: string
  nome: string
  email: string
  papel: ProLaborePapel
  // O que esse login enxerga, módulo a módulo (o dono recebe tudo liberado).
  acessos?: Record<string, NivelAcesso>
  escopo?: EscopoAcesso
  // Social Media com ferramentas pessoais: o cadastro dele na equipe (Agenda).
  vendedorId?: string | null
  // Só existe pra quem loga como VENDEDOR/SUPERVISOR — meta mensal
  // individual, usada no lugar da meta anual no dashboard de um VENDEDOR.
  metaMensal?: number | null
  // Idem — teto de comissão individual do próprio vendedor. Necessário
  // porque quem loga como VENDEDOR não carrega a lista de Vendedor da
  // conta (só dono/supervisor veem a equipe), então sem isso não teria
  // como calcular a própria comissão potencial sem cair no padrão da
  // conta inteira.
  tetoComissaoPorVenda?: number | null
}

export interface ParametroLiquidez {
  // Pró-labore é sempre do dono, sacado de qualquer venda da operação.
  tetoProLaborePorVenda: number
  // Teto padrão de comissão, usado por vendedores sem comissão individual.
  tetoComissaoPadrao: number
  // Tetos usados só quando o lead está classificado como "R" (renegociação)
  // — substituem os dois de cima (e qualquer teto individual do vendedor)
  // na conversão em venda.
  tetoProLaboreRenegociacao: number
  tetoComissaoRenegociacao: number
  metaFaturamentoAnual: number
  // Meta mensal padrão, usada por vendedores sem meta mensal individual.
  metaMensalPadrao: number
  // Custo por lead no topo da jornada de compra — única cifra que não dá
  // pra derivar sozinho, cadastrada manualmente. Alimenta o custo por lead
  // calculado em cada etapa mais funda (FunilJourney).
  custoPorLeadTopo: number
  // Lead em Negociação/Proposta sem mudar de etapa há mais que isso (sem follow) aparece como parado.
  diasLeadParado?: number
  fraseMotivacional?: string | null
  // Limiares da Auditoria comercial da Agenda — todos parametrizáveis pela
  // tela de Configurações, nada disso é fixo no código.
  agendaLimiarBomPct: number
  agendaLimiarAtencaoPct: number
  agendaLimiarEfetividadeAltaPct: number
  agendaLimiarOscilacaoPct: number
  agendaAlertaAderenciaPct: number
  agendaAlertaDiasConsecutivos: number
  agendaAlertaQuedaEfetividadePct: number
  agendaReconhecimentoSemanas: number
  // Lista de motivos de Ocorrência, editável em Configurações — CSV numa
  // coluna só (mesmo padrão de AgendaItem.diasSemana/vendedorIds).
  motivosOcorrenciaCsv: string
  // Limiares do Plano de Crescimento (lib/planoCrescimento.ts na API) —
  // também editáveis em Configurações, pelo mesmo motivo dos limiares da
  // Agenda: o que é "ROAS saudável" varia demais de operação pra operação.
  planoRoasMinimo: number
  planoRoasSaudavel: number
  planoConversaoMinimaPct: number
  planoConversaoConsolidadaPct: number
  planoEngajamentoMinimoPct: number
  planoLeadsOrganicosMinimo: number
  planoConcentracaoMaximaLiderPct: number
}

export type TipoMetaFunilPL = 'MINIMO' | 'MAXIMO_PERDA' | 'MAXIMO_CUSTO'

export interface MetaFunilProLabore {
  id: string
  etapa: EstagioFunilPL
  metaPct: number
  metaCusto: number | null
  tipoMeta: TipoMetaFunilPL
}

export interface Vendedor {
  id: string
  nome: string
  ativo: boolean
  email?: string | null
  papel: 'VENDEDOR' | 'SUPERVISOR'
  // Falso para quem tem login mas não vende (fica fora dos seletores de venda).
  vende?: boolean
  // CPF ou CNPJ (formatado): sai nos comprovantes, recibos e ocorrências.
  documento?: string | null
  tetoComissaoPorVenda?: number | null
  metaMensal?: number | null
  criadoEm: string
}

export const ESTAGIOS_LEAD = ['LEAD', 'ABORDADO', 'NEGOCIACAO', 'PROPOSTA', 'FECHADO', 'PERDIDO'] as const
export type EstagioLead = (typeof ESTAGIOS_LEAD)[number]

// Etapas da jornada de compra (FunilJourney) — mesma ordem/nomes de
// ESTAGIOS_LEAD, sem PERDIDO (que não é uma etapa de progresso).
export const ETAPAS_FUNIL_PL = ['LEAD', 'ABORDADO', 'NEGOCIACAO', 'PROPOSTA', 'FECHADO'] as const
export type EstagioFunilPL = (typeof ETAPAS_FUNIL_PL)[number]

export const TIPOS_LEAD = ['TRAFEGO', 'ORGANICO'] as const
export type TipoLead = (typeof TIPOS_LEAD)[number]

// P = pagamento integral (tetos normais da conta) | R = renegociação (tetos
// reduzidos, configuráveis em ParametroLiquidez).
export const TIPOS_NEGOCIACAO = ['P', 'R'] as const
export type TipoNegociacao = (typeof TIPOS_NEGOCIACAO)[number]

export const AGENDA_CATEGORIAS = ['META', 'PROCESSO', 'AUDITORIA', 'PROTOCOLO', 'OUTRO', 'REUNIAO'] as const
export type AgendaCategoria = (typeof AGENDA_CATEGORIAS)[number]

export const AGENDA_TIPOS = ['UNICO', 'RECORRENTE'] as const
export type AgendaTipoItem = (typeof AGENDA_TIPOS)[number]

export interface AgendaItem {
  id: string
  usuarioId: string // id do dono da conta — dobra de "autorId" quando incluiDono
  titulo: string
  descricao?: string | null
  categoria: AgendaCategoria
  tipo: AgendaTipoItem
  data?: string | null // ISO, quando tipo === 'UNICO'
  diasSemana?: string | null // CSV "0,1,2..." (dom-sáb), quando tipo === 'RECORRENTE'
  dataInicio?: string | null
  dataFim?: string | null
  horario?: string | null // "HH:mm", opcional
  // Sem vendedorIds nem incluiDono = toda a equipe. Os dois são
  // independentes entre si — dá pra escolher vendedores específicos E o
  // dono ao mesmo tempo.
  vendedorIds?: string | null // CSV de ids de Vendedor
  incluiDono: boolean
  // Atividade externa (visita, entrega, test-drive) — exige o selo pontual
  // de localização no momento do check-in (não é rastreamento contínuo).
  exigeLocalizacao: boolean
  ativo: boolean
  criadoEm: string
  atualizadoEm: string
}

export interface AgenteInfo { status: 'CONECTADO' | 'CONECTANDO' | 'DESCONECTADO'; numero: string | null; nome: string; manhaHora: string; perfilEm?: string | null }
export interface AgenteVinculoInfo { pessoa: string; codigo: string; numero: string | null; verificadoEm: string | null; manha: boolean; alertas: boolean; link: string | null }
export interface AgentePainel { configurado: boolean; agente: AgenteInfo | null; pessoas: Array<{ pessoa: string; nome: string; papel: 'DONO' | 'VENDEDOR'; vinculo: AgenteVinculoInfo | null }> }
export interface AgenteMeu { agente: Omit<AgenteInfo, 'perfilEm'> | null; vinculo: AgenteVinculoInfo | null }

export interface AgendaTarefa {
  id: string
  titulo: string
  dia: string // ISO, meia-noite UTC do dia
  horario: string | null
  leadId: string | null
  feitaEm: string | null
  criadoEm: string
}

export interface AgendaConclusao {
  id: string
  agendaItemId: string
  autorId: string
  dataReferencia: string
  concluidoEm: string
  latitude?: number | null
  longitude?: number | null
}

export interface AgendaInicio {
  id: string
  agendaItemId: string
  autorId: string
  dataReferencia: string
  iniciadoEm: string
}

/** Perfil do cliente (19/11): como atender. */
export type PerfilCliente = 'INDECISO' | 'DETALHISTA' | 'APRESSADO' | 'NERVOSO'
export interface Lead {
  id: string
  perfilCliente?: PerfilCliente | null
  // Jornada de 10 etapas (PDF 01): nulo enquanto a conta não foi migrada.
  etapa?: EtapaJornada | null
  fase?: 'PRE_VENDA' | 'VENDA' | 'FECHAMENTO' | null
  entrouNaEtapaEm?: string | null
  formaPagamento?: 'A_VISTA' | 'FINANCIADO' | null
  situacaoCnh?: 'TEM' | 'EM_PROCESSO' | 'NAO_TEM' | null
  temEntrada?: boolean | null
  levantamentoCompleto?: boolean
  // CRM livre (Ajuste 2): o que faltava quando avançou "mesmo assim" e a temperatura (calculada ou fixada à mão).
  pendenciasEtapa?: string[]
  temperaturaManual?: Temperatura | null
  calor?: { valor: Temperatura; pontos: number; manual: boolean; motivo: string }
  // Pré-venda do robô (Ajuste 3): o que o robô está fazendo e a cadência de follow escolhida pelo vendedor.
  preVenda?: {
    robo: { codigo: 'PAUSADO' | 'COLETANDO' | 'PRONTO' | 'COM_VENDEDOR'; texto: string } | null
    cadencia: { status: 'ATIVO' | 'PAUSADO' | 'CONCLUIDO' | 'PAROU_RESPOSTA' | 'CANCELADO'; nome: string; texto: string; passo: number; total: number; proximoEm: string | null } | null
  } | null
  levantamento?: { motoId?: string | null; entradaValor?: number | null; parcelaDesejada?: number | null; prazoMeses?: number | null; troca?: string | null; cidade?: string | null; melhorHorario?: string | null; prontoEm?: string | null } | null
  revisarEtapa?: boolean
  vendaSemVisita?: boolean
  anteriorMigracao?: boolean
  destinoPerda?: string | null
  origemTipo?: string | null
  origemCampanha?: string | null
  origemLista?: string | null
  origemConfiabilidade?: string | null
  // SDR: lead que ele passou adiante (já na fase de Venda) — só a etapa e o resultado.
  somenteLeitura?: boolean
  resultado?: 'VENDIDO' | 'PERDIDO' | 'EM_ANDAMENTO'
  nomeCliente: string
  telefone?: string | null
  email?: string | null
  cpf?: string | null
  endereco?: string | null
  modeloInteresse?: string | null
  observacao?: string | null
  tipoLead?: TipoLead | null
  // Como a negociação vai ser paga — muda o teto de pró-labore/comissão
  // usado na conversão em venda. null = ainda não classificada (tratada
  // igual a P na conversão).
  tipoNegociacao?: TipoNegociacao | null
  // Quanto o cliente teria capacidade de gerar de faturamento — base do
  // indicador de oportunidade de faturamento no funil.
  valorNegociacao: number
  estagio: EstagioLead
  vendaId?: string | null
  vendedorId?: string | null
  vendedor?: { id: string; nome: string } | null
  // Origem vinda do Social Media: post (#P-..., #BIO) e canal de entrada.
  origem?: string | null
  postCode?: string | null
  canalEntrada?: string | null
  // WHATSAPP = entrou sozinho quando o contato chamou o vendedor; null = manual.
  origemCadastro?: 'WHATSAPP' | null
  // Nota do Assistente (0–100) pela conversa do WhatsApp.
  pontuacao?: number | null
  // Etiquetas da jornada calculadas pelo Assistente (QUENTE, FINANCIAMENTO...).
  etiquetas?: string[]
  criadoEm: string
  atualizadoEm: string
  fechadoEm?: string | null
  // Transições de estágio em ordem cronológica — usado pra saber QUANDO o
  // lead alcançou cada etapa (não só em que etapa está agora), necessário
  // pra filtrar o funil por período corretamente (ver dataAlcancouEtapa em
  // proLaboreFunilFiltro.tsx).
  // origem ASSISTENTE = avanço automático (com o motivo), que dá para desfazer.
  historico?: { estagioNovo: EstagioLead; criadoEm: string; origem?: 'ASSISTENTE' | null; motivo?: string | null }[]
  // Próximo follow pendente (botão Follow do card); vem no máximo um.
  follows?: FollowLead[]
  // Última conversa do WhatsApp (painel do lead), com a última mensagem já
  // sem dados pessoais.
  conversa?: { id: string; status: string; ultimaMensagemEm: string; ultima: { remetente: 'CONTATO' | 'VENDEDOR' | 'ASSISTENTE'; texto: string; criadoEm: string } | null } | null
  // Perdido: motivo, nota e temperatura (vão com o lead para a Reativação).
  motivoPerda?: MotivoPerda | null
  notaPerda?: string | null
  perdidoEm?: string | null
  temperatura?: Temperatura | null
  reativadoEm?: string | null
  reativacoes?: number
  // Quantas notas da negociação o lead tem (selo no card).
  _count?: { notas: number }
  // A próxima ligação pendente (selo do card).
  ligacoes?: Array<{ id: string; agendadaPara: string; passo: number | null; totalPassos: number | null }>
}

export interface Venda {
  id: string
  // Jornada de 10 etapas: a venda do vendedor só conta depois que o dono confirma.
  situacao?: 'CONFIRMADA' | 'AGUARDANDO_CONFIRMACAO' | 'CANCELADA'
  data: string
  valorVenda: number
  valorProLabore: number
  valorComissao?: number | null
  vendedorId?: string | null
  vendedor?: { id: string; nome: string } | null
  observacao?: string | null
  // Placa da moto (ABC1234 / ABC1D23); a mesma placa em pouco tempo avisa venda repetida.
  placa?: string | null
  // Lead do CRM ligado a esta venda (null = lançada direto, sem lead).
  lead?: { id: string; nomeCliente: string } | null
  // Moto do estoque vendida (a venda deu baixa nela).
  motoId?: string | null
  // Preenchido quando a comissão já foi paga ao vendedor.
  pagamentoComissaoId?: string | null
  pagamentoComissao?: { id: string; numero: number; pagoEm: string } | null
  // Idem pro pró-labore do dono.
  pagamentoProLaboreId?: string | null
  pagamentoProLabore?: { id: string; numero: number; pagoEm: string } | null
  criadoEm: string
}

export interface CopiaSeguranca {
  id: string; tipo: 'EXPORTACAO' | 'RESTAURACAO'; status: 'EM_ANDAMENTO' | 'CONCLUIDA' | 'ERRO'; autor: string | null; iniciadoEm: string; concluidoEm: string | null; erro: string | null
  tabelas?: number; tabelasFeitas?: number; linhas: number; bytes?: number; migracao?: string | null
  passos?: number; passosFeitos?: number; falhas?: number; ultimasFalhas?: Array<{ tabela: string; erro: string }>
  conferencia?: Array<{ tabela: string; esperadas: number; restauradas: number }> | null
  origem?: { copiaId: string; geradaEm: string; migracao: string | null; migracaoDestino: string | null }
}
export interface PontoConferencia { tipo: string; gravidade: 'alta' | 'media' | 'baixa'; texto: string; onde: 'auditoria' | 'vendas' | 'crm' }
export interface ConferenciaNumeros {
  mes: string; ate: string; divergencias: number
  pares: Array<{ chave: string; nome: string; telas: Array<{ tela: string; valor: number | null }>; bate: boolean; explicacao: string }>
  leituras: Array<{ chave: string; tela: string; valor: number | null; unidade: 'QTD' | 'PCT'; definicao: string; porQueDifere: string }>
  historico: Array<{ dia: string; divergencias: number }>
}
export interface ConferenciaMensal { geradoEm: string; meses: Array<{ mes: string; fechado: boolean; vendas: number; receita: number; pontos: PontoConferencia[] }>; pendentes: Array<{ mes: string; pontos: number; fechado: boolean }> }
export interface FechamentoMesVendas { mes: string; fechado: boolean; fechadoEm: string | null; historico: Array<{ acao: 'FECHAR' | 'REABRIR'; em: string; por: string | null }>; vendas: number; receita: number; semLead: number }
export interface MotoParaVenda { id: string; modelo: string; marca: string | null; ano: number | null; cor: string | null; versao: string | null; placa: string | null; preco: number | null; situacao: 'DISPONIVEL' | 'RESERVADA' | 'VENDIDA' }
export interface VendaParecida { id: string; data: string; valorVenda: number; placa: string | null; observacao: string | null; vendedor: string | null }

export type FormaPagamentoComissao = 'PIX' | 'DINHEIRO' | 'TRANSFERENCIA' | 'OUTRO'
// COMISSAO = comissão paga ao vendedor; PROLABORE = retirada do pró-labore do dono.
export type TipoPagamentoVenda = 'COMISSAO' | 'PROLABORE'

export interface PagamentoComissao {
  id: string
  tipo: TipoPagamentoVenda
  numero: number
  pagoEm: string
  formaPagamento: FormaPagamentoComissao | null
  observacao: string | null
  pagador: string
  // Só no pró-labore: quem recebe.
  recebedor: string | null
  valorTotal: number
  // Preenchido quando todas as vendas saíram do pagamento.
  canceladoEm: string | null
  criadoEm: string
  vendedor: { id: string; nome: string; documento?: string | null } | null
  _count?: { vendas: number }
}

export interface ComprovanteComissao extends PagamentoComissao {
  // Recibo de pró-labore: CPF/CNPJ (só dígitos) do titular, do cadastro do dono.
  documentoRecebedor?: string | null
  // `valor` = o que foi pago naquela venda (comissão ou pró-labore, conforme o tipo).
  vendas: Array<{ id: string; data: string; valorVenda: number; valor: number; valorComissao: number | null; valorProLabore: number; observacao: string | null; lead: { nomeCliente: string } | null }>
}

export interface FunilMensal {
  id: string
  mesReferencia: string
  leads: number
  abordados: number
  negociacao: number
  proposta: number
}

export type FonteGasto = 'TRAFEGO' | 'MANUAL' | 'NENHUM'
export interface GastoDoMes { mes: string; valor: number; fonte: FonteGasto; trafego: number | null; manual: number | null; diasComDados: number; atualizadoEm: string | null }

export interface GastoAnuncioMensal {
  id: string
  mesReferencia: string
  valor: number
}

export interface VendedorRanking {
  id: string
  nome: string
  quantidadeVendas: number
  receita: number
  comissaoPaga: number
}

export interface MesPainel {
  mes: number
  label: string
  ano: number
  receita: number
  // Sempre do dono; vem zerado quando quem consulta é um vendedor.
  proLaboreSacado: number
  comissaoPaga: number
  quantidadeVendas: number
  ticketMedio: number
  gastoAnuncios: number
  // De onde veio o gasto: TRAFEGO (soma real das campanhas, automático),
  // MANUAL (digitado em Indicadores) ou NENHUM.
  gastoFonte: FonteGasto
  gastoAtualizadoEm: string | null
  roas: number
  cac: number
  // Gasto do mês ÷ leads do mês (null sem gasto ou sem leads).
  custoPorLead: number | null
  funil: { leads: number; abordados: number; negociacao: number; proposta: number; fechamento: number }
  conversaoLeadVenda: number
  // Leads que chegaram a Negociação (conversa de compra), mesmo perdidos depois.
  leadsQualificados?: number
  // Perdas do mês: em que etapa o lead estava e o motivo.
  perdas?: Array<{ etapa: string; motivo: string; n: number }>
  conversaoQualificadoVenda?: number
  custoPorLeadQualificado?: number | null
  vendedores: VendedorRanking[]
}

export interface PainelProLabore {
  meses: MesPainel[]
}

export const PERIODOS_RECEITA = ['hoje', '7'] as const
export type ReceitaPeriodo = (typeof PERIODOS_RECEITA)[number]

export interface PontoReceita {
  label: string
  receita: number
  proLabore: number
  vendas: number
}

export interface ReceitaDetalhada {
  totalReceita: number
  totalProLabore: number
  totalVendas: number
  pontos: PontoReceita[]
}

export interface ErroApi extends Error { status?: number; codigo?: string; dados?: unknown }

const qpPeriodo = (inicio?: string, fim?: string) => (inicio || fim ? `?${[inicio ? `inicio=${inicio}` : '', fim ? `fim=${fim}` : ''].filter(Boolean).join('&')}` : '')
const qp = (pessoa?: string) => (pessoa ? `?pessoa=${encodeURIComponent(pessoa)}` : '')

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(path.startsWith('/pro-labore/sm/') && verComoSocialMediaAtivo() ? { 'x-ver-como': 'SOCIAL_MEDIA' } : {}),
      ...(options.headers ?? {}),
    },
  })
  // Resposta sem corpo (204, ex.: desconectar) não é JSON — antes quebrava
  // aqui e a tela ficava parada mesmo com a ação feita no servidor.
  const texto = res.status === 204 ? '' : await res.text()
  // Resposta que não é JSON (ex.: página de erro da hospedagem) não pode
  // esconder o erro real atrás de um "Unexpected token".
  let body = null
  try { body = texto ? JSON.parse(texto) : null } catch { if (res.ok) throw new Error('Resposta inválida do servidor') }
  if (!res.ok) {
    // `codigo`/`dados` deixam a tela reagir a erros específicos (ex.: pedir
    // a senha do departamento em vez de só mostrar a mensagem). O tratador
    // geral da API responde com `message`; sem nenhum dos dois, mostra o
    // status pra dar pra saber o que aconteceu.
    const erro = new Error(body?.error ?? body?.message ?? `Erro inesperado (${res.status})`) as ErroApi
    erro.status = res.status
    erro.codigo = body?.codigo
    erro.dados = body
    throw erro
  }
  return body as T
}

// Arquivo (áudio, foto) que exige login: volta como Blob; erro vem em JSON como no request.
async function requestArquivo(path: string): Promise<Blob> {
  const token = getToken()
  const res = await fetch(`${BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  if (!res.ok) {
    let body: { error?: string } | null = null
    try { body = await res.json() } catch { /* sem corpo JSON */ }
    const erro = new Error(body?.error ?? `Erro inesperado (${res.status})`) as ErroApi
    erro.status = res.status
    throw erro
  }
  return res.blob()
}

export const proLaboreApi = {
  // Ligações: lembretes, cadências e auditoria.
  ligacoes: {
    pendentes: (vendedorId?: string) => request<LigacaoComLead[]>(`/pro-labore/ligacoes/pendentes${vendedorId ? `?vendedorId=${vendedorId}` : ''}`),
    doLead: (leadId: string) => request<{ ligacoes: Ligacao[]; cadencias: Array<{ id: string; nome: string; passos: number }> }>(`/pro-labore/leads/${leadId}/ligacoes`),
    agendar: (leadId: string, data: { agendadaPara: string; instrucao?: string }) => request<Ligacao>(`/pro-labore/leads/${leadId}/ligacoes`, { method: 'POST', body: JSON.stringify(data) }),
    iniciarCadencia: (leadId: string, cadenciaId: string) => request<{ criadas: number }>(`/pro-labore/leads/${leadId}/cadencias/${cadenciaId}`, { method: 'POST' }),
    discar: (id: string) => request<Ligacao>(`/pro-labore/ligacoes/${id}/discar`, { method: 'POST' }),
    registrar: (id: string, data: RegistroLigacao) => request<{ feita: Ligacao; proxima: Ligacao | null }>(`/pro-labore/ligacoes/${id}/registrar`, { method: 'POST', body: JSON.stringify(data) }),
    cancelar: (id: string, motivo: string) => request<Ligacao>(`/pro-labore/ligacoes/${id}/cancelar`, { method: 'POST', body: JSON.stringify({ motivo }) }),
    adiar: (id: string, minutos: number) => request<Ligacao>(`/pro-labore/ligacoes/${id}/adiar`, { method: 'POST', body: JSON.stringify({ minutos }) }),
    auditoria: (dias: number, vendedorId?: string) => request<AuditoriaLigacoes>(`/pro-labore/ligacoes/auditoria?dias=${dias}${vendedorId ? `&vendedorId=${vendedorId}` : ''}`),
    cadencias: {
      listar: () => request<CadenciaLigacao[]>('/pro-labore/ligacoes/cadencias'),
      criar: (data: Omit<CadenciaLigacao, 'id' | 'criadoEm' | 'atualizadoEm'>) => request<CadenciaLigacao>('/pro-labore/ligacoes/cadencias', { method: 'POST', body: JSON.stringify(data) }),
      editar: (id: string, data: Omit<CadenciaLigacao, 'id' | 'criadoEm' | 'atualizadoEm'>) => request<CadenciaLigacao>(`/pro-labore/ligacoes/cadencias/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
      remover: (id: string) => request<{ ok: boolean }>(`/pro-labore/ligacoes/cadencias/${id}`, { method: 'DELETE' }),
    },
  },
  // Processo de atendimento: a equipe lê, o dono edita.
  processo: {
    ler: () => request<ProcessoAtendimento>('/pro-labore/processo'),
    salvar: (conteudo: ConteudoProcesso) => request<ProcessoAtendimento>('/pro-labore/processo', { method: 'PUT', body: JSON.stringify({ conteudo }) }),
  },
  // Áudio e foto das conversas do WhatsApp (escopo da conversa).
  midiasConversa: {
    arquivo: (mensagemId: string) => requestArquivo(`/pro-labore/assistente/midias/${mensagemId}`),
  },
  auth: {
    status: () => request<{ existeUsuario: boolean }>('/pro-labore/auth/status'),
    setup: (data: { nome: string; email: string; senha: string }) =>
      request<{ token: string; usuario: ProLaboreUsuario }>('/pro-labore/auth/setup', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    login: (email: string, senha: string) =>
      request<{ token: string; usuario: ProLaboreUsuario }>('/pro-labore/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, senha }),
      }),
    me: () => request<ProLaboreUsuario>('/pro-labore/auth/me'),
    recuperar: (data: { codigo: string; email: string; senha: string; nome?: string }) =>
      request<{ ok: boolean; email: string }>('/pro-labore/auth/recuperar', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },
  parametros: {
    get: () => request<ParametroLiquidez>('/pro-labore/parametros'),
    atualizar: (data: Partial<ParametroLiquidez>) =>
      request<ParametroLiquidez>('/pro-labore/parametros', { method: 'PUT', body: JSON.stringify(data) }),
  },
  funilMetas: {
    listar: () => request<MetaFunilProLabore[]>('/pro-labore/funil-metas'),
    atualizar: (etapa: EstagioFunilPL, data: { metaPct?: number; metaCusto?: number; tipoMeta?: TipoMetaFunilPL }) =>
      request<MetaFunilProLabore>(`/pro-labore/funil-metas/${etapa}`, { method: 'PUT', body: JSON.stringify(data) }),
  },
  vendedores: {
    listar: () => request<Vendedor[]>('/pro-labore/vendedores'),
    criar: (nome: string, documento?: string | null) => request<Vendedor>('/pro-labore/vendedores', { method: 'POST', body: JSON.stringify({ nome, documento: documento || null }) }),
    editar: (id: string, data: { nome?: string; documento?: string | null; ativo?: boolean; papel?: 'VENDEDOR' | 'SUPERVISOR'; tetoComissaoPorVenda?: number | null; metaMensal?: number | null }) =>
      request<Vendedor>(`/pro-labore/vendedores/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    remover: (id: string) => request<{ ok: boolean }>(`/pro-labore/vendedores/${id}`, { method: 'DELETE' }),
    concederAcesso: (id: string, data: { email: string; senha: string }) =>
      request<Vendedor>(`/pro-labore/vendedores/${id}/acesso`, { method: 'POST', body: JSON.stringify(data) }),
    revogarAcesso: (id: string) => request<Vendedor>(`/pro-labore/vendedores/${id}/acesso`, { method: 'DELETE' }),
  },
  vendas: {
    listar: (ano?: number) => request<Venda[]>(`/pro-labore/vendas${ano ? `?ano=${ano}` : ''}`),
    criar: (data: { data: string; valorVenda: number; valorProLabore: number; vendedorId?: string; valorComissao?: number; observacao?: string; placa?: string; motoId?: string; confirmarRepetida?: boolean; leadId?: string; clienteNovo?: { nomeCliente: string; telefone?: string; origemLista: 'LOJA_FISICA' | 'INDICACAO' | 'RETORNO_ESPONTANEO' }; importacaoHistorica?: boolean }) =>
      request<Venda>('/pro-labore/vendas', { method: 'POST', body: JSON.stringify(data) }),
    estoque: () => request<MotoParaVenda[]>('/pro-labore/vendas/estoque'),
    fechamentos: (ano: number) => request<FechamentoMesVendas[]>(`/pro-labore/vendas/fechamentos?ano=${ano}`),
    alterarFechamento: (mes: string, acao: 'fechar' | 'reabrir') => request<FechamentoMesVendas[]>('/pro-labore/vendas/fechamentos', { method: 'POST', body: JSON.stringify({ mes, acao }) }),
    editar: (id: string, data: { valorVenda?: number; valorProLabore?: number; vendedorId?: string | null; valorComissao?: number | null; observacao?: string; placa?: string | null; confirmarRepetida?: boolean }) =>
      request<Venda>(`/pro-labore/vendas/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    remover: (id: string) => request<{ ok: boolean }>(`/pro-labore/vendas/${id}`, { method: 'DELETE' }),
  },
  // Comissões pagas aos vendedores e retiradas do pró-labore do dono.
  pagamentosVendas: {
    pagar: (data: { tipo: TipoPagamentoVenda; vendaIds: string[]; pagoEm: string; formaPagamento?: FormaPagamentoComissao | null; observacao?: string | null; pagador?: string | null; recebedor?: string | null }) =>
      request<PagamentoComissao[]>('/pro-labore/pagamentos-vendas', { method: 'POST', body: JSON.stringify(data) }),
    desmarcar: (tipo: TipoPagamentoVenda, vendaIds: string[]) =>
      request<{ ok: boolean; desmarcadas: number }>('/pro-labore/pagamentos-vendas/desmarcar', { method: 'POST', body: JSON.stringify({ tipo, vendaIds }) }),
    listar: (tipo: TipoPagamentoVenda) => request<PagamentoComissao[]>(`/pro-labore/pagamentos-vendas?tipo=${tipo}`),
    comprovante: (id: string) => request<ComprovanteComissao>(`/pro-labore/pagamentos-vendas/${id}`),
    // CPF/CNPJ do titular que sai em todo recibo de pró-labore (só o dono).
    salvarDocumentoTitular: (documento: string) => request<{ documento: string | null }>('/pro-labore/comissoes/documento-titular', { method: 'PUT', body: JSON.stringify({ documento }) }),
  },
  funil: {
    listar: (ano?: number) => request<FunilMensal[]>(`/pro-labore/funil${ano ? `?ano=${ano}` : ''}`),
    salvar: (data: { mesReferencia: string; leads: number; abordados: number; negociacao: number; proposta: number }) =>
      request<FunilMensal>('/pro-labore/funil', { method: 'PUT', body: JSON.stringify(data) }),
  },
  gastosAnuncios: {
    listar: (ano?: number) => request<GastoAnuncioMensal[]>(`/pro-labore/gastos-anuncios${ano ? `?ano=${ano}` : ''}`),
    resumo: (ano?: number) => request<GastoDoMes[]>(`/pro-labore/gastos-anuncios/resumo${ano ? `?ano=${ano}` : ''}`),
    salvar: (data: { mesReferencia: string; valor: number }) =>
      request<GastoAnuncioMensal>('/pro-labore/gastos-anuncios', { method: 'PUT', body: JSON.stringify(data) }),
  },
  // Jornada de 10 etapas: o que falta para avançar, mudar de etapa, levantamento e perda.
  jornada: {
    checklist: (id: string) => request<ChecklistJornada>(`/pro-labore/jornada/leads/${id}/checklist`),
    mover: (id: string, etapa: EtapaJornada, contatoFora?: boolean, forcar?: boolean) => request<ChecklistJornada>(`/pro-labore/jornada/leads/${id}/etapa`, { method: 'POST', body: JSON.stringify({ etapa, contatoFora, forcar }) }),
    cadencias: () => request<CadenciaRobo[]>('/pro-labore/jornada/robo/cadencias'),
    salvarCadencias: (lista: CadenciaRobo[]) => request<CadenciaRobo[]>('/pro-labore/jornada/robo/cadencias', { method: 'PUT', body: JSON.stringify(lista) }),
    aplicarCadencia: (leadIds: string[], cadenciaId: string, inicio?: string, passos?: PassoCadenciaRobo[]) => request<{ aplicados: number; resultados: Array<{ leadId: string; ok: boolean; motivo?: string }> }>('/pro-labore/jornada/robo/cadencia', { method: 'POST', body: JSON.stringify({ leadIds, cadenciaId, inicio, passos }) }),
    mudarCadencia: (leadId: string, acao: 'pausar' | 'retomar' | 'cancelar') => request<unknown>(`/pro-labore/jornada/robo/leads/${leadId}/cadencia/${acao}`, { method: 'POST', body: '{}' }),
    robo: (leadId: string, acao: 'pausar' | 'retomar') => request<unknown>(`/pro-labore/jornada/robo/leads/${leadId}/${acao}`, { method: 'POST', body: '{}' }),
    temperatura: (id: string, temperatura: Temperatura | null) => request<{ ok: boolean }>(`/pro-labore/jornada/leads/${id}/temperatura`, { method: 'PATCH', body: JSON.stringify({ temperatura }) }),
    levantamento: (id: string, data: { modeloInteresse?: string | null; formaPagamento?: 'A_VISTA' | 'FINANCIADO' | null; situacaoCnh?: 'TEM' | 'EM_PROCESSO' | 'NAO_TEM' | null; temEntrada?: boolean | null }) =>
      request<ChecklistJornada>(`/pro-labore/jornada/leads/${id}/levantamento`, { method: 'PATCH', body: JSON.stringify(data) }),
    perda: (id: string, motivo: string, nota?: string) => request<{ ok: boolean; destino: string | null }>(`/pro-labore/jornada/leads/${id}/perda`, { method: 'POST', body: JSON.stringify({ motivo, nota }) }),
    detalhe: (id: string) => request<DetalheJornada>(`/pro-labore/jornada/leads/${id}/detalhe`),
    proposta: (id: string, data: { preco: number; entrada?: number | null; parcela?: number | null; prazo?: number | null; validade?: string | null; followEm?: string | null }) =>
      request<{ proposta: PropostaLead; mensagem: string }>(`/pro-labore/jornada/leads/${id}/proposta`, { method: 'POST', body: JSON.stringify(data) }),
    propostaEnviada: (propostaId: string) => request<{ ok: boolean }>(`/pro-labore/jornada/propostas/${propostaId}/enviada`, { method: 'POST', body: '{}' }),
    respostaProposta: (propostaId: string, resultado: 'ACEITA' | 'RECUSADA' | 'SEM_RESPOSTA') => request<{ ok: boolean }>(`/pro-labore/jornada/propostas/${propostaId}/resposta`, { method: 'POST', body: JSON.stringify({ resultado }) }),
    acao: (id: string, acao: 'visita' | 'checkin' | 'falta' | 'resultado-visita' | 'passar' | 'devolver', body: Record<string, unknown> = {}) =>
      request<{ ok: boolean; resultado: unknown }>(`/pro-labore/jornada/leads/${id}/${acao}`, { method: 'POST', body: JSON.stringify(body) }),
    rodizio: () => request<PessoaRodizio[]>('/pro-labore/jornada/rodizio'),
    credito: () => request<LeadCredito[]>('/pro-labore/jornada/credito'),
    premissas: () => request<PremissasJornada>('/pro-labore/jornada/premissas'),
    regua: () => request<ReguaCobrancaResp>('/pro-labore/atividades/regua'),
    modoRegua: (modo: 'REGISTRO' | 'ENVIO', justificativa: string) => request<ReguaCobrancaResp>('/pro-labore/atividades/regua-modo', { method: 'PUT', body: JSON.stringify({ modo, justificativa }) }),
    salvarRegua: (origem: string, d: ConfigReguaCobranca) => request<ReguaCobrancaResp>(`/pro-labore/atividades/regua/${origem}`, { method: 'PUT', body: JSON.stringify(d) }),
    conferenciaAtividades: () => request<Array<{ tipo: string; atual: number; atv: number; bate: boolean; apagadasDepois: number; semData: number; semAutor: number; semResultado: number }>>('/pro-labore/atividades/conferencia'),
    conversao: () => request<{ inicio: string; fim: string; etapas: Array<{ etapa: EtapaJornada; chegaram: number; seguiram: number; conversao: number | null }> }>('/pro-labore/jornada/conversao'),
    historicoParametros: () => request<HistoricoParametro[]>('/pro-labore/jornada/premissas/historico'),
    salvarPremissas: (d: { temposMaximos?: Partial<Record<EtapaJornada, { valor: number | null; unidade: UnidadeTempo }>>; criteriosLevantamento?: string[]; faltasAtePerda?: number; posVendaPrazos?: { entrega: number; documentacao: number; primeiraRevisao: number }; volumeMinimoDetectores?: number; metaDiariaSdr?: number | null; justificativa?: string }) =>
      request<PremissasJornada>('/pro-labore/jornada/premissas', { method: 'PUT', body: JSON.stringify(d) }),
    analise: (id: string, data: { status?: 'A_ENVIAR' | 'EM_ANALISE' | 'APROVADA' | 'RECUSADA'; validadeAte?: string | null; condicaoAprovada?: string | null; enviada?: boolean }) =>
      request<{ ok: boolean; avancou: string | null }>(`/pro-labore/jornada/analises/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    vendasAguardando: () => request<Array<{ id: string; data: string; valorVenda: number; placa: string | null; vendedor: { nome: string } | null; lead: { id: string; nomeCliente: string } | null }>>('/pro-labore/jornada/vendas/aguardando'),
    confirmarVenda: (id: string) => request<{ ok: boolean }>(`/pro-labore/jornada/vendas/${id}/confirmar`, { method: 'POST', body: '{}' }),
    cancelarVenda: (id: string, motivo: 'CANCELADA_DESISTENCIA' | 'CREDITO_NAO_LIBERADO' | 'ERRO_REGISTRO') => request<{ ok: boolean }>(`/pro-labore/jornada/vendas/${id}/cancelar`, { method: 'POST', body: JSON.stringify({ motivo }) }),
    disponivel: (vendedorId: string, disponivel: boolean) => request<PessoaRodizio[]>(`/pro-labore/jornada/rodizio/${vendedorId}`, { method: 'PUT', body: JSON.stringify({ disponivel }) }),
  },
  leads: {
    listar: (estagio?: EstagioLead) => request<Lead[]>(`/pro-labore/leads${estagio ? `?estagio=${estagio}` : ''}`),
    criar: (data: { nomeCliente: string; telefone?: string; email?: string; cpf?: string; endereco?: string; modeloInteresse?: string; observacao?: string; vendedorId?: string; tipoLead?: TipoLead; origemLista?: 'INDICACAO' | 'LOJA_FISICA' | 'RETORNO_ESPONTANEO'; tipoNegociacao?: TipoNegociacao; valorNegociacao: number; forcarDuplicado?: boolean }) =>
      request<Lead>('/pro-labore/leads', { method: 'POST', body: JSON.stringify(data) }),
    capturaWhatsapp: () => request<CapturaWhatsappCrm>('/pro-labore/leads/captura-whatsapp'),
    foraDoCrm: () => request<{ dias: number; itens: ContatoForaDoCrm[] }>('/pro-labore/assistente/fora-do-crm'),
    foraDoCrmVirarLead: (id: string) => request<{ leadId: string }>(`/pro-labore/assistente/fora-do-crm/${id}/lead`, { method: 'POST' }),
    foraDoCrmIgnorar: (id: string) => request<{ ok: boolean }>(`/pro-labore/assistente/fora-do-crm/${id}/ignorar`, { method: 'POST' }),
    editar: (id: string, data: { nomeCliente?: string; telefone?: string; email?: string; cpf?: string; endereco?: string; modeloInteresse?: string; observacao?: string; vendedorId?: string | null; tipoLead?: TipoLead | null; tipoNegociacao?: TipoNegociacao | null; valorNegociacao?: number; perfilCliente?: PerfilCliente | null }) =>
      request<Lead>(`/pro-labore/leads/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    desfazerAvanco: (id: string) => request<Lead>(`/pro-labore/leads/${id}/desfazer-avanco`, { method: 'POST' }),
    mudarEstagio: (id: string, estagio: EstagioLead, perda?: { motivoPerda: MotivoPerda; notaPerda?: string; temperatura?: Temperatura }) =>
      request<Lead>(`/pro-labore/leads/${id}/estagio`, { method: 'POST', body: JSON.stringify({ estagio, ...perda }) }),
    converter: (id: string, data: { data: string; valorVenda: number; valorProLabore: number; valorComissao?: number; observacao?: string; placa?: string; motoId?: string; confirmarRepetida?: boolean }) =>
      request<{ lead: Lead; venda: Venda }>(`/pro-labore/leads/${id}/converter`, { method: 'POST', body: JSON.stringify(data) }),
    remover: (id: string) => request<{ ok: boolean }>(`/pro-labore/leads/${id}`, { method: 'DELETE' }),
  },
  // Follow-up agendado no card do CRM (e na Reativação).
  follows: {
    contagem: () => request<{ atrasados: number; hoje: number }>('/pro-labore/follows/contagem'),
    pendentes: () => request<FollowComLead[]>('/pro-labore/follows'),
    doLead: (leadId: string) => request<FollowLead[]>(`/pro-labore/leads/${leadId}/follows`),
    agendar: (leadId: string, data: NovoFollow) => request<FollowLead>(`/pro-labore/leads/${leadId}/follows`, { method: 'POST', body: JSON.stringify(data) }),
    encerrar: (id: string, data: { status: 'FEITO' | 'CANCELADO'; resultado?: string; proximo?: NovoFollow }) =>
      request<{ feito: FollowLead; proximo: FollowLead | null }>(`/pro-labore/follows/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    // Mandar a mensagem do follow pelo WhatsApp do vendedor (conversa do sistema) e a mensagem sugerida.
    whatsapp: (id: string) => request<WhatsappDoFollow>(`/pro-labore/follows/${id}/whatsapp`),
    enviarWhatsapp: (id: string, data: { texto: string; proximo?: NovoFollow }) =>
      request<{ feito: FollowLead; proximo: FollowLead | null }>(`/pro-labore/follows/${id}/whatsapp`, { method: 'POST', body: JSON.stringify(data) }),
    // Nova análise de crédito: o cliente autorizou a nova consulta.
    reabrirCredito: (id: string) => request<{ conversaId: string; vendedorId: string }>(`/pro-labore/follows/${id}/credito/reabrir`, { method: 'POST', body: JSON.stringify({ autorizado: true }) }),
  },
  // Notas da negociação do lead (painel do card). Só o autor e o dono editam.
  notasLead: {
    doLead: (leadId: string) => request<NotaLead[]>(`/pro-labore/leads/${leadId}/notas`),
    criar: (leadId: string, texto: string) => request<NotaLead>(`/pro-labore/leads/${leadId}/notas`, { method: 'POST', body: JSON.stringify({ texto }) }),
    editar: (id: string, texto: string) => request<NotaLead>(`/pro-labore/leads/notas/${id}`, { method: 'PATCH', body: JSON.stringify({ texto }) }),
    remover: (id: string) => request<{ ok: boolean }>(`/pro-labore/leads/notas/${id}`, { method: 'DELETE' }),
  },
  // Perdidos fora do funil: motivo, temperatura, follows e reativação.
  reativacao: {
    listar: (vendedorId?: string) => request<Reativacao>(`/pro-labore/reativacao${vendedorId ? `?vendedorId=${vendedorId}` : ''}`),
    editar: (leadId: string, data: { motivoPerda?: MotivoPerda; notaPerda?: string | null; temperatura?: Temperatura | null }) =>
      request<Lead>(`/pro-labore/leads/${leadId}/reativacao`, { method: 'PATCH', body: JSON.stringify(data) }),
  },
  painel: {
    get: (ano?: number, vendedorId?: string) => {
      const params = new URLSearchParams()
      if (ano) params.set('ano', String(ano))
      if (vendedorId) params.set('vendedorId', vendedorId)
      const qs = params.toString()
      return request<PainelProLabore>(`/pro-labore/painel${qs ? `?${qs}` : ''}`)
    },
  },
  receitas: {
    porPeriodo: (periodo: ReceitaPeriodo, vendedorId?: string) => {
      const params = new URLSearchParams({ periodo })
      if (vendedorId) params.set('vendedorId', vendedorId)
      return request<ReceitaDetalhada>(`/pro-labore/receitas-periodo?${params.toString()}`)
    },
    porPeriodoCustom: (inicio: string, fim: string, vendedorId?: string) => {
      const params = new URLSearchParams({ inicio, fim })
      if (vendedorId) params.set('vendedorId', vendedorId)
      return request<ReceitaDetalhada>(`/pro-labore/receitas-periodo?${params.toString()}`)
    },
  },
  agenda: {
    itens: {
      listar: () => request<AgendaItem[]>('/pro-labore/agenda-itens'),
      criar: (data: {
        titulo: string
        descricao?: string
        categoria: AgendaCategoria
        tipo: AgendaTipoItem
        data?: string
        diasSemana?: number[]
        dataInicio?: string
        dataFim?: string
        horario?: string
        vendedorIds?: string[]
        incluiDono?: boolean
        exigeLocalizacao?: boolean
      }) => request<AgendaItem>('/pro-labore/agenda-itens', { method: 'POST', body: JSON.stringify(data) }),
      editar: (
        id: string,
        data: Partial<{
          titulo: string
          descricao: string | null
          categoria: AgendaCategoria
          tipo: AgendaTipoItem
          data: string | null
          diasSemana: number[] | null
          dataInicio: string | null
          dataFim: string | null
          horario: string | null
          vendedorIds: string[] | null
          incluiDono: boolean
          exigeLocalizacao: boolean
          ativo: boolean
        }>,
      ) => request<AgendaItem>(`/pro-labore/agenda-itens/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
      remover: (id: string) => request<{ ok: boolean }>(`/pro-labore/agenda-itens/${id}`, { method: 'DELETE' }),
      concluir: (id: string, data: string, localizacao?: { latitude: number; longitude: number }) =>
        request<{ concluido: boolean; concluidoEm?: string; latitude?: number | null; longitude?: number | null }>(`/pro-labore/agenda-itens/${id}/concluir`, { method: 'POST', body: JSON.stringify({ data, ...localizacao }) }),
      // Sinal independente da conclusão — "comecei a trabalhar nisso", sem
      // necessariamente já ter terminado. Alimenta o funil de aderência.
      iniciar: (id: string, data: string) =>
        request<{ iniciado: boolean; iniciadoEm?: string }>(`/pro-labore/agenda-itens/${id}/iniciar`, { method: 'POST', body: JSON.stringify({ data }) }),
    },
    conclusoes: {
      listar: (inicio: string, fim: string) => request<AgendaConclusao[]>(`/pro-labore/agenda-conclusoes?inicio=${inicio}&fim=${fim}`),
    },
    // Meu dia: tarefas pessoais (cada pessoa anota as suas; fora da auditoria).
    tarefas: {
      listar: (inicio: string, fim: string, atrasadas = false) => request<AgendaTarefa[]>(`/pro-labore/agenda/tarefas?inicio=${inicio}&fim=${fim}${atrasadas ? '&atrasadas=1' : ''}`),
      criar: (data: { titulo: string; dia: string; horario?: string | null; leadId?: string | null }) => request<AgendaTarefa>('/pro-labore/agenda/tarefas', { method: 'POST', body: JSON.stringify(data) }),
      editar: (id: string, data: { titulo?: string; dia?: string; horario?: string | null; feita?: boolean }) => request<AgendaTarefa>(`/pro-labore/agenda/tarefas/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
      remover: (id: string) => request<{ ok: boolean }>(`/pro-labore/agenda/tarefas/${id}`, { method: 'DELETE' }),
    },
    inicios: {
      listar: (inicio: string, fim: string) => request<AgendaInicio[]>(`/pro-labore/agenda-inicios?inicio=${inicio}&fim=${fim}`),
    },
    // Efetividade comercial por vendedor no período (conversão real do
    // funil de Leads — abordado → fechado) — complementa a aderência da
    // Agenda, que só mede se a rotina foi cumprida, não se gerou resultado.
    efetividade: {
      listar: (inicio: string, fim: string) => request<EfetividadeVendedor[]>(`/pro-labore/agenda/efetividade?inicio=${inicio}&fim=${fim}`),
    },
  },
  ocorrencias: {
    listar: (filtros?: { vendedorId?: string; tipo?: TipoOcorrencia; gravidade?: GravidadeOcorrencia; status?: StatusOcorrencia; inicio?: string; fim?: string }) => {
      const params = new URLSearchParams()
      if (filtros?.vendedorId) params.set('vendedorId', filtros.vendedorId)
      if (filtros?.tipo) params.set('tipo', filtros.tipo)
      if (filtros?.gravidade) params.set('gravidade', filtros.gravidade)
      if (filtros?.status) params.set('status', filtros.status)
      if (filtros?.inicio) params.set('inicio', filtros.inicio)
      if (filtros?.fim) params.set('fim', filtros.fim)
      const qs = params.toString()
      return request<Ocorrencia[]>(`/pro-labore/ocorrencias${qs ? `?${qs}` : ''}`)
    },
    resumo: () => request<ResumoOcorrencias>('/pro-labore/ocorrencias/resumo'),
    minhas: () => request<MinhasOcorrencias>('/pro-labore/ocorrencias/minhas'),
    sugestaoMedida: (vendedorId: string, tipo: TipoOcorrencia) =>
      request<SugestaoMedidaOcorrencia>(`/pro-labore/ocorrencias/sugestao-medida?vendedorId=${vendedorId}&tipo=${tipo}`),
    obter: (id: string) => request<Ocorrencia>(`/pro-labore/ocorrencias/${id}`),
    criar: (data: {
      vendedorId: string
      tipo: TipoOcorrencia
      motivo: string
      gravidade: GravidadeOcorrencia
      descricao: string
      anexosCsv?: string
      dataOcorrencia: string
      registradoPor: string
      planoDeCorrecao?: string
      prazoCorrecao?: string
      ocorrenciaAnteriorId?: string
    }) => request<Ocorrencia>('/pro-labore/ocorrencias', { method: 'POST', body: JSON.stringify(data) }),
    editar: (id: string, data: Partial<{
      tipo: TipoOcorrencia
      motivo: string
      gravidade: GravidadeOcorrencia
      descricao: string
      anexosCsv: string | null
      dataOcorrencia: string
      planoDeCorrecao: string | null
      prazoCorrecao: string | null
      status: StatusOcorrencia
      medidaAplicada: MedidaDisciplinar
    }>) => request<Ocorrencia>(`/pro-labore/ocorrencias/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    registrarDesfecho: (id: string, data: { resultado: 'CORRIGIDO' | 'NAO_CORRIGIDO'; encaminhamento?: 'REINCIDENTE' | 'ESCALONADA'; medidaAplicada?: MedidaDisciplinar; observacao?: string }) =>
      request<Ocorrencia>(`/pro-labore/ocorrencias/${id}/desfecho`, { method: 'POST', body: JSON.stringify(data) }),
    // O PDF é gerado no próprio navegador (ver gerarDocumentoOcorrenciaPdf em
    // lib/ocorrenciaDocumento.ts) — isso só registra no backend que o
    // documento foi emitido, pra virar carimbo de auditoria.
    marcarDocumentoGerado: (id: string) => request<Ocorrencia>(`/pro-labore/ocorrencias/${id}/documento`, { method: 'POST' }),
    registrarAssinatura: (id: string, parte: 'VENDEDOR' | 'GESTOR', assinado: boolean) =>
      request<Ocorrencia>(`/pro-labore/ocorrencias/${id}/assinatura`, { method: 'POST', body: JSON.stringify({ parte, assinado }) }),
  },
  socialMedia: {
    conta: () => request<SocialMediaConta | null>('/pro-labore/social-media/conta'),
    conectar: (accessToken: string) =>
      request<SocialMediaConta>('/pro-labore/social-media/conectar', { method: 'POST', body: JSON.stringify({ accessToken }) }),
    conectarOAuth: (code: string) =>
      request<SocialMediaConta>('/pro-labore/social-media/conectar-oauth', { method: 'POST', body: JSON.stringify({ code }) }),
    desconectar: () => request<void>('/pro-labore/social-media/conta', { method: 'DELETE' }),
    sincronizar: () => request<{ conta: SocialMediaConta; resultado: ResultadoSyncSocialMedia }>('/pro-labore/social-media/sincronizar', { method: 'POST' }),
    // Conta da empresa (usuário do sistema do Business Manager).
    conectarEmpresa: (accessToken: string | null, instagramUserId?: string) =>
      request<{ conta: SocialMediaConta; erroSync: string | null; permissoesFaltando: string[] }>('/pro-labore/social-media/conectar-empresa', {
        method: 'POST', body: JSON.stringify(accessToken ? { accessToken, instagramUserId } : { usarTokenDoTrafego: true, instagramUserId }),
      }),
    diagnosticoEmpresa: (accessToken?: string) =>
      request<DiagnosticoSocialEmpresa>('/pro-labore/social-media/diagnostico-empresa', { method: 'POST', body: JSON.stringify(accessToken ? { accessToken } : {}) }),
    sincronizacoes: () => request<SincronizacaoSocial[]>('/pro-labore/social-media/sincronizacoes'),
    avisos: () => request<AvisoSocial[]>('/pro-labore/social-media/avisos'),
    marcarAvisoLido: (id: string) => request<{ ok: boolean }>(`/pro-labore/social-media/avisos/${id}/lida`, { method: 'POST' }),
    resumo: (periodo?: { inicio: string; fim: string }, origem?: OrigemSocial) => {
      const params = new URLSearchParams()
      if (periodo) { params.set('inicio', periodo.inicio); params.set('fim', periodo.fim) }
      if (origem) params.set('origem', origem)
      const qs = params.toString()
      // Miniaturas guardadas pelo sistema vêm como caminho da API.
      return request<AnaliseSocialMedia>(`/pro-labore/social-media/resumo${qs ? `?${qs}` : ''}`).then(a => {
        if (a.conectado) for (const p of a.publicacoes) if (p.thumbnail?.startsWith('/pro-labore/')) p.thumbnail = `${BASE}${p.thumbnail}`
        return a
      })
    },
  },
  assistente: {
    config: (vendedorId?: string) =>
      request<ConfigAssistenteResposta>(`/pro-labore/assistente/config${vendedorId ? `?vendedorId=${vendedorId}` : ''}`),
    salvar: (data: { vendedorId?: string; atendimentoAutomatico?: boolean; cadastroAutomatico?: boolean; configuracao?: ConfigRoteiroAssistente }) =>
      request<AssistenteComercial>('/pro-labore/assistente/config', { method: 'PUT', body: JSON.stringify(data) }),
    conectar: (data: { vendedorId?: string; numeroPareamento?: string }) =>
      request<ConexaoAssistente>('/pro-labore/assistente/conectar', { method: 'POST', body: JSON.stringify(data) }),
    diagnostico: () => request<DiagnosticoWhatsapp>('/pro-labore/assistente/diagnostico'),
    /** Testa de verdade, reinicia sem QR e (com gerarQr) refaz a sessão com QR novo. */
    reparar: (data: { vendedorId?: string; gerarQr?: boolean; numeroPareamento?: string }) =>
      request<{ status: 'CONECTADO' | 'SESSAO_CAIDA' | 'AGUARDANDO_QR'; mensagem: string; qrBase64?: string | null; pairingCode?: string | null }>('/pro-labore/assistente/reparar', { method: 'POST', body: JSON.stringify(data) }),
    saude: (vendedorId?: string) => request<{ viva: boolean | null }>(`/pro-labore/assistente/saude${vendedorId ? `?vendedorId=${vendedorId}` : ''}`),
    reapontarAviso: (assistenteId: string) => request<{ ok: true }>(`/pro-labore/assistente/diagnostico/${assistenteId}/webhook`, { method: 'POST' }),
    desligarDuplicadas: (assistenteId: string) => request<{ desligadas: string[]; presas?: string[]; mantidas: string[] }>(`/pro-labore/assistente/diagnostico/${assistenteId}/duplicadas`, { method: 'POST' }),
    conexao: (vendedorId?: string) =>
      request<{ status: StatusAssistente; aviso?: string }>(`/pro-labore/assistente/conexao${vendedorId ? `?vendedorId=${vendedorId}` : ''}`),
    desconectar: (vendedorId?: string) =>
      request<{ ok: boolean; aviso?: string }>(`/pro-labore/assistente/config${vendedorId ? `?vendedorId=${vendedorId}` : ''}`, { method: 'DELETE' }),
    conversas: (params?: { vendedorId?: string; tipo?: TipoConversaAssistente; status?: StatusConversaAssistente; busca?: string }) => {
      const qs = new URLSearchParams()
      if (params?.vendedorId) qs.set('vendedorId', params.vendedorId)
      if (params?.tipo) qs.set('tipo', params.tipo)
      if (params?.status) qs.set('status', params.status)
      if (params?.busca) qs.set('busca', params.busca)
      const s = qs.toString()
      return request<AssistenteConversa[]>(`/pro-labore/assistente/conversas${s ? `?${s}` : ''}`)
    },
    conversa: (id: string) => request<AssistenteConversaDetalhe>(`/pro-labore/assistente/conversas/${id}`),
    enviar: (id: string, texto: string, conhecimentoId?: string) =>
      request<AssistenteMensagem>(`/pro-labore/assistente/conversas/${id}/mensagens`, { method: 'POST', body: JSON.stringify({ texto, conhecimentoId }) }),
    sugestoes: (id: string) => request<SugestoesConversa>(`/pro-labore/assistente/conversas/${id}/sugestoes`),
    sugestaoIA: (id: string) => request<SugestaoIAConversa>(`/pro-labore/assistente/conversas/${id}/sugestao-ia`, { method: 'POST' }),
    enviarMoto: (id: string, motoId: string) =>
      request<{ ok: boolean; fotos: number }>(`/pro-labore/assistente/conversas/${id}/enviar-moto`, { method: 'POST', body: JSON.stringify({ motoId }) }),
    // Simulação de financiamento: aba da loja e botão na conversa.
    simulacao: () => request<DadosSimulacaoFinanciamento>('/pro-labore/assistente/simulacao'),
    salvarSimulacao: (data: { ativa?: boolean; config?: ConfigSimulacaoFinanciamento }) =>
      request<DadosSimulacaoFinanciamento>('/pro-labore/assistente/simulacao', { method: 'PUT', body: JSON.stringify(data) }),
    previaSimulacao: (data: { config?: ConfigSimulacaoFinanciamento; valor: number; entrada?: number | null; renda?: number | null; vendedor?: string }) =>
      request<{ resultado: ResultadoSimulacaoFinanciamento; texto: string; resumo: string }>('/pro-labore/assistente/simulacao/previa', { method: 'POST', body: JSON.stringify(data) }),
    simularConversa: (id: string, data: { motoId?: string | null; valor?: number | null; entrada?: number | null; renda?: number | null; enviar?: boolean }) =>
      request<SimulacaoDaConversa>(`/pro-labore/assistente/conversas/${id}/simulacao`, { method: 'POST', body: JSON.stringify(data) }),
    // Pré-análise de crédito: ficha autorizada e a resposta de cada banco.
    credito: (id: string) => request<CreditoConversa>(`/pro-labore/assistente/conversas/${id}/credito`),
    // Ficha completa (CPF e nascimento sem máscara): cada abertura fica registrada.
    creditoCompleto: (id: string) => request<CreditoConversa>(`/pro-labore/assistente/conversas/${id}/credito/completa`),
    salvarFicha: (id: string, data: { cpf: string; nascimento?: string | null; autorizado: true }) =>
      request<CreditoConversa>(`/pro-labore/assistente/conversas/${id}/credito`, { method: 'PUT', body: JSON.stringify(data) }),
    apagarFicha: (id: string) => request<CreditoConversa>(`/pro-labore/assistente/conversas/${id}/credito`, { method: 'DELETE' }),
    novaAnalise: (id: string, dias: number) => request<CreditoConversa>(`/pro-labore/assistente/conversas/${id}/credito/nova-analise`, { method: 'POST', body: JSON.stringify({ dias }) }),
    cancelarNovaAnalise: (id: string) => request<CreditoConversa>(`/pro-labore/assistente/conversas/${id}/credito/nova-analise`, { method: 'DELETE' }),
    reabrirCredito: (id: string) => request<CreditoConversa>(`/pro-labore/assistente/conversas/${id}/credito/reabrir`, { method: 'POST', body: JSON.stringify({ autorizado: true }) }),
    salvarAnalise: (id: string, banco: string, data: { status: StatusAnaliseCredito; entrada?: number | null; prazo?: number | null; parcela?: number | null; taxa?: number | null; observacao?: string | null }) =>
      request<CreditoConversa>(`/pro-labore/assistente/conversas/${id}/credito/analises/${encodeURIComponent(banco)}`, { method: 'PUT', body: JSON.stringify(data) }),
    enviarAprovacao: (id: string, banco: string) =>
      request<CreditoConversa>(`/pro-labore/assistente/conversas/${id}/credito/analises/${encodeURIComponent(banco)}/enviar`, { method: 'POST' }),
    resumoCredito: (dias = 30) => request<ResumoCredito>(`/pro-labore/assistente/credito/resumo?dias=${dias}`),
    vitrine: () => request<DadosVitrine>('/pro-labore/assistente/vitrine'),
    loja: () => request<PreferenciasLojaAssistente>('/pro-labore/assistente/loja'),
    follow: () => request<DadosFollow>('/pro-labore/assistente/follow'),
    salvarFollow: (data: { ativo?: boolean; config?: ConfigFollow }) => request<{ ativo: boolean; config: ConfigFollow }>('/pro-labore/assistente/follow', { method: 'PUT', body: JSON.stringify(data) }),
    salvarLoja: (data: Partial<Omit<PreferenciasLojaAssistente, 'podeEditar'>>) => request<PreferenciasLojaAssistente>('/pro-labore/assistente/loja', { method: 'PUT', body: JSON.stringify(data) }),
    // Foto da vitrine (já comprimida no navegador): devolve o caminho relativo que fica na moto.
    enviarFotoMoto: (foto: Blob) =>
      request<{ caminho: string }>('/pro-labore/imagens', { method: 'POST', body: foto, headers: { 'Content-Type': 'application/octet-stream' } }).then(r => r.caminho),
    configVitrine: (data: Partial<ConfigVitrine>) => request<ConfigVitrine>('/pro-labore/assistente/vitrine/config', { method: 'PUT', body: JSON.stringify(data) }),
    criarMoto: (data: MotoVitrineEntrada) => request<{ id: string }>('/pro-labore/assistente/vitrine', { method: 'POST', body: JSON.stringify(data) }),
    editarMoto: (id: string, data: MotoVitrineEntrada) => request<{ ok: boolean }>(`/pro-labore/assistente/vitrine/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    acao: (id: string, acao: AcaoConversaAssistente) =>
      request<AssistenteConversa>(`/pro-labore/assistente/conversas/${id}/acao`, { method: 'POST', body: JSON.stringify({ acao }) }),
    resumo: (params: { vendedorId?: string; dias: number }) =>
      request<ResumoAssistente>(`/pro-labore/assistente/resumo?dias=${params.dias}${params.vendedorId ? `&vendedorId=${params.vendedorId}` : ''}`),
    simular: (data: { vendedorId?: string; configuracao?: ConfigRoteiroAssistente; estado: EstadoRoteiroAssistente | null; texto: string; nomeContato?: string }) =>
      request<SimulacaoAssistente>('/pro-labore/assistente/simular', { method: 'POST', body: JSON.stringify(data) }),
    ignorados: (vendedorId?: string) =>
      request<ContatoIgnoradoAssistente[]>(`/pro-labore/assistente/ignorados${vendedorId ? `?vendedorId=${vendedorId}` : ''}`),
    removerIgnorado: (id: string) => request<{ ok: boolean }>(`/pro-labore/assistente/ignorados/${id}`, { method: 'DELETE' }),
    // Base de conhecimento (aba Conhecimento): da conta inteira.
    conhecimento: (dias = 7) => request<BaseConhecimento>(`/pro-labore/assistente/conhecimento?dias=${dias}`),
    criarConhecimento: (data: { tipo: TipoConhecimento; titulo: string; resposta?: string; palavrasChave?: string[]; modelo?: string; etapa?: EtapaConhecimento }) =>
      request<ItemConhecimento>('/pro-labore/assistente/conhecimento', { method: 'POST', body: JSON.stringify(data) }),
    editarConhecimento: (id: string, data: Partial<{ tipo: TipoConhecimento; titulo: string; resposta: string | null; rascunho: string | null; palavrasChave: string[]; modelo: string | null; etapa: EtapaConhecimento | null; status: StatusConhecimento; validadeAte: string | null; fontesLigadas: string[] }>) =>
      request<ItemConhecimento>(`/pro-labore/assistente/conhecimento/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    juntarConhecimento: (id: string, destinoId: string) =>
      request<{ ok: boolean; destinoId: string; ocorrencias: number }>(`/pro-labore/assistente/conhecimento/${id}/juntar`, { method: 'POST', body: JSON.stringify({ destinoId }) }),
    moverOcorrencia: (data: { texto: string; deId: string; paraId: string }) =>
      request<{ movidas: number }>('/pro-labore/assistente/conhecimento/ocorrencias/mover', { method: 'POST', body: JSON.stringify(data) }),
    excluirConhecimento: (id: string) => request<{ ok?: boolean; arquivado?: boolean }>(`/pro-labore/assistente/conhecimento/${id}`, { method: 'DELETE' }),
    analisarConversas: () => request<{ lidas: number; reconhecidas: number; novasNaBase: number; semAssunto: number; ia: boolean }>('/pro-labore/assistente/conhecimento/analisar', { method: 'POST' }),
  },
  // Saúde do sistema (dono): tamanho do banco contra o limite do plano.
  sistema: {
    ambiente: () => request<{ ambiente: 'teste' | 'producao'; restauracaoPermitida: boolean }>('/pro-labore/sistema/ambiente'),
    copias: {
      listar: () => request<CopiaSeguranca[]>('/pro-labore/sistema/copias'),
      iniciar: () => request<CopiaSeguranca>('/pro-labore/sistema/copias', { method: 'POST', body: '{}' }),
      rodada: (id: string) => request<CopiaSeguranca>(`/pro-labore/sistema/copias/${id}/rodada`, { method: 'POST', body: '{}' }),
      ver: (id: string) => request<{ geradaEm: string; migracao: string | null; totalLinhas: number; bytes: number; tabelas: Array<{ nome: string; linhas: number; partes: number }> }>(`/pro-labore/sistema/copias/${id}`),
      link: (id: string) => request<{ link: string; validoAte: string }>(`/pro-labore/sistema/copias/${id}/link`, { method: 'POST', body: '{}' }),
      restaurar: (link: string, chave: string, autor: string) => request<{ id: string; sessao: string }>('/pro-labore/sistema/copias/restaurar', { method: 'POST', body: JSON.stringify({ link, chave, autor }) }),
      rodadaRestauracao: (id: string, sessao: string) => request<CopiaSeguranca>(`/pro-labore/sistema/copias/restaurar/${id}/rodada`, { method: 'POST', body: '{}', headers: { 'x-sessao-restauracao': sessao } }),
    },
    banco: () => request<SaudeBanco>('/pro-labore/sistema/banco'),
    // Migração para a jornada de 10 etapas (PDF 01): simulação, rodadas e desfazer.
    jornada: {
      simulacao: () => request<SimulacaoJornada>('/pro-labore/sistema/jornada/simulacao'),
      status: () => request<StatusJornada>('/pro-labore/sistema/jornada/status'),
      rodada: () => request<StatusJornada>('/pro-labore/sistema/jornada/rodada', { method: 'POST', body: '{}' }),
      desfazer: () => request<StatusJornada>('/pro-labore/sistema/jornada/desfazer/rodada', { method: 'POST', body: '{}' }),
    },
    // Espaço do banco: o que ocupa e o que dá para liberar (rodadas).
    espaco: () => request<EspacoBanco>('/pro-labore/sistema/espaco'),
    armazenamento: () => request<ArmazenamentoArquivos>('/pro-labore/sistema/armazenamento'),
    liberarEspaco: (acao: 'eventos' | 'imagens' | 'midias' | 'compactar' | 'vercel') => request<EspacoBanco & { rodada: { feitos: number; restantes: number } }>('/pro-labore/sistema/espaco/liberar', { method: 'POST', body: JSON.stringify({ acao }) }),
    // Importação do histórico do banco antigo (Neon): simulação e rodadas.
    conferencia: () => request<ConferenciaMensal>('/pro-labore/sistema/conferencia'),
    conferenciaNumeros: () => request<ConferenciaNumeros>('/pro-labore/sistema/conferencia-numeros'),
    auditoria: {
      ver: () => request<AuditoriaDados>('/pro-labore/sistema/auditoria'),
      vendasDoMes: (mes: string) => request<{ mes: string; vendas: VendaRevisao[]; fechadosCrm: number }>(`/pro-labore/sistema/auditoria/vendas?mes=${mes}`),
      corrigir: (corpo: { chaves: string[]; dataAntiga: string[]; inverter?: string[]; correcaoId: string | null }) => request<{ correcaoId: string; feitos: number; falhas: Array<{ chave: string; erro: string }>; restantes: string[] }>('/pro-labore/sistema/auditoria/corrigir', { method: 'POST', body: JSON.stringify(corpo) }),
      desfazer: (correcaoId: string) => request<{ restantes: number }>('/pro-labore/sistema/auditoria/desfazer', { method: 'POST', body: JSON.stringify({ correcaoId }) }),
    },
    importacaoNeon: {
      ver: () => request<ImportacaoNeon>('/pro-labore/sistema/importacao-neon'),
      simular: () => request<ImportacaoNeon>('/pro-labore/sistema/importacao-neon/simular', { method: 'POST', body: '{}' }),
      importar: () => request<ImportacaoNeon>('/pro-labore/sistema/importacao-neon/importar', { method: 'POST', body: '{}' }),
      descartar: () => request<ImportacaoNeon>('/pro-labore/sistema/importacao-neon', { method: 'DELETE' }),
    },
  },

  // Assistente Comercial — Central de Inteligência (gestão).
  intel: {
    central: (inicio?: string, fim?: string) => request<IntelCentral>(`/pro-labore/intel/central${qpPeriodo(inicio, fim)}`),
    salvarPremissas: (data: Partial<IntelPremissasEdicao>) => request<{ ok: boolean; mudancas: number }>('/pro-labore/intel/planejamento', { method: 'PUT', body: JSON.stringify(data) }),
    auditoria: (entidade?: string, entidadeId?: string) => request<IntelAuditoria[]>(`/pro-labore/intel/auditoria${entidade ? `?entidade=${entidade}${entidadeId ? `&entidadeId=${entidadeId}` : ''}` : ''}`),
    diagnosticosHistorico: () => request<IntelDiagnosticoHistorico[]>('/pro-labore/intel/diagnosticos'),
    responsaveis: () => request<{ responsaveis: Array<{ id: string; nome: string }>; indicadores: Array<{ chave: string; nome: string; melhorQuando: 'MAIOR' | 'MENOR'; unidade: string }>; departamentos: Record<IntelDepartamento, string> }>('/pro-labore/intel/responsaveis'),
    acoes: () => request<IntelAcao[]>('/pro-labore/intel/acoes'),
    criarAcao: (data: IntelAcaoNova) => request<IntelAcao>('/pro-labore/intel/acoes', { method: 'POST', body: JSON.stringify(data) }),
    editarAcao: (id: string, data: Partial<{ status: IntelStatusAcao; justificativa: string; responsavelId: string | null; prazo: string | null; prioridade: IntelSeveridade; metaEsperada: number | null; evidenciasExecucao: string | null; objetivo: string | null }>) =>
      request<IntelAcao>(`/pro-labore/intel/acoes/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    comentarAcao: (id: string, texto: string) => request<IntelAcao>(`/pro-labore/intel/acoes/${id}/comentarios`, { method: 'POST', body: JSON.stringify({ texto }) }),
    validarAcao: (id: string) => request<IntelAcao>(`/pro-labore/intel/acoes/${id}/validar`, { method: 'POST' }),
    previaRelatorio: (modulo: IntelModuloRelatorio, dia?: string) => request<IntelPrevia>(`/pro-labore/intel/relatorios/previa?modulo=${modulo}${dia ? `&dia=${dia}` : ''}`),
    confirmarRelatorio: (data: { modulo: IntelModuloRelatorio; dia: string; hash: string; observacao?: string }) => request<{ relatorio: IntelRelatorio; duplicado: boolean }>('/pro-labore/intel/relatorios', { method: 'POST', body: JSON.stringify(data) }),
    relatorios: (dias = 31) => request<IntelRelatorio[]>(`/pro-labore/intel/relatorios?dias=${dias}`),
    reuniao: (tipo: IntelTipoReuniao, inicio?: string, fim?: string) => request<IntelReuniaoPauta>(`/pro-labore/intel/reuniao?tipo=${tipo}${inicio ? `&inicio=${inicio}` : ''}${fim ? `&fim=${fim}` : ''}`),
    reunioes: () => request<IntelReuniaoRegistro[]>('/pro-labore/intel/reunioes'),
    registrarReuniao: (data: { tipo: IntelTipoReuniao; titulo: string; notas?: string; acoesIds?: string[] }) => request<IntelReuniaoRegistro>('/pro-labore/intel/reunioes', { method: 'POST', body: JSON.stringify(data) }),
    leitura: (inicio?: string, fim?: string) => request<IntelLeitura>(`/pro-labore/intel/leitura${qpPeriodo(inicio, fim)}`, { method: 'POST' }),
    leituraComentada: (inicio?: string, fim?: string) => request<{ mes: string; prazoTexto: string; comentada: PedidoPensamento | null; pedido: PedidoPensamento | null }>(`/pro-labore/intel/leitura/comentada${qpPeriodo(inicio, fim)}`),
    pensarLeitura: (inicio?: string, fim?: string) => request<PedidoPensamento>(`/pro-labore/intel/leitura/pensar${qpPeriodo(inicio, fim)}`, { method: 'POST' }),
  },
  // Copiloto Comercial: `pessoa` só vale para o dono (EQUIPE ou um vendedor).
  // Selos do menu lateral numa chamada só (ao vivo, pedidos, follows do dia, avisos do Instagram).
  barraLateral: () => request<{ aoVivo: number; pedidosReuniao: number; follows: { atrasados: number; hoje: number } | null; ligacoes: { atrasadas: number; hoje: number; agora: LigacaoAgora[] } | null; avisosSocial: string[]; disparo?: { ativo: boolean; aprovar: number } | null }>('/pro-labore/barra-lateral'),
  // Aries no WhatsApp: o número do agente (gestor) e o vínculo de cada pessoa.
  agente: {
    painel: () => request<AgentePainel>('/pro-labore/agente'),
    conectar: (data: { numeroPareamento?: string }) => request<{ status: 'CONECTADO' | 'CONECTANDO'; qrBase64?: string | null; pairingCode?: string | null }>('/pro-labore/agente/conectar', { method: 'POST', body: JSON.stringify(data) }),
    conexao: () => request<{ status: 'CONECTADO' | 'CONECTANDO' | 'DESCONECTADO' }>('/pro-labore/agente/conexao'),
    desconectar: () => request<{ ok: boolean }>('/pro-labore/agente/desconectar', { method: 'POST', body: '{}' }),
    config: (data: { nome?: string; manhaHora?: string }) => request<AgenteInfo>('/pro-labore/agente/config', { method: 'PUT', body: JSON.stringify(data) }),
    perfil: () => request<{ nome: boolean; recado: boolean; foto: boolean }>('/pro-labore/agente/perfil', { method: 'POST', body: '{}' }),
    codigo: (pessoa: string) => request<AgenteVinculoInfo>(`/pro-labore/agente/vinculos/${encodeURIComponent(pessoa)}/codigo`, { method: 'POST', body: '{}' }),
    preferencias: (pessoa: string, data: { manha?: boolean; alertas?: boolean }) => request<{ ok: boolean }>(`/pro-labore/agente/vinculos/${encodeURIComponent(pessoa)}`, { method: 'PATCH', body: JSON.stringify(data) }),
    desvincular: (pessoa: string) => request<{ ok: boolean }>(`/pro-labore/agente/vinculos/${encodeURIComponent(pessoa)}`, { method: 'DELETE' }),
    meu: () => request<AgenteMeu>('/pro-labore/agente/meu'),
    meuCodigo: () => request<AgenteVinculoInfo>('/pro-labore/agente/meu/codigo', { method: 'POST', body: '{}' }),
    meuPreferencias: (data: { manha?: boolean; alertas?: boolean }) => request<{ ok: boolean }>('/pro-labore/agente/meu', { method: 'PATCH', body: JSON.stringify(data) }),
  },
  copiloto: {
    pessoas: () => request<CpPessoa[]>('/pro-labore/copiloto/pessoas'),
    hoje: (pessoa?: string) => request<CpHoje>(`/pro-labore/copiloto/hoje${qp(pessoa)}`),
    fila: (pessoa?: string) => request<CpFila>(`/pro-labore/copiloto/fila${qp(pessoa)}`),
    hojeIA: (pessoa?: string) => request<CpHoje>(`/pro-labore/copiloto/hoje/ia${qp(pessoa)}`, { method: 'POST' }),
    atualizar: (pessoa?: string) => request<CpHoje>(`/pro-labore/copiloto/hoje/atualizar${qp(pessoa)}`, { method: 'POST', body: '{}' }),
    lido: (pessoa?: string) => request<{ ok: boolean }>(`/pro-labore/copiloto/hoje/lido${qp(pessoa)}`, { method: 'POST' }),
    feedback: (util: boolean, comentario?: string) => request<{ ok: boolean }>('/pro-labore/copiloto/hoje/feedback', { method: 'POST', body: JSON.stringify({ util, comentario }) }),
    acao: (id: string, status: CpStatusAcao) => request<CpAcao>(`/pro-labore/copiloto/acoes/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    evolucao: (pessoa?: string, dias = 30) => request<CpEvolucao>(`/pro-labore/copiloto/evolucao?dias=${dias}${pessoa ? `&pessoa=${encodeURIComponent(pessoa)}` : ''}`),
    estudos: (pessoa?: string) => request<CpEstudos>(`/pro-labore/copiloto/estudos${qp(pessoa)}`),
    buscarEstudos: (competencia: string) => request<{ adicionados: number; origem: 'WEB' | 'BIBLIOTECA'; buscaWeb: boolean; webFalhou: boolean }>('/pro-labore/copiloto/estudos/buscar', { method: 'POST', body: JSON.stringify({ competencia }) }),
    estudo: (id: string, data: { status?: CpStatusEstudo; util?: boolean | null; anotacao?: string | null }) => request<CpEstudo>(`/pro-labore/copiloto/estudos/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    conversas: (pessoa?: string) => request<{ conectado: boolean; itens: CpConversaItem[] }>(`/pro-labore/copiloto/conversas${qp(pessoa)}`),
    conversa: (id: string, pessoa?: string) => request<CpConversa>(`/pro-labore/copiloto/conversas/${id}${qp(pessoa)}`),
    sugerir: (id: string, pessoa?: string) => request<CpSugestao & { conteudos: CpConteudo[] }>(`/pro-labore/copiloto/conversas/${id}/sugestao${qp(pessoa)}`, { method: 'POST' }),
    usarSugestao: (id: string, indice: number, editada?: boolean) => request<CpSugestao>(`/pro-labore/copiloto/sugestoes/${id}/usar`, { method: 'POST', body: JSON.stringify({ indice, editada }) }),
    avaliarSugestao: (id: string, util: boolean) => request<CpSugestao>(`/pro-labore/copiloto/sugestoes/${id}/feedback`, { method: 'POST', body: JSON.stringify({ util }) }),
    chat: () => request<{ mensagens: CpMensagem[]; iaLigada: boolean }>('/pro-labore/copiloto/chat'),
    enviarChat: (texto: string) => request<{ mensagem: CpMensagem; lembrados: string[]; fontes: string[] }>('/pro-labore/copiloto/chat', { method: 'POST', body: JSON.stringify({ texto }) }),
    memoria: () => request<CpMemoria[]>('/pro-labore/copiloto/memoria'),
    criarMemoria: (tipo: CpTipoMemoria, texto: string) => request<CpMemoria>('/pro-labore/copiloto/memoria', { method: 'POST', body: JSON.stringify({ tipo, texto }) }),
    editarMemoria: (id: string, data: { texto?: string; ativa?: boolean }) => request<CpMemoria>(`/pro-labore/copiloto/memoria/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    apagarMemoria: (id: string) => request<{ ok: boolean }>(`/pro-labore/copiloto/memoria/${id}`, { method: 'DELETE' }),
    playbookPergunte: () => request<CpPlaybookSemanal | null>('/pro-labore/copiloto/pergunte/playbook'),
    gerarPlaybookPergunte: () => request<CpPlaybookSemanal>('/pro-labore/copiloto/pergunte/playbook/gerar', { method: 'POST', body: '{}' }),
    anotacoesPergunte: () => request<CpAnotacaoPergunte[]>('/pro-labore/copiloto/pergunte/anotacoes'),
    ensinarAnotacao: (id: string, ativa: boolean) => request<{ id: string; ensinando: boolean; memoriaId: string }>(`/pro-labore/copiloto/pergunte/anotacoes/${id}/ensinar`, { method: 'POST', body: JSON.stringify({ ativa }) }),
    apagarAprendizadoAnotacao: (id: string) => request<{ ok: boolean; apagado: boolean }>(`/pro-labore/copiloto/pergunte/anotacoes/${id}/aprendizado`, { method: 'DELETE' }),
    museTokens: () => request<{ tokens: CpMuseToken[]; maxAtivos: number; host: string; acesso: string; superPrompt?: string; doutrinaVersao?: number; abasDisponiveis: Array<{ chave: string; rotulo: string }> }>('/pro-labore/copiloto/pergunte/muse-tokens'),
    gerarMuseToken: (data: { nome?: string; diasValidade: number }) => request<CpMuseTokenGerado>('/pro-labore/copiloto/pergunte/muse-tokens', { method: 'POST', body: JSON.stringify(data) }),
    revogarMuseToken: (id: string) => request<{ ok: boolean; revogado: boolean }>(`/pro-labore/copiloto/pergunte/muse-tokens/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    perfil: () => request<CpPerfil & { whatsappDisponivel: boolean }>('/pro-labore/copiloto/perfil'),
    salvarPerfil: (data: Partial<Pick<CpPerfil, 'nivel' | 'minutosEstudoDia' | 'objetivo' | 'whatsappDiario'>>) => request<CpPerfil>('/pro-labore/copiloto/perfil', { method: 'PUT', body: JSON.stringify(data) }),
  },
  centralUltron: {
    painel: () => request<CentralUltronPainel>('/pro-labore/central-ultron'),
    criar: (data: { titulo: string; instrucao: string; prioridade: string; prazoEm: string | null; alvoTipo: string; pessoaId: string | null }) =>
      request<CentralUltronDiretiva>('/pro-labore/central-ultron/diretivas', { method: 'POST', body: JSON.stringify(data) }),
    cancelar: (id: string) => request<{ ok: boolean; status: string }>(`/pro-labore/central-ultron/diretivas/${encodeURIComponent(id)}/cancelar`, { method: 'POST', body: '{}' }),
    confirmar: (id: string, acao: 'RECEBIDA' | 'CONCLUIDA') =>
      request<{ diretivaId: string; status: string }>(`/pro-labore/central-ultron/diretivas/${encodeURIComponent(id)}/confirmar`, { method: 'POST', body: JSON.stringify({ acao }) }),
    enviarMensagem: (data: { assunto: string; mensagem: string; tipo: string; prioridade: string; alvoTipo: string; pessoaId: string | null }) =>
      request<{ grupoId: string; conversaId: string; mensagens: CentralUltronMensagem[] }>('/pro-labore/central-ultron/mensagens', { method: 'POST', body: JSON.stringify(data) }),
    responderMensagem: (id: string, data: { mensagem: string; tipo?: string }) =>
      request<{ grupoId: string; conversaId: string; mensagens: CentralUltronMensagem[] }>(`/pro-labore/central-ultron/mensagens/${encodeURIComponent(id)}/responder`, { method: 'POST', body: JSON.stringify(data) }),
    aprovarAprendizado: (id: string) =>
      request<CentralUltronAprendizado>(`/pro-labore/central-ultron/aprendizados/${encodeURIComponent(id)}/aprovar`, { method: 'POST', body: '{}' }),
    arquivarAprendizado: (id: string) =>
      request<CentralUltronAprendizado>(`/pro-labore/central-ultron/aprendizados/${encodeURIComponent(id)}/arquivar`, { method: 'POST', body: '{}' }),
    confirmarMensagem: (id: string, acao: 'RECEBIDA' | 'CONCLUIDA') =>
      request<{ id: string; status: string }>(`/pro-labore/central-ultron/mensagens/${encodeURIComponent(id)}/confirmar`, { method: 'POST', body: JSON.stringify({ acao }) }),
    publicarDoutrina: (data: { titulo: string; regras: string; diretrizes: string; informacoes: string }) =>
      request<CentralUltronDoutrina>('/pro-labore/central-ultron/doutrina', { method: 'POST', body: JSON.stringify(data) }),
    confirmarDoutrina: (versao: number) =>
      request<{ versaoConfirmada: number; desatualizado: boolean }>('/pro-labore/central-ultron/doutrina/confirmar', { method: 'POST', body: JSON.stringify({ versao }) }),
  },
  planoCrescimento: {
    obter: () => request<PlanoCrescimento>('/pro-labore/plano-crescimento'),
    criarAcao: (data: { pilar: ChavePilarCrescimento; texto: string }) =>
      request<ItemAcaoCrescimento>('/pro-labore/plano-crescimento/acoes', { method: 'POST', body: JSON.stringify(data) }),
    atualizarAcao: (id: string, data: { concluida?: boolean; texto?: string }) =>
      request<ItemAcaoCrescimento>(`/pro-labore/plano-crescimento/acoes/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    excluirAcao: (id: string) => request<{ ok: boolean }>(`/pro-labore/plano-crescimento/acoes/${id}`, { method: 'DELETE' }),
    historico: (meses = 6) => request<HistoricoCrescimentoMes[]>(`/pro-labore/plano-crescimento/historico?meses=${meses}`),
  },
  apresentacoes: {
    listar: () => request<ApresentacaoResumo[]>('/pro-labore/apresentacoes').then(l => l.map(comAutoria)),
    aoVivo: () => request<Array<{ id: string; titulo: string; aoVivoDesde: string | null; bloqueado: boolean; departamento: { id: string; nome: string; cor: string } | null }>>('/pro-labore/apresentacoes/ao-vivo'),
    obter: (id: string) => request<ApresentacaoDetalhe>(`/pro-labore/apresentacoes/${id}`).then(comAutoria),
    criar: (data: { titulo: string; descricao?: string; icone?: string; arvore?: ArvoreApresentacao; configuracao?: ConfiguracaoApresentacao; departamentoId?: string | null; pastaId?: string | null }) =>
      request<ApresentacaoDetalhe>('/pro-labore/apresentacoes', { method: 'POST', body: JSON.stringify(data) }).then(comAutoria),
    atualizar: (id: string, data: Partial<{
      titulo: string; descricao: string | null; icone: string | null; arvore: ArvoreApresentacao; configuracao: ConfiguracaoApresentacao
      notas: Bloco[]; lembretes: LembreteApresentacao[]; notasPrivadas: string | null; visivelEquipe: boolean
      destino: { departamentoId: string | null; pastaId: string | null }
    }>) => request<{ versao: number; atualizadoEm: string }>(`/pro-labore/apresentacoes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    excluir: (id: string) => request<null>(`/pro-labore/apresentacoes/${id}`, { method: 'DELETE' }),
    pedir: (id: string, cancelar = false) =>
      request<ApresentacaoDetalhe>(`/pro-labore/apresentacoes/${id}/pedir`, { method: 'POST', body: JSON.stringify({ cancelar }) }).then(comAutoria),
    decidir: (id: string, decisao: 'APROVAR' | 'RECUSAR', motivo?: string) =>
      request<ApresentacaoDetalhe>(`/pro-labore/apresentacoes/${id}/decisao`, { method: 'POST', body: JSON.stringify({ decisao, motivo }) }).then(comAutoria),
    pendencias: () => request<{ pedidos: number }>('/pro-labore/apresentacoes/pendencias'),
    salvarMinhaNota: (id: string, texto: string) =>
      request<{ ok: boolean }>(`/pro-labore/apresentacoes/${id}/minha-nota`, { method: 'PUT', body: JSON.stringify({ texto }) }),
    definirAoVivo: (id: string, ativo: boolean) =>
      request<ApresentacaoDetalhe>(`/pro-labore/apresentacoes/${id}/ao-vivo`, { method: 'POST', body: JSON.stringify({ ativo }) }).then(comAutoria),
    enviarPalco: (id: string, palco: PalcoApresentacao) =>
      request<{ ok: boolean }>(`/pro-labore/apresentacoes/${id}/palco`, { method: 'PUT', body: JSON.stringify(palco) }),
    espectadores: (id: string) => request<EspectadorApresentacao[]>(`/pro-labore/apresentacoes/${id}/espectadores`),
    // Espera segurada: o servidor só responde quando algo mudar (ou em ~8s).
    estado: (id: string, versao: number, palcoVersao: number, aoVivo: boolean) =>
      request<EstadoPollApresentacao>(`/pro-labore/apresentacoes/${id}/estado?versao=${versao}&palcoVersao=${palcoVersao}&aoVivo=${aoVivo ? 1 : 0}&espera=1`),
    // A transmissão (SSE) é lida com fetch + stream no hook da tela, porque
    // EventSource não deixa mandar o cabeçalho de autorização.
    urlTransmissao: (id: string) => `${BASE}/pro-labore/apresentacoes/${id}/transmissao`,
    token: () => getToken(),
  },
  reunioesOrg: {
    estrutura: () => request<EstruturaReunioes>('/pro-labore/reunioes-departamentos'),
    criarDepartamento: (data: { nome: string; descricao?: string; cor?: string; senha: string }) =>
      request<{ id: string; nome: string }>('/pro-labore/reunioes-departamentos', { method: 'POST', body: JSON.stringify(data) }),
    atualizarDepartamento: (id: string, data: Partial<{ nome: string; descricao: string | null; cor: string; senha: string }>) =>
      request<{ ok: boolean }>(`/pro-labore/reunioes-departamentos/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    excluirDepartamento: (id: string) => request<null>(`/pro-labore/reunioes-departamentos/${id}`, { method: 'DELETE' }),
    entrar: (id: string, senha: string) =>
      request<{ ok: boolean }>(`/pro-labore/reunioes-departamentos/${id}/entrar`, { method: 'POST', body: JSON.stringify({ senha }) }),
    criarPasta: (data: { nome: string; departamentoId: string | null; paiId?: string | null }) =>
      request<{ id: string; nome: string }>('/pro-labore/reunioes-pastas', { method: 'POST', body: JSON.stringify(data) }),
    moverPasta: (id: string, paiId: string | null) => request<{ ok: boolean }>(`/pro-labore/reunioes-pastas/${id}`, { method: 'PUT', body: JSON.stringify({ paiId }) }),
    renomearPasta: (id: string, nome: string) => request<{ ok: boolean }>(`/pro-labore/reunioes-pastas/${id}`, { method: 'PUT', body: JSON.stringify({ nome }) }),
    excluirPasta: (id: string) => request<null>(`/pro-labore/reunioes-pastas/${id}`, { method: 'DELETE' }),
    permissoes: () => request<PermissaoApresentador[]>('/pro-labore/reunioes-permissoes'),
    definirPermissao: (vendedorId: string, modo: ModoApresentador) =>
      request<{ ok: boolean }>(`/pro-labore/reunioes-permissoes/${vendedorId}`, { method: 'PUT', body: JSON.stringify({ modo }) }),
  },
  reunioes: {
    listar: (tipo?: TipoReuniao) => request<ReuniaoResumo[]>(`/pro-labore/reunioes${tipo ? `?tipo=${tipo}` : ''}`),
    criar: (data: { titulo: string; tipo?: TipoReuniao; data?: string; duracaoSegundos?: number; nomeArquivoOriginal?: string; transcricao?: string }) =>
      request<Reuniao>('/pro-labore/reunioes', { method: 'POST', body: JSON.stringify(data) }),
    obter: (id: string) => request<ReuniaoDetalhe>(`/pro-labore/reunioes/${id}`),
    atualizar: (id: string, data: Partial<{ titulo: string; tipo: TipoReuniao; transcricao: string }>) =>
      request<Reuniao>(`/pro-labore/reunioes/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    excluir: (id: string) => request<{ ok: boolean }>(`/pro-labore/reunioes/${id}`, { method: 'DELETE' }),
  },
  notas: {
    // pastaId: undefined = sem filtro de pasta; '' = raiz (sem pasta); string = dentro daquela pasta.
    listar: (params?: { reuniaoId?: string; categoria?: CategoriaNota; pastaId?: string }) => {
      const qs = new URLSearchParams()
      if (params?.reuniaoId) qs.set('reuniaoId', params.reuniaoId)
      if (params?.categoria) qs.set('categoria', params.categoria)
      if (params?.pastaId !== undefined) qs.set('pastaId', params.pastaId)
      const s = qs.toString()
      return request<Nota[]>(`/pro-labore/notas${s ? `?${s}` : ''}`)
    },
    criar: (data: { titulo?: string; conteudo?: string; blocos?: Bloco[]; icone?: string | null; categoria?: CategoriaNota; reuniaoId?: string; pastaId?: string | null }) =>
      request<Nota>('/pro-labore/notas', { method: 'POST', body: JSON.stringify(data) }),
    atualizar: (id: string, data: Partial<{ titulo: string; conteudo: string; blocos: Bloco[]; icone: string | null; categoria: CategoriaNota; pastaId: string | null }>) =>
      request<Nota>(`/pro-labore/notas/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    excluir: (id: string) => request<{ ok: boolean }>(`/pro-labore/notas/${id}`, { method: 'DELETE' }),
  },
  // Imagens dos mapas mentais: devolve o endereço público (absoluto).
  imagens: {
    // Vai o arquivo em binário puro (sem base64) pra não perder qualidade
    // nem esbarrar no limite de tamanho do JSON.
    enviar: (arquivo: Blob) =>
      request<{ caminho: string }>('/pro-labore/imagens', { method: 'POST', body: arquivo, headers: { 'Content-Type': 'application/octet-stream' } }).then(r => `${BASE}${r.caminho}`),
  },
  // Preferências de quem está usando (valem em qualquer aparelho).
  preferencias: {
    obter: () => request<PreferenciasProLabore>('/pro-labore/preferencias'),
    salvar: (p: { [K in keyof PreferenciasProLabore]?: PreferenciasProLabore[K] | null }) =>
      request<PreferenciasProLabore>('/pro-labore/preferencias', { method: 'PUT', body: JSON.stringify(p) }),
  },
  // Aba Tráfego (Gerenciador de Anúncios da Meta) — só o dono.
  // Financeiro: salários, investimentos, custos e outros gastos, com recibo.
  financeiro: {
    painel: (mes?: string) => request<PainelFinanceiro>(`/pro-labore/financeiro${mes ? `?mes=${mes}` : ''}`),
    criar: (dados: NovoLancamento) => request<LancamentoFinanceiro>('/pro-labore/financeiro', { method: 'POST', body: JSON.stringify(dados) }),
    salarios: (competencia: string) => request<SalariosDoMes>(`/pro-labore/financeiro/salarios?competencia=${competencia}`),
    pagarSalarios: (dados: { competencia: string; pagoEm: string; formaPagamento?: FormaPagamentoFinanceiro | null; pagador: string; observacao?: string | null; lembrar: boolean; pagamentos: Array<{ vendedorId: string; valor: number }> }) =>
      request<LancamentoFinanceiro[]>('/pro-labore/financeiro/salarios', { method: 'POST', body: JSON.stringify(dados) }),
    recibo: (id: string) => request<ReciboFinanceiro>(`/pro-labore/financeiro/${id}`),
    cancelar: (id: string) => request<LancamentoFinanceiro>(`/pro-labore/financeiro/${id}/cancelar`, { method: 'POST' }),
  },
  // Acessos e permissões da equipe — só o dono.
  acessos: {
    listar: () => request<PainelAcessos>('/pro-labore/acessos'),
    criar: (dados: NovoAcesso & { sdr?: boolean; funcao?: 'FINANCEIRO' | 'GESTOR_TRAFEGO' | null }) => request<PainelAcessos & { id: string }>('/pro-labore/acessos', { method: 'POST', body: JSON.stringify(dados) }),
    editar: (id: string, dados: Partial<Pick<AcessoEquipe, 'nome' | 'email' | 'documento' | 'escopo' | 'vende' | 'ativo' | 'permissoes'>> & { sdr?: boolean; funcao?: 'FINANCEIRO' | 'GESTOR_TRAFEGO' | null }) => request<PainelAcessos>(`/pro-labore/acessos/${id}`, { method: 'PUT', body: JSON.stringify(dados) }),
    senha: (id: string, senha: string) => request<{ ok: true }>(`/pro-labore/acessos/${id}/senha`, { method: 'POST', body: JSON.stringify({ senha }) }),
    remover: (id: string) => request<PainelAcessos>(`/pro-labore/acessos/${id}`, { method: 'DELETE' }),
  },
  metaConexao: {
    estado: () => request<EstadoConexaoMeta>('/pro-labore/meta/conexao'),
    testar: () => request<{ testes: TesteConexaoMeta[]; bloqueado: boolean; liberou: boolean; estado: EstadoConexaoMeta }>('/pro-labore/meta/conexao/testar', { method: 'POST' }),
  },
  trafego: {
    conta: () => request<{ conectada: false } | { conectada: true; conta: ContaTrafego }>('/pro-labore/trafego/conta'),
    contasDisponiveis: (token: string) =>
      request<ContaDeAnuncioMeta[]>('/pro-labore/trafego/contas-disponiveis', { method: 'POST', body: JSON.stringify({ token }) }),
    conectar: (token: string, adAccountId: string) =>
      request<{ conta: ContaTrafego; aviso: string | null }>('/pro-labore/trafego/conectar', { method: 'POST', body: JSON.stringify({ token, adAccountId }) }),
    desconectar: () => request<null>('/pro-labore/trafego/conta', { method: 'DELETE' }),
    sincronizar: () => request<{ conta: ContaTrafego }>('/pro-labore/trafego/sincronizar', { method: 'POST' }),
    diagnostico: () => request<DiagnosticoTrafego>('/pro-labore/trafego/diagnostico', { method: 'POST' }),
    analise: (p: { inicio: string; fim: string; campanhaId?: string; adsetId?: string }) => {
      const q = new URLSearchParams({ inicio: p.inicio, fim: p.fim })
      if (p.campanhaId) q.set('campanhaId', p.campanhaId)
      if (p.adsetId) q.set('adsetId', p.adsetId)
      return request<AnaliseTrafego>(`/pro-labore/trafego/analise?${q}`)
    },
    publicos: (p: { inicio: string; fim: string; campanhaId?: string; adsetId?: string; forcar?: boolean }) => {
      const q = new URLSearchParams({ inicio: p.inicio, fim: p.fim })
      if (p.campanhaId) q.set('campanhaId', p.campanhaId)
      if (p.adsetId) q.set('adsetId', p.adsetId)
      if (p.forcar) q.set('forcar', '1')
      return request<PublicosTrafego>(`/pro-labore/trafego/publicos?${q}`)
    },
    configurar: (c: Partial<{ etapas: Partial<Record<EtapaTrafego, ModoEtapaTrafego>>; metas: Partial<Record<EtapaTrafego, MetaEtapaTrafego | null>>; crmSomenteTrafego: boolean }>) =>
      request<ContaTrafego>('/pro-labore/trafego/configuracao', { method: 'PUT', body: JSON.stringify(c) }),
  },
  // Ações em lote da tela de Anotações (vários itens selecionados).
  anotacoes: {
    mover: (lote: LoteAnotacoes, destinoPastaId: string | null) =>
      request<{ movidos: number }>('/pro-labore/anotacoes/mover', { method: 'POST', body: JSON.stringify({ ...lote, destinoPastaId }) }),
    excluir: (lote: LoteAnotacoes) =>
      request<{ excluidos: number }>('/pro-labore/anotacoes/excluir', { method: 'POST', body: JSON.stringify(lote) }),
  },
  pastas: {
    listar: () => request<Pasta[]>('/pro-labore/pastas'),
    criar: (data: { nome: string; icone?: string | null; paiId?: string | null }) =>
      request<Pasta>('/pro-labore/pastas', { method: 'POST', body: JSON.stringify(data) }),
    atualizar: (id: string, data: Partial<{ nome: string; icone: string | null; paiId: string | null }>) =>
      request<Pasta>(`/pro-labore/pastas/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    excluir: (id: string) => request<{ ok: boolean }>(`/pro-labore/pastas/${id}`, { method: 'DELETE' }),
  },
  sm: {
    eu: () => request<SmEu>('/pro-labore/sm/eu'),
    gestor: {
      acesso: () => request<SmAcessoGestor>('/pro-labore/sm/gestor/acesso'),
      salvarPermissoes: (data: { niveis?: Partial<Record<SmModulo, SmNivel>>; regras?: Partial<SmRegras> }) =>
        request<{ niveis: Record<SmModulo, SmNivel>; regras: SmRegras }>('/pro-labore/sm/gestor/permissoes', { method: 'PUT', body: JSON.stringify(data) }),
      convidar: (data: { nome: string; tratamento?: string | null; genero?: SmGenero | null; email: string }) =>
        request<{ link: string; emailEnviado: boolean; erroEmail: string | null }>('/pro-labore/sm/gestor/convite', { method: 'POST', body: JSON.stringify(data) }),
      definirAtivo: (ativo: boolean) => request<{ ok: boolean; status: SmStatusMembro }>('/pro-labore/sm/gestor/membro/ativo', { method: 'POST', body: JSON.stringify({ ativo }) }),
      removerMembro: () => request<{ ok: boolean }>('/pro-labore/sm/gestor/membro', { method: 'DELETE' }),
    },
    estoque: {
      listar: () => request<SmMoto[]>('/pro-labore/sm/estoque'),
      sugestoes: () => request<SmMoto[]>('/pro-labore/sm/estoque/sugestoes'),
      criar: (data: SmMotoEntrada) => request<SmMoto>('/pro-labore/sm/estoque', { method: 'POST', body: JSON.stringify(data) }),
      atualizar: (id: string, data: Partial<SmMotoEntrada>) => request<SmMoto>(`/pro-labore/sm/estoque/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
      excluir: (id: string) => request<{ ok: boolean }>(`/pro-labore/sm/estoque/${id}`, { method: 'DELETE' }),
    },
    pautas: {
      quadro: () => request<SmQuadro>('/pro-labore/sm/pautas'),
      ver: (id: string) => request<SmPauta>(`/pro-labore/sm/pautas/${id}`),
      criar: (data: SmPautaEntrada & { status?: SmColuna }) => request<SmPauta>('/pro-labore/sm/pautas', { method: 'POST', body: JSON.stringify(data) }),
      atualizar: (id: string, data: Partial<SmPautaEntrada>) => request<SmPauta>(`/pro-labore/sm/pautas/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
      mover: (id: string, status: SmColuna, ordem?: number) => request<SmPauta>(`/pro-labore/sm/pautas/${id}/mover`, { method: 'POST', body: JSON.stringify({ status, ordem }) }),
      trial: (id: string) => request<SmPauta>(`/pro-labore/sm/pautas/${id}/trial`, { method: 'POST' }),
      aprovar: (id: string, comentario?: string) => request<SmPauta>(`/pro-labore/sm/pautas/${id}/aprovar`, { method: 'POST', body: JSON.stringify({ comentario }) }),
      pedirAjuste: (id: string, comentario: string) => request<SmPauta>(`/pro-labore/sm/pautas/${id}/ajuste`, { method: 'POST', body: JSON.stringify({ comentario }) }),
      republicar: (id: string) => request<SmPauta>(`/pro-labore/sm/pautas/${id}/republicar`, { method: 'POST' }),
      roteiroIA: (id: string) => request<SmRoteiroIA>(`/pro-labore/sm/pautas/${id}/roteiro-ia`, { method: 'POST' }),
      excluir: (id: string) => request<{ ok: boolean }>(`/pro-labore/sm/pautas/${id}`, { method: 'DELETE' }),
      enviarImagem: (id: string, arquivo: Blob, tipo: 'IMAGEM' | 'CAPA' | 'TERMO' = 'IMAGEM') =>
        request<SmPauta>(`/pro-labore/sm/pautas/${id}/midias?tipo=${tipo}`, { method: 'POST', body: arquivo, headers: { 'Content-Type': 'application/octet-stream' } }),
      adicionarLink: (id: string, tipo: 'VIDEO' | 'IMAGEM', url: string) =>
        request<SmPauta>(`/pro-labore/sm/pautas/${id}/midias/link`, { method: 'POST', body: JSON.stringify({ tipo, url }) }),
      removerMidia: (id: string, midiaId: string) => request<SmPauta>(`/pro-labore/sm/pautas/${id}/midias/${midiaId}`, { method: 'DELETE' }),
      usarDoAcervo: (id: string, midiaId: string) => request<SmPauta>(`/pro-labore/sm/pautas/${id}/midias/acervo`, { method: 'POST', body: JSON.stringify({ midiaId }) }),
    },
    hoje: (retorno = false) => request<SmHoje>(`/pro-labore/sm/hoje${retorno ? '?retorno=1' : ''}`),
    recepcao: {
      recolher: (visitaId: string) => request<{ ok: boolean }>(`/pro-labore/sm/recepcao/${visitaId}/recolher`, { method: 'POST' }),
      simular: (q: { momento: SmMomento; genero: SmGenero | null; para: 'SOCIAL_MEDIA' | 'GESTOR'; frase?: string | null }) =>
        request<SmSimulacaoRecepcao>(`/pro-labore/sm/gestor/recepcao?momento=${q.momento}&para=${q.para}${q.genero ? `&genero=${q.genero}` : ''}${q.frase ? `&frase=${encodeURIComponent(q.frase)}` : ''}`),
    },
    agentePessoal: {
      chaves: () => request<{ tokens: CpMuseToken[]; maxAtivos: number; host: string; acesso: string; superPrompt?: string; doutrinaVersao?: number; abasDisponiveis: Array<{ chave: string; rotulo: string }> }>('/pro-labore/sm/agente-pessoal/muse-tokens'),
      gerarChave: (data: { nome?: string; diasValidade: number }) => request<CpMuseTokenGerado>('/pro-labore/sm/agente-pessoal/muse-tokens', { method: 'POST', body: JSON.stringify(data) }),
      revogarChave: (id: string) => request<{ ok: boolean; revogado: boolean }>(`/pro-labore/sm/agente-pessoal/muse-tokens/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    },
    preferencias: {
      ver: () => request<SmPreferencias>('/pro-labore/sm/preferencias'),
      salvar: (data: Partial<Pick<SmPreferencias, 'genero' | 'focoHora' | 'avisos' | 'tema'>> & { tratamento?: string }) => request<{ ok: boolean }>('/pro-labore/sm/preferencias', { method: 'PUT', body: JSON.stringify(data) }),
    },
    comemoracoes: {
      visto: (chave: string) => request<{ ok: boolean }>('/pro-labore/sm/comemoracoes/visto', { method: 'POST', body: JSON.stringify({ chave }) }),
    },
    push: {
      chave: () => request<SmPushChave>('/pro-labore/sm/push/chave'),
      inscrever: (inscricao: SmPushInscricao) => request<{ ok: boolean; aparelhos: number }>('/pro-labore/sm/push/inscrever', { method: 'POST', body: JSON.stringify(inscricao) }),
      desinscrever: (endpoint: string) => request<{ ok: boolean; aparelhos: number }>('/pro-labore/sm/push/inscrever', { method: 'DELETE', body: JSON.stringify({ endpoint }) }),
      teste: () => request<{ ok: boolean; enviados: number }>('/pro-labore/sm/push/teste', { method: 'POST' }),
    },
    captura: {
      lista: () => request<SmCapturaItem[]>('/pro-labore/sm/captura'),
      ver: (id: string) => request<SmCaptura>(`/pro-labore/sm/captura/${id}`),
      enviarFoto: (id: string, n: number, arquivo: Blob) =>
        request<SmCaptura>(`/pro-labore/sm/captura/${id}/tomadas/${n}/foto`, { method: 'POST', body: arquivo, headers: { 'Content-Type': 'application/octet-stream' } }),
      tokenVideo: (id: string, n: number, extensao: string) =>
        request<{ token: string; pathname: string }>(`/pro-labore/sm/captura/${id}/tomadas/${n}/token`, { method: 'POST', body: JSON.stringify({ extensao }) }),
      registrarVideo: (id: string, n: number, url: string, origem: 'BLOB' | 'LINK') =>
        request<SmCaptura>(`/pro-labore/sm/captura/${id}/tomadas/${n}/video`, { method: 'POST', body: JSON.stringify({ url, origem }) }),
      refazer: (id: string, n: number) => request<SmCaptura>(`/pro-labore/sm/captura/${id}/tomadas/${n}`, { method: 'DELETE' }),
    },
    aprovar: {
      fila: () => request<SmFilaAprovacao>('/pro-labore/sm/aprovar'),
    },
    // Referências (benchmark): vídeos com mais engajamento por moto do estoque e perfis de referência.
    referencias: {
      ver: () => request<SmReferencias>('/pro-labore/sm/referencias'),
      adicionarPerfil: (usuario: string, tipo: 'REFERENCIA' | 'CONCORRENTE' = 'REFERENCIA') => request<SmReferencias>('/pro-labore/sm/referencias/perfis', { method: 'POST', body: JSON.stringify({ usuario, tipo }) }),
      tipoPerfil: (id: string, tipo: 'REFERENCIA' | 'CONCORRENTE') => request<SmReferencias>(`/pro-labore/sm/referencias/perfis/${id}/tipo`, { method: 'PUT', body: JSON.stringify({ tipo }) }),
      importarConcorrentes: () => request<SmReferencias>('/pro-labore/sm/referencias/perfis/importar', { method: 'POST', body: '{}' }),
      salvar: (postId: string, nota?: string | null) => request<SmReferencias>('/pro-labore/sm/referencias/salvos', { method: 'POST', body: JSON.stringify({ postId, nota }) }),
      atualizarSalvo: (id: string, d: { status?: SmStatusSalva; nota?: string | null }) => request<SmReferencias>(`/pro-labore/sm/referencias/salvos/${id}`, { method: 'PATCH', body: JSON.stringify(d) }),
      removerSalvo: (id: string) => request<SmReferencias>(`/pro-labore/sm/referencias/salvos/${id}`, { method: 'DELETE' }),
      criarPauta: (id: string) => request<SmReferencias & { pautaId: string }>(`/pro-labore/sm/referencias/salvos/${id}/pauta`, { method: 'POST', body: '{}' }),
      removerPerfil: (id: string) => request<SmReferencias>(`/pro-labore/sm/referencias/perfis/${id}`, { method: 'DELETE' }),
      salvarHashtags: (chave: string, hashtags: string[]) => request<SmReferencias>(`/pro-labore/sm/referencias/motos/${encodeURIComponent(chave)}/hashtags`, { method: 'PUT', body: JSON.stringify({ hashtags }) }),
      atualizar: () => request<SmReferencias & { rodada: { perfis: number; motos: number; pendentes: number } }>('/pro-labore/sm/referencias/atualizar', { method: 'POST' }),
    },
    concorrentes: {
      ver: () => request<SmConcorrentes>('/pro-labore/sm/concorrentes'),
      adicionar: (usuario: string) => request<SmConcorrentes>('/pro-labore/sm/concorrentes', { method: 'POST', body: JSON.stringify({ usuario }) }),
      remover: (id: string) => request<SmConcorrentes>(`/pro-labore/sm/concorrentes/${id}`, { method: 'DELETE' }),
      atualizar: () => request<SmConcorrentes>('/pro-labore/sm/concorrentes/atualizar', { method: 'POST' }),
    },
    acervo: {
      ver: (motoId?: string) => request<SmAcervo>(`/pro-labore/sm/acervo${motoId ? `?moto=${encodeURIComponent(motoId)}` : ''}`),
      novaPauta: (midiaId: string) => request<{ id: string; titulo: string; criada: boolean }>(`/pro-labore/sm/acervo/${midiaId}/nova-pauta`, { method: 'POST' }),
    },
    planejamento: {
      ver: (mes?: string) => request<SmPlanejamento>(`/pro-labore/sm/planejamento${mes ? `?mes=${mes}` : ''}`),
      planejar: (mes: string) => request<SmPlanejamento & { criadas: number; jaPlanejado: boolean }>('/pro-labore/sm/planejamento', { method: 'POST', body: JSON.stringify({ mes }) }),
    },
    datasComerciais: (de: string, ate: string) => request<SmDataComercial[]>(`/pro-labore/sm/datas-comerciais?de=${de}&ate=${ate}`),
    avisos: {
      listar: () => request<SmAvisosLista>('/pro-labore/sm/avisos'),
      lidos: (ids?: string[]) => request<{ ok: boolean; marcados: number }>('/pro-labore/sm/avisos/lidos', { method: 'POST', body: JSON.stringify(ids ? { ids } : {}) }),
    },
    foco: {
      fila: (iniciar = false) => request<SmFoco>(`/pro-labore/sm/foco${iniciar ? '?iniciar=1' : ''}`),
      executar: (tarefaId: string, d: { texto?: string; virarLead?: boolean; lead?: SmTarefaFoco['lead']; capaTexto?: boolean }) =>
        request<{ ok: boolean; leadCriado: { leadId: string; consultor: string | null } | null }>('/pro-labore/sm/foco/acao', { method: 'POST', body: JSON.stringify({ tarefaId, ...d }) }),
      adiar: (tarefaId: string) => request<{ ok: boolean }>('/pro-labore/sm/foco/adiar', { method: 'POST', body: JSON.stringify({ tarefaId }) }),
      concluir: () => request<SmFocoConclusao>('/pro-labore/sm/foco/concluir', { method: 'POST' }),
    },
    retrospectiva: {
      ver: (semana?: string) => request<SmRetrospectiva>(`/pro-labore/sm/retrospectiva${semana ? `?semana=${encodeURIComponent(semana)}` : ''}`),
      enviar: (semana: string) => request<{ enviadaGestorEm: string }>('/pro-labore/sm/retrospectiva/enviar', { method: 'POST', body: JSON.stringify({ semana }) }),
      salvarGancho: (semana: string) => request<{ ok: boolean }>('/pro-labore/sm/retrospectiva/gancho', { method: 'POST', body: JSON.stringify({ semana }) }),
    },
    busca: {
      buscar: (q: string) => request<SmBusca>(`/pro-labore/sm/busca?q=${encodeURIComponent(q)}`),
      criarPauta: (motoId: string) => request<{ id: string; titulo: string; criada: boolean }>('/pro-labore/sm/busca/pauta', { method: 'POST', body: JSON.stringify({ motoId }) }),
      ganchos: (alvo: { motoId?: string; pautaId?: string }) => request<SmGanchosBusca>('/pro-labore/sm/busca/ganchos', { method: 'POST', body: JSON.stringify(alvo) }),
    },
    boasVindas: {
      ver: () => request<SmBoasVindas>('/pro-labore/sm/boas-vindas'),
      salvar: (data: { tratamento: string | null; genero: SmGenero | null; metas: SmBoasVindas['metas']['sugerida']; focoHora: number; avisos: SmAvisos }) =>
        request<{ ok: boolean }>('/pro-labore/sm/boas-vindas', { method: 'POST', body: JSON.stringify(data) }),
    },
    desempenho: (periodo: { inicio: string; fim: string }, origem: OrigemSocial = 'ORGANICO') =>
      request<SmDesempenho>(`/pro-labore/sm/desempenho?inicio=${periodo.inicio}&fim=${periodo.fim}&origem=${origem}`),
    central: {
      visao: () => request<CtVisao>('/pro-labore/sm/central'),
      ciclo: (id: string) => request<CtCiclo>(`/pro-labore/sm/central/ciclos/${id}`),
      gerar: (mes: string, dias?: string[]) => request<{ id: string; mes: string; versao: number }>('/pro-labore/sm/central/ciclos', { method: 'POST', body: JSON.stringify({ mes, dias }) }),
      atualizarCiclo: (id: string, data: { dias?: string[]; status?: 'APROVADO' | 'RASCUNHO' }) => request<{ ok: boolean }>(`/pro-labore/sm/central/ciclos/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
      fechamento: (id: string) => request<CtFechamento>(`/pro-labore/sm/central/ciclos/${id}/fechamento`),
      fechar: (id: string) => request<CtFechamento>(`/pro-labore/sm/central/ciclos/${id}/fechar`, { method: 'POST' }),
      proximo: (id: string, novaVersao = false) => request<{ id: string; mes: string; versao: number }>(`/pro-labore/sm/central/ciclos/${id}/proximo`, { method: 'POST', body: JSON.stringify({ novaVersao }) }),
      paraRoteirizar: (id: string, dias = 5) => request<{ dias: string[]; ids: string[] }>(`/pro-labore/sm/central/ciclos/${id}/para-roteirizar?dias=${dias}`),
      video: (id: string) => request<CtVideoCompleto>(`/pro-labore/sm/central/videos/${id}`),
      editarVideo: (id: string, data: Partial<CtVideoEdicao>) => request<CtVideoCompleto>(`/pro-labore/sm/central/videos/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
      statusVideo: (id: string, status: CtStatus) => request<CtVideoCompleto>(`/pro-labore/sm/central/videos/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) }),
      aprovar: (ids: string[], aprovar: boolean, comentario?: string) => request<{ feitos: number; ignorados: number }>('/pro-labore/sm/central/videos/aprovar', { method: 'POST', body: JSON.stringify({ ids, aprovar, comentario }) }),
      confirmar: (id: string, nota: string) => request<CtVideoCompleto>(`/pro-labore/sm/central/videos/${id}/confirmar`, { method: 'POST', body: JSON.stringify({ nota }) }),
      producao: (id: string) => request<{ pautaId: string }>(`/pro-labore/sm/central/videos/${id}/producao`, { method: 'POST' }),
      roteiroIA: (id: string) => request<CtVideoCompleto>(`/pro-labore/sm/central/videos/${id}/roteiro-ia`, { method: 'POST' }),
      trocar: (id: string, comId: string) => request<{ ok: boolean }>(`/pro-labore/sm/central/videos/${id}/trocar`, { method: 'POST', body: JSON.stringify({ comId }) }),
      dossie: () => request<CtDossieTela>('/pro-labore/sm/central/dossie'),
      versaoDossie: (id: string) => request<{ id: string; versao: number; status: string; nota: string | null; conteudo: CtDossie }>(`/pro-labore/sm/central/dossie/${id}`),
      salvarDossie: (conteudo: CtDossie, nota: string) => request<{ versao: number }>('/pro-labore/sm/central/dossie', { method: 'PUT', body: JSON.stringify({ conteudo, nota }) }),
      proporDossie: (conteudo: CtDossie, nota: string) => request<{ id: string; versao: number }>('/pro-labore/sm/central/dossie/propostas', { method: 'POST', body: JSON.stringify({ conteudo, nota }) }),
      decidirProposta: (id: string, aceitar: boolean) => request<{ ok: boolean }>(`/pro-labore/sm/central/dossie/propostas/${id}/decidir`, { method: 'POST', body: JSON.stringify({ aceitar }) }),
      banco: (tipo?: CtTipoItem) => request<CtBanco>(`/pro-labore/sm/central/banco${tipo ? `?tipo=${tipo}` : ''}`),
      novoItem: (data: { tipo: CtTipoItem; texto: string; natureza?: 'FATO' | 'HIPOTESE' | 'SUGESTAO'; tags?: Record<string, string>; resultado?: string | null }) =>
        request<CtItem>('/pro-labore/sm/central/banco', { method: 'POST', body: JSON.stringify(data) }),
      editarItem: (id: string, data: { texto?: string; resultado?: string | null }) => request<{ ok: boolean }>(`/pro-labore/sm/central/banco/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
      excluirItem: (id: string) => request<null>(`/pro-labore/sm/central/banco/${id}`, { method: 'DELETE' }),
      sugestoes: (foco: string) => request<{ origem: 'IA' | 'MODELO'; ideias: CtItem[] }>('/pro-labore/sm/central/sugestoes', { method: 'POST', body: JSON.stringify({ foco }) }),
      provas: () => request<CtProva[]>('/pro-labore/sm/central/provas'),
      novaProva: (data: CtProvaEntrada) => request<CtProva>('/pro-labore/sm/central/provas', { method: 'POST', body: JSON.stringify(data) }),
      editarProva: (id: string, data: Partial<CtProvaEntrada>) => request<CtProva>(`/pro-labore/sm/central/provas/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
      excluirProva: (id: string) => request<null>(`/pro-labore/sm/central/provas/${id}`, { method: 'DELETE' }),
    },
    metodo: {
      ver: () => request<SmMetodo>('/pro-labore/sm/metodo'),
      escada: (degrau: number | null, nota: string | null) =>
        request<SmMetodo['escada']>('/pro-labore/sm/metodo/escada', { method: 'PUT', body: JSON.stringify({ degrau, nota }) }),
      aplicarCadencia: () => request<{ maxPostsDia: number }>('/pro-labore/sm/metodo/aplicar-cadencia', { method: 'POST' }),
    },
    atendimento: {
      lista: () => request<SmAtendimento>('/pro-labore/sm/atendimento'),
      conversa: (id: string) => request<SmConversaDetalhe>(`/pro-labore/sm/conversas/${id}`),
      responder: (id: string, texto: string) => request<{ ok: boolean }>(`/pro-labore/sm/conversas/${id}/responder`, { method: 'POST', body: JSON.stringify({ texto }) }),
      sugestao: (id: string) => request<{ texto: string; ia: boolean; base?: string | null; origem?: 'IA' | 'RESPOSTA_RAPIDA' | 'HISTORICO' | 'PADRAO' }>(`/pro-labore/sm/conversas/${id}/sugestao`, { method: 'POST' }),
      arquivar: (id: string, arquivar = true) => request<{ ok: boolean }>(`/pro-labore/sm/conversas/${id}/arquivar`, { method: 'POST', body: JSON.stringify({ arquivar }) }),
      criarLead: (id: string, data: { nome: string; whatsapp: string | null; moto: string | null; pagamento: 'FINANCIAMENTO' | 'A_VISTA' | 'CONSORCIO' }) =>
        request<{ leadId: string; consultor: string | null }>(`/pro-labore/sm/conversas/${id}/lead`, { method: 'POST', body: JSON.stringify(data) }),
      salvarRespostasRapidas: (lista: Array<{ titulo: string; texto: string }>) =>
        request<SmAtendimento['respostasRapidas']>('/pro-labore/sm/gestor/respostas-rapidas', { method: 'PUT', body: JSON.stringify(lista) }),
      salvarAutomacao: (tipo: 'PALAVRA_CHAVE' | 'FORA_HORARIO', data: { ativa?: boolean; palavra?: string; resposta?: string }) =>
        request<{ tipo: string; palavra: string | null; resposta: string; ativa: boolean }>(`/pro-labore/sm/gestor/automacoes/${tipo}`, { method: 'PUT', body: JSON.stringify(data) }),
    },
    assistente: {
      ver: (aba: SmAbaAssistente) => request<SmAssistente>(`/pro-labore/sm/assistente/${aba}`),
      frase: (aba: SmAbaAssistente) => request<{ frase: string | null }>(`/pro-labore/sm/assistente/${aba}/frase`),
      perguntar: (aba: SmAbaAssistente, data: { pergunta: string; perguntaId?: string | null; historico?: Array<{ pergunta: string; resposta: string }> }) =>
        request<SmRespostaAssistente>(`/pro-labore/sm/assistente/${aba}/perguntar`, { method: 'POST', body: JSON.stringify(data) }),
      recolher: (aba: SmAbaAssistente, recolhido: boolean) => request<{ recolhido: boolean }>(`/pro-labore/sm/assistente/${aba}/estado`, { method: 'PUT', body: JSON.stringify({ recolhido }) }),
      executar: (aba: SmAbaAssistente, chave: string) => request<{ acaoId?: string; mensagem: string; href?: string; desfazivel?: boolean }>(`/pro-labore/sm/assistente/${aba}/executar`, { method: 'POST', body: JSON.stringify({ chave }) }),
      desfazer: (acaoId: string) => request<{ ok: boolean }>(`/pro-labore/sm/assistente/desfazer/${acaoId}`, { method: 'POST' }),
    },
    testes: {
      listar: () => request<{ ativos: SmTesteAB[]; concluidos: SmTesteAB[]; podeEditar: boolean }>('/pro-labore/sm/testes'),
      criar: (data: SmTesteEntrada) => request<{ id: string }>('/pro-labore/sm/testes', { method: 'POST', body: JSON.stringify(data) }),
      cancelar: (id: string) => request<{ ok: boolean }>(`/pro-labore/sm/testes/${id}/cancelar`, { method: 'POST' }),
      reativar: (id: string) => request<{ ok: boolean }>(`/pro-labore/sm/testes/${id}/reativar`, { method: 'POST' }),
    },
    ganchos: {
      listar: () => request<SmBibliotecaGanchos>('/pro-labore/sm/ganchos'),
      salvar: (texto: string, midiaIgIds: string[] = []) => request<{ id: string; texto: string; exemplos: number; novo: boolean }>('/pro-labore/sm/ganchos', { method: 'POST', body: JSON.stringify({ texto, midiaIgIds }) }),
      excluir: (id: string) => request<{ ok: boolean }>(`/pro-labore/sm/ganchos/${id}`, { method: 'DELETE' }),
    },
    // CRM só leitura com os leads do Instagram (sem telefone e sem valores).
    crmInstagram: () => request<{ leads: Array<{ id: string; nome: string; modelo: string | null; etapa: string | null; canal: string | null; post: string | null; criadoEm: string; perdido: boolean; vendedor: string | null }> }>('/pro-labore/sm/crm-instagram'),
    vendasPorPost: {
      ver: (dias: 7 | 30 | 90 = 30) => request<SmVendasPorPost>(`/pro-labore/sm/vendas-por-post?dias=${dias}`),
      criarPautas: (codigos: string[]) =>
        request<{ criadas: Array<{ id: string; titulo: string }>; jaExistiam: number }>('/pro-labore/sm/vendas-por-post/pautas', { method: 'POST', body: JSON.stringify({ codigos }) }),
      salvarWhatsapp: (numero: string | null) =>
        request<{ whatsappLoja: string | null }>('/pro-labore/sm/gestor/whatsapp', { method: 'PUT', body: JSON.stringify({ numero }) }),
    },
    /** Toque público no link rastreado /r/{slug} (sem login). */
    abrirLink: (slug: string) => request<{ url: string; codigo: string }>(`/pro-labore/sm/r/${encodeURIComponent(slug)}`, { method: 'POST' }),
    sugestoesAudiencia: () => request<SmSugestaoAudiencia[]>('/pro-labore/sm/sugestoes/audiencia'),
    calendario: {
      mes: (mes?: string) => request<SmCalendario>(`/pro-labore/sm/calendario${mes ? `?mes=${mes}` : ''}`),
      salvarConfig: (data: Partial<SmConfigCalendario>) => request<SmConfigCalendario>('/pro-labore/sm/gestor/calendario', { method: 'PUT', body: JSON.stringify(data) }),
    },
    convite: {
      ver: (token: string) => request<{ nome: string; tratamento: string | null; email: string; jaTemSenha: boolean }>(`/pro-labore/sm/convite/${encodeURIComponent(token)}`),
      aceitar: (token: string, senha: string) =>
        request<{ token: string; usuario: ProLaboreUsuario }>(`/pro-labore/sm/convite/${encodeURIComponent(token)}`, { method: 'POST', body: JSON.stringify({ senha }) }),
    },
  },
  mapasMentais: {
    // pastaId: undefined = sem filtro (lista tudo, uso da árvore); '' = raiz; string = dentro daquela pasta.
    listar: (pastaId?: string) => request<MapaMental[]>(`/pro-labore/mapas-mentais${pastaId !== undefined ? `?pastaId=${pastaId}` : ''}`),
    lixeira: () => request<MapaMental[]>('/pro-labore/mapas-mentais/lixeira'),
    criar: (data: { titulo?: string; icone?: string | null; tema?: string | null; objetos?: BoardObjeto[]; conectores?: BoardConector[]; pastaId?: string | null; configuracao?: Record<string, unknown> | null }) =>
      request<MapaMental>('/pro-labore/mapas-mentais', { method: 'POST', body: JSON.stringify(data) }),
    atualizar: (id: string, data: Partial<{ titulo: string; icone: string | null; objetos: BoardObjeto[]; conectores: BoardConector[]; pastaId: string | null; configuracao: Record<string, unknown> | null }>) =>
      request<MapaMental>(`/pro-labore/mapas-mentais/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    // "excluir" move pra lixeira (soft delete); restaurar tira de lá;
    // excluirDefinitivo só funciona em algo que já está na lixeira.
    excluir: (id: string) => request<{ ok: boolean }>(`/pro-labore/mapas-mentais/${id}`, { method: 'DELETE' }),
    restaurar: (id: string) => request<MapaMental>(`/pro-labore/mapas-mentais/${id}/restaurar`, { method: 'POST' }),
    excluirDefinitivo: (id: string) => request<{ ok: boolean }>(`/pro-labore/mapas-mentais/${id}/definitivo`, { method: 'DELETE' }),
    versoes: {
      listar: (mapaId: string) => request<MapaMentalVersao[]>(`/pro-labore/mapas-mentais/${mapaId}/versoes`),
      restaurar: (mapaId: string, versaoId: string) =>
        request<MapaMental>(`/pro-labore/mapas-mentais/${mapaId}/versoes/${versaoId}/restaurar`, { method: 'POST' }),
    },
  },
}

export interface EfetividadeVendedor {
  vendedorId: string
  leadsAbordados: number
  leadsFechados: number
  efetividadePct: number
}

// --- Ocorrências (registro disciplinar/feedback da equipe comercial) ---

export const TIPOS_OCORRENCIA = ['DISCIPLINAR', 'INEFICIENCIA_PRODUCAO', 'FEEDBACK_MELHORIA', 'FEEDBACK_POSITIVO', 'OUTROS'] as const
export type TipoOcorrencia = (typeof TIPOS_OCORRENCIA)[number]

export const TIPO_OCORRENCIA_LABEL: Record<TipoOcorrencia, string> = {
  DISCIPLINAR: 'Disciplinar',
  INEFICIENCIA_PRODUCAO: 'Ineficiência de Produção',
  FEEDBACK_MELHORIA: 'Feedback de Melhoria',
  FEEDBACK_POSITIVO: 'Feedback Positivo',
  OUTROS: 'Outros',
}

export const GRAVIDADES_OCORRENCIA = ['LEVE', 'MODERADA', 'GRAVE', 'GRAVISSIMA'] as const
export type GravidadeOcorrencia = (typeof GRAVIDADES_OCORRENCIA)[number]

export const GRAVIDADE_OCORRENCIA_LABEL: Record<GravidadeOcorrencia, string> = {
  LEVE: 'Leve',
  MODERADA: 'Moderada',
  GRAVE: 'Grave',
  GRAVISSIMA: 'Gravíssima',
}

export const STATUS_OCORRENCIA = ['ABERTA', 'EM_PRAZO', 'EM_VERIFICACAO', 'RESOLVIDA', 'REINCIDENTE', 'ESCALONADA', 'ENCERRADA'] as const
export type StatusOcorrencia = (typeof STATUS_OCORRENCIA)[number]

export const STATUS_OCORRENCIA_LABEL: Record<StatusOcorrencia, string> = {
  ABERTA: 'Aberta',
  EM_PRAZO: 'Em prazo de correção',
  EM_VERIFICACAO: 'Em verificação',
  RESOLVIDA: 'Resolvida',
  REINCIDENTE: 'Reincidente',
  ESCALONADA: 'Escalonada',
  ENCERRADA: 'Encerrada',
}

export const MEDIDAS_DISCIPLINARES = ['NENHUMA', 'ADVERTENCIA_VERBAL', 'ADVERTENCIA_ESCRITA', 'SUSPENSAO', 'DESLIGAMENTO'] as const
export type MedidaDisciplinar = (typeof MEDIDAS_DISCIPLINARES)[number]

export const MEDIDA_DISCIPLINAR_LABEL: Record<MedidaDisciplinar, string> = {
  NENHUMA: 'Nenhuma',
  ADVERTENCIA_VERBAL: 'Advertência verbal',
  ADVERTENCIA_ESCRITA: 'Advertência escrita',
  SUSPENSAO: 'Suspensão',
  DESLIGAMENTO: 'Desligamento',
}

export interface OcorrenciaHistoricoItem {
  id: string
  autor: string
  acao: string
  statusAnterior?: string | null
  statusNovo?: string | null
  criadoEm: string
}

export interface Ocorrencia {
  id: string
  protocolo: string
  vendedorId: string
  vendedor?: { id: string; nome: string; documento?: string | null } | null
  tipo: TipoOcorrencia
  motivo: string
  gravidade: GravidadeOcorrencia
  descricao: string
  anexosCsv?: string | null
  dataOcorrencia: string
  dataRegistro: string
  registradoPor: string
  planoDeCorrecao?: string | null
  prazoCorrecao?: string | null
  status: StatusOcorrencia
  medidaAplicada: MedidaDisciplinar
  ocorrenciaAnteriorId?: string | null
  ocorrenciaAnterior?: { id: string; protocolo: string; status: StatusOcorrencia; dataOcorrencia: string } | null
  reincidencias?: { id: string; protocolo: string; status: StatusOcorrencia; dataOcorrencia: string }[]
  documentoGeradoUrl?: string | null
  documentoGeradoEm?: string | null
  assinaturaVendedorOk: boolean
  assinaturaVendedorData?: string | null
  assinaturaGestorOk: boolean
  assinaturaGestorData?: string | null
  historico: OcorrenciaHistoricoItem[]
  criadoEm: string
  atualizadoEm: string
}

export interface MinhasOcorrencias {
  pessoa: { id: string; nome: string; email: string | null; papel: string; documento: string | null; ativo: boolean; criadoEm: string }
  resumo: { total: number; emAberto: number; resolvidas: number; positivas: number; comMedida: number; prazoMaisProximo: string | null }
  ocorrencias: Ocorrencia[]
}

export interface ResumoOcorrencias {
  abertas: number
  prazosVencendo: number
  reincidenciasAtivas: number
  resolvidasNoMes: number
}

export type SugestaoMedidaOcorrencia =
  | { aplicavel: false }
  | { aplicavel: true; categoria: 'DISCIPLINAR' | 'DESEMPENHO'; ordinal: number; medidaSugerida: MedidaDisciplinar; descricaoSugerida: string }

// --- Social Media (integração real com Instagram) ---

export interface SocialMediaConta {
  id: string
  instagramUserId: string
  nomeUsuario: string
  nomeExibicao?: string | null
  fotoUrl?: string | null
  biografia?: string | null
  site?: string | null
  tipoConta?: string | null
  seguidores: number
  seguindo: number
  publicacoesTotal: number
  conectadoEm: string
  atualizadoEm: string
  tokenExpiraEm: string
  ultimaSincronizacaoEm?: string | null
  ultimoErroSync?: string | null
  // PESSOAL = login do Instagram; EMPRESA = usuário do sistema do Business
  // Manager (não depende do login de ninguém).
  tipoConexao?: 'PESSOAL' | 'EMPRESA'
  paginaNome?: string | null
  falhasSeguidas?: number
  proximaTentativaEm?: string | null
}

export interface ContaInstagramDaEmpresa { instagramUserId: string; nomeUsuario: string; fotoUrl?: string; paginaId: string; paginaNome: string }

export interface DiagnosticoSocialEmpresa {
  passos: Array<{ chave: string; titulo: string; nivel: 'ok' | 'aviso' | 'erro'; detalhe: string }>
  resolver: { titulo: string; passos: string[] }
}

export interface SincronizacaoSocial {
  id: string; job: 'MANUAL' | 'CONEXAO' | 'HORA' | 'DIA' | 'RETENTATIVA'
  iniciadoEm: string; terminadoEm: string | null; status: 'RODANDO' | 'SUCESSO' | 'ERRO'; erro: string | null
  resumo: { midiasListadas?: number; insightsAtualizados?: number; insightsPendentes?: number; diasAtualizados?: number } | null
}

export interface AvisoSocial {
  id: string; tipo: string; titulo: string; texto: string; ocorrencias: number; payload?: { href?: string } | null
  criadoEm: string; atualizadoEm: string; lidaEm: string | null
}

export interface ResultadoSyncSocialMedia {
  midiasListadas: number
  insightsAtualizados: number
  insightsPendentes: number
  diasAtualizados: number
}

export type FormatoPostSocial = 'REELS' | 'CARROSSEL' | 'FOTO'
export type FaixaImpactoSocial = 'BAIXO' | 'MEDIO' | 'ALTO' | 'EXCEPCIONAL'

export interface PostSocial {
  id: string
  instagramMediaId: string
  formato: FormatoPostSocial
  legenda: string | null
  thumbnail: string | null
  permalink: string | null
  publicadoEm: string
  dia: string // 'YYYY-MM-DD' (Brasília)
  diaSemana: number // 0 = domingo
  hora: number // 0..23 (Brasília)
  alcance: number
  visualizacoes: number
  curtidas: number
  comentarios: number
  compartilhamentos: number
  salvamentos: number
  interacoes: number
  visitasPerfil: number
  seguidoresGerados: number
  tempoMedioAssistidoSeg: number | null
  // Reels: duração lida do vídeo, retenção (fração), pulo nos 3 s (fração) e reposts.
  duracaoSeg: number | null
  retencao: number | null
  taxaPulo: number | null
  reposts: number
  // Código do post (#P-...), leads e vendas creditados a ele; null quando não se aplica ou sem acesso.
  codigo?: string | null
  leads?: number | null
  vendas?: number | null
  taxaEngajamento: number
  taxaSalvamento: number
  taxaCompartilhamento: number
  indiceImpacto: number | null
  faixaImpacto: FaixaImpactoSocial | null
  hashtags: string[]
  tamanhoLegenda: number
  semInsights: boolean
  // Usado em anúncio (impulsionado ou anúncio a partir do post).
  impulsionado: boolean
  gastoPago: number | null
  // Alcance que soma orgânico e pago: a mesma pessoa pode ter visto pelos
  // dois, então é estimado.
  alcanceEstimado: boolean
}

export interface AgregadoPostsSocial {
  quantidade: number
  alcanceMedio: number
  visualizacoesMedias: number
  interacoesMedias: number
  taxaEngajamento: number
  salvamentosMedios: number
  compartilhamentosMedios: number
  seguidoresGerados: number
}

export interface PontoSerieSocial {
  data: string
  temDados: boolean
  alcance: number
  visualizacoes: number
  interacoes: number
  contasEngajadas: number
  visitasPerfil: number
  toquesLinks: number
  seguidoresGanhos: number
  seguidoresPerdidos: number
  saldoSeguidores: number
  seguidores: number | null
  seguidoresEstimado: boolean
  publicacoes: number
}

export interface KpiComparadoSocial { atual: number | null; anterior: number | null }
export interface FatiaSocial { chave: string; valor: number }
export interface DemografiaPublicoSocial { idade: FatiaSocial[]; genero: FatiaSocial[]; cidade: FatiaSocial[]; pais: FatiaSocial[] }

export interface RecomendacaoSocial {
  id: string
  tipo: 'destaque' | 'oportunidade' | 'alerta' | 'info'
  titulo: string
  detalhe: string
  // "hipotese" = comparação com 3 ou 4 posts no menor grupo (não é fato).
  confianca: 'alta' | 'media' | 'baixa' | 'hipotese'
  amostra: number | null
}

// Orgânico (padrão), pago (anúncios do Tráfego) ou total.
export type OrigemSocial = 'ORGANICO' | 'PAGO' | 'TOTAL'

export type AnaliseSocialMedia =
  | { conectado: false }
  | {
      conectado: true
      conta: {
        nomeUsuario: string
        nomeExibicao: string | null
        fotoUrl: string | null
        biografia: string | null
        site: string | null
        tipoConta: string | null
        seguidores: number
        seguindo: number
        publicacoesTotal: number
        ultimaSincronizacaoEm: string | null
        ultimoErroSync: string | null
      }
      periodo: { inicio: string; fim: string; dias: number; anteriorInicio: string; anteriorFim: string; diasComDadosConta: number }
      kpis: {
        seguidores: {
          atual: number; variacao: number | null; ganhos: number; perdidos: number
          ganhosAnterior: number | null; perdidosAnterior: number | null; taxaCrescimento: number | null
        }
        alcanceMedioDia: KpiComparadoSocial
        visualizacoes: KpiComparadoSocial
        interacoes: KpiComparadoSocial
        contasEngajadasMediaDia: KpiComparadoSocial
        visitasPerfil: KpiComparadoSocial & { fonte: 'conta' | 'posts' }
        toquesLinks: KpiComparadoSocial
        taxaEngajamento: KpiComparadoSocial
        alcanceMedioPost: KpiComparadoSocial
        publicacoes: { atual: number; anterior: number; meta: number; metaSemanal: number }
        diasComPost: { atual: number; anterior: number; meta: number; metaSemanal: number; maiorIntervalo: number }
        stories: { atual: number }
      }
      serie: PontoSerieSocial[]
      serieAnterior: PontoSerieSocial[]
      composicaoInteracoes: {
        fonte: 'conta' | 'posts'
        curtidas: number; comentarios: number; compartilhamentos: number; salvamentos: number; respostas: number
        // `total` é o mesmo número do card "Interações"; `outras` é a parte
        // que a Meta soma no total mas não detalha (ex.: reposts).
        total: number; outras: number; excedente: number
      }
      porFormato: Array<{ formato: FormatoPostSocial } & AgregadoPostsSocial>
      porDiaSemana: Array<{ dia: number } & AgregadoPostsSocial>
      porHora: Array<{ hora: number } & AgregadoPostsSocial>
      heatmap: Array<{ dia: number; bloco: number; quantidade: number; alcanceMedio: number; taxaEngajamento: number }>
      radar: { medianaReferencia: number; diasReferencia: number }
      publicacoes: PostSocial[]
      postsSemInsights: number
      hashtags: Array<{ tag: string } & AgregadoPostsSocial>
      hashtagsComparativo: { com: AgregadoPostsSocial; sem: AgregadoPostsSocial }
      legendas: Array<{ faixa: string; taxaSalvamento: number } & AgregadoPostsSocial>
      reels: AgregadoPostsSocial & { tempoMedioAssistidoSeg: number; taxaCompartilhamento: number }
      stories: {
        quantidade: number; alcanceMedio: number; visualizacoesMedias: number; respostas: number
        compartilhamentos: number; visitasPerfil: number; seguidoresGerados: number
        avancos: number; retornos: number; saidas: number; proximoStory: number; visualizacoesTotais: number
      }
      demografia: { seguidores: DemografiaPublicoSocial | null; engajados: DemografiaPublicoSocial | null; atualizadoEm?: string } | null
      distribuicaoAlcance: {
        periodoDias: number; alcanceTotal: number; atualizadoEm?: string
        porTipoSeguidor: FatiaSocial[]; porFormato: FatiaSocial[]; shareDescoberta: number | null
      } | null
      seguidoresOnline: number[] | null
      relacaoVendas: { leadsGerados: number; leadsGanhos: number; valorNegociadoTotal: number }
      origem: {
        selecionada: OrigemSocial; temPago: boolean; postsImpulsionados: number; gastoImpulsionamento: number | null
        fracaoAlcanceAnunciosConta: number | null
      }
      funil: {
        alcanceUnico: number | null; alcanceUnicoMotivo: string | null
        visitasPerfil: number | null
        conversasIniciadas: number | null; conversasMotivo: string
        leads: number; mql: number; vendas: number
      }
      consistencia: {
        dias: Array<{ data: string; posts: number; futuro: boolean }>
        diasComPost: number; diasNoPeriodo: number; metaDiasSemana: number; metaDiasPeriodo: number
        maiorIntervalo: number; diasSemPostAteHoje: number | null
        maxDiasSemPost: number; maxPostsPorDia: number
        pico: { data: string; posts: number } | null
        rajadas: number
      }
      qualidade: {
        diasPeriodo: number; diasSincronizados: number; diasSemDados: string[]; fracaoFaltante: number
        storiesCapturados: number; status: 'completo' | 'lacunas' | 'grave'
      }
      recomendacoes: RecomendacaoSocial[]
    }

// --- Assistente Comercial (WhatsApp) ---

export type StatusAssistente = 'NAO_CONECTADO' | 'AGUARDANDO_QR' | 'CONECTADO' | 'DESCONECTADO' | 'SESSAO_CAIDA'
export type TipoConversaAssistente = 'SUPORTE' | 'LEAD'
export type StatusConversaAssistente = 'ATIVA' | 'AGUARDANDO_VENDEDOR' | 'ASSUMIDA' | 'ENCERRADA'
export type ResultadoConversaAssistente = 'QUALIFICADO' | 'PEDIU_ATENDENTE' | 'DESISTIU' | 'NAO_E_LEAD'
export type OrigemConversaAssistente = 'ANUNCIO' | 'GATILHO' | 'CONTATO_NOVO' | 'INTENCAO'
export interface ContatoForaDoCrm { id: string; nome: string | null; telefone: string | null; mensagens: number; ultimaEm: string; vendedor: { id: string; nome: string } }
export type RemetenteMensagemAssistente = 'CONTATO' | 'ASSISTENTE' | 'VENDEDOR'
export type AcaoConversaAssistente = 'ASSUMIR' | 'DEVOLVER' | 'ENCERRAR' | 'NAO_E_LEAD' | 'CRIAR_LEAD' | 'PARAR_FOLLOW' | 'RETOMAR_FOLLOW'
export type CampoLeadAssistente = 'modeloInteresse' | 'formaPagamento' | 'valorEntrada' | 'veiculoTroca' | 'cidade' | 'melhorHorario' | 'nomeCompleto' | 'outro'

export interface PerguntaRoteiroAssistente {
  id: string
  rotulo: string
  texto: string
  campo: CampoLeadAssistente
  opcoes?: string[]
}

export interface ConfigRoteiroAssistente {
  nomeEmpresa: string
  responderContatosNovos: boolean
  gatilhos: string[]
  mensagemBoasVindas: string
  perguntas: PerguntaRoteiroAssistente[]
  mensagemEncerramento: string
  mensagemAtendente: string
  mensagemDespedida: string
  avisarVendedor: boolean
  criarLeadNoCrm: boolean
  atrasoSegundos: number
  // Assistente pessoal no chat "Você": aviso de lead esperando há N min (0 = desligado) e resumo da manhã.
  alertaEsperaMin?: number
  resumoManha?: boolean
}

export interface AssistenteComercial {
  id: string
  vendedorId: string
  numeroWhatsapp?: string | null
  nomeExibicao?: string | null
  status: StatusAssistente
  fotoPerfilUrl?: string | null
  conectadoEm?: string | null
  ultimoEventoEm?: string | null
  atendimentoAutomatico: boolean
  // Contato novo entra sozinho no CRM (etapa Lead), com ou sem as respostas.
  cadastroAutomatico: boolean
  configuracao: ConfigRoteiroAssistente
  criadoEm: string
  _count?: { ignorados: number }
  motivoQueda?: string | null
  explicacaoQueda?: string | null
  quedasUltimaHora?: number
  eventosConexao?: EventoConexaoWhatsapp[]
}

export interface CapturaWhatsappCrm {
  servidorConfigurado: boolean
  cadastradosHoje: number
  // Quem escreveu no WhatsApp e não virou lead (últimos 14 dias).
  foraDoCrm: number
  // Última conferência das conversas no servidor (pega o lead cujo aviso se perdeu).
  ultimaVarreduraEm: string | null
  vendedores: { id: string; nome: string; proprio: boolean; conectado: boolean; cadastroAutomatico: boolean }[]
}

// Processo de atendimento da loja (aba "Processo" do Assistente).
export interface LinkProcesso { rotulo: string; url: string }
export interface EtapaProcesso { titulo: string; descricao: string; prazo: string }
export interface RespostaProcesso { titulo: string; texto: string; etapa: string }
export interface RegraProcesso { titulo: string; texto: string }
export interface ConteudoProcesso { links: LinkProcesso[]; etapas: EtapaProcesso[]; respostas: RespostaProcesso[]; regras: RegraProcesso[] }
export interface ProcessoAtendimento { conteudo: ConteudoProcesso; atualizadoEm: string | null; atualizadoPor: string | null; podeEditar: boolean }

export interface ConfigAssistenteResposta {
  assistente: AssistenteComercial | null
  vendedor: { id: string; nome: string } | null
  servidorConfigurado: boolean
  configuracaoPadrao: ConfigRoteiroAssistente
}

export interface ConexaoAssistente { status: StatusAssistente; qrBase64: string | null; pairingCode: string | null }

export interface AssistenteMensagem {
  id: string
  conversaId: string
  remetente: RemetenteMensagemAssistente
  texto: string
  // Foto enviada junto (vitrine do estoque): /pro-labore/imagens/<chave>.
  midiaUrl?: string | null
  // FOLLOW = mensagem do follow automático.
  origem?: 'FOLLOW' | null
  // Áudio ou foto do WhatsApp (recebido ou enviado pelo celular): o arquivo
  // vem por proLaboreApi.midiasConversa.arquivo(id), com login.
  midia?: { tipo: 'AUDIO' | 'IMAGEM'; status: 'PENDENTE' | 'OK' | 'INDISPONIVEL'; duracaoSeg: number | null } | null
  criadoEm: string
}

export interface AssistenteConversa {
  id: string
  assistenteId: string
  tipo: TipoConversaAssistente
  nomeContato: string
  numeroContato: string
  status: StatusConversaAssistente
  resultado: ResultadoConversaAssistente | null
  origem: OrigemConversaAssistente | null
  // false = lead do cadastro automático que o robô não atendeu (registrado só para o vendedor).
  robo?: boolean
  // Nota do lead (0–100) e o motivo de cada ponto.
  nota?: number | null
  sinais?: SinalNotaLead[] | null
  // Follow automático: passos enviados desde a última resposta do cliente e por que parou.
  followPasso?: number
  followParado?: 'PEDIU_PARAR' | 'VENDEDOR' | null
  etapaRoteiro: number
  leadId?: string | null
  lead?: { id: string; nomeCliente: string; estagio: EstagioLead; etiquetas?: string[] } | null
  ultimaMensagemEm: string
  aguardandoVendedorEm?: string | null
  assumidaEm?: string | null
  criadoEm: string
  mensagens: AssistenteMensagem[] // só o último item na listagem
  _count?: { mensagens: number }
}

export interface AssistenteConversaDetalhe extends Omit<AssistenteConversa, 'mensagens'> {
  mensagens: AssistenteMensagem[] // histórico completo, em ordem cronológica
  resumo: Array<{ rotulo: string; valor: string }>
  totalPerguntas: number
  // Última simulação de financiamento (do robô ou do vendedor) e a leitura dela.
  simulacao?: ResultadoSimulacaoFinanciamento | null
  simulacaoResumo?: string | null
}

export interface TaxaPrazoSimulacao { prazo: number; taxa: number }
export interface ConfigSimulacaoFinanciamento { taxas: TaxaPrazoSimulacao[]; entradaMinimaPct: number; perguntarRenda: boolean; comprometimentoMax: number; aviso: string; bancos: string[]; preAnalise: boolean }
export type StatusAnaliseCredito = 'A_ENVIAR' | 'EM_ANALISE' | 'APROVADA' | 'RECUSADA'
export interface AnaliseCreditoBanco {
  banco: string
  status: StatusAnaliseCredito
  entrada: number | null
  prazo: number | null
  parcela: number | null
  taxa: number | null
  observacao: string | null
  respondidoEm: string | null
  enviadaAoClienteEm: string | null
}
export interface CreditoConversa {
  ativa: boolean
  bancos: string[]
  ficha: {
    id?: string
    cpf: string
    nascimento: string | null
    cpfCompleto?: string
    nascimentoCompleto?: string | null
    origem: 'ROBO' | 'VENDEDOR'
    consentimento: { em?: string; pergunta?: string; resposta?: string }
    criadoEm: string
    // Pronta para colar no portal de cada banco.
    texto: string
  } | null
  analises: AnaliseCreditoBanco[]
  // Nenhum banco aprovou (pelo menos uma recusa, nenhuma em análise).
  semAprovacao: boolean
  temLead?: boolean
  // Nova análise marcada para o vendedor (follow de crédito).
  novaAnalise: { id: string; agendadoPara: string; criadoPor: string | null } | null
}
export interface ResumoCredito {
  dias: number
  fichas: number
  bancos: Array<{ banco: string; lancadas: number; emAnalise: number; aprovadas: number; recusadas: number; aprovacaoPct: number | null; taxaMedia: number | null }>
}
export interface DadosSimulacaoFinanciamento { ativa: boolean; salva: boolean; config: ConfigSimulacaoFinanciamento; mostrarPreco: boolean; podeEditar: boolean }
export type AvaliacaoSimulacaoFinanciamento = 'CABE' | 'APERTADA' | 'NAO_CABE' | 'SEM_RENDA'
export interface ResultadoSimulacaoFinanciamento {
  valor: number
  entradaInformada: number | null
  entrada: number
  entradaAjustada: boolean
  financiado: number
  renda: number | null
  opcoes: Array<{ prazo: number; taxa: number; parcela: number; comprometimentoPct: number | null }>
  avaliacao: AvaliacaoSimulacaoFinanciamento
  melhorPrazo: number | null
  moto?: string | null
  origem?: 'ROBO' | 'VENDEDOR'
  criadoEm?: string
}
export interface SimulacaoDaConversa {
  texto: string
  simulacao: ResultadoSimulacaoFinanciamento
  resumo: string
  moto: { id: string; nome: string; preco: number | null } | null
  enviada?: boolean
}

export interface EstadoRoteiroAssistente { etapa: number; respostas: Record<string, string> }

export interface SinalNotaLead { chave: string; rotulo: string; pontos: number }
export type FaixaNotaLead = 'QUENTE' | 'MORNO' | 'FRIO'
export interface SugestaoDaBase { id: string; tipo: TipoConhecimento; titulo: string; texto: string; motivo: string; usos: number; avancos: number }
export interface MotoCitada { id: string; nome: string; situacao: SituacaoMotoVitrine; km: number | null; cor: string | null; foto: string | null }
export interface SugestoesConversa { sugestoes: SugestaoDaBase[]; motos: MotoCitada[]; nota: number | null; faixa: FaixaNotaLead | null; sinais: SinalNotaLead[]; iaLigada: boolean }
export interface SugestaoIAConversa { origem: 'IA' | 'MODELO'; leitura: string; opcoes: Array<{ texto: string; quando: string }> }

export type SituacaoMotoVitrine = 'DISPONIVEL' | 'RESERVADA' | 'VENDIDA'
export interface ItemFichaMoto { rotulo: string; valor: string }
export interface MotoVitrine {
  id: string
  modelo: string
  marca: string | null
  ano: number | null
  cor: string | null
  situacao: SituacaoMotoVitrine
  versao: string | null
  km: number | null
  cilindrada: number | null
  preco: number | null
  destaques: string[]
  ficha: ItemFichaMoto[]
  fotos: string[]
  videoUrl: string | null
  placa?: string | null
  entradaEm: string
  enviosWhatsapp: number
  nome: string
  // Como a ficha chega no WhatsApp (com ou sem preço, conforme a loja).
  previa: string
}
export interface ConfigVitrine { mostrarPreco: boolean; vitrineRobo: boolean }
export interface PreferenciasLojaAssistente extends ConfigVitrine { avancoAutomatico: boolean; podeEditar: boolean }
export type SituacaoFollow = 'SEM_RESPOSTA' | 'APOS_SIMULACAO' | 'APOS_APROVACAO' | 'REATIVACAO'
export type MidiaFollow = 'NENHUMA' | 'FOTO_MOTO' | 'VIDEO_MOTO' | 'IMAGEM'
// imagem: a foto própria do passo (/pro-labore/imagens/<chave>), quando midia = IMAGEM.
export interface PassoFollow { dias: number; texto: string; midia: MidiaFollow; imagem: string | null }
export interface FluxoFollow { situacao: SituacaoFollow; ativo: boolean; passos: PassoFollow[]; aoFinal: 'NADA' | 'AVISAR_VENDEDOR' }
export interface ConfigFollow { fluxos: FluxoFollow[]; tetoDiario: number; horaInicio: number; horaFim: number; credito: { ativo: boolean; dias: number; texto: string } }
export interface ItemFilaFollow { conversaId: string; nome: string; vendedor: string; fluxo: SituacaoFollow; passo: number; total: number; devidoEm: string; texto: string; foto: string | null }
export interface DadosFollow {
  ativo: boolean
  config: ConfigFollow
  podeEditar: boolean
  noHorario: boolean
  enviadosHoje: number
  fila: ItemFilaFollow[]
  ultimos: Array<{ id: string; texto: string; midiaUrl: string | null; criadoEm: string; followFluxo: SituacaoFollow | null; conversa: { id: string; nomeContato: string } }>
  // Últimos 30 dias: respondeu = o cliente escreveu em até 3 dias depois da mensagem.
  desempenho: { dias: number; paraVendedor: number; fluxos: Array<{ fluxo: SituacaoFollow; enviados: number; responderam: number }> }
}
export interface DadosVitrine { motos: MotoVitrine[]; config: ConfigVitrine; podeEditar: boolean }
export type MotoVitrineEntrada = Partial<Pick<MotoVitrine, 'marca' | 'ano' | 'cor' | 'situacao' | 'versao' | 'km' | 'cilindrada' | 'preco' | 'destaques' | 'ficha' | 'fotos' | 'videoUrl' | 'placa'>> & { modelo?: string }

export interface SimulacaoAssistente {
  mensagens: string[]
  // Foto do estoque enviada antes de mensagens[antesDe], com a ficha na legenda.
  midias?: Array<{ url: string; legenda: string; antesDe: number }>
  estado: EstadoRoteiroAssistente
  desfecho: 'QUALIFICADO' | 'PEDIU_ATENDENTE' | 'DESISTIU' | null
  resumo: Array<{ rotulo: string; valor: string }>
  gatilho: string | null
  // Resposta da base de conhecimento usada nesse passo.
  conhecimento?: { id: string; titulo: string } | null
}

export interface ContatoIgnoradoAssistente { id: string; numero: string; motivo: 'CONVERSA_PESSOAL' | 'MARCADO_PELO_VENDEDOR' | 'NAO_E_LEAD'; criadoEm: string }

export type TipoConhecimento = 'DUVIDA' | 'OBJECAO' | 'ARGUMENTO' | 'GATILHO'
export type StatusConhecimento = 'PARA_REVISAR' | 'ATIVO' | 'ARQUIVADO'
export type EtapaConhecimento = 'LEAD' | 'ABORDADO' | 'NEGOCIACAO' | 'PROPOSTA'
export interface ItemConhecimento {
  id: string
  tipo: TipoConhecimento
  titulo: string
  resposta: string | null
  rascunho: string | null
  rascunhoOrigem: 'VENDEDOR' | 'IA' | 'MODELO' | null
  palavrasChave: string[]
  respostasEquipe: Array<{ texto: string; vendedor: string | null; em: string }> | null
  modelo: string | null
  etapa: EtapaConhecimento | null
  status: StatusConhecimento
  origem: 'MANUAL' | 'APRENDIDO' | 'MODELO_PRONTO'
  chave: string | null
  ocorrencias: number
  usos: number
  avancos: number
  ultimaOcorrenciaEm: string | null
  criadoPor: string | null
  aprovadoPor: string | null
  aprovadoEm: string | null
  /** PDF 07: data para revisar, fontes ligadas e a versão atual (histórico na Central). */
  validadeAte?: string | null
  fontesLigadas?: string[]
  versaoAtual?: number
  criadoEm: string
  // Calculados na listagem:
  outras?: boolean
  noPeriodo?: number
  exemplos?: Array<{ texto: string; em: string }>
}
export interface BaseConhecimento {
  itens: ItemConhecimento[]
  dias: number
  totais: { paraRevisar: number; ativos: number; arquivados: number; captadasNoPeriodo: number; semRespostaNoPeriodo: number }
  ranking: Array<{ id: string; titulo: string; tipo: TipoConhecimento; status: StatusConhecimento; total: number }>
  ultimaAnalise: string | null
  iaLigada: boolean
  podeAprovar: boolean
}

export interface ResumoAssistente {
  periodo: { dias: number; inicio: string | null; fim: string | null }
  totais: {
    atendidos: number; concluidos: number; qualificados: number; pediramAtendente: number; desistiram: number; naoEraLead: number
    emAndamento: number; pararamDeResponder: number; assumidas: number; leadsNoCrm: number; vendas: number; aguardandoAgora: number
  }
  taxaConclusao: number | null
  tempoResposta: { medianaMin: number | null; ate15MinPct: number | null; amostras: number }
  porOrigem: Array<{ origem: OrigemConversaAssistente; total: number; concluidos: number }>
  funilRoteiro: Array<{ rotulo: string; total: number }>
  funilCrm: Array<{ estagio: EstagioLead; total: number }>
  serie: Array<{ data: string; atendidos: number; concluidos: number }>
  porHora: Array<{ hora: number; total: number }>
  porDiaSemana: Array<{ dia: number; total: number }>
}

export type EstagioCrescimento = 'INICIAR' | 'MANTER' | 'ESCALONAR' | 'ESCALAR'
export type FormatoMetricaCrescimento = 'moeda' | 'percentual' | 'numero'
export type ChavePilarCrescimento = 'aquisicao' | 'conversao' | 'execucao' | 'financeiro'

export interface MetricaPilarCrescimento {
  label: string
  valor: number
  formato: FormatoMetricaCrescimento
}

export interface GateCrescimento {
  descricao: string
  atingido: boolean
}

export type OrigemAcaoCrescimento = 'SUGERIDA' | 'CUSTOMIZADA'

export interface ItemAcaoCrescimento {
  id: string
  texto: string
  concluida: boolean
  origem: OrigemAcaoCrescimento
}

export interface PilarCrescimento {
  chave: ChavePilarCrescimento
  nome: string
  estagio: EstagioCrescimento
  resumo: string
  metricas: MetricaPilarCrescimento[]
  gates: GateCrescimento[]
  itens: ItemAcaoCrescimento[]
  ritmo: string
}

export interface PlanoCrescimento {
  estagioGeral: EstagioCrescimento
  resumoGeral: string
  gargalo: ChavePilarCrescimento
  pilares: PilarCrescimento[]
}

export interface HistoricoCrescimentoMes {
  mes: number
  ano: number
  label: string
  estagioGeral: EstagioCrescimento
  estagioAquisicao: EstagioCrescimento
  estagioConversao: EstagioCrescimento
  estagioExecucao: EstagioCrescimento
  estagioFinanceiro: EstagioCrescimento
}

export const TIPOS_REUNIAO = ['REUNIAO', 'AULA', 'VIDEO', 'OUTRO'] as const
export type TipoReuniao = (typeof TIPOS_REUNIAO)[number]

export const CATEGORIAS_NOTA = ['TRABALHO', 'IDEIA', 'APRENDIZADO', 'OUTRO'] as const
export type CategoriaNota = (typeof CATEGORIAS_NOTA)[number]

export interface ReuniaoResumo {
  id: string
  titulo: string
  tipo: TipoReuniao
  data: string
  duracaoSegundos?: number | null
  nomeArquivoOriginal?: string | null
  temTranscricao: boolean
  quantidadeNotas: number
}

export interface Reuniao {
  id: string
  titulo: string
  tipo: TipoReuniao
  data: string
  duracaoSegundos?: number | null
  nomeArquivoOriginal?: string | null
  transcricao?: string | null
  criadoEm: string
  atualizadoEm: string
}

// Tipos de bloco do editor estilo Notion (EditorBlocos.tsx). `marcado` só
// tem sentido pra 'checkbox'; `icone` só pra 'callout'; em 'imagem', `texto`
// guarda a URL da imagem (não um texto visível). Os demais tipos ignoram
// esses campos.
export const TIPOS_BLOCO = ['paragrafo', 'titulo1', 'titulo2', 'titulo3', 'lista', 'lista_numerada', 'checkbox', 'citacao', 'codigo', 'divisor', 'callout', 'imagem'] as const
export type TipoBloco = (typeof TIPOS_BLOCO)[number]

export interface Bloco {
  id: string
  tipo: TipoBloco
  texto: string
  marcado?: boolean
  icone?: string
}

export interface Nota {
  id: string
  titulo?: string | null
  conteudo: string
  blocos?: Bloco[] | null
  icone?: string | null
  categoria: CategoriaNota
  reuniaoId?: string | null
  pastaId?: string | null
  criadoEm: string
  atualizadoEm: string
}

export interface ReuniaoDetalhe extends Reuniao {
  notas: Nota[]
}

export interface Pasta {
  id: string
  nome: string
  icone?: string | null
  paiId?: string | null
  criadoEm: string
  atualizadoEm: string
}

// Mapa mental / board: outro "tipo de página" dentro da árvore de
// Anotações, ao lado de Nota. `raiz` é o formato legado (árvore de nós
// recursiva, só mapa mental puro) — mapas antigos que nunca foram
// reabertos no formato novo ainda vêm assim; o canvas converte pra
// objetos/conectores na primeira abertura e passa a salvar só no formato
// novo dali em diante (ver MapaMental.tsx). `objetos`/`conectores` é o
// formato atual: board plano onde qualquer objeto pode se conectar a
// qualquer outro, não só pai→filho.
export interface NoMapa {
  id: string
  texto: string
  x: number
  y: number
  filhos: NoMapa[]
}

export type TipoObjetoBoard =
  | 'noMapa' | 'forma' | 'sticky' | 'texto' | 'icone' | 'secao' | 'tabela'
  | 'desenho' | 'frame' | 'botao' | 'inputWireframe' | 'avatar' | 'pilha' | 'tarefa'
  | 'comentario' | 'imagem'

export interface BoardObjeto {
  id: string
  tipo: TipoObjetoBoard
  x: number
  y: number
  largura?: number
  altura?: number
  travado?: boolean
  zIndex?: number
  estilo?: Record<string, unknown>
  conteudo: Record<string, unknown>
}

export interface BoardConector {
  id: string
  origemId: string
  destinoId: string
  estilo?: Record<string, unknown>
  label?: string
}

export interface MapaMental {
  id: string
  titulo?: string | null
  icone?: string | null
  // Tema visual do canvas (fundo/pontilhado) — ver TEMAS_BOARD em MapaMental.tsx.
  // Tipado solto aqui (não o union) pra não criar dependência circular entre
  // este arquivo e o componente do canvas.
  tema?: string | null
  // Painel "Aparência" (layout persistente + paleta de cor + alinhamento
  // automático) — ver ConfiguracaoBoard em MapaMental.tsx. Tipado solto
  // (Record) pelo mesmo motivo do `tema` acima.
  configuracao?: Record<string, unknown> | null
  raiz?: NoMapa | null
  objetos?: BoardObjeto[] | null
  conectores?: BoardConector[] | null
  pastaId?: string | null
  excluidoEm?: string | null
  criadoEm: string
  atualizadoEm: string
}

export interface MapaMentalVersao {
  id: string
  criadoEm: string
}

// --- Apresentações ao vivo (aba Reuniões) ---

export interface ArvoreApresentacao { id: string; text: string; children: ArvoreApresentacao[]; collapsed: boolean }
export interface ConfiguracaoApresentacao { layout: 'mind' | 'org' | 'list'; tema: string; doisLados: boolean }
export interface LembreteApresentacao { id: string; texto: string; feito: boolean; data?: string | null }
export interface VistaApresentacao { x: number; y: number; w: number; h: number }
export interface PalcoApresentacao {
  vista: VistaApresentacao | null
  sel: string | null
  laser: { ativo: boolean; pontos: Array<{ x: number; y: number }> }
}

// paiId: pasta de cima (null = direto no departamento/Geral). Versões
// antigas da API não mandam o campo — trate ausente como null.
export interface PastaReuniao { id: string; nome: string; total: number; paiId?: string | null }
export interface DepartamentoReuniao {
  id: string
  nome: string
  descricao: string | null
  cor: string
  liberado: boolean
  aoVivo: boolean
  total: number | null
  pastas: PastaReuniao[]
}
export interface EstruturaReunioes {
  // O que a pessoa logada pode fazer na aba: dono, ou o modo de quem é da equipe.
  permissao: 'DONO' | ModoApresentador
  pedidosPendentes: number
  geral: { total: number; pastas: PastaReuniao[]; aoVivo: boolean }
  departamentos: DepartamentoReuniao[]
}

export interface ApresentacaoResumo {
  id: string
  departamentoId: string | null
  pastaId: string | null
  titulo: string
  descricao: string | null
  icone: string | null
  visivelEquipe: boolean
  aoVivo: boolean
  aoVivoDesde: string | null
  criadoEm: string
  atualizadoEm: string
  totalIdeias: number
  lembretesPendentes: number
  // Autoria/autorização: autorNome só vem quando quem montou é da equipe.
  autorNome: string | null
  souAutor: boolean
  aprovacao: AprovacaoApresentacao
  aprovacaoMotivo: string | null
  pedidoEm: string | null
}

// Campos de autoria/autorização com valor padrão: se o site novo falar
// com um servidor ainda na versão anterior (deploy atrasado), a tela
// trata como apresentação do dono já autorizada em vez de quebrar.
function comAutoria<T extends Partial<Pick<ApresentacaoResumo, 'aprovacao' | 'souAutor' | 'autorNome' | 'aprovacaoMotivo' | 'pedidoEm'>> & { podeEditar?: boolean }>(a: T): T & Pick<ApresentacaoResumo, 'aprovacao' | 'souAutor' | 'autorNome' | 'aprovacaoMotivo' | 'pedidoEm'> {
  return {
    ...a,
    aprovacao: a.aprovacao ?? 'APROVADA',
    souAutor: a.souAutor ?? a.podeEditar ?? false,
    autorNome: a.autorNome ?? null,
    aprovacaoMotivo: a.aprovacaoMotivo ?? null,
    pedidoEm: a.pedidoEm ?? null,
  }
}

export type AprovacaoApresentacao = 'RASCUNHO' | 'PENDENTE' | 'APROVADA' | 'RECUSADA'
export type ModoApresentador = 'APROVACAO' | 'LIVRE' | 'BLOQUEADO'
export interface PermissaoApresentador { vendedorId: string; nome: string; papel: string; modo: ModoApresentador }
export interface LoteAnotacoes { pastas?: string[]; notas?: string[]; mapas?: string[] }

export interface ConteudoApresentacao {
  titulo: string
  descricao: string | null
  icone: string | null
  arvore: ArvoreApresentacao
  configuracao: ConfiguracaoApresentacao | null
  notas: Bloco[] | null
  lembretes: LembreteApresentacao[] | null
}

export interface ApresentacaoDetalhe extends ApresentacaoResumo {
  arvore: ArvoreApresentacao
  configuracao: ConfiguracaoApresentacao | null
  notas: Bloco[] | null
  lembretes: LembreteApresentacao[] | null
  versao: number
  palco: PalcoApresentacao | null
  palcoVersao: number
  podeEditar: boolean
  // Só pra quem assiste: o "Só pra mim" da própria pessoa.
  notaPessoal?: string
  notasPrivadas?: string | null
}

export interface EspectadorApresentacao { nome: string; entrouEm: string; ultimoSinalEm: string; assistindo: boolean }

export interface EstadoPollApresentacao {
  versao: number
  palcoVersao: number
  aoVivo: boolean
  conteudo?: ConteudoApresentacao
  palco?: PalcoApresentacao | null
}

// ---------- Preferências ----------
export interface PreferenciasProLabore {
  // Formatação padrão das ideias novas nos mapas mentais.
  estiloMapa?: { fonte?: 'sans' | 'serif' | 'mao' | 'mono'; negrito?: boolean; italico?: boolean; tamanho?: 'p' | 'm' | 'g'; cor?: string; largura?: number }
  // Tudo que a pessoa escolhe no painel de texto vira o padrão (padrão: sim).
  padraoAutomatico?: boolean
  // Funil: Modo guiado (sem valor = padrão do papel: ligado para SDR e vendedor).
  modoGuiado?: boolean
}

// ---------- Tráfego ----------
export interface DiagnosticoTrafego {
  passos: Array<{ chave: string; titulo: string; ok: boolean; detalhe: string; codigo?: number }>
  resolver: { titulo: string; passos: string[] }
}
export type EtapaTrafego = 'impressoes' | 'cliquesLink' | 'destino' | 'contatos' | 'leadsCrm'
export type ModoEtapaTrafego = 'auto' | 'sim' | 'nao'
export interface MetaEtapaTrafego { tipo: 'CONV_MIN' | 'CUSTO_MAX'; valor: number }
export interface ContaDeAnuncioMeta { id: string; nome: string; moeda: string; fuso: string | null; ativa: boolean }
export interface ContaTrafego {
  adAccountId: string; nome: string; moeda: string; fuso: string | null
  conectadoEm: string; ultimaSincronizacaoEm: string | null; ultimoErroSync: string | null
  historicoDesde: string | null; historicoCompleto: boolean; hoje: string
  // Totais diários da conta inteira (iguais ao Gerenciador).
  totaisDesde?: string | null; totaisEm?: string | null
  configuracao: { etapas?: Partial<Record<EtapaTrafego, ModoEtapaTrafego>>; metas?: Partial<Record<EtapaTrafego, MetaEtapaTrafego | null>>; crmSomenteTrafego?: boolean }
  // Tipos de ação que a Meta mandou nos últimos dias (com o total de cada).
  acoesMeta: { desde: string; ate: string; totais: Record<string, number> } | null
}
export interface MetricasTrafego {
  gasto: number; impressoes: number; alcance: number; cliques: number; cliquesLink: number
  lpv: number; conversas: number; leads: number
  videoViews: number; thruplays: number; videoP25: number; videoP50: number; videoP75: number; videoP100: number
  videoP95: number; videoPlays: number; videoTempoTotal: number
  cliquesSaida: number; engajamento: number; reacoes: number; comentarios: number; compartilhamentos: number; salvamentos: number
  conversasProf2: number; conversasProf3: number; conversasProf5: number; bloqueios: number
  novosContatos?: number
}
export interface DerivadasTrafego {
  cpm: number | null; ctr: number | null; ctrTodos: number | null; cpc: number | null
  connectRateLpv: number | null; connectRateConversa: number | null
  custoLpv: number | null; custoConversa: number | null; cpl: number | null
  hookRate: number | null; holdRate: number | null; frequencia: number | null
  ctrSaida: number | null; taxaEngajamento: number | null; tempoMedioVideo: number | null
  taxaConversaEngajada: number | null; custoConversaEngajada: number | null; taxaBloqueio: number | null; custoResultado: number | null
}
// Público configurado no conjunto (resumo do direcionamento).
export interface PublicoConjuntoTrafego {
  idade: string; generos: string; locais: string[]; interesses: string[]
  publicosPersonalizados: string[]; excluidos: string[]; posicionamentos: string[] | null; advantage: boolean
}
export type RankingMeta = 'ABOVE_AVERAGE' | 'AVERAGE' | 'BELOW_AVERAGE_35' | 'BELOW_AVERAGE_20' | 'BELOW_AVERAGE_10' | string
export interface EstruturaTrafego {
  // campanha
  objetivo?: string | null; orcamentoDiario?: number | null; orcamentoTotal?: number | null; orcamentoRestante?: number | null; lance?: string | null
  // conjunto
  campanhaId?: string | null; otimizacao?: string | null; cobranca?: string | null; destino?: string | null
  aprendizado?: string | null; conversoesAprendizado?: number | null; publico?: PublicoConjuntoTrafego | null
  // anúncio
  adsetId?: string | null; previa?: string | null; imagem?: string | null; miniatura?: string | null
  titulo?: string | null; texto?: string | null; chamada?: string | null; formato?: string | null
  rankQualidade?: RankingMeta | null; rankEngajamento?: RankingMeta | null; rankConversao?: RankingMeta | null
}
export interface EtapaFunilTrafego {
  chave: EtapaTrafego; nome: string; detalhe: string | null; valor: number; valorAnterior: number
  convAnterior: number | null; rotuloConv: string | null; connectRate: boolean
  perda: number | null; perdaPct: number | null; conversaoTotal: number | null
  custo: number | null; rotuloCusto: string
  meta: MetaEtapaTrafego | null; metaPadrao: boolean; status: boolean | null; modo: ModoEtapaTrafego
}
export interface LinhaTabelaTrafego {
  id: string; nome: string; campanhaId: string; campanhaNome: string; adsetId: string; adsetNome: string
  objetivo: string | null; metricas: MetricasTrafego; derivadas: DerivadasTrafego
  resultado: 'conversas' | 'leads' | 'lpv' | 'cliquesLink'; custoResultado: number | null; alcanceExato: boolean
  diasAtivos: number; tendenciaCtr: number | null
  status: string | null; estrutura: EstruturaTrafego | null
}
export type SecaoTrafego = 'tf-resumo' | 'tf-jornada' | 'tf-indicadores' | 'tf-melhorar' | 'tf-publicos' | 'tf-criativos' | 'tf-campanhas' | 'tf-dia'
export interface ItemDiagnosticoTrafego { nivel: 'critico' | 'atencao' | 'positivo' | 'info'; titulo: string; texto: string; secao?: SecaoTrafego }
export interface CheckAuditoriaTrafego { chave: string; titulo: string; valor: string; referencia: string; status: 'ok' | 'atencao' | 'critico' | 'sem_dado'; secao: SecaoTrafego }
export type TipoPublicoTrafego = 'idadeGenero' | 'regiao' | 'posicionamento' | 'dispositivo' | 'hora'
export interface SegmentoPublicoTrafego {
  chave: string; rotulo: string; grupo: string | null; extra: string | null
  gasto: number; impressoes: number; cliquesLink: number; destino: number; resultados: number; conversasProf2: number
  cpm: number | null; ctr: number | null; cpc: number | null; connectRate: number | null; custoResultado: number | null
  partGasto: number; partResultados: number; indiceCusto: number | null
}
export interface AchadoPublicoTrafego { nivel: 'critico' | 'atencao' | 'positivo' | 'info'; tipo: TipoPublicoTrafego; titulo: string; texto: string }
export interface PublicosTrafego {
  periodo: { inicio: string; fim: string }
  resultado: 'contatos' | 'lpv' | 'cliquesLink'; nomeResultado: string
  quebras: Record<TipoPublicoTrafego, { segmentos: SegmentoPublicoTrafego[]; achados: AchadoPublicoTrafego[]; atualizadoEm: string | null; erro: string | null }>
  achados: AchadoPublicoTrafego[]
}
export interface AnaliseTrafego {
  conta: ContaTrafego
  periodo: { inicio: string; fim: string; dias: number; anteriorInicio: string; anteriorFim: string }
  filtro: { campanhaId?: string; adsetId?: string }
  totais: MetricasTrafego; totaisAnterior: MetricasTrafego
  derivadas: DerivadasTrafego; derivadasAnterior: DerivadasTrafego
  alcanceExato: boolean
  crm: { leads: number | null; leadsAnterior: number | null; somenteTrafego: boolean; custoPorLeadTopo: number; custoReal: number | null }
  funil: EtapaFunilTrafego[]
  tipoDestino: 'pagina' | 'whatsapp' | 'ambos'
  simulacoes: Array<{ etapa: EtapaTrafego; rotulo: string; de: number; para: number; finalAtual: number; finalNovo: number; etapaFinal: string; custoAtual: number; custoNovo: number | null }>
  diario: Array<{
    data: string; gasto: number; impressoes: number; cliques: number; cliquesLink: number; cliquesSaida: number
    lpv: number; conversas: number; leads: number; conversasProf2: number; videoViews: number; thruplays: number; engajamento: number
    leadsCrm: number | null
  }>
  semana: Array<{ dia: number; nome: string; ocorrencias: number; gasto: number; impressoes: number; cliquesLink: number; destino: number; contatos: number; leadsCrm: number | null }>
  ritmoMes: {
    mes: string; diaAtual: number; diasNoMes: number; gasto: number; contatos: number; leadsCrm: number | null; custoLeadCrm: number | null
    mediaDiaria7: number; projecao: number; projecaoLeadsCrm: number | null; orcamentoDiarioAtivo: number | null
  }
  campanhas: LinhaTabelaTrafego[]; conjuntos: LinhaTabelaTrafego[]; anuncios: LinhaTabelaTrafego[]
  diagnostico: ItemDiagnosticoTrafego[]
  auditoria: { nota: number | null; itens: CheckAuditoriaTrafego[] }
  temEstrutura: boolean
  /** De onde vêm os totais e quanto deles já tem detalhe por campanha. */
  cobertura?: { fonte: 'CONTA' | 'ANUNCIOS'; gastoConta: number | null; gastoDetalhado: number; diferenca: number | null; diasSemDetalhe: number; completo: boolean }
}

// ---------- Espaço do Social Media (papel isolado) ----------

export const SM_MODULOS = ['analise', 'producao', 'atendimento', 'estoque', 'crm', 'vendas', 'trafego', 'financeiro', 'dashboard', 'agenda', 'reunioes', 'anotacoes', 'trafegoPainel', 'crmInstagram', 'conhecimento', 'aries'] as const
export type SmModulo = (typeof SM_MODULOS)[number]
export type SmNivel = 'COMPLETO' | 'LEITURA' | 'SEM_ACESSO'
export interface SmRegras { aprovacaoGestor: boolean; mostrarValores: boolean; relatorioSemanal: boolean; assistenteIA: boolean }
export type SmStatusMembro = 'ATIVO' | 'CONVIDADO' | 'CONVITE_EXPIRADO' | 'SUSPENSO'

export interface SmContaResumo {
  usuario: string
  nome: string | null
  tipoConexao: string
  status: 'ok' | 'warn' | 'bad' | 'neutro'
  ultimaSincronizacaoEm: string | null
  erro: string | null
  proximaTentativaEm: string | null
}

export interface SmRespostaAssistente { resposta: string; ia: boolean; acao: { rotulo: string; href: string } | null }
export interface SmRoteiroIA { ganchos: string[]; retencao: string; recompensa: string; cta: string }

export interface SmEu {
  visao: 'GESTOR' | 'SOCIAL_MEDIA'
  verComo: boolean
  somenteLeitura: boolean
  pessoa: { nome: string; tratamento: string | null }
  primeiroAcesso: boolean
  niveis: Record<SmModulo, SmNivel>
  regras: SmRegras
  /** IA ligada (chave configurada) e ganchos/roteiros liberados para quem vê. */
  ia: { ligada: boolean; roteiro: boolean }
  /** Primeiro acesso (tela 08) ainda por fazer. */
  onboardingPendente: boolean
  conta: SmContaResumo | null
  contadores: { atendimento: number; aprovacao: number }
  /** Tema escolhido em Preferências (vazio = o que estiver no aparelho). */
  tema: SmTema | null
}

export type SmTema = 'CLARO' | 'ESCURO'
/** Marco real para comemorar uma vez (seção 15, item 7). */
export interface SmMarco { chave: string; tipo: 'META' | 'CONQUISTA' | 'VENDA'; titulo: string; texto: string; href: string | null }

export interface SmAcessoGestor {
  niveis: Record<SmModulo, SmNivel>
  regras: SmRegras
  padrao: { niveis: Record<SmModulo, SmNivel>; regras: SmRegras }
  membro: {
    nome: string
    tratamento: string | null
    genero: SmGenero | null
    email: string
    status: SmStatusMembro
    convidadoEm: string
    conviteExpiraEm: string | null
    ativadoEm: string | null
    ultimoAcessoEm: string | null
  } | null
  conta: SmContaResumo | null
  emailConfigurado: boolean
}

export type SmPilar = 'ESTOQUE' | 'PROVA' | 'EDUCACAO' | 'BASTIDORES'
export type SmFormato = 'REELS' | 'CARROSSEL' | 'FOTO' | 'STORY'
export type SmColuna = 'IDEIA' | 'ROTEIRO' | 'GRAVACAO' | 'EDICAO' | 'APROVACAO' | 'AGENDADO'
export type SmStatusPauta = SmColuna | 'PUBLICADO'
export type SmOrigem = 'MANUAL' | 'ESTOQUE' | 'VENDA' | 'INSIGHT' | 'AUDIENCIA' | 'CALENDARIO' | 'REFERENCIA'

export interface SmMotoEntrada {
  modelo: string
  marca?: string | null
  ano?: number | null
  cor?: string | null
  entradaEm: string
  situacao?: 'DISPONIVEL' | 'RESERVADA' | 'VENDIDA'
  saidaEm?: string | null
  observacao?: string | null
  placa?: string | null
}

export interface SmMoto extends Required<Omit<SmMotoEntrada, 'situacao'>> {
  id: string
  situacao: 'DISPONIVEL' | 'RESERVADA' | 'VENDIDA'
  diasEmEstoque: number
  posts: number
  emProducao: number
  status: 'PARADA' | 'ATENCAO' | 'OK'
}

export interface SmPautaEntrada {
  titulo: string
  pilar: SmPilar
  formato: SmFormato
  etapaFunil?: SmEtapaFunil | null
  prazo?: string | null
  motoId?: string | null
  origem?: SmOrigem
  origemRef?: string | null
  gancho?: string | null
  retencao?: string | null
  recompensa?: string | null
  cta?: string | null
  legenda?: string | null
  agendadoPara?: string | null
  trial?: boolean
  autorizacaoImagem?: boolean
  checklist?: { capaTexto?: boolean }
  testeId?: string | null
  testeGrupo?: 'A' | 'B' | null
}

export interface SmItemChecklist { chave: string; rotulo: string; ok: boolean | null; automatico: boolean; detalhe?: string }

export interface SmPautaMidia { id: string; tipo: 'IMAGEM' | 'VIDEO' | 'CAPA' | 'TERMO' | 'TOMADA'; url: string; ordem: number; tomada?: number | null }

export interface SmPauta {
  id: string
  titulo: string
  pilar: SmPilar
  formato: SmFormato
  etapaFunil: SmEtapaFunil | null
  status: SmStatusPauta
  ordem: number
  prazo: string | null
  origem: SmOrigem
  origemRef?: string | null
  motoId: string | null
  moto: { id: string; modelo: string; ano: number | null; cor: string | null } | null
  gancho: string | null
  retencao: string | null
  recompensa: string | null
  cta: string | null
  legenda: string | null
  agendadoPara: string | null
  codigo: string | null
  linkSlug: string | null
  testeId: string | null
  testeGrupo: 'A' | 'B' | null
  teste: { id: string; hipotese: string; grupoA: string; grupoB: string; status: SmTesteAB['status'] } | null
  trial: boolean
  aprovacao: 'PENDENTE' | 'APROVADA' | 'AJUSTE' | null
  enviadaAprovacaoEm: string | null
  aprovadaEm: string | null
  comentarioAprovacao: string | null
  publicacaoStatus: 'AGUARDANDO' | 'PROCESSANDO' | 'PUBLICADA' | 'FALHA' | null
  publicacaoErro: string | null
  publicadaEm: string | null
  permalink: string | null
  autorizacaoImagem: boolean
  criadoPor: 'SOCIAL_MEDIA' | 'GESTOR'
  midias: SmPautaMidia[]
  checklist: SmItemChecklist[]
  checklistManual: { capaTexto?: boolean }
  pendencias: string[]
  atrasada: boolean
  criadoEm: string
}

export interface SmJanela { dia: number; bloco: number; inicioHora: number; fimHora: number; posts: number; alcanceMedio: number; indice: number; status: 'COMPROVADA' | 'PROMISSORA' | 'SEGUIDORES_ONLINE'; emTeste?: boolean }

export interface SmQuadro {
  pautas: SmPauta[]
  janelas: { base: 'POSTS' | 'SEGUIDORES_ONLINE' | 'SEM_DADOS'; amostra: number; janelas: SmJanela[] }
  regras: { aprovacaoGestor: boolean }
  podeEditar: boolean
  souGestor: boolean
}

/** Endereço completo de um arquivo guardado pela API (/pro-labore/imagens/...). */
export function urlArquivoApi(url: string): string {
  return url.startsWith('/pro-labore/') ? `${BASE}${url}` : url
}

export interface SmConfigCalendario { minDiasSemana: number; maxPostsDia: number; maxDiasSemPost: number; horizonteDias: number; mixMeta: Record<SmPilar, number>; metaLeadsSemana: number; metaRespostaMin: number; metaRetencao: number; metaPuloPct?: number; metaEnviosMil?: number; metaSalvosMil?: number; metaCurtidasPct?: number }

export interface SmItemCalendario {
  tipo: 'PAUTA' | 'INSTAGRAM'
  id: string
  instante: string
  hora: string
  formato: SmFormato
  titulo: string
  pilar: SmPilar | null
  status: SmStatusPauta
  contaNaCadencia: boolean
  arrastavel: boolean
  permalink: string | null
  teste?: { grupo: 'A' | 'B'; rotulo: string } | null
}

export interface SmDiaCalendario {
  data: string
  doMes: boolean
  hoje: boolean
  passado: boolean
  util: boolean
  itens: SmItemCalendario[]
  postsFeed: number
  semPost: boolean
  rajada: boolean
  slotLivre: boolean
}

export interface SmCalendario {
  mes: string
  hoje: string
  semanas: SmDiaCalendario[][]
  regras: Array<{ chave: 'minDiasSemana' | 'maxPostsDia' | 'maxDiasSemPost'; status: 'OK' | 'AJUSTAR' | 'ATENCAO'; texto: string }>
  mix: { pilares: Array<{ pilar: SmPilar; quantidade: number; percentual: number; meta: number }>; total: number; semPilar: number }
  janelas: SmQuadro['janelas']
  config: SmConfigCalendario
  podeEditar: boolean
  souGestor: boolean
}

export interface SmSugestaoAudiencia { ref: string; titulo: string; pilar: SmPilar; formato: SmFormato; motivo: string; gancho: string }

// Modo foco (tela 09), primeiro acesso (tela 08) e preferências.
export interface SmAvisos { whatsapp: boolean; celular: boolean; email: boolean }
export type SmSituacaoTomada = 'ENVIADA' | 'AGORA' | 'PENDENTE'
export interface SmTomada {
  n: number
  nome: string
  instrucao: string
  formato: string
  duracaoMaxSeg: number | null
  arquivo: 'VIDEO' | 'FOTO'
  situacao: SmSituacaoTomada
  midia: { id: string; url: string; tipo: string; enviadaEm: string } | null
}
export interface SmPautaCaptura {
  id: string; titulo: string; pilar: SmPilar; formato: SmFormato; status: SmStatusPauta; origem: SmOrigem
  prazo: string | null; agendadoPara: string | null; autorizacaoImagem: boolean; cta: string | null
  moto: { id: string; modelo: string; ano: number | null; cor: string | null } | null
}
export interface SmCaptura { pauta: SmPautaCaptura; tomadas: SmTomada[]; enviadas: number; podeEnviar: boolean; videoPeloApp: boolean; avancou?: 'GRAVACAO' | 'EDICAO' | null }
export interface SmCapturaItem extends SmPautaCaptura { total: number; enviadas: number; proxima: string | null }
export interface SmPautaParaAprovar {
  id: string; titulo: string; pilar: SmPilar; formato: SmFormato; formatoRotulo: string
  agendadoPara: string | null; enviadaAprovacaoEm: string | null; codigo: string | null; trial: boolean
  legenda: string | null; legendaCaracteres: number; moto: { id: string; modelo: string; ano: number | null; cor: string | null } | null
  linkSlug: string | null; horario: 'PICO' | 'TESTE' | null
  previa: { id: string; tipo: 'IMAGEM' | 'VIDEO'; url: string }[]; capa: { url: string } | null
  pendencias: string[]
}
export interface SmFilaAprovacao { regraLigada: boolean; pautas: SmPautaParaAprovar[] }
export interface EstadoConexaoMeta {
  bloqueado: boolean; bloqueadoDesde: string | null; origem: 'TRAFEGO' | 'SOCIAL_MEDIA' | 'AMBOS' | null; mensagemMeta: string | null
  verificadoEm: string | null; liberadoEm: string | null; titulo: string; passos: string[]
}
export interface TesteConexaoMeta { modulo: 'TRAFEGO' | 'SOCIAL_MEDIA'; nome: string; ok: boolean; causa: string | null; detalhe: string }
export interface SmPerfilComparado {
  usuario: string; fotoUrl: string | null; seguidores: number | null; variacao30d: number | null
  postsSemana: number | null; engajamentoMedio: number | null; taxaEngajamento: number | null; ultimoPostEm: string | null
}
export interface SmConcorrente extends SmPerfilComparado { id: string; nome: string | null; atualizadoEm: string | null; erro: string | null; desde: string | null; serie: { data: string; seguidores: number }[] }
export type SmFormatoPublico = 'REELS' | 'VIDEO' | 'CARROSSEL' | 'FOTO'
export type SmTipoPerfilRef = 'REFERENCIA' | 'CONCORRENTE' | 'EU'
export type SmStatusSalva = 'IDEIA' | 'GRAVAR' | 'FEITO'
export interface SmPostReferencia {
  id: string; mediaId: string; origem: 'HASHTAG' | 'PERFIL'; fonte: string; autor: string | null; permalink: string; legenda: string | null
  curtidas: number | null; comentarios: number | null; formato: SmFormatoPublico | null; midiaUrl: string | null; publicadoEm: string | null; motoChave: string | null
  engajamento: number; taxa: number | null; indice: number | null; foraDaCurva: boolean; video: boolean; salvoId: string | null
}
/** @deprecated nome antigo */
export type SmVideoReferencia = SmPostReferencia
export interface SmPerfilReferencia {
  id: string; usuario: string; nome: string | null; fotoUrl: string | null; seguidores: number | null; totalPosts: number | null; tipo: SmTipoPerfilRef
  atualizadoEm: string | null; ultimoErro: string | null; postsSemana: number | null; engajamentoMedio: number | null; taxaMedia: number | null
  crescimento7: number | null; crescimento30: number | null; historico: Array<{ d: string; s: number }>; ultimoPostEm: string | null
}
export interface SmReferenciaSalva {
  id: string; mediaId: string; origem: 'HASHTAG' | 'PERFIL'; fonte: string; autor: string | null; motoChave: string | null; permalink: string; legenda: string | null
  curtidas: number | null; comentarios: number | null; formato: SmFormatoPublico | null; midiaUrl: string | null; publicadoEm: string | null
  status: SmStatusSalva; nota: string | null; pautaId: string | null; criadoEm: string; engajamento: number; video: boolean
}
export interface SmReferencias {
  disponivel: boolean
  conta: string | null
  podeEditar: boolean
  maxPerfis: number
  importaveis: number
  hashtagsSemana: { usadas: number; limite: number }
  motos: Array<{ chave: string; nome: string; quantidade: number; hashtags: string[]; buscadoEm: string | null; ultimoErro: string | null; posts: number; melhor: number | null; fontes: Array<{ h: string; n: number | null; em: string | null }> }>
  perfis: SmPerfilReferencia[]
  posts: SmPostReferencia[]
  salvos: SmReferenciaSalva[]
}
export interface SmConcorrentes { disponivel: boolean; motivo: string | null; max: number; podeEditar: boolean; loja: SmPerfilComparado | null; perfis: SmConcorrente[] }
export interface SmArquivoAcervo { id: string; tipo: 'IMAGEM' | 'VIDEO' | 'TOMADA' | 'CAPA'; url: string; tomada: number | null; criadoEm: string; pautas: { id: string; titulo: string; status: SmStatusPauta; permalink: string | null }[] }
export interface SmAcervoMoto {
  moto: { id: string; modelo: string; ano: number | null; cor: string | null; situacao: 'DISPONIVEL' | 'RESERVADA' | 'VENDIDA' | null; diasEmEstoque: number | null }
  fotos: number; videos: number; ultimoEm: string | null; arquivos: SmArquivoAcervo[]
}
export interface SmAcervo { motos: SmAcervoMoto[]; podeUsar: boolean }
export interface SmDataComercial { nome: string; dica: string; data: string }
export interface SmPlanejamento { mes: string; nomeMes: string; planejadoEm: string | null; podePlanejar: boolean; datas: (SmDataComercial & { pautaId: string | null })[] }
export interface SmPushChave { configurado: boolean; chave: string | null; aparelhos: number }
export interface SmPushInscricao { endpoint: string; keys: { p256dh: string; auth: string }; navegador?: string }
export type SmTipoAviso = 'DECOLANDO' | 'VENDA' | 'CLIENTE' | 'APROVACAO' | 'FALHA'
export interface SmAvisoPulso { id: string; tipo: SmTipoAviso; titulo: string; texto: string; href: string | null; urgente: boolean; criadoEm: string; lido: boolean }
export interface SmAvisosLista { naoLidos: number; avisos: SmAvisoPulso[] }
export interface SmPreferencias { tratamento: string | null; genero: SmGenero | null; focoHora: number; avisos: SmAvisos; tema: SmTema | null; padraoAvisos: SmAvisos }
export interface SmTarefaFoco {
  id: string
  ref: string
  tipo: 'CLIENTE' | 'PUBLICAR' | 'ATRASADA' | 'APRENDER'
  tag: string
  tom: 'bad' | 'info' | 'warn' | 'ok' | 'learn'
  minutos: number
  titulo: string
  porque: string
  caixa: { rotulo: string; texto?: string | null; editavel?: boolean; itens?: Array<{ texto: string; ok: boolean | null; chave?: string; manual?: boolean; detalhe?: string }> }
  acao: { rotulo: string } | null
  link: { rotulo: string; href: string } | null
  lead?: { nome: string; moto: string | null; pagamento: 'FINANCIAMENTO' | 'A_VISTA' | 'CONSORCIO' }
}
// Retrospectiva da semana (tela 11).
export interface SmRetrospectiva {
  semana: string; ate: string; rotulo: string; completa: boolean; titulo: string; tituloIA: boolean
  conquistas: Array<{ chave: 'SEM_BURACOS' | 'GANCHO_OURO' | 'RESPOSTA_RELAMPAGO'; titulo: string; detalhe: string; desbloqueada: boolean }>
  metas: {
    diasComPost: { atual: number; meta: number; anterior: number; rajadas: number }
    leads: { atual: number; meta: number; anterior: number } | null
    resposta: { atualMin: number | null; meta: number; anteriorMin: number | null } | null
    retencao: { pct: number | null; meta: number; anteriorPct: number | null; reels: number } | null
  }
  post: { midiaId: string; titulo: string; formato: string; dia: string; hora: number; multiplo: number; alcance: number; pulo: number | null; puloMenorDoMes: boolean; leads: number | null; gancho: string | null; ganchoSalvo: boolean; porque: string; permalink: string | null; miniatura?: string | null } | null
  aprendizado: { tipo: 'TESTE' | 'FORMATO' | 'HORARIO'; titulo: string; barras: Array<{ rotulo: string; medida: number; texto: string }>; nota: string; menorMelhor: boolean } | null
  focos: string[]
  enviadaGestorEm: string | null
  podeEnviar: boolean
  podeSalvarGancho: boolean
  anterior: string
  proxima: string | null
}

// Paleta de comandos (tela 10).
export interface SmAcaoBusca { rotulo: string; tipo: 'LINK' | 'CRIAR_PAUTA' | 'GANCHOS'; href?: string; externo?: boolean; motoId?: string; pautaId?: string }
export interface SmItemBusca { id: string; ini: string; tom: 'pri' | 'ia' | 'estoque' | 'post' | 'conversa' | 'conversa-espera'; titulo: string; sub: string; acao: SmAcaoBusca; acoes: SmAcaoBusca[] }
export interface SmBusca { acoes: SmItemBusca[]; estoque: SmItemBusca[]; posts: SmItemBusca[]; conversas: SmItemBusca[] }
export interface SmGanchosBusca { nome: string; ia: boolean; ganchos: Array<{ texto: string; pulo: string | null }> }

export interface SmFoco { titulo: string; tarefas: SmTarefaFoco[]; proximo: string; somenteLeitura: boolean }
export interface SmFocoConclusao { minutos: number; tarefas: number; leads: number; sequencia: number; proximo: string; periodo: string }
export interface SmBoasVindas {
  pessoa: { nome: string | null; tratamento: string | null; genero: SmGenero | null }
  loja: string | null
  ponto: { seguidores: number | null; leads30: number | null; vendas30: number | null; diasSemPost: number | null; maiorIntervalo30: number | null }
  metas: {
    atual: { diasComPost: number; respostaMin: number; leadsSemana: number }
    sugerida: { diasComPost: number; respostaMin: number; leadsSemana: number }
    opcoes: { diasComPost: number[]; respostaMin: number[]; leadsSemana: number[] }
    base: { diasPorSemana: number; respostaMediana: number | null; leadsPorSemana: number | null }
  }
  ritmo: { focoHora: number; avisos: SmAvisos }
  concluidoEm: string | null
}

// Motor de saudação (seção 14).
export type SmMomento = 'VOLTA' | 'VENDA' | 'DIFICIL' | 'SEXTA' | 'SEGUNDA' | 'MANHA' | 'TARDE' | 'NOITE'
export type SmGenero = 'F' | 'M'
export interface SmRecepcao {
  visitaId: string | null
  momento: SmMomento
  kicker: string
  titulo: string
  sub: string
  cta: { rotulo: string; href: string } | null
  listaTitulo: string
  itens: Array<{ tom: 'bad' | 'info' | 'warn' | 'ok' | 'learn' | 'neutro'; rotulo: string; texto: string }>
  perguntas: Array<{ aba: SmAbaAssistente; id: string; texto: string }>
  recolhida: boolean
  foraDoExpediente: boolean
  fraseId: string | null
}
export interface SmSimulacaoRecepcao {
  pessoa: string
  momentos: Array<{ id: SmMomento; rotulo: string; quando: string; aplicaAgora: boolean }>
  vence: SmMomento
  recepcao: SmRecepcao | null
  aviso: string | null
  frases: Array<{ id: string; texto: string; ultimaVez: string | null }>
}

export interface SmHoje {
  cabecalho: { rotulo: string; saudacao: string; resumo: string }
  recepcao: SmRecepcao
  marcos: SmMarco[]
  retomada: { diasSemPost: number; feitos: number; meta: number; maxPostsDia: number } | null
  metas: {
    diasComPost: { valor: number; meta: number; planejados: number }
    respostaDm: { valorMin: number | null; meta: number } | null
    leads: { valor: number; meta: number } | null
    retencao: { percentual: number | null; tempoMedioSeg: number | null; meta: number } | null
  }
  publicarHoje: Array<{ id: string; hora: string; formato: SmFormato; titulo: string; pilar: SmPilar; codigo: string | null; trial: boolean; status: SmStatusPauta; aprovacao: SmPauta['aprovacao']; publicacaoStatus: SmPauta['publicacaoStatus'] }> | null
  estoqueSemConteudo: Array<{ id: string; modelo: string; ano: number | null; cor: string | null; diasEmEstoque: number; posts: number; emProducao: number; status: 'PARADA' | 'ATENCAO' | 'OK' }> | null
  ultimosPosts: { mediana: number; posts: Array<{ id: string; titulo: string; formato: SmFormato; publicadoEm: string; alcance: number; multiplo: number | null }> } | null
  atendimento: { dmsSemResposta: number; comentariosSemResposta: number; maisAntiga: { desde: string; nome: string; texto: string | null; moto: string | null; atrasada: boolean } | null } | null
  producao: { atrasadas: number; aguardandoAprovacao: number; prontasParaAgendar: number; falhas: number } | null
  insights: Array<{ id: string; tipo: 'destaque' | 'oportunidade' | 'alerta' | 'info'; titulo: string; detalhe: string; confianca: 'alta' | 'media' | 'baixa' | 'hipotese' | string; amostra: number | null }> | null
  podeCriarPauta: boolean
}

export type SmCanalConversa = 'DIRECT' | 'COMENTARIO' | 'COMENTARIO_AUTOMACAO' | 'RESPOSTA_STORY'

export interface SmAtendimento {
  cabecalho: { tempoMedioMin: number | null; viraramLeadSemana: number }
  metaRespostaMin: number
  expediente: string
  contadores: { todos: number; direct: number; comentarios: number; aguardando: number }
  conversas: Array<{
    id: string; canal: SmCanalConversa; canalNome: string; nome: string; previa: string; ultimaDirecao: 'IN' | 'OUT' | null
    ultimaMsgEm: string; aguardandoDesde: string | null; atrasada: boolean; moto: string | null; postCode: string | null; status: string
  }>
  respostasRapidas: Array<{ id: string; titulo: string; texto: string }>
  automacoes: Array<{ tipo: 'PALAVRA_CHAVE' | 'FORA_HORARIO'; palavra: string | null; resposta: string; ativa: boolean; disparosSemana: number; leadsSemana: number | null }>
  podeResponder: boolean
  podeCriarLead: boolean
  souGestor: boolean
}

export interface SmConversaDetalhe {
  id: string
  canal: SmCanalConversa
  canalNome: string
  nome: string
  usuario: string | null
  post: { titulo: string | null; codigo: string | null; miniatura: string | null; permalink: string | null }
  moto: string | null
  status: string
  leadId: string | null
  aguardandoDesde: string | null
  janela: { aberta: boolean; horasRestantes: number | null }
  proximoConsultor: string | null
  mensagens: Array<{ id: string; direcao: 'IN' | 'OUT'; autor: 'CLIENTE' | 'HUMANO' | 'AUTOMACAO'; automacao: string | null; texto: string; enviadaEm: string }>
}

export interface SmLinhaAtribuicao {
  chave: string
  nome: string
  sub: string
  toques: number | null
  conversas: number | null
  leads: number
  vendas: number
  valor: number | null
  moto?: string | null
  miniatura?: string | null
  permalink?: string | null
}

export interface SmVendasPorPost {
  periodo: { inicio: string; fim: string; dias: number; rotulo: string }
  valoresOcultos: boolean
  kpis: { leads: number; vendas: number; valor: number | null; conversao: number | null; ticket: number | null }
  concentracao: { titulo: string; detalhe: string; posts: Array<{ codigo: string | null; nome: string; formato: SmFormato | null; pilar: SmPilar | null }> } | null
  leadsComPost: number
  minimoConcentracao: number
  porPost: SmLinhaAtribuicao[]
  porCanal: SmLinhaAtribuicao[]
  totais: SmLinhaAtribuicao
  leadsPorFormato: Array<{ formato: SmFormato; rotulo: string; posts: number; leads: number; leadsPorPost: number; amostraPequena: boolean }>
  ciclo: { medianaDias: number | null; vendas: number; emNegociacao: number }
  whatsappConfigurado: boolean
  links: { bio: { slug: string; codigo: string; toques: number }; whatsappLoja: string | null }
  podeCriarPautas: boolean
  souGestor: boolean
}

export type AnaliseSocialConectada = Extract<AnaliseSocialMedia, { conectado: true }>

export interface SmSinal {
  chave: 'retencao' | 'pulo' | 'envios' | 'salvos' | 'curtidas' | 'naoSeguidores'
  rotulo: string
  valor: number | null
  unidade: '%' | 'por mil'
  meta: number | null
  metaTexto: string | null
  status: 'ok' | 'atencao' | 'sem_dados' | 'informativo'
  texto: string
  amostra: number
}

export interface SmReelDiagnostico {
  id: string
  instagramMediaId: string
  nome: string
  permalink: string | null
  miniatura: string | null
  publicadoEm: string
  duracaoSeg: number | null
  retencao: number | null
  pulo: number | null
  enviosMil: number | null
  alcance: number
  multiplo: number | null
  veredito: 'REPETIR' | 'BOM' | 'GANCHO_FRACO' | 'ABAIXO'
}

/** Tela 05 · Desempenho: a análise da aba Social Media, filtrada pelo papel, mais os blocos novos. */
export type SmDesempenho =
  | { conectado: false }
  | (Omit<AnaliseSocialConectada, 'relacaoVendas' | 'funil'> & {
      relacaoVendas: { leadsGerados: number; leadsGanhos: number | null; valorNegociadoTotal: number | null } | null
      funil: Omit<AnaliseSocialConectada['funil'], 'leads' | 'mql' | 'vendas'> & { leads: number | null; mql: number | null; vendas: number | null }
      hierarquia: SmMetricaHierarquia[]
      sinais: SmSinal[]
      reelsDiagnostico: SmReelDiagnostico[]
      testeEmAndamento: SmTesteAB | null
      podeCriarTeste: boolean
      metas: { metaRetencao: number; metaPuloPct: number; metaEnviosMil: number; metaSalvosMil: number; metaCurtidasPct: number }
      souGestor: boolean
      verCrm: boolean
      verVendas: boolean
    })

/** Hierarquia das métricas do método: do centro (vendas) para fora (seguidores). */
export interface SmMetricaHierarquia {
  chave: 'vendas' | 'mql' | 'leads' | 'encaminhamentos' | 'alcance' | 'engajamento' | 'seguidores'
  rotulo: string
  valor: number | null
  detalhe: string
  motivo: string | null
}

export type SmEtapaFunil = 'TOPO' | 'MEIO' | 'FUNDO'
export type SmTurno = 'MANHA' | 'TARDE' | 'NOITE'
export interface SmPostCadencia {
  id: string
  tipo: 'PAUTA' | 'INSTAGRAM'
  titulo: string
  formato: SmFormato
  status: string
  hora: string
  turno: SmTurno
  etapa: SmEtapaFunil | null
  estimada: boolean
}
export interface SmDiaCadencia {
  data: string
  hoje: boolean
  passado: boolean
  preenchidos: number
  posts: number
  turnos: Array<{ turno: SmTurno; etapas: Record<SmEtapaFunil, SmPostCadencia[]>; semEtapa: SmPostCadencia[] }>
}
export interface SmMetodo {
  cadencia: {
    hoje: string
    dias: SmDiaCadencia[]
    aderencia7d: { preenchidos: number; total: number; diasCompletos: number }
    maxPostsDiaRegra: number
    postsDiaMetodo: number
  }
  escada: {
    degraus: ReadonlyArray<{ n: number; nome: string; texto: string }>
    atual: number | null
    nota: string | null
    definidaEm: string | null
  }
  souGestor: boolean
  podeEditarPauta: boolean
}

// ---------- Central Estratégica de Conteúdo ----------

export type CtStatus = 'PLANEJADO' | 'ROTEIRIZADO' | 'AGUARDANDO_APROVACAO' | 'APROVADO' | 'PRONTO_GRAVAR' | 'GRAVADO' | 'EM_EDICAO' | 'PRONTO_PUBLICAR' | 'AGENDADO' | 'PUBLICADO' | 'ANALISADO'
export type CtEtapa = 'TOPO' | 'MEIO' | 'FUNDO'
export type CtPeriodo = 'MANHA' | 'TARDE' | 'NOITE'
export type CtStatusCiclo = 'RASCUNHO' | 'APROVADO' | 'FECHADO' | 'ARQUIVADO'
export type CtTipoItem = 'GANCHO' | 'PERGUNTA' | 'OBJECAO' | 'APRENDIZADO' | 'SUGESTAO'

export interface CtCicloResumo {
  id: string; mes: string; nomeMes: string; versao: number; status: CtStatusCiclo; origem: 'MANUAL' | 'AUTOMATICO'; criadoEm: string
  aprovadoEm: string | null; fechadoEm: string | null; diasProducao: number; videos: number; dossieVersao: number
}
export interface CtVisao {
  mesAtual: string; proximoMes: string; atualId: string | null; ciclos: CtCicloResumo[]; dossieVersao: number; ia: boolean
  souGestor: boolean; podeEditar: boolean; podeAprovar: boolean
  formatos: Record<CtEtapa, Array<{ chave: string; nome: string }>>; temas: Array<{ chave: string; nome: string; semana: number }>; status: CtStatus[]
}
export interface CtMetricas {
  disponivel: boolean; alcance?: number; visualizacoes?: number; curtidas?: number; comentarios?: number; salvamentos?: number; compartilhamentos?: number; visitasPerfil?: number
  tempoMedioSeg?: number | null; taxaPulo?: number | null; retencao?: number | null; duracaoSeg?: number | null; conversas?: number; leads?: number; vendas?: number
  manuais?: Partial<Record<'mensagens' | 'visitasAgendadas' | 'avaliacoesSolicitadas' | 'propostas' | 'cliques', number>>; permalink?: string | null; miniatura?: string | null
}
export interface CtEtapasVideo { roteiro: string; aprovacao: string; gravacao: string; edicao: string; publicacao: string }
export interface CtVideo {
  id: string; codigo: string; semana: number; diaCiclo: number; data: string; horario: string; periodo: CtPeriodo; ordem: number; etapa: CtEtapa
  tema: string; temaChave: string; pilar: string; formato: string; alvoTipo: string; alvo: string; lente: string; persona: string; objetivo: string
  titulo: string; gancho: string; cta: string; status: CtStatus; roteiroOrigem: 'MODELO' | 'IA' | 'MANUAL'; pendenteConfirmacao: string | null; confirmadoEm: string | null
  provaNecessaria: string | null; provaId: string | null; provaOk: boolean | null; pautaId: string | null; permalink: string | null; responsavel: string | null
  metricasManuais: CtMetricas['manuais'] | null; resultado: string | null; aprendizado: string | null; ajusteComentario: string | null
  etapas: CtEtapasVideo; metricas: CtMetricas; nota: number | null
}
export interface CtVideoEdicao {
  titulo: string; gancho: string; contexto: string; desenvolvimento: string; valor: string; cta: string; gravacao: string; cenas: string[]; textosTela: string[]
  legenda: string; duracaoSeg: number; lente: string; lenteMotivo: string; persona: string; objetivo: string; responsavel: string | null; provaId: string | null
  permalink: string | null; resultado: string | null; aprendizado: string | null; melhoria: string | null; metricasManuais: CtMetricas['manuais'] | null
}
export interface CtVideoCompleto extends CtVideoEdicao {
  id: string; cicloId: string; codigo: string; semana: number; diaCiclo: number; data: string; horario: string; periodo: CtPeriodo; ordem: number; etapa: CtEtapa
  tema: string; temaChave: string; pilar: string; formato: string; formatoNome: string; alvoTipo: string; alvo: string; status: CtStatus; roteiroOrigem: 'MODELO' | 'IA' | 'MANUAL'
  pendenteConfirmacao: string | null; confirmadoEm: string | null; confirmacaoNota: string | null; ajusteComentario: string | null; provaNecessaria: string | null
  aprovadoEm: string | null; pautaId: string | null; etapas: CtEtapasVideo; metricas?: CtMetricas
  pauta: { id: string; status: string; codigo: string | null; agendadoPara: string | null; publicadaEm: string | null; permalink: string | null } | null
  prova: CtProva | null
}
export interface CtProgresso { total: number; publicados: number; roteirizados: number; aprovados: number }
export interface CtPainel {
  totais: Record<'planejado' | 'roteirizado' | 'aprovado' | 'gravado' | 'editado' | 'agendado' | 'publicado' | 'pendente' | 'analisado', number>
  porSemana: Record<string, CtProgresso>; porPeriodo: Record<string, CtProgresso>; porEtapa: Record<string, CtProgresso>
  semRoteiroRevisado: number; semProva: number; aguardandoAprovacao: number; pendentesComerciais: number; comResultado: number; atrasados: number; diasProducao: number
  aprendizados: Array<{ codigo: string; texto: string | null }>; prioridades: string[]
}
export interface CtItemChecklist { chave: string; rotulo: string; ok: boolean; detalhe: string; essencial: boolean }
export interface CtCiclo {
  ciclo: { id: string; mes: string; versao: number; status: CtStatusCiclo; dias: string[]; origem: string; geradoPor: string; dossieVersao: number; criadoEm: string; aprovadoEm: string | null; fechadoEm: string | null; consideracoes: { temasContinuar: string[]; temasMudar: string[]; perguntas: number; aprendizados: string[] } | null }
  videos: CtVideo[]; painel: CtPainel; checklist: CtItemChecklist[]; repetidos: Array<{ a: string; b: string; motivo: string; semelhanca: number }>
  hoje: string; nomeMes: string; ia: boolean; souGestor: boolean; podeEditar: boolean; podeAprovar: boolean
}
export interface CtResumoVideo { id: string; codigo: string; titulo: string; tema: string; formato: string; metricas: CtMetricas }
export interface CtFechamento {
  geradoEm: string; mes: string; versao: number; guardado: boolean
  fatos: { planejados: number; publicados: number; comMetricas: number; criterios: Record<CtEtapa, string> }
  melhores: Record<CtEtapa, CtResumoVideo[]>; piores: Record<CtEtapa, CtResumoVideo[]>
  temasContinuar: Array<{ tema: string; etapa: CtEtapa; videos: number }>; temasMudar: Array<{ tema: string; etapa: CtEtapa; videos: number }>
  perguntas: Array<{ id: string; texto: string; ocorrencias: number }>; objecoes: Array<{ texto: string; ocorrencias: number }>
  ganchosTestar: Array<{ texto: string; resultado: string | null }>; aprendizados: Array<{ texto: string; natureza: string }>
  oportunidades: CtResumoVideo[]; hipotesesNaoValidadas: string[]; recomendacoes: Array<{ texto: string; natureza: 'FATO' | 'HIPOTESE' | 'SUGESTAO' }>; avisos: string[]
}
export interface CtDossie {
  avatar: string; dores: string[]; desejos: string[]; objecoes: string[]; emocoes: string[]; crencas: string[]; lentes: string[]; personas: string[]; posicionamento: string[]; regras: string[]
  promessa: { texto: string; aprovada: boolean; condicoes: string }
}
export interface CtDossieTela {
  vigente: { id: string; versao: number; nota: string | null; criadoEm: string; conteudo: CtDossie }
  versoes: Array<{ id: string; versao: number; status: 'VIGENTE' | 'SUBSTITUIDO' | 'PROPOSTA' | 'RECUSADA'; nota: string | null; criadoPor: string; criadoEm: string; decididoEm: string | null }>
  souGestor: boolean; podeEditar: boolean
}
export interface CtItem { id: string; tipo: CtTipoItem; texto: string; natureza: 'FATO' | 'HIPOTESE' | 'SUGESTAO'; tags: Record<string, string>; resultado: string | null; ocorrencias: number; usadoEm: string | null; criadoPor: string; criadoEm: string }
export interface CtBanco {
  itens: CtItem[]
  ganchosPublicados: Array<{ id: string; codigo: string; gancho: string; etapa: CtEtapa; formato: string; formatoNome: string; alvo: string; persona: string; lente: string; metricas: CtMetricas }>
  biblioteca: Array<{ id: string; texto: string; exemplos: string[] }>
}
export type CtTipoProva = 'FOTO_VIDEO' | 'INFO_PRODUTO' | 'CONDICAO_COMERCIAL' | 'GARANTIA' | 'DOCUMENTACAO' | 'INSPECAO' | 'AVALIACAO_CLIENTE' | 'DEPOIMENTO' | 'BASTIDORES' | 'FAQ' | 'POS_VENDA'
export interface CtProvaEntrada { titulo: string; tipo: CtTipoProva; origem?: string | null; link?: string | null; responsavel?: string | null; permissao?: string | null; verificadoEm?: string | null; validoAte?: string | null; situacao?: 'APROVADO' | 'PENDENTE'; nota?: string | null }
export interface CtProva extends Required<Omit<CtProvaEntrada, 'situacao'>> { id: string; situacao: 'APROVADO' | 'PENDENTE'; situacaoEfetiva: 'APROVADO' | 'PENDENTE' | 'VENCIDO'; criadoEm: string }

export type SmVariavelTeste = 'HORARIO' | 'GANCHO' | 'FORMATO' | 'CTA' | 'OUTRO'
export type SmMetricaTeste = 'ALCANCE' | 'ENVIOS' | 'SALVOS' | 'PULO' | 'RETENCAO'

/** Teste A/B (seção 13.3) com o progresso calculado das métricas reais. */
export interface SmTesteAB {
  id: string
  hipotese: string
  descricao: string | null
  variavel: SmVariavelTeste
  metrica: SmMetricaTeste
  metricaRotulo: string
  grupoA: string
  grupoB: string
  horaA: number | null
  horaB: number | null
  amostraAlvo: number
  amostraAtual: number
  status: 'ATIVO' | 'CONCLUIDO' | 'CANCELADO'
  criadoEm: string
  concluidoEm: string | null
  resultado: { mediaA: number | null; mediaB: number | null; nA: number; nB: number; diferenca: number | null; vencedor: 'A' | 'B' | 'EMPATE'; confianca: 'alta' | 'media' | 'baixa' | 'hipotese'; texto: string } | null
  grupos: Record<'A' | 'B', { rotulo: string; posts: number; medidos: number; media: number | null }>
  posts: Array<{ pautaId: string; titulo: string; grupo: 'A' | 'B'; status: string; publicadaEm: string | null; agendadoPara: string | null; valor: number | null; medido: boolean }>
}

export interface SmTesteEntrada {
  hipotese: string
  descricao?: string | null
  variavel: SmVariavelTeste
  grupoA: string
  grupoB: string
  horaA?: number | null
  horaB?: number | null
  metrica?: SmMetricaTeste
  amostraAlvo?: number
  origem?: 'MANUAL' | 'INSIGHT'
  origemRef?: string | null
}

export interface SmGanchoBiblioteca { id: string; texto: string; exemplos: number; criadoEm: string; links: string[]; puloMedio: number | null; comPulo: number; alcanceMedio: number | null }
export interface SmBibliotecaGanchos {
  ganchos: SmGanchoBiblioteca[]
  sugestoes: Array<{ texto: string; midiaIgIds: string[]; puloMedio: number | null; comPulo: number; alcanceMedio: number | null }>
  podeEditar: boolean
}

export type SmAbaAssistente = 'calendario' | 'producao' | 'atendimento' | 'desempenho' | 'atribuicao' | 'permissoes'
export type SmTipoInsight = 'URGENTE' | 'ATENCAO' | 'OPORTUNIDADE' | 'PONTO_FORTE' | 'APRENDIZADO' | 'OBSERVACAO'

/** Assistente da aba (seção 16): frase do momento e as 3 sugestões do motor de insights. */
export interface SmAssistente {
  aba: SmAbaAssistente
  rotulo: string
  frase: string
  /** A mesma frase redigida pela IA (seção 16.3), já guardada; senão a tela pede em /frase. */
  fraseIA: string | null
  ia: boolean
  perguntas: Array<{ id: string; texto: string }>
  sugestoes: Array<{
    chave: string
    tipo: SmTipoInsight
    rotulo: string
    texto: string
    confianca: 'alta' | 'media' | 'baixa' | 'hipotese'
    amostra: number | null
    amostraTexto: string | null
    acao: { rotulo: string; navega: boolean } | null
  }>
  total: number
  recolhido: boolean
  somenteLeitura: boolean
}


// ---------- Copiloto Comercial ----------

export type CpTipoAchado = 'FORTE' | 'ATENCAO' | 'ERRO'
export type CpStatusAcao = 'PENDENTE' | 'FEITA' | 'IGNORADA'
// Fila ao vivo de "próxima melhor ação" do Copiloto (regras, sem IA).
export type CpTipoMotivo = 'WHATS_ESPERANDO' | 'CREDITO_APROVADO' | 'WHATS_SEM_RESPOSTA' | 'FOLLOW_ATRASADO' | 'PEDIU_VISITA' | 'FICHA_CREDITO' | 'FOLLOW_HOJE' | 'PEDIU_SIMULACAO' | 'QUENTE_PARADO' | 'NOVO_SEM_ABORDAGEM' | 'PARADO'
export type CpGrupoFila = 'WHATSAPP' | 'FOLLOW' | 'COMPRA' | 'CARTEIRA'
export interface CpItemFila {
  chave: string
  leadId: string | null
  conversaId: string | null
  followId: string | null
  nome: string
  estagio: string | null
  modelo: string | null
  vendedor: string | null
  pontuacao: number | null
  prioridade: number
  grupo: CpGrupoFila
  motivo: { tipo: CpTipoMotivo; texto: string; passo: string }
  sinais: string[]
  passo: string
}
export interface CpFila { itens: CpItemFila[]; total: number; urgentes: number; porGrupo: Record<CpGrupoFila, number>; geradoEm: string }
export type CpStatusEstudo = 'SUGERIDO' | 'ESTUDANDO' | 'CONCLUIDO' | 'DESCARTADO'
export type CpTipoMemoria = 'OBJETIVO' | 'PREFERENCIA' | 'PONTO_FORTE' | 'PONTO_FRACO' | 'APRENDIZADO' | 'ESTILO'
export interface CpPessoa { pessoa: string; nome: string; tipo: 'EQUIPE' | 'VENDEDOR' | 'EU'; indice?: number | null }
export interface CpAchado { id: string; tipo: CpTipoAchado; natureza: 'FATO'; competencia: string; texto: string }
export interface CpAcao { id: string; dia: string; ordem: number; tipo: string; texto: string; porque: string; refTipo: string | null; refId: string | null; status: CpStatusAcao; feitaEm: string | null; resultado: string | null }
export interface CpRelatorio {
  resumo: string; indoBem: string[]; atencao: string[]; erros: string[]
  dica: { titulo: string; tecnica: string; exemplo: string }; estudoPorque: string; reflexao: string; hipoteses: string[]; foco: string
}
export interface CpLinhaEquipe { vendedorId: string; nome: string; carteira: number; parados: number; semAbordar: number; novos7d: number; movimentos7d: number; fechados7d: number; conversaoLeadAbordado: number | null; tempoAbordagemHoras: number | null; agendaPct: number | null; esperandoWhatsapp: number; indice: number }
export interface CpFatos {
  dia: string
  pessoa: { tipo: 'VENDEDOR' | 'EQUIPE'; nome: string; temWhatsapp: boolean }
  carteira: { LEAD: number; ABORDADO: number; NEGOCIACAO: number; PROPOSTA: number; total: number }
  leadsNovos: { ontem: number; semana: number; semanaAnterior: number }
  movimentos: { semana: Record<string, number>; semanaAnterior: Record<string, number> }
  conversao: { leadParaAbordado: number | null; abordadoParaNegociacao: number | null; negociacaoParaProposta: number | null; propostaParaFechado: number | null; base: number }
  conversaoEquipe: CpFatos['conversao'] | null
  tempoAbordagemHoras: number | null; tempoAbordagemEquipeHoras: number | null
  parados: { total: number; porEstagio: Record<string, number>; semAbordar: number; lista: Array<{ id: string; nome: string; estagio: string; dias: number; modelo: string | null; vendedor?: string | null }> }
  vendas: { mes: number; mesAnteriorMesmoDia: number; semana: number; percentualMeta: number | null; percentualMesDecorrido: number }
  agenda: { previstas7d: number; concluidas7d: number; percentual: number | null; hoje: Array<{ id: string; titulo: string; horario: string | null }> }
  ocorrenciasAbertas: number
  whatsapp: { conectado: boolean; esperandoAgora: number; esperaMaisAntigaHoras: number | null; semResposta: number; tempoAssumirMinutos: number | null; qualificados7d: number; qualificadosAvancaram: number; mensagensVendedor7d: number; percentualComPergunta: number | null; precoNaPrimeiraMensagem: number }
  diasAtivos7d: number
  equipe: CpLinhaEquipe[] | null
}
export interface CpPerfil { id: string; pessoa: string; nivel: 'INICIANTE' | 'INTERMEDIARIO' | 'AVANCADO'; minutosEstudoDia: number; objetivo: string | null; whatsappDiario: boolean }
export interface CpHoje {
  dia: string; origem: 'IA' | 'MODELO'; geradoEm: string; lidoEm: string | null; util: boolean | null; indice: number
  fatos: CpFatos; achados: CpAchado[]; relatorio: CpRelatorio; foco: { chave: string; nome: string; descricao: string }
  acoes: CpAcao[]; indices: Array<{ dia: string; indice: number | null }>
  nome: string; pessoa: string; minha: boolean; somenteLeitura: boolean; iaLigada: boolean; iaPendente: boolean; perfil: CpPerfil
}
export interface CpEvolucao {
  serie: Array<{ dia: string; indice: number | null; carteira: number | null; parados: number | null; semAbordar: number | null; tempoAbordagemHoras: number | null; conversaoLeadAbordado: number | null; agendaPct: number | null; esperandoWhatsapp: number | null; movimentos7d: number | null; acoes: number; acoesFeitas: number }>
  porTipo: Record<string, { total: number; feitas: number; efeito: number }>
  aprendizados: Array<{ texto: string; atualizadoEm: string }>
  estudosConcluidos: number; sequencia: number
}
export interface CpEstudo { id: string; competencia: string; titulo: string; tipo: string; url: string; fonte: string | null; porque: string; origem: 'WEB' | 'BIBLIOTECA'; status: CpStatusEstudo; util: boolean | null; anotacao: string | null; criadoEm: string; concluidoEm: string | null }
export interface CpEstudos { itens: CpEstudo[]; competencias: Array<{ chave: string; nome: string; descricao: string }>; buscaWeb: boolean }
export interface CpConversaItem { id: string; nome: string; status: string; estagio: string | null; modelo: string | null; ultima: { remetente: string; texto: string; em: string } | null; esperando: boolean; esperaMin: number | null; vendedor: string | null; vendedorId: string | null }
export interface CpConteudo { id: string; titulo: string; formato: string | null; link: string; miniatura: string | null; data: string }
export interface CpSugestaoConteudo { leitura: string; etapa: string; tecnica: string; opcoes: Array<{ texto: string; quando: string }>; conteudoId: string | null; conteudoPorque: string | null; cuidado: string | null }
export interface CpSugestao { id: string; conversaId: string; conteudo: CpSugestaoConteudo; origem: 'IA' | 'MODELO'; usadaIndice: number | null; usadaEm: string | null; util: boolean | null; criadoEm: string }
export interface CpConversa {
  id: string; nome: string; status: string; lead: { id: string; estagio: string; modeloInteresse: string | null; observacao: string | null } | null
  vendedorId: string; vendedor: string; conectado: boolean
  mensagens: Array<{ id: string; remetente: string; texto: string; criadoEm: string }>; sugestao: CpSugestao | null; conteudos: CpConteudo[]
}
export interface CpMensagem { id: string; autor: 'USUARIO' | 'COPILOTO'; texto: string; origem: string | null; criadoEm: string }
export interface CpPlaybookSemanal { id: string; semana: string; foco: string; gargalo: string; origem: string; indiceAntes: number | null; indiceDepois: number | null; geradoEm: string; conteudo: { titulo: string; situacao: string; passos: string[]; abordagemPronta: string; exercicio: string; criterio: string; fontes: string[] } }
export interface CpAnotacaoPergunte { id: string; titulo: string | null; trecho: string; atualizadoEm: string; ensinando: boolean; memoriaId: string | null }
export interface CpMuseToken { id: string; nome: string | null; prefixo: string; papel: string; acesso: string; expiraEm: string; revogadoEm: string | null; ultimoUsoEm: string | null; criadoEm: string; ativo: boolean }
export interface CpMuseTokenGerado extends CpMuseToken { token: string; aviso: string }
export type CentralUltronStatus = 'PENDENTE' | 'RECEBIDA' | 'CONCLUIDA' | 'CANCELADA' | 'VENCIDA'
export interface CentralUltronDiretiva {
  id: string; titulo: string; instrucao: string; prioridade: string; prazoEm: string | null
  alvoTipo: string; origem: string; criadoPorPapel: string; criadoEm: string; canceladaEm: string | null
  meuStatus: CentralUltronStatus | null; podeCancelar: boolean
  destinatarios: Array<{ pessoa: string; nome: string; status: CentralUltronStatus; recebidaEm: string | null; concluidaEm: string | null }>
  resumo: { total: number; pendentes: number; recebidas: number; concluidas: number; vencidas: number; canceladas: number }
}
export interface CentralUltronMensagem {
  id: string; grupoId: string; conversaId: string; remetentePessoa: string; remetentePapel: string; remetenteNome: string
  destinatarioPessoa: string; destinatarioNome: string; alvoTipo: string; tipo: string; assunto: string; mensagem: string
  prioridade: string; emRespostaAId: string | null; aprendizadoId: string | null; status: string; criadoEm: string
}
export interface CentralUltronAgente {
  pessoaId: string; id: string; nome: string; papel: string; funcao: string | null; ehEu: boolean
  conectado: boolean; ultimoUsoEm: string | null; doutrinaVersaoConfirmada: number | null
  doutrinaDesatualizada: boolean; podeReceber: boolean
}
export interface CentralUltronAprendizado {
  id: string; autorPessoa: string; autorPapel: string; autorNome: string; categoria: string
  titulo: string; conteudo: string; palavrasChave: string[]; visibilidade: string; status: string
  fonteMensagemId: string | null; conversaId: string | null; podeAprovar: boolean; criadoEm: string
}
export interface CentralUltronDoutrina {
  versao: number; titulo: string; regras: string; diretrizes: string; informacoes: string
  origem: 'BASE' | 'PUBLICADA'; publicadaEm: string | null; leituraObrigatoria: string; precedencia: string
  minhaVersaoConfirmada: number | null; desatualizado: boolean | null
}
export interface CentralUltronPainel {
  papel: string; pessoa: string; podeCriar: boolean; veCentralInteira: boolean
  hierarquia: { centro: string; regra: string; ordem: string[]; confirmar: string }
  livroRegras: { versao: number; titulo: string; precedenciaTexto: string; regras: string[]; canalAgentes: string }
  veAuditoriaMensagens: boolean; podeEnviarMensagemEquipe: boolean
  pessoas: Array<{ id: string; nome: string; papel: string }>
  agentes: CentralUltronAgente[]
  opcoesAlvoMensagem: Array<{ alvoTipo: string; permitido: boolean; descricao: string }>
  tiposMensagem: string[]
  aprendizados: CentralUltronAprendizado[]
  diretivas: CentralUltronDiretiva[]
  mensagens: CentralUltronMensagem[]
  doutrina: CentralUltronDoutrina
  podePublicarDoutrina: boolean
  agentesDoutrina: Array<{ pessoa: string; nome: string; versaoConfirmada: number | null; desatualizado: boolean }>
  consultaAutomatica: { regra: string; endpointLeve: string; endpointCompleto: string; alvoSegundos: number; proximaConsultaSegundos: number; tarefaRecorrente: string; limiteHonesto: string; janelaConsulta: string; gatilhos: string[]; instrucaoPronta: string; superPrompt: string }
  alertaVencidas: Array<{ diretivaId: string; titulo: string; prioridade: string; prazoEm: string | null; pessoa: string; nome: string }>
  resumo: { minhasAbertas: number; minhasVencidas: number; vencidasEquipe: number; mensagensPendentes: number; total: number }
}
export interface CpMemoria { id: string; tipo: CpTipoMemoria; texto: string; natureza: 'FATO' | 'HIPOTESE' | 'PEDIDO'; origem: 'USUARIO' | 'COPILOTO' | 'RESULTADO'; ativa: boolean; criadoEm: string; atualizadoEm: string }


// ---------- Assistente Comercial — Central de Inteligência ----------

export type IntelSeveridade = 'CRITICO' | 'ALTO' | 'MODERADO' | 'MONITORAMENTO'
export type IntelDepartamento = 'TRAFEGO' | 'SOCIAL_MEDIA' | 'COMERCIAL' | 'GESTAO' | 'FINANCEIRO'
export type IntelEtapa = 'LEAD' | 'ABORDADO' | 'NEGOCIACAO' | 'PROPOSTA' | 'FECHADO'
export type IntelStatusAcao = 'IDENTIFICADA' | 'AGUARDANDO_APROVACAO' | 'PLANEJADA' | 'EM_EXECUCAO' | 'AGUARDANDO_VALIDACAO' | 'CONCLUIDA' | 'NAO_ATINGIU' | 'CANCELADA'
export type IntelModuloRelatorio = 'JORNADA' | 'TRAFEGO' | 'SOCIAL_MEDIA' | 'VENDAS' | 'FINANCEIRO'
export type IntelTipoReuniao = 'TRAFEGO' | 'COMERCIAL' | 'INTEGRADA'
type Contagens = Record<IntelEtapa, number>
type Num = number | null
export interface IntelCenario { nome: string; conversoes: Num[]; conversaoTotal: Num; leadsNecessarios: Num; volumes: Record<IntelEtapa, Num>; vendasEsperadas: Num; investimento: number; cplMaximo: Num; custoPorVenda: Num; faturamentoProjetado: Num }
export interface IntelProjecao { suficiente: boolean; motivo: string | null; ritmoMes: Num; ritmoRecente: Num; conservador: Num; base: Num; otimista: Num; formula: string }
export interface IntelCriterios { amostraMinima: number; desvioAltoPP: number; desvioModeradoPP: number; atingimentoCriticoPct: number; ritmoInvestimentoAltoPct: number; cplToleranciaPct: number; impactoCriticoPctMeta: number }
export interface IntelFonte { modulo: string; nome: string; status: 'OK' | 'ATRASADO' | 'ERRO' | 'SEM_CONEXAO' | 'MANUAL' | 'SEM_DADOS'; ultimaAtualizacao: string | null; detalhe: string; fechamento: { modulo: string; dia: string; versao: number; confirmadoEm: string; geradoPorNome: string } | null }
export interface IntelDiagnostico {
  chave: string; departamento: IntelDepartamento; departamentoNome: string; severidade: IntelSeveridade; problema: string; evidencia: string; meta: string | null; atual: string | null; diferenca: string | null
  hipoteses: string[]; confianca: 'ALTA' | 'MEDIA' | 'BAIXA'; impacto: { vendas: Num; faturamento: Num; texto: string }; acao: string; prazoDias: number
  indicador: { chave: string; nome: string; atual: Num; meta: Num; melhorQuando: 'MAIOR' | 'MENOR'; unidade: string }
  id: string | null; ocorrencias: number; desde: string | null; acoes: Array<{ id: string; status: IntelStatusAcao }>
}
export interface IntelLinhaScore { nome: string; valor: string; meta: string | null; status: 'OK' | 'ATENCAO' | 'CRITICO' | 'SEM_DADOS' | 'INFO'; nota?: string }
export interface IntelScorecard { departamento: IntelDepartamento; nome: string; controla: string; linhas: IntelLinhaScore[]; diagnosticos: number }
export interface IntelCentral {
  geradoEm: string
  periodo: { inicio: string; fim: string; mes: string; hoje: string; mesInteiro: boolean }
  acesso: { verInvestimento: boolean; verFinanceiro: boolean; verProLabore: boolean }
  premissas: {
    metaFaturamentoMensal: number; ticketMedio: number; orcamentoMarketing: number; metaVendas: Num; tetoCustoMarketingVenda: Num
    vendedores: { planejados: number | null; cadastrados: number }; metasConversao: [number, number, number, number]; margemContribuicaoVenda: Num
    diasUteisSemana: number[]; criterios: IntelCriterios; personalizado: { conversoes?: number[]; ticket?: number; orcamento?: number } | null; atualizadoEm: string; atualizadoPor: string | null
  }
  resumo: {
    faturamento: { meta: number; realizado: number; atingimento: Num; falta: number; mesAnteriorMesmoPonto: number; projecaoBase: Num }
    vendas: { meta: Num; realizado: number; previstasBase: Num; falta: Num; ticketReal: Num }
    investimento: { orcamento: number; realizado: Num; disponivel: number; proporcional: Num; fonte: string | null } | null
    leadsMes: number; cplMes: Num; custoMarketingPorVenda: Num; conversaoTotalRef: Num; atingimentoPrevisto: Num
  }
  metas: {
    calendario: { total: number; decorridos: number; restantes: number }
    ritmoVendas: { falta: Num; porDia: Num }; ritmoFaturamento: { falta: Num; porDia: Num }
    leadsNecessarios: { comConversaoAtual: Num; comMetas: Num; faltamComConversaoAtual: Num; geradosNoMes: number }
    cplMaximo: { comConversaoAtual: Num; comMetas: Num } | null; custoMaximoPorVenda: Num
    projecao: IntelProjecao; pipeline: { propostasAbertas: number; vendasEsperadas: Num; formula: string }
  }
  cenarios: IntelCenario[]
  funil: {
    oficial: { contagens: Contagens; fonte: 'LEADS' | 'MANUAL'; conversoes: Num[]; acumulada: Num[]; metasOficiais: Array<{ etapa: string; tipoMeta: string; metaPct: number; metaCusto: Num }> }
    porAvanco: { contagens: Contagens }
    coorte: { contagens: Contagens; conversoes: Num[] }
    referencia: { contagens: Contagens; conversoes: Num[]; conversaoTotal: Num; tempoMedioDias: Num[]; perdas: Array<{ absoluta: Num; taxa: Num }>; impactoVendas: Num[]; periodo: { inicio: string; fim: string } }
    metasConversao: number[]
    custoAcumulado: Record<IntelEtapa, Num> | null
    gargalo: { passagem: string; indice: number; vendasPerdidas: number; faturamento: Num } | null
  }
  trafego: null | {
    conectado: boolean; conta: string | null
    plataforma: { gasto: number; impressoes: number; alcanceSomado: number; cliques: number; cliquesLink: number; conversas: number; leads: number; ctr: Num; cpc: Num; cpm: Num; custoResultado: Num } | null
    crm: { leadsTrafego: number; cplCrm: Num; leadsTodos: number; custoPorLeadTodos: Num }
    qualidade: { trafego: { leads: number; negociacao: number; taxaNegociacao: Num }; outros: { leads: number; negociacao: number; taxaNegociacao: Num } }
    atribuicao: { regra: string; vendas: number; faturamento: number; custoPorVenda: Num; roas: Num }
    ritmo: { gastoMes: Num; orcamentoProporcional: Num; pct: Num; projecaoMes: Num }
    campanhas: Array<{ id: string; nome: string; gasto: number; impressoes: number; cliquesLink: number; conversas: number; leads: number; ctr: Num; cpc: Num; custoResultado: Num }>
  }
  social: null | { conectado: boolean; erro?: string; conta?: string; ultimaSincronizacaoEm?: string | null; qualidade?: string
    producao?: { planejadas: number; publicadasPelaProducao: number; publicacoesNoFeed: number; metaPublicacoes: number; diasComPost: number; maiorIntervalo: number }
    distribuicao?: { alcanceMedioDia: Num; alcanceMedioDiaAnterior: Num; visualizacoes: Num; visualizacoesAnterior: Num; shareNaoSeguidores: Num }
    atencao?: { reels: number; tempoMedioAssistidoSeg: Num }
    interesse?: { interacoes: Num; interacoesAnterior: Num; taxaEngajamento: Num; visitasPerfil: Num; visitasPerfilAnterior: Num; toquesLinks: Num; cliquesLinksRastreados: number }
    conversao?: { novosSeguidores: number; crescimentoLiquido: number; taxaVisitaSeguidor: Num; leadsOrganicos: number; vendasAtribuidas: number; faturamentoAtribuido: number }
  }
  equipe: null | { linhas: Array<{ vendedorId: string; nome: string; carteira: number; parados: number; semAbordar: number; novos7d: number; movimentos7d: number; fechados7d: number; conversaoLeadAbordado: Num; tempoAbordagemHoras: Num; agendaPct: Num; esperandoWhatsapp: number; indice: number }>; tempoAbordagemHoras: Num; parados: number; semAbordar: number; whatsapp: { esperando: number; semResposta: number; tempoAssumirMinutos: Num }; agendaPct: Num }
  financeiro: null | { faturamentoBruto: number; comissoes: number; proLabore: Num; investimentoMarketing: Num; despesasLancadas: Record<string, number>; totalLancado: number; margemContribuicao: Num; margemConfigurada: boolean; roasGeral: Num; avisos: string[] }
  estoque: { disponiveis: number; reservadas: number; diasMedio: Num; maisAntigas: Array<{ modelo: string; dias: number }> }
  fontes: IntelFonte[]
  inconsistencias: Array<{ titulo: string; detalhe: string; validar: string }>
  vendedoresAtivos: number
  serieMes: Array<{ dia: string; vendas: number; leads: number; gasto: Num }>
  diagnosticos: IntelDiagnostico[]
  departamentos: IntelScorecard[]
  acoesResumo: { abertas: number; atrasadas: number; concluidas: number; concluidasNoPrazo: number; proximas: IntelAcao[] }
  podeEditarPremissas: boolean; dono: boolean
}
export interface IntelPremissasEdicao {
  metaFaturamentoMensal: number; ticketMedio: number; orcamentoMarketing: number; vendedoresPlanejados: number | null
  metaLeadAbordado: number; metaAbordadoNegociacao: number; metaNegociacaoProposta: number; metaPropostaFechamento: number
  margemContribuicaoVenda: number | null; diasUteisSemana: string; cenarioPersonalizado: { conversoes: number[]; ticket?: number; orcamento?: number } | null; criterios: Partial<IntelCriterios>
}
export interface IntelAcao {
  id: string; diagnosticoId: string | null; titulo: string; problema: string; evidencias: string | null; objetivo: string | null; departamento: IntelDepartamento
  responsavelId: string | null; responsavelNome: string | null; colaboradores: string[] | null; prazo: string | null; prioridade: IntelSeveridade
  indicadorChave: string | null; indicadorNome: string | null; valorInicial: Num; metaEsperada: Num; melhorQuando: 'MAIOR' | 'MENOR' | null
  status: IntelStatusAcao; justificativa: string | null; comentarios: Array<{ autor: string; texto: string; em: string }> | null; evidenciasExecucao: string | null
  resultadoValor: Num; resultadoEm: string | null; criadoPor: string; aprovadoPor: string | null; aprovadoEm: string | null; criadoEm: string
  indicadorAtual?: Num; atingiu?: boolean | null; atrasada?: boolean
}
export interface IntelAcaoNova {
  diagnosticoId?: string | null; titulo: string; problema: string; evidencias?: string | null; objetivo?: string | null; departamento: IntelDepartamento
  responsavelId?: string | null; prazo?: string | null; prioridade: IntelSeveridade; indicadorChave?: string | null; metaEsperada?: number | null
}
export interface IntelIndicadorRelatorio { chave: string; nome: string; valor: Num; unidade: 'BRL' | 'PCT' | 'NUM'; meta: Num; desvio: Num; formula: string; fonte: string; natureza: string }
export interface IntelPrevia {
  modulo: IntelModuloRelatorio; nome: string; dia: string; indicadores: IntelIndicadorRelatorio[]; alertas: Array<{ severidade: IntelSeveridade; problema: string; evidencia: string }>
  incompletos: string[]; hash: string
  ultimo: { id: string; versao: number; confirmadoEm: string; geradoPorNome: string; igual: boolean; diferencas: Array<{ chave: string; nome: string; confirmado: Num; aoVivo: Num }> } | null
}
export interface IntelRelatorio { id: string; modulo: IntelModuloRelatorio; dia: string; versao: number; status: 'VALIDO' | 'SUBSTITUIDO'; indicadores: IntelIndicadorRelatorio[]; alertas: IntelPrevia['alertas']; geradoPorNome: string; confirmadoEm: string; observacao: string | null; hash: string }
export interface IntelAuditoria { id: string; entidade: string; entidadeId: string | null; acao: string; campo: string | null; antes: unknown; depois: unknown; autorNome: string; em: string }
export interface IntelDiagnosticoHistorico { id: string; chave: string; periodo: string; departamento: IntelDepartamento; severidade: IntelSeveridade; problema: string; status: 'ATIVO' | 'RESOLVIDO'; ocorrencias: number; primeiraVezEm: string; ultimaVezEm: string; resolvidoEm: string | null }
export interface IntelResposta { pergunta: string; resposta: string; status: 'OK' | 'ATENCAO' | 'CRITICO' | 'SEM_DADOS' }
export interface IntelReuniaoPauta {
  tipo: IntelTipoReuniao; periodo: IntelCentral['periodo']; pauta: IntelResposta[]; diagnosticos: IntelDiagnostico[]; resumo: IntelCentral['resumo']; retrato: Record<string, unknown>
  anterior: { id: string; data: string; titulo: string; notas: string | null; retrato: Record<string, unknown>; acoes: IntelAcao[] } | null
  pendentes: IntelAcao[]
}
export interface IntelReuniaoRegistro { id: string; tipo: IntelTipoReuniao; data: string; titulo: string; notas: string | null; retrato: Record<string, unknown>; acoesIds: string[]; criadoPor: string }
export interface IntelLeitura { origem: 'IA' | 'MODELO'; resumo: string; prioridades: string[]; perguntas: string[] }

export interface SaudeBanco { usadoMB: number; limiteMB: number; alertaMB: number; nivel: 'OK' | 'ALERTA' | 'CRITICO'; medidoEm: string }

// ---------- Follow e Reativação ----------
export type CanalFollow = 'WHATSAPP' | 'LIGACAO' | 'VISITA' | 'EMAIL' | 'OUTRO'
export type MotivoPerda = 'SEM_MOMENTO' | 'SEM_CREDITO' | 'PRECO' | 'SEM_RESPOSTA' | 'CONCORRENCIA' | 'SEM_ESTOQUE' | 'DESISTIU' | 'OUTRO'
export type Temperatura = 'FRIO' | 'MORNO' | 'QUENTE'
export interface PassoCadenciaRobo { dias: number; texto: string; midia: 'NENHUMA' | 'FOTO_MOTO' | 'VIDEO_MOTO' | 'IMAGEM'; imagem?: string | null }
export interface CadenciaRobo { id: string; nome: string; descricao: string; passos: PassoCadenciaRobo[] }
// CREDITO = nova análise de crédito do vendedor (depois da recusa); convive com o follow comum.
export interface FollowLead { id: string; agendadoPara: string; canal: CanalFollow | null; nota: string | null; tipo?: 'CONTATO' | 'CREDITO'; contexto?: { conversaId: string; bancos: string[]; recusadoEm: string } | null; status?: 'PENDENTE' | 'FEITO' | 'CANCELADO'; feitoEm?: string | null; resultado?: string | null; criadoPor?: string | null; criadoEm?: string }
// Por onde mandar a mensagem do follow: a conversa no WhatsApp do sistema (ou o motivo de não dar) e o texto sugerido.
export interface WhatsappDoFollow { conversaId: string | null; vendedorId: string | null; motivo: string | null; telefone: string | null; sugestao: string }
export interface NovoFollow { agendadoPara: string; canal?: CanalFollow; nota?: string; motivoReagendamento?: string }
// Ligações auditáveis (lembretes por lead, cadências e auditoria).
export type ResultadoLigacao = 'ATENDEU' | 'NAO_ATENDEU' | 'CAIXA_POSTAL' | 'OCUPADO' | 'NUMERO_ERRADO' | 'PEDIU_RETORNO'
export type AlertaLigacao = 'SEM_DISCAR' | 'DURACAO_INCOERENTE' | 'REGISTRO_RAPIDO' | 'FORA_DO_HORARIO' | 'EM_SERIE' | 'ATRASADA'
export type GatilhoCadencia = 'LEAD_NOVO' | 'LEAD_ANUNCIO' | 'LEAD_WHATSAPP'
export interface Ligacao {
  id: string; leadId: string; vendedorId: string | null; cadenciaId: string | null; cadenciaNome: string | null
  passo: number | null; totalPassos: number | null; instrucao: string | null; agendadaPara: string
  status: 'PENDENTE' | 'FEITA' | 'CANCELADA'; motivoCancelada: string | null
  discadaEm: string | null; discagens: number; dispositivo: 'CELULAR' | 'COMPUTADOR' | null
  registradaEm: string | null; registradaPor: string | null; resultado: ResultadoLigacao | null; duracaoSeg: number | null; resumo: string | null
  alertas: AlertaLigacao[]; criadoPor: string | null; criadoEm: string; adiamentos: number
}
// Ligação da própria pessoa que chegou na hora (aviso na tela, pela barra lateral).
export interface LigacaoAgora { id: string; agendadaPara: string; passo: number | null; totalPassos: number | null; instrucao: string | null; discadaEm: string | null; discagens: number; status: 'PENDENTE'; lead: { id: string; nomeCliente: string; telefone: string | null } }
export interface LigacaoComLead extends Ligacao { lead: { id: string; nomeCliente: string; telefone: string | null; estagio: EstagioLead; modeloInteresse: string | null; vendedor: { id: string; nome: string } | null } }
export interface PassoCadencia { aposMinutos: number | null; dia: number; hora: string | null; instrucao: string }
export interface CadenciaLigacao { id: string; nome: string; ativa: boolean; gatilho: GatilhoCadencia | null; pararAoAtender: boolean; passos: PassoCadencia[]; criadoEm: string; atualizadoEm: string }
export interface AuditoriaLigacoes {
  dias: number
  resumo: Array<{ vendedorId: string | null; nome: string; previstas: number; feitas: number; noPrazo: number; atrasadas: number; naoFeitas: number; atendidas: number; comAlerta: number; minutosAteLigar: number | null; duracaoMediaSeg: number | null }>
  atencao: LigacaoComLead[]
  recentes: LigacaoComLead[]
}
export interface RegistroLigacao { resultado: ResultadoLigacao; duracaoSeg?: number; resumo?: string; retornoEm?: string }

export interface NotaLead { id: string; texto: string; autorId: string; autorNome: string | null; criadoEm: string; atualizadoEm: string; podeEditar: boolean }
export interface FollowComLead extends FollowLead { lead: { id: string; nomeCliente: string; telefone: string | null; estagio: EstagioLead; modeloInteresse: string | null; vendedor: { id: string; nome: string } | null } }
export interface LeadPerdido extends Omit<Lead, 'historico'> {
  historico: Array<{ estagioAnterior: EstagioLead | null; estagioNovo: EstagioLead; criadoEm: string }>
  perdidoEm: string; estagioAntesDaPerda: EstagioLead | null; contatosFeitos: number; proximoFollow: FollowLead | null
}
export interface Reativacao {
  leads: LeadPerdido[]
  resumo: { total: number; followsPendentes: number; reativados30d: number; porMotivo: Array<{ motivo: MotivoPerda | 'SEM_MOTIVO'; n: number }>; porTemperatura: Array<{ temperatura: Temperatura | 'SEM_TEMPERATURA'; n: number }> }
}

export type TipoAchadoAuditoria = 'vendas' | 'pagamentos' | 'financeiro' | 'leads'
export interface RegistroAuditoria { id: string; data: string; valor: number; rotulo: string; detalhe: string | null; antigo: boolean }
export interface AchadoAuditoria { chave: string; tipo: TipoAchadoAuditoria; remover: RegistroAuditoria; manter: RegistroAuditoria | null; motivo: string; confianca: 'alta' | 'media' | 'conferir'; sugerido: boolean; diasDiferenca: number; mesRemovido: string; mesMantido: string | null }
export interface MesAuditoria { mes: string; vendas: number; receita: number; proLabore: number; comissao: number; vendasAntigas: number; repetidas: number; receitaRepetida: number; receitaCorrigida: number; proLaboreCorrigido: number; comissaoCorrigida: number; vendasCorrigidas: number; leads: number; leadsRepetidos: number; fechadosCrm: number; vendasSemLead: number }
export interface VendaRevisao { id: string; data: string; valor: number; proLabore: number; comissao: number; vendedor: string | null; cliente: string | null; observacao: string | null; lancadaEm: string; comissaoPaga: boolean; antigo: boolean; noCrm: boolean }
export interface AuditoriaDados { origemConhecida: boolean; geradoEm: string; resumo: Record<TipoAchadoAuditoria, { total: number; sugeridos: number }>; meses: MesAuditoria[]; achados: AchadoAuditoria[]; ultimaCorrecao: { id: string; criadoEm: string; quantidade: number } | null }
export interface ImportacaoNeonTabela { tabela: string; rotulo: string | null; total: number; jaExistem: number; casados: number; renumerados?: number; novos: number; de: string | null; ate: string | null; colunasIgnoradas: number }
export interface ImportacaoNeon {
  configurado: boolean
  status: 'SIMULADO' | 'IMPORTANDO' | 'CONCLUIDA' | null
  simuladoEm: string | null
  iniciadoEm: string | null
  concluidoEm: string | null
  relatorio: { ultimaMigracaoFonte: string | null; contaAntigaIgual: boolean; tabelas: ImportacaoNeonTabela[]; vendasRepetidas: number; vendasNoAtualDesde: string | null; total: number } | null
  progresso: { total: number; feitos: number; inseridos: number; existentes: number; casados: number; renumerados?: number; falhas: number; ultimasFalhas: Array<{ tabela: string; id: string; erro: string }> } | null
}

/** Teste real do armazenamento de arquivos (Supabase) e o quanto a Biblioteca e os stories ocupam. */
export interface ArmazenamentoArquivos {
  situacao: 'OK' | 'BLOQUEADO' | 'ERRO' | 'SEM_CONFIG'; leitura: number | null; gravacao: number | null; mensagem: string
  arquivos: { quantidade: number; mb: number; videos: number; videosMB: number }; limiteGratisMB: number
}
export interface EspacoBanco {
  usadoMB: number
  limiteMB: number
  blobConfigurado: boolean
  supabaseConfigurado: boolean
  naVercel: { quantidade: number; mb: number }
  compactaveisMB: number
  tabelas: Array<{ tabela: string; rotulo: string | null; mb: number; linhas: number }>
  liberar: Record<'eventos' | 'imagens' | 'midias', { quantidade: number; mb: number }>
}

export interface SimulacaoJornada {
  permitido: boolean
  total: number; jaMigrados: number; aMigrar: number
  porEstagioAntigo: Record<string, number>; porEtapaNova: Record<string, number>
  pares: Array<{ de: string; n: number }>
  revisarEtapa: number; perdidos: number
  motivos: Array<{ antigo: string; novo: string; destino: string; n: number }>
  levantamento: { aVista: number; financiado: number; semInformacao: number }
  clientes: { jaExistem: number; aCriar: number; comTelefone: number; semTelefone: number; telefonesRepetidos: number; leadsJuntados: number; exemplos: Array<{ nome: string; telefone: string; leads: number }> }
  conferencia: { leadsAntes: number; leadsDepois: number; nenhumPerdido: boolean }
}
export interface StatusJornada {
  total: number; migrados: number; pendentes: number; clientes: number; semCliente: number
  jornada: Array<{ etapa: string; fase: 'PRE_VENDA' | 'VENDA' | 'FECHAMENTO'; ativos: number; perdidos: number }>
  conferencia: Array<{ de: string | null; para: string | null; revisarEtapa: boolean; n: number }>
}

export type EtapaJornada = 'LEAD' | 'ABORDADO' | 'LEVANTAMENTO' | 'MQL' | 'SQL' | 'NEGOCIACAO' | 'PROPOSTA' | 'AGENDAMENTO' | 'VISITA' | 'VENDA'
export interface ChecklistJornada {
  etapa: EtapaJornada
  proximas: Array<{ etapa: EtapaJornada; faltando: string[] }>
  levantamentoFalta: string[]
  motivos: string[]
  pendencias?: string[]
}
export interface PropostaLead { id: string; preco: number; entrada: number | null; parcela: number | null; prazo: number | null; validade: string | null; enviadaEm: string | null; respondidaEm: string | null; resultado: string | null; criadoEm: string }
export interface VisitaLead { id: string; marcadaPara: string; confirmadaEm: string | null; checkinEm: string | null; falta: boolean; remarcacoes: number; resultado: string | null }
export interface DetalheJornada {
  checklist: ChecklistJornada
  propostas: PropostaLead[]
  visitas: VisitaLead[]
  passagens: Array<{ id: string; passadaEm: string; resumo: string | null; devolvida: boolean; motivoDevolucao: string | null; sdrNome: string | null; vendedorNome: string | null }>
  atividades: Array<{ id: string; agendadoPara: string; nota: string | null }>
  podePassar: boolean
  podeDevolver: boolean
}
export interface PessoaRodizio { vendedorId: string; nome: string; papel: 'SDR' | 'VENDEDOR'; disponivel: boolean; ultimoRecebidoEm: string | null }
export interface LeadCredito {
  id: string; nomeCliente: string; etapa: 'MQL' | 'SQL'; entrouNaEtapaEm: string | null; modeloInteresse: string | null; vendedor: { nome: string } | null
  fichaId: string | null; conversaId: string | null
  analises: Array<{ id: string; banco: string; status: string; enviadaEm: string | null; respondidoEm: string | null; validadeAte: string | null; condicaoAprovada: string | null; venceEmDias: number | null }>
}
export type UnidadeTempo = 'MINUTOS' | 'HORAS' | 'DIAS'
export interface PremissasJornada {
  temposMaximos: Record<EtapaJornada, { valor: number | null; unidade: UnidadeTempo; fonte: 'HISTORICO' | 'APROVADO' | 'SEM_LIMITE' | 'DATA_MARCADA' | 'VALIDADE'; sugerido?: number | null }>
  criteriosLevantamento: string[]
  faltasAtePerda: number
  posVendaPrazos: { entrega: number; documentacao: number; primeiraRevisao: number }
  volumeMinimoDetectores: number
  metaDiariaSdr: { valor: number | null; sugerido: number | null; fonte: 'APROVADO' | 'HISTORICO' | 'SEM_HISTORICO' }
}
export interface HistoricoParametro { id: string; nome: string; valorAnterior: unknown; valorNovo: unknown; origem: 'HISTORICO' | 'MANUAL'; justificativa: string; autorId: string; criadoEm: string }

// PDF 02 · régua de cobrança das Atividades (ATV), por tipo de origem.
export interface ConfigReguaCobranca { lembreteMinAntes: number; segundoAlertaMin: number; escalonamentoMin: number; escalonarPara: 'SUPERVISOR' | 'GESTOR' | 'DONO' }
export interface ReguaCobrancaResp { modo: 'REGISTRO' | 'ENVIO'; origens: Record<string, ConfigReguaCobranca> }

// PDF 02 · dicionário de métricas (ficha única e leitura com a comparação padrão).
export type UnidadeMetrica = 'QTD' | 'PCT' | 'BRL' | 'MIN' | 'DIAS' | 'X'
export interface FichaMetrica {
  chave: string; lote: 1 | 2 | 3 | 4 | 5; nome: string; definicao: string; formula: string; fonte: string; janela: string; comparacao: string
  unidade: UnidadeMetrica; melhor: 'MAIOR' | 'MENOR' | 'NEUTRO'; aditiva: boolean; retrato?: boolean; responsavel: string; quemVe: string[]
  faixas?: { bom: number; critico: number } | null; versao: number; aprovadoPor: string | null; aprovadoEm: string | null
}
export interface VersaoMetrica { id: string; versao: number; ficha: Partial<FichaMetrica>; justificativa: string; autorId: string; aprovadoPor: string | null; aprovadoEm: string | null; criadoEm: string }
export interface PeriodoMetrica { inicio: string; fim: string }
export interface LeituraMetrica {
  chave: string; nome: string; unidade: UnidadeMetrica; melhor: 'MAIOR' | 'MENOR' | 'NEUTRO'; versao: number
  periodo: PeriodoMetrica; valor: number | null; amostra?: number; detalhe?: unknown
  anterior: { periodo: PeriodoMetrica; valor: number | null } | null
  variacao: number | null; projecao: number | null; padrao: number | null; faixa: 'BOM' | 'ATENCAO' | 'CRITICO' | null
}
export const metricasApi = {
  ler: (chaves: string[], periodo?: PeriodoMetrica, vendedorId?: string) => {
    const q = new URLSearchParams({ chaves: chaves.join(',') })
    if (periodo) { q.set('inicio', periodo.inicio); q.set('fim', periodo.fim) }
    if (vendedorId) q.set('vendedorId', vendedorId)
    return request<{ periodo: PeriodoMetrica; leituras: LeituraMetrica[] }>(`/pro-labore/metricas?${q}`)
  },
  fichas: () => request<FichaMetrica[]>('/pro-labore/metricas/fichas'),
  ficha: (chave: string) => request<{ ficha: FichaMetrica; versoes: VersaoMetrica[] }>(`/pro-labore/metricas/fichas/${chave}`),
  novaVersao: (chave: string, d: { nome?: string; definicao?: string; responsavel?: string; quemVe?: string[]; faixas?: { bom: number; critico: number } | null; justificativa: string }) =>
    request<{ ficha: FichaMetrica; versoes: VersaoMetrica[] }>(`/pro-labore/metricas/fichas/${chave}`, { method: 'PUT', body: JSON.stringify(d) }),
}

// PDF 02 · 4.8 qualidade dos dados e 4.7 matriz de ações.
export interface CorrecaoPendente { id: string; registroTabela: string; registroId: string; leadId: string | null; regra: string; problema: string; classificacao: 'INCOMPLETO' | 'SUSPEITO'; oQueFalta: string; responsavelId: string | null; responsavel: string; lead: string | null; status: 'ABERTA' | 'RESOLVIDA'; criadaEm: string; resolvidaEm: string | null }
export const qualidadeApi = {
  correcoes: (f: { responsavelId?: string; regra?: string; status?: 'ABERTA' | 'RESOLVIDA' } = {}) => {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][])
    return request<{ regras: Record<string, { nome: string; classificacao: string }>; porRegra: Record<string, number>; porResponsavel: Array<{ responsavelId: string | null; nome: string; total: number }>; itens: CorrecaoPendente[] }>(`/pro-labore/qualidade/correcoes?${q}`)
  },
  avaliar: () => request<{ qualidadeAbertas: number; qualidadeResolvidas: number; qualidadeProblemas: number }>('/pro-labore/qualidade/avaliar', { method: 'POST', body: '{}' }),
  doLead: (id: string) => request<{ classificacao: 'CONFIRMADO' | 'INCOMPLETO' | 'SUSPEITO'; correcoes: CorrecaoPendente[] }>(`/pro-labore/qualidade/leads/${id}`),
  corrigirOrigem: (id: string, origemLista: 'INDICACAO' | 'LOJA_FISICA' | 'RETORNO_ESPONTANEO') => request<{ origemTipo: string; origemLista: string; origemConfiabilidade: string }>(`/pro-labore/qualidade/leads/${id}/origem`, { method: 'PUT', body: JSON.stringify({ origemLista }) }),
  aceitePdf02: () => request<AceitePdf02>('/pro-labore/qualidade/aceite-pdf02'),
  trilha: (f: { tabela?: string; registroId?: string; desde?: string; ate?: string } = {}) => {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][])
    return request<{ tabelas: Array<{ chave: string; nome: string }>; itens: EventoAuditoria[] }>(`/pro-labore/auditoria/eventos?${q}`)
  },
  matriz: () => request<{ meuPerfil: string; acoes: Array<{ chave: string; nome: string; perfis: string[]; nota?: string }> }>('/pro-labore/qualidade/matriz'),
}

export interface AceitePdf02 {
  corte: string
  metricas: { periodo: { inicio: string; fim: string }; itens: Array<{ chave: string; nome: string; valor: number | null; original: number | null; bate: boolean | null; erro?: string }>; passa: boolean }
  conversas: Array<{ contato: string | null; vendedor: string | null; clienteEm: string | null; respostaEm: string; minutos: number | null }>
  tarefas: { itens: Array<{ tipo: string; atual: number; atv: number; bate: boolean; apagadasDepois: number; semData: number; semAutor: number }>; passa: boolean }
  regua: { porEtapa: Record<string, number>; depoisDeFeita: number; foraDoTempo: number; passa: boolean }
  origem: { porTipo: Array<{ tipo: string; total: number }>; semOrigem: number; desconhecidas: number; passa: boolean }
}

export interface EventoAuditoria { id: string; tabela: string; oQue: string; registroId: string; acao: 'CRIACAO' | 'ALTERACAO' | 'EXCLUSAO'; campo: string | null; valorAnterior: string | null; valorNovo: string | null; autorOrigem: string; quem: string; em: string }

// PDF 03 · Recomendações (REC) e detectores.
export type ForcaRec = 'COMPROVADA' | 'PADRAO' | 'HIPOTESE'
export type StatusRec = 'NOVA' | 'ACEITA' | 'DESCARTADA' | 'EM_EXECUCAO' | 'AVALIADA' | 'ENCERRADA'
export interface MetricaEvidenciaRec { chave: string; nome: string; valor: number | null; anterior: number | null; periodo: { inicio: string; fim: string }; periodoAnterior: { inicio: string; fim: string } | null; amostra: number; padrao?: number | null; faixa?: string | null; unidade: string; detalhe?: unknown }
export interface RecResumo { id: string; codigo: string | null; titulo: string; area: string; detector: string; tipo: 'PROBLEMA' | 'FUNCIONANDO'; forca: ForcaRec; impacto: { unidade: string; valor: number; texto: string } | null; status: StatusRec; prazo: string; destinatarioId: string | null; destinatario: string | null; alvoTipo: string; alvoId: string | null; criadoEm: string; resumo: string | null; acaoSugerida: string }
export interface RecDetalhe extends Omit<RecResumo, 'resumo'> {
  evidencia: { metricas: MetricaEvidenciaRec[]; casos: number; volumeMinimo: number; resumo: string; orientacao: string | null; alvoNome: string | null; regra: string }
  nivelAutonomia: number; acompanham: (string | null)[]; motivoDescarte: string | null; indicadorAntes: { valor: number | null; periodo: { inicio: string; fim: string }; metrica?: string } | null
  indicadorDepois: { valor: number | null; periodo: { inicio: string; fim: string }; diasDepois: number; periodoCurto: boolean; outrasMudancas: { recomendacoes: Array<{ codigo: string | null; titulo: string }>; parametros: Array<{ nome: string; criadoEm: string }> } } | null
  resultado: 'MANTER' | 'AJUSTAR' | 'REVERTER' | null; resultadoNota: string | null; podeDecidir: boolean; minhaAvaliacao: { pertinente: boolean; comentario: string | null } | null
  atividades: Array<{ id: string; codigo: string | null; tipo: string; oQueFazer: string | null; prazo: string; status: string; resultado: string | null; responsavel: string | null; executadaEm: string | null }>
  historico: Array<{ acao: string; campo: string | null; valorAnterior: string | null; valorNovo: string | null; quem: string; em: string }>
  executadaEm: string | null
}
export interface DetectorCfg { chave: string; nome: string; area: string; dispara: string; acao: string; roteamento: string; frequencia: string; ativo: boolean; nivelAutonomia: number; volumeMinimo: number; limite: number }
export const recApi = {
  listar: (f: { area?: string; status?: string; destinatarioId?: string } = {}) => {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][])
    return request<{ modo: 'SILENCIOSO' | 'NORMAL'; itens: RecResumo[] }>(`/pro-labore/recomendacoes?${q}`)
  },
  minhas: () => request<Array<{ id: string; codigo: string | null; titulo: string; tipo: string; forca: ForcaRec; status: StatusRec; prazo: string; orientacao: string | null; acaoSugerida: string }>>('/pro-labore/recomendacoes/minhas'),
  detalhe: (id: string) => request<RecDetalhe>(`/pro-labore/recomendacoes/${id}`),
  aceitar: (id: string, atribuirA?: string) => request<RecDetalhe>(`/pro-labore/recomendacoes/${id}/aceitar`, { method: 'POST', body: JSON.stringify(atribuirA ? { atribuirA } : {}) }),
  descartar: (id: string, motivo: string) => request<RecDetalhe>(`/pro-labore/recomendacoes/${id}/descartar`, { method: 'POST', body: JSON.stringify({ motivo }) }),
  concluirAtividade: (id: string, atvId: string, resultado: string) => request<RecDetalhe>(`/pro-labore/recomendacoes/${id}/atividades/${atvId}/concluir`, { method: 'POST', body: JSON.stringify({ resultado }) }),
  avaliar: (id: string, resultado: 'MANTER' | 'AJUSTAR' | 'REVERTER', nota?: string) => request<RecDetalhe>(`/pro-labore/recomendacoes/${id}/avaliar`, { method: 'POST', body: JSON.stringify({ resultado, nota }) }),
  encerrar: (id: string) => request<RecDetalhe>(`/pro-labore/recomendacoes/${id}/encerrar`, { method: 'POST', body: '{}' }),
  pertinencia: (id: string, pertinente: boolean, comentario?: string) => request<{ ok: boolean }>(`/pro-labore/recomendacoes/${id}/pertinencia`, { method: 'POST', body: JSON.stringify({ pertinente, comentario }) }),
  rodar: () => request<Array<{ detector: string; titulo: string; criada: boolean; motivo: string }>>('/pro-labore/recomendacoes/rodar', { method: 'POST', body: '{}' }),
  detectores: () => request<{ modo: 'SILENCIOSO' | 'NORMAL'; detectores: DetectorCfg[] }>('/pro-labore/detectores'),
  salvarDetector: (chave: string, d: { ativo?: boolean; volumeMinimo?: number; limite?: number; justificativa: string }) => request<{ modo: 'SILENCIOSO' | 'NORMAL'; detectores: DetectorCfg[] }>(`/pro-labore/detectores/${chave}`, { method: 'PUT', body: JSON.stringify(d) }),
  sugestoes: () => request<SugestaoAjuste[]>('/pro-labore/sugestoes-ajuste'),
  decidirSugestao: (id: string, aprovar: boolean) => request<SugestaoAjuste>(`/pro-labore/sugestoes-ajuste/${id}/${aprovar ? 'aprovar' : 'recusar'}`, { method: 'POST', body: '{}' }),
  aceite: () => request<AceitePdf03>('/pro-labore/recomendacoes-aceite'),
  compartilhar: (id: string, comNome: boolean, texto?: string) => request<{ id: string }>(`/pro-labore/recomendacoes/${id}/compartilhar`, { method: 'POST', body: JSON.stringify({ comNome, texto }) }),
  areas: () => request<AreaOnda4[]>('/pro-labore/detectores-areas'),
  mudarArea: (grupo: string, d: { ligada?: boolean; modo?: 'SILENCIOSO' | 'NORMAL'; justificativa: string }) => request<{ afetadas: number; recsCriadas?: number }>(`/pro-labore/detectores-areas/${grupo}`, { method: 'PUT', body: JSON.stringify(d) }),
  rodarArea: (grupo: string) => request<{ recsCriadas: number }>(`/pro-labore/detectores-areas/${grupo}/rodar`, { method: 'POST' }),
  aceiteArea: (grupo: string) => request<AceiteArea>(`/pro-labore/detectores-areas/${grupo}/aceite`),
  roteamento: (modo: 'SILENCIOSO' | 'NORMAL', justificativa: string) => request<{ modo: 'SILENCIOSO' | 'NORMAL'; afetadas: number }>('/pro-labore/recomendacoes-roteamento', { method: 'PUT', body: JSON.stringify({ modo, justificativa }) }),
}

export interface SugestaoAjuste { id: string; mes: string; parametro: string; valorAtual: unknown; valorSugerido: unknown; justificativa: string; status: 'PENDENTE' | 'APROVADA' | 'RECUSADA'; decididoEm: string | null }
type Passa = { passa: boolean | null }
export interface AceitePdf03 {
  total: number; modo: 'SILENCIOSO' | 'NORMAL'; porDetector: Array<{ chave: string; nome: string; total: number }>
  evidencia: Passa & { itens: Array<{ codigo: string | null; titulo: string; chave?: string; valor: number | null; dicionario: number | null; bate: boolean | null }> }
  utilidade: Passa & { amostra: Array<{ id: string; codigo: string | null; titulo: string; detector: string; forca: ForcaRec; status: StatusRec; avaliacoes: number; pertinentes: number }>; avaliacoes: number; pertinentes: number; pct: number | null }
  volumeMinimo: Passa & { abaixo: number }; suspeitos: Passa & { comSuspeito: number }
  forca: Passa & { semForca: number; porForca: Array<{ forca: string; n: number }> }
  nivel1: Passa & { semPessoa: number; atvAuto: number; niveis: boolean }
  roteamento: Passa & { porTipo: Array<{ tipo: string; n: number }>; vazou: number }
  escalonamento: Passa & { escalonadas: number; tratarVencidas: number }
  descarte: Passa & { descartadas: number; repeticoesEvitadas: number; voltaram: number }
  ciclo: Passa & { aceitas: number; comAtividades: number; encerradas: number }
  avaliacao: Passa & { avaliadas: number }; duplicidade: Passa & { juntadas: number }; auditoria: Passa & { semEvento: number }
}

// --- PDF 04 · Onda 3: Hoje, Lente, Pergunte ao ARIES, Atividades, piloto e uso ---
export type PapelHoje = 'DONO' | 'SUPERVISOR' | 'SDR' | 'VENDEDOR' | 'SOCIAL_MEDIA' | 'TRAFEGO' | 'FINANCEIRO'
export type StatusNumero = 'BOM' | 'ATENCAO' | 'CRITICO' | null
export interface NumeroHoje {
  chave: string; nome: string; unidade: string; melhor: string
  periodo: PeriodoMetrica; tipoPeriodo: 'MES' | 'HOJE' | 'SEMANA' | 'AGORA'
  valor: number | null; anterior: { periodo: PeriodoMetrica; valor: number | null } | null; variacao: number | null; projecao: number | null
  alvo: { valor: number | null; rotulo: string } | null; status: StatusNumero; detalhe: unknown; naoDefinido: string | null
  ficha?: { definicao: string; formula: string; fonte: string }
}
export interface ItemFilaHoje {
  grupo: string; grupoNome: string; ordem: number; titulo: string; detalhe: string; quando: string | null
  ref: { tipo: string; id: string } | null; href: string | null
  acao: { rotulo: string; tipo: 'LINK' | 'PASSAR_AO_VENDEDOR' | 'CONCLUIR_ATV' | 'REC'; href?: string } | null
  extensao?: boolean
}
export interface ItemLente {
  tipo: 'REC' | 'RISCO' | 'NUMERO' | 'PAUTA'; id: string | null; codigo: string | null; achado: string; evidencia: string; forca: ForcaRec | null
  acao: { rotulo: string; href?: string } | null; podeDescartar: boolean; podeAceitar: boolean; valores?: Record<string, number | null>
}
export interface Lente { titulo: string; itens: ItemLente[]; vazio: boolean; principal: LeituraMetrica | null; mensagem: string | null }
export interface LinhaQuadro {
  id: string; nome: string; papel: string
  ritmo: { valor: number | null; rotulo: string }
  tempoResposta: { valor: number | null; padrao: number | null; fora: boolean }
  atrasadas: { valor: number | null; padrao: number | null; fora: boolean }
  foraDoPadrao: boolean
}
export interface LinhaPainel { area: string; chave: string; texto: string; valor: number | null; unidade: string; alvo: number | null; ritmoPct: number | null; faixa: StatusNumero; href: string; extra?: { chave: string; valor: number | null; unidade: string }; detalhe?: Record<string, number> }
export interface HojeDados {
  papel: PapelHoje; nomePapel: string; pergunta: string; lenteDescricao: string
  numeros: NumeroHoje[]; fila: ItemFilaHoje[]; ordemFila: Array<{ grupo: string; nome: string }>
  lente: Lente; quadro: LinhaQuadro[] | null; painel: LinhaPainel[] | null; geradoEm: string
}
export interface AtividadeLista {
  id: string; codigo: string | null; tipo: string; origemTipo: string; prazo: string; canal: string | null; oQueFazer: string | null
  leadId: string | null; cliente: string | null; responsavel: string | null; concluiAqui: boolean; ondeConcluir: string | null
}
export interface NumeroResposta {
  id: string; chave: string; nome: string; unidade: string; valor: number | null; valorTexto: string; periodo: PeriodoMetrica; periodoTexto: string
  comparacao: { periodo: PeriodoMetrica; valor: number | null; valorTexto: string; variacao: number | null } | null
  meta: { valor: number; valorTexto: string } | null; faixa: StatusNumero; escopo: string; link: string; aviso: string | null
}
export interface RespostaAries {
  id: string; pergunta: string; resposta: string; naoSabe: boolean; onde: string | null; numeros: NumeroResposta[]
  acaoProposta: { texto: string; prazo: string } | null; acoes: unknown[]; usouIa: boolean; criadoEm: string
  /** Agente (19/11): sites da internet usados e o que foi consultado no sistema. */
  fontes?: Array<{ titulo: string; url: string }>; consultas?: string[]
  /** PDF 07: de onde veio a resposta (fonte da Central, tipo de dado, última atualização e tela). */
  origens?: OrigemResposta[]
  /** Respondido pelas regras porque a IA falhou (o motivo detalhado fica na Saúde da Central). */
  semIa?: string | null
}
export interface OrigemResposta { fonte: string; nome: string; tipo: string; atualizadoEm: string | null; atrasada: boolean; tela: string | null }
export interface VersaoTelas { versao: 'NOVA' | 'ATUAL'; piloto: boolean; podeAlternar: boolean; liberadaEm: string | null; papel: PapelHoje; nomePapel: string; novasAbas?: { ativa: boolean; podeAlternar: boolean }; repaginada?: { ativa: boolean; podeAlternar: boolean } }
export interface PilotoPessoa { id: string; nome: string; papel: string; noPiloto: boolean; inicio: string | null; fim: string | null; versao: string | null }

export const telasApi = {
  hoje: () => request<HojeDados>('/pro-labore/hoje'),
  lente: (aba: string) => request<Lente>(`/pro-labore/lente?aba=${encodeURIComponent(aba)}`),
  equipeAtividades: (vendedorId: string) => request<Array<{ id: string; codigo: string | null; tipo: string; prazo: string; oQueFazer: string | null; leadId: string | null }>>(`/pro-labore/hoje/equipe/${vendedorId}/atividades`),
  acaoSupervisor: (corpo: { acao: 'REDISTRIBUIR' | 'REPRIORIZAR' | 'INTERVIR' | 'PLANO'; de?: string; para?: string; atividadeId?: string; prazo?: string; vendedorId?: string; texto?: string }) =>
    request<{ redistribuidas?: number; repriorizadas?: number; atividade?: { id: string; codigo: string | null } }>('/pro-labore/hoje/equipe/acao', { method: 'POST', body: JSON.stringify(corpo) }),
  atividades: (pessoa?: string) => request<{ atrasadas: AtividadeLista[]; hoje: AtividadeLista[]; proximas: AtividadeLista[]; totais?: { atrasadas: number; hoje: number; proximas: number; total: number; mostrando: number } }>(`/pro-labore/atividades/minhas${pessoa ? `?pessoa=${encodeURIComponent(pessoa)}` : ''}`),
  concluirAtividade: (id: string, resultado: string) => request<unknown>(`/pro-labore/atividades/${id}/concluir`, { method: 'POST', body: JSON.stringify({ resultado }) }),
  perguntar: (pergunta: string, anteriores: Array<{ pergunta: string; resposta: string }> = []) => request<RespostaAries>('/pro-labore/pergunte', { method: 'POST', body: JSON.stringify({ pergunta, anteriores }) }),
  historicoPerguntas: () => request<Array<{ id: string; pergunta: string; resposta: string; naoSabe: boolean; valores: NumeroResposta[]; criadoEm: string }>>('/pro-labore/pergunte/historico'),
  criarAcaoPergunta: (id: string, texto: string, prazo: string) => request<{ id: string; codigo: string | null }>(`/pro-labore/pergunte/${id}/acao`, { method: 'POST', body: JSON.stringify({ texto, prazo }) }),
  marcarErrada: (id: string) => request<{ ok: boolean }>(`/pro-labore/pergunte/${id}/errada`, { method: 'POST' }),
  registroIa: () => request<{ total: number; envios: Array<{ id: string; conversaId: string | null; finalidade: string; conteudo: string; criadoEm: string; seguro: boolean }> }>('/pro-labore/pergunte/registro-ia'),
  versao: () => request<VersaoTelas>('/pro-labore/telas/versao'),
  alternarVersao: (versao: 'NOVA' | 'ATUAL') => request<VersaoTelas>('/pro-labore/telas/versao', { method: 'POST', body: JSON.stringify({ versao }) }),
  // Novas abas (23/12): chave por usuário no servidor, padrão desligada.
  alternarNovasAbas: (ativa: boolean) => request<{ novasAbas: { ativa: boolean; podeAlternar: boolean } }>('/pro-labore/telas/novas-abas', { method: 'POST', body: JSON.stringify({ ativa }) }),
  alternarRepaginada: (ativa: boolean) => request<{ repaginada: { ativa: boolean; podeAlternar: boolean } }>('/pro-labore/telas/repaginada', { method: 'POST', body: JSON.stringify({ ativa }) }),
  piloto: () => request<{ liberadaEm: string | null; pessoas: PilotoPessoa[] }>('/pro-labore/piloto'),
  definirPiloto: (pessoaId: string, participa: boolean) => request<{ liberadaEm: string | null; pessoas: PilotoPessoa[] }>('/pro-labore/piloto', { method: 'PUT', body: JSON.stringify({ pessoaId, participa }) }),
  liberarParaTodos: (justificativa: string) => request<{ liberadaEm: string }>('/pro-labore/piloto/liberar', { method: 'POST', body: JSON.stringify({ justificativa }) }),
  usoAbrir: (aba: string, versao: 'NOVA' | 'ATUAL') => request<{ id: string }>('/pro-labore/uso', { method: 'POST', body: JSON.stringify({ aba, versao }) }),
  usoAcao: (id: string, acao: string) => request<{ ok: boolean }>(`/pro-labore/uso/${id}/acao`, { method: 'POST', body: JSON.stringify({ acao }) }),
  usoResumo: () => request<Array<{ aba: string; aberturas: number; pessoas: number; acoes: number; ultima: string }>>('/pro-labore/uso/resumo'),
  aceite: () => request<AceitePdf04>('/pro-labore/telas-aceite'),
  smRec: (id: string, acao: 'aceitar' | 'descartar', motivo?: string) => request<unknown>(`/pro-labore/sm/aries/rec/${id}/${acao}`, { method: 'POST', body: JSON.stringify({ motivo }) }),
  smHoje: () => request<{ ativo: boolean; pergunta?: string; numeros?: NumeroHoje[]; lente?: Lente }>('/pro-labore/sm/aries/hoje'),
  orcamentoAnuncio: () => request<{ orcamentoAnuncioMensal: number | null }>('/pro-labore/orcamento-anuncio'),
  salvarOrcamentoAnuncio: (valor: number | null, justificativa: string) => request<{ orcamentoAnuncioMensal: number | null }>('/pro-labore/orcamento-anuncio', { method: 'PUT', body: JSON.stringify({ valor, justificativa }) }),
}

type PassaN = { passa: boolean | null }
export interface AceitePdf04 {
  hoje: PassaN & { papeis: Array<{ papel: PapelHoje; nome: string; pessoa: string | null; numeros: Array<{ chave: string; nome: string; valor: number | null; dicionario: number | null; bate: boolean | null; naoDefinido: string | null }>; filaEmOrdem: boolean | null; itensFila: number; passa: boolean | null }> }
  lente: PassaN & { abas: Array<{ aba: string; itens: number; soDaAba: boolean; vazia: boolean; mensagem: string | null; passa: boolean }>; execucoesAutomaticas: number; decididasSemPessoa: number }
  pergunteNumeros: PassaN & { conversas: number; papeis: string[]; numeros: Array<{ pergunta: string; papel: string; metrica: string; valor: string; periodo: string; comparacao: string | null; link: string; completo: boolean; confere: boolean | null }> }
  pergunteProtecao: PassaN & { envios: number; inseguros: Array<{ id: string; finalidade: string; criadoEm: string }> }
  pergunteLimites: PassaN & { naoSabe: number; exemplosNaoSabe: Array<{ pergunta: string; resposta: string }>; perguntasSobreColega: number; nomesVazados: number }
  sistemaAtual: PassaN & { noPiloto: number; aberturasTelasAtuais: number; aberturasTelasNovas: number }
}

// --- PDF 05 · Onda 4: áreas de detectores ---
export interface AreaOnda4 {
  grupo: 'REATIVACAO' | 'MARKETING' | 'GESTAO' | 'PESSOAS'; nome: string; responsavel: string
  ligada: boolean; modo: 'SILENCIOSO' | 'NORMAL'; ligadaEm: string | null; liberadaEm: string | null
  detectores: Array<{ chave: string; nome: string; dispara: string; acao: string; roteamento: string; ativo: boolean; volumeMinimo: number }>
}
type PassaA = { passa: boolean | null }
export interface AceiteArea {
  grupo: string; area: { ligada: boolean; modo: string }; responsavel: string | null; total: number
  porDetector: Array<{ chave: string; nome: string; total: number }>
  evidencia: PassaA & { itens: Array<{ codigo: string | null; titulo: string; valor: number | null; dicionario: number | null; bate: boolean | null }> }
  utilidade: PassaA & { amostra: Array<{ id: string; codigo: string | null; titulo: string; detector: string; forca: ForcaRec; avaliacoes: number; pertinentes: number }>; avaliacoes: number; pertinentes: number; pct: number | null }
  roteamento: PassaA & { itens: Array<{ codigo: string | null; detector: string; ok: boolean }> }
  pessoas: (PassaA & { ocorrencias: number; dicas: number }) | null
  gestaoSemIa: (PassaA & { envios: number; inseguros: number }) | null
  reativacao: (PassaA & { comBloqueado: number; roteiros: number }) | null
  duplicidade: PassaA & { juntadas: number }
  sistemaAtual: PassaA & { areasDesligadas: string[]; recsDeAreasDesligadas: number }
}

// --- Ajuste 1 · Hoje do dono: Daily e Painel ---
export type BlocoDaily = 'PENDENCIAS' | 'RESULTADO' | 'PRE_VENDA' | 'CREDITO' | 'VENDEDORES' | 'TRAFEGO' | 'SOCIAL' | 'REATIVACAO' | 'GESTAO'
export type ModoDaily = 'GESTAO' | 'EQUIPE'
export type StatusFaixa = 'BOM' | 'ATENCAO' | 'CRITICO' | null
export interface NumeroDaily {
  chave: string; rotulo: string; unidade: string; melhor: string; periodo: { inicio: string; fim: string }; tipoPeriodo: string
  valor: number | null; anterior: number | null; variacao: number | null; alvo: { valor: number | null; rotulo: string } | null; status: StatusFaixa
  junto: { nome: string; valor: number | null } | null; porPessoa: Array<{ id: string; nome: string; valor: number | null }> | null
  semVenda?: { total: number; nomes: string[] } | null; texto?: string | null
  naoDefinido: string | null; ficha: { definicao: string; formula: string }
}
export interface BlocoPauta {
  chave: BlocoDaily; nome: string; minutos: number; numeros: NumeroDaily[]
  recs: Array<{ id: string; codigo: string | null; titulo: string; forca: string; impacto: string | null; acao: string; individual: boolean }>
  atividades: Array<{ id: string; codigo: string | null; oQue: string; prazo: string; atrasada: boolean; responsavel: string; cliente: string | null }>
  decididas: Array<{ id: string; codigo: string | null; oQue: string | null; prazo: string; responsavel: string }>
  responsavelSugerido: string | null; semPessoa: string | null
  enviados: ItemPautaEnviado[]
  resolvidos: Array<{ tipo: string; ref: string | null; situacao: 'TRATADO' | 'ADIADO' | 'DECIDIDO' }>
  pendencias: PendenciasDaily | null
}
export type TipoItemDaily = 'REC' | 'ATV' | 'NUMERO' | 'ITEM' | 'PENDENCIA'
export interface ItemPautaEnviado { id: string; origem: 'HOJE' | 'ADIADO'; texto: string; detalhe: string | null; refTipo: string | null; refId: string | null; enviadoPor: string | null; enviadoEm: string; motivoAdiamento: string | null; situacao: string }
export interface PendenciasDaily {
  reuniao: { id: string; titulo: string; data: string } | null; total: number; feitas: number; atrasadas: number; venceHoje: number; noPrazo: number
  itens: Array<{ id: string; codigo: string | null; oQue: string; responsavel: string; prazo: string; situacao: 'FEITA' | 'ATRASADA' | 'VENCE_HOJE' | 'NO_PRAZO' | 'CANCELADA'; feitaEm: string | null; resultado: string | null }>
}
export interface PautaDaily { modo: ModoDaily; geradoEm: string; papel: string; reuniao: { id: string; ata: unknown } | null; totalMinutos: number; blocos: BlocoPauta[]; equipe: Array<{ id: string; nome: string }>; meta: { previsao: number | null; pct: number | null; faixa: StatusFaixa; ritmo: string } | null }
export type PrioridadeDaily = 'ALTA' | 'MEDIA' | 'BAIXA'
export interface ResumoFinalDaily { decisoes: number; atividades: number; porPessoa: Array<{ nome: string; tarefas: number; whatsapp: boolean }>; blocos: Array<{ chave: string; nome: string; segundos: number; pulado: boolean }>; tratados: number; adiados: number; segundos: number }
export interface LeituraPainel { chave: string; nome: string; unidade: string; melhor: string; valor: number | null; anterior: { periodo: { inicio: string; fim: string }; valor: number | null } | null; variacao: number | null; projecao: number | null; status: StatusFaixa }
export interface EtapaPainel {
  etapa: string; nome: string; fase: 'PRE_VENDA' | 'VENDA' | 'FECHAMENTO'; volume: number; conversao: number | null; conversaoHistorico: number | null; excluidos: number
  perda: { pct: number | null; n: number; motivos: Array<{ motivo: string; nome: string; n: number }> }
  tempoMediano: number | null; custo: number | null
  valores: { oportunidade: number; proLaborePrevisto: number; comissaoPrevista: number; comissaoPerdida: number } | null
  metas: { conversaoMin: number | null; perdaMax: number | null; custoMax: number | null; tempoMax: { valor: number | null; unidade: string; fonte: string }; tempoMaxDias: number | null }
  status: { conversao: StatusFaixa; perda: StatusFaixa; tempo: StatusFaixa; custo: StatusFaixa }; situacao: StatusFaixa
  rec: { id: string; codigo: string | null; titulo: string } | null; crm: string
}
export type SerieMensal = Array<{ mes: number; valor: number | null }>
export interface PainelDono {
  periodo: { inicio: string; fim: string }; papel: string; geradoEm: string
  agora: { faturamento: LeituraPainel & { meta: number | null; statusMeta: StatusFaixa }; conversao: LeituraPainel | null; custoPorVenda: LeituraPainel | null }
  jornada: { etapas: EtapaPainel[]; fases: Array<{ fase: string; nome: string; entraram: number; seguiram: number | null; conversao: number | null; perdidos: number; custo: number | null }>; gargalo: string | null; excluidos: { aVista: number; semVisita: number } }
  indicadores: LeituraPainel[]
  faturamento: { receitaMensal: SerieMensal; acumulado: number; metaAnual: number | null; statusMeta: StatusFaixa }
  proLabore: { proLaboreMensal: SerieMensal | null; comissoesMensais: SerieMensal | null; jaPagoAosVendedores: number; detalhado: Array<{ nome: string; periodo: { inicio: string; fim: string }; receita: number | null; proLabore: number | null }> } | null
  equipe: { vendedores: Array<{ id: string; nome: string; valor: number; vendas: number }>; sdrs: Array<{ id: string; nome: string; valor: number }> }
  anuncios: { roasMensal: SerieMensal; custoPorLeadMensal: SerieMensal | null }
  avisos: string[]
}
export interface FiltrosPainelWeb { inicio?: string; fim?: string; vendedorId?: string; sdrId?: string; origem?: string; formaPagamento?: string }
export const ITENS_AJUSTE1 = ['numeros', 'jornada', 'modoEquipe', 'decidido', 'comparacao', 'cifras'] as const
export type ItemAjuste1 = typeof ITENS_AJUSTE1[number]
export interface AceiteAjuste1 {
  dia: string; mesConferido: { inicio: string; fim: string }
  numeros: { contagens: Array<{ item: string; banco: number | null; dicionario: number | null; bate: boolean }>; daily: Array<{ bloco: string; numero: string; tela: number | null; dicionario: number | null; bate: boolean }>; painel: Array<{ numero: string; tela: number | null; dicionario: number | null; bate: boolean }>; passa: boolean }
  jornada: { etapas: Array<{ etapa: string; volume: { tela: number; manual: number }; conversao: { tela: number | null; manual: number | null }; perda: { tela: number; manual: number }; custo: { tela: number | null; manual: number | null }; bate: boolean }>; total: number; passa: boolean }
  modoEquipe: { individuais: number; porPessoa: number; atividadesPorPessoa: number; passa: boolean }
  decidido: { reunioes: number; decisoes: number; comOrigemReuniao: number; passa: boolean | null }
  comparacao: { periodo: { inicio: string; fim: string }; anterior: { inicio: string; fim: string }; menos100: string[]; passa: boolean }
  cifras: { supervisorVe: string[]; passa: boolean }
}
const qs = (f: Record<string, string | undefined>) => { const s = Object.entries(f).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&'); return s ? `?${s}` : '' }
export const dailyApi = {
  pauta: (modo: ModoDaily, reuniao?: string | null) => request<PautaDaily>(`/pro-labore/daily/pauta${qs({ modo, reuniao: reuniao ?? undefined })}`),
  iniciar: (modo: ModoDaily, opcoes: { participantes?: string[]; transmitir?: boolean } = {}) => request<{ id: string; titulo: string; modo: ModoDaily; apresentacaoId: string | null; participantes: Array<{ id: string; nome: string }> }>('/pro-labore/daily/iniciar', { method: 'POST', body: JSON.stringify({ modo, ...opcoes }) }),
  decidir: (id: string, d: { bloco: BlocoDaily; texto: string; responsaveis: string[]; prazo: string; prioridade: PrioridadeDaily; itemTipo?: TipoItemDaily; itemRef?: string | null }) => request<{ atividades: Array<{ id: string; codigo: string | null; responsavel: string }>; responsavel: string; decisao: { id: string; prazo: string; prioridade: PrioridadeDaily } }>(`/pro-labore/daily/${id}/decidir`, { method: 'POST', body: JSON.stringify(d) }),
  tratar: (id: string, d: { bloco: BlocoDaily; tipo: TipoItemDaily; ref: string | null; texto: string; individual?: boolean }) => request<{ tratados: number }>(`/pro-labore/daily/${id}/tratar`, { method: 'POST', body: JSON.stringify(d) }),
  adiar: (id: string, d: { bloco: BlocoDaily; tipo: TipoItemDaily; ref: string | null; texto: string; motivo: string }) => request<{ adiados: number }>(`/pro-labore/daily/${id}/adiar`, { method: 'POST', body: JSON.stringify(d) }),
  palco: (id: string, palco: unknown) => request<{ ok: boolean }>(`/pro-labore/daily/${id}/palco`, { method: 'PUT', body: JSON.stringify({ palco }) }),
  bloco: (id: string, d: { bloco: BlocoDaily; segundos: number; pulado: boolean }) => request<unknown>(`/pro-labore/daily/${id}/bloco`, { method: 'POST', body: JSON.stringify(d) }),
  encerrar: (id: string) => request<{ id: string; titulo: string; texto: string; decisoes: number; resumo: ResumoFinalDaily }>(`/pro-labore/daily/${id}/encerrar`, { method: 'POST', body: JSON.stringify({}) }),
  expediente: () => request<{ expediente: Expediente; padrao: Expediente }>('/pro-labore/expediente'),
  salvarExpediente: (e: Expediente & { justificativa: string }) => request<{ expediente: Expediente }>('/pro-labore/expediente', { method: 'PUT', body: JSON.stringify(e) }),
  config: () => request<{ blocos: Array<{ chave: BlocoDaily; nome: string; minutos: number; ligado: boolean }> }>('/pro-labore/daily/config'),
  salvarConfig: (blocos: Array<{ chave: BlocoDaily; minutos: number; ligado: boolean }>, justificativa: string) => request<unknown>('/pro-labore/daily/config', { method: 'PUT', body: JSON.stringify({ blocos, justificativa }) }),
}
export interface Expediente { inicio: string; fim: string; dias: number[] }

// --- PDF 06 · Hoje: bússola, resumo, frase do dia, Levar ao Daily e biblioteca de frases ---
export type AreaBussola = 'RESULTADO' | 'PRE_VENDA' | 'CREDITO' | 'VENDEDORES' | 'TRAFEGO' | 'SOCIAL' | 'REATIVACAO' | 'GESTAO' | 'EQUIPE'
export interface LevarDaily { area: AreaBussola; texto: string; refTipo: string | null; refId: string | null }
export interface PontoBussola { texto: string; chave: string | null; valor: number | null; unidade: string | null; hipotese?: boolean; levar?: LevarDaily | null }
export interface CartaoBussola {
  area: AreaBussola; nome: string; href: string; cor: 'VERDE' | 'AMARELO' | 'VERMELHO' | 'CINZA'; situacao: string
  bons: PontoBussola[]; atencao: PontoBussola[]; oportunidade: PontoBussola | null; dica: string
  metricas: Array<{ chave: string; nome: string; valor: number | null; unidade: string; texto: string; faixa: string | null; comparacao: string | null; variacao?: number | null; melhor?: string }>
  recs: Array<{ id: string; codigo: string | null; titulo: string; levar: LevarDaily }>
}
export interface BussolaHoje {
  dia: string; texto: string; origemTexto: 'IA' | 'MODELO'; geradoEm: string
  frase: { id: string; texto: string; autor: string; fonte: string } | null
  bussola: { cartoes: CartaoBussola[]; vendedores: Array<{ id: string; nome: string; destaque: string | null; atencao: string | null }> | null; meta: { pct: number | null; ritmo: string; cobre: boolean } | null; geradaEm: string }
  enviados: Array<{ id: string; bloco: string; texto: string; refTipo: string | null; refId: string | null; enviadoEm: string }>
  fatos?: Array<{ id: string; tipo: string; area: string; valor: string; hipotese: boolean }>
}
export interface PainelHoje {
  geradoEm: string
  series: Record<string, Array<{ dia: string; valor: number }>>
  ritmo: { dias: Array<{ dia: string; acumulado: number }>; ultimoDia: string; totalDias: number; meta: number | null; previsao: number | null; pct: number | null; faixa: string | null; texto: string | null; emPct: boolean }
  funil: { etapas: Array<{ etapa: string; nome: string; chegaram: number; seguiram: number; conversao: number | null }>; gargalo: string | null }
  equipe: Array<{ id: string; nome: string; vendas: number; faturamento: number | null; feitas: number; atrasadas: number }> | null
  origem: Array<{ chave: string; nome: string; valor: number }> | null
  semana?: Array<{ dia: string; visitas: number; follows: number; ligacoes: number; outras: number; atrasadas: number }>
}
export interface FraseBiblioteca { id: string; texto: string; autor: string; fonte: string; temas: string[]; ativa: boolean; aprovadaPor: string | null; aprovadaEm: string | null; origem: 'DONO' | 'ARIES' | 'INICIAL'; ultimaVezUsada: string | null }
export const bussolaApi = {
  carregar: (atualizar = false) => request<BussolaHoje>(`/pro-labore/hoje/bussola${atualizar ? '?atualizar=1' : ''}`),
  painel: () => request<PainelHoje>('/pro-labore/hoje/painel'),
  levarAoDaily: (d: LevarDaily & { detalhe?: string | null }) => request<{ item: { id: string }; jaEstava: boolean }>('/pro-labore/hoje/levar-ao-daily', { method: 'POST', body: JSON.stringify(d) }),
  frases: () => request<{ frases: FraseBiblioteca[]; temas: string[] }>('/pro-labore/frases'),
  criarFrase: (f: { texto: string; autor: string; fonte: string; temas: string[]; ativa?: boolean }) => request<FraseBiblioteca>('/pro-labore/frases', { method: 'POST', body: JSON.stringify(f) }),
  editarFrase: (id: string, f: Partial<{ texto: string; autor: string; fonte: string; temas: string[]; ativa: boolean; aprovar: boolean }>) => request<FraseBiblioteca>(`/pro-labore/frases/${id}`, { method: 'PUT', body: JSON.stringify(f) }),
  sugerirFrases: (tema: string) => request<{ sugeridas: FraseBiblioteca[]; aviso: string }>('/pro-labore/frases/sugerir', { method: 'POST', body: JSON.stringify({ tema }) }),
}

export const painelDonoApi = {
  // Duas chamadas em paralelo (cada uma cabe no tempo da função): o topo e as séries do ano.
  topo: (f: FiltrosPainelWeb) => request<PainelDono>(`/pro-labore/painel-dono${qs({ ...(f as Record<string, string | undefined>), parte: 'TOPO' })}`),
  painel: async (f: FiltrosPainelWeb) => {
    const [topo, series] = await Promise.all([
      request<PainelDono>(`/pro-labore/painel-dono${qs({ ...(f as Record<string, string | undefined>), parte: 'TOPO' })}`),
      request<PainelDono>(`/pro-labore/painel-dono${qs({ ...(f as Record<string, string | undefined>), parte: 'SERIES' })}`),
    ])
    return { ...topo, faturamento: series.faturamento, proLabore: series.proLabore, equipe: series.equipe, anuncios: series.anuncios } as PainelDono
  },
  opcoes: () => request<{ vendedores: Array<{ id: string; nome: string }>; sdrs: Array<{ id: string; nome: string }>; origens: string[]; formasPagamento: string[] }>('/pro-labore/painel-dono/opcoes'),
  salvarMeta: (etapa: string, m: { conversaoMin: number | null; perdaMax: number | null; custoMax: number | null; justificativa: string }) => request<unknown>(`/pro-labore/painel-dono/metas/${etapa}`, { method: 'PUT', body: JSON.stringify(m) }),
  aceiteItem: (item: ItemAjuste1, dia?: string) => request<Partial<AceiteAjuste1>>(`/pro-labore/ajuste1/aceite${qs({ dia, item })}`),
}

// Tela inicial do ARIES (17/11): tudo da tela numa chamada; tarefas e notas compartilhadas.
export interface TarefaInicio { id: string; texto: string; feita: boolean; feitaEm: string | null; autorNome: string | null; criadoEm: string }
export interface NotaInicio { id: string; texto: string; autorNome: string | null; atualizadoEm: string }
export interface IndicadorInicio { chave: string; valor: number | null; variacao: number | null; unidade: string | null; semAcesso?: boolean }
export interface InicioDados {
  escopo: 'PROPRIO' | 'LOJA'; fundo: string | null; atalhos: string[] | null; podeConfigurar: boolean
  tarefas: TarefaInicio[]; notas: NotaInicio[]; indicadores: IndicadorInicio[]
  insights: Array<{ id?: string | null; podeAceitar?: boolean; podeDescartar?: boolean; tipo: string; forca: string | null; titulo: string; texto: string | null; href: string | null }>
  atividade: Array<{ id: string; texto: string; modulo: string; em: string; href: string }>
  /** Leads recebidos em cada dia do mês até hoje (null se não deu para contar). */
  leadsPorDia?: number[] | null
  /** Saúde da loja: previsão (contra a meta), vendas, conversão e atividades atrasadas, com a faixa da mesma leitura da Lente. */
  saude?: Array<{ chave: string; valor: number | null; faixa: 'BOM' | 'ATENCAO' | 'CRITICO' | null; padrao: number | null; unidade: string | null; semAcesso?: boolean }>
}
export interface ResultadoBusca { id: string; origem: string; titulo: string; detalhe: string | null; href: string }
export const inicioApi = {
  carregar: () => request<InicioDados>('/pro-labore/inicio'),
  buscar: (q: string) => request<ResultadoBusca[]>(`/pro-labore/inicio/busca?q=${encodeURIComponent(q)}`),
  criarTarefa: (texto: string) => request<TarefaInicio>('/pro-labore/inicio/tarefas', { method: 'POST', body: JSON.stringify({ texto }) }),
  mudarTarefa: (id: string, d: { texto?: string; feita?: boolean }) => request<TarefaInicio>(`/pro-labore/inicio/tarefas/${id}`, { method: 'PATCH', body: JSON.stringify(d) }),
  excluirTarefa: (id: string) => request<{ ok: boolean }>(`/pro-labore/inicio/tarefas/${id}`, { method: 'DELETE' }),
  criarNota: (texto = '') => request<NotaInicio>('/pro-labore/inicio/notas', { method: 'POST', body: JSON.stringify({ texto }) }),
  salvarNota: (id: string, texto: string) => request<NotaInicio>(`/pro-labore/inicio/notas/${id}`, { method: 'PATCH', body: JSON.stringify({ texto }) }),
  excluirNota: (id: string) => request<{ ok: boolean }>(`/pro-labore/inicio/notas/${id}`, { method: 'DELETE' }),
  salvarConfig: (d: { fundo?: string | null; atalhos?: string[] }) => request<{ fundo: string | null; atalhos: string[] | null }>('/pro-labore/inicio/config', { method: 'PUT', body: JSON.stringify(d) }),
  enviarFundo: (arquivo: Blob) => request<{ caminho: string }>('/pro-labore/imagens', { method: 'POST', body: arquivo, headers: { 'Content-Type': 'application/octet-stream' } }).then(r => r.caminho),
  urlImagem: (caminho: string) => `${BASE}${caminho}`,
}

// --- PDF 07 · Central de Conhecimento ---

export type TipoDocCentral = 'LEAD' | 'CLIENTE' | 'VENDA' | 'MOTO' | 'ATIVIDADE' | 'VERBETE' | 'INDICADOR' | 'RECOMENDACAO' | 'OCORRENCIA' | 'REUNIAO' | 'ANOTACAO' | 'PAUTA' | 'POST' | 'CAMPANHA' | 'LANCAMENTO' | 'DECISAO'
export interface NumeroCentral { chave: string; nome: string; valor: number; unidade: 'PCT' | 'QTD'; detalhe: string }
export interface TopoCentral { papel: string; ultimaAtualizacao: string | null; aviso: string | null; numeros: NumeroCentral[] }
export interface ResultadoCentral {
  id: string; tipo: TipoDocCentral; tipoNome: string; fonte: string; fonteNome: string; titulo: string; resumo: string | null; link: string
  data: string | null; atualizadoEm: string; fonteAtualizadaEm: string | null; fonteAtrasada: boolean
}
export interface BuscaCentral { grupos: Array<{ tipo: TipoDocCentral; nome: string; itens: ResultadoCentral[] }>; total: number }
export interface FichaCentral { chave: string; nome: string; definicao: string; fonte: string; unidade: string; sinonimos: string[]; versao: number; naoDefinido: string | null; retrato: boolean; area: string }
export interface RascunhoFicha { id: string; chave: string; versao: number; ficha: Record<string, unknown>; justificativa: string; autorId: string; criadoEm: string }
export interface FichaDetalhe {
  ficha: FichaCentral & { formula: string; janela: string; comparacao: string; responsavel: string; quemVe: string[]; melhor: string; aprovadoPor: string | null; aprovadoEm: string | null; faixas?: { bom: number; critico: number } | null }
  valor: { valor: number | null; texto: string; anterior: string | null; variacao: number | null; faixa: string | null; periodo: { inicio: string; fim: string }; erro?: string } | null
  escopo: string; qualidade: string | null
  versoes: Array<{ versao: number; situacao: string; justificativa: string; aprovadoPor: string | null; aprovadoEm: string | null; criadoEm: string }>
}
export interface VersaoVerbete { id: string; versao: number; titulo: string; resposta: string | null; palavrasChave: string[]; status: string; autor: string | null; motivo: string | null; criadoEm: string }
export interface FonteSaude {
  chave: string; nome: string; tipo: string; descricao: string; situacao: 'EM_DIA' | 'ATRASADA' | 'FALHA' | 'NAO_INTEGRADA'
  ultimaAtualizacaoEm: string | null; limiteMin: number; pendentes: number; itensFonte: number | null; itensIndice: number | null
  ultimaConferenciaEm: string | null; cargaInicialEm: string | null; ultimoErro: string | null
}
export interface SaudeCentral {
  cobertura: number; fontes: FonteSaude[]; pendentes: number
  eventosComErro: Array<{ id: string; fonte: string; registroId: string; tentativas: number; ultimoErro: string | null; desde: string; proximaTentativaEm: string | null; alerta: boolean }>
  divergencias: Array<{ id: string; fonte: string; registroId: string | null; descricao: string; desde: string }>
  perguntasSemResposta: Array<{ id: string; pergunta: string; papel: string; canal: string; criadoEm: string }>
  respostasErradas: Array<{ id: string; pergunta: string; resposta: string; papel: string; marcadaErradaEm: string }>
  pesquisasSemResultado: Array<{ termo: string; vezes: number }>
  conferencias: Array<{ id: string; fonte: string; tipo: string; inicio: string; fim: string | null; contagemFonte: number | null; contagemIndice: number | null; divergencias: number; situacao: string; erro: string | null }>
}

export const centralApi = {
  topo: () => request<TopoCentral>('/pro-labore/central/topo'),
  buscar: (q: string, f: { tipos?: TipoDocCentral[]; desde?: string; ate?: string; vendedorId?: string; mascarar?: boolean } = {}) => {
    const p = new URLSearchParams({ q })
    if (f.mascarar) p.set('mascarar', '1')
    if (f.tipos?.length) p.set('tipos', f.tipos.join(','))
    if (f.desde) p.set('desde', f.desde)
    if (f.ate) p.set('ate', f.ate)
    if (f.vendedorId) p.set('vendedorId', f.vendedorId)
    return request<BuscaCentral>(`/pro-labore/central/busca?${p}`)
  },
  semResposta: (termo: string) => request<{ id: string }>('/pro-labore/central/sem-resposta', { method: 'POST', body: JSON.stringify({ termo }) }),
  responsaveis: () => request<Array<{ id: string; nome: string }>>('/pro-labore/central/responsaveis'),
  indicadores: () => request<{ fichas: FichaCentral[]; rascunhos: RascunhoFicha[]; podeAprovar: boolean }>('/pro-labore/central/indicadores'),
  indicador: (chave: string) => request<FichaDetalhe>(`/pro-labore/central/indicadores/${encodeURIComponent(chave)}`),
  sugerirFicha: (chave: string, d: { nome?: string; definicao?: string; sinonimos?: string[]; justificativa: string }) => request<{ id: string; versao: number }>(`/pro-labore/central/indicadores/${encodeURIComponent(chave)}/sugestao`, { method: 'POST', body: JSON.stringify(d) }),
  decidirRascunho: (id: string, decisao: 'aprovar' | 'recusar') => request<{ ok: boolean; situacao: string }>(`/pro-labore/central/indicadores/rascunhos/${id}/${decisao}`, { method: 'POST' }),
  versoesVerbete: (id: string) => request<VersaoVerbete[]>(`/pro-labore/central/conhecimento/${id}/versoes`),
  saude: () => request<SaudeCentral>('/pro-labore/central/saude'),
  tentarDeNovo: (d: { eventoId?: string; fonte?: string }) => request<{ reenviados: number; centralProcessados: number; centralFalhas: number }>('/pro-labore/central/saude/tentar', { method: 'POST', body: JSON.stringify(d) }),
  carregarAgora: () => request<{ centralProcessados: number; centralCarga: number; terminou: boolean }>('/pro-labore/central/saude/carregar', { method: 'POST' }),
  conferirAgora: () => request<{ centralConferidas: number; centralDivergencias: number }>('/pro-labore/central/saude/conferir', { method: 'POST' }),
  resolverDivergencia: (id: string) => request<{ ok: boolean }>(`/pro-labore/central/saude/divergencias/${id}/resolver`, { method: 'POST' }),
  perguntaTratada: (id: string) => request<{ ok: boolean }>(`/pro-labore/central/saude/perguntas/${id}/tratada`, { method: 'POST' }),
}

// Diagnóstico do WhatsApp (só o dono): por que o lead não entrou no CRM ou o robô não abordou.
export interface ProblemaWhatsapp { gravidade: 'CRITICO' | 'ATENCAO' | 'INFO'; texto: string; acao: string | null; corrigirWebhook?: boolean; corrigirDuplicadas?: boolean; sessaoAntiga?: boolean }
export interface EventoConexaoWhatsapp { em: string; estado: string; motivo: number | null; texto?: string }
export interface DiagnosticoWhatsapp {
  servidor: { configurado: boolean; ambienteDeTeste: boolean }
  assistentes: Array<{
    assistenteId: string; vendedor: string; numero: string | null; status: string; conectadoEm: string | null; ultimoEventoEm: string | null
    atendimentoAutomatico: boolean; cadastroAutomatico: boolean; responderContatosNovos: boolean
    duplicadas: Array<{ nome: string; estado: string | null; doAgente: boolean; deOutroVendedor: boolean }>
    eventosConexao: EventoConexaoWhatsapp[]; motivoQueda: string | null
    aoVivo: { estado: string; erro: string | null; webhook: { configurado: boolean; ativo: boolean; recebeMensagens: boolean; apontaParaCa: boolean; endereco: string | null } | null }
    ultimas24h: { mensagensDeClientes: number; leadsCadastrados: number; conversasComRobo: number; foraDoCrm: number; enviosQueFalharam: number }
    problemas: ProblemaWhatsapp[]
  }>
}

// ===================== ARIES DISPARO =====================
export type StatusCampanhaDisparo = 'DRAFT' | 'VALIDATING' | 'NEEDS_REVIEW' | 'READY' | 'SCHEDULED' | 'QUEUED' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'COMPLETED_WITH_ERRORS' | 'CANCELLED' | 'ARCHIVED'
export type FinalidadeDisparo = 'MARKETING' | 'OPERACIONAL' | 'RELACIONAMENTO'
export type CanalDisparo = 'WHATSAPP' | 'INSTAGRAM'
export type TipoPassoDisparo = 'TEXTO' | 'IMAGEM' | 'AUDIO' | 'VIDEO' | 'DOCUMENTO'
export interface PassoDisparo { tipo: TipoPassoDisparo; texto?: string | null; midiaId?: string | null; esperarMin?: number }
/** Remarketing na mesma campanha: quem recebeu e não respondeu, e as rodadas já feitas. */
export interface RodadaRemarketingDisparo {
  id: string; numero: number; criadoEm: string; autorNome: string | null; passos: PassoDisparo[]; esperaHoras: number; alvos: number; enviadas: number; naFila: number; naoEnviadas: number; falhas: number; receberam: number; responderam: number
  status: 'ATIVA' | 'AGUARDANDO_APROVACAO' | 'RECUSADA'; solicitadoPorNome: string | null; aprovadoPorNome: string | null; recusadoPorNome: string | null; recusaMotivo: string | null
}
export interface RemarketingDisparo {
  esperaHoras: number; disponivel: boolean; motivo: string | null; maxRodadas: number; precisaAprovacao: boolean; podeAprovar: boolean
  total: number; prontos: number; aguardando: number
  amostra: Array<{ id: string; nome: string | null; contato: string; ultimaEm: string | null }>
  rodadas: RodadaRemarketingDisparo[]
}
export interface ConteudoDisparo { passos: PassoDisparo[]; fallbacks?: Record<string, string>; rodapeSair?: boolean }
export interface CondicaoDisparo { campo: string; op: string; valor?: unknown }
export interface GrupoDisparo { op: 'E' | 'OU'; itens: Array<CondicaoDisparo | GrupoDisparo> }
export interface DefinicaoPublicoDisparo {
  base: 'TODOS' | 'LEADS' | 'CLIENTES' | 'CONTATARAM' | 'EQUIPE' | 'INSTAGRAM_DM' | 'INSTAGRAM_COMENTARIOS' | 'CAMPANHA'; predefinido?: string | null; filtros?: GrupoDisparo | null
  /** Base CAMPANHA: quem recebeu uma campanha de WhatsApp e respondeu (ou não respondeu). */
  campanha?: { id: string; quem: 'RESPONDERAM' | 'NAO_RESPONDERAM' } | null
  manual?: { incluir?: Array<{ tipo: 'LEAD' | 'CLIENTE' | 'CONVERSA'; id: string; nome?: string }>; excluir?: string[]; apenasManual?: boolean; /** Lista colada: números de qualquer pessoa, mesmo fora do CRM. */ numeros?: Array<{ telefone: string; nome?: string | null }>; /** Declaração de quem colou: as pessoas aceitaram receber mensagens (vale para promoção). */ listaAutorizada?: boolean; listaAutorizadaPor?: string | null } | null
}
export interface ConfigEnvioDisparo { janela: { inicio: string; fim: string; dias: number[] }; intervaloSeg: number; maxPorHora: number; maxPorDia: number; pararAoResponder: boolean; pararAoComprar: boolean; pararSeVendedorAssumir: boolean; maxTentativas: number; continua?: boolean; pararAoSairDoPublico?: boolean; remetentePorVendedor?: boolean }
export interface ConfigLojaDisparo { envio: ConfigEnvioDisparo; baseMarketing: 'EXPLICITA' | 'RELACAO'; exigirAprovacao: boolean; rodapeSair: string; palavrasSair: string[] }
export interface EtapaJornadaDisparo { etapa: string; rotulo: string; objetivo: string; sugestao: Array<{ texto: string; esperarDias: number }>; definicao: DefinicaoPublicoDisparo }
export interface EstrategiaDisparo { id: string; nome: string; status: StatusCampanhaDisparo; objetivo: string | null; etapa: string | null; entraram: number }
export interface MetaDisparo {
  midias: { limites: Record<'IMAGEM' | 'VIDEO' | 'AUDIO' | 'DOCUMENTO', number>; uploadDireto: boolean; instagram: string | null }
  motor: { ultimaRotinaEm: string | null; rotinaLigada: boolean }
  papel: string; gestao: boolean; dono: boolean; nivel: 'NENHUM' | 'VER' | 'EDITAR'
  capacidades: { provedor: string; texto: boolean; imagem: boolean; audio: boolean; video: boolean; documento: boolean; templates: boolean; interativos: boolean; eventos: Record<string, boolean>; maxMidiaBytes: number; observacoes: string[] }
  variaveis: Array<{ chave: string; rotulo: string; exemplo: string }>
  campos: Array<{ campo: string; rotulo: string; ops: string[] }>
  predefinidos: Array<{ chave: string; nome: string; descricao: string; definicao: DefinicaoPublicoDisparo; grupo?: 'JORNADA' | 'INSTAGRAM' | null }>
  jornada: EtapaJornadaDisparo[]
  /** Quem está vendo: "minhas campanhas" são as criadas por este vendedor (null = dono). */
  eu?: { vendedorId: string | null; nome: string }
  /** Instagram da empresa (canal do Disparo): DM só dentro da janela da Meta. */
  instagram?: { conectado: boolean; usuario: string | null; maxPorHora: number }
  motivos: Record<string, string>; status: Record<StatusCampanhaDisparo, string>; finalidades: Record<FinalidadeDisparo, string>
  basesLegais: Array<{ chave: string; rotulo: string }>
  remetentes: Array<{ id: string; vendedor: string; numero: string | null; conectado: boolean; ativo: boolean }>
  vendedores: Array<{ id: string; nome: string; ativo: boolean }>
  config: ConfigLojaDisparo
}
export interface RespostaDisparo { id: string; nome: string | null; contato: string; respondeuEm: string; leadId: string | null; resposta: string | null; descadastrou: boolean; campanha: { id: string; nome: string; canal: string; criadoPor: string | null } }
export interface PreviaPublicoDisparo {
  selecionados: number; elegiveis: number; excluidos: number; porMotivo: Record<string, number>; total: number; porPagina: number; exemplo: string[] | null
  pagina: Array<{ telefone: string | null; telefoneCompleto: string | null; nome: string; vendedor: string | null; situacao: string; etapa: string | null; origem: string | null; cidade: string | null; autorizacao: string | null; leadId: string | null; clienteId: string | null; motivo: string | null; instagram?: { janelaAte: string | null; modo: 'DM' | 'COMENTARIO'; canal: string } | null }>
}
export interface ResumoCampanhaDisparo {
  status: StatusCampanhaDisparo; erro: string | null; selecionados: number; elegiveis: number; excluidos: number; porMotivo: Record<string, number>; destinatarios: Record<string, number>
  pendentes: number; naFila: number; processadas: number; aceitas: number; entregues: number; lidas: number; falhas: number; desconhecidas: number; puladas: number
  respostas: number; descadastros: number; aDecidir: number; taxaEntrega: number | null; taxaLeitura: number | null; taxaResposta: number | null; tempoMs: number | null; origem: string
}
export interface CampanhaDisparo {
  id: string; nome: string; descricao: string | null; objetivo: string | null; finalidade: FinalidadeDisparo; assistenteId: string | null; publicoId: string | null
  canal?: CanalDisparo
  publico: DefinicaoPublicoDisparo; conteudo: ConteudoDisparo; config: Partial<ConfigEnvioDisparo>; agendadaPara: string | null; recorrencia: { tipo: 'DIARIA' | 'SEMANAL' | 'MENSAL'; ate?: string } | null
  status: StatusCampanhaDisparo; versao: number; responsavelNome: string | null; criadoPorNome: string | null; aprovadoPorNome: string | null; aprovadoEm: string | null
  iniciadaEm: string | null; concluidaEm: string | null; erro: string | null; totais: { selecionados: number; elegiveis: number; excluidos: number; porMotivo: Record<string, number> } | null
  criadoEm: string; atualizadoEm: string
  resumo?: ResumoCampanhaDisparo | null; versoes?: Array<{ versao: number; nome: string; autorNome: string | null; motivo: string | null; criadoEm: string }>
  remetente?: { id: string; vendedor: string; numero: string | null; conectado: boolean } | null
  situacao?: SituacaoEnvioDisparo | null
}
export interface SituacaoEnvioDisparo {
  motivo: 'PREPARANDO' | 'AGENDADA' | 'NA_HORA' | 'NA_FILA' | 'ENVIANDO' | 'INTERVALO' | 'LIMITE_HORA' | 'LIMITE_DIA' | 'FORA_DA_JANELA' | 'SEM_CONEXAO' | 'ATENDIMENTO' | 'PAUSADA' | 'PAUSA_QUEDA' | 'TERMINADA' | 'PARADA'
  titulo: string; texto: string; proximoEnvioEm: string | null
  motor: { ultimaRodadaEm: string | null; origem: 'ROTINA' | 'TELA' | null; ultimaRotinaEm: string | null; rotinaParada: boolean }
  tempos: { iniciadaEm: string | null; primeiraEnviadaEm: string | null; ultimaEnviadaEm: string | null; enviadas: number; intervaloSeg: number | null }
  remetente: { motivo: string; em: string; erro?: string } | null
}
export interface ItemCampanhaDisparo { id: string; nome: string; objetivo: string | null; finalidade: FinalidadeDisparo; status: StatusCampanhaDisparo; agendadaPara: string | null; iniciadaEm: string | null; concluidaEm: string | null; totais: CampanhaDisparo['totais']; responsavelNome: string | null; criadoPorNome: string | null; erro: string | null; atualizadoEm: string; config?: Partial<ConfigEnvioDisparo> | null; canal?: CanalDisparo; assistente: { vendedor: { nome: string } } | null; progresso?: { enviadas: number; falhas: number; paradas: number } }
export interface DestinatarioDisparo { id: string; nome: string | null; telefone: string; status: string; motivoExclusao: string | null; passoAtual: number; respondeuEm: string | null; interrompidoPor: string | null; leadId: string | null; mensagens: Array<{ status: string; aceitaEm: string | null; entregueEm: string | null; lidaEm: string | null; ultimoErro: string | null }> }
export interface DetalheDestinatarioDisparo extends Omit<DestinatarioDisparo, 'mensagens'> {
  campanhaId: string; dados: Record<string, string | null> | null
  mensagens: Array<{ id: string; passo: number; status: string; texto: string | null; tipo: string; tentativas: number; ultimoErro: string | null; erroClasse: string | null; aceitaEm: string | null; entregueEm: string | null; lidaEm: string | null; falhouEm: string | null; enviarApos: string; tentativasRegistro: Array<{ numero: number; inicio: string; fim: string | null; resultado: string; erro: string | null }> }>
  eventos: Array<{ id: string; tipo: string; descricao: string | null; criadoEm: string; autorNome: string | null }>
}
export interface EventoDisparo { id: string; tipo: string; descricao: string | null; criadoEm: string; autorNome: string | null; campanhaId?: string | null; campanha?: string | null }
export interface VisaoGeralDisparo {
  campanhas: { criadas: number; emAndamento: number; agendadas: number; concluidas: number; rascunhos: number }
  destinatarios: number; processadas: number; aceitas: number; entregues: number; lidas: number; falhas: number; respostas: number
  taxaEntrega: number | null; taxaLeitura: number | null; taxaResposta: number | null
  recentes: Array<{ id: string; nome: string; status: StatusCampanhaDisparo; agendadaPara: string | null; iniciadaEm: string | null; concluidaEm: string | null; finalidade: FinalidadeDisparo; totais: CampanhaDisparo['totais'] }>
  atividade: EventoDisparo[]
  /** Painel (redesign 26/11): o mesmo período antes deste, para as variações. */
  anterior?: { aceitas: number; entregues: number; lidas: number; falhas: number; respostas: number; taxaEntrega: number | null; taxaLeitura: number | null; taxaResposta: number | null }
  porDia?: Array<{ dia: string; aceitas: number; falhas: number }>
  atencao?: Array<{ id: string; nome: string; status: StatusCampanhaDisparo; motivo: string; titulo: string; texto: string }>
  andamento?: Array<{ id: string; nome: string; status: StatusCampanhaDisparo; canal: string; remetente: string | null; criadoPor: string | null; elegiveis: number; enviadas: number; falhas: number; paradas: number; situacao: { motivo: string; titulo: string; proximoEnvioEm: string | null } | null }>
  agora?: { enviando: number; naFila: number; pausadas: number; proximoEnvioEm: string | null; intervaloSeg: number | null }
  aprovacao?: { quantos: number; primeira: { id: string; nome: string; de: string | null; desde: string } | null }
  proximaAgendada?: { id: string; nome: string; em: string } | null
}
export interface ComercialDisparo { janelaDias: number; ate: string; destinatariosComLead: number; leadsReativados: number; oportunidades: number; fichasDeCredito: number; aprovacoes: number; visitas: number; vendas: number; receita: number | null; custo: null; roi: null; origem: string }
export interface ModeloDisparo { id: string; nome: string; conteudo: ConteudoDisparo; criadoPorNome: string | null; atualizadoEm: string }
export interface MidiaDisparo {
  id: string; nome: string; tipo: Exclude<TipoPassoDisparo, 'TEXTO'>; mime: string; tamanho: number; criadoPorNome: string | null; criadoEm: string
  largura?: number | null; altura?: number | null; duracaoSeg?: number | null
  /** Links temporários (2 h) do arquivo e da capa no armazenamento; null = pedir pela API com login. */
  arquivoUrl?: string | null; capaUrl?: string | null; temCapa?: boolean
  origem?: 'UPLOAD' | 'INSTAGRAM'; origemLink?: string | null; legenda?: string | null
}
export interface PublicacaoInstagramDisparo { id: string; tipo: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM' | string; formato: string | null; legenda: string | null; capa: string | null; link: string | null; publicadoEm: string; importada: boolean; /** Story: ainda no ar (24 h) e se o arquivo foi guardado pelo ARIES. */ noAr: boolean; guardado: boolean }
export interface PublicoSalvoDisparo { id: string; nome: string; descricao: string | null; definicao: DefinicaoPublicoDisparo; criadoPorNome: string | null; atualizadoEm: string }
export interface AutorizacaoDisparo { id: string; telefone: string; situacao: 'AUTORIZADO' | 'REVOGADO' | 'BLOQUEADO'; finalidade: string; baseLegal: string | null; evidencia: string | null; origem: string; registradoPorNome: string | null; criadoEm: string }
export type CampanhaDisparoEntrada = Pick<CampanhaDisparo, 'nome' | 'descricao' | 'objetivo' | 'finalidade' | 'assistenteId' | 'publicoId' | 'publico' | 'conteudo' | 'config' | 'agendadaPara' | 'recorrencia' | 'canal'>

const qsD = (o: Record<string, string | number | null | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v != null && v !== '') p.set(k, String(v)); const s = p.toString(); return s ? `?${s}` : '' }
const postD = <T,>(caminho: string, corpo?: unknown) => request<T>(`/pro-labore/disparo${caminho}`, { method: 'POST', body: corpo === undefined ? undefined : JSON.stringify(corpo) })
export const disparoApi = {
  meta: () => request<MetaDisparo>('/pro-labore/disparo/meta'),
  /** Pede uma rodada do envio (a tela da campanha aberta envia mesmo sem a rotina automática). */
  processar: () => postD<{ rodou: boolean; motivo?: string; disparoEnviadas?: number; disparoFalhas?: number }>('/processar'),
  config: { salvar: (c: Partial<ConfigLojaDisparo>) => request<ConfigLojaDisparo>('/pro-labore/disparo/config', { method: 'PUT', body: JSON.stringify(c) }) },
  visaoGeral: (dias = 30, de?: string) => request<VisaoGeralDisparo>(`/pro-labore/disparo/visao-geral${qsD({ dias, de })}`),
  /** Respostas às campanhas de quem está vendo (a gestão escolhe: minhas, equipe ou de alguém). */
  respostas: (f: { dias?: number; de?: string; pagina?: number; busca?: string } = {}) => request<{ total: number; pagina: number; porPagina: number; itens: RespostaDisparo[] }>(`/pro-labore/disparo/respostas${qsD(f)}`),
  jornada: (de?: string) => request<{ etapas: Array<{ etapa: string; rotulo: string; objetivo: string; total: number; comTelefone: number; parados7d: number; estrategias: EstrategiaDisparo[] }>; outras: EstrategiaDisparo[] }>(`/pro-labore/disparo/jornada${qsD({ de })}`),
  comparativo: (dias = 90, de?: string) => request<Array<{ id: string; nome: string; objetivo: string | null; finalidade: FinalidadeDisparo; responsavel: string | null; publico: string | null; status: StatusCampanhaDisparo; iniciadaEm: string | null; aceitas: number; entregues: number; lidas: number; respostas: number; falhas: number; descadastros: number; taxaResposta: number | null }>>(`/pro-labore/disparo/relatorios/comparativo${qsD({ dias, de })}`),
  campanhas: {
    listar: (f: { status?: string; pagina?: number; de?: string; busca?: string } = {}) => request<{ total: number; pagina: number; porPagina: number; itens: ItemCampanhaDisparo[]; contagens?: Partial<Record<StatusCampanhaDisparo, number>> }>(`/pro-labore/disparo/campanhas${qsD(f)}`),
    ver: (id: string) => request<CampanhaDisparo>(`/pro-labore/disparo/campanhas/${id}`),
    criar: (c: CampanhaDisparoEntrada) => postD<CampanhaDisparo>('/campanhas', c),
    salvar: (id: string, c: CampanhaDisparoEntrada) => request<{ ok: true; versao: number }>(`/pro-labore/disparo/campanhas/${id}`, { method: 'PUT', body: JSON.stringify(c) }),
    duplicar: (id: string) => postD<CampanhaDisparo>(`/campanhas/${id}/duplicar`),
    /** Tira da tela (e cancela o que ainda ia sair). Nada é apagado do banco. */
    excluir: (ids: string[]) => postD<{ excluidas: number; canceladas: number }>('/campanhas/excluir', { ids }),
    validar: (id: string) => postD<{ ok: true; preparada: boolean; elegiveis?: number; excluidos?: number }>(`/campanhas/${id}/validar`),
    aprovar: (id: string) => postD<{ ok: true }>(`/campanhas/${id}/aprovar`),
    reprovar: (id: string, motivo: string) => postD<{ ok: true }>(`/campanhas/${id}/reprovar`, { motivo }),
    iniciar: (id: string, quando?: string | null) => postD<{ ok: true; status: StatusCampanhaDisparo }>(`/campanhas/${id}/iniciar`, { quando: quando ?? null }),
    pausar: (id: string) => postD<{ ok: true }>(`/campanhas/${id}/pausar`),
    retomar: (id: string, assistenteId?: string | null) => postD<{ ok: true }>(`/campanhas/${id}/retomar`, assistenteId ? { assistenteId } : {}),
    remarketing: (id: string, esperaHoras: number) => request<RemarketingDisparo>(`/pro-labore/disparo/campanhas/${id}/remarketing?esperaHoras=${esperaHoras}`),
    criarRemarketing: (id: string, d: { passos: PassoDisparo[]; esperaHoras: number }) => postD<{ rodada: number; alvos: number; pausada: boolean; aguardandoAprovacao: boolean }>(`/campanhas/${id}/remarketing`, d),
    aprovarRemarketing: (id: string, rodada: string) => postD<{ rodada: number; alvos: number; pausada: boolean }>(`/campanhas/${id}/remarketing/${rodada}/aprovar`),
    recusarRemarketing: (id: string, rodada: string, motivo: string) => postD<{ ok: true }>(`/campanhas/${id}/remarketing/${rodada}/recusar`, { motivo }),
    cancelar: (id: string) => postD<{ ok: true }>(`/campanhas/${id}/cancelar`),
    arquivar: (id: string) => postD<{ ok: true }>(`/campanhas/${id}/arquivar`),
    resumo: (id: string) => request<ResumoCampanhaDisparo>(`/pro-labore/disparo/campanhas/${id}/resumo`),
    destinatarios: (id: string, f: { status?: string; busca?: string; pagina?: number } = {}) => request<{ total: number; pagina: number; porPagina: number; itens: DestinatarioDisparo[] }>(`/pro-labore/disparo/campanhas/${id}/destinatarios${qsD(f)}`),
    eventos: (id: string) => request<EventoDisparo[]>(`/pro-labore/disparo/campanhas/${id}/eventos`),
    comercial: (id: string, dias = 30) => request<ComercialDisparo | null>(`/pro-labore/disparo/campanhas/${id}/comercial${qsD({ dias })}`),
  },
  destinatario: (id: string) => request<DetalheDestinatarioDisparo>(`/pro-labore/disparo/destinatarios/${id}`),
  decidir: (mensagemId: string, decisao: 'REENVIAR' | 'CONSIDERAR_ENVIADA') => postD<{ ok: true }>(`/mensagens/${mensagemId}/decidir`, { decisao }),
  publicos: {
    previa: (b: { definicao: DefinicaoPublicoDisparo; finalidade: FinalidadeDisparo; conteudo?: ConteudoDisparo | null; assistenteId?: string | null; pagina?: number; excluidos?: boolean }) => postD<PreviaPublicoDisparo>('/publicos/previa', b),
    listar: () => request<PublicoSalvoDisparo[]>('/pro-labore/disparo/publicos'),
    criar: (b: { nome: string; descricao?: string | null; definicao: DefinicaoPublicoDisparo }) => postD<PublicoSalvoDisparo>('/publicos', b),
    salvar: (id: string, b: { nome: string; descricao?: string | null; definicao: DefinicaoPublicoDisparo }) => request<{ ok: true }>(`/pro-labore/disparo/publicos/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
    arquivar: (id: string) => postD<{ ok: true }>(`/publicos/${id}/arquivar`),
    contatos: (busca: string) => request<{ total?: number; itens: Array<{ tipo: 'LEAD' | 'CLIENTE' | 'CONVERSA'; id: string; nome: string; telefone: string | null; vendedor: string | null; situacao: string }> }>(`/pro-labore/disparo/contatos${qsD({ busca })}`),
  },
  modelos: {
    listar: () => request<ModeloDisparo[]>('/pro-labore/disparo/modelos'),
    criar: (b: { nome: string; conteudo: ConteudoDisparo }) => postD<ModeloDisparo>('/modelos', b),
    salvar: (id: string, b: { nome: string; conteudo: ConteudoDisparo }) => request<{ ok: true }>(`/pro-labore/disparo/modelos/${id}`, { method: 'PUT', body: JSON.stringify(b) }),
    arquivar: (id: string) => postD<{ ok: true }>(`/modelos/${id}/arquivar`),
  },
  midias: {
    listar: () => request<MidiaDisparo[]>('/pro-labore/disparo/midias'),
    enviar: (arquivo: Blob, nome: string, extra: { largura?: number | null; altura?: number | null; duracao?: number | null } = {}) => request<MidiaDisparo>(`/pro-labore/disparo/midias${qsD({ nome, ...extra })}`, { method: 'POST', body: arquivo, headers: { 'Content-Type': arquivo.type || 'application/octet-stream' } }),
    iniciar: (b: { nome: string; mime: string; tamanho: number; largura?: number | null; altura?: number | null; duracaoSeg?: number | null }) => postD<{ id: string; direto: string | null; parteBytes: number; pelaApi: boolean }>('/midias/iniciar', b),
    concluir: (id: string, partes: number | null) => postD<{ id: string }>(`/midias/${id}/concluir`, { partes }),
    enviarCapa: (id: string, capa: Blob) => request<{ ok: true }>(`/pro-labore/disparo/midias/${id}/capa`, { method: 'POST', body: capa, headers: { 'Content-Type': capa.type || 'image/jpeg' } }),
    capa: (id: string) => requestArquivo(`/pro-labore/disparo/midias/${id}/capa`),
    arquivo: (id: string) => requestArquivo(`/pro-labore/disparo/midias/${id}/arquivo`),
    /** Endereço para ver o arquivo: link temporário do armazenamento ou o conteúdo pela API (blob:). */
    enderecoDoArquivo: async (id: string): Promise<{ url: string; local: boolean }> => {
      const b = await requestArquivo(`/pro-labore/disparo/midias/${id}/arquivo`)
      if (b.type.includes('application/json')) { const j = JSON.parse(await b.text()) as { url: string }; return { url: j.url, local: false } }
      return { url: URL.createObjectURL(b), local: true }
    },
    arquivar: (id: string) => postD<{ ok: true }>(`/midias/${id}/arquivar`),
  },
  instagram: {
    listar: (f: { origem?: 'publicacoes' | 'stories'; apos?: string | null; limite?: number } = {}) => request<{ conta: string; proximo: string | null; itens: PublicacaoInstagramDisparo[] }>(`/pro-labore/disparo/instagram${qsD({ origem: f.origem, apos: f.apos ?? undefined, limite: f.limite })}`),
    importar: (mediaId: string, opcoes: { itens?: string[] | null; comoImagem?: boolean } = {}) => postD<{ criadas: Array<{ id: string; nome: string; tipo: string; jaExistia?: boolean }>; falhas: string[]; legenda: string | null }>('/instagram/importar', { mediaId, itens: opcoes.itens ?? null, comoImagem: opcoes.comoImagem }),
  },
  autorizacoes: {
    listar: (f: { telefone?: string; situacao?: string; pagina?: number } = {}) => request<{ total: number; pagina: number; porPagina: number; atual: { situacao: string; criadoEm: string; baseLegal: string | null } | null; itens: AutorizacaoDisparo[] }>(`/pro-labore/disparo/autorizacoes${qsD(f)}`),
    registrar: (b: { telefones: string[]; situacao: 'AUTORIZADO' | 'REVOGADO' | 'BLOQUEADO'; baseLegal?: string | null; evidencia?: string | null }) => postD<{ registrados: number; invalidos: string[] }>('/autorizacoes', b),
  },
}

/** Envio de arquivo com progresso (XMLHttpRequest): para a API (com login) ou para um link assinado. Devolve o corpo da resposta. */
export function enviarComProgresso(destino: { api: string } | { url: string }, corpo: Blob, tipo: string, aoProgredir?: (enviado: number) => void): Promise<string> {
  return new Promise((ok, falha) => {
    const x = new XMLHttpRequest()
    if ('api' in destino) {
      x.open('POST', `${BASE}${destino.api}`)
      const token = getToken()
      if (token) x.setRequestHeader('Authorization', `Bearer ${token}`)
    } else {
      x.open('PUT', destino.url)
      x.setRequestHeader('x-upsert', 'true')
    }
    x.setRequestHeader('Content-Type', tipo || 'application/octet-stream')
    x.upload.onprogress = e => { if (e.lengthComputable) aoProgredir?.(e.loaded) }
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) { ok(x.responseText); return }
      let msg = `Falha no envio (${x.status})`
      try { const j = JSON.parse(x.responseText) as { error?: string; message?: string }; msg = j.error ?? j.message ?? msg } catch { /* corpo não é JSON */ }
      falha(Object.assign(new Error(msg), { status: x.status }))
    }
    x.onerror = () => falha(Object.assign(new Error('A conexão caiu durante o envio'), { status: 0 }))
    x.ontimeout = () => falha(Object.assign(new Error('O envio demorou demais'), { status: 0 }))
    x.timeout = 15 * 60_000
    x.send(corpo)
  })
}

// --- Home de produção do usuário (pacote aprovado em 15/12/2026) ---
export type EixoHome = 'atividade' | 'resposta' | 'follow_up' | 'conversao' | 'organizacao' | 'constancia'
export type FaixaHome = 'EXCELENTE' | 'BOM' | 'ATENCAO' | 'CRITICO'
export interface ItemFilaProducao { id: string; origem: 'follow' | 'ligacao' | 'conversa'; lead_id: string | null; nome: string; etapa: string | null; motivo: string; risco: number; quando: string; telefone: string | null; acoes: string[]; responsavel?: string; responsavel_id?: string | null }
export interface PessoaEquipeHome { usuario_id: string; nome: string; score: number | null; faixa: FaixaHome | null; esperado?: number; atrasadas: number; aguardando: number; acoes_hoje?: number; meta_dia?: number; fila?: number; pendencias?: number; eixos?: Record<EixoHome, number | null> }
export interface ItemProximoHome extends ItemFilaProducao { faixa: 'amanha' | 'proximos' }
export interface EquipeHome { media: number | null; esperado: number; pessoas: PessoaEquipeHome[]; em_risco: number; totais?: { acoes_hoje: number; meta_dia: number; atrasadas: number; aguardando: number; fila: number; pendencias: number; pessoas: number } }
export interface HomeProducao {
  usuario: { nome: string; papel: 'gestor' | 'vendedor'; pode_equipe: boolean }
  visao: 'eu' | 'equipe'
  gerado_em: string
  periodo?: { eixos: string; conversao: string; constancia: string; fuso: string; horario: string }
  parametros?: { glow_padrao: 'prata' | 'ambar' | 'vermelho' | 'ciano'; score_sempre_visivel: boolean; percentil_minimo_usuarios: number }
  sem_producao_propria?: boolean
  mensagem?: string
  equipe?: EquipeHome
  pessoa?: { id: string; nome: string; papel: string } | null
  config?: { meta_atividade_dia: number; sla_resposta_min: number; score_esperado: number; ausencias_na_janela: number; personalizada: boolean }
  comparativo?: { score: number | null; faixa: FaixaHome | null; esperado: number; delta: number | null; delta_semana: number | null; percentil: number | null }
  eixos?: Record<EixoHome, number | null>
  eixos_sem_amostra?: EixoHome[]
  insights?: Array<{ texto: string; acao?: { tipo: string; filtro?: string; eixo?: string } }>
  fila_hoje?: ItemFilaProducao[]
  proximos?: ItemProximoHome[]
  carga?: { total: number; atrasadas: number; hoje: number; proximos_7d: number; dias_de_fila: number | null; pct_atrasadas: number; alerta: boolean; acoes_dia_para_zerar_em_5: number; sem_proxima_acao: number }
  indicadores?: {
    atividade: { hoje: number; meta: number; media_7d: number; dias: Array<{ dia: string; follow_up: number; ligacao: number; mensagem: number }>; amostra: number }
    resposta: { mediana_min?: number | null; pct_no_sla?: number | null; sla_min: number; aguardando_agora: number; amostra?: number; amostra_pequena?: boolean; sem_dados?: boolean }
    follow_up: { pct_no_prazo: number | null; no_prazo: number; vencidos: number; meta: number; atrasados: number; hoje: number; amanha: number; proximos_7d: number; amostra_pequena: boolean }
    conversao: { etapas: Array<{ etapa: string; qtd: number }>; taxas: Array<number | null>; metas: number[]; gargalo: string | null; nota: number | null; amostra_pequena: boolean }
    organizacao: { nota?: number; meta?: number; criterios?: Record<'proxima_acao' | 'etapa' | 'dados' | 'interacao', [number, number]>; maiorPerda?: string; semProximaAcao?: number; leads_ativos?: number; sem_acao?: Array<{ lead_id: string; nome: string; etapa: string }>; sem_dados?: boolean }
    constancia: { pct: number | null; meta: number; semanas: number[]; sequencia_dias: number }
    risco_top5: Array<{ lead_id: string; nome: string; etapa: string; dias_atraso: number; risco: number }>
    risco_resumo: { alto: number; ativos: number }
    atraso: { faixas: number[]; pct_ate_7d: number | null; meta_pct_ate_7d: number }
    tendencia: { serie_30d?: Array<{ dia: string; score: number }>; projecao_ritmo?: number | null; projecao_corrigindo_pior_eixo?: number | null; eixo_corrigido?: EixoHome | null; esperado?: number; sem_historico?: boolean; dias_gravados?: number }
    mudanca_semana: Partial<Record<EixoHome, number | null>> & { referencia?: string; sem_historico?: boolean; dias_gravados?: number }
    correlacao: { sem_padrao?: boolean; motivo?: string; conversao_por_faixa_atraso?: Array<number | null>; qtd_por_faixa?: number[]; r?: number | null; amostra_semanas?: number; amostra_leads?: number }
  }
}
type ParDelta = { antes: number | null; depois: number | null }
export interface DeltaHome { atividade_hoje: ParDelta; follow_up_pct: ParDelta; score: ParDelta; fila: ParDelta; atrasadas: ParDelta }
export interface ConfigPessoaHome { usuario_id: string; nome: string; papel: string; meta_atividade_dia: number | null; sla_resposta_min: number | null; score_esperado: number | null; ausencias: string[]; atualizado_por: string | null; atualizado_em: string | null }
export interface ConfigHome { padrao: { meta_vendedor: number; meta_gestor: number; sla_resposta_min: number; score_esperado: number; score_esperado_rampa: number }; pessoas: ConfigPessoaHome[] }
export type SalvarConfigHome = Pick<ConfigPessoaHome, 'meta_atividade_dia' | 'sla_resposta_min' | 'score_esperado' | 'ausencias'>
export const homeProducaoApi = {
  ver: (visao: 'eu' | 'equipe', usuarioId?: string | null) => request<HomeProducao>(`/pro-labore/home?visao=${visao}${usuarioId ? `&usuario_id=${encodeURIComponent(usuarioId)}` : ''}`),
  // Metas e ausências por pessoa (só gestor e dono).
  config: () => request<ConfigHome>('/pro-labore/home/config'),
  // Concluir na fila sem sair da home: executa e devolve o delta e a home nova.
  concluir: (data: { origem: 'follow'; id: string; resultado: string } | { origem: 'ligacao'; id: string; registro: RegistroLigacao }) =>
    request<{ ok: true; delta: DeltaHome | null; home: HomeProducao }>('/pro-labore/home/fila/concluir', { method: 'POST', body: JSON.stringify(data) }),
  salvarConfig: (usuarioId: string, data: SalvarConfigHome) => request<ConfigPessoaHome>(`/pro-labore/home/config/${encodeURIComponent(usuarioId)}`, { method: 'PUT', body: JSON.stringify(data) }),
}

// Segundo Cérebro · Fase 1 — memória única (afirmações). O servidor já filtra pelo que a pessoa pode ver.
export interface AfirmacaoCerebro {
  id: string; enunciado: string; explicacao: string | null; tipo: string; tipoNome: string; escopo: string; nucleo: string | null
  estado: string; estadoNome: string; confianca: number | null; confiancaMotivo: string | null; revisarEm: string | null
  origemTabela: string; origemId: string; fonteNome: string; autor: string | null; aprovadoEm: string | null; versao: number; atualizadoEm: string
  podeAprovar: boolean
}
export interface MemoriaCerebro {
  total: number; porEstado: Record<string, number>; porTipo: Record<string, number>; porFonte: Record<string, number>
  nomesEstado: Record<string, string>; nomesTipo: Record<string, string>; itens: AfirmacaoCerebro[]
}
export type TipoEnsinoCerebro = 'ENSINAMENTO' | 'DECISAO' | 'PREFERENCIA' | 'HIPOTESE'
export interface ResultadoEnsino {
  afirmacao: AfirmacaoCerebro
  classificacao: { tipo: TipoEnsinoCerebro; certeza: 'ALTA' | 'BAIXA'; sinais: string[]; pergunta: string | null }
  conflitos: Array<{ id: string; enunciado: string; fonteNome: string; motivo: string }>
  relacionadas: Array<{ id: string; enunciado: string; fonteNome: string }>
}
export interface EpisodiosCerebro {
  janelaDias: number
  cobertura: { atuacoesMaduras: number; comResultado: number; pct: number | null; meta: number; avancou: number }
  porResultado: Record<string, number>; porAgente: Record<string, number>; nomesResultado: Record<string, string>
  ultimos: Array<{ id: string; agenteNome: string; contexto: string; acao: string; resultado: string; resultadoNome: string; conhecimentos: number; ocorridoEm: string }>
}
export interface ResultadoExperimento { grupo: { n: number; avancou: number; taxa: number | null }; resto: { n: number; avancou: number; taxa: number | null }; ganhoPp: number | null; amostraMinima: number; veredito: string }
export interface NucleoCerebro {
  chaveGeral: 'LIGADA' | 'DESLIGADA'
  agentes: Array<{ chave: string; nome: string; departamento: string; tipo: string; autonomia: number; responsavel: string; versao: number; ficha: { objetivo: string; indicadores: string[]; fontes: string[]; ferramentas: string[]; limites: string[]; aprendizado: string; notaAutonomia?: string } }>
  pacotes: Array<{ id: string; versao: number; criterio: string; estado: string; itens: number; removidos: number; removidosNomes: string[]; testes: { aprovado: boolean; motivos: string[]; regressao: { frases: number; acertoAtual: number | null; acertoNovo: number | null; perdas: number } } | null; historico: Array<{ estado: string; em: string; por: string; motivo: string }>; criadoEm: string; ativadoEm: string | null }>
  experimentos: Array<{ id: string; pacoteId: string; hipotese: string; grupo: string[]; grupoNomes: string[]; inicio: string; fimPrevisto: string; estado: string; decisao: string | null; resultado: ResultadoExperimento | null }>
  vendedores: Array<{ id: string; nome: string }>
}
export interface PesquisaCerebro {
  agente: { ligado: boolean; modo?: 'IA' | 'FILA' | 'DESLIGADA'; motivo: string | null; semana: number; limiteSemana: number; iaPaga?: string | null }
  meses: Array<{ mes: string; perguntas: number; naoSei: number; taxaNaoSei: number | null; erradas: number; buscas: number; buscasVazias: number }>
  pauta: Array<{ termo: string; chave: string; peso: number; vezes: number; origens: string[]; tipo: 'PESQUISA_EXTERNA' | 'DADO_INTERNO'; pesquisadaEm: string | null; afirmacaoId: string | null; naFila?: PedidoPensamento | null }>
}
/** Fila de pensamento (IA sem custo novo): pedido que o Ultron ou o Claude respondem pelo canal. */
// Metodologia USE (24/12): o cérebro estuda a metodologia contra os números da loja (só o dono).
export type SituacaoGargalo = 'OK' | 'PROBLEMA' | 'SEM_MEDIDA'
/** Todo o conhecimento do cérebro, agrupado (centro só com o cérebro, 25/12). */
export interface ItemConhecimentoCerebro { id: string; enunciado: string; explicacao: string | null; explicacaoCortada: boolean; estado: string; tipo: string; autor: string | null; podeAprovar: boolean }
export interface GrupoConhecimentoCerebro { chave: string; nome: string; descricao: string; operacao: boolean; total: number; aprovadas: number; aguardando: number; arquivadas: number; itens: ItemConhecimentoCerebro[] }
export interface AcaoAgenteCerebro { chave: string; faixa: 'LIVRE' | 'CONSENSO' | 'JOAO'; nome: string; explicacao: string }
export interface ConsensoAgentes {
  id: string; acao: 'TORNAR_VERDADE' | 'ENTRAR_RAMIFICACAO'; afirmacaoId: string
  proposta: string; prova: string; teste: string; reversao: string; propostoPor: 'ULTRON' | 'CLAUDE'
  posicaoUltron: string | null; motivoUltron: string | null; posicaoClaude: string | null; motivoClaude: string | null
  norte: string | null; comoServe: string | null; norteNome: string | null
  rodadas: number; estado: 'ABERTO' | 'APLICADO' | 'DIVERGENTE' | 'REJEITADO' | 'REVERTIDO'
  decididoPor: string | null; decisaoJoao: string | null; aplicadoEm: string | null
  revertidoEm: string | null; revertidoPor: string | null; motivoReversao: string | null; relatorioLidoEm: string | null
  metricaEfeito: string | null; calculoReversao: CalculoCompensou | null
  criadoEm: string; atualizadoEm: string; faltaPosicaoDe: string[]
  ficha: { id: string; enunciado: string; estado: string } | null
}
export interface CalculoCompensou {
  metrica: string; nome: string; resultado: 'COMPENSOU' | 'PIOROU' | 'EMPATE' | 'CEDO' | 'SEM_NUMERO'; variacao: number | null
  agentePodeReverter: boolean; explicacao: string
}
export interface MetricaEfeito { chave: string; nome: string; unidade: string; melhor: string }
export interface ItemRelatorioUltron { ref: string; tipo: string; titulo: string; detalhe: string; em: string; explicacao: string | null }
export interface RelatorioUltron {
  id: string; desde: string; ate: string; estado: 'RASCUNHO' | 'ENVIADO' | 'LIDO'; resumo: string | null
  enviadoEm: string | null; lidoEm: string | null; itens: ItemRelatorioUltron[]
}
export interface RelatoriosUltron { naoLidos: number; esperandoUltron: number; relatorios: RelatorioUltron[] }
// Etapa 6: sistemas nervosos do cérebro (guardar, aprender, ensinar, buscar, melhorar, retroalimentar).
export interface NervoCerebro { chave: string; nome: string; frase: string; vivo: boolean; numeros: Array<{ rotulo: string; valor: number | string }>; leitura: string }
export interface EstudoAgente { id: string; agente: string; tema: string; cobertura: boolean; entregues: number; licoes: number; departamento: string | null; em: string }
export interface NervosCerebro { nervos: NervoCerebro[]; vivos: number; ultimasConsultas: EstudoAgente[] }
export interface RelatorioAutonomia {
  faixas: { faixa: 'LIVRE' | 'CONSENSO' | 'JOAO'; acoes: AcaoAgenteCerebro[] }[]
  metricasEfeito: MetricaEfeito[]
  resumo: { aplicados: number; divergentes: number; abertos: number; revertidos: number; rejeitados: number; naoLidos: number }
  itens: ConsensoAgentes[]
}
export interface MetaCerebro {
  id: string; mes: string; tipo: 'BIG' | 'MICRO'; camada: number; etapa: string; nomeEtapa: string; alvo: number; paiId: string | null
  norte: string | null; norteNome: string | null; comoServe: string | null; criadaPor: string; agenteCarta: string | null; agenteNome: string | null
  confirmadaPor: string | null; estado: 'PROPOSTA' | 'ATIVA' | 'NAO_FECHA' | 'SUBSTITUIDA' | 'REJEITADA'; motivo: string | null
  conta: { necessario: number | null; explicacao: string; chave?: string; decididaPor?: string; vendedorId?: string; vendedorNome?: string } | null; criadoEm: string; atualNoMes?: number; atualHoje?: number; pct?: number | null
}
export interface MetasCerebro {
  mes: string; bigMeta: MetaCerebro | null; micrometas: MetaCerebro[]; propostas: MetaCerebro[]; naoFecha: MetaCerebro[]; historico: MetaCerebro[]
  conversoes: { etapa: string; nome: string; conversao: number | null; chegaram: number }[]
}
export interface FalaQuestionamento {
  lado: 'DE' | 'PARA'; agente: string; agenteNome: string; departamento: string; departamentoNome: string; texto: string
  metrica: string; nome: string; unidade: string; valor: number | null; amostra: number | null; pedido: number | null; folga: number | null
  acordo: string | null; naoFecha: boolean; em: string
}
export interface QuestionamentoCerebro {
  id: string; de: string; para: string; deNome: string; paraNome: string; agenteDe: string; agentePara: string
  estado: 'ABERTO' | 'ACORDO' | 'NAO_FECHA' | 'DECIDIDO'; falas: FalaQuestionamento[]
  acordoProposto: string | null; acordo: string | null; ondeNaoFecha: string | null
  contaMeta: { explicacao: string; fecha: boolean | null } | null; decididoPor: string | null; decisaoJoao: string | null
  vezDe: string | null; esperandoAceite: string | null; criadoEm: string; atualizadoEm: string
}
export interface QuestionamentosCerebro {
  resumo: { abertos: number; naoFecha: number; acordos: number; decididos: number }
  questionamentos: QuestionamentoCerebro[]
}
export interface ConhecimentoCerebro {
  total: number; aprovadas: number; aguardando: number
  operacao: { total: number; aprovadas: number; aguardando: number; areas: number }
  faltando: string[]; podeAprovar: boolean; grupos: GrupoConhecimentoCerebro[]
}

export interface MetodologiaCerebro {
  mes: string
  faltando: Array<{ item: string; com: string }>
  fichas: { total: number; porEstado: Record<string, number> }
  conferencia: { divergencias: number } | null
  inteligenciaRodou: boolean
  ordem: {
    respostas: Array<{ chave: string; pergunta: string; porque: string; motor: string | null; situacao: SituacaoGargalo; evidencia: string }>
    gargalo: { chave: string; pergunta: string; situacao: SituacaoGargalo; evidencia: string } | null
    primeiroProblema: { chave: string; pergunta: string; evidencia: string } | null
  }
  motores: Array<{
    chave: string; numero: string; nome: string; pergunta: string; metricaPrincipal: string; dono: string[]; agente: string
    metricas: Array<{ chave: string; nome: string; existe: boolean; definida: boolean; formula: string | null }>; medidas: number
    alertas: Array<{ chave: string; severidade: string; problema: string }>; faltaMedir: string[]
    ramificacao: { id: string; estado: string; enunciado: string } | null
  }>
  oportunidades: Array<{ principio: number; tipo: 'GARGALO' | 'TESTE' | 'FERRAMENTA' | 'APROVACAO' | 'CUIDADO'; motor: string | null; texto: string; prova: string }>
  ramificacoes: { total: number; aprovadas: number }
  comentado: PedidoPensamento | null
  pedido: PedidoPensamento | null
}
export interface PedidoPensamento {
  id: string; tipo: 'PERGUNTA' | 'LEITURA' | 'LACUNA'; pedido: string; situacao: 'ABERTA' | 'EM_ANDAMENTO' | 'RESPONDIDA' | 'EXPIRADA'; origem: string | null
  criadoEm: string; numerosDe: string; prazoEm: string; expiraEm: string; prazoTexto: string | null; atrasada: boolean
  resposta: string | null; respondidoPor: 'ULTRON' | 'CLAUDE' | null; respondidoEm: string | null; repetido?: boolean
}
export const filaPensamentoApi = {
  pensarPergunta: (id: string) => request<PedidoPensamento>(`/pro-labore/fila-pensamento/pergunte/${encodeURIComponent(id)}`, { method: 'POST', body: '{}' }),
  minhas: () => request<{ itens: PedidoPensamento[] }>('/pro-labore/fila-pensamento/minhas'),
}
export interface Nucleo02Cerebro {
  chaveGeral: 'LIGADA' | 'DESLIGADA'
  agentes: NucleoCerebro['agentes']
  candidatas: Array<{ enunciado: string; tipo: string }>
  pacotes: Array<{ id: string; versao: number; criterio: string; estado: string; itens: string[]; testes: { aprovado: boolean; motivos: string[]; tamanho: number } | null; historico: Array<{ estado: string; em: string; por: string; motivo: string }>; ativadoEm: string | null }>
  experimentos: Array<{ id: string; pacoteId: string; hipotese: string; inicio: string; fimPrevisto: string; estado: string; decisao: string | null; resultado: { antes: { dias: number; leads: number; porDia: number | null }; depois: { dias: number; leads: number; porDia: number | null }; variacaoPct: number | null; minimos: { dias: number; leads: number }; veredito: string } | null }>
}
export interface Nucleo04Cerebro {
  agentes: NucleoCerebro['agentes']
  diagnostico: { passos: Array<{ passo: number; texto: string | null; enviados: number; recuperou: number; taxa: number; leitura: 'FRACO' | 'FORTE' | 'NA_MEDIA' | 'POUCO_VOLUME' }>; total: number; recuperou: number; media: number; volumeMinimo: number }
  embasamento: Array<{ enunciado: string; tipo: string; fonte: string | null }>
  pacotes: Array<{ id: string; versao: number; criterio: string; estado: string; testes: { aprovado: boolean; motivos: string[] } | null; historico: Array<{ estado: string; em: string; por: string; motivo: string }>; ativadoEm: string | null }>
  experimentos: Array<{ id: string; pacoteId: string; hipotese: string; inicio: string; fimPrevisto: string; estado: string; decisao: string | null; resultado: { antes: { envios: number; recuperou: number; dias: number; taxa: number | null }; depois: { envios: number; recuperou: number; dias: number; taxa: number | null }; variacaoPp: number | null; minimos: { dias: number; envios: number }; veredito: string } | null }>
}
type AntesDepois05 = { antes: { geradas: number; fechadas: number; aproveitadas: number; dias: number; taxa: number | null }; depois: { geradas: number; fechadas: number; aproveitadas: number; dias: number; taxa: number | null }; variacaoPp: number | null; minimos: { dias: number; recomendacoes: number }; veredito: string }
export interface Nucleo05Cerebro {
  agentes: NucleoCerebro['agentes']
  qualidade: Array<{ chave: string; nome: string; geradas: number; aproveitadas: number; descartadas: number; naoPertinentes: number; reverter: number; aproveitamento: number | null; leitura: 'RUIDOSO' | 'VALIOSO' | 'NORMAL' | 'POUCO_VOLUME'; volumeMinimo: number | null; ajusteMensalPendente: boolean }>
  pacotes: Array<{ id: string; versao: number; criterio: string; estado: string; itens: Array<{ chave: string; nome: string; volumeAtual: number; volumeNovo: number; motivo: string }>; testes: { aprovado: boolean; motivos: string[]; foraDoLimite: number } | null; historico: Array<{ estado: string; em: string; por: string; motivo: string }>; ativadoEm: string | null }>
  experimentos: Array<{ id: string; pacoteId: string; hipotese: string; inicio: string; fimPrevisto: string; estado: string; decisao: string | null; resultado: AntesDepois05 | null }>
  efeitoAjustesMensais: Array<{ chave: string; nome: string; mes: string; de: unknown; para: unknown; aprovadoEm: string; resultado: AntesDepois05 }>
}
type MedicaoDecisao = { antes: number | null; depois: number | null; variacaoPct: number | null; dias: number; minimoDias: number; veredito: string; metrica: string; nome: string; unidade: string }
export interface Nucleo01Cerebro {
  agentes: NucleoCerebro['agentes']
  metricas: Array<{ chave: string; nome: string }>
  decisoes: Array<{ id: string; tipo: string; enunciado: string; aprovadoEm: string | null; acompanhada: boolean }>
  acompanhamentos: Array<{ id: string; enunciado: string; metrica: string; inicio: string; revisao: string; estado: string; decisao: string | null; vencida: boolean; resultado: MedicaoDecisao | null }>
  leituraExecutiva: { ligada: boolean; versao: number | null; itens: string[]; candidatas: string[]; testes: { aprovado: boolean; motivos: string[] } }
  chaveGeral: 'LIGADA' | 'DESLIGADA'
}
export const cerebroApi = {
  nucleo01: () => request<Nucleo01Cerebro>('/pro-labore/cerebro/nucleo01'),
  acompanharDecisao01: (id: string, dados: { metrica: string; diasRevisao: number }) => request<unknown>(`/pro-labore/cerebro/nucleo01/decisoes/${encodeURIComponent(id)}/acompanhar`, { method: 'POST', body: JSON.stringify(dados) }),
  reverDecisao01: (id: string, decisao: 'MANTER' | 'REVER', nota: string) => request<unknown>(`/pro-labore/cerebro/nucleo01/acompanhamentos/${encodeURIComponent(id)}/rever`, { method: 'POST', body: JSON.stringify({ decisao, nota }) }),
  ligarLeitura01: () => request<unknown>('/pro-labore/cerebro/nucleo01/leitura/ligar', { method: 'POST', body: '{}' }),
  desligarLeitura01: () => request<unknown>('/pro-labore/cerebro/nucleo01/leitura/desligar', { method: 'POST', body: '{}' }),
  nucleo05: () => request<Nucleo05Cerebro>('/pro-labore/cerebro/nucleo05'),
  gerarCalibragem05: () => request<{ id: string }>('/pro-labore/cerebro/nucleo05/calibragens', { method: 'POST', body: '{}' }),
  aplicarCalibragem05: (id: string, dias: number) => request<{ id: string }>(`/pro-labore/cerebro/nucleo05/calibragens/${encodeURIComponent(id)}/aplicar`, { method: 'POST', body: JSON.stringify({ dias }) }),
  concluir05: (id: string, decisao: 'MANTER' | 'REVERTER') => request<unknown>(`/pro-labore/cerebro/nucleo05/medicoes/${encodeURIComponent(id)}/concluir`, { method: 'POST', body: JSON.stringify({ decisao }) }),
  nucleo04: () => request<Nucleo04Cerebro>('/pro-labore/cerebro/nucleo04'),
  gerarProposta04: () => request<{ id: string }>('/pro-labore/cerebro/nucleo04/propostas', { method: 'POST', body: '{}' }),
  marcarAplicada04: (id: string, dados: { oQueMudou: string; dias: number }) => request<{ id: string }>(`/pro-labore/cerebro/nucleo04/propostas/${encodeURIComponent(id)}/aplicada`, { method: 'POST', body: JSON.stringify(dados) }),
  concluir04: (id: string, decisao: 'MANTER' | 'DESFAZER') => request<unknown>(`/pro-labore/cerebro/nucleo04/medicoes/${encodeURIComponent(id)}/concluir`, { method: 'POST', body: JSON.stringify({ decisao }) }),
  nucleo02: () => request<Nucleo02Cerebro>('/pro-labore/cerebro/nucleo02'),
  gerarPacote02: () => request<{ id: string }>('/pro-labore/cerebro/nucleo02/pacotes', { method: 'POST', body: '{}' }),
  iniciarExperimento02: (dados: { pacoteId: string; dias: number }) => request<{ id: string }>('/pro-labore/cerebro/nucleo02/experimentos', { method: 'POST', body: JSON.stringify(dados) }),
  concluirExperimento02: (id: string, decisao: 'DISTRIBUIR' | 'REVERTER') => request<unknown>(`/pro-labore/cerebro/nucleo02/experimentos/${encodeURIComponent(id)}/concluir`, { method: 'POST', body: JSON.stringify({ decisao }) }),
  reverterPacote02: () => request<unknown>('/pro-labore/cerebro/nucleo02/pacotes/reverter', { method: 'POST', body: '{}' }),
  pesquisa: () => request<PesquisaCerebro>('/pro-labore/cerebro/pesquisa'),
  metodologia: () => request<MetodologiaCerebro>('/pro-labore/cerebro/metodologia'),
  pensarMetodologia: () => request<PedidoPensamento>('/pro-labore/cerebro/metodologia/pensar', { method: 'POST', body: '{}' }),
  conhecimento: () => request<ConhecimentoCerebro>('/pro-labore/cerebro/conhecimento'),
  questionamentos: () => request<QuestionamentosCerebro>('/pro-labore/cerebro/questionamentos'),
  decidirQuestionamento: (id: string, decisao: string) => request<QuestionamentoCerebro>(`/pro-labore/cerebro/questionamentos/${id}/decidir`, { method: 'POST', body: JSON.stringify({ decisao }) }),
  metas: () => request<MetasCerebro>('/pro-labore/cerebro/metas'),
  rejeitarMeta: (id: string, motivo: string) => request<MetaCerebro>(`/pro-labore/cerebro/metas/${id}/rejeitar`, { method: 'POST', body: JSON.stringify({ motivo }) }),
  cadastrarBigMeta: (vendas: number) => request<MetaCerebro>('/pro-labore/cerebro/metas/big', { method: 'POST', body: JSON.stringify({ vendas }) }),
  cadastrarMicrometa: (dados: { paiId: string; tipo: 'RITMO_DIA' | 'PESSOA' | 'CONVERSAO'; alvo?: number; vendedorId?: string; etapa?: string }) => request<MetaCerebro>('/pro-labore/cerebro/metas/micro', { method: 'POST', body: JSON.stringify(dados) }),
  pessoasParaMetas: () => request<{ pessoas: { id: string; nome: string }[] }>('/pro-labore/cerebro/metas/pessoas'),
  autonomia: () => request<RelatorioAutonomia>('/pro-labore/cerebro/autonomia'),
  autonomiaLido: () => request<{ marcados: number }>('/pro-labore/cerebro/autonomia/lido', { method: 'POST' }),
  desempatar: (id: string, decisao: 'APROVAR' | 'REJEITAR', motivo?: string) => request<ConsensoAgentes>(`/pro-labore/cerebro/autonomia/${id}/desempatar`, { method: 'POST', body: JSON.stringify({ decisao, motivo }) }),
  reverterConsenso: (id: string, motivo: string, metrica?: string) => request<ConsensoAgentes>(`/pro-labore/cerebro/autonomia/${id}/reverter`, { method: 'POST', body: JSON.stringify({ motivo, ...(metrica ? { metrica } : {}) }) }),
  relatoriosUltron: () => request<RelatoriosUltron>('/pro-labore/cerebro/relatorios-ultron'),
  nervos: () => request<NervosCerebro>('/pro-labore/cerebro/nervos'),
  relatorioUltronLido: (id: string) => request<RelatorioUltron>(`/pro-labore/cerebro/relatorios-ultron/${id}/lido`, { method: 'POST' }),
  aprovarGrupo: (grupo: string) => request<{ grupo: string; aprovadas: number }>('/pro-labore/cerebro/conhecimento/aprovar-grupo', { method: 'POST', body: JSON.stringify({ grupo }) }),
  pesquisar: (chave: string) => request<AfirmacaoCerebro | { naFila: PedidoPensamento }>(`/pro-labore/cerebro/pesquisa/${encodeURIComponent(chave)}/pesquisar`, { method: 'POST', body: '{}' }),
  nucleo: () => request<NucleoCerebro>('/pro-labore/cerebro/nucleo'),
  gerarPacote: () => request<{ id: string }>('/pro-labore/cerebro/nucleo/pacotes', { method: 'POST', body: JSON.stringify({ criterio: 'SEM_BAIXO_DESEMPENHO' }) }),
  iniciarExperimento: (dados: { pacoteId: string; grupo: string[]; dias: number }) => request<{ id: string }>('/pro-labore/cerebro/nucleo/experimentos', { method: 'POST', body: JSON.stringify(dados) }),
  concluirExperimento: (id: string, decisao: 'DISTRIBUIR' | 'REVERTER') => request<{ resultado: ResultadoExperimento }>(`/pro-labore/cerebro/nucleo/experimentos/${encodeURIComponent(id)}/concluir`, { method: 'POST', body: JSON.stringify({ decisao }) }),
  reverterPacote: () => request<{ revertido: number; ativoAgora: number | null }>('/pro-labore/cerebro/nucleo/pacotes/reverter', { method: 'POST', body: '{}' }),
  episodios: () => request<EpisodiosCerebro>('/pro-labore/cerebro/episodios'),
  memoria: (f: { q?: string; tipo?: string; estado?: string; limite?: number } = {}) => {
    const p = new URLSearchParams()
    if (f.q) p.set('q', f.q); if (f.tipo) p.set('tipo', f.tipo); if (f.estado) p.set('estado', f.estado); if (f.limite) p.set('limite', String(f.limite))
    const qs = p.toString()
    return request<MemoriaCerebro>(`/pro-labore/cerebro/memoria${qs ? `?${qs}` : ''}`)
  },
  // Fase 3: ensinamentos do João (só o dono).
  ensinar: (dados: { texto: string; tipo: TipoEnsinoCerebro | 'CLASSIFICAR'; privado?: boolean }) =>
    request<ResultadoEnsino>('/pro-labore/cerebro/ensinamentos', { method: 'POST', body: JSON.stringify(dados) }),
  resolverEnsino: (id: string, dados: { tipo?: TipoEnsinoCerebro; acao?: 'MANTER_AMBAS' | 'SUBSTITUI' | 'DESCARTAR' }) =>
    request<{ afirmacao: AfirmacaoCerebro; avisos: string[] }>(`/pro-labore/cerebro/ensinamentos/${encodeURIComponent(id)}/resolver`, { method: 'POST', body: JSON.stringify(dados) }),
  decidir: (id: string, decisao: 'APROVAR' | 'REJEITAR', motivo?: string) =>
    request<AfirmacaoCerebro>(`/pro-labore/cerebro/memoria/${encodeURIComponent(id)}/decidir`, { method: 'POST', body: JSON.stringify({ decisao, motivo }) }),
}
