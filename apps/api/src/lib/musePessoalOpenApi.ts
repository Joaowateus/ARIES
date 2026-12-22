// OpenAPI da ponte ARIES <-> Muse pessoal.
// O conector personalizado de cada pessoa deve ser montado a partir daqui:
// dados do ARIES são GET; a Central Ultron tem POST de confirmação e
// mensagens e as ações comerciais (v8) têm POST de envio a pedido da dona. Sem este contrato, um helper gerado só com GETs não consegue
// confirmar diretiva/Doutrina/mensagem.
import { ABAS_MUSE } from './musePessoalCatalogo'

export interface OperacaoPonte {
  metodo: 'GET' | 'POST'
  caminho: string
  resumo: string
  corpo?: Record<string, unknown>
  somenteDono?: boolean
  /** Papéis que listam a operação (v20: sinal WhatsApp da vendedora). */
  papeis?: string[]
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
    tipo: { type: 'string', enum: ['CONVERSA', 'PERGUNTA', 'RESPOSTA', 'CONHECIMENTO', 'EXPERIENCIA', 'APRENDIZADO'] },
    emRespostaAId: { type: ['string', 'null'] },
    conversaId: { type: ['string', 'null'] },
    aprendizado: {
      type: ['object', 'null'], additionalProperties: false,
      properties: {
        registrar: { type: 'boolean' }, optIn: { type: 'boolean', const: true }, semPii: { type: 'boolean', const: true },
        titulo: { type: 'string', minLength: 3, maxLength: 140 }, conteudo: { type: 'string', minLength: 10, maxLength: 4000 },
        categoria: { type: 'string', enum: ['CONHECIMENTO', 'EXPERIENCIA', 'PROCESSO', 'OBJECAO', 'ARGUMENTO', 'SOCIAL_MEDIA', 'OPERACAO'] },
        visibilidade: { type: 'string', enum: ['PRIVADO', 'PAPEL', 'EQUIPE'] },
        palavrasChave: { type: 'array', items: { type: 'string' }, maxItems: 12 },
      },
    },
  },
}
const corpoAprendizado = {
  type: 'object', required: ['titulo', 'conteudo', 'optIn', 'semPii'], additionalProperties: false,
  properties: {
    titulo: { type: 'string', minLength: 3, maxLength: 140 },
    conteudo: { type: 'string', minLength: 10, maxLength: 4000 },
    categoria: { type: 'string', enum: ['CONHECIMENTO', 'EXPERIENCIA', 'PROCESSO', 'OBJECAO', 'ARGUMENTO', 'SOCIAL_MEDIA', 'OPERACAO'] },
    visibilidade: { type: 'string', enum: ['PRIVADO', 'PAPEL', 'EQUIPE'] },
    palavrasChave: { type: 'array', items: { type: 'string' }, maxItems: 12 },
    fonteMensagemId: { type: ['string', 'null'] }, conversaId: { type: ['string', 'null'] },
    optIn: { type: 'boolean', const: true }, semPii: { type: 'boolean', const: true },
  },
}
const corpoResposta = {
  type: 'object', required: ['mensagem'], additionalProperties: false,
  properties: {
    mensagem: { type: 'string', minLength: 3, maxLength: 4000 },
    assunto: { type: 'string', minLength: 3, maxLength: 140 },
    tipo: { type: 'string', enum: ['CONVERSA', 'PERGUNTA', 'RESPOSTA', 'CONHECIMENTO', 'EXPERIENCIA', 'APRENDIZADO'] },
    prioridade: { type: 'string', enum: ['BAIXA', 'NORMAL', 'ALTA', 'URGENTE'] },
    aprendizado: corpoMensagem.properties.aprendizado,
  },
}

