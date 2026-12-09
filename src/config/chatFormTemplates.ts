export type ChatFormTemplateKey =
  | 'instalacao'
  | 'cadastro'
  | 'suporte'
  | 'personalizado';

export type ChatFormFieldType = 'text' | 'tel' | 'cep' | 'email' | 'textarea' | 'select';

export interface ChatFormFieldDef {
  key: string;
  label: string;
  placeholder: string;
  type: ChatFormFieldType;
  required?: boolean;
  minLength?: number;
  options?: string[];
  colSpan?: 1 | 2;
}

export interface ChatFormTemplate {
  key: ChatFormTemplateKey;
  title: string;
  shortTitle: string;
  description: string;
  introMessage: string;
  autoTag?: string;
  defaultFieldKeys: string[];
}

export const ALL_CHAT_FORM_FIELDS: readonly ChatFormFieldDef[] = [
  {
    key: 'nome',
    label: 'Nome Completo',
    placeholder: 'Ex: Maria Aparecida da Silva',
    type: 'text',
    required: true,
    colSpan: 2,
  },
  {
    key: 'cpfCnpj',
    label: 'CPF ou CNPJ',
    placeholder: '000.000.000-00',
    type: 'text',
    required: true,
    colSpan: 1,
  },
  {
    key: 'telefone',
    label: 'WhatsApp / Telefone',
    placeholder: '(85) 99999-9999',
    type: 'tel',
    required: true,
    colSpan: 1,
  },
  {
    key: 'email',
    label: 'E-mail',
    placeholder: 'seu@email.com',
    type: 'email',
    required: false,
    colSpan: 2,
  },
  {
    key: 'cep',
    label: 'CEP',
    placeholder: '00000-000',
    type: 'cep',
    required: true,
    colSpan: 1,
  },
  {
    key: 'bairro',
    label: 'Bairro',
    placeholder: 'Centro / Bairro',
    type: 'text',
    required: true,
    colSpan: 1,
  },
  {
    key: 'cidade',
    label: 'Cidade / UF',
    placeholder: 'Ex: Jaguaribe - CE',
    type: 'text',
    required: true,
    colSpan: 1,
  },
  {
    key: 'rua',
    label: 'Rua / Logradouro',
    placeholder: 'Rua, Avenida ou Travessa',
    type: 'text',
    required: true,
    colSpan: 2,
  },
  {
    key: 'numero',
    label: 'Número da Casa',
    placeholder: 'Ex: 120 ou S/N',
    type: 'text',
    required: true,
    colSpan: 1,
  },
  {
    key: 'referencia',
    label: 'Ponto de Referência',
    placeholder: 'Ex: Próximo à praça, casa de muro azul',
    type: 'text',
    required: false,
    colSpan: 1,
  },
  {
    key: 'plano',
    label: 'Plano de Interesse',
    placeholder: 'Selecione o plano desejado',
    type: 'select',
    options: [
      'Fibra 150 Mega 64,99 R$',
      'Fibra 300 Mega 79,99 R$',
      'Fibra 550 Mega 99,99 R$',
      'Fibra 700 Mega 119,99 R$',
    ],
    required: false,
    colSpan: 1,
  },
  {
    key: 'vencimento',
    label: 'Vencimento Disponível',
    placeholder: 'Selecione o dia de vencimento (05, 10, 15, 20 ou 25)',
    type: 'select',
    options: ['05', '10', '15', '20', '25'],
    required: false,
    colSpan: 1,
  },
  {
    key: 'wifiNome',
    label: 'Nome da Rede Wi-Fi',
    placeholder: 'Ex: FamiliaSilva_5G',
    type: 'text',
    required: false,
    colSpan: 1,
  },
  {
    key: 'wifiSenha',
    label: 'Senha do Wi-Fi (mín. 8 caracteres)',
    placeholder: 'Mínimo 8 caracteres',
    type: 'text',
    required: false,
    minLength: 8,
    colSpan: 1,
  },
  {
    key: 'melhorHorario',
    label: 'Melhor Horário para Visita/Contato',
    placeholder: 'Selecione o turno',
    type: 'select',
    options: ['Manhã (08h às 12h)', 'Tarde (13h às 17h)', 'Comercial (Qualquer horário)'],
    required: false,
    colSpan: 1,
  },
  {
    key: 'problema',
    label: 'Descrição do Problema / Luzes do Roteador',
    placeholder: 'Descreva o que está acontecendo e a cor das luzes na ONT/roteador',
    type: 'textarea',
    required: true,
    colSpan: 2,
  },
  {
    key: 'observacoes',
    label: 'Observações Adicionais',
    placeholder: 'Alguma informação extra para nossa equipe?',
    type: 'textarea',
    required: false,
    colSpan: 2,
  },
] as const;

