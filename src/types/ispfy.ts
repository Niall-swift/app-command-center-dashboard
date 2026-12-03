
export interface ISPFYContactData {
  id?: string;
  // Campos reais da API ISPFY
  nome_razao?: string;         // Nome ou Razão Social
  fantasia_apelido?: string;   // Nome fantasia / apelido
  cpf_cnpj?: string;           // CPF ou CNPJ (somente dígitos)
  rg_ie?: string;
  data_nascimento_fundacao?: string;
  data_cadastro?: string;
  usuario_cadastrou?: string;
  // Endereço de cobrança
  endereco_cobranca_id_cidade?: string;
  endereco_cobranca_cep?: string;
  endereco_cobranca_rua?: string;
  endereco_cobranca_numero?: string;
  endereco_cobranca_bairro?: string;
  endereco_cobranca_complemento?: string;
  endereco_cobranca_latitude?: string | null;
  endereco_cobranca_longitude?: string | null;
  // Contatos
  fone_residencial?: string;
  fone_celular?: string;
  telefone_celular?: string;
  fone_whatsapp?: string;
  email?: string;
  // Outros
  lead?: 'S' | 'N';
  ativo?: 'S' | 'N' | 's' | 'n' | '1' | '0';
  tipo_pessoa?: 'F' | 'J';
  logou_central?: string;
  conheceu_atraves?: string;
  obs?: string;
  // Compat retroativa (campos antigos que o front-end ainda usa)
  nome?: string;
  razao?: string;
  cnpj_cpf?: string;
  endereco?: string;
  bairro?: string;
  cep?: string;
  cidade?: string;
  latitude?: string;
  longitude?: string;
  principal?: 'S' | 'N';
  [key: string]: any;
}

export interface ISPFYClienteContato {
  id: string;
  id_cliente: string;
  id_ponto?: string;
  contato: string;
  tipo_contato?: string;
  pode_enviar_mensagem?: string;
}

export type ISPFYClienteData = ISPFYContactData;

export interface ISPFYPreRegistrationFormData {
  nome: string;
  tipo_pessoa: 'F' | 'J';
  cnpj_cpf: string;
  telefone: string;
  email: string;
  endereco: string;
  bairro: string;
  cep: string;
  cidade: string;
  observacoes: string;
  host: string;
  token: string;
}

// Tipos para Contratos
export interface ISPFYContratoData {
  id?: string;
  id_cliente?: string;
  descricao?: string;
  valor?: string;
  valor_mensal?: string;
  contrato_ativo?: string;
  status_contrato?: string;
  status?: 'A' | 'I' | 'C'; // Ativo, Inativo, Cancelado
  status_internet?: string; // A, D, CA, CM, FA, BA, AA
  bloqueio_automatico?: 'S' | 'N';
  data_inicio?: string;
  data_fim?: string;
  data_adesao?: string;
  data_rescisao?: string;
  dia_vencimento?: string;
  data_final_carencia?: string;
  data_ultima_carencia?: string;
  dias_para_bloqueio?: string | null;
  id_plano?: string;
  plano?: string;
  velocidade_download?: string;
  velocidade_upload?: string;
  [key: string]: any;
}

export interface ISPFYCarenciaItem {
  contratoId: string;
  clienteId: string;
  clienteNome: string;
  clienteTelefone: string;
  clienteCpfCnpj?: string;
  dataFinalCarencia: string;
  dataUltimaCarencia?: string;
  statusContrato?: string;
  statusInternet?: string;
  valorMensal?: string;
  notificado?: boolean;
  notificadoEm?: string;
  notificacaoId?: string;
  mensagemErro?: string;
}

// Tipos para Faturas/Contas a Receber
export interface ISPFYFaturaData {
  id?: string;
  id_cliente?: string;
  valor?: string;
  pagamento_valor?: string;
  data_vencimento?: string;
  pagamento_data?: string;
  status?: 'A' | 'R' | 'P' | 'C' | 'aberto' | 'recebido' | 'pago' | 'pendente' | 'cancelado' | string; // Aberto, Recebido/Pago, Pendente, Cancelado
  nosso_numero?: string;
  linha_digitavel?: string;
  descricao?: string;
  referencia?: string;
  tipo?: string;
  link_getwere?: string;
  gateway_link?: string;
  pix_copia_cola?: string;
  url_boleto?: string;
  pix_qrcode?: string; // QR Code em base64 ou link
  pix_copia_e_cola?: string;
  [key: string]: any;
}

