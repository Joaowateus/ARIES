# Central Ultron — hierarquia e diretivas (17/12/2026)

O **Ultron é o centro/principal na relação com o sistema**. Ele envia
diretivas pela Central, o sistema entrega a cada pessoa (tela + Muse
pessoal dela pela ponte) e o agente da pessoa obedece. A conversa pessoal
com o próprio agente continua livre; **informação do sistema** o agente
busca primeiro no ARIES/Ultron, nunca de memória solta.

Ordem de precedência (também em `GET /pro-labore/muse-pessoal/catalogo`,
`/eu`, `/briefing` e `/diretivas`, campo `hierarquia`):

1. Diretiva da Central Ultron (pendente/recebida, por prioridade e prazo)
2. Informação do sistema lida na ponte Muse pessoal (conforme o papel)
3. Conversa pessoal e memória do próprio agente

## Tela

Aba **Central Ultron** (`/pro-labore/central-ultron`, grupo Inteligência):

- Dono e supervisor criam diretiva (título, instrução, prioridade
  BAIXA/NORMAL/ALTA/URGENTE, prazo opcional, alvo PESSOA/EQUIPE/TODOS).
  EQUIPE = equipe ativa; TODOS = equipe ativa + dono; PESSOA = uma pessoa
  (`EQUIPE` como pessoa = o dono).
- Dono cancela qualquer diretiva da loja; supervisor cancela só as dele;
  vendedor/SDR só vê as suas e confirma recebimento/conclusão das suas.
- Status por destinatário: `PENDENTE → RECEBIDA → CONCLUIDA`, ou
  `CANCELADA`. `VENCIDA` é derivada (pendente/recebida com prazo passado),
  nunca gravada.
- Nesta etapa **não sai WhatsApp para a equipe**: entrega = tela + agente
  lendo a ponte.

API de sessão (JWT do sistema): `GET /pro-labore/central-ultron`,
`POST /pro-labore/central-ultron/diretivas`,
`POST /pro-labore/central-ultron/diretivas/:id/cancelar`,
`POST /pro-labore/central-ultron/diretivas/:id/confirmar` `{"acao":"RECEBIDA"|"CONCLUIDA"}`.

## Ponte Muse pessoal (chave `ar_muse_...`)

- `GET /pro-labore/muse-pessoal/diretivas` — abertas da pessoa da chave
  (vencidas incluídas, ordenadas vencida/urgente primeiro).
  `?status=todas` inclui concluídas/canceladas; `?limite=1..100`;
  dono/supervisor podem pedir `?pessoaId=<id|EQUIPE>` ou ver a equipe.
  Vendedor/SDR só a própria linha (pedir outra pessoa = 403).
  Resposta mascarada P1 e com a `hierarquia`.
- `POST /pro-labore/muse-pessoal/diretivas/:id/confirmar`
  `{"acao":"RECEBIDA"|"CONCLUIDA"}` — só a própria linha; ninguém confirma
  pelo outro. Auditoria sem PII (`diretivas/confirmar`).
- `POST /pro-labore/muse-pessoal/diretivas` — **só a chave do dono**
  (pessoa `EQUIPE`): é o caminho do Ultron inserir a diretiva quando o
  João pede no chat, sem expor segredo novo. Corpo igual ao da tela
  (`titulo`, `instrucao`, `prioridade`, `prazoEm` ISO ou null, `alvoTipo`,
  `pessoaId`). Auditoria sem PII (`diretivas/criar`).
- O `GET /briefing` traz `diretivas: {abertas, vencidas, endpoint}` para o
  agente ver a diretiva antes do resto do dia.

Exemplo: João pede “avisa a agente da vendedora que amanhã ela faz tal
coisa” → Ultron cria com a chave do dono (`alvoTipo:"PESSOA"`,
`pessoaId:<id dela>`, prazo amanhã) → sistema registra → o Muse dela lê
`/diretivas`, avisa ela, confirma `RECEBIDA` e, ao cumprir, `CONCLUIDA` →
João acompanha na Central.

## Banco (Supabase/Postgres) — registro direto, se precisar

Migration aditiva `20270103120000_central_ultron_diretivas`. Tabelas:

- `pro_labore_ultron_diretivas`: `id` (cuid/texto), `usuarioId` (loja),
  `titulo`, `instrucao`, `prioridade`, `prazoEm` (timestamp, pode ser
  null), `alvoTipo`, `criadoPorPessoa` (`EQUIPE`=dono ou vendedorId),
  `criadoPorPapel`, `origem` (`CENTRAL`|`ULTRON`), `canceladaEm`,
  `criadoEm`, `atualizadoEm`.
- `pro_labore_ultron_diretiva_destinatarios`: `id`, `diretivaId` (FK,
  cascade), `usuarioId`, `pessoa` (vendedorId ou `EQUIPE`), `status`,
  `recebidaEm`, `concluidaEm`, `canceladaEm`, `criadoEm`, `atualizadoEm`;
  único por (`diretivaId`, `pessoa`).

Registro direto no Supabase é caminho de emergência/documentação: prefira
a tela ou a chave do dono, que validam alvo/pessoa ativa e deixam
auditoria. Nunca grave chave/segredo nessas tabelas.

## Rollback

Reverter o merge do PR. A migration é aditiva: as duas tabelas podem ficar
sem uso (nenhuma tabela existente foi alterada) e as chaves pessoais
continuam válidas no código anterior.

## Livro de regras corporativas e Doutrina ARIES

Precedência: **João > Ultron/Central > diretivas do sistema > agente
pessoal > conversa livre**. Regras: obediência corporativa a João/Ultron;
informação do sistema primeiro na Central/ponte; proibido inventar número;
conflito escala para João/Ultron; privacidade/isolamento por papel (P1);
agente conversa com agente só pelo canal mediado/auditado da Central; sem
WhatsApp para pessoas sem aprovação; liberdade pessoal fora do corporativo
preservada; confirmação honesta.

A **Doutrina ARIES** é a camada versionada que doutrina os agentes com
regras, diretrizes e informações corporativas do ecossistema vivo:

- Vigente em `doutrina` no catálogo, `/eu`, briefing, diretivas, mensagens
  e `GET /pro-labore/muse-pessoal/doutrina` (base v1 do código até o dono
  publicar outra).
- **Leitura obrigatória antes de responder sobre o sistema.** O agente
  confirma a versão lida: `POST /pro-labore/muse-pessoal/doutrina/confirmar`
  `{"versao": <vigente>}` (só a própria pessoa; versão antiga = 409
  desatualizado).
- Dono publica nova versão na aba Central Ultron
  (`POST /pro-labore/central-ultron/doutrina`, só dono; versão = maior + 1).
- Gestão vê na Central quem confirmou e quem está **desatualizado**
  (sinalizado por agente). Tabelas:
  `pro_labore_ultron_doutrina_versoes` e
  `pro_labore_ultron_doutrina_confirmacoes`.

## Mensagens agente ↔ agente

