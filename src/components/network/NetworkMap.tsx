import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/config/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useNetworkMonitor } from '@/contexts/NetworkMonitorContext';
import { useToast } from '@/hooks/use-toast';
import { ispfyService } from '@/services/ispfy/ispfyService';
import { CHAVE_RUA_VAZIA } from '@/services/ispfy/regionAuditHelpers';
import {
  DEFAULT_AVL_CENTER,
  NOVA_IGUACU_MAP_BOUNDS,
  buildActiveStreetOutages,
  buildAddressCacheKey,
  buildClientPinDocId,
  buildStreetCacheKey,
  buildStreetKey,
  computeCtoMetricsMap,
  deleteNetworkMapClientPin,
  deleteNetworkMapCto,
  deleteNetworkMapPole,
  geocodeAddressOsm,
  geocodeStreetOsm,
  getStreetRenderSegments,
  isInNovaIguacuBounds,
  isValidBrazilCoord,
  loadLocalGeocodeCache,
  persistLocalGeocodeCache,
  placePointAlongStreet,
  saveGeocodeCacheEntry,
  saveNetworkMapClientPin,
  saveNetworkMapCto,
  saveNetworkMapPole,
  subscribeNetworkMapClientPins,
  subscribeNetworkMapCtos,
  subscribeNetworkMapGeocodeCache,
  subscribeNetworkMapPoles,
  type ActiveStreetOutageSummary,
  type LatLngTuple,
  type NetworkMapClientPin,
  type NetworkMapCto,
  type NetworkMapGeocodeEntry,
  type NetworkMapPole,
} from '@/services/networkMapService';
import type { ISPFYClientRegionRecord } from '@/types/ispfy';
import {
  ClientPinDialog,
  CtoEditorDialog,
  PoleEditorDialog,
} from './NetworkMapModals';
import {
  NetworkMapSidebar,
  type NetworkMapFilterTab,
  type NetworkMapGeocodeProgress,
  type NetworkMapLayersState,
} from './NetworkMapSidebar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  AlertTriangle,
  Box,
  Compass,
  Crosshair,
  Globe,
  Map as MapIcon,
  Maximize2,
  Moon,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  UtilityPole,
  WifiOff,
  X,
} from 'lucide-react';

type MapTileMode = 'osm' | 'satellite' | 'dark';
type InteractionMode = 'select' | 'add_pole' | 'add_cto' | 'reposition_client';

interface TechnicianMarker {
  id: string;
  name: string;
  email: string;
  coordinates: LatLngTuple;
  status: 'online' | 'offline';
}

interface ResolvedClientPoint {
  record: ISPFYClientRegionRecord;
  coords: LatLngTuple;
  pin?: NetworkMapClientPin;
  coordSource: 'manual' | 'dragged' | 'ispfy' | 'geocoded' | 'cto';
}

const TILE_CONFIG: Record<
  MapTileMode,
  { label: string; url: string; attribution: string; maxZoom: number }
> = {
  osm: {
    label: 'Ruas',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap',
    maxZoom: 19,
  },
  satellite: {
    label: 'Satélite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri World Imagery',
    maxZoom: 19,
  },
  dark: {
    label: 'Escuro',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 20,
  },
};

function escapeHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function nextCodeSuggestion(prefix: string, existingNames: string[]): string {
  let maxNum = 0;
  for (const name of existingNames) {
    const match = name.toUpperCase().match(new RegExp(`^${prefix}[-_\\s]*(\\d+)`, 'i'));
    if (match) {
      maxNum = Math.max(maxNum, parseInt(match[1], 10) || 0);
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(2, '0')}`;
}

export const NetworkMap: React.FC = () => {
  const { toast } = useToast();
  const { user } = useAuth();
  const {
    dadosRegiao,
    carregandoRegiao,
    verificandoAgora,
    atualizarConexoes,
    revalidarPontoAoVivo,
    rompimentosEmMassa,
    rompimentosConfirmados,
    outagesMonitorados,
  } = useNetworkMonitor();

  // Estado UI do mapa
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [tileMode, setTileMode] = useState<MapTileMode>('osm');
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('select');
  const [repositionTarget, setRepositionTarget] =
    useState<ISPFYClientRegionRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<NetworkMapFilterTab>('all');
  const [layers, setLayers] = useState<NetworkMapLayersState>({
    clientsOnline: true,
    clientsOffline: true,
    clientsBlocked: true,
    ctos: true,
    poles: true,
    outageStreets: true,
    cables: true,
    technicians: true,
  });

  // Dados persistidos no Firestore
  const [poles, setPoles] = useState<NetworkMapPole[]>([]);
  const [ctos, setCtos] = useState<NetworkMapCto[]>([]);
  const [clientPins, setClientPins] = useState<NetworkMapClientPin[]>([]);
  const [geocodeCache, setGeocodeCache] = useState<
    Record<string, NetworkMapGeocodeEntry>
  >(() => loadLocalGeocodeCache());
  const [technicians, setTechnicians] = useState<TechnicianMarker[]>([]);
  const [ispfyClientCoords, setIspfyClientCoords] = useState<Map<string, LatLngTuple>>(
    () => new Map()
  );

  // Modais de criação/edição
  const [poleModalOpen, setPoleModalOpen] = useState(false);
  const [editingPole, setEditingPole] = useState<
    (Partial<NetworkMapPole> & { latitude: number; longitude: number }) | null
  >(null);

  const [ctoModalOpen, setCtoModalOpen] = useState(false);
  const [editingCto, setEditingCto] = useState<
    (Partial<NetworkMapCto> & { latitude: number; longitude: number }) | null
  >(null);

  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [inspectingClient, setInspectingClient] =
    useState<ISPFYClientRegionRecord | null>(null);

  // Controle de geocodificação em lote
  const [geocodeProgress, setGeocodeProgress] = useState<NetworkMapGeocodeProgress>({
    running: false,
    mode: null,
    done: 0,
    total: 0,
    currentLabel: '',
  });
  const geocodeAbortRef = useRef(false);
  const autoOutageGeocodedRef = useRef<Set<string>>(new Set());

  // Refs do Leaflet
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const outageLayerRef = useRef<L.LayerGroup | null>(null);
  const cablesLayerRef = useRef<L.LayerGroup | null>(null);
  const polesLayerRef = useRef<L.LayerGroup | null>(null);
  const ctosLayerRef = useRef<L.LayerGroup | null>(null);
  const clientsLayerRef = useRef<L.LayerGroup | null>(null);
  const techsLayerRef = useRef<L.LayerGroup | null>(null);
  const didInitialFitRef = useRef(false);

  // Subscriptions Firestore
  useEffect(() => {
    const unsubPoles = subscribeNetworkMapPoles(setPoles);
    const unsubCtos = subscribeNetworkMapCtos(setCtos);
    const unsubPins = subscribeNetworkMapClientPins(setClientPins);
    const unsubGeo = subscribeNetworkMapGeocodeCache((remoteEntries) => {
      setGeocodeCache((prev) => {
        const merged = { ...prev, ...remoteEntries };
        persistLocalGeocodeCache(merged);
        return merged;
      });
    });

    const unsubTechs = onSnapshot(collection(db, 'users'), (snap) => {
      const next: TechnicianMarker[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as {
          location?: { latitude?: unknown; longitude?: unknown };
          lastUpdate?: string;
          displayName?: string;
          email?: string;
        };
        const lat = d?.location?.latitude;
        const lng = d?.location?.longitude;
        if (!isValidBrazilCoord(lat, lng)) return;
        const diffMin = d.lastUpdate
          ? (Date.now() - new Date(d.lastUpdate).getTime()) / 60000
          : 999;
        next.push({
          id: docSnap.id,
          name: String(d.displayName || d.email?.split('@')[0] || 'Técnico'),
          email: String(d.email || ''),
          coordinates: [Number(lat), Number(lng)],
          status: diffMin < 15 ? 'online' : 'offline',
        });
      });
      setTechnicians(next);
    });

    return () => {
      unsubPoles();
      unsubCtos();
      unsubPins();
      unsubGeo();
      unsubTechs();
    };
  }, []);

  // Busca secundária não bloqueante de coordenadas salvas no ISPFY (/cliente)
  useEffect(() => {
    let active = true;
    ispfyService
      .fetchAllClientesAtivos()
      .then((clientes) => {
        if (!active) return;
        const map = new Map<string, LatLngTuple>();
        for (const c of clientes) {
          const lat = parseFloat(
            String(c.endereco_cobranca_latitude ?? c.latitude ?? '').replace(',', '.')
          );
          const lng = parseFloat(
            String(c.endereco_cobranca_longitude ?? c.longitude ?? '').replace(',', '.')
          );
          if (!isInNovaIguacuBounds(lat, lng)) continue;
          if (c.id) map.set(String(c.id), [lat, lng]);
        }
        setIspfyClientCoords(map);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Records ativos e índice rápido
  const allRegionRecords = useMemo(
    () => dadosRegiao?.records || [],
    [dadosRegiao?.records]
  );

  const recordsByPontoOrClient = useMemo(() => {
    const map = new Map<string, ISPFYClientRegionRecord>();
    for (const r of allRegionRecords) {
      if (r.pontoId) map.set(`p:${r.pontoId}`, r);
      if (r.clienteId && !map.has(`c:${r.clienteId}`)) {
        map.set(`c:${r.clienteId}`, r);
      }
    }
    return map;
  }, [allRegionRecords]);

  const pinByRecordKey = useMemo(() => {
    const map = new Map<string, NetworkMapClientPin>();
    for (const pin of clientPins) {
      if (pin.pontoId) map.set(`p:${pin.pontoId}`, pin);
      if (pin.clienteId) map.set(`c:${pin.clienteId}`, pin);
    }
    return map;
  }, [clientPins]);

  const ctoById = useMemo(() => {
    const m = new Map<string, NetworkMapCto>();
    for (const c of ctos) m.set(c.id, c);
    return m;
  }, [ctos]);

  const ctoMetricsMap = useMemo(
    () => computeCtoMetricsMap(ctos, clientPins, recordsByPontoOrClient),
    [ctos, clientPins, recordsByPontoOrClient]
  );

  // Resolve coordenadas de todos os clientes combinando Pino Manual > ISPFY > Cache Endereço/Rua > CTO
  const resolvedClients = useMemo<ResolvedClientPoint[]>(() => {
    const list: ResolvedClientPoint[] = [];
    for (const rec of allRegionRecords) {
      const pin =
        pinByRecordKey.get(`p:${rec.pontoId}`) ||
        pinByRecordKey.get(`c:${rec.clienteId}`);

      if (pin && isValidBrazilCoord(pin.latitude, pin.longitude)) {
        list.push({
          record: rec,
          coords: [pin.latitude, pin.longitude],
          pin,
          coordSource: pin.source === 'dragged' ? 'dragged' : 'manual',
        });
        continue;
      }

      const ispfyCoord = ispfyClientCoords.get(rec.clienteId);
      if (ispfyCoord) {
        list.push({
          record: rec,
          coords: ispfyCoord,
          pin,
          coordSource: 'ispfy',
        });
        continue;
      }

      const addrKey = buildAddressCacheKey(rec);
      const addrEntry = geocodeCache[addrKey];
      if (
        addrEntry &&
        addrEntry.status === 'found' &&
        isInNovaIguacuBounds(addrEntry.latitude, addrEntry.longitude)
      ) {
        list.push({
          record: rec,
          coords: [addrEntry.latitude, addrEntry.longitude],
          pin,
          coordSource: 'geocoded',
        });
        continue;
      }

      const stKey = buildStreetCacheKey(rec);
      const stEntry = geocodeCache[stKey];
      if (
        stEntry &&
        stEntry.status === 'found' &&
        isInNovaIguacuBounds(stEntry.latitude, stEntry.longitude)
      ) {
        const coords = placePointAlongStreet(
          stEntry,
          `${rec.pontoId}:${rec.numero || rec.nome}`
        );
        list.push({
          record: rec,
          coords,
          pin,
          coordSource: 'geocoded',
        });
        continue;
      }

      if (pin?.ctoId) {
        const linkedCto = ctoById.get(pin.ctoId);
        if (linkedCto) {
          const placed = placePointAlongStreet(
            { latitude: linkedCto.latitude, longitude: linkedCto.longitude },
            rec.pontoId || rec.clienteId
          );
          list.push({
            record: rec,
            coords: placed,
            pin,
            coordSource: 'cto',
          });
        }
      }
    }
    return list;
  }, [allRegionRecords, pinByRecordKey, ispfyClientCoords, geocodeCache, ctoById]);

  const resolvedCoordByPontoId = useMemo(() => {
    const map = new Map<string, ResolvedClientPoint>();
    for (const item of resolvedClients) {
      map.set(item.record.pontoId, item);
    }
    return map;
  }, [resolvedClients]);

  // Detecção de ruas em rompimento em tempo real
  const { streets: outageStreets, affectedStreetKeys } = useMemo(
    () =>
      buildActiveStreetOutages({
        rompimentosEmMassa,
        rompimentosConfirmados,
        outagesMonitorados,
        ruasResumo: dadosRegiao?.ruas,
      }),
    [rompimentosEmMassa, rompimentosConfirmados, outagesMonitorados, dadosRegiao?.ruas]
  );

  // Índices de ruas únicas para estatísticas & geocodificação
  const streetDescriptors = useMemo(() => {
    const map = new Map<
      string,
      {
        streetKey: string;
        cacheKey: string;
        ruaKey: string;
        ruaLabel: string;
        bairroKey: string;
        bairroLabel: string;
        cidade: string;
        cep: string;
        totalClients: number;
        offlineClients: number;
        isOutage: boolean;
      }
    >();

    for (const rec of allRegionRecords) {
      if (!rec.isContractActive || !rec.ruaKey || rec.ruaKey === CHAVE_RUA_VAZIA) continue;
      const streetKey = buildStreetKey(rec.bairroKey, rec.ruaKey);
      const cacheKey = buildStreetCacheKey(rec);
      const existing = map.get(streetKey);
      const isOff = rec.connectionHealth === 'desconectado';
      if (existing) {
        existing.totalClients += 1;
        if (isOff) existing.offlineClients += 1;
      } else {
        map.set(streetKey, {
          streetKey,
          cacheKey,
          ruaKey: rec.ruaKey,
          ruaLabel: rec.ruaLabel,
          bairroKey: rec.bairroKey,
          bairroLabel: rec.bairroLabel,
          cidade: rec.cidade,
          cep: rec.cep,
          totalClients: 1,
          offlineClients: isOff ? 1 : 0,
          isOutage: affectedStreetKeys.has(streetKey),
        });
      }
    }

    return Array.from(map.values()).sort(
      (a, b) =>
        (b.isOutage ? 1 : 0) - (a.isOutage ? 1 : 0) ||
        b.offlineClients - a.offlineClients ||
        b.totalClients - a.totalClients
    );
  }, [allRegionRecords, affectedStreetKeys]);

  // Estatísticas para barra lateral e topo
  const stats = useMemo(() => {
    let onlineClients = 0;
    let offlineClients = 0;
    let blockedClients = 0;
    for (const r of allRegionRecords) {
      if (!r.isContractActive) continue;
      if (r.connectionHealth === 'desconectado') offlineClients += 1;
      else if (r.isBlocked) blockedClients += 1;
      else if (r.isOnline) onlineClients += 1;
    }
    let totalVagas = 0;
    let vagasLivres = 0;
    for (const cto of ctos) {
      const m = ctoMetricsMap.get(cto.id);
      totalVagas += cto.capacidade;
      vagasLivres += m ? m.vagasLivres : cto.capacidade;
    }
    const mappedStreetsCount = streetDescriptors.filter(
      (s) => geocodeCache[s.cacheKey]?.status === 'found'
    ).length;

    return {
      totalClients: allRegionRecords.filter((r) => r.isContractActive).length,
      onlineClients,
      offlineClients,
      blockedClients,
      mappedClientsCount: resolvedClients.length,
      mappedStreetsCount,
      totalStreetsCount: streetDescriptors.length,
      polesCount: poles.length,
      ctosCount: ctos.length,
      totalVagas,
      vagasLivres,
    };
  }, [
    allRegionRecords,
    ctos,
    ctoMetricsMap,
    streetDescriptors,
    geocodeCache,
    resolvedClients.length,
    poles.length,
  ]);

  // Salva entrada de geocodificação localmente + Firestore
  const saveGeocodeResult = useCallback(async (entry: NetworkMapGeocodeEntry) => {
    setGeocodeCache((prev) => {
      const next = { ...prev, [entry.key]: entry };
      persistLocalGeocodeCache(next);
      return next;
    });
    await saveGeocodeCacheEntry(entry).catch(() => undefined);
  }, []);

  // Auto-geocodifica ruas com rompimento ativo em segundo plano para pintá-las de vermelho automaticamente
  useEffect(() => {
    if (outageStreets.length === 0) return;
    const uncachedOutages = outageStreets.filter((s) => {
      if (autoOutageGeocodedRef.current.has(s.streetKey)) return false;
      const sampleRec = allRegionRecords.find(
        (r) => buildStreetKey(r.bairroKey, r.ruaKey) === s.streetKey
      );
      const cacheKey = buildStreetCacheKey({
        bairroKey: s.bairroKey,
        ruaKey: s.ruaKey,
        cidade: sampleRec?.cidade || '',
      });
      const cached = geocodeCache[cacheKey];
      return !cached || (cached.status === 'found' && getStreetRenderSegments(cached).length === 0);
    });

    if (uncachedOutages.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const street of uncachedOutages.slice(0, 6)) {
        if (cancelled) break;
        autoOutageGeocodedRef.current.add(street.streetKey);
        const sampleRec = allRegionRecords.find(
          (r) => buildStreetKey(r.bairroKey, r.ruaKey) === street.streetKey
        );
        const entry = await geocodeStreetOsm({
          ruaLabel: street.ruaLabel,
          bairroLabel: street.bairroLabel,
          ruaKey: street.ruaKey,
          bairroKey: street.bairroKey,
          cidade: sampleRec?.cidade,
          cep: sampleRec?.cep,
        });
        if (!cancelled && entry.status === 'found') {
          await saveGeocodeResult(entry);
        }
        await new Promise((r) => setTimeout(r, 1150));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [outageStreets, allRegionRecords, geocodeCache, saveGeocodeResult]);

  // Executa batch geocoding sob demanda
  const handleStartGeocodeBatch = useCallback(
    async (mode: 'offline' | 'all') => {
      const queue = streetDescriptors.filter((s) => {
        if (geocodeCache[s.cacheKey]) return false;
        if (mode === 'offline' && s.offlineClients === 0 && !s.isOutage) return false;
        return true;
      });

      if (queue.length === 0) {
        toast({
          title: 'Ruas já geocodificadas',
          description: 'Todas as ruas desse filtro já estão mapeadas no cache.',
        });
        return;
      }

      geocodeAbortRef.current = false;
      setGeocodeProgress({
        running: true,
        mode,
        done: 0,
        total: queue.length,
        currentLabel: queue[0].ruaLabel,
      });

      let foundCount = 0;
      for (let i = 0; i < queue.length; i++) {
        if (geocodeAbortRef.current) break;
        const item = queue[i];
        setGeocodeProgress({
          running: true,
          mode,
          done: i,
          total: queue.length,
          currentLabel: `${item.ruaLabel} (${item.bairroLabel})`,
        });
        const entry = await geocodeStreetOsm(item);
        if (entry.status === 'found') foundCount += 1;
        await saveGeocodeResult(entry);
        if (i < queue.length - 1 && !geocodeAbortRef.current) {
          await new Promise((r) => setTimeout(r, 1150));
        }
      }

      setGeocodeProgress({
        running: false,
        mode: null,
        done: queue.length,
        total: queue.length,
        currentLabel: '',
      });

      toast({
        title: geocodeAbortRef.current
          ? 'Geocodificação pausada'
          : 'Mapeamento de ruas concluído',
        description: `${foundCount} rua(s) localizadas com sucesso e salvas para toda a equipe.`,
      });
    },
    [streetDescriptors, geocodeCache, saveGeocodeResult, toast]
  );

  const handleStopGeocodeBatch = useCallback(() => {
    geocodeAbortRef.current = true;
  }, []);

  // Geocodifica um cliente/endereço específico
  const handleGeocodeSingleClient = useCallback(
    async (record: ISPFYClientRegionRecord) => {
      const stKey = buildStreetCacheKey(record);
      let streetEntry = geocodeCache[stKey];
      if (!streetEntry || streetEntry.status !== 'found') {
        streetEntry = await geocodeStreetOsm({
          ruaLabel: record.ruaLabel,
          bairroLabel: record.bairroLabel,
          ruaKey: record.ruaKey,
          bairroKey: record.bairroKey,
          cidade: record.cidade,
          cep: record.cep,
        });
        await saveGeocodeResult(streetEntry);
      }

      const addrEntry = await geocodeAddressOsm(record, streetEntry);
      await saveGeocodeResult(addrEntry);

      if (addrEntry.status === 'found' && isInNovaIguacuBounds(addrEntry.latitude, addrEntry.longitude)) {
        mapRef.current?.flyTo([addrEntry.latitude, addrEntry.longitude], 18, {
          duration: 0.7,
        });
        toast({
          title: 'Endereço localizado',
          description: `${record.nome} posicionado em ${record.enderecoCompleto}.`,
        });
      } else {
        toast({
          title: 'Endereço não encontrado em Nova Iguaçu - RJ',
          description: 'Use "Marcar Casa no Mapa" para posicionar manualmente no local exato.',
          variant: 'destructive',
        });
      }
    },
    [geocodeCache, saveGeocodeResult, toast]
  );

  // Foca em rua de rompimento (e geocodifica na hora se ainda não estiver mapeada)
  const handleFocusOutageStreet = useCallback(
    async (street: ActiveStreetOutageSummary) => {
      const sampleRec = allRegionRecords.find(
        (r) => buildStreetKey(r.bairroKey, r.ruaKey) === street.streetKey
      );
      const cacheKey = buildStreetCacheKey({
        bairroKey: street.bairroKey,
        ruaKey: street.ruaKey,
        cidade: sampleRec?.cidade || '',
      });
      let entry = geocodeCache[cacheKey];
      if (!entry || entry.status !== 'found' || getStreetRenderSegments(entry).length === 0) {
        toast({
          title: `Localizando ${street.ruaLabel}...`,
          description: 'Buscando traçado real da rua em Nova Iguaçu - RJ.',
        });
        entry = await geocodeStreetOsm({
          ruaLabel: street.ruaLabel,
          bairroLabel: street.bairroLabel,
          ruaKey: street.ruaKey,
          bairroKey: street.bairroKey,
          cidade: sampleRec?.cidade,
          cep: sampleRec?.cep,
        });
        await saveGeocodeResult(entry);
      }

      if (entry.status === 'found' && isInNovaIguacuBounds(entry.latitude, entry.longitude)) {
        const segs = getStreetRenderSegments(entry);
        const flatPts = segs.flat();
        if (flatPts.length >= 2) {
          mapRef.current?.fitBounds(L.latLngBounds(flatPts), {
            padding: [60, 60],
            maxZoom: 18,
          });
        } else {
          mapRef.current?.flyTo([entry.latitude, entry.longitude], 17, { duration: 0.7 });
        }
        return;
      }

      // Fallback pelos pinos já existentes na rua
      const pts = resolvedClients
        .filter((rc) => buildStreetKey(rc.record.bairroKey, rc.record.ruaKey) === street.streetKey)
        .map((rc) => rc.coords);
      if (pts.length >= 1) {
        mapRef.current?.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 18 });
      } else {
        toast({
          title: 'Rua sem coordenadas',
          description: 'Não foi possível localizar essa rua automaticamente no OpenStreetMap.',
          variant: 'destructive',
        });
      }
    },
    [allRegionRecords, geocodeCache, resolvedClients, saveGeocodeResult, toast]
  );

  // Inicialização única do mapa Leaflet
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: DEFAULT_AVL_CENTER,
      zoom: 13,
      minZoom: 11,
      maxBounds: NOVA_IGUACU_MAP_BOUNDS,
      maxBoundsViscosity: 0.85,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    canvasRendererRef.current = L.canvas({ padding: 0.5 });
    outageLayerRef.current = L.layerGroup().addTo(map);
    cablesLayerRef.current = L.layerGroup().addTo(map);
    polesLayerRef.current = L.layerGroup().addTo(map);
    ctosLayerRef.current = L.layerGroup().addTo(map);
    clientsLayerRef.current = L.layerGroup().addTo(map);
    techsLayerRef.current = L.layerGroup().addTo(map);

    const cfg = TILE_CONFIG.osm;
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Troca de camada base (Ruas / Satélite / Escuro)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_CONFIG[tileMode];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
  }, [tileMode]);

  // Handler de clique no mapa conforme modo ativo (+ Poste / + CTO / Reposicionar Cliente)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = async (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      if (interactionMode === 'add_pole') {
        setEditingPole({
          codigo: nextCodeSuggestion(
            'POSTE',
            poles.map((p) => p.codigo)
          ),
          tipo: 'concreto_9m',
          latitude: lat,
          longitude: lng,
        });
        setPoleModalOpen(true);
        setInteractionMode('select');
      } else if (interactionMode === 'add_cto') {
        setEditingCto({
          nome: nextCodeSuggestion(
            'CTO',
            ctos.map((c) => c.nome)
          ),
          capacidade: 16,
          ocupadasManual: 0,
          splitter: '1:16',
          status: 'ativa',
          latitude: lat,
          longitude: lng,
        });
        setCtoModalOpen(true);
        setInteractionMode('select');
      } else if (interactionMode === 'reposition_client' && repositionTarget) {
        const existingPin =
          pinByRecordKey.get(`p:${repositionTarget.pontoId}`) ||
          pinByRecordKey.get(`c:${repositionTarget.clienteId}`);
        await saveNetworkMapClientPin({
          id:
            existingPin?.id ||
            buildClientPinDocId(repositionTarget.clienteId, repositionTarget.pontoId),
          pontoId: repositionTarget.pontoId,
          clienteId: repositionTarget.clienteId,
          nome: repositionTarget.nome,
          latitude: lat,
          longitude: lng,
          ctoId: existingPin?.ctoId ?? null,
          ctoPorta: existingPin?.ctoPorta ?? null,
          enderecoSnapshot: repositionTarget.enderecoCompleto,
          ruaKey: repositionTarget.ruaKey,
          bairroKey: repositionTarget.bairroKey,
          source: 'manual',
          updatedBy: user?.email || undefined,
        });
        toast({
          title: 'Localização do cliente salva',
          description: `${repositionTarget.nome} fixado no mapa.`,
        });
        setRepositionTarget(null);
        setInteractionMode('select');
      }
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [interactionMode, poles, ctos, repositionTarget, pinByRecordKey, user?.email, toast]);

  // Ajusta o enquadramento inicial quando surgirem pinos reais
  const handleFitAll = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const pts: LatLngTuple[] = [];
    for (const p of poles) {
      if (isInNovaIguacuBounds(p.latitude, p.longitude)) pts.push([p.latitude, p.longitude]);
    }
    for (const c of ctos) {
      if (isInNovaIguacuBounds(c.latitude, c.longitude)) pts.push([c.latitude, c.longitude]);
    }
    for (const rc of resolvedClients) {
      if (isInNovaIguacuBounds(rc.coords[0], rc.coords[1])) pts.push(rc.coords);
    }

    if (pts.length === 0) {
      map.flyTo(DEFAULT_AVL_CENTER, 14, { duration: 0.6 });
      return;
    }
    if (pts.length === 1) {
      map.flyTo(pts[0], 17, { duration: 0.6 });
      return;
    }
    map.fitBounds(L.latLngBounds(pts), { padding: [55, 55], maxZoom: 17 });
  }, [poles, ctos, resolvedClients]);

  useEffect(() => {
    if (didInitialFitRef.current) return;
    if (poles.length + ctos.length + resolvedClients.length > 0) {
      didInitialFitRef.current = true;
      handleFitAll();
    }
  }, [poles.length, ctos.length, resolvedClients.length, handleFitAll]);

  // Renderização: Ruas em Rompimento (Vermelho Pulsante)
  useEffect(() => {
    const group = outageLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!layers.outageStreets) return;

    for (const street of outageStreets) {
      const sampleRec = allRegionRecords.find(
        (r) => buildStreetKey(r.bairroKey, r.ruaKey) === street.streetKey
      );
      const cacheKey = buildStreetCacheKey({
        bairroKey: street.bairroKey,
        ruaKey: street.ruaKey,
        cidade: sampleRec?.cidade || '',
      });
      const cachedStreet = geocodeCache[cacheKey];

      // Traçado real e curvo da rua vindo do OpenStreetMap (Overpass / Nominatim)
      // — nunca traçamos linha reta diagonal ligando casas por cima de quarteirões.
      const streetSegs = getStreetRenderSegments(cachedStreet);

      const buildOutagePopup = () => {
        const wrap = document.createElement('div');
        wrap.className = 'p-1 space-y-2 min-w-[215px] text-xs';
        wrap.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-red-600 dark:text-red-400">ROMPIMENTO ATIVO</span>
            <span class="px-1.5 py-0.5 rounded bg-red-500/15 text-red-600 dark:text-red-400 font-semibold text-[10px]">
              ${street.percentOffline}% OFF
            </span>
          </div>
          <div>
            <p class="font-semibold text-sm">${escapeHtml(street.ruaLabel)}</p>
            <p class="text-muted-foreground text-[11px]">${escapeHtml(street.bairroLabel)} • ${street.offlineCount} de ${street.totalCount} clientes sem internet</p>
          </div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'w-full rounded-md bg-red-600 hover:bg-red-700 text-white font-medium py-1.5 px-2.5 text-xs transition-colors';
        btn.textContent = 'Filtrar clientes offline desta rua';
        btn.addEventListener('click', () => {
          setSearchQuery(street.ruaLabel);
          setActiveTab('offline');
          setSidebarOpen(true);
        });
        wrap.appendChild(btn);
        return wrap;
      };

      if (streetSegs.length > 0) {
        for (const segCoords of streetSegs) {
          const halo = L.polyline(segCoords, {
            color: '#ef4444',
            weight: 14,
            opacity: 0.34,
            lineCap: 'round',
            lineJoin: 'round',
            className: 'avl-outage-street-halo',
            interactive: false,
          });
          const core = L.polyline(segCoords, {
            color: '#dc2626',
            weight: 5.5,
            opacity: 0.94,
            lineCap: 'round',
            lineJoin: 'round',
            className: 'avl-outage-street-line',
          });
          core.bindPopup(buildOutagePopup, { className: 'avl-leaflet-popup' });
          group.addLayer(halo);
          group.addLayer(core);
        }
      } else {
        // Fallback sem distorção diagonal: halos suaves nos pontos offline / centro da rua
        const offPts = resolvedClients
          .filter(
            (rc) =>
              rc.record.connectionHealth === 'desconectado' &&
              buildStreetKey(rc.record.bairroKey, rc.record.ruaKey) === street.streetKey
          )
          .map((rc) => rc.coords);

        if (offPts.length > 0) {
          for (const pt of offPts.slice(0, 20)) {
            const c = L.circle(pt, {
              radius: 26,
              color: '#dc2626',
              weight: 1.5,
              fillColor: '#ef4444',
              fillOpacity: 0.22,
            });
            c.bindPopup(buildOutagePopup, { className: 'avl-leaflet-popup' });
            group.addLayer(c);
          }
        } else if (
          cachedStreet &&
          isInNovaIguacuBounds(cachedStreet.latitude, cachedStreet.longitude)
        ) {
          const circle = L.circle([cachedStreet.latitude, cachedStreet.longitude], {
            radius: 65,
            color: '#dc2626',
            weight: 2,
            fillColor: '#ef4444',
            fillOpacity: 0.22,
          });
          circle.bindPopup(buildOutagePopup, { className: 'avl-leaflet-popup' });
          group.addLayer(circle);
        }
      }
    }
  }, [layers.outageStreets, outageStreets, geocodeCache, resolvedClients, allRegionRecords]);

  // Renderização: Cabos Drop (Cliente <-> CTO & CTO <-> Poste)
  useEffect(() => {
    const group = cablesLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!layers.cables) return;

    const poleById = new Map(poles.map((p) => [p.id, p]));

    for (const cto of ctos) {
      if (cto.posteId) {
        const pole = poleById.get(cto.posteId);
        if (pole) {
          const line = L.polyline(
            [
              [cto.latitude, cto.longitude],
              [pole.latitude, pole.longitude],
            ],
            {
              color: '#3b82f6',
              weight: 2,
              opacity: 0.55,
              dashArray: '4 4',
              interactive: false,
            }
          );
          group.addLayer(line);
        }
      }
    }

    for (const item of resolvedClients) {
      const ctoId = item.pin?.ctoId;
      if (!ctoId) continue;
      const cto = ctoById.get(ctoId);
      if (!cto) continue;
      const isOff = item.record.connectionHealth === 'desconectado';
      const line = L.polyline(
        [item.coords, [cto.latitude, cto.longitude]],
        {
          color: isOff ? '#ef4444' : item.record.isBlocked ? '#f59e0b' : '#10b981',
          weight: isOff ? 2.4 : 1.7,
          opacity: isOff ? 0.85 : 0.65,
          dashArray: isOff ? '5 4' : undefined,
          interactive: false,
        }
      );
      group.addLayer(line);
    }
  }, [layers.cables, poles, ctos, resolvedClients, ctoById]);

  // Renderização: Postes (arrastáveis)
  useEffect(() => {
    const group = polesLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!layers.poles) return;

    for (const pole of poles) {
      const icon = L.divIcon({
        className: 'bg-transparent border-0',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
            <div style="width:24px;height:24px;border-radius:9999px;background:#f59e0b;border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.38);display:flex;align-items:center;justify-content:center;color:#111827;font-weight:800;font-size:11px;">
              P
            </div>
            <span style="margin-top:2px;padding:0 5px;border-radius:6px;background:rgba(15,23,42,.86);color:#fef3c7;font-size:9px;font-weight:700;white-space:nowrap;border:1px solid rgba(245,158,11,.45);">
              ${escapeHtml(pole.codigo)}
            </span>
          </div>
        `,
      });

      const marker = L.marker([pole.latitude, pole.longitude], {
        icon,
        draggable: true,
      });

      marker.on('dragend', async () => {
        const pos = marker.getLatLng();
        await saveNetworkMapPole({
          ...pole,
          latitude: pos.lat,
          longitude: pos.lng,
        });
        toast({
          title: 'Posição do poste atualizada',
          description: `${pole.codigo} movido no mapa.`,
        });
      });

      marker.bindPopup(() => {
        const ctosInPole = ctos.filter((c) => c.posteId === pole.id);
        const wrap = document.createElement('div');
        wrap.className = 'p-1 space-y-2 min-w-[210px] text-xs';
        wrap.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-sm">${escapeHtml(pole.codigo)}</span>
            <span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-semibold">Poste</span>
          </div>
          ${pole.nome ? `<p class="font-medium">${escapeHtml(pole.nome)}</p>` : ''}
          ${pole.rua || pole.bairro ? `<p class="text-[11px] text-muted-foreground">${escapeHtml([pole.rua, pole.bairro].filter(Boolean).join(' • '))}</p>` : ''}
          <p class="text-[11px] text-muted-foreground">CTOs ancoradas: <strong>${ctosInPole.length}</strong></p>
        `;
        const actions = document.createElement('div');
        actions.className = 'flex gap-1.5 pt-1';

        const btnAddCto = document.createElement('button');
        btnAddCto.type = 'button';
        btnAddCto.className =
          'flex-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white py-1.5 px-2 font-medium text-[11px]';
        btnAddCto.textContent = '+ CTO aqui';
        btnAddCto.addEventListener('click', () => {
          marker.closePopup();
          setEditingCto({
            nome: nextCodeSuggestion(
              'CTO',
              ctos.map((c) => c.nome)
            ),
            posteId: pole.id,
            capacidade: 16,
            ocupadasManual: 0,
            splitter: '1:16',
            status: 'ativa',
            rua: pole.rua,
            bairro: pole.bairro,
            latitude: pole.latitude,
            longitude: pole.longitude,
          });
          setCtoModalOpen(true);
        });

        const btnEdit = document.createElement('button');
        btnEdit.type = 'button';
        btnEdit.className =
          'rounded-md border border-border bg-background hover:bg-accent py-1.5 px-2.5 font-medium text-[11px]';
        btnEdit.textContent = 'Editar';
        btnEdit.addEventListener('click', () => {
          marker.closePopup();
          setEditingPole(pole);
          setPoleModalOpen(true);
        });

        actions.appendChild(btnAddCto);
        actions.appendChild(btnEdit);
        wrap.appendChild(actions);
        return wrap;
      }, { className: 'avl-leaflet-popup' });

      group.addLayer(marker);
    }
  }, [layers.poles, poles, ctos, toast]);

  // Renderização: CTOs com contador de Vagas ao vivo (arrastáveis)
  useEffect(() => {
    const group = ctosLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!layers.ctos) return;

    for (const cto of ctos) {
      const m = ctoMetricsMap.get(cto.id);
      const livres = m ? m.vagasLivres : cto.capacidade;
      const total = cto.capacidade;
      const hasOffline = (m?.offlineCount || 0) > 0;
      const accentColor =
        livres === 0 ? '#ef4444' : livres <= 2 ? '#f59e0b' : '#2563eb';
      const badgeBg =
        livres === 0 ? '#991b1b' : livres <= 2 ? '#92400e' : '#065f46';

      const icon = L.divIcon({
        className: 'bg-transparent border-0',
        iconSize: [74, 42],
        iconAnchor: [37, 21],
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
            <div style="display:flex;align-items:center;gap:4px;padding:3px 7px;border-radius:8px;background:${accentColor};color:#fff;border:2px solid ${hasOffline ? '#fca5a5' : '#fff'};box-shadow:0 4px 14px rgba(0,0,0,.42);font-size:10px;font-weight:700;white-space:nowrap;">
              <span>${escapeHtml(cto.nome)}</span>
              <span style="padding:1px 4px;border-radius:4px;background:${badgeBg};font-size:9px;">
                ${livres}/${total}v
              </span>
            </div>
          </div>
        `,
      });

      const marker = L.marker([cto.latitude, cto.longitude], {
        icon,
        draggable: true,
      });

      marker.on('dragend', async () => {
        const pos = marker.getLatLng();
        await saveNetworkMapCto({
          ...cto,
          latitude: pos.lat,
          longitude: pos.lng,
        });
        toast({
          title: 'CTO reposicionada',
          description: `${cto.nome} salva nas novas coordenadas.`,
        });
      });

      marker.bindPopup(() => {
        const ocupadas = m ? m.totalOcupadas : cto.ocupadasManual;
        const offCount = m ? m.offlineCount : 0;
        const wrap = document.createElement('div');
        wrap.className = 'p-1 space-y-2 min-w-[230px] text-xs';
        wrap.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-sm">${escapeHtml(cto.nome)}</span>
            <span class="px-1.5 py-0.5 rounded font-semibold text-[10px] ${
              livres === 0
                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            }">
              ${livres} vagas livres
            </span>
          </div>
          <div class="grid grid-cols-3 gap-1.5 rounded-lg bg-muted/50 p-2 text-center">
            <div><span class="block text-[10px] text-muted-foreground">Total</span><strong>${total}</strong></div>
            <div><span class="block text-[10px] text-muted-foreground">Ocupadas</span><strong>${ocupadas}</strong></div>
            <div><span class="block text-[10px] text-muted-foreground">Offlines</span><strong class="${offCount > 0 ? 'text-red-500' : ''}">${offCount}</strong></div>
          </div>
          ${cto.splitter ? `<p class="text-[11px] text-muted-foreground">Splitter: <strong>${escapeHtml(cto.splitter)}</strong></p>` : ''}
        `;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'w-full rounded-md bg-blue-600 hover:bg-blue-700 text-white py-1.5 px-2.5 font-medium text-[11px]';
        btn.textContent = 'Gerenciar Portas, Vagas & Clientes';
        btn.addEventListener('click', () => {
          marker.closePopup();
          setEditingCto(cto);
          setCtoModalOpen(true);
        });
        wrap.appendChild(btn);
        return wrap;
      }, { className: 'avl-leaflet-popup' });

      group.addLayer(marker);
    }
  }, [layers.ctos, ctos, ctoMetricsMap, toast]);

  // Renderização: Clientes (Online = Canvas Verde 60fps; Sem Internet = Marcador Vermelho Pulsante)
  useEffect(() => {
    const group = clientsLayerRef.current;
    const renderer = canvasRendererRef.current;
    if (!group || !renderer) return;
    group.clearLayers();

    const q = searchQuery.trim().toLowerCase();

    for (const item of resolvedClients) {
      const { record, coords, pin } = item;
      const isOff = record.connectionHealth === 'desconectado';
      const isBlocked = record.isBlocked;
      const isOnline = record.isOnline && !isBlocked && !isOff;

      if (isOff && !layers.clientsOffline) continue;
      if (isBlocked && !layers.clientsBlocked) continue;
      if (isOnline && !layers.clientsOnline) continue;
      if (!isOff && !isBlocked && !isOnline && !layers.clientsOnline) continue;

      if (q) {
        const matches =
          record.nome.toLowerCase().includes(q) ||
          record.enderecoCompleto.toLowerCase().includes(q) ||
          record.ruaLabel.toLowerCase().includes(q) ||
          record.bairroLabel.toLowerCase().includes(q) ||
          record.usuarioPppoe.toLowerCase().includes(q);
        if (!matches) continue;
      }

      const buildClientPopup = () => {
        const linkedCto = pin?.ctoId ? ctoById.get(pin.ctoId) : null;
        const statusText = isOff
          ? 'SEM INTERNET'
          : isBlocked
          ? 'BLOQUEADO'
          : isOnline
          ? 'ONLINE'
          : 'INATIVO';
        const statusCls = isOff
          ? 'bg-red-500/15 text-red-600 dark:text-red-400'
          : isBlocked
          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';

        const wrap = document.createElement('div');
        wrap.className = 'p-1 space-y-2 min-w-[230px] text-xs';
        wrap.innerHTML = `
          <div class="flex items-start justify-between gap-2">
            <span class="font-bold text-sm leading-tight">${escapeHtml(record.nome)}</span>
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${statusCls}">
              ${statusText}
            </span>
          </div>
          <p class="text-[11px] text-muted-foreground leading-snug">
            ${escapeHtml(record.enderecoCompleto)} • ${escapeHtml(record.bairroLabel)}
          </p>
          <div class="text-[11px] space-y-0.5 text-muted-foreground">
            <div>PPPoE: <strong class="text-foreground">${escapeHtml(record.usuarioPppoe || '—')}</strong></div>
            <div>Plano: <strong class="text-foreground">${escapeHtml(record.plano || '—')}</strong></div>
            ${linkedCto ? `<div>CTO: <strong class="text-blue-500">${escapeHtml(linkedCto.nome)}${pin?.ctoPorta ? ` (Porta ${pin.ctoPorta})` : ''}</strong></div>` : ''}
          </div>
        `;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'w-full rounded-md bg-primary hover:opacity-90 text-primary-foreground py-1.5 px-2.5 font-medium text-[11px]';
        btn.textContent = 'Detalhes, Vincular CTO & Mover Pino';
        btn.addEventListener('click', () => {
          setInspectingClient(record);
          setClientModalOpen(true);
        });
        wrap.appendChild(btn);
        return wrap;
      };

      if (isOff) {
        const icon = L.divIcon({
          className: 'bg-transparent border-0',
          iconSize: [22, 22],
          iconAnchor: [11, 11],
          html: `
            <div class="avl-pin-offline" style="width:18px;height:18px;border-radius:9999px;background:#ef4444;border:2px solid #fff;display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:900;">
              !
            </div>
          `,
        });
        const marker = L.marker(coords, { icon, zIndexOffset: 500 });
        marker.bindTooltip(`${record.nome} (SEM INTERNET)`, { direction: 'top' });
        marker.bindPopup(buildClientPopup, { className: 'avl-leaflet-popup' });
        group.addLayer(marker);
      } else {
        const color = isBlocked ? '#f59e0b' : isOnline ? '#10b981' : '#64748b';
        const cm = L.circleMarker(coords, {
          renderer,
          radius: 6,
          color: '#ffffff',
          weight: 1.5,
          fillColor: color,
          fillOpacity: 0.92,
        });
        cm.bindTooltip(`${record.nome} • ${record.enderecoCompleto}`, {
          direction: 'top',
        });
        cm.bindPopup(buildClientPopup, { className: 'avl-leaflet-popup' });
        group.addLayer(cm);
      }
    }
  }, [
    resolvedClients,
    layers.clientsOffline,
    layers.clientsBlocked,
    layers.clientsOnline,
    searchQuery,
    ctoById,
  ]);

  // Renderização: Técnicos em campo (GPS)
  useEffect(() => {
    const group = techsLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!layers.technicians) return;

    for (const tech of technicians) {
      const icon = L.divIcon({
        className: 'bg-transparent border-0',
        iconSize: [30, 30],
        iconAnchor: [15, 15],
        html: `
          <div style="width:26px;height:26px;border-radius:9999px;background:${tech.status === 'online' ? '#0ea5e9' : '#64748b'};border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:700;">
            T
          </div>
        `,
      });
      const marker = L.marker(tech.coordinates, { icon, zIndexOffset: 600 });
      marker.bindTooltip(`Técnico: ${tech.name} (${tech.status})`, { direction: 'top' });
      group.addLayer(marker);
    }
  }, [layers.technicians, technicians]);

  // Helpers de ações do sidebar & modais
  const handleFocusClient = useCallback(
    (rec: ISPFYClientRegionRecord) => {
      const resolved = resolvedCoordByPontoId.get(rec.pontoId);
      if (resolved) {
        mapRef.current?.flyTo(resolved.coords, 18, { duration: 0.7 });
      } else {
        setInspectingClient(rec);
        setClientModalOpen(true);
      }
    },
    [resolvedCoordByPontoId]
  );

  const inspectingCoords = useMemo(() => {
    if (!inspectingClient) return null;
    return resolvedCoordByPontoId.get(inspectingClient.pontoId)?.coords || null;
  }, [inspectingClient, resolvedCoordByPontoId]);

  const inspectingPin = useMemo(() => {
    if (!inspectingClient) return null;
    return (
      pinByRecordKey.get(`p:${inspectingClient.pontoId}`) ||
      pinByRecordKey.get(`c:${inspectingClient.clienteId}`) ||
      null
    );
  }, [inspectingClient, pinByRecordKey]);

  const mapCursorClass =
    interactionMode === 'select' ? '' : 'cursor-crosshair';

  return (
    <div className="relative flex-1 min-h-0 w-full h-full flex overflow-hidden rounded-xl border border-border/60 bg-background shadow-sm">
      {/* Sidebar Esquerda */}
      <NetworkMapSidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        layers={layers}
        onToggleLayer={(key) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
        stats={stats}
        outageStreets={outageStreets}
        ctos={ctos}
        ctoMetricsMap={ctoMetricsMap}
        poles={poles}
        clients={allRegionRecords}
        isClientMapped={(rec) => resolvedCoordByPontoId.has(rec.pontoId)}
        geocodeProgress={geocodeProgress}
        onStartGeocodeBatch={handleStartGeocodeBatch}
        onStopGeocodeBatch={handleStopGeocodeBatch}
        onFocusOutageStreet={handleFocusOutageStreet}
        onFocusCto={(cto) =>
          mapRef.current?.flyTo([cto.latitude, cto.longitude], 18, { duration: 0.6 })
        }
        onEditCto={(cto) => {
          setEditingCto(cto);
          setCtoModalOpen(true);
        }}
        onFocusPole={(pole) =>
          mapRef.current?.flyTo([pole.latitude, pole.longitude], 18, { duration: 0.6 })
        }
        onEditPole={(pole) => {
          setEditingPole(pole);
          setPoleModalOpen(true);
        }}
        onFocusClient={handleFocusClient}
        onInspectClient={(rec) => {
          setInspectingClient(rec);
          setClientModalOpen(true);
        }}
      />

      {/* Área Principal do Mapa */}
      <div className={`relative flex-1 min-w-0 min-h-0 h-full ${mapCursorClass}`}>
        <div
          ref={mapContainerRef}
          data-native-cursor="true"
          className="w-full h-full z-0"
        />

        {/* Barra Superior Flutuante */}
        <div className="absolute top-3 left-3 right-3 z-[450] pointer-events-none flex flex-wrap items-center justify-between gap-2">
          {/* Esquerda: Botão Sidebar + Ferramentas de Edição */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-border/70 bg-card/90 backdrop-blur-md p-1.5 shadow-lg">
            {!sidebarOpen && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 px-2.5 text-xs"
                onClick={() => setSidebarOpen(true)}
              >
                <PanelLeftOpen className="w-4 h-4 mr-1.5" />
                Painel
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant={interactionMode === 'add_pole' ? 'default' : 'secondary'}
              className="h-8 px-2.5 text-xs"
              onClick={() =>
                setInteractionMode((m) => (m === 'add_pole' ? 'select' : 'add_pole'))
              }
            >
              <UtilityPole className="w-3.5 h-3.5 mr-1 text-amber-500" />
              <Plus className="w-3 h-3 mr-0.5" />
              Poste
            </Button>

            <Button
              type="button"
              size="sm"
              variant={interactionMode === 'add_cto' ? 'default' : 'secondary'}
              className="h-8 px-2.5 text-xs"
              onClick={() =>
                setInteractionMode((m) => (m === 'add_cto' ? 'select' : 'add_cto'))
              }
            >
              <Box className="w-3.5 h-3.5 mr-1 text-blue-500" />
              <Plus className="w-3 h-3 mr-0.5" />
              CTO
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 px-2.5 text-xs"
              onClick={handleFitAll}
              title="Enquadrar toda a rede"
            >
              <Maximize2 className="w-3.5 h-3.5 mr-1" />
              Enquadrar
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 px-2.5 text-xs"
              disabled={verificandoAgora || carregandoRegiao}
              onClick={() => atualizarConexoes(true)}
              title="Atualizar status online/offline no ISPFY"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 mr-1 ${
                  verificandoAgora || carregandoRegiao ? 'animate-spin' : ''
                }`}
              />
              Ao Vivo
            </Button>
          </div>

          {/* Direita: Alertas + Seletor de Estilo de Mapa */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            {outageStreets.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(true);
                  handleFocusOutageStreet(outageStreets[0]);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-red-500/50 bg-red-600 text-white px-3 py-1.5 text-xs font-semibold shadow-lg hover:bg-red-700 transition-colors"
              >
                <AlertTriangle className="w-3.5 h-3.5 animate-pulse" />
                {outageStreets.length}{' '}
                {outageStreets.length === 1 ? 'rua em rompimento' : 'ruas em rompimento'}
              </button>
            )}

            {stats.offlineClients > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('offline');
                  setSidebarOpen(true);
                }}
                className="hidden sm:flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-card/90 backdrop-blur-md px-2.5 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 shadow-lg hover:bg-red-500/10"
              >
                <WifiOff className="w-3.5 h-3.5" />
                {stats.offlineClients} off
              </button>
            )}

            <div className="flex items-center rounded-xl border border-border/70 bg-card/90 backdrop-blur-md p-1 shadow-lg">
              {(
                [
                  { id: 'osm', label: 'Ruas', Icon: MapIcon },
                  { id: 'satellite', label: 'Satélite', Icon: Globe },
                  { id: 'dark', label: 'Escuro', Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTileMode(id)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    tileMode === id
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Banner de Modo de Marcação no Mapa */}
        {interactionMode !== 'select' && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[450] flex items-center gap-3 rounded-full border border-primary/40 bg-card/95 backdrop-blur-xl px-4 py-2 shadow-2xl">
            <Crosshair className="w-4 h-4 text-primary animate-pulse" />
            <span className="text-xs font-medium">
              {interactionMode === 'add_pole'
                ? 'Clique no mapa onde o POSTE está instalado'
                : interactionMode === 'add_cto'
                ? 'Clique no mapa para posicionar a nova CTO (ou clique em um Poste)'
                : `Clique na casa de ${repositionTarget?.nome || 'cliente'} no mapa`}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs rounded-full"
              onClick={() => {
                setInteractionMode('select');
                setRepositionTarget(null);
              }}
            >
              <X className="w-3.5 h-3.5 mr-1" />
              Cancelar
            </Button>
          </div>
        )}

        {/* Legenda compacta no canto inferior esquerdo */}
        <div className="hidden md:flex absolute bottom-3 left-3 z-[440] items-center gap-3 rounded-xl border border-border/60 bg-card/88 backdrop-blur-md px-3 py-1.5 text-[11px] shadow-md pointer-events-auto">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
            Online
          </span>
          <span className="flex items-center gap-1.5 text-red-600 dark:text-red-400 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block animate-pulse" />
            Sem Internet
          </span>
          <span className="flex items-center gap-1.5 text-red-600 dark:text-red-400 font-medium">
            <span className="w-4 h-1 rounded bg-red-600 inline-block" />
            Rua em Rompimento
          </span>
          <span className="flex items-center gap-1.5">
            <Badge variant="outline" className="h-4 px-1 text-[9px] bg-blue-600 text-white border-0">
              CTO
            </Badge>
            Vagas livres/total
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-full bg-amber-500 text-[9px] font-bold text-slate-900 inline-flex items-center justify-center">
              P
            </span>
            Poste
          </span>
        </div>

        {/* Botão Flutuante Centralizar Minha Localização (canto inferior direito acima do zoom) */}
        <button
          type="button"
          title="Ir para minha localização atual (GPS)"
          onClick={() => {
            if (!navigator.geolocation) return;
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                mapRef.current?.flyTo(
                  [pos.coords.latitude, pos.coords.longitude],
                  17,
                  { duration: 0.7 }
                );
              },
              () => {
                toast({
                  title: 'GPS indisponível',
                  description: 'Permita acesso à localização no navegador para centrar no seu ponto.',
                  variant: 'destructive',
                });
              }
            );
          }}
          className="absolute bottom-24 right-2.5 z-[440] w-8 h-8 rounded-md border border-border/70 bg-card/95 backdrop-blur-md shadow-md flex items-center justify-center hover:bg-accent transition-colors"
        >
          <Compass className="w-4 h-4 text-primary" />
        </button>
      </div>

      {/* Modais */}
      <PoleEditorDialog
        open={poleModalOpen}
        onOpenChange={setPoleModalOpen}
        initialPole={editingPole}
        onSave={async (data) => {
          await saveNetworkMapPole({
            ...data,
            createdBy: user?.email || undefined,
          });
          toast({
            title: data.id ? 'Poste atualizado' : 'Poste adicionado',
            description: `${data.codigo} salvo no mapa.`,
          });
        }}
        onDelete={async (id) => {
          await deleteNetworkMapPole(id);
          toast({ title: 'Poste removido do mapa' });
        }}
      />

      <CtoEditorDialog
        open={ctoModalOpen}
        onOpenChange={setCtoModalOpen}
        initialCto={editingCto}
        poles={poles}
        metrics={editingCto?.id ? ctoMetricsMap.get(editingCto.id) : undefined}
        clientsList={allRegionRecords.filter((r) => r.isContractActive)}
        onSave={async (data) => {
          const savedId = await saveNetworkMapCto({
            ...data,
            createdBy: user?.email || undefined,
          });
          toast({
            title: data.id ? 'CTO atualizada' : 'CTO adicionada',
            description: `${data.nome} (${data.capacidade} portas) salva.`,
          });
          return savedId;
        }}
        onDelete={async (id) => {
          await deleteNetworkMapCto(id);
          toast({ title: 'CTO removida do mapa' });
        }}
        onAssignClientToPort={async (record, ctoId, port) => {
          const cto = ctoById.get(ctoId);
          const resolved = resolvedCoordByPontoId.get(record.pontoId);
          const lat = resolved?.coords[0] ?? cto?.latitude ?? DEFAULT_AVL_CENTER[0];
          const lng = resolved?.coords[1] ?? cto?.longitude ?? DEFAULT_AVL_CENTER[1];
          await saveNetworkMapClientPin({
            id: buildClientPinDocId(record.clienteId, record.pontoId),
            pontoId: record.pontoId,
            clienteId: record.clienteId,
            nome: record.nome,
            latitude: lat,
            longitude: lng,
            ctoId,
            ctoPorta: port,
            enderecoSnapshot: record.enderecoCompleto,
            ruaKey: record.ruaKey,
            bairroKey: record.bairroKey,
            source: resolved ? 'geocoded' : 'manual',
            updatedBy: user?.email || undefined,
          });
          toast({
            title: 'Cliente vinculado à porta',
            description: `${record.nome} conectado na Porta #${port}.`,
          });
        }}
        onUnlinkPin={async (pinId) => {
          const existing = clientPins.find((p) => p.id === pinId);
          if (!existing) return;
          await saveNetworkMapClientPin({
            ...existing,
            ctoId: null,
            ctoPorta: null,
            updatedBy: user?.email || undefined,
          });
          toast({ title: 'Cliente desvinculado da CTO' });
        }}
      />

      <ClientPinDialog
        open={clientModalOpen}
        onOpenChange={setClientModalOpen}
        record={inspectingClient}
        pin={inspectingPin}
        coords={inspectingCoords}
        ctos={ctos}
        ctoMetricsMap={ctoMetricsMap}
        onSaveLink={async ({ record, latitude, longitude, ctoId, ctoPorta }) => {
          await saveNetworkMapClientPin({
            id: buildClientPinDocId(record.clienteId, record.pontoId),
            pontoId: record.pontoId,
            clienteId: record.clienteId,
            nome: record.nome,
            latitude,
            longitude,
            ctoId,
            ctoPorta,
            enderecoSnapshot: record.enderecoCompleto,
            ruaKey: record.ruaKey,
            bairroKey: record.bairroKey,
            source: inspectingPin?.source || 'manual',
            updatedBy: user?.email || undefined,
          });
          toast({
            title: 'Vínculo salvo',
            description: ctoId
              ? `${record.nome} vinculado à CTO escolhida.`
              : `${record.nome} atualizado no mapa.`,
          });
        }}
        onResetManualPin={async (pinId) => {
          await deleteNetworkMapClientPin(pinId);
          toast({ title: 'Pino manual removido' });
        }}
        onStartReposition={(rec) => {
          setRepositionTarget(rec);
          setInteractionMode('reposition_client');
        }}
        onGeocodeRecord={handleGeocodeSingleClient}
        onRevalidateLive={async (rec) => {
          const status = await revalidarPontoAoVivo(rec.clienteId, rec.pontoId);
          toast({
            title: 'Consulta ao vivo concluída',
            description: status
              ? `${rec.nome}: ${status.conexaoStatus.toUpperCase()}`
              : 'Sem resposta ao vivo do concentrador.',
          });
        }}
      />
    </div>
  );
};

export default NetworkMap;