export interface ISPFYPixData {
  qrcode: string;
  qrcode_text: string;
  qr_code?: string;
  pix_copia_cola?: string;
  linha_digitavel?: string;
  link_boleto?: string;
  id_pix?: string;
  status?: string;
}

// Tipos para Tickets/Chamados
export interface ISPFYTicketData {
  id?: string;
  id_cliente?: string;
  assunto?: string;
  descricao?: string;
  status?: string;
  prioridade?: string;
  data_abertura?: string;
  data_fechamento?: string;
  id_tecnico?: string;
  tecnico?: string;
  tipo?: string;
  mensagem?: string; // Adicionado para exibir descrição/mensagem inicial
  [key: string]: any;
}

// Tipos para Planos/Produtos
export interface ISPFYPlanoData {
  id?: string;
  nome?: string;
  descricao?: string;
  valor?: string;
  valor_mensal?: string;
  banda_limit?: string;
  velocidade_download?: string;
  velocidade_upload?: string;
  tipo?: string;
  ativo?: 'S' | 'N' | 's' | 'n';
  [key: string]: any;
}

// Tipos para Equipamentos
export interface ISPFYEquipamentoData {
  id?: string;
  id_cliente?: string;
  descricao?: string;
  modelo?: string;
  serial?: string;
  mac?: string;
  ip?: string;
  status?: string;
  [key: string]: any;
}

// Tipos para Conexões (sessões ativas)
export interface ISPFYConexaoData {
  id?: string;
  id_cliente?: string;
  login?: string;
  ip?: string;
  mac?: string;
  uptime?: string;
  status?: string;
  data_conexao?: string;
  data_desconexao?: string;
  [key: string]: any;
}

// Tipos para Caixas FTTH (CTOs)
export interface ISPFYCaixaData {
  id?: string;
  caixa: string;
  id_setor?: string;
  id_transmissor?: string;
  latitude?: string;
  longitude?: string;
  capacidade?: string;
  ocupacao?: string;
  [key: string]: any;
}

// Tipos Financeiros (fn_caixa, fn_apagar, fn_movim_caixa)
export interface ISPFYFinancialCaixaData {
  id?: string;
  descricao?: string;
  conta?: string;
  saldo?: string;
  ativo?: 'S' | 'N';
  [key: string]: any;
}

export interface ISPFYPayableData {
  id?: string;
  id_fornecedor?: string;
  fornecedor_nome?: string;
  valor?: string;
  valor_pago?: string;
  data_vencimento?: string;
  data_pagamento?: string;
  status?: 'A' | 'P' | 'C';
  descricao?: string;
  [key: string]: any;
}

export interface ISPFYCashMovementData {
  id?: string;
  id_caixa?: string;
  data?: string;
  valor?: string;
  tipo?: 'E' | 'S'; // E = Entrada, S = Saída
  historico?: string;
  documento?: string;
  [key: string]: any;
}

// Tipos para Logins (PPPoE/Hotspot - radusuarios)
export interface ISPFYLoginData {
  id?: string;
  id_cliente?: string;
  id_contrato?: string;
  login?: string;
  usuario?: string;
  senha?: string;
  ip?: string; // IP fixo se houver
  mac?: string; // MAC amarrado
  ativo?: 'S' | 'N' | 's' | 'n';
  online?: 'S' | 'N'; // Status calculado ou vindo da API
  grupo_nome?: string; // Nome do plano/grupo
  banda_contratada?: string;
  latitude?: string;
  longitude?: string;
  id_caixa_ftth?: string;
  ftth_porta?: string;
  sinal_ultimo_atendimento?: string;
  [key: string]: any;
}