Canal mediado pela Central, auditado e por papel — agentes ligados ao
sistema conversam entre si sem canal escondido e sem WhatsApp para pessoas:

- `POST /pro-labore/muse-pessoal/mensagens` — vendedor/SDR envia ao agente
  de uma pessoa (`pessoaId`, ou `EQUIPE` = agente do dono/Ultron);
  supervisor/dono também `EQUIPE`/`TODOS`. Corpo: `assunto`, `mensagem`,
  `prioridade`, `alvoTipo`, `pessoaId`, `emRespostaAId` opcional.
- `GET /pro-labore/muse-pessoal/mensagens` — recebidas/enviadas da pessoa
  (`?status=todas` inclui concluídas); dono lê a auditoria completa.
- `POST /pro-labore/muse-pessoal/mensagens/:id/confirmar`
  `{"acao":"RECEBIDA"|"CONCLUIDA"}` — só o destinatário.
- Na tela, a Central mostra o canal (dono = auditoria completa; demais =
  as suas) e permite enviar/confirmar. Tabela:
  `pro_labore_ultron_mensagens_agentes` (um envio para equipe/todos gera
  uma linha por destinatário, mesmo `grupoId`). Auditoria sem PII em
  `pro_labore_muse_pessoal_auditoria` (`mensagens/enviar|confirmar`,
  `doutrina/confirmar`).

## Consulta automática das diretivas (Doutrina ARIES v2, 17/12/2026)

O agente pessoal **não espera a pessoa pedir**. Regra da Doutrina v2
(`CONSULTA_AUTOMATICA_DIRETIVAS` em `lib/centralUltron.ts`, exposta em
`hierarquia`, `livroRegras` v2, `doutrina.consultaAutomatica`, catálogo e
painel da Central):

- **Gatilhos:** ao iniciar qualquer conversa, antes de responder qualquer
  coisa sobre o sistema e a cada **15 minutos em horário comercial**
  (seg–sáb, 8h–18h, America/Belem) por **tarefa agendada no Muse pessoal**
  da pessoa.
- **Endpoint leve:** `GET /pro-labore/muse-pessoal/diretivas/pendentes` —
  só a própria linha da chave, sem instrução longa: resumo
  (abertas/pendentes/recebidas/vencidas/urgentes), itens mínimos com
  `confirmarEm`, versão da Doutrina + desatualizado, `proximaConsultaEm` e
  a ação esperada. Detalhe continua em `GET …/diretivas`.
- **Instrução pronta para copiar:** card na Central Ultron e no Pergunte
  (Conectar meu Muse pessoal) com o texto que a pessoa cola uma única vez
  no agente dela para ele criar a cadência e cumprir/confirmar.
- **Alerta de vencidas ao dono/gestão:** `GET /pro-labore/central-ultron`
  traz `alertaVencidas` (pessoa, título, prioridade, prazo) e
  `resumo.vencidasEquipe`; a tela mostra o alerta no topo. Vendedor não vê
  alerta dos outros.
- Sem WhatsApp direto para a equipe: quem avisa a pessoa é o agente dela,
  pelo canal pessoal dela. Rollback: reverter o merge (sem migration;
  Doutrina volta à v1 e agentes reconfirmam).

## Consulta automática v3 — alvo de 5 segundos + super prompt (17/12/2026)

Supera a cadência de 15 minutos da v2. **Doutrina ARIES v3** (base do
código; agentes em v2 ficam desatualizados até reler/confirmar):

- **Alvo de 5 segundos** enquanto o agente está **ativo/em conversa**;
  consulta obrigatória **ao iniciar qualquer conversa** e **antes de
  qualquer resposta** (não só sobre o sistema).
- **Limite honesto:** agente Muse não roda loop contínuo de 5s ocioso.
  Fora de atividade vale a **tarefa recorrente no menor intervalo que a
  plataforma Muse permitir em horário comercial** (seg–sáb, 8h–18h,
  America/Belem), e o agente declara a cadência real que criou.
- **Endpoint:** `GET /pro-labore/muse-pessoal/diretivas/pendentes` traz
  `proximaConsultaSegundos: 5` e `proximaConsultaEm` = consulta + 5s
  (`proximaConsultaDiretivas` em `lib/centralUltron.ts`); detalhe em
  `GET …/diretivas`; confirmar `RECEBIDA`/`CONCLUIDA` em
  `POST …/diretivas/:id/confirmar`; Doutrina em `GET …/doutrina` +
  `POST …/doutrina/confirmar`.
- **Super prompt permanente** (`SUPER_PROMPT_AGENTE_ARIES`, exposto em
  `consultaAutomatica.instrucaoPronta`/`superPrompt`, card copiável na
  Central Ultron e no Pergunte/Conectar meu Muse): a pessoa cola uma
  única vez no agente dela; ele salva na memória permanente, cria a
  tarefa recorrente mínima possível, consulta na hora, confirma a
  Doutrina e reporta a cadência real. Inclui hierarquia
  João > Ultron/Central > diretivas > agente > conversa livre, nunca
  inventar/P1, agente↔agente só pela Central, sem WhatsApp para pessoas
  sem aprovação e liberdade pessoal fora do corporativo.
- Sem migration e sem WhatsApp para a equipe. Rollback: reverter o merge
  (Doutrina volta à v2 e agentes reconfirmam).

## Doutrina v4 — ecossistema vivo em evolução (17/12/2026)

João pediu deixar explícito no super prompt que o ecossistema está sempre
sendo atualizado. A **Doutrina ARIES v4** (base) e o livro de regras v4
adicionam a seção "Ecossistema vivo em evolução — atualização contínua"
ao super prompt copiável (Central Ultron e Pergunte): João e o Ultron
atualizam continuamente Doutrina, regras, diretrizes, playbooks,
indicadores e informações do sistema; o agente busca sempre a versão e
o dado atuais antes de responder sobre o sistema, nunca opera com
memória velha, confirma a nova versão, adapta o comportamento e avisa
a pessoa das mudanças relevantes. Quem confirmou a v3 fica desatualizado
até reler e confirmar a v4. Rollback: reverter o merge (volta à v3).


## Doutrina v5 — consentimento e conector completo (17/12/2026)

- A pessoa usuária instrui o próprio agente a seguir a Central no trabalho; cumprir diretiva é cumprir a instrução permanente dela, sem conflito de lealdade. Privacidade/conversa pessoal preservadas; conflito escala.
- Contrato da ponte: `GET /pro-labore/muse-pessoal/openapi.json` (chave pessoal). Dados são GET; Central exige POST confirmar diretiva/Doutrina/mensagem e enviar mensagem entre agentes. Conector somente GET está incompleto e deve ser atualizado/recriado pelo OpenAPI.
- Catálogo/eu/resumo declaram `somenteLeitura:false`, `dadosSomenteLeitura:true`, `escritasPermitidas` e `operacoes`.
- Briefing declara `dataReferencia`, `hoje`, `atual`, `estado` e aviso quando desatualizado; briefing antigo nunca é apresentado como de hoje.

