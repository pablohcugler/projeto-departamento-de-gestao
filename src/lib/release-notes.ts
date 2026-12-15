export const VERSAO_SISTEMA = "1.0.82";

export type NotaVersao = {
  versao: string;
  data: string;
  titulo: string;
  descricao: string;
  itens: string[];
};

export const HISTORICO_ATUALIZACOES: NotaVersao[] = [
  {
    versao: "1.0.82",
    data: "15/12/2026",
    titulo: "Importação de relatórios de saldo JL Soft",
    descricao: "A importação em lote reconhece relatórios de saldo disponível para Ata de Registro de Preços, separando saldo informado de quantidade originalmente contratada.",
    itens: [
      "Extrai o número após o rótulo Ata, sem confundir com a Sequência do pregão.",
      "Reconhece códigos de produto com sufixos, unidades como M3 e itens com saldo zero.",
      "Grava Qtd. Saldo como saldo disponível com a data de emissão do relatório; quantidade contratada permanece não informada.",
      "Permite deixar em branco os campos 1Doc que não constam do relatório e exige escolher setor/classificação.",
      "Sinaliza que o objeto é uma sugestão pelo nome do arquivo e precisa ser revisado.",
      "Evita duplicidade por número da Ata ou número do processo dentro do setor.",
    ],
  },
  {
    versao: "1.0.81",
    data: "11/12/2026",
    titulo: "Ajustes no painel e na conferência de intercorrências",
    descricao: "Reduz a altura do banner inicial, leva o alerta da unidade para o rodapé e organiza os registros encerrados por servidor e evento com exportação própria em PDF.",
    itens: [
      "Banner de boas-vindas mais compacto, com conteúdo alinhado ao centro vertical.",
      "Aviso de conferência agrupado no rodapé junto ao lembrete geral.",
      "RH abre listas agrupadas por servidor e tipo de evento e pode gerar o PDF da unidade.",
    ],
  },

  {
    versao: "1.0.80",
    data: "11/12/2026",
    titulo: "Brasão translúcido na tela de acesso",
    descricao: "Restaura a apresentação original da tela de acesso, com o brasão municipal em destaque suave e transparente ao fundo.",
    itens: [
      "Remove a composição 3D central e os cartões flutuantes desta tela.",
      "Mantém a chamada principal e os cartões promocionais removidos conforme solicitado.",
      "Preserva o formulário de acesso e a identidade visual global dos módulos.",
    ],
  },

  {
    versao: "1.0.79",
    data: "11/12/2026",
    titulo: "Linguagem visual premium em todos os módulos",
    descricao: "Leva o acabamento em camadas da tela de acesso para o painel, módulos e subtelas, com superfícies mais refinadas, controles consistentes e navegação com maior profundidade.",
    itens: [
      "Aplica tratamento visual compartilhado a cabeçalhos, cartões, tabelas, formulários, menus e janelas.",
      "Mantém o layout responsivo, os estados de foco e a preferência por movimento reduzido.",
      "Remove da entrada o texto e os três cartões exibidos no anexo.",
    ],
  },

  {
    versao: "1.0.78",
    data: "12/12/2026",
    titulo: "Cartões de módulos compactos e minimalistas",
    descricao: "Redesenha os cartões da tela inicial com menor altura, superfície neutra, tipografia compacta e acentos cromáticos discretos por módulo.",
    itens: [
      "Remove gradientes intensos, ilustrações decorativas ampliadas e excesso de elementos visuais.",
      "Mantém uma identidade de cor por módulo em ícones, filetes e ações.",
      "Ajusta a grade para diferentes larguras de tela e preserva ações, estados de acesso e permissões.",
    ],
  },
  {
    versao: "1.0.77",
    data: "12/12/2026",
    titulo: "Reformulação visual integrada dos módulos",
    descricao: "Atualiza a linguagem visual da área interna do Gestão em Saúde com identidade mais limpa, tipografia nativa, superfícies refinadas e componentes padronizados.",
    itens: [
      "Unifica botões, campos, seletores, abas, cartões, etiquetas de status e diálogos.",
      "Refina tabelas, divisórias, sombras, bordas, foco de teclado e interações.",
      "Aprimora o tratamento visual nos temas claro e escuro e em telas menores.",
      "Preserva fluxos de autenticação, permissões, dados e regras de negócio.",
    ],
  },
  {
    versao: "1.0.76",
    data: "12/12/2026",
    titulo: "Landing page minimalista com brasão institucional",
    descricao: "Remove o texto de apresentação, os cartões de funcionalidades e a linha inferior da área esquerda da tela de acesso, substituindo-os por uma marca d'água ampla do brasão municipal com alta transparência.",
    itens: [
      "Mantém o cartão de autenticação e a identificação institucional no cabeçalho.",
      "Aplica o brasão como elemento visual discreto, com opacidade reduzida e responsividade.",
    ],
  },
  {
    versao: "1.0.75",
    data: "12/12/2026",
    titulo: "Nova experiência de acesso institucional",
    descricao: "Redesenha a tela inicial de autenticação com identidade da Prefeitura, apresentação dos principais eixos da plataforma e formulário de acesso responsivo.",
    itens: [
      "Adota layout editorial premium, fundo azul profundo, acentos em verde-petróleo e cartão de login claro.",
      "Mantém autenticação por e-mail ou CPF e o fluxo de sessão existente.",
      "Melhora a adaptação para telas pequenas e a hierarquia visual.",
    ],
  },
  {
    versao: "1.0.74",
    data: "11/12/2026",
    titulo: "Paleta exclusiva para cada módulo do painel",
    descricao: "Diferencia o cartão de Registro de Intercorrência com tons de magenta/fúcsia, eliminando a repetição da família violeta usada em Ofícios.",
    itens: [
      "Mantém Ofícios em violeta e aplica magenta/fúcsia ao Registro de Intercorrência.",
      "Preserva os demais tons já distintos dos módulos do painel.",
    ],
  },
  {
    versao: "1.0.73",
    data: "11/12/2026",
    titulo: "Cadastro simplificado do saldo inicial do banco de horas",
    descricao: "O lançamento inicial passa a perguntar diretamente se o servidor tem horas devendo ou horas sobrando, sem o seletor genérico de tipo de saldo.",
    itens: [
      "Apresenta duas opções visuais para caracterizar o saldo inicial.",
      "Identifica o lançamento no extrato como saldo inicial do servidor e mantém a entrada em horas e minutos.",
    ],
  },
  {
    versao: "1.0.72",
    data: "11/12/2026",
    titulo: "Banco de horas com saldo e extrato individual",
    descricao: "Adiciona tela por subsetor para consultar saldos de horas devedoras e de compensação, realizar lançamentos manuais e acompanhar o extrato de cada servidor.",
    itens: [
      "Permite lançamentos manuais em horas e minutos, com observação e identificação do responsável.",
      "Reposições aceitas abatêm horas devedoras e ocorrências de horas a compensar aceitas creditam o saldo para folga futura.",
      "Os lançamentos e a alteração do status da intercorrência são realizados na mesma transação do banco de dados.",
      "Importa no extrato os créditos históricos de horas a compensar que já estavam conferidos.",
    ],
  },
  {
    versao: "1.0.71",
    data: "11/12/2026",
    titulo: "Orientações específicas para reposição e esquecimento",
    descricao: "O formulário orienta que a reposição gera horas para compensação de horas devedoras e que, no esquecimento, seja informado apenas o horário esquecido.",
    itens: [
      "Diferencia o texto explicativo do total calculado para Reposição.",
      "Acrescenta uma observação diretamente abaixo do campo de horário em Esquecimento.",
    ],
  },
  {
    versao: "1.0.70",
    data: "11/12/2026",
    titulo: "Ação simplificada na lista de intercorrências",
    descricao: "Remove o botão Analisar e apresenta apenas a ação Conferir para registros pendentes; após a validação, permanece somente o status Conferido.",
    itens: [
      "A lista do responsável fica mais limpa e reduz ações redundantes.",
      "Registros não aceitos continuam identificados pelo status correspondente.",
    ],
  },
  {
    versao: "1.0.69",
    data: "11/12/2026",
    titulo: "Destaque visual dos status das intercorrências",
    descricao: "A lista dos subsetores passa a exibir linhas ultrafinas, com fundo amarelo suave para pendentes, verde para conferidos e vermelho discreto para não aceitos.",
    itens: [
      "Reduz o espaçamento vertical e mantém divisórias sutis entre as ocorrências.",
      "Aplica cores leves de status com suporte aos temas claro e escuro.",
    ],
  },
  {
    versao: "1.0.68",
    data: "11/12/2026",
    titulo: "Histórico por servidor e lista refinada de intercorrências",
    descricao: "A lista da unidade utiliza linhas mais compactas, apresenta o momento do envio e permite consultar todas as intercorrências do servidor na competência selecionada.",
    itens: [
      "Adota divisórias discretas e hierarquia visual mais limpa na conferência por subsetor.",
      "O nome do servidor abre o histórico da competência, com acesso aos detalhes de cada registro.",
    ],
  },
  {
    versao: "1.0.67",
    data: "11/12/2026",
    titulo: "Separação das telas de RH e responsáveis por subsetor",
    descricao: "O painel completo de conferência e cadastro fica restrito à lotação de Recursos Humanos; responsáveis de subsetor visualizam a lista de registros da própria lotação e competência.",
    itens: [
      "A identificação do painel considera a lotação RH, sem converter automaticamente todo administrador do sistema em usuário de RH.",
      "As consultas de registros e encerramentos dos responsáveis são filtradas pelo subsetor vinculado ao perfil.",
    ],
  },

  {
    versao: "1.0.66",
    data: "11/12/2026",
    titulo: "Correções de carregamento em férias e intercorrências",
    descricao: "Corrige definições de campos, leitura de datas e horários e geração de PDF sem alterar dados ou aplicar migrações.",
    itens: ["Ajusta a validação do código nas telas de férias, RH e escala de motoristas."],
  },
  {
    versao: "1.0.65",
    data: "11/12/2026",
    titulo: "Leitura de Secrets pelo contexto Cloudflare do Nitro",
    descricao: "Corrige a origem dos bindings no endpoint público: o preset Cloudflare do Nitro expõe env em request.runtime.cloudflare.env, não como segundo argumento do fetch interno.",
    itens: [
      "Obtém TURNSTILE_SECRET_KEY e SUPABASE_SECRET_KEY do contexto runtime.cloudflare.env da requisição.",
      "Mantém o argumento env explícito como alternativa para outros adaptadores.",
      "Amplia o diagnóstico para indicar se o contexto Cloudflare e seu objeto env chegaram à requisição, sem expor segredos."
    ]
  },
  {
    versao: "1.0.64",
    data: "11/12/2026",
    titulo: "Leitura das Secrets do Worker pelo runtime Node.js",
    descricao: "Adiciona a leitura alternativa das Secrets via process.env e amplia o diagnóstico para identificar a origem do binding.",
    itens: [
      "Lê TURNSTILE_SECRET_KEY e SUPABASE_SECRET_KEY primeiro dos bindings do fetch e depois de process.env.",
      "Usa a compatibilidade nodejs_compat_populate_process_env já habilitada no Wrangler.",
      "O endpoint de diagnóstico informa apenas se cada Secret existe e sua fonte, sem retornar valores privados."
    ]
  },
  {
    versao: "1.0.63",
    data: "11/12/2026",
    titulo: "Correção da publicação com Secrets de runtime",
    descricao: "Remove a checagem de secrets.required que estava bloqueando o deploy do Workers Builds, mantendo os segredos como bindings privados do Worker.",
    itens: [
      "Permite que o Workers Builds publique o código sem exigir que os valores das Secrets sejam passados como variáveis de build.",
      "Mantém as Secrets fora do Git e do bundle do navegador.",
      "Conta com a preservação dos Secrets já existentes no Worker quando eles não são substituídos por novos valores no deploy."
    ]
  },
  {
    versao: "1.0.62",
    data: "11/12/2026",
    titulo: "Disparo inicial do Cloudflare Workers Builds",
    descricao: "Registra a versão de ativação da integração contínua do Worker com o repositório GitHub.",
    itens: [
      "Atualiza a versão do projeto para iniciar a primeira compilação automática da branch main no Cloudflare Workers Builds.",
      "Não altera o fluxo funcional do formulário público de intercorrências."
    ]
  },
  {
    versao: "1.0.61",
    data: "11/12/2026",
    titulo: "Validação obrigatória das Secrets no deploy",
    descricao: "Impede publicar o Worker sem as credenciais privadas obrigatórias do formulário público.",
    itens: [
      "Exige TURNSTILE_SECRET_KEY e SUPABASE_SECRET_KEY durante a publicação do Worker.",
      "Preserva variáveis de ambiente configuradas no painel com keep_vars.",
      "Faz o processo de implantação falhar antecipadamente quando uma Secret obrigatória não estiver vinculada à versão de produção."
    ]
  },
  {
    versao: "1.0.60",
    data: "11/12/2026",
    titulo: "Preparação para implantação contínua no Cloudflare",
    descricao: "Define explicitamente o nome do Worker existente e preserva as variáveis configuradas pelo painel durante novas implantações.",
    itens: [
      "Alinha o nome do Worker ao recurso projeto-departamento-de-gestao já existente no Cloudflare.",
      "Preserva as variáveis de ambiente configuradas no painel por meio de keep_vars.",
      "Prepara o projeto para conexão GitHub em Workers Builds e implantação automática da branch main."
    ]
  },
  {
    versao: "1.0.59",
    data: "11/12/2026",
    titulo: "Diagnóstico seguro das variáveis do Worker",
    descricao: "Adiciona uma verificação pública que informa somente se os bindings necessários estão disponíveis, sem expor valores secretos.",
    itens: [
      "Permite confirmar se o Worker está recebendo a TURNSTILE_SECRET_KEY e a SUPABASE_SECRET_KEY.",
      "Não retorna valores, fragmentos, nomes de usuário ou conteúdo das chaves.",
      "Facilita distinguir erro de configuração do painel de erro na lógica do formulário."
    ]
  },
  {
    versao: "1.0.58",
    data: "11/12/2026",
    titulo: "API pública de intercorrências no Cloudflare Worker",
    descricao: "Move a validação do Turnstile, consulta de CPF e registro para um endpoint seguro do Worker, usando as Secrets já configuradas no Cloudflare.",
    itens: [
      "Valida o token do Turnstile no servidor Cloudflare antes de qualquer consulta ou gravação.",
      "Usa SUPABASE_SECRET_KEY exclusivamente no Worker para acessar as tabelas privadas.",
      "Aplica limite de tentativas por IP e CPF usando a função SQL existente e hashes dos identificadores.",
      "Restringe CORS ao endereço oficial da Prefeitura e ao endereço workers.dev do sistema.",
      "Mantém a checagem de servidor ativo, lotação e competência encerrada antes de registrar."
    ]
  },
  {
    versao: "1.0.57",
    data: "11/12/2026",
    titulo: "Formulário público operado por Edge Function",
    descricao: "Move a validação do Turnstile, consulta de CPF e registro de intercorrências para uma função protegida no Supabase.",
    itens: [
      "Valida o token do Turnstile no servidor Supabase antes de qualquer consulta ou gravação.",
      "Usa service_role somente no runtime da Edge Function para acessar cadastro privado e registros externos.",
      "Aplica limite de tentativas por IP e CPF usando a função SQL já existente e hashes dos identificadores.",
      "Mantém a checagem de servidor ativo, lotação e competência encerrada antes de registrar."
    ]
  },
  {
    versao: "1.0.56",
    data: "11/12/2026",
    titulo: "Ajuste da Site Key copiada do Cloudflare",
    descricao: "Substitui a chave pública do Turnstile pelo valor copiado diretamente do painel do widget.",
    itens: [
      "Corrige um caractere excedente na Site Key integrada ao formulário público.",
      "Mantém a chave secreta e a validação do token exclusivamente no servidor."
    ]
  },
  {
    versao: "1.0.55",
    data: "11/12/2026",
    titulo: "Diagnóstico do erro do widget Turnstile",
    descricao: "Restaura a Site Key conforme a captura do painel e apresenta o código retornado pelo widget quando a Cloudflare rejeita a configuração.",
    itens: [
      "Restaura a sequência exata de sete letras A que aparece no painel do Worker.",
      "Exibe o código numérico do erro Turnstile para distinguir chave inválida, hostname não autorizado ou widget desativado.",
      "Mantém a validação da chave secreta exclusivamente no servidor."
    ]
  },
  {
    versao: "1.0.54",
    data: "11/12/2026",
    titulo: "Correção da Site Key do Turnstile",
    descricao: "Corrige um caractere excedente na chave pública utilizada pelo formulário de intercorrências.",
    itens: [
      "A Site Key do formulário passa a corresponder exatamente ao valor cadastrado no widget da Cloudflare.",
      "Mantém a chave secreta exclusivamente no servidor e a validação Siteverify obrigatória."
    ]
  },
  {
    versao: "1.0.53",
    data: "11/12/2026",
    titulo: "Site Key pública integrada ao formulário",
    descricao: "Remove a dependência de uma chamada de servidor para carregar a chave pública do Turnstile.",
    itens: [
      "O formulário carrega diretamente a Site Key pública no navegador.",
      "A chave secreta do Turnstile continua validada exclusivamente no servidor.",
      "A consulta de CPF deixa de ficar bloqueada por falha na leitura da variável pública."
    ]
  },
  {
    versao: "1.0.52",
    data: "11/12/2026",
    titulo: "Encaminhamento dos bindings do Worker ao servidor",
    descricao: "Encaminha as variáveis recebidas pelo entrypoint do Cloudflare para o contexto utilizado pelas funções de servidor.",
    itens: [
      "Disponibiliza os bindings na propriedade runtime.cloudflare.env da requisição processada pelo Nitro.",
      "Encaminha, no servidor, as credenciais necessárias ao cliente administrativo do Supabase.",
      "Mantém a aplicação compatível com ambientes de servidor que não utilizam bindings Cloudflare."
    ]
  },
  {
    versao: "1.0.51",
    data: "11/12/2026",
    titulo: "Leitura correta das variáveis no Worker",
    descricao: "Corrige a obtenção das variáveis e Secrets do Cloudflare no contexto da requisição Nitro.",
    itens: [
      "Lê as configurações do Turnstile diretamente dos bindings Cloudflare associados à requisição.",
      "Disponibiliza as credenciais privadas do Supabase ao cliente administrativo apenas no servidor.",
      "Mantém process.env como alternativa para ambientes fora do Cloudflare."
    ]
  },
  {
    versao: "1.0.50",
    data: "10/12/2026",
    titulo: "Compatibilidade das variáveis no Cloudflare Worker",
    descricao: "Ajusta o runtime do Worker para disponibilizar as variáveis e Secrets do painel em process.env.",
    itens: [
      "Habilita a compatibilidade Node.js e o preenchimento de process.env com bindings de ambiente.",
      "Permite que a configuração do Turnstile e as credenciais privadas do Supabase sejam lidas pelas funções de servidor sem expô-las ao navegador."
    ]
  },
  {
    versao: "1.0.49",
    data: "07/12/2026",
    titulo: "Ajuste dos controles de portabilidade da escala",
    descricao: "Posiciona a importação na lista de competências e mantém a exportação disponível dentro da escala aberta.",
    itens: [
      "Exibe Importar escala ao lado de Gerar escala na tela inicial do módulo.",
      "Mantém Exportar escala no cabeçalho da competência aberta.",
      "Corrige quebras de linha inseridas incorretamente no componente."
    ]
  },
  {
    versao: "1.0.48",
    data: "07/12/2026",
    titulo: "Exportação e importação portátil de escalas",
    descricao: "Permite transferir escalas completas entre instalações com bancos de dados independentes por meio de arquivo JSON, recriando e vinculando cadastros pelo nome.",
    itens: [
      "Exporta motoristas, veículos, placas, programação, férias, folgas, coberturas, transferências, observações e lembretes em arquivo JSON independente dos IDs do banco de origem.",
      "Importa a escala em outro banco, cria automaticamente motoristas, unidades e serviços ausentes e reconstrói os vínculos com os novos IDs locais.",
      "Valida o arquivo e solicita confirmação antes de substituir uma competência existente.",
      "Atualiza a escala importada e a lista de competências após a conclusão."
    ]
  },
  {
    versao: "1.0.47",
    data: "07/12/2026",
    titulo: "Dois modelos completos de layout para a escala",
    descricao: "Disponibiliza os dois modelos visuais de referência: Executivo escuro e Institucional claro, com estruturas de grade próprias.",
    itens: [
      "Modelo Executivo escuro: dias em colunas e turnos manhã/tarde em faixas, cabeçalho azul-marinho, detalhes turquesa e destaques âmbar.",
      "Modelo Institucional claro: dias agrupados com colunas próprias para manhã e tarde, identificação institucional e fundo claro.",
      "Inclui a identidade visual da Prefeitura de Cajati no cabeçalho institucional.",
      "Mantém férias, observações e atividades por unidade e serviço.",
      "Aplica o modelo selecionado tanto ao PDF quanto ao compartilhamento."
    ]
  },
  {
    versao: "1.0.46",
    data: "07/12/2026",
    titulo: "Dois temas profissionais para a escala",
    descricao: "Disponibiliza os modelos Executivo escuro e Institucional claro para gerar ou compartilhar a escala de motoristas.",
    itens: [
      "Adiciona o tema Executivo escuro, com azul-marinho, turquesa e destaques em âmbar.",
      "Adiciona o tema Institucional claro, com fundo branco, azul-petróleo e destaques discretos.",
      "Renomeia as opções para refletir os dois modelos aprovados.",
      "Mantém o tema Institucional claro como padrão para facilitar a impressão.",
      "Aplica o tema selecionado ao PDF baixado e compartilhado."
    ]
  },
  {
    versao: "1.0.45",
    data: "07/12/2026",
    titulo: "Dois temas visuais para o PDF da escala",
    descricao: "Permite escolher entre o tema atual e um tema escuro de alto contraste ao gerar ou compartilhar a escala.",
    itens: [
      "Adiciona seletor de tema ao lado das ações de PDF.",
      "Mantém o tema atual como padrão.",
      "Cria tema escuro com fundo azul-marinho, cartões grafite, textos claros e destaques em turquesa e âmbar.",
      "Aplica a escolha tanto ao PDF baixado quanto ao PDF compartilhado."
    ]
  },
  {
    versao: "1.0.44",
    data: "07/12/2026",
    titulo: "Estabilidade na leitura da escala de motoristas",
    descricao: "Corrige a compatibilidade de unidades e serviços nas programações antigas e na geração do PDF.",
    itens: ["Evita valores indefinidos ao associar unidades e serviços, preservando os dados existentes."]
  },
  {
    versao: "1.0.43",
    data: "07/12/2026",
    titulo: "Escala compacta sem legenda de siglas",
    descricao: "Aproveita melhor a página do PDF, retirando a legenda redundante e acomodando até cinco motoristas por página.",
    itens: [
      "Remove a página exclusiva de legenda e orientações.",
      "Exibe os serviços por extenso diretamente em cada atividade.",
      "Organiza até cinco motoristas por página, com linhas mais amplas para manhã e tarde.",
      "Mantém observações e lembretes em uma faixa compacta ao final da última página."
    ]
  },
  {
    versao: "1.0.42",
    data: "07/12/2026",
    titulo: "Redesign da escala de motoristas em PDF",
    descricao: "Reorganiza a escala semanal para destacar motoristas, turnos, unidades e atividades, com leitura ampliada.",
    itens: [
      "Distribui até três motoristas por página para aumentar o espaço e a legibilidade.",
      "Destaca nome e veículo do motorista, com manhã e tarde identificadas por faixas próprias.",
      "Exibe unidade e serviço em cartões individuais dentro de cada dia e turno.",
      "Transfere observações, legenda e lembretes operacionais para página complementar.",
      "Mantém páginas específicas para férias, folgas, coberturas e transferências."
    ]
  },
  {
    versao: "1.0.41",
    data: "07/12/2026",
    titulo: "Correção na geração do PDF da escala",
    descricao: "Corrige a leitura de unidades e serviços no PDF após a adoção do novo formato de atendimentos por equipe.",
    itens: [
      "Evita erro ao verificar unidades de apoio quando a escala usa o novo formato.",
      "Ajusta a impressão das coberturas e transferências para aceitar o formato unidade/serviço.",
      "Mantém compatibilidade com programações antigas."
    ]
  },
  {
    versao: "1.0.40",
    data: "07/12/2026",
    titulo: "Novo serviço Buscar equipe",
    descricao: "Inclui Buscar equipe como opção independente no catálogo de serviços da escala de motoristas.",
    itens: [
      "Adiciona Buscar equipe com a sigla BE.",
      "Mantém Levar equipe como opção separada.",
      "O serviço continua opcional no preenchimento de cada equipe."
    ]
  },
  {
    versao: "1.0.39",
    data: "07/12/2026",
    titulo: "Serviço opcional na escala",
    descricao: "Permite registrar a unidade atendida mesmo quando o serviço específico não estiver definido.",
    itens: [
      "A unidade continua obrigatória em cada equipe cadastrada.",
      "O serviço passa a ser opcional e pode permanecer sem seleção.",
      "A escala e o PDF exibem somente a unidade quando nenhum serviço for informado."
    ]
  },
  {
    versao: "1.0.38",
    data: "07/12/2026",
    titulo: "Correção no carregamento da escala",
    descricao: "Corrige uma referência inválida na renderização do período da tarde, que impedia a abertura da página da escala.",
    itens: [
      "Corrige a identificação da unidade atendida na célula do período da tarde.",
      "Mantém a associação individual entre unidade e serviço."
    ]
  },
  {
    versao: "1.0.37",
    data: "07/12/2026",
    titulo: "Vinculação de unidade e serviço por equipe",
    descricao: "A programação passa a registrar cada equipe atendida junto ao serviço específico que será realizado naquela unidade e turno.",
    itens: [
      "Cada linha associa uma unidade a um único serviço.",
      "Permite adicionar várias equipes/unidades no mesmo turno, cada uma com seu próprio serviço.",
      "A escala na tela e o PDF exibem cada unidade com o respectivo serviço logo abaixo.",
      "Os dados antigos são convertidos automaticamente para o novo formato ao abrir a programação."
    ]
  },
  {
    versao: "1.0.36",
    data: "07/12/2026",
    titulo: "Novo serviço na escala dos motoristas",
    descricao: "Inclui Visita Nutricionista no catálogo de serviços disponíveis para programação.",
    itens: [
      "Adiciona Visita Nutricionista com a sigla VN.",
      "Mantém a exibição do nome completo do serviço na escala e no PDF."
    ]
  },
  {
    versao: "1.0.35",
    data: "07/12/2026",
    titulo: "Serviços por extenso na escala de motoristas",
    descricao: "A escala semanal e o PDF passam a exibir o nome completo dos serviços abaixo da unidade atendida.",
    itens: [
      "Substitui as siglas pelos nomes completos dos serviços nas células da escala.",
      "Exibe primeiro a unidade atendida e, logo abaixo, o serviço correspondente.",
      "Aplica o mesmo padrão no PDF e nos registros de cobertura."
    ]
  },
  {
    versao: "1.0.34",
    data: "07/12/2026",
    titulo: "Atualização do serviço de transporte de equipe",
    descricao: "Altera a descrição do serviço para Levar/Trazer Equipe na escala dos motoristas.",
    itens: [
      "Atualiza o nome exibido para Levar/Trazer Equipe.",
      "Mantém a sigla LE e preserva os demais serviços."
    ]
  },
  {
    versao: "1.0.33",
    data: "07/12/2026",
    titulo: "Novo serviço na escala dos motoristas",
    descricao: "Inclui a opção Levar equipe na lista de serviços a realizar.",
    itens: [
      "Adiciona Levar equipe com a sigla LE.",
      "Mantém as opções de serviços já existentes."
    ]
  },
  {
    versao: "1.0.32",
    data: "07/12/2026",
    titulo: "Novas opções na escala dos motoristas",
    descricao: "Amplia os catálogos de unidades atendidas e serviços disponíveis na programação semanal.",
    itens: [
      "Inclui Registro na lista de unidades atendidas.",
      "Inclui Levar coleta na lista de serviços a realizar."
    ]
  },
  {
    versao: "1.0.31",
    data: "03/12/2026",
    titulo: "Correção do compartilhamento da escala",
    descricao: "A geração do PDF e a abertura do compartilhamento passam a ocorrer em etapas separadas, respeitando a exigência de gesto direto do usuário dos navegadores.",
    itens: [
      "Primeiro o sistema prepara e salva o PDF da escala.",
      "Um segundo clique abre o compartilhamento nativo do aparelho, sem perder a autorização do navegador.",
      "Nos navegadores sem compartilhamento de arquivos, é possível baixar o PDF e abrir o WhatsApp para anexá-lo manualmente."
    ]
  },
  {
    versao: "1.0.30",
    data: "03/12/2026",
    titulo: "Status e exclusão de escalas por competência",
    descricao: "A listagem destaca a escala vigente, identifica competências futuras e vencidas pela data real e permite excluir uma programação com confirmação.",
    itens: [
      "A escala do mês atual recebe destaque visual e o status Vigente.",
      "Escalas futuras são identificadas como Programadas e escalas cujo último dia já passou recebem o status Vencida.",
      "Novo botão de exclusão em cada cartão, com confirmação antes de remover somente a competência selecionada."
    ]
  },
  {
    versao: "1.0.29",
    data: "03/12/2026",
    titulo: "Limite configurável de anexos e compartilhamento da escala",
    descricao: "O administrador define o tamanho máximo por arquivo anexado, e a Escala dos Motoristas pode ser compartilhada em PDF pelo WhatsApp.",
    itens: [
      "Novo ajuste no painel administrativo para definir o limite máximo por anexo, de 1 a 50 MB, aplicado aos novos envios.",
      "Validação do tamanho dos arquivos nos módulos de atas, contratos, importação em lote e adiantamentos.",
      "Botão Compartilhar escala, que gera e salva a programação em PDF antes de abrir o compartilhamento nativo do aparelho.",
      "Em navegadores sem compartilhamento de arquivos, o PDF é baixado e o WhatsApp é aberto com uma mensagem pronta para envio manual do documento."
    ]
  },

  {
    versao: "1.0.28",
    data: "03/12/2026",
    titulo: "Painel administrativo mais compacto",
    descricao: "A matriz de permissões de módulos por setor/lotação fica recolhida por padrão e pode ser aberta somente quando necessário.",
    itens: [
      "A seção de permissões passa a ocupar apenas uma linha compacta no painel administrativo.",
      "O administrador pode expandir ou recolher a matriz sem perder as configurações existentes.",
      "A consulta das permissões só é carregada quando a seção é aberta, reduzindo requisições desnecessárias."
    ]
  },

  {
    versao: "1.0.27",
    data: "03/12/2026",
    titulo: "Otimização automática dos anexos em PDF",
    descricao: "PDFs compatíveis são otimizados antes do armazenamento, e o acervo existente pode ser processado em lote pelo painel administrativo.",
    itens: [
      "Otimização em segundo plano de imagens JPEG compatíveis dentro dos PDFs, mantendo texto selecionável e elementos vetoriais.",
      "Preservação integral de arquivos com assinatura digital, proteção por senha, conformidade PDF/A ou estrutura incompatível.",
      "Ferramenta administrativa para localizar e processar PDFs já armazenados no bucket de anexos, com barra de progresso e relatório de economia.",
      "Cópia temporária de segurança durante a substituição de PDFs antigos e atualização dos tamanhos registrados nos cadastros de adiantamentos.",
      "Otimização aplicada aos anexos de atas e contratos, importação em lote, comprovantes e relatórios PDF da prestação de contas."
    ]
  },

  {
    versao: "1.0.26",
    data: "04/12/2026",
    titulo: "Estabilidade na escala de motoristas e no backup",
    descricao: "Correções internas que eliminam falhas de carregamento na tela de escala de motoristas e garantem a geração do pacote de backup.",
    itens: [
      "A legenda do PDF da escala lista somente serviços com sigla definida, evitando a falha ao gerar o documento.",
      "Datas de folgas e transferências voltam a sair corretamente nas páginas complementares do PDF.",
      "O salvamento da programação grava os dados no formato aceito pelo banco.",
      "A função de backup entrega o arquivo .zip sem erro de compatibilidade.",
    ],
  },
  {
    versao: "1.0.25",
    data: "04/12/2026",
    titulo: "Transferência de escala por dia ou período e novo serviço",
    descricao: "A transferência entre motoristas passa a permitir mover a escala inteira, um dia específico ou um período, e o catálogo recebe novos serviços da Atenção Básica.",
    itens: [
      "Opções de transferência: escala semanal completa, data específica ou intervalo de datas.",
      "Transferências por dia e período ficam registradas como exceções, sem alterar a rotina semanal recorrente dos motoristas.",
      "Prévia das tarefas e alerta de compatibilidade de veículos continuam obrigatórios quando os modelos são diferentes.",
      "Serviços Coleta para Registro (CR), Visita Nutricionista (VN) e Buscar Medicamento de Alto Custo (BMAC) disponíveis no catálogo e na legenda do PDF.",
    ],
  },

  {
    versao: "1.0.24",
    data: "04/12/2026",
    titulo: "Férias que atravessam competências",
    descricao: "O cadastro de férias aceita períodos que começam antes ou terminam depois da competência, e novas escalas importam automaticamente intervalos anteriores que alcançam o mês selecionado.",
    itens: [
      "Removida a restrição que exigia início e término das férias dentro do mesmo mês da escala.",
      "Ao abrir a criação de uma nova escala, o sistema procura férias registradas em competências anteriores para o mesmo motorista.",
      "Quando o intervalo alcança a competência selecionada, as datas são preenchidas automaticamente e consideradas na escala.",
      "A grade e o PDF só sinalizam o motorista em férias nas competências efetivamente alcançadas pelo intervalo cadastrado.",
    ],
  },

  {
    versao: "1.0.23",
    data: "03/12/2026",
    titulo: "Regras e coberturas na Escala dos Motoristas",
    descricao: "A escala passa a validar o período da Coleta Domiciliar, permitir replicação da competência anterior e administrar transferências e folgas com cobertura por datas.",
    itens: [
      "Coleta Domiciliar bloqueada no período da tarde; o serviço fica disponível somente no turno da manhã.",
      "Secretaria de Saúde destacada como unidade de apoio/coringa na seleção, grade e PDF.",
      "Opção de replicar a programação semanal da competência anterior ao criar uma nova escala, sem copiar férias ou coberturas do mês anterior.",
      "Ferramenta para mover as tarefas de um motorista para outro, com confirmação obrigatória quando os veículos forem diferentes e alerta de capacidade conhecida para SPIN (7 lugares) e TORO (5 lugares).",
      "Cadastro de folga solicitada ou abonada, com intervalo, motorista substituto, validação de conflitos e registro das tarefas cobertas por data.",
      "Quadro de folgas/coberturas na tela e páginas complementares no PDF, mantendo intacta a rotina semanal-base fora do período.",
    ],
  },

  {
    versao: "1.0.22",
    data: "03/12/2026",
    titulo: "Novo módulo Escala dos Motoristas",
    descricao: "Cria o módulo de programação semanal dos motoristas da Atenção Básica, organizado por competência mensal e com geração de PDF.",
    itens: [
      "Cadastro inicial de unidades, serviços e motoristas conforme o modelo de escala de dezembro/2026.",
      "Criação de escala por competência, registro de férias e veículo utilizado por cada motorista.",
      "Grade editável de segunda a sexta-feira, nos turnos da manhã e da tarde, com seleção de unidades e serviços.",
      "Campos para observações gerais, horários especiais e lembretes operacionais mensais.",
      "Geração de PDF em formato paisagem seguindo a organização do documento de referência.",
      "Permissão de acesso configurável por setor no painel do administrador.",
    ],
  },

  {
    versao: "1.0.21",
    data: "02/12/2026",
    titulo: "Ajuste visual do módulo Emendas Parlamentares",
    descricao: "O cartão Emendas Parlamentares passa a utilizar uma identidade visual em tons avermelhados e apresenta o status de forma direta como EM MANUTENÇÃO.",
    itens: [
      "Substituição da paleta marrom/dourada por tons avermelhados.",
      "Status do cartão padronizado para EM MANUTENÇÃO.",
      "Módulo permanece desabilitado até sua futura implementação.",
    ],
  },

  {
    versao: "1.0.20",
    data: "01/12/2026",
    titulo: "Novo módulo Emendas Parlamentares",
    descricao: "Adiciona o cartão do módulo Emendas Parlamentares ao painel inicial, identificado como indisponível e em manutenção.",
    itens: [
      "Novo cartão Emendas Parlamentares na relação de módulos do sistema.",
      "Status visível: Indisponível · Em manutenção.",
      "Acesso desabilitado até a implementação e liberação do módulo.",
    ],
  },

  {
    versao: "1.0.19",
    data: "01/12/2026",
    titulo: "Histórico de novidades com versões expansíveis",
    descricao: "A tela de novidades passa a destacar somente a atualização mais recente em formato completo. As versões anteriores ficam organizadas em uma lista compacta e podem ser abertas individualmente.",
    itens: [
      "A última atualização é exibida aberta, com descrição e lista completa de alterações.",
      "Versões anteriores ficam recolhidas por padrão, mostrando título, data e número da versão.",
      "Cada versão anterior pode ser expandida ou recolhida ao clicar na respectiva linha.",
    ],
  },

  {
    versao: "1.0.18",
    data: "01/12/2026",
    titulo: "Timbrado institucional no relatório de quilometragem",
    descricao: "O PDF KMS RODADOS NO PERÍODO passa a utilizar o mesmo papel timbrado dos demais documentos da Secretaria Municipal de Saúde, adaptado ao formato horizontal.",
    itens: [
      "Inclusão do logotipo da Saúde e do brasão municipal no cabeçalho.",
      "Cabeçalho da Prefeitura e da Secretaria Municipal de Saúde, com faixas laterais azul e verde.",
      "Rodapé com endereço, telefone, e-mail e numeração de páginas.",
      "Manutenção da tabela de quilometragem em A4 paisagem, com destino, condutor, KM de saída, KM de retorno e total percorrido.",
    ],
  },

  {
    versao: "1.0.17",
    data: "01/12/2026",
    titulo: "ANEXO II padronizado para diárias de motoristas",
    descricao: "O relatório de diárias passa a utilizar o timbrado e a organização visual do ANEXO II convencional, com colunas próprias para condutor e diária.",
    itens: [
      "Cabeçalho institucional, logotipo, brasão, faixas laterais e rodapé seguem o modelo convencional.",
      "Tabela específica com emissão do documento, especificação do documento, condutor, descrição da despesa e valor da diária.",
      "Paginação automática e quadro de totais, saldo a devolver ou complementação.",
      "Relatório de quilometragem permanece em PDF separado e identifica o motorista como condutor.",
      "Cadastro inicial de motoristas permite CPF pendente, com validação quando o dado for informado.",
    ],
  },

  {
    versao: "1.0.16",
    data: "21/11/2026",
    titulo: "Botão Prestação de contas restaurado",
    descricao: "Corrige um erro interno que impedia a tela de adiantamentos de carregar e fazia o botão Prestação de contas desaparecer.",
    itens: [
      "A tela de detalhes do adiantamento volta a abrir normalmente.",
      "O botão Prestação de contas volta a aparecer junto às notas de despesas.",
    ],
  },
  {
    versao: "1.0.15",
    data: "20/11/2026",
    titulo: "Documentos complementares nas notas de despesas",
    descricao: "Permite anexar vários documentos de apoio, separados da nota fiscal principal, em cada registro de despesa.",
    itens: [
      "Novo botão Documentos complementares ao lado do botão Anexar arquivo.",
      "Seleção múltipla de listas de presença, certificados, comprovantes e relatórios.",
      "Suporte a PDF, imagens, Word, Excel, PowerPoint e TXT, com limite de 15 MB por arquivo, 20 arquivos e 100 MB por nota.",
      "Documentos são listados individualmente no registro da nota e abertos por link temporário seguro.",
      "Arquivos complementares respeitam as permissões do setor e o bloqueio de processos finalizados.",
      "Novos documentos incluídos no backup administrativo.",
    ],
  },
  {
    versao: "1.0.14",
    data: "20/11/2026",
    titulo: "Reabertura de adiantamentos para ajustes",
    descricao: "Permite reabrir prestações de contas finalizadas, preservando notas e valores e registrando a operação no histórico.",
    itens: [
      "Novo botão Abrir para ajustes no resumo de execução financeira de processos finalizados.",
      "Confirmação explícita antes de reabrir o processo.",
      "Reabertura preserva notas fiscais, documentos e valores já informados.",
      "Após reabrir, o usuário pode incluir notas, ajustar valores e editar os dados do processo.",
      "Histórico registra a data da finalização anterior, o usuário que reabriu e a data da reabertura.",
    ],
  },
  {
    versao: "1.0.13",
    data: "20/11/2026",
    titulo: "Valor recebido no cadastro de adiantamento",
    descricao: "O formulário Novo processo passa a solicitar o valor total recebido para o processo.",
    itens: [
      "Campo obrigatório para informar o valor do adiantamento recebido em reais.",
      "O valor é gravado diretamente no processo e reutilizado no resumo da execução financeira e no cadastro das notas.",
      "Entrada aceita no padrão monetário brasileiro, por exemplo R$ 3.500,00.",
    ],
  },
  {
    versao: "1.0.12",
    data: "20/11/2026",
    titulo: "Destaque visual da finalização do adiantamento",
    descricao: "Aplica destaque vermelho ao botão de finalização para reforçar que a ação encerra a prestação de contas.",
    itens: [
      "O botão Finalizar adiantamento passa a utilizar a cor vermelha.",
      "Após a finalização, a ação Ver resumo financeiro permanece com aparência neutra.",
    ],
  },
  {
    versao: "1.0.11",
    data: "20/11/2026",
    titulo: "Execução financeira e finalização de adiantamentos",
    descricao: "Inclui valores recebidos e despesas individuais, com demonstrativo de execução financeira e confirmação do encerramento.",
    itens: [
      "Campo para informar o valor recebido no cadastro de cada nova nota.",
      "Campo de valor individual da despesa e possibilidade de completar valores em notas cadastradas anteriormente.",
      "Demonstrativo com valor recebido, relação de notas, total executado e valor a devolver.",
      "Confirmação Sim/Não antes de finalizar; a opção Não retorna ao processo.",
      "Após a finalização, processo e notas ficam bloqueados para alterações.",
      "Valores monetários aceitam e exibem o padrão brasileiro (R$).",
    ],
  },
  {
    versao: "1.0.10",
    data: "20/11/2026",
    titulo: "Aviso de vencimento no processo de adiantamento",
    descricao: "Reposiciona a contagem de prazo da prestação de contas logo abaixo do botão Nova nota.",
    itens: [
      "Informativo compacto e visível no canto superior direito do processo.",
      "Mostra dias restantes, vencimento no dia ou dias em atraso e a data limite.",
    ],
  },
  {
    versao: "1.0.9",
    data: "20/11/2026",
    titulo: "Contagem inclusiva do prazo de adiantamento",
    descricao: "Destaca quantos dias faltam para enviar a prestação de contas e passa a contar o dia do recebimento como o primeiro dia do prazo.",
    itens: [
      "Painel de prazo no detalhe do processo, com dias restantes, vencimento hoje ou dias em atraso.",
      "Cálculo inclusivo da data de vencimento: recebimento + período de aplicação - 1 dia.",
      "Migração para corrigir os vencimentos dos processos já cadastrados e validar a nova regra no banco.",
    ],
  },
  {
    versao: "1.0.8",
    data: "20/11/2026",
    titulo: "Lista cronológica de notas de despesas",
    descricao: "Organiza as notas de cada processo de adiantamento em ordem cronológica e com numeração sequencial.",
    itens: [
      "Notas exibidas da mais antiga para a mais atual, considerando a data da nota.",
      "Numeração sequencial iniciada em 1 e recalculada automaticamente conforme novos registros.",
      "Lista sem cartões independentes, mantendo fornecedor, descrição e acesso ao documento fiscal.",
    ],
  },
  {
    versao: "1.0.7",
    data: "20/11/2026",
    titulo: "Notas de despesas dos adiantamentos",
    descricao: "Permite registrar notas fiscais e anexar os respectivos documentos aos processos de adiantamento.",
    itens: [
      "Ao abrir um processo de adiantamento, o usuário acessa a área de notas de despesas.",
      "Novo formulário com número da nota, data, fornecedor e descrição sucinta da despesa.",
      "Anexação opcional de nota fiscal em PDF ou imagem, com limite de 15 MB.",
      "Visualização dos registros e abertura segura dos documentos anexados.",
      "Inclusão dos registros de notas no backup administrativo do sistema.",
    ],
  },
  {
    versao: "1.0.6",
    data: "20/11/2026",
    titulo: "Módulo de Adiantamentos",
    descricao: "Inicia o cadastro e acompanhamento dos processos de adiantamento financeiro recebidos.",
    itens: [
      "Novo cadastro de processo com número 1Doc, data de recebimento, período de aplicação e número do empenho.",
      "Cálculo automático do vencimento pela soma da data de recebimento com o período de aplicação em dias.",
      "Lista pesquisável dos processos cadastrados, com identificação dos vencidos.",
      "Acesso aos registros limitado conforme as permissões de setor do usuário.",
      "Inclusão dos registros de adiantamento no backup administrativo do sistema.",
    ],
  },
  {
    versao: "1.0.5",
    data: "16/11/2026",
    titulo: "Ajustes de feedback e identificação dos módulos",
    descricao: "Alinha a versão registrada nos feedbacks à versão oficial do sistema e atualiza os textos dos módulos.",
    itens: [
      "O formulário de feedback passa a utilizar a versão oficial compartilhada pelo sistema, evitando divergências.",
      "O módulo Ofícios passa a exibir a identificação GESTÃO DE DOCUMENTOS.",
      "O cartão de Adiantamentos passa a exibir Em manutenção.",
    ],
  },
  {
    versao: "1.0.4",
    data: "16/11/2026",
    titulo: "Gestão do sistema e módulo Ofícios",
    descricao: "Adiciona controle administrativo da integração BLL e apresenta o novo módulo de Ofícios.",
    itens: [
      "Nova área Gestão do sistema no Painel do administrador.",
      "Controle global para ativar ou desativar a integração BLL, ocultando campos, avisos e status quando desativada.",
      "Números de edital já cadastrados são preservados ao desativar a integração.",
      "Novo módulo Ofícios para acompanhamento de ofícios externos, Tribunal de Justiça, Ministério Público e Câmara, com status Em manutenção.",
    ],
  },
  {
    versao: "1.0.3",
    data: "16/11/2026",
    titulo: "Novidades da versão",
    descricao: "Ajuste do nome do histórico de atualizações no menu do usuário e na janela do changelog.",
    itens: [
      "O atalho do menu do usuário agora se chama Novidades da versão.",
      "O título da janela de histórico foi padronizado com a mesma descrição.",
    ],
  },
  {
    versao: "1.0.2",
    data: "16/11/2026",
    titulo: "Painel do administrador",
    descricao: "Centralização das ferramentas de administração e segurança.",
    itens: [
      "Nova área com Gestão de usuários, Backup do sistema e Gestão de atas.",
      "CPFs completos visíveis somente no painel restrito a administradores.",
      "Exportação de backup ZIP com tabelas do sistema e documentos anexados.",
      "Importação em massa e exclusão individual ou em lote de atas, com confirmação por senha.",
    ],
  },
  {
    versao: "1.0.1",
    data: "16/11/2026",
    titulo: "Aprimoramentos nos pedidos",
    descricao: "Melhorias na identificação de produtos e no controle de exclusões.",
    itens: [
      "Exibição do código do produto nos pedidos e em seus PDFs.",
      "Exclusão individual de pedidos com confirmação por senha.",
      "Confirmação de exclusão de atas com aviso sobre pedidos vinculados.",
    ],
  },
];