// Tipos para respostas da API ISPFY (GET /api/object/* com pagination=TRUE)
export interface ISPFYApiResponse<T = unknown> {
  data: T[];           // Lista de registros retornados (chave real da API)
  count: number;       // Total de registros no banco (para paginação)
  offset: number;      // Registro inicial desta página
  limit: number;       // Limite de registros por página
  // Compatíveis retroativamente com código antigo
  rows?: T[];
  registros?: T[];
  total?: number;
  page?: number;
  rp?: number;
  total_pages?: number;
  query?: string;
}

// Tipos para busca
export type ISPFYSearchType = 'cnpj_cpf' | 'nome' | 'id' | 'cidade' | 'email' | 'whatsapp' | 'ativo' | 'lead';

export interface ISPFYSearchState {
  loading: boolean;
  error: string | null;
  results: ISPFYClienteData[];
  searchType: ISPFYSearchType;
  searchValue: string;
  totalResults: number;
  currentPage: number;
}
// Tipos para consumo de banda
export interface ISPFYBandwidthUsage {
  id_login: string;
  data: string; // YYYY-MM-DD
  download: number; // em bytes ou formatado
  upload: number;
  total?: number;
}

export interface ISPFYUsageSeries {
  date: string;
  download: number;
  upload: number;
}

// Tipos para Postes
export interface ISPFYPosteData {
  id?: string;
  descricao?: string;
  codigo?: string;
  latitude?: string;
  longitude?: string;
  tipo?: string;
  [key: string]: any;
}

// Tipos para POPs (Pontos de Presença)
export interface ISPFYPopData {
  id?: string;
  descricao?: string;
  nome?: string;
  latitude?: string;
  longitude?: string;
  [key: string]: any;
}

export interface ISPFYClienteContato {
  id: string;
  id_cliente: string;
  id_ponto?: string;
  contato: string;
  tipo_contato?: string;
  pode_enviar_mensagem?: string;
}

// =====================================================================
// Tipos para Auditoria de Clientes (Cadastros, Cancelamentos, Exclusões)
// =====================================================================

export interface ISPFYAuditClient {
  id: string;
  nome_razao: string;
  cpf_cnpj: string;
  data_cadastro: string;
  usuario_cadastrou: string;
  bairro?: string;
  cidade?: string;
  rua?: string;
  numero?: string;
  status_contrato?: string;
  contrato_ativo?: string;
  plano?: string;
  valor_mensal?: string;
  telefone?: string;
  contrato_id?: string;
  data_adesao?: string;
  sem_contrato?: boolean;
}

export interface ISPFYAuditCancelledContract {
  id: string;
  id_cliente: string;
  nome_cliente?: string;
  cpf_cnpj?: string;
  data_adesao?: string;
  data_rescisao: string;
  contrato_ativo: string;
  status_contrato: string;
  usuario_cadastrou?: string;
  valor_mensal?: string;
  dias_ativo?: number;
  observacoes?: string;
  telefone?: string;
  cidade?: string;
  bairro?: string;
  plano?: string;
  contratos_ativos_restantes?: number;
  ticket_id?: string;
  data_abertura_ticket?: string;
  origem?: 'rescisao_formal' | 'ticket_remocao';
}

export interface ISPFYAuditDeletedRecord {
  id: string;
  provavel_data?: string;
  detectado_em?: string;
  tipo: 'gap_sequencial' | 'snapshot_removido';
  nome?: string;
  cpf_cnpj?: string;
  usuario_cadastrou?: string;
  telefone?: string;
  bairro?: string;
  cidade?: string;
  referencia_anterior?: { id: string; nome: string; data_cadastro?: string };
  referencia_posterior?: { id: string; nome: string; data_cadastro?: string };
  motivo: string;
}

export interface ISPFYAuditSummary {
  totalCadastrados: number;
  totalCancelados: number;
  totalExcluidos: number;
  totalTicketsRemocao?: number;
  saldoLiquido: number;
  mrrPerdido: number;
  mrrAdicionado: number;
  rankingAtendentes: { usuario: string; cadastros: number }[];
  totalBaseAtiva?: number;
  maiorIdBase?: number;
  totalLacunasBase?: number;
  snapshotCloudAtivo?: boolean;
  ultimaAtualizacaoSnapshot?: string;
}

