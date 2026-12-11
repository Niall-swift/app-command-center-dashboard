import type { SmartOltMatchReason, SmartOltOnuStatus } from '@/types/smartOlt';

export type StatusHelpSeverity = 'ok' | 'info' | 'warn' | 'critical';

export interface StatusHelpInfo {
  title: string;
  severity: StatusHelpSeverity;
  severityLabel: string;
  meaning: string;
  possibleCause?: string;
  recommendedAction?: string;
}

export function getContractStatusExplanation(statusRaw?: string | null): StatusHelpInfo {
  const s = (statusRaw || '').trim().toLowerCase();

  if (s === 'bloqueado' || s.includes('bloq') || s.includes('suspens') || s.includes('reduz')) {
    return {
      title: 'Contrato Bloqueado',
      severity: 'critical',
      severityLabel: 'Bloqueio',
      meaning:
        'O contrato está suspenso no ISPFY: o cliente não navega normalmente ou cai na página/regra de bloqueio.',
      possibleCause:
        'Fatura vencida após o prazo de tolerância ou bloqueio administrativo manual.',
      recommendedAction:
        'Verifique as faturas em aberto abaixo, envie a 2ª via/PIX ou avalie liberação em confiança no ISPFY.',
    };
  }

  if (s === 'ativo' || s.includes('ativ')) {
    return {
      title: 'Contrato Ativo',
      severity: 'ok',
      severityLabel: 'Liberado',
      meaning:
        'Plano habilitado normalmente no sistema financeiro para autenticar e navegar sem restrição.',
      possibleCause: 'Mensalidades em dia ou dentro do prazo de tolerância.',
      recommendedAction:
        'Se o cliente estiver sem internet mesmo ativo, confira a sessão PPPoE e o sinal da fibra (SmartOLT).',
    };
  }

  return {
    title: statusRaw ? `Contrato: ${statusRaw}` : 'Contrato Inativo',
    severity: 'warn',
    severityLabel: 'Atenção',
    meaning:
      'Contrato encerrado, cancelado ou ainda aguardando ativação — este login não recebe liberação automática.',
    possibleCause: 'Cancelamento, troca de plano/titularidade ou instalação pendente.',
    recommendedAction:
      'Confirme se há outro contrato ativo para o mesmo cliente antes de prestar suporte técnico.',
  };
}

export function getPppoeStatusExplanation(
  statusRaw?: string | null,
  ipWan?: string | null
): StatusHelpInfo {
  const s = (statusRaw || '').trim().toLowerCase();

  if (s === 'online' || s === 'conectado') {
    return {
      title: 'Sessão PPPoE Online',
      severity: 'ok',
      severityLabel: 'Conectado',
      meaning:
        'O roteador ou ONT do cliente autenticou no concentrador (BRAS) e está com sessão ativa na rede.',
      possibleCause: ipWan
        ? `Autenticação RADIUS validada com IP WAN ${ipWan} atribuído.`
        : 'Autenticação RADIUS validada e link ativo.',
      recommendedAction:
        'Se o cliente relatar lentidão ou falha em sites, cheque o sinal óptico (dBm), Wi-Fi ou reinicie o roteador.',
    };
  }

  if (s.includes('bloq')) {
    return {
      title: 'Sessão PPPoE Bloqueada',
      severity: 'critical',
      severityLabel: 'Restrito',
      meaning:
        'O login até pode estar registrado, mas o tráfego está retido em perfil/pool de bloqueio.',
      possibleCause: 'Suspensão financeira no ISPFY ou bloqueio aplicado manualmente.',
      recommendedAction:
        'Confira as faturas vencidas. Após a baixa, aguarde ~1 min ou peça para reiniciar o roteador.',
    };
  }

  return {
    title: 'Sessão PPPoE Offline',
    severity: 'critical',
    severityLabel: 'Desconectado',
    meaning:
      'Não há sessão de internet autenticada para este login no concentrador neste momento.',
    possibleCause:
      'Roteador/ONT desligado da tomada, cabo WAN desconectado, fibra rompida (LOS) ou erro de discagem PPPoE.',
    recommendedAction:
      'Compare com o card Fibra / ONT: Power Fail indica falta de energia; LOS indica cabo de fibra; ONT Online aponta para roteador ou cabo WAN.',
  };
}