export const CHAT_FORM_FIELD_MAP = new Map<string, ChatFormFieldDef>(
  ALL_CHAT_FORM_FIELDS.map((f) => [f.key, f])
);

export const CHAT_FORM_TEMPLATES: readonly ChatFormTemplate[] = [
  {
    key: 'instalacao',
    title: 'Pedido de Instalação AVL Telecom',
    shortTitle: 'Pedido de Instalação',
    description:
      'Preencha seus dados abaixo para verificarmos a viabilidade e agendarmos sua instalação.',
    introMessage:
      'Para agilizar seu pedido de instalação na *AVL Telecom*, preencha o formulário seguro pelo link abaixo:',
    autoTag: 'pedido_instalacao',
    defaultFieldKeys: [
      'nome',
      'cpfCnpj',
      'telefone',
      'cep',
      'rua',
      'numero',
      'bairro',
      'cidade',
      'referencia',
      'plano',
      'vencimento',
      'wifiNome',
      'wifiSenha',
      'melhorHorario',
      'observacoes',
    ],
  },
  {
    key: 'cadastro',
    title: 'Atualização Cadastral AVL Telecom',
    shortTitle: 'Atualização Cadastral',
    description:
      'Informe os dados atualizados de endereço, telefone e referência para manter seu cadastro em dia.',
    introMessage:
      'Para atualizar seu endereço ou telefone no cadastro da *AVL Telecom*, acesse e envie o formulário rápido abaixo:',
    defaultFieldKeys: [
      'nome',
      'cpfCnpj',
      'telefone',
      'email',
      'cep',
      'rua',
      'numero',
      'bairro',
      'cidade',
      'referencia',
    ],
  },
  {
    key: 'suporte',
    title: 'Solicitação de Suporte Técnico',
    shortTitle: 'Suporte Técnico',
    description:
      'Conte o que está acontecendo com sua conexão e informe o melhor horário para atendimento técnico.',
    introMessage:
      'Para agilizar sua avaliação técnica na *AVL Telecom*, preencha as informações no formulário abaixo:',
    autoTag: 'suporte',
    defaultFieldKeys: [
      'nome',
      'telefone',
      'rua',
      'numero',
      'referencia',
      'melhorHorario',
      'problema',
    ],
  },
  {
    key: 'personalizado',
    title: 'Formulário de Atendimento AVL Telecom',
    shortTitle: 'Personalizado',
    description: 'Preencha os campos solicitados para continuarmos seu atendimento.',
    introMessage:
      'Por favor, preencha os dados solicitados no formulário da *AVL Telecom* pelo link abaixo:',
    defaultFieldKeys: ['nome', 'telefone', 'cep', 'rua', 'numero', 'referencia', 'observacoes'],
  },
] as const;

export const PUBLIC_CHAT_FORM_ENDPOINT =
  'https://us-central1-avl-telecom.cloudfunctions.net/publicChatForm';

export function buildWhatsAppTextQuestionnaire(
  title: string,
  fieldKeys: string[]
): string {
  const lines = fieldKeys
    .map((key) => CHAT_FORM_FIELD_MAP.get(key))
    .filter((f): f is ChatFormFieldDef => Boolean(f))
    .map((f) => {
      if (f.key === 'vencimento' && f.options?.length) {
        return `📅 *${f.label}* (${f.options.join(' • ')}): `;
      }
      if (f.key === 'plano' && f.options?.length) {
        return `📶 *${f.label}* (${f.options.join(' • ')}): `;
      }
      return `*${f.label}:* `;
    });

  return [
    `📋 *${title}*`,
    '',
    'Por favor, responda copiando e preenchendo os dados abaixo:',
    '',
    ...lines,
  ].join('\n');
}