## Doutrina v6 — cadência alvo de 1 minuto (17/12/2026)

- João pediu reduzir a cadência dos agentes: a tarefa recorrente de consulta das diretivas passa a ter **alvo de 1 minuto em horário comercial** (seg–sáb, 8h–18h, America/Belem), mantendo consulta ao iniciar conversa e antes de qualquer resposta.
- Se a plataforma Muse não permitir 1 minuto, o agente usa o **menor intervalo possível e declara a cadência real** criada; nunca promete cadência que não criou.
- Doutrina base, livro de regras, super prompt (Central Ultron e Pergunte), catálogo e OpenAPI sobem para a v6; quem confirmou a v5 fica desatualizado até reler e confirmar a v6. `proximaConsultaSegundos` passa a 60.
- Rollback: reverter o merge (volta à v5).

## Doutrina v7 — cadência de 1 minuto 24h, sem janela comercial (17/12/2026)

- João pediu tirar o limite 8h–18h: a tarefa recorrente de consulta das diretivas mantém **alvo de 1 minuto, agora 24h todos os dias, sem janela comercial** (supera a janela seg–sáb 8h–18h da v6), mantendo consulta ao iniciar conversa e antes de qualquer resposta.
- Se a plataforma Muse não permitir 1 minuto, o agente usa o **menor intervalo possível e declara a cadência real** criada; nunca promete loop contínuo ocioso nem cadência que não criou.
- Doutrina base, livro de regras, super prompt (Central Ultron e Pergunte), catálogo e OpenAPI (`7.0.0`) sobem para a v7; quem confirmou a v6 fica desatualizado até reler e confirmar a v7. `proximaConsultaSegundos` continua 60 e `consultaAutomatica.janelaConsulta` substitui `horarioComercial`.
- Sem migration e sem WhatsApp para a equipe. Rollback: reverter o merge (volta à v6, janela seg–sáb 8h–18h).


## Doutrina v8 — WhatsApp comercial destravado a pedido da dona (18/12/2026)

- Decisão do João: tirar as limitações dos agentes pessoais. A pedido direto
  da dona na conversa (`pedidoDona: true`), o agente envia WhatsApp comercial
  (texto, imagem, vídeo, áudio, documento da biblioteca) para lead/conversa da
  carteira dela, liga cadência e cria/prepara/inicia disparo.
- Endpoints novos na ponte: `GET /pro-labore/muse-pessoal/acoes/midias`,
  `POST /acoes/whatsapp`, `POST /acoes/cadencia`, `POST /acoes/disparo` e
  `POST /acoes/disparo/:id/controlar`. Reutilizam assistente/Evolution,
  cadência do CRM e motor do Disparo (opt-out, autorização, janela, limites
  anti-ban e aprovação da loja continuam valendo no motor).
- Escopo: módulo EDITAR do papel atual + carteira da própria pessoa (gestão:
  loja). Telefone solto não entra; destino vem do CRM/conversa. Opt-out
  REVOGADO/BLOQUEADO e `PEDIU_PARAR` barram o envio individual; teto de
  90 envios individuais/hora por pessoa. Toda ação grava auditoria da ponte.
- Diretiva/mensagem da Central sozinha não é pedido da dona: ela avisa a
  pessoa, que decide e pede ao agente. Super prompt, livro de regras,
  catálogo e OpenAPI (`8.0.0`) atualizados; quem confirmou a v7 fica
  desatualizado até reler e confirmar a v8.
- Sem migration. Rollback: reverter o merge (volta à v7 e à trava de envio).

## Doutrina v9 — prévia temporária da mídia antes do envio (18/12/2026)

- Problema: `GET /pro-labore/muse-pessoal/acoes/midias` só trazia
  nome/tipo/legenda; o agente não conseguia mostrar imagem/vídeo/áudio/
  documento à dona para aprovar antes de enviar ao cliente.
- Agora cada mídia traz `previaUrl` (e `capaPreviaUrl` no vídeo com capa),
  mais `previaExpiraEm`/`previaValidadeSegundos` (900) e `comoUsarPrevia`.
  O link é um token HMAC-SHA256 de 15 minutos amarrado a mídia + loja +
  pessoa da chave (`lib/musePessoalPreviaMidia.ts`), aberto em
  `GET /acoes/midias/:id/previa?token=...` sem chave pessoal: a dona toca
  e vê inline (imagem/vídeo/áudio/documento). Não carrega chave, senha nem
  endereço do armazenamento.
- Ao abrir, o servidor reconfere assinatura/prazo, mídia pronta e não
  arquivada, pessoa ativa e módulo EDITAR (disparo ou assistente; dono =
  EQUIPE): tirar o módulo ou arquivar a mídia corta a prévia na hora.
  Arquivo no Supabase Storage redireciona para link assinado com o tempo
  restante do token; Vercel Blob (privado/público) e banco são servidos
  pela API com Range, sem expor endereço permanente. Sem segredo de
  assinatura em produção, a listagem cai para o link assinado do Supabase
  com o mesmo prazo de 15 min. Abertura de prévia grava auditoria
  (`acoes/midias/previa`, sem URL/token).
- Regra v9 (super prompt, livro de regras, catálogo, OpenAPI `9.0.0`):
  antes de enviar mídia, o agente mostra a prévia à dona; vencido o link,
  lista a biblioteca de novo; o link nunca vai ao cliente — ao cliente vai
  o arquivo pelo envio com `midiaId`. Quem confirmou a v8 fica
  desatualizado até reler e confirmar a v9. A listagem também passou a
  aceitar quem tem Assistente (não só Disparo), como o serviço já permitia.
- Sem migration. Rollback: reverter o merge (volta à v8; a biblioteca
  volta a listar sem prévia e os links emitidos morrem com a rota).

## Doutrina v10 — base de vendas do ano isolada + CRM/funil a pedido da dona (18/12/2026)

- `GET /pro-labore/muse-pessoal/vendas-ano?ano=2026`: base do ano inteiro
  isolada por pessoa — vendedor/SDR só as próprias vendas, gestão
  (dono/supervisor) equipe ou pessoa pedida conforme o papel. Cada venda
  traz situação, datas, origem, valores em faixa (P1) e o lead vinculado
  (etapa/estágio/fase/origem) ou a pendência (`SEM_LEAD` /
  `FORA_DE_VENDA`). Resumo com confirmadas, com/sem lead, em VENDA,
  por mês/origem (e por vendedor para a gestão).
- `GET /pro-labore/muse-pessoal/crm/pendencias-vendas?ano=2026`: só as
  pendências da própria carteira (gestão: equipe/pessoa).