export function getIpWanExplanation(ipWan: string): StatusHelpInfo {
  const trimmed = ipWan.trim();
  const parts = trimmed.split('.').map((p) => Number(p));
  const isCgnat =
    parts.length === 4 && parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127;
  const isPrivate =
    parts.length === 4 &&
    (parts[0] === 10 ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31));

  if (isCgnat) {
    return {
      title: `IP WAN ${trimmed} (CGNAT)`,
      severity: 'info',
      severityLabel: 'CGNAT',
      meaning:
        'Endereço da faixa 100.64.0.0/10 compartilhado entre assinantes. Funciona normalmente para navegação, streaming e jogos comuns.',
      possibleCause: 'Política padrão de distribuição IPv4 do provedor.',
      recommendedAction:
        'Caso o cliente precise abrir portas (câmeras/DVR ou servidor próprio), consulte se precisa de IP público dedicado.',
    };
  }

  if (isPrivate) {
    return {
      title: `IP WAN ${trimmed} (Rede Interna)`,
      severity: 'warn',
      severityLabel: 'Pool Privado',
      meaning:
        'Endereço de faixa privada atribuído à sessão — pode indicar pool restrito/bloqueio ou roteamento interno.',
      possibleCause: 'Perfil de bloqueio financeiro, manutenção ou pool de gerência.',
      recommendedAction:
        'Verifique o status do contrato; se estiver Ativo, confira no ISPFY se o perfil PPPoE está correto.',
    };
  }

  return {
    title: `IP WAN ${trimmed}`,
    severity: 'ok',
    severityLabel: 'IP Atribuído',
    meaning:
      'Endereço IPv4 atual entregue pelo concentrador à sessão PPPoE do cliente.',
    recommendedAction:
      'Útil para testes de conectividade (ping/acesso remoto ao roteador quando habilitado).',
  };
}

export function getUsage30dExplanation(): StatusHelpInfo {
  return {
    title: 'Tráfego dos Últimos 30 Dias',
    severity: 'info',
    severityLabel: 'Consumo 30D',
    meaning:
      'Soma de Download + Upload registrada na sessão PPPoE deste ponto nos últimos 30 dias.',
    recommendedAction:
      'Ajuda a confirmar se a conexão vinha tendo tráfego normal antes de uma queda ou reclamação.',
  };
}

export function getOntStatusExplanation(status: SmartOltOnuStatus | string | undefined): StatusHelpInfo {
  switch (status) {
    case 'online':
      return {
        title: 'ONT Online (Fibra OK)',
        severity: 'ok',
        severityLabel: 'Sincronizada',
        meaning:
          'O aparelho de fibra (ONU/ONT) está ligado e autenticado com sucesso na OLT.',
        possibleCause: 'Link óptico contínuo entre a OLT/CTO e a residência do cliente.',
        recommendedAction:
          'Se o cliente continuar sem internet, o problema está depois da fibra (PPPoE offline, roteador Wi-Fi ou cabo de rede).',
      };
    case 'los':
      return {
        title: 'LOS — Sem Sinal Óptico',
        severity: 'critical',
        severityLabel: 'Rompimento / LOS',
        meaning:
          'A OLT perdeu totalmente a luz da fibra vinda da ONT ("Loss of Signal").',
        possibleCause:
          'Cabo de fibra rompido, conector verde solto/dobrado/sujo ou atenuação extrema no trecho.',
        recommendedAction:
          'Peça ao cliente para conferir se o LED LOS está piscando em vermelho e se o conector verde está bem encaixado. Persistindo, abra OS técnica.',
      };
    case 'power_fail':
      return {
        title: 'Power Fail — Sem Energia',
        severity: 'warn',
        severityLabel: 'Falta de Luz',
        meaning:
          'Antes de apagar, a ONT enviou o aviso de queda elétrica ("dying gasp") para a OLT. A fibra não rompeu.',
        possibleCause:
          'Queda de energia no imóvel, fonte desligada, tomada com mau contato ou botão Power desligado.',
        recommendedAction:
          'Confirme se há energia na casa e se a fonte do aparelho de fibra está acesa na tomada.',
      };
    case 'offline':
      return {
        title: 'ONT Offline',
        severity: 'critical',
        severityLabel: 'Sem Resposta',
        meaning:
          'A ONT não está respondendo à OLT neste momento e não reportou aviso recente de energia ou LOS.',
        possibleCause:
          'Equipamento desligado há bastante tempo, travado ou falha de comunicação óptica.',
        recommendedAction:
          'Peça para desligar a ONT da tomada por 15 segundos, religar e observar os LEDs (Power, PON e LOS).',
      };
    case 'login':
      return {
        title: 'Sincronizando (Log in)',
        severity: 'info',
        severityLabel: 'Conectando',
        meaning:
          'A ONT já enxergou a luz da OLT e está concluindo a autenticação/sincronização na porta PON.',
        possibleCause:
          'Aparelho acabou de ser ligado, voltou da energia ou está recebendo provisionamento.',
        recommendedAction:
          'Aguarde de 1 a 3 minutos e clique em Atualizar para conferir se ficou Online.',
      };
    default:
      return {
        title: 'Status Desconhecido na OLT',
        severity: 'info',
        severityLabel: 'Sem Retorno',
        meaning:
          'A OLT não retornou um estado padrão para esta ONT na última leitura em cache.',
        possibleCause: 'Oscilação temporária com o SmartOLT/OLT ou cadastro em atualização.',
        recommendedAction:
          'Clique em "Medir ao vivo" para buscar o estado atualizado direto na OLT.',
      };
  }
}