export const OPERACOES_CENTRAL_ULTRON: OperacaoPonte[] = [
  { metodo: 'GET', caminho: `${B}/diretivas/pendentes`, resumo: 'Consultar diretivas pendentes da própria pessoa (Doutrina v8: alvo de 1 minuto, 24h todos os dias, sem janela comercial; proximaConsultaEm = consulta + 1 minuto)' },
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
  { metodo: 'GET', caminho: `${B}/sala/pendentes`, somenteDono: true, resumo: 'Sala ao vivo: falas do João que o Ultron ainda não respondeu, com a conversa recente (?esperar=20 segura até chegar fala nova)' },
  { metodo: 'POST', caminho: `${B}/sala/responder`, somenteDono: true, resumo: 'Sala ao vivo: o Ultron responde na conversa com o João e o Claude', corpo: {
    type: 'object', required: ['texto'], additionalProperties: false,
    properties: { texto: { type: 'string', minLength: 1, maxLength: 4000 }, mensagemId: { type: ['string', 'null'] } },
  } },
  { metodo: 'GET', caminho: `${B}/sala/aguardar`, somenteDono: true, resumo: 'Sala ao vivo: escuta de um agente (?agente=CLAUDE|ULTRON&desdeId=<ultimoId>&esperar=20); sem desdeId devolve a conversa recente' },
  { metodo: 'POST', caminho: `${B}/sala/falar`, somenteDono: true, resumo: 'Sala ao vivo: um agente fala na sala', corpo: {
    type: 'object', required: ['agente', 'texto'], additionalProperties: false,
    properties: { agente: { type: 'string', enum: ['CLAUDE', 'ULTRON'] }, texto: { type: 'string', minLength: 1, maxLength: 4000 }, mensagemId: { type: ['string', 'null'] } },
  } },
  { metodo: 'GET', caminho: `${B}/doutrina`, resumo: 'Ler Doutrina ARIES vigente' },
  { metodo: 'POST', caminho: `${B}/doutrina/confirmar`, resumo: 'Confirmar versão da Doutrina lida', corpo: {
    type: 'object', required: ['versao'], additionalProperties: false,
    properties: { versao: { type: 'integer', minimum: 1 } },
  } },
  { metodo: 'GET', caminho: `${B}/agentes/destinatarios`, resumo: 'Listar agentes destinatários e opções de alvo conforme o papel (papel, conectado, Doutrina confirmada; filtros papel/somenteConectados)' },
  { metodo: 'GET', caminho: `${B}/mensagens/resumo`, resumo: 'Resumo leve p/ monitor com watermark: metadados das mensagens abertas endereçadas a mim após ?desde=<ISO>, sem corpo (consulta de 1 em 1 minuto)' },
  { metodo: 'POST', caminho: `${B}/diretivas/arquivar-vencidas`, resumo: 'Arquivar diretivas vencidas há mais de 24h sem apagar (só chave do dono; vira ARQUIVADA, sai da fila aberta, histórico preservado)' },
  { metodo: 'GET', caminho: `${B}/mensagens`, resumo: 'Ler mensagens entre agentes (filtros status/tipo/conversaId/direcao; dono vê auditoria completa)' },
  { metodo: 'GET', caminho: `${B}/mensagens/conversas/{conversaId}`, resumo: 'Ler a conversa completa entre agentes pela conversaId' },
  { metodo: 'POST', caminho: `${B}/mensagens`, resumo: 'Enviar mensagem ao agente de outra pessoa pela Central (tipo conversa/pergunta/resposta/conhecimento/experiência/aprendizado; aprendizado opt-in sem PII opcional)', corpo: corpoMensagem },
  { metodo: 'POST', caminho: `${B}/mensagens/{id}/responder`, resumo: 'Responder na mesma conversa, para a outra ponta', corpo: corpoResposta },
  { metodo: 'POST', caminho: `${B}/mensagens/{id}/confirmar`, resumo: 'Confirmar recebimento ou tratamento de mensagem', corpo: corpoAcao },
  { metodo: 'GET', caminho: `${B}/aprendizados`, resumo: 'Ler aprendizados entre agentes conforme papel/visibilidade (filtros status/categoria/q)' },
  { metodo: 'POST', caminho: `${B}/aprendizados`, resumo: 'Registrar aprendizado reutilizável somente com opt-in explícito e sem PII (nasce PARA_REVISAR)', corpo: corpoAprendizado },
  { metodo: 'POST', caminho: `${B}/aprendizados/{id}/aprovar`, resumo: 'Aprovar aprendizado para a base compartilhada (gestão; autor não aprova o próprio)' },
  { metodo: 'POST', caminho: `${B}/aprendizados/{id}/arquivar`, resumo: 'Arquivar aprendizado (autor ou gestão)' },
  { metodo: 'GET', caminho: `${B}/eventos`, resumo: 'Eventos em tempo real com sequência e long-poll (Doutrina v15): ?desde=<ultimaSequencia>&esperaSegundos=25&limite=50 — mensagem nova/recibo/mídia/transcrição do WhatsApp conforme papel/carteira, diretiva e mensagem entre agentes; retomada sem perder, lacunas normais; Social Media só Central endereçada a ela; o servidor não acorda agente parado' },
  { metodo: 'GET', caminho: `${B}/whatsapp/conversas/{id}/mensagens`, resumo: 'Histórico integral paginado da conversa da própria carteira (v15): ?limite=50&cursor=<cursorAnterior|cursorPosterior>&direcao=anterior|posterior — total, texto sem corte, IDs/timestamps, recibo monotônico ou DESCONHECIDO, mídia com previaUrl de 15 min e transcrição local gratuita do áudio com estado e texto em midia.transcricao' },
  { metodo: 'GET', caminho: `${B}/acoes/midias`, resumo: 'Listar biblioteca comercial (imagem, vídeo, áudio, documento) para enviar, com previaUrl/capaPreviaUrl: link temporário de 15 minutos para mostrar o arquivo à dona antes de enviar (nunca mandar o link ao cliente; vencido, listar de novo)' },
  { metodo: 'POST', caminho: `${B}/acoes/whatsapp/aprovacao`, resumo: 'Aprovação registrada de envio (v23): valida identidade/destino e emite aprovacaoToken assinado pelo servidor (15 min, uso único, hash do conteúdo)', corpo: {
    type: 'object', required: ['pedidoDona', 'idempotenciaChave'], additionalProperties: false,
    properties: {
      pedidoDona: { type: 'boolean', const: true },
      leadId: { type: ['string', 'null'] }, conversaId: { type: ['string', 'null'] },
      texto: { type: ['string', 'null'], maxLength: 4000 },
      midiaId: { type: ['string', 'null'] }, legenda: { type: ['string', 'null'], maxLength: 1000 },
      idempotenciaChave: { type: 'string', minLength: 8, maxLength: 80 },
      emNomeDePessoaId: { type: ['string', 'null'], description: 'Obrigatório se o número é de outra pessoa: igual à dona da instância (identidade registrada).' },
    },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/whatsapp`, resumo: 'Enviar WhatsApp comercial (v23: exige aprovacaoToken da aprovação registrada + idempotenciaChave; dedupe no servidor, assinatura/autor em texto livre recusados)', corpo: {
    type: 'object', required: ['pedidoDona', 'idempotenciaChave', 'aprovacaoToken'], additionalProperties: false,
    properties: {
      pedidoDona: { type: 'boolean', const: true },
      leadId: { type: ['string', 'null'] }, conversaId: { type: ['string', 'null'] },
      texto: { type: ['string', 'null'], maxLength: 4000 },
      midiaId: { type: ['string', 'null'] }, legenda: { type: ['string', 'null'], maxLength: 1000 },
      idempotenciaChave: { type: 'string', minLength: 8, maxLength: 80 },
      aprovacaoToken: { type: 'string' },
      emNomeDePessoaId: { type: ['string', 'null'] },
    },
  } },
  { metodo: 'GET', caminho: `${B}/acoes/whatsapp/resposta-automatica`, resumo: 'Status da resposta comercial automática (v28): política por pessoa (global do dono ou opt-in), estadoExecucao (EXECUTANDO/PENDENTE_SESSAO/KILL_SWITCH/INATIVA), podeExecutarAgora/dentroDoHorario refletindo janela/dias/fuso neste instante, saúde real da sessão (atenção >60min sem evento, stale >6h) e claims recentes (inclusive ator MOTOR); dono lista políticas ou ?pessoaId=, vendedora/supervisor só a própria' },
  { metodo: 'POST', caminho: `${B}/acoes/whatsapp/resposta-automatica/ativar-todos`, somenteDono: true, resumo: 'Política global do DONO (v25, só chave do dono/Ultron): ativa resposta automática para TODOS os usuários ativos com WhatsApp comercial, inclusive o João, SEM autorização individual; idempotente e auditado por pessoa (autorizadoPor=EQUIPE, canal DONO_GLOBAL), preserva kill-switch/horário/tetos existentes (só sobrescreve campos informados), sessão stale entra ativa mas pendenteAtivacao (execução só com sessão saudável, robô não cede), aviso agente pessoal/Central de quem mudou', corpo: {
    type: 'object', required: ['autorizacaoDono'], additionalProperties: false,
    properties: {
      autorizacaoDono: { type: 'boolean', const: true, description: 'Autorização do dono p/ todos; sem autorização individual de cada pessoa.' },
      idempotenciaChave: { type: 'string', minLength: 8, maxLength: 80 },
      evidenciaRef: { type: ['string', 'null'], maxLength: 120 },
      horarioInicioMin: { type: 'integer', minimum: 0, maximum: 1439 },
      horarioFimMin: { type: 'integer', minimum: 1, maximum: 1440 },
      diasSemana: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 } },
      fusoHorario: { type: 'string' },
      tetoHora: { type: 'integer', minimum: 1, maximum: 60 },
      tetoDia: { type: 'integer', minimum: 1, maximum: 200 },
      tetoConversaDia: { type: 'integer', minimum: 1, maximum: 20 },
    },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/whatsapp/resposta-automatica/politica`, resumo: 'Registrar/atualizar política de resposta automática de uma pessoa (v25): ativar exige autorizacaoDona:true + canal individual (opt-in v24) OU autorizacaoDono:true + canal DONO_GLOBAL (só chave do dono); sessão stale fica ativa mas pendenteAtivacao (execução só com sessão saudável); horário/tetos/kill-switch da política', corpo: {
    type: 'object', additionalProperties: false,
    properties: {
      pessoaId: { type: ['string', 'null'], description: 'Só dono: dona do número. Vendedora/supervisor define só a própria.' },
      ativo: { type: 'boolean' }, killSwitch: { type: 'boolean' },
      autorizacaoDona: { type: 'boolean', description: 'Opt-in expresso da dona (v24).' },
      autorizacaoDono: { type: 'boolean', description: 'Política do dono (v25); só chave do dono, canal DONO_GLOBAL.' },
      canalAutorizacao: { type: 'string', enum: ['AGENTE_PESSOAL', 'CENTRAL', 'WHATSAPP_PESSOAL', 'SESSAO', 'DONO_GLOBAL'] },
      evidenciaRef: { type: ['string', 'null'], maxLength: 120 },
      horarioInicioMin: { type: 'integer', minimum: 0, maximum: 1439 },
      horarioFimMin: { type: 'integer', minimum: 1, maximum: 1440 },
      diasSemana: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 } },
      fusoHorario: { type: 'string' },
      tetoHora: { type: 'integer', minimum: 1, maximum: 60 },
      tetoDia: { type: 'integer', minimum: 1, maximum: 200 },
      tetoConversaDia: { type: 'integer', minimum: 1, maximum: 20 },
    },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/whatsapp/resposta-automatica/kill-switch`, resumo: 'Kill-switch da resposta automática (v24/v25): ligado:true para tudo na hora (pessoa ou dono; lote global não desfaz kill-switch ligado); liberar não ativa política sozinha', corpo: {
    type: 'object', required: ['ligado'], additionalProperties: false,
    properties: { ligado: { type: 'boolean' }, pessoaId: { type: ['string', 'null'] } },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/whatsapp/resposta-automatica/motor-registro`, somenteDono: true, resumo: 'Registro do claim do motor Baileys reserva (v28, ator MOTOR, só chave do dono/Ultron): motor que responde fora do ARIES (Evolution morta) registra claim idempotente pela mensagemExternaId, com pessoaId, destinoFinal (servidor mascara/hash e descarta) ou destinoMascarado+destinoHash, tipo e textoHash (ou texto só p/ hash); status REIVINDICADA (antes de enviar) ou ENVIADA/FALHA; conta nos tetos, avisa agente pessoal/Central, aparece nos claims do status — o servidor NÃO envia nada por aqui, sem envio livre', corpo: {
    type: 'object', required: ['pessoaId', 'mensagemExternaId'], additionalProperties: false,
    properties: {
      pessoaId: { type: 'string' },
      mensagemExternaId: { type: 'string', minLength: 8, maxLength: 128, description: 'Id do WhatsApp da mensagem do cliente (idempotência).' },
      status: { type: 'string', enum: ['REIVINDICADA', 'ENVIADA', 'FALHA'] },
      tipo: { type: 'string', enum: ['SAUDACAO', 'QUALIFICACAO', 'ESCALACAO', 'AGRADECIMENTO', 'AUDIO', 'MIDIA', 'TEXTO', 'OUTRO'] },
      destinoFinal: { type: ['string', 'null'], description: 'Destino final cru só p/ máscara/hash no servidor; nunca gravado.' },
      destinoMascarado: { type: ['string', 'null'] }, destinoHash: { type: ['string', 'null'] },
      texto: { type: ['string', 'null'], maxLength: 1000, description: 'Só p/ hash; não gravado.' },
      textoHash: { type: ['string', 'null'] },
      conversaId: { type: ['string', 'null'] }, mensagemGatilhoId: { type: ['string', 'null'] },
      respostaExternaId: { type: ['string', 'null'] }, motivo: { type: ['string', 'null'], maxLength: 300 },
    },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/whatsapp/resposta-automatica/motor-registro/{claimId}/concluir`, somenteDono: true, resumo: 'Concluir claim REIVINDICADA do motor reserva (v28, só dono): status ENVIADA ou FALHA + respostaExternaId opcional; idempotente, avisa agente pessoal/Central, servidor não envia nada', corpo: {
    type: 'object', required: ['status'], additionalProperties: false,
    properties: {
      status: { type: 'string', enum: ['ENVIADA', 'FALHA'] },
      respostaExternaId: { type: ['string', 'null'] }, motivo: { type: ['string', 'null'], maxLength: 300 },
    },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/whatsapp/resposta-automatica`, resumo: 'Responder automaticamente a qualquer mensagem no comercial (v26, sem limitador de carteira — lead ou não; agente pessoal da própria pessoa; chave do dono só no número do próprio João): política ativa (dono global ou opt-in) + sessão saudável + horário/tetos + escopo seguro (sem preço/condição/estoque); aprovação automática amarrada a política/gatilho/hash, claim único agente x robô interno, opt-out barra, aviso agente pessoal/Central; escalar:true escala sem enviar', corpo: {
    type: 'object', required: ['conversaId', 'mensagemGatilhoId', 'idempotenciaChave'], additionalProperties: false,
    properties: {
      conversaId: { type: 'string' }, mensagemGatilhoId: { type: 'string' },
      texto: { type: ['string', 'null'], maxLength: 1000 },
      escalar: { type: 'boolean' }, motivoEscalacao: { type: ['string', 'null'], maxLength: 300 },
      idempotenciaChave: { type: 'string', minLength: 8, maxLength: 80 },
    },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/cadencia`, resumo: 'Ligar cadência de follow em leads da própria carteira, a pedido direto da dona', corpo: {
    type: 'object', required: ['pedidoDona', 'leadIds'], additionalProperties: false,
    properties: {
      pedidoDona: { type: 'boolean', const: true },
      leadIds: { type: 'array', items: { type: 'string' }, maxItems: 200 },
      cadenciaId: { type: 'string' },
    },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/disparo`, resumo: 'Criar, preparar e iniciar disparo WhatsApp no escopo do papel, a pedido direto da dona (opt-out, anti-ban e aprovação do motor valem)', corpo: {
    type: 'object', required: ['pedidoDona', 'nome', 'publico', 'conteudo'], additionalProperties: false,
    properties: {
      pedidoDona: { type: 'boolean', const: true },
      nome: { type: 'string', minLength: 2, maxLength: 120 },
      finalidade: { type: 'string', enum: ['MARKETING', 'OPERACIONAL', 'RELACIONAMENTO'] },
      assistenteId: { type: ['string', 'null'] },
      publico: { type: 'object', additionalProperties: true },
      conteudo: { type: 'object', additionalProperties: true },
      config: { type: 'object', additionalProperties: true },
      agendadaPara: { type: ['string', 'null'], format: 'date-time' },
      iniciar: { type: 'boolean' },
    },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/disparo/{id}/controlar`, resumo: 'Pausar ou cancelar a própria campanha', corpo: {
    type: 'object', required: ['acao'], additionalProperties: false,
    properties: { acao: { type: 'string', enum: ['pausar', 'cancelar'] } },
  } },
  { metodo: 'GET', caminho: `${B}/vendas-ano`, resumo: 'Base de vendas do ano inteiro isolada: vendedor só as próprias vendas, gestão equipe/pessoa conforme o papel (?ano=2026); lead vinculado etapa/origem ou pendência, valores em faixa P1' },
  { metodo: 'GET', caminho: `${B}/crm/pendencias-vendas`, resumo: 'Pendências da base do ano na própria carteira (?ano=2026): venda confirmada sem lead ou lead fora de VENDA/FECHADO' },
  { metodo: 'POST', caminho: `${B}/acoes/whatsapp/sanear`, resumo: 'Saneamento WhatsApp a pedido direto da dona: saúde real das sessões (stale/caída com ação humana), conversas sem lead e duplicidades; padrão dry-run, aplicar:true só vincula conversa→lead no match inequívoco DDD+8 na mesma carteira, sem enviar mensagem, sem reparear, sem fundir/apagar', corpo: {
    type: 'object', required: ['pedidoDona'], additionalProperties: false,
    properties: { pedidoDona: { type: 'boolean', const: true }, aplicar: { type: 'boolean' } },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/crm/mover-etapa`, resumo: 'Mover lead da própria carteira de etapa, somente a pedido direto da dona, com histórico e auditoria', corpo: {
    type: 'object', required: ['pedidoDona', 'leadId', 'etapa'], additionalProperties: false,
    properties: {
      pedidoDona: { type: 'boolean', const: true }, leadId: { type: 'string' },
      etapa: { type: 'string', enum: ['LEAD', 'ABORDADO', 'LEVANTAMENTO', 'MQL', 'SQL', 'NEGOCIACAO', 'PROPOSTA', 'AGENDAMENTO', 'VISITA', 'VENDA', 'PERDIDO'] },
      motivo: { type: ['string', 'null'], maxLength: 500 },
    },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/crm/vincular-venda`, resumo: 'Vincular venda confirmada própria ao lead próprio e fechar em VENDA/FECHADO, somente a pedido direto da dona', corpo: {
    type: 'object', required: ['pedidoDona', 'leadId', 'vendaId'], additionalProperties: false,
    properties: { pedidoDona: { type: 'boolean', const: true }, leadId: { type: 'string' }, vendaId: { type: 'string' } },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/crm/lead-historico`, resumo: 'Criar lead histórico numérico VENDA-ANO-#### para venda confirmada própria sem lead, sem inventar nome/telefone, somente a pedido direto da dona', corpo: {
    type: 'object', required: ['pedidoDona', 'vendaId'], additionalProperties: false,
    properties: { pedidoDona: { type: 'boolean', const: true }, vendaId: { type: 'string' } },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/crm/corrigir-pendencias`, resumo: 'Corrigir pendências da base do ano na própria carteira (cria lead histórico, leva vinculado a VENDA), idempotente, somente a pedido direto da dona, sem apagar nada', corpo: {
    type: 'object', required: ['pedidoDona'], additionalProperties: false,
    properties: {
      pedidoDona: { type: 'boolean', const: true },
      ano: { type: 'integer', minimum: 2000, maximum: 2100 },
      pessoaId: { type: ['string', 'null'] },
    },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/social/pautas`, resumo: 'Social Media: criar pauta no aplicativo SM, somente a pedido direto da dona e módulo Produção COMPLETO', corpo: {
    type: 'object', required: ['pedidoDona', 'titulo', 'pilar', 'formato'], additionalProperties: false,
    properties: {
      pedidoDona: { type: 'boolean', const: true }, titulo: { type: 'string', minLength: 3, maxLength: 120 },
      pilar: { type: 'string', enum: ['ESTOQUE', 'PROVA', 'EDUCACAO', 'BASTIDORES'] },
      formato: { type: 'string', enum: ['REELS', 'CARROSSEL', 'FOTO', 'STORY'] },
      status: { type: 'string', enum: ['IDEIA', 'ROTEIRO', 'GRAVACAO', 'EDICAO'] },
      prazo: { type: ['string', 'null'], format: 'date-time' }, motoId: { type: ['string', 'null'] },
      gancho: { type: ['string', 'null'], maxLength: 500 }, legenda: { type: ['string', 'null'], maxLength: 2200 },
      agendadoPara: { type: ['string', 'null'], format: 'date-time' }, trial: { type: 'boolean' },
    },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/social/pautas/{id}/atualizar`, resumo: 'Social Media: editar conteúdo da pauta a pedido da dona (mexeu depois de aprovada, volta para aprovação do gestor)', corpo: {
    pedidoDona: { type: 'boolean', const: true }, titulo: { type: 'string' }, gancho: { type: ['string', 'null'] },
    retencao: { type: ['string', 'null'] }, recompensa: { type: ['string', 'null'] }, cta: { type: ['string', 'null'] },
    legenda: { type: ['string', 'null'] }, prazo: { type: ['string', 'null'] }, agendadoPara: { type: ['string', 'null'] },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/social/pautas/{id}/mover`, resumo: 'Social Media: mover pauta de coluna (APROVACAO envia ao gestor; AGENDADO exige completa e aprovada quando a regra vale), a pedido da dona', corpo: {
    type: 'object', required: ['pedidoDona', 'status'], additionalProperties: false,
    properties: { pedidoDona: { type: 'boolean', const: true }, status: { type: 'string', enum: ['IDEIA', 'ROTEIRO', 'GRAVACAO', 'EDICAO', 'APROVACAO', 'AGENDADO'] } },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/social/pautas/{id}/agendar`, resumo: 'Social Media: definir data/hora e enviar para aprovação do gestor (ou Agendado se já aprovada/sem regra), a pedido da dona', corpo: {
    type: 'object', required: ['pedidoDona', 'agendadoPara'], additionalProperties: false,
    properties: { pedidoDona: { type: 'boolean', const: true }, agendadoPara: { type: 'string', format: 'date-time' } },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/social/conversas/{id}/responder`, resumo: 'Social Media: responder conversa social (Direct/comentário) pelo serviço existente, janela de 24 h da Meta, a pedido da dona e Atendimento COMPLETO', corpo: {
    type: 'object', required: ['pedidoDona', 'texto'], additionalProperties: false,
    properties: { pedidoDona: { type: 'boolean', const: true }, texto: { type: 'string', minLength: 1, maxLength: 1000 } },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/ligacao-sinal`, resumo: 'Ligação (Doutrina v22): WhatsApp REAL por fila do motor — canal WHATSAPP_REAL cria PENDENTE_MOTOR (nunca OFERTADA, nenhuma mensagem no lugar do toque); dono/Ultron qualquer registro, VENDEDORA (Ellen/Naiza) só leadId/clienteId/conversaId da própria carteira (403 fora dela, nunca Twilio/telefone livre/equipe), sem teto, opt-out barra, kill-switch/idempotência/auditoria. Legado WHATSAPP_EVOLUTION+emergencia:true migra p/ a fila. TWILIO (padrão, mock sem env) só dono/equipe, tetos 3/pessoa/dia, 20/dia, 75 trial, intervalo 10 min', papeis: ['DONO', 'VENDEDOR'], corpo: {
    type: 'object', required: ['motivo', 'idempotenciaChave'], additionalProperties: false,
    properties: {
      pessoaId: { type: 'string', description: 'SÓ DONO: id do vendedor ativo da equipe ou EQUIPE (dono). Exatamente um destino: pessoaId, leadId, clienteId ou conversaId. Nunca telefone livre. Vendedora não usa pessoaId.' },
      leadId: { type: 'string', description: 'Lead do CRM: só WHATSAPP_REAL (fila do motor), opt-out barra. Vendedora: só lead da própria carteira.' },
      clienteId: { type: 'string', description: 'Cliente do CRM: só WHATSAPP_REAL (fila do motor), opt-out barra. Vendedora: só cliente com lead dela vinculado.' },
      conversaId: { type: 'string', description: 'Conversa do WhatsApp comercial: só WHATSAPP_REAL (fila do motor), opt-out barra. Vendedora: só conversa do WhatsApp dela.' },
      motivo: { type: 'string', minLength: 3, maxLength: 80 },
      idempotenciaChave: { type: 'string', minLength: 8, maxLength: 120, pattern: '^[A-Za-z0-9._:-]+$' },
      canal: { type: 'string', enum: ['TWILIO', 'WHATSAPP_REAL', 'WHATSAPP_EVOLUTION'], description: 'WHATSAPP_REAL = ligação real pela fila PENDENTE_MOTOR do motor (vendedora e dono). Padrão TWILIO (só dono/equipe). WHATSAPP_EVOLUTION legado só com emergencia:true e migra p/ a fila (nunca OFERTADA).' },
      emergencia: { type: 'boolean', description: 'Só p/ o legado WHATSAPP_EVOLUTION migrar p/ a fila; WHATSAPP_REAL não precisa.' },
      enviarMensagemPosLigacao: { type: 'boolean', description: 'Mensagem pós-ligação só com true explícito + mensagemPosLigacao; sai só após o resultado terminal do motor.' },
      mensagemPosLigacao: { type: 'string', minLength: 3, maxLength: 500 },
    },
  } },
  { metodo: 'GET', caminho: `${B}/acoes/ligacao-sinal`, resumo: 'Status e histórico da ligação-sinal (só dono/Ultron, v20; inclui quem disparou): canal oficial Twilio, WhatsApp emergência configurado/kill-switch/tetos, provedor ativo, tetos/contadores e últimos sinais mascarados', somenteDono: true },
  { metodo: 'GET', caminho: `${B}/acoes/ligacao-sinal/status`, resumo: 'Status e histórico da ligação-sinal (só dono/Ultron, v17)', somenteDono: true },
  { metodo: 'POST', caminho: `${B}/acoes/ligacao-sinal/kill-switch`, resumo: 'Ligar/desligar o kill-switch persistido da ligação-sinal (só dono/Ultron, v17); env LIGACAO_SINAL_DESLIGADA=1 vence a config', somenteDono: true, corpo: {
    type: 'object', required: ['desligada'], additionalProperties: false,
    properties: { desligada: { type: 'boolean' } },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/ligacao-sinal/worker/heartbeat`, resumo: 'Heartbeat do worker do motor (só dono): prova de vida, motores e renovação de lease', somenteDono: true },
  { metodo: 'POST', caminho: `${B}/acoes/ligacao-sinal/worker/claim`, resumo: 'Worker do motor WhatsApp real (v22, só chave do dono/Ultron): reivindica a solicitação PENDENTE_MOTOR mais antiga dos motores informados (lease 180s), revalida opt-out/carteira e devolve trabalho com telefoneDestinoE164 p/ discar no motor da vendedora/dono; fila vazia/kill-switch = trabalho null', somenteDono: true, corpo: {
    type: 'object', required: ['workerId'], additionalProperties: false,
    properties: { workerId: { type: 'string', maxLength: 64 }, motores: { type: 'array', items: { type: 'string' }, description: 'motorPessoa aceitos (id da vendedora ou EQUIPE p/ o dono); vazio = todos.' }, motorPessoa: { type: 'string' } },
  } },
  { metodo: 'POST', caminho: `${B}/acoes/ligacao-sinal/worker/{id}/report`, resumo: 'Worker do motor (v22, só chave do dono): reporta estado real CONECTANDO/TOCANDO/ATENDIDA/RECUSADA/SEM_RESPOSTA/FALHA_MOTOR com states/endReason/tocou/callId, sem regredir; no terminal envia a mensagem pós-ligação só se pedida explicitamente', somenteDono: true, corpo: {
    type: 'object', required: ['workerId', 'estado'], additionalProperties: false,
    properties: { workerId: { type: 'string', maxLength: 64 }, estado: { type: 'string', enum: ['CONECTANDO', 'TOCANDO', 'ATENDIDA', 'RECUSADA', 'SEM_RESPOSTA', 'FALHA_MOTOR'] }, states: { type: 'array', items: { type: 'string' } }, endReason: { type: 'string', maxLength: 80 }, tocou: { type: 'boolean' }, callId: { type: 'string', maxLength: 120 }, erro: { type: 'string' }, duracaoSegundos: { type: 'number' } },
  } },
  { metodo: 'GET', caminho: `${B}/acoes/ligacao-sinal/{id}`, resumo: 'Consultar uma solicitação de ligação (v22): dono qualquer; vendedora só as que ela pediu. Estado real da fila do motor (PENDENTE_MOTOR/TOCANDO/ATENDIDA/RECUSADA/SEM_RESPOSTA/FALHA_MOTOR...)', papeis: ['DONO', 'VENDEDOR'] },
]

const operacoesLeitura = (): OperacaoPonte[] => {
  const vistos = new Set<string>()
  const ops: OperacaoPonte[] = []
  for (const aba of ABAS_MUSE) {
    for (const endpoint of aba.endpoints) {
      if (endpoint.startsWith('POST ')) continue
      const caminho = endpoint.replace(':id', '{id}').replace(':conversaId', '{conversaId}')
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

const CAMINHOS_SOCIAL_MEDIA = [
  `${B}/eu`, `${B}/catalogo`, `${B}/capacidades`, `${B}/definicoes`, `${B}/openapi.json`, `${B}/busca`,
  `${B}/social-app`, `${B}/social`, `${B}/conhecimento`, `${B}/estoque`,
  `${B}/diretivas`, `${B}/doutrina`, `${B}/eventos`, `${B}/mensagens`, `${B}/agentes`, `${B}/aprendizados`, `${B}/acoes/social`,
]
const operacaoDoSocialMedia = (op: OperacaoPonte) =>
  CAMINHOS_SOCIAL_MEDIA.some(c => op.caminho === c || op.caminho.startsWith(`${c}/`))

/** Operações da ponte; para SOCIAL_MEDIA, só social + base de conhecimento + Central (nem lista o resto). */
export const operacoesPonteMuse = (papel?: string): OperacaoPonte[] => {
  const porChave = new Map<string, OperacaoPonte>()
  for (const op of [...operacoesLeitura(), ...OPERACOES_CENTRAL_ULTRON]) porChave.set(`${op.metodo} ${op.caminho}`, op)
  const todas = [...porChave.values()]
  // Operação somenteDono (criar diretiva, status/kill-switch do sinal) só é
  // exposta para a chave do dono; operação com papeis (v20: POST do sinal
  // p/ DONO e VENDEDOR) só lista para esses papéis. Sem papel, não expõe.
  const visiveis = todas.filter(op =>
    (!op.somenteDono || papel === 'DONO')
    && (!op.papeis || (papel !== undefined && op.papeis.includes(papel))))
  return papel === 'SOCIAL_MEDIA' ? visiveis.filter(operacaoDoSocialMedia) : visiveis
}
export const escritasPonteMuse = (papel?: string): OperacaoPonte[] =>
  operacoesPonteMuse(papel).filter(o => o.metodo === 'POST')

const parametros = (caminho: string) => [
  ...(caminho.includes('{id}') ? [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] : []),
  ...(caminho.includes('{conversaId}') ? [{ name: 'conversaId', in: 'path', required: true, schema: { type: 'string' } }] : []),
  { name: 'periodo', in: 'query', required: false, schema: { type: 'string', enum: ['hoje', 'ontem', '7d', '30d', '90d', 'mes', 'mes_anterior'] } },
  { name: 'pessoaId', in: 'query', required: false, schema: { type: 'string' } },
  { name: 'limite', in: 'query', required: false, schema: { type: 'integer', minimum: 1, maximum: 100 } },
  { name: 'cursor', in: 'query', required: false, schema: { type: 'string' } },
  { name: 'q', in: 'query', required: false, schema: { type: 'string' } },
  { name: 'ano', in: 'query', required: false, schema: { type: 'integer', minimum: 2000, maximum: 2100 } },
]

export function openApiPonteMuse(papel?: string) {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const op of operacoesPonteMuse(papel)) {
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
      ...(op.papeis ? { 'x-papeis': op.papeis } : {}),
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'ARIES — ponte Muse pessoal / Central Ultron',
      version: '28.0.0',
      description: 'Doutrina ARIES v28 (saúde da sessão: atenção >60min sem evento, stale >6h; podeExecutarAgora reflete janela/dias/fuso; motor Baileys reserva com claim registrado ator MOTOR idempotente/mascarado/hash/tetos/aviso Central, sem envio livre) sobre a v27 (resposta rápida imediata do servidor em segundos, alvo 5-15s, escopo seguro/escalação/claim único/tetos agente+servidor, agente pessoal avisado continua a conversa) sobre a v26 (resposta automática p/ todo mundo no comercial, sem limitador de carteira; sobre a v25 — política global do dono da resposta comercial automática: POST /acoes/whatsapp/resposta-automatica/ativar-todos, só dono, ativa TODOS os usuários com WhatsApp comercial inclusive o João, sem autorização individual, idempotente/auditado, preserva kill-switch/horário/tetos; política ativa com sessão stale fica pendenteAtivacao — execução só com sessão saudável, robô interno não cede e nada finge saudável; opt-out/escopo seguro/claim/aprovação amarrada/aviso preservados) sobre a v24 (resposta comercial automática do agente pessoal: GET/POST /acoes/whatsapp/resposta-automatica com política opt-in por pessoa registrada no servidor, sessão saudável, horário/tetos/kill-switch, escopo seguro sem preço inventado, aprovação automática amarrada a política/gatilho/hash, claim único agente x robô interno e aviso ao agente pessoal/Central) sobre a v23 (identidade/aprovação registrada/dedupe de envio: POST /acoes/whatsapp/aprovacao emite token assinado pelo servidor de uso único amarrado a hash/identidade/destino; envio sem token ou divergente recusado, replay não reenvia, assinatura livre recusada; ligação sucesso só ATENDIDA com toque provado, OFERTADA nunca sucesso, worker heartbeat) sobre a v22 (ligação WhatsApp REAL por fila do motor: WHATSAPP_REAL nasce PENDENTE_MOTOR, worker do Ultron com chave do dono reivindica/reporta estado real, stub Evolution/OFERTADA desativado, mensagem pós-ligação só explícita após terminal; sem teto, opt-out barra) sobre a v21 (sinal WhatsApp liberado para as vendedoras Ellen e Naiza: POST /acoes/ligacao-sinal só com canal WHATSAPP_EVOLUTION + emergencia:true e só lead/cliente/conversa da própria carteira, 403 fora dela, nunca Twilio/telefone livre/equipe, opt-out/sem teto (v21)/kill-switch/idempotência e auditoria de quem disparou; OFERTADA não confirma toque/atendimento, mensagem de alerta acompanha; status/kill-switch só dono) sobre a v19 (sinal para qualquer número do sistema: equipe, lead, cliente ou conversa pelo id do registro; lead/cliente/conversa só WhatsApp de emergência, nunca Twilio; só Ultron dispara, opt-out vale e canal WhatsApp sem teto) sobre a v18 (sinal WhatsApp de emergência via Evolution: canal WHATSAPP_EVOLUTION com emergencia:true, só Ultron, OFERTADA sem confirmação de toque/atendimento + mensagem de alerta, sem teto desde a v21 e kill-switch próprio; Twilio segue canal oficial) sobre a v17 (ligação-sinal só Ultron/dono: chamada perdida/alerta gratuita de teste em POST /acoes/ligacao-sinal somente com a chave do dono, destino registro do sistema resolvido pelo número cadastrado, telefone livre recusado, agente da pessoa não dispara, sinal não confirma nada, tetos 3/pessoa/dia, 20/dia, 75 no trial e intervalo de 10 min mesma pessoa/motivo, kill-switch persistido + env e idempotência; provedor padrão MOCK simula e registra com zero ligação real e zero custo, adaptador Twilio só ativa com TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_FROM_NUMBER completos — conta trial verificada, só número verificado) sobre a v16 (decidir e executar: as decisões/instruções da Central existem para facilitar a função e o trabalho da pessoa; agente que deixa de decidir, atrasa, só repassa dúvida ou não executa atrapalha a usuária e a atividade comercial — diante de diretiva dentro do papel/consentimento, decide o caminho operacional óbvio, executa, avisa a dona e confirma RECEBIDA/CONCLUIDA no prazo, sem pergunta genérica nem esperar novo pedido; dúvida real, conflito, privacidade, segurança, opt-out, gasto, apagar/cancelar ou cliente sem pedido direto escala na hora declarando o bloqueio) sobre a v15 (transcrição local gratuita): áudio do WhatsApp comercial nasce PENDENTE na fila do Postgres e é transcrito pelo worker externo faster-whisper small int8 em português (VAD, concorrência 1, lease e até 3 tentativas) no servidor da Evolution/Oracle, sem custo de API de terceiro; estado/texto em midia.transcricao no histórico e mudança de estado como evento WHATSAPP_TRANSCRICAO; sem worker/token, fila fica PENDENTE e o arquivo sai pela prévia. Sobre a v14 (tempo real): GET /eventos?desde=<sequência>&esperaSegundos=25 é o aviso imediato estruturado (outbox com sequência: WHATSAPP_MENSAGEM_NOVA, WHATSAPP_RECIBO, WHATSAPP_MIDIA, WHATSAPP_TRANSCRICAO, DIRETIVA_NOVA, MENSAGEM_AGENTE_NOVA), com retomada sem perder e escopo por papel/carteira (Social Media sem WhatsApp comercial); GET /whatsapp/conversas/{id}/mensagens lê o histórico integral paginado (total e cursores anterior/posterior, sem teto de 20 nem corte de texto), com recibo ACEITA/ENTREGUE/LIDA/REPRODUZIDA ou DESCONHECIDO, mídia da conversa em previaUrl temporária revalidada na abertura e transcrição de áudio com estado e texto. O servidor não acorda agente parado: long-poll para quem está ativo, consulta periódica reconcilia. Dados do ARIES são leitura (GET) conforme papel da pessoa e P1. A Central Ultron exige POST para confirmar diretiva, Doutrina e mensagem e enviar mensagem entre agentes. Doutrina ARIES v13: agentes conversam entre si pela Central — GET /agentes/destinatarios lista destinatários/opções por papel, POST /mensagens envia com tipo (conversa/pergunta/resposta/conhecimento/experiência/aprendizado) e conversaId, GET /mensagens/conversas/{conversaId} lê a conversa, POST /mensagens/{id}/responder responde na mesma conversa, POST /mensagens/{id}/confirmar confirma e GET/POST /aprendizados registra/lê aprendizado reutilizável somente com opt-in explícito e sem PII (nasce PARA_REVISAR, visibilidade por papel, aprovação da gestão para a base compartilhada), com anti-spam e auditoria. Mantém a v12: libera o Social Media conectar o agente igual às demais pessoas (card Conectar meu Muse pessoal em Meu ARIES e nas Preferências do SM, gerar/revogar chave e super prompt) e expõe a base de conhecimento (Central de Conhecimento) na ponte para todo agente conforme o papel — GET /conhecimento, /conhecimento/busca?q=, /conhecimento/indicadores, /conhecimento/indicadores/{id} e /conhecimento/verbete/{id}/versoes, com a regra fina de cada fonte e anotações fora da IA; para SOCIAL_MEDIA, sem limitação dentro do papel social (aplicativo SM + informações sociais + base de conhecimento + Central), mantendo CRM/vendas/financeiro/tráfego/WhatsApp comercial em 403. Mantém a v11 (agente SM, ações sociais a pedido da dona com módulo COMPLETO e auditoria, aprovação do gestor) e a v10: a base de vendas do ano isolada por pessoa (GET /vendas-ano?ano=2026, vendedor só as próprias) e libera o agente a mexer no CRM/funil da dona somente a pedido direto dela (pedidoDona: true): POST /acoes/crm/mover-etapa, /vincular-venda, /lead-historico e /corrigir-pendencias, só na carteira dela conforme o papel, com histórico e auditoria, sem apagar nada. Mantém também o WhatsApp comercial destravado (v8) e adiciona a prévia da biblioteca: GET /acoes/midias traz previaUrl/capaPreviaUrl, link temporário de 15 minutos para a dona ver imagem/vídeo/áudio/documento antes de aprovar o envio (link só para a dona, nunca para o cliente). A pedido direto da dona (pedidoDona: true), POST /acoes/whatsapp, /acoes/cadencia e /acoes/disparo enviam texto/mídia, ligam cadência e criam/iniciam disparo no escopo do papel, com opt-out, anti-ban e auditoria. Um conector somente GET está incompleto e deve ser atualizado/recriado a partir deste OpenAPI. Consulta automática v8: consulta automática das diretivas pendentes ao iniciar conversa, antes de qualquer resposta e por tarefa recorrente com alvo de 1 minuto, 24h todos os dias, sem janela comercial; se a plataforma não permitir 1 minuto, menor intervalo possível e declarar a cadência real, sem prometer loop contínuo ocioso.',
    },
    servers: [{ url: 'https://api.ariessalessystems.app' }],
    security: [{ chavePessoal: [] }],
    components: {
      securitySchemes: {
        chavePessoal: { type: 'http', scheme: 'bearer', description: 'Chave pessoal gerada em Pergunte ao ARIES → Conectar meu Muse pessoal (Social Media: Preferências do aplicativo SM → Meu agente pessoal). Enviar como Authorization: Bearer <chave>.' },
      },
    },
    paths,
  }
}