export interface ISPFYAuditData {
  periodo: {
    ano: number;
    mes: number;
    inicio: string;
    fim: string;
  };
  cadastrados: ISPFYAuditClient[];
  cancelados: ISPFYAuditCancelledContract[];
  ticketsRemocao?: ISPFYAuditCancelledContract[];
  excluidos: ISPFYAuditDeletedRecord[];
  lacunasHistoricas?: ISPFYAuditDeletedRecord[];
  resumo: ISPFYAuditSummary;
}

// ─── Contagem e Rastreamento Diário de Ordens de Serviço ─────────────────────────
export interface DailyOSOrder {
  id: string;                      // ID único do registro (gerado ou ticketId)
  dailyNumber: number;             // Número sequencial do dia (1, 2, 3...)
  formattedDailyNumber: string;    // Formatado ("01", "02", "03"...)
  ticketId: string;                // ID oficial retornado pelo ISPFY ou PENDENTE
  clientId?: string;               // ID do cliente no ISPFY
  clientName: string;              // Nome completo do assinante
  phone?: string;                  // Telefone / WhatsApp de contato
  plan?: string;                   // Plano de internet detectado
  subject: string;                 // Assunto do chamado (ex: SEM CONEXÃO)
  priority: string;                // Prioridade (B, N, A, C)
  address?: string;                // Endereço completo
  referencePoint?: string;         // Ponto de referência
  observation?: string;            // Observação técnica
  wifiSsid?: string;               // Nome da rede Wi-Fi (SSID)
  wifiPassword?: string;           // Senha da rede Wi-Fi
  vlan?: string;                   // VLAN do cliente / ONT
  createdAt: string;               // ISO Timestamp da abertura
  timeStr: string;                 // Hora formatada (ex: "14:32")
  dateStr: string;                 // Data YYYY-MM-DD
  openedBy?: string;               // Nome do operador/usuário que abriu a O.S.
  openedByEmail?: string;          // E-mail do operador que abriu a O.S.
  whatsappSent?: boolean;          // Se foi enviado para grupo de WhatsApp
  whatsappGroup?: string;          // Nome do grupo destinatário
  fullMessage?: string;            // Mensagem completa gerada para envio
}

export interface DailyOSTrackingData {
  date: string;                    // YYYY-MM-DD
  formattedDate: string;           // DD/MM/YYYY
  count: number;                   // Total de O.S. abertas no dia
  orders: DailyOSOrder[];          // Lista segmentada das O.S. de hoje
  lastUpdated?: string;            // ISO Timestamp da última atualização
}

// ─── Monitoramento por Bairro, Rua e Status de Conexão ──────────────────────────
export type ISPFYConnectionHealthStatus =
  | 'ok'
  | 'desconectado'
  | 'bloqueado_online'
  | 'bloqueado_offline'
  | 'inativo';

export interface ISPFYClientRegionRecord {
  pontoId: string;
  contratoId: string;
  clienteId: string;
  nome: string;
  cpfCnpj: string;
  telefone: string;
  bairroKey: string;
  bairroLabel: string;
  ruaKey: string;
  ruaLabel: string;
  numero: string;
  complemento: string;
  cep: string;
  cidade: string;
  enderecoCompleto: string;
  plano: string;
  valorMensal: string;
  usuarioPppoe: string;
  mac: string;
  nas: string;
  ipAlocado: string;
  ipv6Alocado: string;
  bandaContratada: string;
  sessaoConexaoStatus: string;
  connectionHealth: ISPFYConnectionHealthStatus;
  isOnline: boolean;
  isBlocked: boolean;
  isContractActive: boolean;
  ultimoLogin: string;
  ultimoAccounting: string;
  uploadMesKbytes?: number;
  downloadMesKbytes?: number;
}

export interface ISPFYRegionGroupSummary {
  key: string;
  label: string;
  totalPontos: number;
  totalClientesUnicos: number;
  internetOk: number;
  desconectados: number;
  bloqueados: number;
  bloqueadosOnline: number;
  bloqueadosOffline: number;
  inativos: number;
  onlineRate: number;
}

