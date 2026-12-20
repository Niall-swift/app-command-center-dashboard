import React, { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  AlertTriangle,
  Box,
  ChevronLeft,
  Compass,
  Crosshair,
  Home,
  Layers,
  LocateFixed,
  MapPin,
  Pause,
  Pencil,
  Play,
  Search,
  Sparkles,
  UtilityPole,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  ActiveStreetOutageSummary,
  NetworkMapCto,
  NetworkMapCtoMetrics,
  NetworkMapPole,
} from '@/services/networkMapService';
import type { ISPFYClientRegionRecord } from '@/types/ispfy';

export type NetworkMapFilterTab = 'all' | 'offline' | 'ctos' | 'poles' | 'clients';

export interface NetworkMapLayersState {
  clientsOnline: boolean;
  clientsOffline: boolean;
  clientsBlocked: boolean;
  ctos: boolean;
  poles: boolean;
  outageStreets: boolean;
  cables: boolean;
  technicians: boolean;
}

export interface NetworkMapGeocodeProgress {
  running: boolean;
  mode: 'outages' | 'offline' | 'all' | null;
  done: number;
  total: number;
  currentLabel: string;
}

interface NetworkMapSidebarProps {
  open: boolean;
  onClose: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeTab: NetworkMapFilterTab;
  onTabChange: (tab: NetworkMapFilterTab) => void;
  layers: NetworkMapLayersState;
  onToggleLayer: (key: keyof NetworkMapLayersState) => void;
  stats: {
    totalClients: number;
    onlineClients: number;
    offlineClients: number;
    blockedClients: number;
    mappedClientsCount: number;
    mappedStreetsCount: number;
    totalStreetsCount: number;
    polesCount: number;
    ctosCount: number;
    totalVagas: number;
    vagasLivres: number;
  };
  outageStreets: ActiveStreetOutageSummary[];
  ctos: NetworkMapCto[];
  ctoMetricsMap: Map<string, NetworkMapCtoMetrics>;
  poles: NetworkMapPole[];
  clients: ISPFYClientRegionRecord[];
  isClientMapped: (rec: ISPFYClientRegionRecord) => boolean;
  geocodeProgress: NetworkMapGeocodeProgress;
  onStartGeocodeBatch: (mode: 'offline' | 'all') => void;
  onStopGeocodeBatch: () => void;
  onFocusOutageStreet: (street: ActiveStreetOutageSummary) => void;
  onFocusCto: (cto: NetworkMapCto) => void;
  onEditCto: (cto: NetworkMapCto) => void;
  onFocusPole: (pole: NetworkMapPole) => void;
  onEditPole: (pole: NetworkMapPole) => void;
  onFocusClient: (record: ISPFYClientRegionRecord) => void;
  onInspectClient: (record: ISPFYClientRegionRecord) => void;
}

