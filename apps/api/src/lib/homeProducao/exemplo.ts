// Dados de exemplo da home de produção (desenvolvimento e demonstração).
// Cria uma loja NOVA e separada, só com registros brutos (leads, follows, ligações, mensagens,
// conversas e retratos diários). Nenhum número é escrito pronto: tudo o que a home mostra sai das
// fórmulas aprovadas. Cenário de referência do pacote, para a vendedora "Paula Exemplo":
//   score ≈ 61 (atenção), esperado 75, follow-up como pior eixo (≈42%), fila com maioria atrasada,
//   gargalo em Lead→Abordado (35% contra meta de 70%), correlação atraso × conversão visível.
// Nunca apaga nada; quem roda é o script scripts/semear-home-exemplo.ts (só em banco local) ou os testes.
import { randomUUID } from 'crypto'
import bcrypt from 'bcryptjs'
import type { Prisma, PrismaClient } from '@prisma/client'
import * as F from './formulas'
import { chaveEquipe } from './historico'

const DIA = 864e5
const H = 3600e3

/** Os últimos n dias úteis (seg–sáb) antes de hoje, do mais antigo para o mais novo. */
function diasUteisAntes(agora: Date, n: number): string[] {
  const out: string[] = []
  for (let t = agora.getTime() - DIA; out.length < n; t -= DIA) {
    const d = new Date(t)
    if (F.ehDiaUtil(d)) out.unshift(F.diaLocal(d))
  }
  return out
}
const as = (dia: string, hh: number, mm = 0) => new Date(`${dia}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00-03:00`)

/** Pseudoaleatório com semente: o mesmo cenário toda vez. */
function gerador(semente = 20261215) {
  let s = semente >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32 }
}

const NOMES = ['Ana Lima', 'Bruno Reis', 'Carla Dias', 'Davi Souza', 'Eva Rocha', 'Fábio Melo', 'Gabi Torres', 'Hugo Prado', 'Íris Nunes', 'João Paz', 'Kátia Luz', 'Léo Brito', 'Mara Costa', 'Nina Alves', 'Otto Ramos', 'Paulo Vaz', 'Rita Sales', 'Saulo Pinto', 'Tânia Gil', 'Ugo Lins']
const MOTOS = ['CG 160', 'Biz 125', 'Pop 110i', 'Fazer 250', 'Factor 150', 'XRE 300', 'NMax 160', 'PCX 160']

export interface ResultadoExemplo { usuarioId: string; paulaId: string; gestorId: string; logins: Array<{ papel: string; email: string; senha: string }> }