export function getOpticalSignalExplanation(rx: number | null): StatusHelpInfo {
  if (rx === null) {
    return {
      title: 'Sinal Óptico Sem Leitura',
      severity: 'info',
      severityLabel: 'Indisponível',
      meaning:
        'Não há medição recente de potência óptica (dBm) recebida pela ONT.',
      possibleCause:
        'ONT desligada/LOS no momento ou leitura ao vivo ainda não consultada na OLT.',
      recommendedAction:
        'Se a ONT estiver ligada, clique em "Medir ao vivo" para ler o nível óptico atual.',
    };
  }

  if (rx >= -24) {
    return {
      title: `Sinal Óptico Ótimo (${rx.toFixed(1)} dBm)`,
      severity: 'ok',
      severityLabel: 'Ideal (≥ -24)',
      meaning:
        'Potência de luz chegando com excelente qualidade (faixa ideal entre -15 e -24 dBm). Quanto mais próximo de -18 dBm, mais forte o sinal.',
      possibleCause: 'Emendas, conectores e atenuação da fibra dentro do padrão.',
      recommendedAction:
        'Fibra saudável. Eventual lentidão provavelmente é Wi-Fi, roteador ou servidor externo.',
    };
  }

  if (rx >= -27) {
    return {
      title: `Sinal Óptico em Atenção (${rx.toFixed(1)} dBm)`,
      severity: 'warn',
      severityLabel: 'Alerta (-24 a -27)',
      meaning:
        'O sinal ainda permite navegar, mas já apresenta perda óptica elevada (entre -24 e -27 dBm) e pouca margem de segurança.',
      possibleCause:
        'Cordão óptico dobrado/apertado, conector sujo, fusão atenuada ou caixa CTO próxima do limite.',
      recommendedAction:
        'Se houver reclamação de quedas ou lentidão, verifique dobras no cabo na casa ou agende revisão preventiva.',
    };
  }

  return {
    title: `Sinal Óptico Crítico (${rx.toFixed(1)} dBm)`,
    severity: 'critical',
    severityLabel: 'Crítico (< -27)',
    meaning:
      'Potência de luz muito fraca (abaixo de -27 dBm). No limite de desconexão da ONT.',
    possibleCause:
      'Fibra parcialmente rompida, dobra severa no cabo drop, conector danificado ou problema na CTO.',
    recommendedAction:
      'Alta chance de queda de pacotes, travamentos e LOS. Recomenda-se vistoria técnica para refazer conector/fusão.',
  };
}

