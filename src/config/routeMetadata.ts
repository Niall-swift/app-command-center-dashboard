export interface RouteMetadataItem {
  title: string;
  subtitle: string;
  category?: string;
}

export const ROUTE_INFO: Record<string, RouteMetadataItem> = {
  '/': {
    title: 'Dashboard de Controle',
    subtitle: 'Visão geral operacional e métricas em tempo real',
    category: 'Geral',
  },
  '/chat': {
    title: 'Chat de Atendimento',
    subtitle: 'Atendimento 360°, WhatsApp ao vivo, IA Copiloto e histórico',
    category: 'Comunicação',
  },
  '/whatsapp/bulk': {
    title: 'Envio em Massa WhatsApp',
    subtitle: 'Disparo anti-ban, PIX isolado, Bloqueados CA e Comunicados',
    category: 'Comunicação',
  },
  '/notifications': {
    title: 'Notificações Push',
    subtitle: 'Envio de alertas e notificações para o aplicativo móvel',
    category: 'Comunicação',
  },
  '/requests': {
    title: 'Solicitações de Usuários',
    subtitle: 'Gerencie e aprove solicitações pendentes',
    category: 'Operação',
  },
  '/technical-support': {
    title: 'Suporte Técnico',
    subtitle: 'Chamados e diagnósticos de suporte técnico',
    category: 'Operação',
  },
  '/network-map': {
    title: 'Mapa da Rede',
    subtitle: 'Topologia geográfica, CTOs, SmartOLT e alertas de rompimento',
    category: 'Rede',
  },
  '/analytics': {
    title: 'Gráficos & BI',
    subtitle: 'Métricas analíticas e inteligência de dados',
    category: 'Analytics',
  },
  '/bots': {
    title: 'Central de Automações & Bot',
    subtitle: 'Bot WhatsApp, Josué IA, Régua PIX, Carência e Sentinela 24h',
    category: 'Automação',
  },
  '/raffle': {
    title: 'Sorteios PreMix',
    subtitle: 'Gerenciamento de sorteios gratuitos e premiados',
    category: 'Engajamento',
  },
  '/paid-raffles': {
    title: 'Sorteios Pagos',
    subtitle: 'Campanhas de bilhetes e sorteios pagos',
    category: 'Engajamento',
  },
  '/movies': {
    title: 'Catálogo de Filmes',
    subtitle: 'Gestão de filmes e acervo do AVL Play',
    category: 'AVL Play',
  },
  '/series': {
    title: 'Catálogo de Séries',
    subtitle: 'Episódios e temporadas do AVL Play',
    category: 'AVL Play',
  },
  '/avlplay-analytics': {
    title: 'Métricas AVL Play',
    subtitle: 'Audiência e usuários ativos assistindo agora',
    category: 'AVL Play',
  },
  '/rewards-management': {
    title: 'Gestão de Prêmios',
    subtitle: 'Catálogo de recompensas disponíveis no app',
    category: 'Fidelidade',
  },
  '/redemption-orders': {
    title: 'Pedidos de Resgate',
    subtitle: 'Aprovação e entrega de recompensas resgatadas',
    category: 'Fidelidade',
  },
  '/settings': {
    title: 'Configurações do Sistema',
    subtitle: 'Parâmetros de sistema e integrações externas',
    category: 'Sistema',
  },
  '/ispfy/nova-os': {
    title: 'Nova Ordem de Serviço',
    subtitle: 'Abertura rápida de chamados técnicos no ISPFY',
    category: 'ISPFY',
  },
  '/ispfy/consulta': {
    title: 'ISPFY Explorer 360°',
    subtitle: 'Clientes, contratos, faturas, PIX, PPPoE, SmartOLT e O.S.',
    category: 'ISPFY',
  },
  '/ispfy/explorer': {
    title: 'ISPFY Explorer 360°',
    subtitle: 'Clientes, contratos, faturas, PIX, PPPoE, SmartOLT e O.S.',
    category: 'ISPFY',
  },
  '/ispfy/web': {
    title: 'ISPFY Web',
    subtitle: 'Painel oficial ISPFY integrado ao AVL Control Desktop',
    category: 'ISPFY',
  },
  '/ispfy/auditoria': {
    title: 'Auditoria de Clientes',
    subtitle: 'Conferência e validação da base cadastral',
    category: 'ISPFY',
  },
  '/ispfy/regiao': {
    title: 'Clientes por Bairro e Rua',
    subtitle: 'Segmentação geográfica e monitoramento de queda ao vivo',
    category: 'ISPFY',
  },
  '/ispfy/inteligencia': {
    title: 'Central de Inteligência & CTO',
    subtitle: 'Viabilidade por CTO, sinal óptico preventivo, Turbo e CSAT',
    category: 'ISPFY',
  },
  '/ispfy/financeiro': {
    title: 'Financeiro & Caixa',
    subtitle: 'Copiloto CFO IA, fluxo de caixa, carteiras e inadimplência',
    category: 'ISPFY',
  },
  '/ispfy/tickets': {
    title: 'Chamados & Tickets',
    subtitle: 'Gestão de O.S., técnico a caminho e pesquisa CSAT',
    category: 'ISPFY',
  },
  '/ispfy/carencia': {
    title: 'Robô de Carência',
    subtitle: 'Liberações temporárias e avisos automáticos D-1',
    category: 'ISPFY',
  },
  '/ispfy/dici': {
    title: 'Relatório DICI Anatel',
    subtitle: 'Geração e exportação regulatória de dados',
    category: 'ISPFY',
  },
  '/ispfy/exportar-ativos': {
    title: 'Exportar Clientes Ativos',
    subtitle: 'Exportação segmentada para campanhas e cobrança',
    category: 'ISPFY',
  },
  '/ispfy/vencimentos': {
    title: 'Vencimentos em Massa',
    subtitle: 'Ajuste e controle de datas de vencimento',
    category: 'ISPFY',
  },
};