export async function semearHomeExemplo(db: PrismaClient, opts: { agora?: Date; sufixo?: string } = {}): Promise<ResultadoExemplo> {
  const agora = opts.agora ?? new Date()
  const suf = opts.sufixo ? `.${opts.sufixo}` : ''
  const rnd = gerador()
  const senha = 'demo1234'
  const senhaHash = await bcrypt.hash(senha, 10)
  const atras = (dias: number) => new Date(agora.getTime() - dias * DIA)
  const d30 = diasUteisAntes(agora, 30)
  const d7 = d30.slice(-7)
  const limite14 = agora.getTime() - 14 * DIA
  const hoje = F.diaLocal(agora)

  const loja = await db.proLaboreUsuario.create({ data: { nome: 'Loja Exemplo (home)', email: `dono.exemplo${suf}@aries.local`, senhaHash } })
  const U = loja.id
  const vendedor = (nome: string, papel: string, email: string, diasCasa: number) =>
    db.vendedor.create({ data: { usuarioId: U, nome, papel, email: `${email}${suf}@aries.local`, senhaHash, criadoEm: atras(diasCasa) } })
  const paula = await vendedor('Paula Exemplo', 'VENDEDOR', 'paula.exemplo', 120)
  const gestor = await vendedor('Gustavo Gestor', 'SUPERVISOR', 'gestor.exemplo', 300)

  // ---------- Leads da Paula (90): coorte de 30 dias + carteira antiga ----------
  type L = { id: string; grupo: string; criadoEm: Date }
  const leads: L[] = []
  const linhasLead: Prisma.LeadCreateManyInput[] = []
  let n = 0
  const lead = (grupo: string, d: { etapa: string; estagio: string; criadoDias: number; entrouDias?: number; revisar?: boolean; completo?: boolean; valor?: number; motivoPerda?: string; destinoPerda?: string }) => {
    const id = randomUUID(), criadoEm = atras(d.criadoDias)
    const completo = d.completo ?? true
    linhasLead.push({
      id, usuarioId: U, vendedorId: paula.id, nomeCliente: `${NOMES[n % NOMES.length]} ${Math.floor(n / NOMES.length) + 1}`, telefone: `9198${String(100000 + n).slice(-6)}0`,
      modeloInteresse: completo ? MOTOS[n % MOTOS.length] : null, valorNegociacao: completo ? d.valor ?? 14000 + Math.round(rnd() * 12) * 1000 : 0,
      etapa: d.etapa, estagio: d.estagio, criadoEm, entrouNaEtapaEm: atras(d.entrouDias ?? Math.min(d.criadoDias, 3)), revisarEtapa: !!d.revisar,
      motivoPerda: d.motivoPerda ?? null, destinoPerda: d.destinoPerda ?? null, origem: 'EXEMPLO_HOME',
    })
    leads.push({ id, grupo, criadoEm }); n++
    return id
  }
  // Coorte (criados nos últimos 30 dias): 60 leads · 21 abordados (35%) · 9 em negociação · 1 vendido.
  for (let i = 0; i < 8; i++) lead('C_neg', { etapa: 'NEGOCIACAO', estagio: 'NEGOCIACAO', criadoDias: 10 + i * 2, entrouDias: 2 + i })
  lead('C_vend', { etapa: 'VENDA', estagio: 'FECHADO', criadoDias: 25, entrouDias: 6 })
  for (let i = 0; i < 12; i++) lead('C_abord', { etapa: 'ABORDADO', estagio: 'ABORDADO', criadoDias: 5 + i * 2, entrouDias: 1 + i })
  for (let i = 0; i < 30; i++) lead('C_lead', { etapa: 'LEAD', estagio: 'LEAD', criadoDias: 1 + (i % 28), completo: i >= 21 })
  for (let i = 0; i < 9; i++) lead('C_perd', { etapa: 'LEAD', estagio: 'PERDIDO', criadoDias: 15 + i, motivoPerda: 'NUNCA_RESPONDEU', destinoPerda: 'REATIVACAO_SEM_RESPOSTA' })
  // Carteira antiga (35–80 dias): 10 em negociação (4 marcados para revisar a etapa), 10 abordados parados, 5 vendidos, 5 perdidos.
  for (let i = 0; i < 10; i++) lead('O_neg', { etapa: 'NEGOCIACAO', estagio: 'NEGOCIACAO', criadoDias: 40 + i * 3, entrouDias: 5 + i, revisar: i < 4, valor: i >= 7 ? 32000 + i * 1000 : undefined })
  for (let i = 0; i < 10; i++) lead('O_abord', { etapa: 'ABORDADO', estagio: 'ABORDADO', criadoDias: 50 + i * 2, entrouDias: 45 })
  for (let i = 0; i < 5; i++) lead('O_vend', { etapa: 'VENDA', estagio: 'FECHADO', criadoDias: 45 + i * 6, entrouDias: 33 })
  for (let i = 0; i < 5; i++) lead('O_perd', { etapa: 'ABORDADO', estagio: 'PERDIDO', criadoDias: 60 + i * 4, motivoPerda: 'SEM_INTERESSE', destinoPerda: 'ENCERRADA' })
  await db.lead.createMany({ data: linhasLead })
  const grupo = (g: string) => leads.filter(l => l.grupo === g)
  const convertido = (g: string) => g === 'C_neg' || g === 'C_vend' || g === 'O_neg' || g === 'O_vend'

  // ---------- Próxima ação: 28 leads com pendência (18 atrasadas · 4 hoje · 6 nos próximos dias) ----------
  const follows: Prisma.LeadFollowCreateManyInput[] = []
  const ligacoes: Prisma.LigacaoTarefaCreateManyInput[] = []
  const cLead = grupo('C_lead'), oNeg = grupo('O_neg'), cAbord = grupo('C_abord'), cNeg = grupo('C_neg')
  // 4 follows vencidos DENTRO da janela de 7 dias úteis (entram no follow-up no prazo como não feitos).
  ;[1, 2, 4, 6].forEach((k, i) => follows.push({ usuarioId: U, leadId: cLead[i].id, vendedorId: paula.id, agendadoPara: as(d7[7 - k], 10), status: 'PENDENTE', canal: 'WHATSAPP', nota: 'Primeiro contato' }))
  // 11 atrasados antigos em leads novos (fora da janela do follow-up, dentro da carga): idades variadas.
  ;[9, 11, 13, 16, 19, 22, 26, 31, 34, 38, 41].forEach((dias, i) => {
    const alvo = cLead[4 + i]
    if (i % 2) ligacoes.push({ usuarioId: U, leadId: alvo.id, vendedorId: paula.id, agendadaPara: atras(dias), status: 'PENDENTE', instrucao: 'Primeira ligação' })
    else follows.push({ usuarioId: U, leadId: alvo.id, vendedorId: paula.id, agendadoPara: atras(dias), status: 'PENDENTE', canal: 'WHATSAPP', nota: 'Primeiro contato' })
  })
  // 3 negociações de valor alto paradas (risco alto).
  ;[18, 24, 28].forEach((dias, i) => follows.push({ usuarioId: U, leadId: oNeg[7 + i].id, vendedorId: paula.id, agendadoPara: atras(dias), status: 'PENDENTE', canal: 'LIGACAO', nota: 'Retomar proposta' }))
  // 4 ligações para hoje (abordados) e 6 follows nos próximos dias (negociações).
  for (let i = 0; i < 4; i++) ligacoes.push({ usuarioId: U, leadId: cAbord[i].id, vendedorId: paula.id, agendadaPara: as(hoje, 17, 30 + i * 5), status: 'PENDENTE', instrucao: 'Levantar a condição de pagamento' })
  for (let i = 0; i < 6; i++) follows.push({ usuarioId: U, leadId: cNeg[i].id, vendedorId: paula.id, agendadoPara: new Date(as(hoje, 10).getTime() + (i + 1) * DIA), status: 'PENDENTE', canal: 'WHATSAPP', nota: 'Mandar a simulação' })

  // ---------- Quem teve interação nos últimos 14 dias (28 ativos) e o restante da atividade ----------
  const interagidos = [...cNeg, ...oNeg, ...cAbord.slice(0, 10)]
  const fechados = [...grupo('C_vend'), ...grupo('C_perd'), ...grupo('O_vend'), ...grupo('O_perd')]
  const antigos = [...oNeg, ...grupo('O_abord'), ...grupo('O_vend'), ...grupo('O_perd')]
  // Atraso de cada ação: lead que avançou foi atendido no dia; o que não avançou, com dias de atraso.
  const lentos = new Set(cNeg.slice(6).map(l => l.id))
  const atrasoDe = (l: L) => (convertido(l.grupo) ? (lentos.has(l.id) ? 3 : 0.05) : 2 + Math.floor(rnd() * 12))

  // Conversas no WhatsApp do sistema: uma por lead interagido (para as mensagens e a primeira resposta).
  const assistente = await db.assistenteComercial.create({ data: { vendedorId: paula.id, status: 'CONECTADO' } })
  const conversaDo = new Map<string, string>()
  const conversas: Prisma.AssistenteConversaCreateManyInput[] = []
  interagidos.forEach((l, i) => { const id = randomUUID(); conversaDo.set(l.id, id); conversas.push({ id, assistenteId: assistente.id, tipo: 'LEAD', nomeContato: `Cliente ${i + 1}`, numeroContato: `5591988${String(10000 + i)}`, leadId: l.id, status: 'ASSUMIDA' }) })
  // Dois clientes esperando a primeira resposta agora.
  cAbord.slice(10, 12).forEach((l, i) => conversas.push({ id: randomUUID(), assistenteId: assistente.id, tipo: 'LEAD', nomeContato: `Aguardando ${i + 1}`, numeroContato: `5591977${String(10000 + i)}`, leadId: l.id, status: 'AGUARDANDO_VENDEDOR', aguardandoVendedorEm: new Date(agora.getTime() - (35 + i * 20) * 60e3) }))
  await db.assistenteConversa.createMany({ data: conversas })
  const mensagens: Prisma.AssistenteMensagemCreateManyInput[] = []

  // Primeira resposta humana (12 conversas nos últimos dias): mediana 21,5 min → nota 57; 1 de 12 no SLA de 5 min.
  const tempos = [4, 7, 10, 14, 17, 20, 23, 24, 33, 48, 70, 95]
  const respostaPorDia = new Map<string, number>()
  tempos.forEach((min, i) => {
    // Janela da resposta = 7 dias corridos: as conversas caem nos 5 dias úteis mais recentes.
    const dia = d7[2 + (i % 5)], conv = conversaDo.get(interagidos[i].id)!
    const contato = as(dia, 9, 0), resposta = new Date(contato.getTime() + min * 60e3)
    mensagens.push({ conversaId: conv, remetente: 'CONTATO', texto: 'Oi, tenho interesse na moto', enviadaEm: contato, criadoEm: contato })
    mensagens.push({ conversaId: conv, remetente: 'VENDEDOR', texto: 'Oi! Já te passo as condições.', enviadaEm: resposta, criadoEm: resposta, primeiraRespostaHumana: true })
    respostaPorDia.set(dia, (respostaPorDia.get(dia) ?? 0) + 1)
  })

  // Follow-up no prazo: na janela, 5 feitos no prazo e 3 feitos com atraso (+ 4 vencidos sem fazer) = 5/12 = 42%.
  const followsPorDia = new Map<string, number>()
  for (let i = 0; i < 8; i++) {
    const l = interagidos[12 + i], venc = as(d7[i % 5], 10)
    const feito = i < 5 ? as(d7[i % 5], 9, 30) : as(d7[(i % 5) + 2], 11)
    follows.push({ usuarioId: U, leadId: l.id, vendedorId: paula.id, agendadoPara: venc, status: 'FEITO', feitoEm: feito, resultado: i < 5 ? 'Falei com o cliente' : 'Respondeu depois', canal: 'WHATSAPP' })
    const dia = F.diaLocal(feito); followsPorDia.set(dia, (followsPorDia.get(dia) ?? 0) + 1)
  }

  // Atividade por dia útil: últimos 7 dias = 155 ações (22,1/dia → 74 contra a meta 30);
  // 30 dias: 19 dias produtivos (≥ 60% da meta) → constância 63%.
  const ultimos7 = [24, 21, 23, 22, 20, 23, 22]
  const produtivosAntes = new Set([0, 2, 3, 5, 7, 8, 10, 12, 14, 16, 18, 20])
  d30.forEach((dia, idx) => {
    const ehUltimos7 = idx >= 23
    const total = ehUltimos7 ? ultimos7[idx - 23] : produtivosAntes.has(idx) ? 20 : 9
    const jaContadas = (respostaPorDia.get(dia) ?? 0) + (followsPorDia.get(dia) ?? 0)
    const recente = as(dia, 12).getTime() >= limite14
    const pool = recente ? [...interagidos, ...fechados] : antigos
    const mensagensDia = ehUltimos7 ? 4 : 0
    let k = Math.floor(rnd() * pool.length)
    for (let a = 0; a < total - jaContadas; a++) {
      const l = pool[k % pool.length]; k++
      const quando = as(dia, 8 + (a % 9), 15 + (a * 7) % 40)
      if (a < mensagensDia && conversaDo.has(l.id)) {
        mensagens.push({ conversaId: conversaDo.get(l.id)!, remetente: 'VENDEDOR', texto: 'Seguem as fotos e a simulação.', enviadaEm: quando, criadoEm: quando })
      } else {
        ligacoes.push({ usuarioId: U, leadId: l.id, vendedorId: paula.id, agendadaPara: new Date(quando.getTime() - atrasoDe(l) * DIA), status: 'FEITA', registradaEm: quando, registradaPor: 'Paula Exemplo', registradaPorId: paula.id, resultado: a % 3 ? 'NAO_ATENDEU' : 'ATENDEU', duracaoSeg: a % 3 ? null : 180, resumo: a % 3 ? null : 'Conversou sobre a condição' })
      }
    }
  })
  // Perdidos da coorte tiveram tentativas com atraso antes de serem perdidos (alimenta a correlação).
  grupo('C_perd').forEach((l, i) => ligacoes.push({ usuarioId: U, leadId: l.id, vendedorId: paula.id, agendadaPara: new Date(l.criadoEm.getTime() + H), status: 'FEITA', registradaEm: new Date(l.criadoEm.getTime() + (6 + i) * DIA), registradaPor: 'Paula Exemplo', registradaPorId: paula.id, resultado: 'NAO_ATENDEU' }))

  // ---------- Outras 4 pessoas (percentil anônimo e visão Equipe) ----------
  const outros = [['Rafael Exemplo', 30, 0.75], ['Bruna Exemplo', 24, 0.55], ['Diego Exemplo', 12, 0.35], ['Lia Exemplo', 20, 0.6]] as const
  for (const [nome, porDia, abordado] of outros) {
    const v = await vendedor(nome, 'VENDEDOR', nome.split(' ')[0].toLowerCase() + '.exemplo', 200)
    const ids: string[] = []
    const linhas: Prisma.LeadCreateManyInput[] = []
    for (let i = 0; i < 14; i++) {
      const id = randomUUID(); ids.push(id)
      const avancou = i < Math.round(14 * abordado)
      linhas.push({ id, usuarioId: U, vendedorId: v.id, nomeCliente: `${nome.split(' ')[0]} cliente ${i + 1}`, telefone: `9197${String(200000 + i)}`, modeloInteresse: MOTOS[i % MOTOS.length], valorNegociacao: 15000, etapa: avancou ? (i < 4 ? 'NEGOCIACAO' : 'ABORDADO') : 'LEAD', estagio: avancou ? (i < 4 ? 'NEGOCIACAO' : 'ABORDADO') : 'LEAD', criadoEm: atras(2 + i), entrouNaEtapaEm: atras(1 + (i % 5)), origem: 'EXEMPLO_HOME' })
    }
    await db.lead.createMany({ data: linhas })
    const lig: Prisma.LigacaoTarefaCreateManyInput[] = []
    d30.forEach((dia, idx) => {
      const total = idx % 4 === 0 ? Math.round(porDia / 2) : porDia
      for (let a = 0; a < total; a++) {
        const quando = as(dia, 8 + (a % 9), (a * 11) % 55)
        lig.push({ usuarioId: U, leadId: ids[a % ids.length], vendedorId: v.id, agendadaPara: quando, status: 'FEITA', registradaEm: quando, registradaPor: nome, registradaPorId: v.id, resultado: 'NAO_ATENDEU' })
      }
    })
    for (let i = 0; i < 5; i++) lig.push({ usuarioId: U, leadId: ids[i], vendedorId: v.id, agendadaPara: atras(i + 1), status: 'PENDENTE' })
    await db.ligacaoTarefa.createMany({ data: lig })
  }

  await db.leadFollow.createMany({ data: follows })
  await db.ligacaoTarefa.createMany({ data: ligacoes })
  await db.assistenteMensagem.createMany({ data: mensagens })

  // ---------- Retrato diário dos últimos 30 dias (tendência, mudança na semana e projeção) ----------
  // A série desce de ~70 para ~63; há 7 dias o follow-up estava em 55 (a queda aparece na "Mudança").
  const retratos: Prisma.HomeScoreDiaCreateManyInput[] = []
  for (let k = 30; k >= 1; k--) {
    const dia = F.diaLocal(atras(k)), t = (30 - k) / 29
    const eixos = {
      atividade: Math.round(80 - 6 * t), resposta: Math.round(66 - 5 * t), follow_up: Math.round(62 - 14 * t),
      conversao: Math.round(70 - 2 * t), organizacao: Math.round(60 - 3 * t), constancia: Math.round(70 - 6 * t),
    }
    const sc = F.scoreDe(eixos)
    retratos.push({ usuarioId: U, vendedorId: paula.id, dia, score: sc.score, eixos })
  }
  // Retrato diário da equipe inteira (visão Equipe do gestor): série um pouco abaixo da Paula.
  for (let k = 30; k >= 1; k--) {
    const dia = F.diaLocal(atras(k)), t = (30 - k) / 29
    const eixos = { atividade: Math.round(76 - 4 * t), resposta: Math.round(62 - 4 * t), follow_up: Math.round(58 - 10 * t), conversao: Math.round(58 - 3 * t), organizacao: Math.round(68 - 2 * t), constancia: Math.round(64 - 5 * t) }
    retratos.push({ usuarioId: U, vendedorId: chaveEquipe(U), dia, score: F.scoreDe(eixos).score, eixos })
  }
  await db.homeScoreDia.createMany({ data: retratos })

  return {
    usuarioId: U, paulaId: paula.id, gestorId: gestor.id,
    logins: [
      { papel: 'Dono (visão Equipe)', email: loja.email, senha },
      { papel: 'Gestor (Eu | Equipe)', email: gestor.email!, senha },
      { papel: 'Vendedora (cenário de referência)', email: paula.email!, senha },
    ],
  }
}
