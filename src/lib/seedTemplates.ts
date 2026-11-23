import type { TemplateCategory } from '../types.ts';

export interface SeedTemplateDef {
  name: string;
  category: TemplateCategory;
  body: string;
  commercialGoal: string;
  variables: string[];
}

export const SEED_MESSAGE_TEMPLATES: SeedTemplateDef[] = [
  // =========================================================================
  // 1. Abordagem inicial (6 modelos)
  // =========================================================================
  {
    name: 'Abertura Direta Google Maps',
    category: 'Abordagem inicial',
    commercialGoal: 'Iniciar conversa natural citando empresa e cidade sem parecer automático.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa', 'cidade'],
    body: '{{saudacao}}, {{nome_contato}}! Tudo bem? Encontrei a {{nome_empresa}} em {{cidade}} e queria saber rapidamente se é você quem cuida do atendimento e parcerias comerciais por aí.',
  },
  {
    name: 'Contato Rápido Decisor',
    category: 'Abordagem inicial',
    commercialGoal: 'Confirmar o responsável comercial pelo WhatsApp logo na primeira mensagem.',
    variables: ['saudacao', 'nome_empresa', 'segmento'],
    body: '{{saudacao}}! Aqui é da Pixel Graphics. Tudo certo na {{nome_empresa}}? Falo com o responsável pelo setor comercial de {{segmento}}?',
  },
  {
    name: 'Abertura Leve por Segmento',
    category: 'Abordagem inicial',
    commercialGoal: 'Gerar resposta rápida perguntando sobre captação no segmento.',
    variables: ['saudacao', 'nome_contato', 'segmento', 'cidade'],
    body: '{{saudacao}}, {{nome_contato}}! Tenho conversado com empresas de {{segmento}} em {{cidade}} e chamou atenção o trabalho da {{nome_empresa}}. Posso te fazer uma pergunta rápida?',
  },
  {
    name: 'Sondagem de Canal Digital',
    category: 'Abordagem inicial',
    commercialGoal: 'Abrir diálogo perguntando por onde chegam novos clientes hoje.',
    variables: ['saudacao', 'nome_empresa', 'nome_vendedor'],
    body: '{{saudacao}}! Me chamo {{nome_vendedor}}. Vi a {{nome_empresa}} aqui na busca e fiquei curioso: hoje novos clientes chegam mais por indicação ou pelo Google?',
  },
  {
    name: 'Abertura Curta Sem Formalidade',
    category: 'Abordagem inicial',
    commercialGoal: 'Maximizar taxa de leitura e resposta inicial com frase curta.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Tudo bem por aí na {{nome_empresa}}? Consegue falar 1 minutinho pelo WhatsApp hoje?',
  },
  {
    name: 'Pesquisa Local de Mercado',
    category: 'Abordagem inicial',
    commercialGoal: 'Engajar empresários locais com pergunta consultiva simples.',
    variables: ['saudacao', 'nome_empresa', 'cidade', 'segmento'],
    body: '{{saudacao}}, pessoal da {{nome_empresa}}! Vi que vocês atuam com {{segmento}} em {{cidade}}. Vocês estão aceitando novos projetos/clientes este mês?',
  },

  // =========================================================================
  // 2. Apresentação comercial (6 modelos)
  // =========================================================================
  {
    name: 'Apresentação Consultiva Pixel Graphics',
    category: 'Apresentação comercial',
    commercialGoal: 'Apresentar a empresa e especialidade de forma objetiva.',
    variables: ['saudacao', 'nome_contato', 'nome_vendedor', 'servico', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Aqui é {{nome_vendedor}}, da equipe comercial. Trabalhamos com {{servico}} focado em transformar visitas do Google em clientes no WhatsApp da {{nome_empresa}}.',
  },
  {
    name: 'Apresentação Direta de Valor',
    category: 'Apresentação comercial',
    commercialGoal: 'Mostrar o foco em resultados e credibilidade comercial.',
    variables: ['saudacao', 'nome_empresa', 'segmento', 'servico'],
    body: '{{saudacao}}! Ajudamos empresas de {{segmento}} como a {{nome_empresa}} a ganharem mais autoridade e pedidos no WhatsApp através de {{servico}} sob medida. Faz sentido conhecer como funciona?',
  },
  {
    name: 'Apresentação com Foco Local',
    category: 'Apresentação comercial',
    commercialGoal: 'Conectar posicionamento na cidade ao serviço oferecido.',
    variables: ['saudacao', 'nome_contato', 'cidade', 'nome_empresa', 'servico'],
    body: '{{saudacao}}, {{nome_contato}}! Atendemos negócios de {{cidade}} que querem ser encontrados antes da concorrência. Hoje estruturamos {{servico}} para empresas como a {{nome_empresa}}.',
  },
  {
    name: 'Cartão de Visitas Digital',
    category: 'Apresentação comercial',
    commercialGoal: 'Explicar em 2 linhas o que fazemos e abrir espaço para interesse.',
    variables: ['saudacao', 'nome_vendedor', 'nome_empresa', 'servico'],
    body: '{{saudacao}}! Sou {{nome_vendedor}}. Desenvolvemos {{servico}} rápido e profissional para empresas que querem atender melhor quem busca no Google. A {{nome_empresa}} já usa uma estrutura assim?',
  },
  {
    name: 'Posicionamento Profissional B2B',
    category: 'Apresentação comercial',
    commercialGoal: 'Posicionar a solução como investimento que paga o próprio retorno.',
    variables: ['saudacao', 'nome_empresa', 'segmento'],
    body: '{{saudacao}}! Nossa especialidade é fortalecer a presença digital de empresas de {{segmento}} para aumentar orçamentos qualificados. Gostaria de ver 2 exemplos práticos aplicados para {{nome_empresa}}?',
  },
  {
    name: 'Introdução de Parceria Comercial',
    category: 'Apresentação comercial',
    commercialGoal: 'Criar conversa de longo prazo sem pressão de venda imediata.',
    variables: ['saudacao', 'nome_contato', 'nome_vendedor', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Aqui é {{nome_vendedor}}. Vi o trabalho da {{nome_empresa}} e queria apresentar rapidinho como ajudamos empresas da região a gerar contatos mais qualificados toda semana.',
  },

  // =========================================================================
  // 3. Prospecção consultiva (6 modelos)
  // =========================================================================
  {
    name: 'Diagnóstico de Presença no Google',
    category: 'Prospecção consultiva',
    commercialGoal: 'Despertar curiosidade mostrando um ponto prático de melhoria no Google.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa', 'cidade'],
    body: '{{saudacao}}, {{nome_contato}}! Pesquisei pelo serviço da {{nome_empresa}} em {{cidade}} hoje e notei um detalhe na forma como clientes encontram vocês. Posso compartilhar rapidinho?',
  },
  {
    name: 'Pergunta sobre Fluxo de Orçamentos',
    category: 'Prospecção consultiva',
    commercialGoal: 'Qualificar volume e origem dos orçamentos recebidos.',
    variables: ['saudacao', 'nome_empresa', 'segmento'],
    body: '{{saudacao}}! Quando alguém procura por {{segmento}} na internet, como faz hoje para pedir um orçamento na {{nome_empresa}}?',
  },
  {
    name: 'Comparativo de Concorrência Local',
    category: 'Prospecção consultiva',
    commercialGoal: 'Mostrar que concorrentes já capturam buscas digitais.',
    variables: ['saudacao', 'nome_contato', 'segmento', 'cidade', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Reparamos que vários clientes procurando {{segmento}} em {{cidade}} acabam clicando nos primeiros links do Google antes de conhecer a {{nome_empresa}}. Vocês já trabalham o Google hoje?',
  },
  {
    name: 'Análise de Velocidade de Atendimento',
    category: 'Prospecção consultiva',
    commercialGoal: 'Investigar gargalo entre clique do cliente e conversa no WhatsApp.',
    variables: ['saudacao', 'nome_empresa', 'nome_vendedor'],
    body: '{{saudacao}}! Sou {{nome_vendedor}}. Na {{nome_empresa}}, quem chega pela internet cai direto no WhatsApp com tudo explicado ou vocês ainda precisam explicar os serviços do zero toda vez?',
  },
  {
    name: 'Auditoria Express Gratuita',
    category: 'Prospecção consultiva',
    commercialGoal: 'Oferecer olhar consultivo rápido para abrir porta de negociação.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Fiz uma leitura rápida da presença digital da {{nome_empresa}} e separei 3 pontos simples que costumam aumentar os pedidos pelo WhatsApp. Quer que eu mande aqui?',
  },
  {
    name: 'Qualificação de Dependência de Rede Social',
    category: 'Prospecção consultiva',
    commercialGoal: 'Identificar empresas dependentes apenas de Instagram ou indicação.',
    variables: ['saudacao', 'nome_empresa', 'segmento'],
    body: '{{saudacao}}! Hoje na {{nome_empresa}}, se um cliente de {{segmento}} não tiver Instagram e buscar no Google pelo nome ou serviço de vocês, o que ele encontra primeiro?',
  },

  // =========================================================================
  // 4. Identificação de necessidades (5 modelos)
  // =========================================================================
  {
    name: 'Sondagem de Gargalo Comercial',
    category: 'Identificação de necessidades',
    commercialGoal: 'Descobrir o maior obstáculo de crescimento atual do lead.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Para eu não falar nada fora da realidade da {{nome_empresa}}: hoje o maior desafio aí é atrair mais clientes novos ou converter melhor quem já pede orçamento?',
  },
  {
    name: 'Investigação de Estrutura Atual',
    category: 'Identificação de necessidades',
    commercialGoal: 'Saber se o lead já tem site ou precisa construir do zero.',
    variables: ['saudacao', 'nome_empresa', 'segmento'],
    body: '{{saudacao}}! Vocês da {{nome_empresa}} já possuem um site institucional próprio ou concentram o atendimento de {{segmento}} só no WhatsApp e redes sociais?',
  },
  {
    name: 'Pergunta de Prioridade Digital',
    category: 'Identificação de necessidades',
    commercialGoal: 'Mapear o que é prioridade nos próximos 30 dias.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Se você pudesse melhorar uma coisa na vitrine online da {{nome_empresa}} este mês, seria aparecer mais no Google ou passar mais confiança para fechar contratos maiores?',
  },
  {
    name: 'Mapeamento de Clientes Ideais',
    category: 'Identificação de necessidades',
    commercialGoal: 'Entender qual serviço/ticket o lead mais quer vender.',
    variables: ['saudacao', 'nome_empresa', 'segmento'],
    body: '{{saudacao}}! Dentro de {{segmento}}, qual serviço ou produto da {{nome_empresa}} traz o melhor retorno hoje e vocês gostariam de vender com mais frequência?',
  },
  {
    name: 'Entendimento de Objeções Passadas',
    category: 'Identificação de necessidades',
    commercialGoal: 'Identificar frustrações anteriores com fornecedores ou marketing.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! A {{nome_empresa}} já tentou fazer divulgação digital antes ou seria a primeira vez estruturando um canal profissional no Google e WhatsApp?',
  },

  // =========================================================================
  // 5. Apresentação de oportunidades (5 modelos)
  // =========================================================================
  {
    name: 'Oportunidade de Busca no Google',
    category: 'Apresentação de oportunidades',
    commercialGoal: 'Mostrar o potencial de capturar clientes com intenção imediata.',
    variables: ['saudacao', 'nome_empresa', 'segmento', 'cidade'],
    body: '{{saudacao}}! Todo dia tem gente em {{cidade}} procurando por {{segmento}} no Google com intenção real de comprar. Estruturar a {{nome_empresa}} para aparecer bem nesse momento traz clientes prontos pro WhatsApp.',
  },
  {
    name: 'Credibilidade para Tickets Maiores',
    category: 'Apresentação de oportunidades',
    commercialGoal: 'Conectar presença profissional ao poder de cobrar mais valor.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Quando um cliente compara duas empresas antes de fechar, a apresentação profissional da {{nome_empresa}} decide quem fecha sem precisar ficar brigando por desconto.',
  },
  {
    name: 'Economia de Tempo no Atendimento',
    category: 'Apresentação de oportunidades',
    commercialGoal: 'Destacar ganho operacional com página clara integrada ao WhatsApp.',
    variables: ['saudacao', 'nome_empresa', 'servico'],
    body: '{{saudacao}}! Com {{servico}} bem montado, o cliente já entende serviços, diferenciais e localização da {{nome_empresa}} antes mesmo de chamar no WhatsApp — o atendimento chega muito mais pronto para fechar.',
  },
  {
    name: 'Captura 24 Horas por Dia',
    category: 'Apresentação de oportunidades',
    commercialGoal: 'Mostrar que o negócio continua gerando pedidos fora do horário comercial.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Mesmo quando a equipe da {{nome_empresa}} fecha no fim do dia, um canal digital bem feito continua apresentando o negócio e capturando solicitações para o dia seguinte.',
  },
  {
    name: 'Diferenciação Imediata na Região',
    category: 'Apresentação de oportunidades',
    commercialGoal: 'Apontar espaço livre entre negócios locais sem site moderno.',
    variables: ['saudacao', 'nome_empresa', 'cidade', 'segmento'],
    body: '{{saudacao}}! Olhando várias empresas de {{segmento}} em {{cidade}}, poucas têm uma apresentação moderna e rápida no celular. A {{nome_empresa}} consegue se destacar rápido nesse cenário.',
  },

  // =========================================================================
  // 6. Oferta de sites (6 modelos)
  // =========================================================================
  {
    name: 'Oferta Site Institucional Pixel Graphics',
    category: 'Oferta de sites',
    commercialGoal: 'Apresentar proposta completa de site institucional com foco em conversão.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Na Pixel Graphics criamos o site profissional da {{nome_empresa}} pronto para celular, com design exclusivo, integração direta com WhatsApp e base otimizada para o Google. Quer que eu te passe as condições?',
  },
  {
    name: 'Oferta Landing Page de Alta Conversão',
    category: 'Oferta de sites',
    commercialGoal: 'Apresentar opção rápida e acessível focada em gerar mensagens no WhatsApp.',
    variables: ['saudacao', 'nome_empresa', 'segmento', 'cidade'],
    body: '{{saudacao}}! Para empresas de {{segmento}} em {{cidade}}, uma Landing Page de Alta Conversão costuma dar resultado rápido: página direta, rápida no celular e focada em levar clientes para o WhatsApp da {{nome_empresa}}. Faz sentido te mostrar o formato?',
  },
  {
    name: 'Proposta Enxuta com Prazo Definido',
    category: 'Oferta de sites',
    commercialGoal: 'Destacar velocidade de entrega e facilidade de aprovação.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! A gente cuida de toda a parte técnica, layout, textos comerciais e botões de WhatsApp do site da {{nome_empresa}}, com entrega em poucos dias úteis. Posso enviar as opções de investimento?',
  },
  {
    name: 'Oferta Personalizada pelo Nicho',
    category: 'Oferta de sites',
    commercialGoal: 'Mostrar que o projeto é adaptado especificamente para o segmento do lead.',
    variables: ['saudacao', 'nome_empresa', 'segmento'],
    body: '{{saudacao}}! Montamos um modelo específico para {{segmento}} onde o cliente vê prova de autoridade, serviços da {{nome_empresa}} e chama direto no WhatsApp em 1 clique. Quer ver os planos disponíveis?',
  },
  {
    name: 'Pacote Site + Estrutura de Orçamentos',
    category: 'Oferta de sites',
    commercialGoal: 'Associar o site diretamente à geração de novos orçamentos.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Nosso pacote de site profissional para a {{nome_empresa}} já sai com SEO inicial para Google, formulário de orçamento e botão WhatsApp rastreável. Posso detalhar valores e parcelamento?',
  },
  {
    name: 'Oferta Comparativa (Landing Page vs Institucional)',
    category: 'Oferta de sites',
    commercialGoal: 'Ajudar o lead a escolher entre duas opções claras de projeto.',
    variables: ['saudacao', 'nome_empresa', 'nome_vendedor'],
    body: '{{saudacao}}! Aqui é {{nome_vendedor}}. Temos dois formatos que atendem muito bem a {{nome_empresa}}: uma página única focada em captação rápida ou o site institucional completo. Qual perfil combina mais com vocês hoje?',
  },

  // =========================================================================
  // 7. Quebra de objeções (6 modelos)
  // =========================================================================
  {
    name: 'Objeção: Já Uso Instagram',
    category: 'Quebra de objeções',
    commercialGoal: 'Mostrar que Instagram e site se complementam para quem pesquisa no Google.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! O Instagram é ótimo para relacionamento, mas quando alguém precisa de um serviço na hora, costuma buscar no Google. Ter um site da {{nome_empresa}} captura justamente quem já quer contratar hoje.',
  },
  {
    name: 'Objeção: Está Caro / Orçamento Apertado',
    category: 'Quebra de objeções',
    commercialGoal: 'Reenquadrar preço como retorno comercial e parcelamento acessível.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Entendo perfeitamente. Por isso parcelamos e entregamos pronto para gerar pedidos: na maioria das empresas como a {{nome_empresa}}, 1 ou 2 clientes novos fechados pelo site já pagam o projeto inteiro.',
  },
  {
    name: 'Objeção: Vou Pensar / Falar com Sócio',
    category: 'Quebra de objeções',
    commercialGoal: 'Facilitar decisão fornecendo resumo claro para alinhamento interno.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Faz super sentido alinhar com calma. Quer que eu te mande um resumo bem direto com escopo, prazo e condições para facilitar essa conversa aí na {{nome_empresa}}?',
  },
  {
    name: 'Objeção: Não Tenho Tempo Agora',
    category: 'Quebra de objeções',
    commercialGoal: 'Remover atrito mostrando que nossa equipe faz o trabalho pesado.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Justamente pensando na rotina corrida da {{nome_empresa}}, você não precisa escrever nada nem mexer em parte técnica — só passa os dados básicos do negócio em 5 minutos e cuidamos de tudo.',
  },
  {
    name: 'Objeção: Medo de Não Ter Retorno',
    category: 'Quebra de objeções',
    commercialGoal: 'Transmitir segurança técnica e foco em conversão real no WhatsApp.',
    variables: ['saudacao', 'nome_empresa', 'segmento'],
    body: '{{saudacao}}! Faz todo sentido ter cautela. Diferente de site genérico, nossa estrutura para {{segmento}} é desenhada para celular com carregamento rápido, clareza na oferta e botão direto pro WhatsApp da {{nome_empresa}}.',
  },
  {
    name: 'Objeção: Já Tive Site Antigo / Lento',
    category: 'Quebra de objeções',
    commercialGoal: 'Diferenciar tecnologia moderna responsiva de sites antigos sem resultado.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Muita empresa já se frustrou com site lento ou parado no tempo. Hoje fazemos tudo leve para celular e pensado para conversão da {{nome_empresa}}, sem mensalidade obrigatória presa a alterações simples.',
  },

  // =========================================================================
  // 8. Follow-up (5 modelos)
  // =========================================================================
  {
    name: 'Follow-up Leve 24h',
    category: 'Follow-up',
    commercialGoal: 'Retomar contato amigavelmente sem soar insistente.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Passando rapidinho para saber se você conseguiu dar uma olhada na mensagem anterior sobre a {{nome_empresa}}. Ficou alguma dúvida que eu possa esclarecer?',
  },
  {
    name: 'Follow-up com Benefício Prático',
    category: 'Follow-up',
    commercialGoal: 'Reabrir conversa agregando um novo ângulo de valor.',
    variables: ['saudacao', 'nome_empresa', 'cidade'],
    body: '{{saudacao}}! Lembrei da {{nome_empresa}} porque estamos fechando novos projetos para empresas de {{cidade}} esta semana. Ainda faz sentido conversarmos sobre melhorar a captação pelo Google?',
  },
  {
    name: 'Follow-up Pós-Envio de Proposta',
    category: 'Follow-up',
    commercialGoal: 'Verificar recebimento de valores e destravar dúvidas.',
    variables: ['saudacao', 'nome_contato', 'nome_vendedor'],
    body: '{{saudacao}}, {{nome_contato}}! Aqui é {{nome_vendedor}}. Conseguiu avaliar as condições que enviei? Se precisar ajustar algum detalhe do escopo ou forma de pagamento, me avisa por aqui.',
  },
  {
    name: 'Check-in de Prioridade Semanal',
    category: 'Follow-up',
    commercialGoal: 'Descobrir o melhor timing para o lead.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Tudo tranquilo na {{nome_empresa}}? Só para alinhar minha agenda: você prefere retomar esse tema esta semana ou prefere que eu te procure no próximo mês?',
  },
  {
    name: 'Follow-up Pergunta Única de Encerramento',
    category: 'Follow-up',
    commercialGoal: 'Provocar resposta honesta de leads silenciosos.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Para eu não ficar te mandando mensagens sem necessidade: melhorar a presença digital da {{nome_empresa}} ainda está nos planos ou deixaram para outro momento?',
  },

  // =========================================================================
  // 9. Recuperação de interessados (5 modelos)
  // =========================================================================
  {
    name: 'Retomada de Lead Morno',
    category: 'Recuperação de interessados',
    commercialGoal: 'Reaquecer contatos que demonstraram interesse mas esfriaram.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Tudo bem? Um tempo atrás conversamos sobre estruturar o canal digital da {{nome_empresa}}. Como estão os planos por aí agora?',
  },
  {
    name: 'Reabertura por Novas Vagas na Agenda',
    category: 'Recuperação de interessados',
    commercialGoal: 'Usar disponibilidade real de entrega para reativar interessado.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Abriu janela de produção para essa semana na Pixel Graphics e lembrei do projeto da {{nome_empresa}}. Quer aproveitar para tirar do papel ainda este mês?',
  },
  {
    name: 'Alternativa Mais Enxuta para Retomada',
    category: 'Recuperação de interessados',
    commercialGoal: 'Oferecer porta de entrada menor para quem travou no escopo maior.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Pensando no que conversamos antes sobre a {{nome_empresa}}: podemos começar com uma página focada de entrada mais leve e depois expandir conforme o retorno. Faz sentido para vocês?',
  },
  {
    name: 'Reativação com Pergunta de Cenário',
    category: 'Recuperação de interessados',
    commercialGoal: 'Descobrir o que mudou no negócio desde a última conversa.',
    variables: ['saudacao', 'nome_empresa', 'segmento'],
    body: '{{saudacao}}! Faz um tempinho que falamos. O movimento de clientes em {{segmento}} na {{nome_empresa}} melhorou ou ainda sentem falta de mais contatos chegando pelo Google?',
  },
  {
    name: 'Convite para Revisão Rápida da Proposta',
    category: 'Recuperação de interessados',
    commercialGoal: 'Atualizar interesse antigo sem pressão.',
    variables: ['saudacao', 'nome_contato', 'nome_vendedor'],
    body: '{{saudacao}}, {{nome_contato}}! Aqui é {{nome_vendedor}} novamente. Se o momento agora estiver melhor para avançarmos com a proposta que desenhamos antes, posso atualizar tudo para você em minutos.',
  },

  // =========================================================================
  // 10. Fechamento de vendas (5 modelos)
  // =========================================================================
  {
    name: 'Fechamento por Escolha Direta',
    category: 'Fechamento de vendas',
    commercialGoal: 'Conduzir decisão entre duas opções claras de plano.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Para a {{nome_empresa}} começar já essa semana, o que faz mais sentido para você fechar hoje: a Landing Page de Alta Conversão ou o Site Institucional Completo?',
  },
  {
    name: 'Fechamento por Próximo Passo Simples',
    category: 'Fechamento de vendas',
    commercialGoal: 'Tornar o sim imediato e sem burocracia.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Podemos aprovar o projeto da {{nome_empresa}} por aqui mesmo? Se der o ok, já te passo a confirmação do escopo e o briefing rapidinho de 5 minutos para iniciarmos.',
  },
  {
    name: 'Fechamento por Segurança e Prazo',
    category: 'Fechamento de vendas',
    commercialGoal: 'Reforçar entrega e condições 50/50 na hora da decisão.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Lembrando que trabalhamos com 50% na aprovação e 50% só na entrega do site publicado, dentro de 7 a 12 dias úteis. Podemos reservar a criação do site da {{nome_empresa}} hoje?',
  },
  {
    name: 'Fechamento Consultivo Final',
    category: 'Fechamento de vendas',
    commercialGoal: 'Resumir necessidade + solução + convite à contratação.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Pelo que alinhamos, a {{nome_empresa}} precisa justamente ganhar autoridade no Google e direcionar clientes prontos pro WhatsApp. Vamos oficializar o projeto hoje para você já colher resultado nas próximas semanas?',
  },
  {
    name: 'Confirmação de Dados para Início',
    category: 'Fechamento de vendas',
    commercialGoal: 'Validar fechamento solicitando dados iniciais do projeto.',
    variables: ['saudacao', 'nome_contato', 'nome_empresa'],
    body: '{{saudacao}}, {{nome_contato}}! Para já deixarmos a ordem de produção da {{nome_empresa}} pronta hoje, me confirma só qual forma de pagamento prefere (à vista ou parcelado) e o melhor e-mail para envio do resumo?',
  },
];