export const NetworkMapSidebar: React.FC<NetworkMapSidebarProps> = ({
  open,
  onClose,
  searchQuery,
  onSearchChange,
  activeTab,
  onTabChange,
  layers,
  onToggleLayer,
  stats,
  outageStreets,
  ctos,
  ctoMetricsMap,
  poles,
  clients,
  isClientMapped,
  geocodeProgress,
  onStartGeocodeBatch,
  onStopGeocodeBatch,
  onFocusOutageStreet,
  onFocusCto,
  onEditCto,
  onFocusPole,
  onEditPole,
  onFocusClient,
  onInspectClient,
}) => {
  const [layersExpanded, setLayersExpanded] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredCtos = useMemo(() => {
    const base = normalizedQuery
      ? ctos.filter(
          (c) =>
            c.nome.toLowerCase().includes(normalizedQuery) ||
            (c.codigo || '').toLowerCase().includes(normalizedQuery) ||
            (c.rua || '').toLowerCase().includes(normalizedQuery) ||
            (c.bairro || '').toLowerCase().includes(normalizedQuery)
        )
      : ctos;
    return base.slice(0, 60);
  }, [ctos, normalizedQuery]);

  const filteredPoles = useMemo(() => {
    const base = normalizedQuery
      ? poles.filter(
          (p) =>
            p.codigo.toLowerCase().includes(normalizedQuery) ||
            (p.nome || '').toLowerCase().includes(normalizedQuery) ||
            (p.rua || '').toLowerCase().includes(normalizedQuery) ||
            (p.bairro || '').toLowerCase().includes(normalizedQuery)
        )
      : poles;
    return base.slice(0, 60);
  }, [poles, normalizedQuery]);

  const filteredClients = useMemo(() => {
    const base = clients.filter((c) => {
      if (!c.isContractActive) return false;
      if (activeTab === 'offline' && c.connectionHealth !== 'desconectado') return false;
      if (!normalizedQuery) return true;
      return (
        c.nome.toLowerCase().includes(normalizedQuery) ||
        c.enderecoCompleto.toLowerCase().includes(normalizedQuery) ||
        c.ruaLabel.toLowerCase().includes(normalizedQuery) ||
        c.bairroLabel.toLowerCase().includes(normalizedQuery) ||
        c.usuarioPppoe.toLowerCase().includes(normalizedQuery)
      );
    });

    // Prioriza clientes offline e mapeados no topo para acesso rápido
    return base
      .slice()
      .sort((a, b) => {
        const aOff = a.connectionHealth === 'desconectado' ? 0 : 1;
        const bOff = b.connectionHealth === 'desconectado' ? 0 : 1;
        if (aOff !== bOff) return aOff - bOff;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      })
      .slice(0, 60);
  }, [clients, activeTab, normalizedQuery]);

  if (!open) return null;

  const streetCoveragePct =
    stats.totalStreetsCount > 0
      ? Math.min(100, Math.round((stats.mappedStreetsCount / stats.totalStreetsCount) * 100))
      : 0;

  return (
    <aside className="w-full sm:w-[348px] shrink-0 h-full border-r border-border/70 bg-card/95 backdrop-blur-xl flex flex-col z-20 overflow-hidden shadow-xl sm:shadow-none">
      {/* Header do Painel */}
      <div className="px-3.5 py-3 border-b border-border/60 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-primary/12 text-primary flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-semibold truncate">Mapa FTTH & Clientes</h2>
              <Badge variant="outline" className="text-[9px] px-1.5 py-0 h-4 shrink-0">
                Nova Iguaçu • RJ
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              {stats.mappedClientsCount} de {stats.totalClients} clientes plotados
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0"
          onClick={onClose}
          title="Recolher painel"
        >
          <ChevronLeft className="w-4 h-4" />
        </Button>
      </div>

      {/* KPIs Compactos */}
      <div className="grid grid-cols-3 gap-1.5 px-3 py-2.5 border-b border-border/50 bg-muted/20">
        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-2 py-1.5">
          <div className="flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
            <Wifi className="w-3 h-3" />
            Online
          </div>
          <p className="text-sm font-bold tabular-nums">{stats.onlineClients}</p>
        </div>
        <button
          type="button"
          onClick={() => onTabChange('offline')}
          className="rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1.5 text-left hover:bg-red-500/15 transition-colors"
        >
          <div className="flex items-center gap-1 text-[10px] text-red-600 dark:text-red-400 font-medium">
            <WifiOff className="w-3 h-3" />
            Sem Net
          </div>
          <p className="text-sm font-bold tabular-nums text-red-600 dark:text-red-400">
            {stats.offlineClients}
          </p>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('ctos')}
          className="rounded-lg border border-blue-500/25 bg-blue-500/8 px-2 py-1.5 text-left hover:bg-blue-500/15 transition-colors"
        >
          <div className="flex items-center gap-1 text-[10px] text-blue-600 dark:text-blue-400 font-medium">
            <Box className="w-3 h-3" />
            Vagas CTO
          </div>
          <p className="text-sm font-bold tabular-nums">
            {stats.vagasLivres}
            <span className="text-[10px] font-normal text-muted-foreground">
              /{stats.totalVagas}
            </span>
          </p>
        </button>
      </div>

      {/* Área de Rolagem */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-3">
        {/* Ruas com Rompimento */}
        {outageStreets.length > 0 && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/8 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 animate-pulse" />
                Ruas em Rompimento ({outageStreets.length})
              </span>
              <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                Em Vermelho
              </Badge>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
              {outageStreets.map((street) => (
                <button
                  key={street.streetKey}
                  type="button"
                  onClick={() => onFocusOutageStreet(street)}
                  className="w-full rounded-lg border border-red-500/25 bg-background/85 hover:bg-red-500/12 px-2.5 py-1.5 text-left transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{street.ruaLabel}</p>
                    <p className="text-[10px] text-muted-foreground truncate">
                      {street.bairroLabel} • {street.offlineCount}/{street.totalCount} off ({street.percentOffline}%)
                    </p>
                  </div>
                  <LocateFixed className="w-3.5 h-3.5 text-red-500 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Geocodificação de Endereços */}
        <div className="rounded-xl border border-border/70 bg-muted/25 p-2.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              Geocodificação de Endereços
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {stats.mappedStreetsCount}/{stats.totalStreetsCount} ruas ({streetCoveragePct}%)
            </span>
          </div>

          <div className="h-1.5 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${streetCoveragePct}%` }}
            />
          </div>

          {geocodeProgress.running ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="truncate">{geocodeProgress.currentLabel}</span>
                <span className="tabular-nums shrink-0 ml-2">
                  {geocodeProgress.done}/{geocodeProgress.total}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full h-7 text-xs"
                onClick={onStopGeocodeBatch}
              >
                <Pause className="w-3 h-3 mr-1.5" />
                Pausar Geocodificação
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-7 text-[11px]"
                onClick={() => onStartGeocodeBatch('offline')}
                disabled={stats.offlineClients === 0}
              >
                <WifiOff className="w-3 h-3 mr-1 text-red-500" />
                Mapear Offlines
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-[11px]"
                onClick={() => onStartGeocodeBatch('all')}
              >
                <Play className="w-3 h-3 mr-1 text-primary" />
                Mapear Ruas
              </Button>
            </div>
          )}
        </div>

        {/* Camadas Retrátil */}
        <div className="rounded-xl border border-border/70 overflow-hidden">
          <button
            type="button"
            onClick={() => setLayersExpanded((v) => !v)}
            className="w-full px-3 py-2 bg-muted/20 hover:bg-muted/35 flex items-center justify-between text-xs font-medium transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-primary" />
              Camadas do Mapa
            </span>
            <span className="text-[11px] text-muted-foreground">
              {layersExpanded ? 'Ocultar' : 'Configurar'}
            </span>
          </button>
          {layersExpanded && (
            <div className="p-2.5 grid grid-cols-2 gap-1.5 bg-background/50 border-t border-border/50 text-[11px]">
              {(
                [
                  ['clientsOnline', 'Clientes Online'],
                  ['clientsOffline', 'Clientes Sem Net'],
                  ['clientsBlocked', 'Bloqueados'],
                  ['outageStreets', 'Ruas Vermelhas'],
                  ['ctos', 'CTOs e Vagas'],
                  ['poles', 'Postes'],
                  ['cables', 'Cabos Drop'],
                  ['technicians', 'Técnicos GPS'],
                ] as Array<[keyof NetworkMapLayersState, string]>
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-1.5 cursor-pointer rounded-md px-1.5 py-1 hover:bg-accent/60"
                >
                  <input
                    type="checkbox"
                    checked={layers[key]}
                    onChange={() => onToggleLayer(key)}
                    className="rounded border-border accent-primary"
                  />
                  <span className="truncate">{label}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Busca e Abas */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar cliente, rua, CTO ou poste..."
              className="pl-8 pr-8 h-8 text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {(
              [
                ['all', 'Tudo'],
                ['offline', `Off (${stats.offlineClients})`],
                ['ctos', `CTOs (${stats.ctosCount})`],
                ['poles', `Postes (${stats.polesCount})`],
                ['clients', 'Clientes'],
              ] as Array<[NetworkMapFilterTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors ${
                  activeTab === id
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-muted/60 text-muted-foreground hover:bg-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Listagem: CTOs */}
        {(activeTab === 'all' || activeTab === 'ctos') && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-0.5">
              <span>CTOs & Vagas ({filteredCtos.length})</span>
            </div>
            {filteredCtos.length === 0 ? (
              <p className="text-xs text-muted-foreground px-1 py-2">
                Nenhuma CTO cadastrada ainda. Use &ldquo;+ CTO&rdquo; no topo para marcar no mapa.
              </p>
            ) : (
              <div className="space-y-1.5">
                {filteredCtos.map((cto) => {
                  const m = ctoMetricsMap.get(cto.id);
                  const livres = m ? m.vagasLivres : cto.capacidade;
                  const total = cto.capacidade;
                  const pct = m ? m.ocupacaoPercent : 0;
                  const badgeCls =
                    livres === 0
                      ? 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30'
                      : livres <= 2
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                      : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';

                  return (
                    <div
                      key={cto.id}
                      className="rounded-lg border border-border/70 bg-background/70 p-2 hover:border-primary/40 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onFocusCto(cto)}
                          className="flex items-center gap-1.5 min-w-0 text-left flex-1"
                        >
                          <Box className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                          <span className="text-xs font-semibold truncate">{cto.nome}</span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${badgeCls}`}>
                            {livres}/{total} livres
                          </span>
                          <button
                            type="button"
                            onClick={() => onEditCto(cto)}
                            title="Editar CTO / Ver Portas"
                            className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      {(cto.rua || cto.bairro) && (
                        <p className="text-[10px] text-muted-foreground truncate mt-0.5 pl-5">
                          {[cto.rua, cto.bairro].filter(Boolean).join(' • ')}
                        </p>
                      )}
                      <div className="mt-1.5 h-1 rounded-full bg-muted overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            livres === 0
                              ? 'bg-red-500'
                              : livres <= 2
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Listagem: Postes */}
        {(activeTab === 'all' || activeTab === 'poles') && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-0.5">
              <span>Postes ({filteredPoles.length})</span>
            </div>
            {filteredPoles.length === 0 ? (
              <p className="text-xs text-muted-foreground px-1 py-1.5">
                Nenhum poste cadastrado ainda. Clique em &ldquo;+ Poste&rdquo; para adicionar.
              </p>
            ) : (
              <div className="space-y-1">
                {filteredPoles.map((pole) => (
                  <div
                    key={pole.id}
                    className="rounded-lg border border-border/60 bg-background/60 px-2.5 py-1.5 flex items-center justify-between gap-2 hover:border-amber-500/40 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onFocusPole(pole)}
                      className="flex items-center gap-1.5 min-w-0 text-left flex-1"
                    >
                      <UtilityPole className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium truncate">{pole.codigo}</p>
                        {(pole.nome || pole.rua) && (
                          <p className="text-[10px] text-muted-foreground truncate">
                            {pole.nome || pole.rua}
                          </p>
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditPole(pole)}
                      className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground shrink-0"
                      title="Editar Poste"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Listagem: Clientes */}
        {(activeTab === 'all' || activeTab === 'offline' || activeTab === 'clients') && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-0.5">
              <span>
                {activeTab === 'offline' ? 'Clientes Sem Internet' : 'Clientes'} (
                {filteredClients.length})
              </span>
            </div>
            <div className="space-y-1">
              {filteredClients.map((cli) => {
                const isOff = cli.connectionHealth === 'desconectado';
                const mapped = isClientMapped(cli);
                return (
                  <div
                    key={cli.pontoId}
                    className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 transition-colors ${
                      isOff
                        ? 'border-red-500/35 bg-red-500/6 hover:bg-red-500/12'
                        : 'border-border/60 bg-background/60 hover:border-primary/35'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => (mapped ? onFocusClient(cli) : onInspectClient(cli))}
                      className="flex items-start gap-2 min-w-0 text-left flex-1"
                    >
                      <Home
                        className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                          isOff
                            ? 'text-red-500'
                            : cli.isBlocked
                            ? 'text-amber-500'
                            : 'text-emerald-500'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium truncate">{cli.nome}</p>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {cli.enderecoCompleto} • {cli.bairroLabel}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {mapped ? (
                        <button
                          type="button"
                          onClick={() => onFocusClient(cli)}
                          title="Ir para o pino no mapa"
                          className="p-1 rounded hover:bg-accent text-primary"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onInspectClient(cli)}
                          title="Mapear ou vincular cliente"
                          className="p-1 rounded hover:bg-accent text-muted-foreground"
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