export function getTx1310Explanation(signalRaw?: string | number | null): StatusHelpInfo {
  const numeric =
    typeof signalRaw === 'number'
      ? signalRaw
      : typeof signalRaw === 'string'
        ? parseFloat(signalRaw.replace(/[^\d.-]/g, ''))
        : NaN;
  const formatted = Number.isFinite(numeric)
    ? `${numeric.toFixed(2)} dBm`
    : signalRaw && signalRaw !== '-'
      ? String(signalRaw)
      : 'sem leitura';

  return {
    title: `Laser de Retorno 1310 nm (${formatted})`,
    severity: 'info',
    severityLabel: 'Tx ONT → OLT',
    meaning:
      'Potência do laser enviado pela ONT do cliente de volta para a OLT (comprimento de onda 1310 nm). Em operação normal costuma ficar entre +0,5 e +5 dBm.',
    recommendedAction:
      'Ajuda o técnico a avaliar se o transmissor óptico da ONT está saudável ou degradado.',
  };
}

export function getOntUptime7dExplanation(onlinePercent: number): StatusHelpInfo {
  const low = onlinePercent < 95;
  return {
    title: `Disponibilidade de ${onlinePercent.toFixed(1)}% em 7 dias`,
    severity: low ? 'warn' : 'ok',
    severityLabel: low ? 'Oscilações' : 'Estável',
    meaning:
      'Percentual de tempo em que esta ONT permaneceu autenticada e online na OLT nos últimos 7 dias.',
    recommendedAction: low
      ? 'Disponibilidade abaixo de 95% merece atenção — confira abaixo se as quedas foram por LOS (fibra) ou Energia.'
      : 'Link com boa estabilidade nos últimos 7 dias.',
  };
}

export function getMatchReasonExplanation(reason: SmartOltMatchReason | undefined): StatusHelpInfo {
  switch (reason) {
    case 'linked_id':
      return {
        title: 'ONT Vinculada Manualmente',
        severity: 'ok',
        severityLabel: 'Vínculo Fixo',
        meaning:
          'Este equipamento foi associado manualmente ao cliente no sistema.',
        recommendedAction:
          'Use "Trocar" abaixo se o cliente tiver mudado de ONU/ONT ou houver mais de um ponto.',
      };
    case 'sn':
      return {
        title: 'Vínculo por Serial (SN Exato)',
        severity: 'ok',
        severityLabel: 'Alta Precisão',
        meaning:
          'A ONT foi encontrada comparando exatamente o Número de Série (SN) registrado no ISPFY com o SmartOLT.',
      };
    case 'pppoe_exact':
    case 'pppoe_base':
      return {
        title: 'Vínculo pelo Login PPPoE',
        severity: 'ok',
        severityLabel: 'PPPoE',
        meaning:
          'A ONT foi localizada porque o login/descrição PPPoE no SmartOLT corresponde ao contrato do cliente.',
      };
    default:
      return {
        title: 'Vínculo por Nome do Cliente',
        severity: 'warn',
        severityLabel: 'Conferir SN',
        meaning:
          'A ONT foi associada apenas por semelhança de nome entre o ISPFY e o SmartOLT.',
        possibleCause: 'Sem SN ou PPPoE idêntico cadastrado para vínculo automático exato.',
        recommendedAction:
          'Confirme o SN na etiqueta do aparelho ou use "Trocar" se aparecerem homônimos.',
      };
  }
}

export function getOntHistoryMetricExplanation(
  metric: 'quedas' | 'los' | 'energia'
): StatusHelpInfo {
  if (metric === 'los') {
    return {
      title: 'Eventos LOS nos Últimos 7 Dias',
      severity: 'critical',
      severityLabel: 'Perda Óptica',
      meaning:
        'Quantidade de vezes em que a ONT caiu por falta de sinal óptico (fibra/conector) nos últimos 7 dias.',
      recommendedAction:
        'Muitos eventos LOS apontam defeito físico recorrente na fibra, conector ou caixa externa.',
    };
  }

  if (metric === 'energia') {
    return {
      title: 'Quedas de Energia nos Últimos 7 Dias',
      severity: 'warn',
      severityLabel: 'Elétrica',
      meaning:
        'Quantidade de vezes em que a ONT registrou desligamento elétrico ("Power Fail") nos últimos 7 dias.',
      recommendedAction:
        'Indica oscilações de energia no imóvel, cliente desligando da tomada ou fonte com mau contato.',
    };
  }

  return {
    title: 'Total de Quedas nos Últimos 7 Dias',
    severity: 'info',
    severityLabel: 'Estabilidade 7D',
    meaning:
      'Soma de todas as desconexões da ONT registradas na OLT nos últimos 7 dias (LOS + Energia + Offline).',
    recommendedAction:
      'Zero ou poucas quedas indicam link estável; muitas quedas pedem investigação preventiva.',
  };
}

