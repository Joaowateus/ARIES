import { z } from 'zod'

// Origem→venda: venda nova nasce ligada a um cliente. Ou é um lead que já
// está no CRM (a origem dele — campanha/post/canal — segue para a venda),
// ou é cliente novo de balcão/indicação/retorno, criado já fechado no ato.
// A única exceção é a importação histórica, e só o dono pode usá-la.
export const ORIGENS_CLIENTE_NOVO = ['LOJA_FISICA', 'INDICACAO', 'RETORNO_ESPONTANEO'] as const
export type OrigemClienteNovo = (typeof ORIGENS_CLIENTE_NOVO)[number]

export const clienteNovoSchema = z.object({
  nomeCliente: z.string().trim().min(2, 'Nome do cliente obrigatório'),
  telefone: z.string().trim().optional(),
  origemLista: z.enum(ORIGENS_CLIENTE_NOVO),
})

export interface ClienteDaVenda {
  leadId?: string
  clienteNovo?: z.infer<typeof clienteNovoSchema>
  importacaoHistorica?: boolean
}

export type ValidacaoClienteVenda =
  | { ok: true; modo: 'LEAD' | 'NOVO' | 'HISTORICA' }
  | { ok: false; status: number; erro: string }

export function validarClienteDaVenda(dados: ClienteDaVenda, papel: string): ValidacaoClienteVenda {
  if (dados.importacaoHistorica) {
    if (papel !== 'DONO') return { ok: false, status: 403, erro: 'Importação histórica sem cliente é só do dono.' }
    if (dados.leadId || dados.clienteNovo) return { ok: false, status: 400, erro: 'Importação histórica não leva cliente; para venda com cliente, lance a venda normal.' }
    return { ok: true, modo: 'HISTORICA' }
  }
  if (dados.leadId && dados.clienteNovo) {
    return { ok: false, status: 400, erro: 'Escolha um cliente só: lead do CRM ou cliente novo.' }
  }
  if (!dados.leadId && !dados.clienteNovo) {
    return { ok: false, status: 400, erro: 'Informe o cliente da venda: selecione um lead do CRM ou cadastre o cliente novo (balcão, indicação ou retorno).' }
  }
  return { ok: true, modo: dados.leadId ? 'LEAD' : 'NOVO' }
}

// Lead do cliente novo: nasce fechado, com a origem declarada no ato, para
// a venda nunca ficar sem origem. Criado na mesma transação da venda.
export function dadosLeadClienteNovo(args: {
  usuarioId: string
  vendedorId?: string | null
  clienteNovo: z.infer<typeof clienteNovoSchema>
  valorVenda: number
  vendaId: string
  agora: Date
}) {
  return {
    usuarioId: args.usuarioId,
    vendedorId: args.vendedorId ?? null,
    nomeCliente: args.clienteNovo.nomeCliente.trim(),
    telefone: args.clienteNovo.telefone?.trim() || null,
    valorNegociacao: args.valorVenda,
    estagio: 'FECHADO',
    fechadoEm: args.agora,
    vendaId: args.vendaId,
    origemTipo: 'LISTA',
    origemLista: args.clienteNovo.origemLista,
    origemConfiabilidade: 'CONFIRMADO',
  }
}