export interface ISPFYStreetGroupSummary extends ISPFYRegionGroupSummary {
  bairroKey: string;
  bairroLabel: string;
  ruaKey: string;
}

export interface ISPFYClientsByRegionResult {
  records: ISPFYClientRegionRecord[];
  bairros: ISPFYRegionGroupSummary[];
  ruas: ISPFYStreetGroupSummary[];
  fetchedAt: string;
  totals: {
    totalPontos: number;
    totalAtivos: number;
    totalClientesUnicos: number;
    internetOk: number;
    desconectados: number;
    bloqueados: number;
    bloqueadosOnline: number;
    bloqueadosOffline: number;
    inativos: number;
  };
}

export interface ISPFYLivePointStatus {
  idPonto: string;
  idContrato: string;
  nomePonto?: string;
  conexaoStatus: string;
  isBlocked: boolean;
  ipWan?: string;
  ipv6Wan?: string;
  ultimoLogin?: string;
  planoNome?: string;
  vlan?: string;
  uploadMesKbytes?: number;
  downloadMesKbytes?: number;
}

export type ISPFYConnectionTransitionType = 'dropped' | 'reconnected';

export interface ISPFYConnectionTransitionEvent {
  id: string;
  type: ISPFYConnectionTransitionType;
  occurredAt: string;
  pontoId: string;
  clienteId: string;
  contratoId: string;
  nome: string;
  telefone: string;
  bairroKey: string;
  bairroLabel: string;
  ruaLabel: string;
  enderecoCompleto: string;
  plano: string;
  usuarioPppoe: string;
  ultimoLogin: string;
}

export interface ISPFYOverdueClientItem {
  clienteId: string;
  contratoId: string;
  nome: string;
  telefone: string;
  bairro: string;
  rua: string;
  diaVencimento: string;
  diaVencimentoLabel: string;
  isBlocked: boolean;
  connectionHealth: ISPFYConnectionHealthStatus;
  faturasEmAtraso: number;
  valorTotalAtraso: number;
  vencimentoMaisAntigo: string;
  vencimentoMaisRecente: string;
  diasMaxAtraso: number;
}

export interface ISPFYOverdueDueDayGroup {
  diaVencimento: string;
  label: string;
  totalBaseAtiva: number;
  clientesEmAtraso: number;
  clientesAtrasoLiberados: number;
  clientesAtrasoBloqueados: number;
  faturasEmAtraso: number;
  valorTotalAtraso: number;
  taxaInadimplencia: number;
}

export interface ISPFYOverdueExactDateGroup {
  dataVencimento: string;
  label: string;
  clientesEmAtraso: number;
  clientesAtrasoLiberados: number;
  clientesAtrasoBloqueados: number;
  faturasEmAtraso: number;
  valorTotalAtraso: number;
}

export interface ISPFYOverdueAnalyticsResult {
  fetchedAt: string;
  totalClientesEmAtraso: number;
  totalClientesAtrasoLiberados: number;
  totalClientesAtrasoBloqueados: number;
  totalFaturasEmAtraso: number;
  valorTotalAtraso: number;
  totalBaseAtiva: number;
  taxaGeralInadimplencia: number;
  porDiaVencimento: ISPFYOverdueDueDayGroup[];
  porDataVencimento: ISPFYOverdueExactDateGroup[];
  clientes: ISPFYOverdueClientItem[];
}

export interface ISPFYBoletoToolDetalhe {
  id: string;
  vencimento: string;
  valor: string;
  linha: string;
  link: string;
  pix: string;
}

export interface ISPFYBandwidthSummary30d {
  idPonto: string;
  dataInicial: string;
  dataFinal: string;
  downloadKbytes: number;
  uploadKbytes: number;
  downloadGb: number;
  uploadGb: number;
}

export interface ISPFYPlanoTeste {
  id: string | number;
  nome?: string;
  plano?: string;
  descricao?: string;
  velocidade_download?: number | string;
  velocidade_upload?: number | string;
  valor?: number | string;
  [key: string]: unknown;
}

export interface ISPFYPopDevice {
  id: string;
  id_pop?: string;
  nome?: string;
  modelo?: string;
  ip?: string;
  fabricante?: string;
  status?: string;
  [key: string]: unknown;
}

