// OpenAPI da ponte ARIES <-> Muse pessoal.
// O conector personalizado de cada pessoa deve ser montado a partir daqui:
// dados do ARIES são GET; a Central Ultron também tem POST de confirmação e
// mensagens. Sem este contrato, um helper gerado só com GETs não consegue
// confirmar diretiva/Doutrina/mensagem.
import { ABAS_MUSE } from './musePessoalCatalogo'

export interface OperacaoPonte {
  metodo: 'GET' | 'POST'
  caminho: string
  resumo: string
  corpo?: Record<string, unknown>
  somenteDono?: boolean
}

const B = '/pro-labore/muse-pessoal'
const corpoAcao = {
  type: 'object', required: ['acao'], additionalProperties: false,
  properties: { acao: { type: 'string', enum: ['RECEBIDA', 'CONCLUIDA'] } },
}
const corpoMensagem = {
  type: 'object', required: ['assunto', 'mensagem', 'alvoTipo'], additionalProperties: false,
  properties: {
    assunto: { type: 'string', minLength: 3, maxLength: 140 },
    mensagem: { type: 'string', minLength: 3, maxLength: 4000 },
    prioridade: { type: 'string', enum: ['BAIXA', 'NORMAL', 'ALTA', 'URGENTE'] },
    alvoTipo: { type: 'string', enum: ['PESSOA', 'EQUIPE', 'TODOS'] },
    pessoaId: { type: ['string', 'null'] },
    emRespostaAId: { type: ['string', 'null'] },
  },
}

export const OPERACOES_CENTRAL_ULTRON: OperacaoPonte[] = [
  { metodo: 'GET', caminho: `${B}/diretivas/pendentes`, resumo: 'Consultar diretivas pendentes da própria pessoa (Doutrina v7: alvo de 1 minuto, 24h todos os dias, sem janela comercial; proximaConsultaEm = consulta + 1 minuto)' },
  { metodo: 'GET', caminho: `${B}/diretivas`, resumo: 'Ler detalhe das diretivas abertas da própria pessoa' },
  { metodo: 'POST', caminho: `${B}/diretivas/{id}/confirmar`, resumo: 'Confirmar recebimento ou conclusão da própria diretiva', corpo: corpoAcao },
  { metodo: 'POST', caminho: `${B}/diretivas`, resumo: 'Criar diretiva (somente chave do dono/Ultron)', somenteDono: true, corpo: {
    type: 'object', required: ['titulo', 'instrucao', 'alvoTipo'], additionalProperties: false,
    properties: {
      titulo: { type: 'string', minLength: 3, maxLength: 140 },
      instrucao: { type: 'string', minLength: 3, maxLength: 4000 },
      prioridade: { type: 'string', enum: ['BAIXA', 'NORMAL', 'ALTA', 'URGENTE'] },
      prazoEm: { type: ['string', 'null'], format: 'date-time' },
      alvoTipo: { type: 'string', enum: ['PESSOA', 'EQUIPE', 'TODOS'] },
      pessoaId: { type: ['string', 'null'] },
    },
  } },
  { metodo: 'GET', caminho: `${B}/doutrina`, resumo: 'Ler Doutrina ARIES vigente' },
  { metodo: 'POST', caminho: `${B}/doutrina/confirmar`, resumo: 'Confirmar versão da Doutrina lida', corpo: {
    type: 'object', required: ['versao'], additionalProperties: false,
    properties: { versao: { type: 'integer', minimum: 1 } },
  } },
  { metodo: 'GET', caminho: `${B}/mensagens`, resumo: 'Ler mensagens entre agentes da própria pessoa' },
  { metodo: 'POST', caminho: `${B}/mensagens`, resumo: 'Enviar mensagem ao agente de outra pessoa pela Central', corpo: corpoMensagem },
  { metodo: 'POST', caminho: `${B}/mensagens/{id}/confirmar`, resumo: 'Confirmar recebimento ou tratamento de mensagem', corpo: corpoAcao },
]