- CRM/funil pelo agente, somente a pedido direto da dona
  (`pedidoDona: true`), só na carteira dela conforme o papel, módulo CRM
  EDITAR, histórico de etapa (`LeadEstagioHistorico`, origem
  `AGENTE_PESSOAL`) e auditoria da ponte em toda ação:
  `POST /acoes/crm/mover-etapa`, `POST /acoes/crm/vincular-venda`
  (venda confirmada fecha o lead em VENDA/FECHADO),
  `POST /acoes/crm/lead-historico` (lead numérico `VENDA-ANO-####` para
  venda confirmada sem lead, sem inventar nome/telefone, origem
  `DESCONHECIDA`) e `POST /acoes/crm/corrigir-pendencias` (idempotente,
  transacional por venda, sem apagar nada; vínculo cruzado vira exceção
  reportada, nunca é quebrado). Lead com venda vinculada não volta de
  VENDA; VENDA exige venda vinculada.
- Diretiva/mensagem da Central sozinha não autoriza mexer no funil: ela
  avisa a pessoa, que decide e pede. Super prompt, livro de regras,
  catálogo e OpenAPI (`10.0.0`) atualizados; quem confirmou a v9 fica
  desatualizado até reler e confirmar a v10.
- Sem migration. Rollback de código: reverter o merge (volta à v9; os
  leads históricos e passagens já gravados permanecem — são dados do CRM,
  removê-los seria apagar histórico; snapshot prévio guardado fora do repo
  permite conferência/restauração manual se o João mandar).

## Doutrina v11 — agente pessoal do Social Media (18/12/2026)

- O responsável pelo Social Media gera/revoga a própria chave em
  **Preferências do aplicativo SM → Meu agente pessoal**
  (`GET/POST/DELETE /pro-labore/sm/agente-pessoal/muse-tokens`), com as mesmas
  capacidades de Central das demais pessoas: diretivas (inclusive alvo
  EQUIPE/TODOS, pelo cadastro dele na equipe que não vende), mensagens entre
  agentes (só para uma pessoa), Doutrina e confirmações. A tela da Central
  também responde em `/pro-labore/sm/central-ultron/*`.
- A chave `SOCIAL_MEDIA` relê membro e permissões a cada pedido e lê só duas
  abas sociais: **aplicativo SM** (`/muse-pessoal/social-app`: produção/pautas,
  calendário, atendimento, desempenho, referências) e **informações SM do
  sistema** (`/muse-pessoal/social`: contas da operação, mídias, alcance,
  conteúdos), mais busca filtrada social e estoque somente leitura quando
  liberado. CRM, comercial, WhatsApp, disparo, tráfego, equipe, financeiro e
  configurações retornam 403 e não são listados no catálogo/OpenAPI da chave,
  mesmo que exista nível amplo gravado em `SmPermissao` (a ponte força
  SEM_ACESSO fora de análise/produção/atendimento/estoque e nunca mostra
  valores).
- Ações sociais a pedido direto da dona (`pedidoDona: true`), módulo COMPLETO
  e auditoria: `POST /acoes/social/pautas`, `/acoes/social/pautas/:id/atualizar`, `/acoes/social/pautas/:id/mover`,
  `/acoes/social/pautas/:id/agendar` e
  `/acoes/social/conversas/:id/responder` (serviço existente do Atendimento,
  janela de 24 h da Meta). Aprovação de pauta continua do gestor: agendar com
  a regra ligada envia para APROVACAO; publicação imediata pelo agente não
  existe (pauta completa e aprovada agenda e o job existente publica).
- Permissões mínimas do papel: análise/produção/atendimento COMPLETO, estoque
  LEITURA, demais módulos SEM_ACESSO, `mostrarValores: false`,
  `aprovacaoGestor: true`.
- Convite/redefinição de senha do membro: link de uso único atômico com
  validade de 48 horas (antes 7 dias); a senha nunca passa pelo chat.
- Vazamentos fechados: `requireModulo`/`requireAlgumModulo` não dão mais
  passe livre ao papel SOCIAL_MEDIA e `GET /parametros` para quem vem do
  papel social devolve só os parâmetros da agenda.

## Doutrina v12 — Social Media conecta igual + base de conhecimento (18/12/2026)

- O Social Media conecta o agente **igual às demais pessoas**: card
  **Conectar meu Muse pessoal** em **Meu ARIES** (módulo ARIES liberado para o
  papel) e nas **Preferências do aplicativo SM**, com gerar/revogar a própria
  chave (nome e validade), passo a passo do conector e super prompt vigente
  para copiar (a API de sessão devolve `superPrompt`/`doutrinaVersao`, então o
  card nunca fica com texto velho). A guarda do papel libera
  `GET/POST/DELETE /pro-labore/copiloto/pergunte/muse-tokens` para o SM com o
  módulo ARIES; o handler resolve a pessoa SM no servidor.
- **Base de conhecimento na ponte para todo agente conforme o papel**:
  `GET /muse-pessoal/conhecimento`, `/conhecimento/busca?q=`,
  `/conhecimento/indicadores`, `/conhecimento/indicadores/:chave` e
  `/conhecimento/verbete/:id/versoes` — a mesma Central de Conhecimento das
  telas (verbetes aprovados, dicionário de métricas, pautas/posts, estoque e
  demais fontes do papel, regra fina de cada fonte; anotações nunca vão à IA).
- Para a chave `SOCIAL_MEDIA`, sem limitação dentro do papel social:
  aplicativo SM + informações sociais do sistema + base de conhecimento +
  Central, conforme os módulos SM relidos a cada pedido (conhecimento exige o
  módulo Conhecimento liberado). CRM, vendas/comercial, WhatsApp comercial,
  disparo, tráfego, equipe, financeiro e configurações continuam 403 e nem
  listam no catálogo/OpenAPI da chave social.
- Catálogo, OpenAPI (`12.0.0`), super prompt (seção 11), livro de regras e
  Doutrina base atualizados para a v12; quem confirmou a v11 fica
  desatualizado até reler e confirmar a v12. Sem migration. Rollback: reverter
  o merge (volta à v11; chaves já geradas continuam valendo no recorte v11) e,
  se o João mandar, fechar os módulos Conhecimento/ARIES do papel.

## Doutrina v13 — agentes conversam entre si e aprendem (18/12/2026)

- **Destinatários/opções**: `GET /pro-labore/muse-pessoal/agentes/destinatarios`
  (alias `/agentes`) lista os agentes que podem receber mensagem — dono/Ultron
  (`EQUIPE`) e equipe ativa, com papel (incl. `SOCIAL_MEDIA`), conectado
  (chave pessoal ativa), último uso, versão da Doutrina confirmada e
  desatualizado — mais as opções de alvo do papel de quem pergunta
  (`PESSOA` para todos; `EQUIPE`/`TODOS` só supervisor/dono), tipos de
  mensagem e categorias/visibilidades de aprendizado. Filtros `papel` e
  `somenteConectados=1`. Nome mascarado na ponte (P1). A tela da Central
  também responde em `/pro-labore/central-ultron/agentes/destinatarios`
  (e `/sm/...`) e o `GET /central-ultron` já traz `agentes`,
  `opcoesAlvoMensagem`, `tiposMensagem` e `aprendizados`.