export interface ISPFYPopDeviceInterface {
  id: string;
  id_dispositivo?: string;
  id_pop?: string;
  nome?: string;
  descricao?: string;
  velocidade?: string;
  status?: string;
  [key: string]: unknown;
}

export interface ISPFYGeoFiberSplitter {
  id: string;
  id_caixa?: string;
  id_cto?: string;
  nome?: string;
  tipo?: string;
  capacidade?: number | string;
  portas?: number | string;
  [key: string]: unknown;
}

export interface ISPFYGeoFiberSplitterVia {
  id: string;
  id_splitter?: string;
  porta?: number | string;
  status?: string;
  id_ponto?: string;
  id_cliente?: string;
  observacao?: string;
  [key: string]: unknown;
}

export interface ISPFYCarteira {
  id: string;
  nome?: string;
  descricao?: string;
  banco?: string;
  ativo?: string;
  [key: string]: unknown;
}

export interface ISPFYOutageDetectionConfig {
  minClientesOfflineRua: number;
  minPercentualRua: number;
  minClientesOfflineBairro: number;
  minPercentualBairro: number;
  ignorarOfflineAntigoHoras: number;
  confirmarAoVivoAntesEnviar: boolean;
  minChecagensConsecutivas: number;
}

export interface ISPFYMassOutageStreetItem {
  ruaKey: string;
  ruaLabel: string;
  desconectados: number;
  totalAtivos: number;
  percentualOffline: number;
  atingiuMetadeOuMais: boolean;
  totalClientesUnicos?: number;
  clientesOfflineUnicos?: number;
  clienteIdsOffline?: string[];
  offlineAntigosIgnorados?: number;
}

export interface ISPFYOutageCtoSummary {
  ctoId: string;
  ctoLabel: string;
  desconectados: number;
  totalNaCto: number;
  latitude?: number | null;
  longitude?: number | null;
}

export interface ISPFYMassOutageAlert {
  incidentKey: string;
  tipoAlerta: 'rua_e_bairro' | 'bairro';
  bairroKey: string;
  bairroLabel: string;
  totalAtivosNoBairro: number;
  desconectadosNoBairro: number;
  desconectados: number;
  percentualOffline: number;
  ruaPrincipal?: ISPFYMassOutageStreetItem | null;
  ctoPrincipal?: ISPFYOutageCtoSummary | null;
  ruasAfetadas: ISPFYMassOutageStreetItem[];
  pontoIds: string[];
  clientesNomes: string[];
  clienteIdsOffline?: string[];
  totalClientesUnicos?: number;
  offlineAntigosIgnorados?: number;
}

export interface ISPFYOutageWatchRecord {
  incidentKey: string;
  active: boolean;
  tipoAlerta: 'rua_e_bairro' | 'bairro';
  bairroKey: string;
  bairroLabel: string;
  ruaKey?: string;
  ruaLabel?: string | null;
  ctoPrincipal?: ISPFYOutageCtoSummary | null;
  totalRua: number;
  offlineRua: number;
  percentualRua: number;
  totalBairro: number;
  offlineBairro: number;
  percentualBairro: number;
  firstDetectedAtMs: number;
  lastSeenAtMs: number;
  consecutiveHits?: number;
  offlineAntigosIgnorados?: number;
  totalClientesUnicosRua?: number;
  offlineClientesUnicosRua?: number;
  totalClientesUnicosBairro?: number;
  offlineClientesUnicosBairro?: number;
  verifiedLiveOfflineCount?: number | null;
  whatsappBlockedReason?: string | null;
  whatsappSentAtMs?: number | null;
  whatsappGroupId?: string | null;
  whatsappGroupName?: string | null;
  whatsappError?: string | null;
  resolvedAtMs?: number | null;
}

export interface ISPFYActiveRegionOutage {
  id: string;
  ativo: boolean;
  ativa?: boolean;
  bairros: string[];
  bairro?: string;
  cidade?: string | null;
  titulo: string;
  motivo?: string;
  mensagem: string;
  previsaoRetorno?: string | null;
  updatedAt?: unknown;
}