const operacoesLeitura = (): OperacaoPonte[] => {
  const vistos = new Set<string>()
  const ops: OperacaoPonte[] = []
  for (const aba of ABAS_MUSE) {
    for (const endpoint of aba.endpoints) {
      if (endpoint.startsWith('POST ')) continue
      const caminho = endpoint.replace(':id', '{id}')
      if (vistos.has(caminho)) continue
      vistos.add(caminho)
      ops.push({ metodo: 'GET', caminho, resumo: `Ler ${aba.rotulo}` })
    }
  }
  for (const caminho of [`${B}/openapi.json`, `${B}/resumo`]) {
    if (!vistos.has(caminho)) ops.push({ metodo: 'GET', caminho, resumo: caminho.endsWith('openapi.json') ? 'Ler contrato OpenAPI da ponte' : 'Ler resumo de todas as abas acessíveis' })
  }
  return ops
}

export const operacoesPonteMuse = (): OperacaoPonte[] => [...operacoesLeitura(), ...OPERACOES_CENTRAL_ULTRON]

const parametros = (caminho: string) => [
  ...(caminho.includes('{id}') ? [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] : []),
  { name: 'periodo', in: 'query', required: false, schema: { type: 'string', enum: ['hoje', 'ontem', '7d', '30d', '90d', 'mes', 'mes_anterior'] } },
  { name: 'pessoaId', in: 'query', required: false, schema: { type: 'string' } },
  { name: 'limite', in: 'query', required: false, schema: { type: 'integer', minimum: 1, maximum: 100 } },
  { name: 'cursor', in: 'query', required: false, schema: { type: 'string' } },
  { name: 'q', in: 'query', required: false, schema: { type: 'string' } },
]

export function openApiPonteMuse() {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const op of operacoesPonteMuse()) {
    paths[op.caminho] ??= {}
    paths[op.caminho][op.metodo.toLowerCase()] = {
      operationId: `${op.metodo.toLowerCase()}_${op.caminho.replace(/[^a-zA-Z0-9]+/g, '_')}`,
      summary: op.resumo,
      security: [{ chavePessoal: [] }],
      parameters: parametros(op.caminho),
      ...(op.corpo ? { requestBody: { required: true, content: { 'application/json': { schema: op.corpo } } } } : {}),
      responses: {
        '200': { description: 'OK', content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } } },
        '201': { description: 'Criado', content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } } },
        '401': { description: 'Chave pessoal inválida, expirada ou revogada' },
        '403': { description: 'Fora do papel/escopo da chave' },
      },
      ...(op.somenteDono ? { 'x-somente-dono': true } : {}),
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'ARIES — ponte Muse pessoal / Central Ultron',
      version: '7.0.0',
      description: 'Dados do ARIES são leitura (GET) conforme papel da pessoa e P1. A Central Ultron também exige POST para confirmar diretiva, Doutrina e mensagem, e para enviar mensagem entre agentes. Um conector somente GET está incompleto e deve ser atualizado/recriado a partir deste OpenAPI. Doutrina ARIES v7: consulta automática das diretivas pendentes ao iniciar conversa, antes de qualquer resposta e por tarefa recorrente com alvo de 1 minuto, 24h todos os dias, sem janela comercial; se a plataforma não permitir 1 minuto, menor intervalo possível e declarar a cadência real, sem prometer loop contínuo ocioso.',
    },
    servers: [{ url: 'https://api.ariessalessystems.app' }],
    security: [{ chavePessoal: [] }],
    components: {
      securitySchemes: {
        chavePessoal: { type: 'http', scheme: 'bearer', description: 'Chave pessoal gerada em Pergunte ao ARIES → Conectar meu Muse pessoal. Enviar como Authorization: Bearer <chave>.' },
      },
    },
    paths,
  }
}