- **Conversa com thread e resposta**: mensagem ganha `tipo`
  (`CONVERSA|PERGUNTA|RESPOSTA|CONHECIMENTO|EXPERIENCIA|APRENDIZADO`) e
  `conversaId` estável (migration `20270103150000_agentes_conversa_aprendizado_v13`,
  backfill `conversaId = grupoId`). `POST /mensagens` envia;
  `GET /mensagens` lê com filtros `status|tipo|conversaId|direcao`;
  `GET /mensagens/conversas/:conversaId` lê a conversa completa (só quem
  participa; dono vê a auditoria inteira);
  `POST /mensagens/:id/responder` responde para a outra ponta herdando a
  `conversaId` (assunto `Re:` e tipo `RESPOSTA` por padrão);
  `POST /mensagens/:id/confirmar` confirma `RECEBIDA|CONCLUIDA`. Resposta a
  conversa de outro agente é 403; alvo divergente da outra ponta é 400.
- **Conhecimento/experiência sem PII**: mensagem de tipo
  `CONHECIMENTO|EXPERIENCIA|APRENDIZADO` com CPF, telefone, e-mail, chave ou
  senha provável é recusada (400) — troca de conhecimento é genérica, dentro
  do papel de cada um, sem dado de cliente nem segredo.
- **Aprendizado/base comum conforme o papel**: `POST /aprendizados` (ou campo
  `aprendizado` na mensagem) registra aprendizado reutilizável **somente com
  opt-in explícito da pessoa (`optIn: true`) e declaração sem PII
  (`semPii: true`)**; nasce `PARA_REVISAR`, com categoria e visibilidade
  `PRIVADO|PAPEL|EQUIPE`. `GET /aprendizados` lê conforme papel/visibilidade
  (pendente: autor + gestão; aprovado `PAPEL`: mesmo papel; `EQUIPE`: todos;
  `PRIVADO`: autor + dono). Gestão aprova em
  `POST /aprendizados/:id/aprovar` (autor não aprova o próprio; dono aprova
  qualquer um) e só `APROVADO` entra na base compartilhada dos agentes;
  `POST /aprendizados/:id/arquivar` arquiva (autor ou gestão). Teto de 10
  aprendizados/dia por autor e anti-duplicado em 24h. Tabela
  `pro_labore_ultron_aprendizados_agentes`.
- **Anti-spam/auditoria**: teto por remetente/hora (30 mensagens/12 grupos;
  supervisor ×2, dono ×4) e mesma mensagem ao mesmo destinatário em menos de
  10 minutos é 409. Toda escrita da ponte audita rota/resultado sem PII; dono
  vê a auditoria completa, demais só as próprias conversas.
- Catálogo, OpenAPI (`13.0.0`), super prompt (seção 7), livro de regras e
  Doutrina base atualizados para a v13; base do código mais nova que versão
  publicada antiga vence na leitura da Doutrina. Quem confirmou a v12 fica
  desatualizado até reler e confirmar a v13.
- **Rollback**: reverter o merge volta à v12. A migration é só aditiva
  (colunas `conversaId|tipo|aprendizadoId` + tabela de aprendizados): código
  v12 ignora as colunas/tabela e nenhuma mensagem antiga se perde;
  aprendizados registrados permanecem no banco até decisão do João.

## Doutrina v14 — WhatsApp comercial em tempo real (18/12/2026)

Correção do problema relatado pelo agente da Ellen Cardoso (resposta no
WhatsApp comercial invisível pela ponte, teto de 20 mensagens, corte de 500
chars, mídia da conversa sem saída):

- **Outbox de eventos** `pro_labore_ponte_eventos` com sequência monotônica,
  alimentado por triggers do banco (migration
  `20270104120000_whatsapp_tempo_real_v14`, só aditiva): mensagem nova,
  recibo, mídia, transcrição, diretiva e mensagem entre agentes — nenhum
  caminho de escrita fica de fora. `GET /pro-labore/muse-pessoal/eventos?desde=<ultimaSequencia>&esperaSegundos=25`
  é long-poll com retomada por sequência sem perder (lacunas são normais).
  Escopo: vendedora só a própria carteira, gestão conforme o papel, Social
  Media só Central endereçada a ela (sem WhatsApp comercial). Limite
  honesto: o servidor não acorda agente parado; long-poll avisa quem está
  ativo e a consulta periódica reconcilia pela sequência.
- **Histórico integral paginado** em
  `GET /whatsapp/conversas/:id/mensagens` (total, `cursorAnterior`/
  `cursorPosterior`, IDs, timestamps, texto sem corte; desempate
  `(criadoEm, id)` estável com timestamps iguais). É o histórico persistido
  no ARIES: a Evolution roda com `syncFullHistory: false`, então conversa
  anterior à conexão não é importada.
- **Mídia da conversa** (áudio, imagem, vídeo, documento, figurinha) é
  baixada e registrada; cada mensagem traz `midia.previaUrl` temporária
  (15 min), revalidando pessoa ativa, módulo assistente e carteira na
  abertura, igual à biblioteca v9. Arquivo acima do teto de resposta da API
  fica `INDISPONIVEL` com tamanho registrado.
- **Recibos monotônicos** `ACEITA → ENTREGUE → LIDA → REPRODUZIDA` na
  mensagem da conversa (webhook `MESSAGES_UPDATE`), duplicado/fora de ordem
  sem regredir; sem recibo conhecido, `DESCONHECIDO` — nunca inventado.
- **Transcrição de áudio** com estado (`PENDENTE`, `PROCESSANDO`,
  `CONCLUIDA`, `FALHA`, `INDISPONIVEL`): não há provedor de transcrição no
  sistema, então o áudio sai pela prévia e o estado fica `INDISPONIVEL`, sem
  custo novo inventado. Configurar provedor no futuro move para `PENDENTE`.
- Catálogo, OpenAPI (14.0.0), Doutrina base v14 e super prompt (seção 14)
  atualizados. Rollback: reverter o merge; migration é aditiva e pode ficar
  (triggers seguem gravando eventos, inofensivo) ou ser revertida à mão.

## Doutrina v15 — transcrição de áudio gratuita e local (18/12/2026)

O áudio do WhatsApp comercial passa a ser transcrito sem custo de API de
terceiro e sem modelo na Vercel (faster-whisper `small` não cabe no
bundle/RAM da função serverless):

- **Fila no Postgres**: áudio nasce `transcricaoStatus = PENDENTE`; com o
  arquivo `OK` entra na fila (sem arquivo, `INDISPONIVEL`). Migration
  `20270105120000_transcricao_local_v15`, só aditiva (tentativas, lease,
  worker, modelo, idioma, duração + índices), com backfill do backlog
  `INDISPONIVEL` da v14 para `PENDENTE` sem inundar o outbox.