export function getInvoicePeriodExplanation(
  periodStatus: 'vencida' | 'mes_atual' | 'proximo_mes'
): StatusHelpInfo {
  if (periodStatus === 'vencida') {
    return {
      title: 'Fatura Vencida em Aberto',
      severity: 'critical',
      severityLabel: 'Atraso',
      meaning:
        'Cobrança que já passou da data de vencimento e ainda não teve pagamento compensado no ISPFY.',
      possibleCause: 'Boleto/PIX ainda não pago ou compensação bancária em processamento.',
      recommendedAction:
        'Envie o PDF/PIX pelo botão abaixo ou consulte o comprovante se o cliente já pagou hoje.',
    };
  }

  if (periodStatus === 'mes_atual') {
    return {
      title: 'Fatura do Mês Atual',
      severity: 'info',
      severityLabel: 'Vence este Mês',
      meaning:
        'Mensalidade referente ao ciclo atual com vencimento dentro deste mês, ainda não vencida.',
      recommendedAction:
        'Você pode enviar a 2ª via em PDF ou o PIX Copia e Cola direto pelo chat.',
    };
  }

  return {
    title: 'Fatura Próxima / Futura',
    severity: 'ok',
    severityLabel: 'A Vencer',
    meaning:
      'Cobrança já emitida para o próximo ciclo de faturamento, dentro do prazo normal.',
  };
}

export function getVlanExplanation(vlan: string): StatusHelpInfo {
  return {
    title: `VLAN ${vlan}`,
    severity: 'info',
    severityLabel: 'Rede / OLT',
    meaning:
      'Identificador da VLAN de serviço configurada para este assinante na OLT (SmartOLT) / concentrador PPPoE.',
    possibleCause: 'Definida no Service Port da ONU ou no perfil da porta PON/CTO.',
    recommendedAction:
      'Essencial ao abrir O.S. para troca de ONU, reconfiguração de roteador em bridge ou verificação de autenticação.',
  };
}

export function getChatPresenceExplanation(isOnline: boolean): StatusHelpInfo {
  if (isOnline) {
    return {
      title: 'Contato Online no WhatsApp',
      severity: 'ok',
      severityLabel: 'WhatsApp Ativo',
      meaning:
        'O WhatsApp informou recentemente que este contato está com o aplicativo aberto ou conectado no momento.',
      recommendedAction:
        'Não representa o sinal da internet do ISPFY — para ver a fibra/PPPoE real, confira o painel do cliente à direita.',
    };
  }

  return {
    title: 'Conversa Individual no WhatsApp',
    severity: 'info',
    severityLabel: 'Canal WhatsApp',
    meaning:
      'Atendimento direto com este número via WhatsApp (status de presença em tempo real oculto ou offline no app).',
    recommendedAction:
      'Para saber se a internet do cliente está ligada, verifique os cards Contrato e Fibra / ONT à direita.',
  };
}

export interface ChatPresenceActivity {
  kind: 'typing' | 'recording';
  label: string;
}

export function getActiveChatPresenceActivity(
  client:
    | {
        isGroup?: boolean;
        presenceStatus?: string;
        presenceExpiresAtMs?: number;
        presenceParticipantName?: string | null;
      }
    | null
    | undefined,
  nowMs = Date.now()
): ChatPresenceActivity | null {
  if (!client || !client.presenceExpiresAtMs || client.presenceExpiresAtMs <= nowMs) {
    return null;
  }
  const status = String(client.presenceStatus || '').toUpperCase();
  const who =
    client.isGroup && client.presenceParticipantName
      ? client.presenceParticipantName.split(' ')[0]
      : '';
  if (status === 'COMPOSING') {
    return {
      kind: 'typing',
      label: who ? `${who} está digitando...` : 'digitando...',
    };
  }
  if (status === 'RECORDING') {
    return {
      kind: 'recording',
      label: who ? `${who} gravando áudio...` : 'gravando áudio...',
    };
  }
  return null;
}
