import type React from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Calendar,
  ClipboardList,
  Clock,
  DollarSign,
  Download,
  FileSpreadsheet,
  FileText,
  Film,
  Gift,
  Globe,
  Headphones,
  Home,
  Map,
  MapPin,
  MessageSquare,
  Package,
  Radar,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  Tv,
  Users,
  Wallet,
  Wrench,
} from '@/components/icons';

export interface SidebarNavItem {
  title: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: 'chat_unread' | 'region_offline' | 'new_intel' | 'explorer_360' | 'ispfy_web';
  matchPrefixes?: string[];
}

export type SidebarGroupAccent = 'blue' | 'emerald' | 'amber' | 'violet' | 'slate';

export interface SidebarNavGroup {
  id: string;
  label: string;
  accent: SidebarGroupAccent;
  icon: React.ComponentType<{ className?: string }>;
  defaultOpen: boolean;
  items: SidebarNavItem[];
}

export const SIDEBAR_NAV_GROUPS: SidebarNavGroup[] = [
  {
    id: 'noc',
    label: 'Operação & NOC',
    accent: 'blue',
    icon: Radar,
    defaultOpen: true,
    items: [
      { title: 'Dashboard', url: '/', icon: Home },
      { title: 'Clientes Bairro/Rua', url: '/ispfy/regiao', icon: MapPin, badgeKey: 'region_offline' },
      { title: 'Inteligência & CTO', url: '/ispfy/inteligencia', icon: Radar, badgeKey: 'new_intel' },
      { title: 'Nova O.S.', url: '/ispfy/nova-os', icon: ClipboardList },
      { title: 'Tickets & O.S.', url: '/ispfy/tickets', icon: Ticket },
      { title: 'Mapa da Rede', url: '/network-map', icon: Map },
      { title: 'Suporte Técnico', url: '/technical-support', icon: Wrench },
    ],
  },
  {
    id: 'atendimento',
    label: 'Atendimento & Z-API',
    accent: 'emerald',
    icon: Headphones,
    defaultOpen: true,
    items: [
      { title: 'Chat ao Vivo', url: '/chat', icon: MessageSquare, badgeKey: 'chat_unread' },
      { title: 'Envio em Massa', url: '/whatsapp/bulk', icon: Send },
      { title: 'Automações & Bot', url: '/bots', icon: Bot },
      { title: 'Notificações Push', url: '/notifications', icon: Bell },
      { title: 'Solicitações', url: '/requests', icon: FileText },
    ],
  },
  {
    id: 'ispfy_financeiro',
    label: 'ISPFY & Financeiro',
    accent: 'amber',
    icon: Wallet,
    defaultOpen: true,
    items: [
      {
        title: 'ISPFY Explorer',
        url: '/ispfy/consulta',
        icon: Users,
        badgeKey: 'explorer_360',
        matchPrefixes: ['/ispfy/consulta', '/ispfy/explorer', '/ispfy/cliente/'],
      },
      {
        title: 'ISPFY Web',
        url: '/ispfy/web',
        icon: Globe,
        badgeKey: 'ispfy_web',
      },
      { title: 'Financeiro & Caixa', url: '/ispfy/financeiro', icon: DollarSign },
      { title: 'Auditoria Base', url: '/ispfy/auditoria', icon: ShieldCheck },
      { title: 'Vencimentos Massa', url: '/ispfy/vencimentos', icon: Calendar },
      { title: 'Robô de Carência', url: '/ispfy/carencia', icon: Clock },
      { title: 'Relatório DICI', url: '/ispfy/dici', icon: FileSpreadsheet },
      { title: 'Exportar Ativos', url: '/ispfy/exportar-ativos', icon: Download },
    ],
  },
  {
    id: 'engajamento',
    label: 'Engajamento & AVL Play',
    accent: 'violet',
    icon: Sparkles,
    defaultOpen: false,
    items: [
      { title: 'Sorteio PreMix', url: '/raffle', icon: Gift },
      { title: 'Sorteios Pagos', url: '/paid-raffles', icon: Ticket },
      { title: 'Filmes', url: '/movies', icon: Film },
      { title: 'Séries', url: '/series', icon: Tv },
      { title: 'Métricas AVL Play', url: '/avlplay-analytics', icon: Activity },
      { title: 'Gestão de Prêmios', url: '/rewards-management', icon: Package },
      { title: 'Pedidos de Resgate', url: '/redemption-orders', icon: Package },
    ],
  },
  {
    id: 'sistema',
    label: 'Analytics & Sistema',
    accent: 'slate',
    icon: SlidersHorizontal,
    defaultOpen: false,
    items: [
      { title: 'Gráficos & BI', url: '/analytics', icon: BarChart3 },
      { title: 'Configurações', url: '/settings', icon: Settings },
    ],
  },
];