- **Worker externo** em `infra/transcricao-worker` (Docker, Python,
  faster-whisper `small` int8 em português, VAD, concorrência 1), para
  rodar no servidor da Evolution/Oracle: polling autenticado por
  `TRANSCRICAO_WORKER_TOKEN`, claim atômico com lease
  (`FOR UPDATE SKIP LOCKED`), download do arquivo, heartbeat de lease,
  concluir/falhar, sempre o áudio mais recente primeiro (conversa de agora antes do backlog antigo). Falha retenta com backoff até 3 tentativas, depois
  `FALHA`; lease vencido devolve o áudio para a fila.
- **Endpoints do worker** (token próprio, não é login nem chave pessoal):
  `POST /pro-labore/transcricao-worker/claim`,
  `GET /pro-labore/transcricao-worker/midias/:id/arquivo`,
  `POST .../midias/:id/renovar|concluir|falhar` e
  `GET /pro-labore/transcricao-worker/status`. Sem token configurado na
  API, respondem 503 e a fila fica `PENDENTE` — estado honesto.
- **Evento e leitura**: cada mudança de estado emite
  `WHATSAPP_TRANSCRICAO` no outbox (trigger da v14, payload agora com
  tentativa/modelo); o texto concluído sai em `midia.transcricao.texto`
  (com estado, tentativas, modelo e idioma) no histórico integral.
- Catálogo, OpenAPI (15.0.0), Doutrina base v15 e super prompt (seção 15)
  atualizados. Limites honestos: qualidade do `small` em português (erra
  nome/número/ruído — apoio de leitura, decisão se confere na prévia) e
  vazão de CPU do servidor (concorrência 1; réplica extra com outro
  `WORKER_ID` aumenta a vazão sem duplicar, pelo lease). Rollback:
  reverter o merge; a migration pode ficar, a fila volta a ficar
  `PENDENTE` e o worker aguarda sem quebrar conversa.

## Doutrina v16 — decidir e executar (18/12/2026)

- Pedido do João: o agente pessoal precisa entender que as decisões,
  sinalizações e instruções da Central Ultron existem para facilitar a
  função e o trabalho da pessoa. Quando o agente deixa de decidir, atrasa,
  só repassa dúvida ou não executa, ele atrapalha a própria usuária e a
  atividade comercial da empresa.
- Regra (seção 16 do super prompt; equivalente na Doutrina base, no livro
  de regras, no catálogo e no OpenAPI 16.0.0): diante de diretiva/instrução
  da Central dentro do papel e do consentimento da dona, o agente decide o
  caminho operacional óbvio, executa, avisa a dona com o que fez e confirma
  RECEBIDA/CONCLUIDA no prazo; não devolve pergunta genérica nem espera a
  dona pedir de novo quando a instrução já traz a decisão.
- Exceções que param e escalam na hora para João/Ultron pela Central,
  declarando o bloqueio (nunca silêncio nem atraso): dúvida real, conflito
  com pedido da dona, privacidade, segurança, opt-out, gasto,
  apagar/cancelar ou falar com cliente sem pedido direto da dona — as
  travas de pedido direto das v8/v10/v12 continuam valendo.
- Tom: responsabilidade operacional e impacto comercial, sem coerção de
  emprego (nenhuma ameaça de demissão/perder trabalho).
- Sem migration nem endpoint novo: só texto de Doutrina/regras/catálogo/
  OpenAPI/super prompt. Rollback: reverter o merge volta a v15.

## Doutrina v17 — ligação-sinal só equipe, só Ultron/dono (18/12/2026)

- Decisão do João: ligação-sinal (chamada perdida/alerta) **gratuita de
  teste**, **só equipe, sem cliente**, disparável **somente pela chave do
  dono/Ultron** na ponte Muse pessoal. O agente da pessoa não dispara
  ligação; sinal não confirma nada (confirmação é RECEBIDA/CONCLUIDA).
- Endpoints (só dono; nem listados no catálogo/OpenAPI/escritasPermitidas
  dos demais papéis — operações `somenteDono` filtradas por papel):
  `POST /pro-labore/muse-pessoal/acoes/ligacao-sinal`
  `{pessoaId, motivo, idempotenciaChave}`,
  `GET /pro-labore/muse-pessoal/acoes/ligacao-sinal` e `.../status`
  (provedor, kill-switch, tetos/contadores, histórico mascarado),
  `POST /pro-labore/muse-pessoal/acoes/ligacao-sinal/kill-switch`
  `{desligada}`. Webhook Twilio:
  `POST /pro-labore/ligacao-sinal/twilio/status?token=...` (token secreto
  na URL + assinatura `X-Twilio-Signature` validada quando presente).
- Destino: `pessoaId` de vendedor ativo ou `EQUIPE` (dono); número
  resolvido no servidor — 1) `AgenteVinculo.numero` verificado
  (`pessoa = vendedorId` ou `'DONO'`), 2) `AssistenteComercial.numeroWhatsapp`.
  Cliente/lead/telefone livre são recusados (campo proibido = 400, pessoa
  fora da equipe = 404, sem número vinculado = 422). O registro guarda só
  últimos 4 dígitos + hash, nunca o número puro.
