'use client'

// Configurações → Meu ARIES (18/12, pedido do João): tudo que ajusta o seu agente e os atalhos do dia a dia
// saiu da visão geral do Pergunte e mora aqui — perguntas rápidas, anotações, atalhos da Inteligência,
// anotações que ensinam, a ponte com o Muse pessoal e como o ARIES responde. Vale para todos os papéis:
// cada um vê só o que é seu.
import { abaPorChave } from '@/lib/abasAries'
import { useProLaboreAuth } from '@/lib/proLaboreAuth'
import { Cabecalho, Detalhes } from '../_padrao/Padrao'
import { AnotacoesPainel, AtalhosInteligencia, PerguntasRapidasPainel } from '../_padrao/PaineisAries'
import { AnotacoesQueEnsinam, PonteMusePessoal } from '../pergunte/AgentePessoal'

export default function MeuAriesPage() {
  const aba = abaPorChave('meu-aries')!
  // Social Media (18/12): só as perguntas rápidas e as próprias anotações; o resto é do painel da equipe.
  const sm = useProLaboreAuth().usuario?.papel === 'SOCIAL_MEDIA'
  if (sm) return (
    <div className="ar-meu-aries">
      <Cabecalho aba={aba} />
      <div className="ar-ma-grade"><PerguntasRapidasPainel /><AnotacoesPainel /></div>
    </div>
  )
  return (
    <div className="ar-meu-aries">
      <Cabecalho aba={aba} />
      <div className="ar-ma-grade">
        <PerguntasRapidasPainel />
        <AnotacoesPainel />
        <AtalhosInteligencia />
      </div>
      <div className="ar-ma-coluna">
        <AnotacoesQueEnsinam />
        <PonteMusePessoal />
          <Detalhes titulo="Como o ARIES responde">
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>Sobre a sua operação (leads, vendas, metas, estoque, atividades, conhecimento comercial, recomendações), o ARIES consulta a Central de Conhecimento na hora e não inventa números: se não encontrar, diz que não sabe e onde procurar.</li>
              <li>Cada resposta mostra de onde veio (fonte, tipo de dado, hora da última atualização e o link da tela) e avisa quando a fonte pode estar desatualizada.</li>
              <li>A IA nunca vê nem calcula valores em R$, custos, margens, CPF ou data de nascimento: ela escreve com espaços reservados e o sistema preenche os valores reais. Conversas e notas da negociação entram mascaradas e no seu escopo. Anotações pessoais só ensinam seu agente se você ligar em “Ensinar ao ARIES”, com resumo mascarado; desligar pausa e apagar remove o aprendizado.</li>
              <li>Ele conhece o seu dia: briefing, gargalos medidos, plano, fila, memória e o playbook da semana. Só os seus (o dono vê os da equipe). Pergunte “por onde eu começo hoje?” ou “onde estou travando?”. Para ele guardar algo, escreva “lembre que …”.</li>
              <li>Diretivas do Ultron ficam na <a href="/pro-labore/central-ultron">Central Ultron</a>: têm precedência operacional, o seu agente lê e confirma recebimento/conclusão, e informação do sistema ele busca primeiro no ARIES/Ultron.</li>
              <li>Você só recebe o que já pode ver nas suas telas. O vendedor e o SDR veem só os próprios clientes e vendas; a equipe aparece só como média, sem nomes.</li>
              <li>Sobre qualquer outro assunto, responde como um chat e busca na internet quando precisa de algo atual, mostrando as fontes. Achou uma resposta errada? Marque: ela vai para o dono revisar.</li>
            </ul>
          </Detalhes>
      </div>
    </div>
  )
}