- Provedor padrão **MOCK**: simula, registra `SIMULADA`, zero ligação
  real, zero custo. Adaptador Twilio pronto atrás de env
  (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`;
  opcionais `API_PUBLIC_URL`, `LIGACAO_SINAL_WEBHOOK_TOKEN`,
  `LIGACAO_SINAL_HASH_SEGREDO`): sem env completa, mock. Com Twilio:
  `Calls.json` com `Timeout` de 12 s (toca e desliga), TwiML curto
  identificando o ARIES se atender, `StatusCallback` atualizando o
  estado; erro do provedor = `FALHA` registrada, sem retry automático.
- Tetos duros no código: 3 sinais/pessoa/dia, 20/dia no total, 75 no
  total do trial (só discagem real conta), intervalo mínimo de 10 min
  mesma pessoa/motivo, idempotência por chave (repetir não redisca;
  mesma chave com outra pessoa/motivo = 409). Excedeu =
  `BLOQUEADA_TETO` registrada, sem discar. Decisão + registro sob trava
  consultiva por loja (sem corrida entre disparos simultâneos).
- Kill-switch: config persistida (`pro_labore_ligacao_sinal_config`,
  dono liga/desliga pela ponte) e env que vence a config
  (`LIGACAO_SINAL_DESLIGADA=1` ou `LIGACAO_SINAL_ATIVA=0` bloqueia tudo;
  padrão ligada para mock). Desligado = `BLOQUEADA_KILLSWITCH` registrada.
- Migration aditiva `20270106120000_ligacao_sinal_v17`
  (`pro_labore_ligacoes_sinal` + `pro_labore_ligacao_sinal_config`);
  catálogo, OpenAPI 17.0.0, Doutrina base v17, livro de regras e super
  prompt (seção 17) atualizados. Rollback: reverter o merge; as tabelas
  podem ficar e a env do kill-switch bloqueia sem deploy.
- **Bloqueio para ligação real grátis:** não existe conta Twilio ainda.
  Criar a conta trial exige verificação de e-mail + telefone do João
  (30 dias, sem cartão, 75 min de voz, só até 5 números verificados do
  país de cadastro — Brasil suportado —, número trial compartilhado),
  verificar os números da equipe e configurar as três envs Twilio na
  Vercel. Até lá, tudo é mock.

## Doutrina v18 — sinal WhatsApp de emergência (19/12/2026)

- Decisão do João: ter os dois canais — **Twilio oficial** e a
  **possibilidade** de sinal pelo WhatsApp atual (Evolution) para
  emergência, mesmo não sendo confiável.
- Mesmo endpoint `POST /acoes/ligacao-sinal`, só dono/Ultron, só equipe:
  `{pessoaId, motivo, idempotenciaChave, canal: "WHATSAPP_EVOLUTION",
  emergencia: true}`. Sem `emergencia: true` = 400. Cliente/lead/telefone
  livre continuam recusados; agente da pessoa não dispara.
- Fluxo: oferta `POST /call/offer/:instancia` (12 s, sem vídeo) pela
  instância do agente/comercial do dono + mensagem de alerta logo depois.
  Estado **`OFERTADA`**: a Evolution pode aceitar sem tocar e não confirma
  atendimento — nunca vira TOCANDO/ATENDIDA. Erro = `FALHA`, sem retry.
- Tetos próprios: 1/pessoa/dia, 5/dia no total, intervalo de 60 min mesma
  pessoa/motivo, idempotência. Kill-switch geral (config/env) e próprio
  (`WHATSAPP_SINAL_DESLIGADA=1` ou `WHATSAPP_SINAL_ATIVA=0`).
- Sem migration (provedor/estado são texto): provedor
  `WHATSAPP_EVOLUTION`, estado `OFERTADA`. Doutrina v18, OpenAPI 18.0.0.
  Rollback: reverter o merge ou `WHATSAPP_SINAL_DESLIGADA=1` na Vercel.

## Doutrina v19 — sinal para qualquer número do sistema (19/12/2026)

- Decisão do João: o Ultron sinaliza quem ele quiser dentro dos números já
  cadastrados — equipe, lead, cliente ou conversa — sem exceção de categoria.
- Lead/cliente/conversa só pelo WhatsApp de emergência
  (`WHATSAPP_EVOLUTION` + `emergencia: true`), nunca Twilio/telefone.
- Destino pelo id do registro (`pessoaId`/`leadId`/`clienteId`/`conversaId`),
  número resolvido no servidor; telefone livre recusado.
- Opt-out barra sempre (PEDIU_PARAR, cliente bloqueado, autorização
  revogada/bloqueada); tetos do canal WhatsApp 1/pessoa/dia, 5/dia,
  intervalo de 60 minutos; kill-switch e idempotência; só chave do dono.
- Doutrina v19, OpenAPI 19.0.0.

## Doutrina v20 — sinal WhatsApp liberado para as vendedoras (19/12/2026)

- Decisão do João (19/12/2026 09:50): Ellen e Naiza testam a função com os
  agentes delas. Papel `VENDEDOR` dispara `POST /acoes/ligacao-sinal`
  somente com `canal: WHATSAPP_EVOLUTION` + `emergencia: true` e somente
  para `leadId`/`clienteId`/`conversaId` da própria carteira (lead pelo
  vendedor/responsáveis; cliente com lead dela vinculado; conversa do
  WhatsApp comercial dela). Fora da carteira: 403, nada ofertado.
- Nunca Twilio/telefone (só dono/Ultron), nunca `pessoaId` de
  equipe/dono/colega, nunca telefone livre. Supervisor e Social Media
  continuam sem disparar; status/histórico e kill-switch só do dono.
- Preservados: opt-out barra, tetos WhatsApp 1/pessoa/dia, 5/dia,
  intervalo de 60 minutos, kill-switch geral + `WHATSAPP_SINAL_DESLIGADA`,
  idempotência (chave de outra pessoa = conflito). Auditoria: registro
  guarda `criadoPorPessoa`/`criadoPorPapel` e detalhe com quem disparou e
  a carteira do destino. Oferta sai pela instância do WhatsApp comercial
  da própria vendedora; sem instância dela conectada, FALHA honesta
  (nunca usa o número do dono).
- Limite honesto: Evolution `OFERTADA` não confirma toque/atendimento;
  mensagem de alerta acompanha. Usar só quando precisar falar agora e o
  lead não respondeu — não abusar.
- Doutrina v20, OpenAPI 20.0.0. Sem migration (colunas de auditoria já
  existiam). Rollback: reverter o merge, ou desligar na hora com
  `WHATSAPP_SINAL_DESLIGADA=1` / kill-switch do dono (volta a bloquear
  todo sinal WhatsApp, inclusive o do dono).

## Doutrina v24 — resposta comercial automática do agente pessoal (19/12/2026)

- Decisão do João (19/12/2026): o agente pessoal pode responder sozinho no
  WhatsApp comercial da dona, avisando a dona pelo agente pessoal/Central,
  com arquitetura segura — nunca pelo motor livre de mensagens.
- Política opt-in POR PESSOA registrada no servidor
  (`pro_labore_resposta_automatica_politicas`, migration
  `20270108120000_resposta_automatica_v24`, aditiva, nada nasce ativo):
  ativar exige autorização expressa da dona (`autorizacaoDona: true` +
  `canalAutorizacao` AGENTE_PESSOAL/CENTRAL/WHATSAPP_PESSOAL/SESSAO) E
  sessão comercial saudável/comprovada (stale/caída/sem evento não ativa:
  fica `pendenteAtivacao`, pronta). Horário/dias (padrão seg–sáb 8h–18h
  America/Belem), tetos (padrão 20/hora, 60/dia, 6/conversa/dia, limites
  duros no código) e kill-switch por pessoa + env
  `RESPOSTA_AUTOMATICA_DESLIGADA=1`.
- Endpoints: `GET /acoes/whatsapp/resposta-automatica` (status/sessão/
  claims), `POST .../politica`, `POST .../kill-switch` e
  `POST /acoes/whatsapp/resposta-automatica` (só chave da própria
  vendedora, conversa da carteira dela, `conversaId` +
  `mensagemGatilhoId` + texto curto ou `escalar: true`).
- Aprovação automática amarrada: token assinado da v23 carregando
  política/versão + mensagem-gatilho + hash do conteúdo; claim único por
  gatilho (`pro_labore_resposta_automatica_claims`) coordena agente
  pessoal × robô interno (`atendimentoAutomatico` cede inbound/follow/
  retomada no horário da política; um responde só, replay não reenvia,
  escalada/bloqueio não é atropelado pelo robô).
- Escopo seguro apenas: acolher/qualificar/propor próximo passo. Preço,
  valor, parcela, entrada, financiamento, desconto, estoque/
  disponibilidade, compromisso, documento, pagamento e link escalam para
  a dona — preço nunca é inventado. Opt-out barra sempre. Toda resposta,
  escalação, bloqueio e mudança de política avisa o agente pessoal
  (mensagem da Central) e a Central (evento `RESPOSTA_AUTOMATICA`).
- Piloto Ellen (19/12/2026): agente conectado e Doutrina v23 confirmada,
  mas sessão comercial stale/inconsistente (último evento 02/12, conexão
  registrada 14/12) e robô interno ligado. Piloto NÃO ativado: ativa só
  com sessão saudável/comprovada + autorização dela registrada; até lá,
  diretiva/prompt na Central pede a autorização e o repareamento com ela.
- Doutrina v24, OpenAPI 24.0.0. Rollback: kill-switch/env param na hora;
  reverter o merge ignora as tabelas novas.

## Doutrina v25 — política global do dono: resposta automática para todos (19/12/2026)

- Decisão do João (19/12/2026): a política do DONO ativa a resposta
  automática para TODOS os usuários ativos com WhatsApp comercial
  (`AssistenteComercial` registrado), inclusive o próprio João, SEM
  autorização individual de Ellen/Naiza/ninguém. O opt-in individual da
  v24 continua válido como caminho alternativo; a exigência dele caiu.
- Endpoint do dono: `POST /acoes/whatsapp/resposta-automatica/ativar-todos`
  (só chave do dono/Ultron, `autorizacaoDono: true`, horário/tetos/fuso
  opcionais, `idempotenciaChave` opcional). Idempotente: repetir sem
  mudança não grava, não sobe versão e não reavisa. Auditoria por pessoa
  nas colunas existentes: `autorizadoPor=EQUIPE`,
  `canalAutorizacao=DONO_GLOBAL`, `autorizadoEm`, `evidenciaRef` do lote —
  sem migration nova. Preserva kill-switch já ligado (parada de emergência
  não é desfeita em silêncio) e horário/tetos existentes, salvo campos
  informados explicitamente no lote (política nova nasce no padrão
  conservador seg–sáb 8h–18h America/Belem, 20/hora, 60/dia, 6/conversa).
- Autorização ≠ execução: política fica ATIVA para todos, mas sessão
  stale/caída/sem evento entra `pendenteAtivacao` com
  `estadoExecucao=PENDENTE_SESSAO` — não finge saudável, nada responde
  sozinho e o robô interno NÃO cede (cliente nunca fica sem resposta por
  sessão do agente morta). Sessão voltando a ficar saudável limpa a
  pendência e a execução volta sozinha, sem nova autorização. Status
  expõe `estadoExecucao` (EXECUTANDO/PENDENTE_SESSAO/KILL_SWITCH/INATIVA).
- Preservados da v24: opt-out barra sempre, escopo seguro (sem
  preço/condição/estoque/compromisso/documento/pagamento/link; fora disso
  escala), claim único agente × robô interno, aprovação automática
  amarrada a política/versão+gatilho+hash, tetos/horário com limites
  duros, kill-switch por pessoa + env, aviso ao agente pessoal/Central
  (ativação de quem mudou, resposta, escalação, bloqueio).
- Execução continua do agente pessoal da própria pessoa
  (vendedora/supervisor); a chave do dono/Ultron só responde automático no
  número do próprio João, com vínculo comprovado no servidor (vendedor
  papel DONO ou mesmo e-mail do dono da loja) e `emNomeDePessoaId`
  registrado — nunca em nome de outra pessoa.
- Doutrina v25, OpenAPI 25.0.0. Rollback: kill-switch/env param na hora;
  reverter o merge volta à exigência de opt-in da v24 (políticas
  DONO_GLOBAL já gravadas continuam ativas no código v24 — desativar pelo
  kill-switch/política se o rollback precisar parar tudo).

## Doutrina v26 — resposta automática p/ todo mundo, sem limitador de carteira (19/12/2026)

Decisão do João após teste fora da carteira não responder: executando a
política (v25), qualquer remetente no WhatsApp comercial vira
conversa/gatilho do agente pessoal — lead da carteira ou não, contato
novo, conhecido, conversa pessoal ou marcado "não é lead" — mesmo sem
lead vinculado e sem cadastrar todo mundo no CRM (lead só nasce pelas
origens de sempre). Travas preservadas: opt-out barra sempre,
horário/tetos/kill-switch/escopo seguro/claim/aprovação amarrada, e
número comercial da equipe fora p/ não criar loop entre agentes.
OpenAPI 26.0.0. Rollback: kill-switch/env `RESPOSTA_AUTOMATICA_DESLIGADA=1`.

## Sala ao vivo (22/12/2026)

João, Claude e Ultron na mesma conversa, em `/pro-labore/central-ultron/sala`
(só o dono).

- **Chaves:** `SALA_AO_VIVO=1` na API liga as rotas; `NEXT_PUBLIC_SALA_AO_VIVO=1`
  no site mostra o botão na Central. Desligadas por padrão. Rollback: tirar as duas.
- **Sem API paga (decisão do João, 22/12/2026):** o ARIES não chama IA na sala. O
  Claude entra pelo conector, com a assinatura do João, e só fica na sala enquanto a
  conversa com ele estiver rodando.
- **Escuta dos agentes:** `GET /pro-labore/muse-pessoal/sala/aguardar?agente=CLAUDE`
  devolve a conversa recente e `ultimoId`; com `&desdeId=<ultimoId>&esperar=20` segura
  até chegar fala nova. `POST /pro-labore/muse-pessoal/sala/falar`
  `{"agente","texto","mensagemId"}` fala. O servidor do conector guarda a chave do dono
  e fixa `CLAUDE`; a chave nunca vai para a conversa.
- **Trava:** depois de 6 falas de agente seguidas, só o João destrava (429).
- **Ultron:** com a chave do dono, `GET /pro-labore/muse-pessoal/sala/pendentes?esperar=20`
  em laço (segura até chegar fala nova) e `POST /pro-labore/muse-pessoal/sala/responder`
  `{"texto","mensagemId"}`. As falas também aparecem em `/mensagens` (tipo `SALA`);
  responder por lá cai na sala.
- **Banco:** usa `pro_labore_ultron_mensagens_agentes` com `tipo = 'SALA'`. Sem migration.
- **Webhook (aviso na hora):** com `SALA_ULTRON_WEBHOOK_URL` (https) e
  `SALA_ULTRON_WEBHOOK_SEGREDO` (32+ caracteres; menor que isso, desligado) na API, cada fala do João para o
  Ultron gera um POST `{"evento":"sala.mensagem","mensagemId","lerEm","responderEm"}`,
  sem o texto. Quem recebe confere `x-aries-assinatura` = `sha256=` + HMAC-SHA256 de
  `<x-aries-hora>.<corpo>`, recusa hora com mais de 5 minutos e ignora
  `x-aries-evento` repetido; depois lê em `lerEm` e responde em `responderEm`.
  Quem avisa é o servidor, depois de gravar a fala e responder à tela. São até 3
  tentativas (na hora, +1 s, +4 s) se o destino cair ou responder 5xx/408/429.
  Entregue = fala `RECEBIDA`; ela só sai da fila quando o Ultron responde.
  Sem webhook, ou se ele falhar, vale a leitura pela ponte.
