import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import {
  CHAVE_BAIRRO_VAZIO,
  CHAVE_RUA_VAZIA,
  normalizarChaveBairro,
} from '@/services/ispfy/regionAuditHelpers';
import type {
  ISPFYActiveRegionOutage,
  ISPFYClientRegionRecord,
  ISPFYMassOutageAlert,
  ISPFYOutageWatchRecord,
  ISPFYStreetGroupSummary,
} from '@/types/ispfy';

export const POLE_TYPES = [
  { value: 'concreto_9m', label: 'Concreto 9m / Circular' },
  { value: 'concreto_11m', label: 'Concreto 11m+ / Duplo T' },
  { value: 'metalico', label: 'Metálico / Galv.' },
  { value: 'madeira', label: 'Madeira' },
  { value: 'outro', label: 'Outro' },
] as const;

export type NetworkPoleType = (typeof POLE_TYPES)[number]['value'];

export interface NetworkMapPole {
  id: string;
  codigo: string;
  nome?: string;
  tipo: NetworkPoleType;
  latitude: number;
  longitude: number;
  rua?: string;
  bairro?: string;
  observacoes?: string;
  createdAtMs: number;
  updatedAtMs: number;
  createdBy?: string;
}

export type NetworkCtoStatus = 'ativa' | 'manutencao' | 'lotada' | 'inativa';

export interface NetworkMapCto {
  id: string;
  nome: string;
  codigo?: string;
  posteId?: string | null;
  latitude: number;
  longitude: number;
  capacidade: number;
  ocupadasManual: number;
  splitter?: string;
  status: NetworkCtoStatus;
  rua?: string;
  bairro?: string;
  observacoes?: string;
  createdAtMs: number;
  updatedAtMs: number;
  createdBy?: string;
}

export interface NetworkMapClientPin {
  id: string;
  pontoId?: string;
  clienteId: string;
  nome: string;
  latitude: number;
  longitude: number;
  ctoId?: string | null;
  ctoPorta?: number | null;
  enderecoSnapshot?: string;
  ruaKey?: string;
  bairroKey?: string;
  source: 'manual' | 'dragged' | 'ispfy' | 'geocoded';
  updatedAtMs: number;
  updatedBy?: string;
}

export type LatLngTuple = [number, number];

export interface NetworkMapGeocodeEntry {
  key: string;
  type: 'street' | 'address';
  query: string;
  latitude: number;
  longitude: number;
  displayName?: string;
  streetKey?: string;
  bairroKey?: string;
  /** Segmento principal simplificado da rua (`[lat, lng][]`) vindo do OSM. */
  streetLine?: LatLngTuple[];
  /** Todos os trechos reais/curvos da rua (`way["highway"]`) via Overpass/Nominatim. */
  streetSegments?: LatLngTuple[][];
  status: 'found' | 'not_found';
  updatedAtMs: number;
}

export interface NetworkMapLinkedClientSlot {
  pinId: string;
  clienteId: string;
  pontoId?: string;
  nome: string;
  porta?: number | null;
  connectionHealth?: ISPFYClientRegionRecord['connectionHealth'];
  isOnline?: boolean;
  isBlocked?: boolean;
  enderecoCompleto?: string;
  usuarioPppoe?: string;
}

export interface NetworkMapCtoMetrics {
  ctoId: string;
  capacidade: number;
  vinculadosCount: number;
  ocupadasManual: number;
  totalOcupadas: number;
  vagasLivres: number;
  excedente: number;
  ocupacaoPercent: number;
  onlineCount: number;
  offlineCount: number;
  blockedCount: number;
  clientesVinculados: NetworkMapLinkedClientSlot[];
}

export interface ActiveStreetOutageSummary {
  streetKey: string;
  bairroKey: string;
  bairroLabel: string;
  ruaKey: string;
  ruaLabel: string;
  offlineCount: number;
  totalCount: number;
  percentOffline: number;
  severity: 'critical' | 'warning' | 'confirmed';
  source: 'confirmed' | 'watch' | 'mass';
  reason?: string;
  previsaoRetorno?: string | null;
}

const POLES_COLLECTION = 'network_map_poles';
const CTOS_COLLECTION = 'network_map_ctos';
const CLIENT_PINS_COLLECTION = 'network_map_client_pins';
const GEOCODE_CACHE_COLLECTION = 'network_map_geocode_cache';
const LOCAL_GEOCODE_CACHE_KEY = 'avl_network_map_geocode_v3_nova_iguacu';

// Restrição geográfica estrita ao município de Nova Iguaçu - RJ
export const DEFAULT_AVL_CENTER: LatLngTuple = [-22.7556, -43.4603];
export const NOVA_IGUACU_BOUNDS = {
  south: -22.88,
  north: -22.58,
  west: -43.63,
  east: -43.37,
} as const;
// Margem suave para pan no mapa sem sair de Nova Iguaçu
export const NOVA_IGUACU_MAP_BOUNDS: [LatLngTuple, LatLngTuple] = [
  [-22.92, -43.69],
  [-22.53, -43.32],
];
// Formato Nominatim viewbox: west(minLon),north(maxLat),east(maxLon),south(minLat)
const NOVA_IGUACU_VIEWBOX = `${NOVA_IGUACU_BOUNDS.west},${NOVA_IGUACU_BOUNDS.north},${NOVA_IGUACU_BOUNDS.east},${NOVA_IGUACU_BOUNDS.south}`;
const DEFAULT_CITY_FALLBACK = 'Nova Iguaçu, Rio de Janeiro, Brasil';

function fnv1aHash(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);
  }
  return (h >>> 0).toString(36);
}

export function buildGeocodeDocId(rawKey: string): string {
  const normalized = rawKey
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_:-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return `${normalized || 'geo'}_${fnv1aHash(rawKey)}`;
}

export function buildStreetKey(bairroKey: string, ruaKey: string): string {
  return `${bairroKey || 'sem_bairro'}::${ruaKey || 'sem_rua'}`;
}

export function buildAddressCacheKey(record: {
  bairroKey: string;
  ruaKey: string;
  numero?: string;
  cep?: string;
  cidade?: string;
}): string {
  const cleanNum = extractHouseNumberToken(record.numero);
  return `addr_ni_v3|${record.bairroKey}|${record.ruaKey}|${cleanNum || 'sn'}|${(record.cep || '').replace(/\D/g, '')}`;
}

export function buildStreetCacheKey(record: {
  bairroKey: string;
  ruaKey: string;
  cidade?: string;
}): string {
  return `street_ni_v3|${record.bairroKey}|${record.ruaKey}`;
}

/** Retorna todos os segmentos reais da rua para renderização fiel de curvas. */
export function getStreetRenderSegments(
  entry?: NetworkMapGeocodeEntry | null
): LatLngTuple[][] {
  if (!entry || entry.status !== 'found') return [];
  if (entry.streetSegments && entry.streetSegments.length > 0) {
    return entry.streetSegments.filter((seg) => seg.length >= 2);
  }
  if (entry.streetLine && entry.streetLine.length >= 2) {
    return [entry.streetLine];
  }
  return [];
}

export function extractHouseNumberToken(rawNumber?: string): string {
  const trimmed = String(rawNumber || '').trim();
  if (!trimmed || /^(s\/?n|sem\s*n[uú]mero|n\/i|-|0)$/i.test(trimmed)) {
    return '';
  }
  const match = trimmed.match(/\d{1,5}/);
  return match ? match[0] : '';
}

export function buildClientPinDocId(clienteId: string, pontoId?: string): string {
  const cleanPonto = String(pontoId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleanPonto) return `ponto_${cleanPonto}`;
  const cleanCli = String(clienteId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `cli_${cleanCli || fnv1aHash(Math.random().toString())}`;
}

function normalizePlainText(text: unknown): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function isValidBrazilCoord(lat: unknown, lng: unknown): boolean {
  const nLat = typeof lat === 'number' ? lat : parseFloat(String(lat || '').replace(',', '.'));
  const nLng = typeof lng === 'number' ? lng : parseFloat(String(lng || '').replace(',', '.'));
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return false;
  if (nLat === 0 || nLng === 0) return false;
  return nLat >= -35 && nLat <= 6 && nLng >= -75 && nLng <= -30;
}

/** Valida se a coordenada pertence estritamente aos limites de Nova Iguaçu - RJ. */
export function isInNovaIguacuBounds(lat: unknown, lng: unknown): boolean {
  const nLat = typeof lat === 'number' ? lat : parseFloat(String(lat || '').replace(',', '.'));
  const nLng = typeof lng === 'number' ? lng : parseFloat(String(lng || '').replace(',', '.'));
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return false;
  return (
    nLat >= NOVA_IGUACU_BOUNDS.south &&
    nLat <= NOVA_IGUACU_BOUNDS.north &&
    nLng >= NOVA_IGUACU_BOUNDS.west &&
    nLng <= NOVA_IGUACU_BOUNDS.east
  );
}

/** Valida se uma entrada em cache de geocodificação pertence a Nova Iguaçu - RJ. */
export function isGeocodeEntryInNovaIguacu(entry?: NetworkMapGeocodeEntry | null): boolean {
  if (!entry) return false;
  if (entry.status === 'not_found') return true;
  if (!isInNovaIguacuBounds(entry.latitude, entry.longitude)) return false;
  if (entry.displayName && !normalizePlainText(entry.displayName).includes('nova iguacu')) {
    return false;
  }
  return true;
}

function isNominatimRowInNovaIguacu(row: {
  display_name?: string;
  address?: {
    city?: string;
    town?: string;
    municipality?: string;
    village?: string;
    county?: string;
    state?: string;
  };
}): boolean {
  const addr = row.address;
  if (addr) {
    const stateNorm = normalizePlainText(addr.state);
    if (stateNorm && !stateNorm.includes('rio de janeiro') && stateNorm !== 'rj') {
      return false;
    }
    const muniNorm = normalizePlainText(
      addr.city || addr.town || addr.municipality || addr.village
    );
    if (muniNorm) {
      return muniNorm.includes('nova iguacu');
    }
  }
  return normalizePlainText(row.display_name).includes('nova iguacu');
}

export function haversineDistanceKm(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const sa =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(sa), Math.sqrt(1 - sa));
}

// =====================================================================
// SUBSCRIPTIONS & CRUD (FIRESTORE)
// =====================================================================

export function subscribeNetworkMapPoles(
  onData: (poles: NetworkMapPole[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, POLES_COLLECTION),
    (snapshot) => {
      const items: NetworkMapPole[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Partial<NetworkMapPole>;
        if (!isValidBrazilCoord(d.latitude, d.longitude)) return;
        items.push({
          id: docSnap.id,
          codigo: String(d.codigo || docSnap.id),
          nome: d.nome ? String(d.nome) : undefined,
          tipo: (d.tipo as NetworkPoleType) || 'concreto_9m',
          latitude: Number(d.latitude),
          longitude: Number(d.longitude),
          rua: d.rua ? String(d.rua) : undefined,
          bairro: d.bairro ? String(d.bairro) : undefined,
          observacoes: d.observacoes ? String(d.observacoes) : undefined,
          createdAtMs: Number(d.createdAtMs || Date.now()),
          updatedAtMs: Number(d.updatedAtMs || Date.now()),
          createdBy: d.createdBy ? String(d.createdBy) : undefined,
        });
      });
      items.sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR'));
      onData(items);
    },
    (err) => onError?.(err)
  );
}

export async function saveNetworkMapPole(
  pole: Omit<NetworkMapPole, 'id' | 'createdAtMs' | 'updatedAtMs'> & {
    id?: string;
    createdAtMs?: number;
  }
): Promise<string> {
  const id = pole.id || `poste_${Date.now().toString(36)}_${fnv1aHash(pole.codigo + Math.random())}`;
  const now = Date.now();
  await setDoc(
    doc(db, POLES_COLLECTION, id),
    {
      codigo: pole.codigo.trim(),
      nome: pole.nome?.trim() || null,
      tipo: pole.tipo || 'concreto_9m',
      latitude: Number(pole.latitude),
      longitude: Number(pole.longitude),
      rua: pole.rua?.trim() || null,
      bairro: pole.bairro?.trim() || null,
      observacoes: pole.observacoes?.trim() || null,
      createdAtMs: pole.createdAtMs || now,
      updatedAtMs: now,
      createdBy: pole.createdBy || null,
    },
    { merge: true }
  );
  return id;
}

export async function deleteNetworkMapPole(id: string): Promise<void> {
  await deleteDoc(doc(db, POLES_COLLECTION, id));
}

export function subscribeNetworkMapCtos(
  onData: (ctos: NetworkMapCto[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, CTOS_COLLECTION),
    (snapshot) => {
      const items: NetworkMapCto[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Partial<NetworkMapCto>;
        if (!isValidBrazilCoord(d.latitude, d.longitude)) return;
        items.push({
          id: docSnap.id,
          nome: String(d.nome || docSnap.id),
          codigo: d.codigo ? String(d.codigo) : undefined,
          posteId: d.posteId ? String(d.posteId) : null,
          latitude: Number(d.latitude),
          longitude: Number(d.longitude),
          capacidade: Math.max(1, Number(d.capacidade || 16)),
          ocupadasManual: Math.max(0, Number(d.ocupadasManual || 0)),
          splitter: d.splitter ? String(d.splitter) : undefined,
          status: (d.status as NetworkCtoStatus) || 'ativa',
          rua: d.rua ? String(d.rua) : undefined,
          bairro: d.bairro ? String(d.bairro) : undefined,
          observacoes: d.observacoes ? String(d.observacoes) : undefined,
          createdAtMs: Number(d.createdAtMs || Date.now()),
          updatedAtMs: Number(d.updatedAtMs || Date.now()),
          createdBy: d.createdBy ? String(d.createdBy) : undefined,
        });
      });
      items.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      onData(items);
    },
    (err) => onError?.(err)
  );
}

export async function saveNetworkMapCto(
  cto: Omit<NetworkMapCto, 'id' | 'createdAtMs' | 'updatedAtMs'> & {
    id?: string;
    createdAtMs?: number;
  }
): Promise<string> {
  const id = cto.id || `cto_${Date.now().toString(36)}_${fnv1aHash(cto.nome + Math.random())}`;
  const now = Date.now();
  await setDoc(
    doc(db, CTOS_COLLECTION, id),
    {
      nome: cto.nome.trim(),
      codigo: cto.codigo?.trim() || null,
      posteId: cto.posteId || null,
      latitude: Number(cto.latitude),
      longitude: Number(cto.longitude),
      capacidade: Math.max(1, Math.round(Number(cto.capacidade || 16))),
      ocupadasManual: Math.max(0, Math.round(Number(cto.ocupadasManual || 0))),
      splitter: cto.splitter?.trim() || null,
      status: cto.status || 'ativa',
      rua: cto.rua?.trim() || null,
      bairro: cto.bairro?.trim() || null,
      observacoes: cto.observacoes?.trim() || null,
      createdAtMs: cto.createdAtMs || now,
      updatedAtMs: now,
      createdBy: cto.createdBy || null,
    },
    { merge: true }
  );
  return id;
}

export async function deleteNetworkMapCto(id: string): Promise<void> {
  await deleteDoc(doc(db, CTOS_COLLECTION, id));
}

export function subscribeNetworkMapClientPins(
  onData: (pins: NetworkMapClientPin[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, CLIENT_PINS_COLLECTION),
    (snapshot) => {
      const items: NetworkMapClientPin[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Partial<NetworkMapClientPin>;
        if (!isValidBrazilCoord(d.latitude, d.longitude)) return;
        items.push({
          id: docSnap.id,
          pontoId: d.pontoId ? String(d.pontoId) : undefined,
          clienteId: String(d.clienteId || ''),
          nome: String(d.nome || 'Cliente'),
          latitude: Number(d.latitude),
          longitude: Number(d.longitude),
          ctoId: d.ctoId ? String(d.ctoId) : null,
          ctoPorta:
            typeof d.ctoPorta === 'number' && Number.isFinite(d.ctoPorta)
              ? d.ctoPorta
              : null,
          enderecoSnapshot: d.enderecoSnapshot ? String(d.enderecoSnapshot) : undefined,
          ruaKey: d.ruaKey ? String(d.ruaKey) : undefined,
          bairroKey: d.bairroKey ? String(d.bairroKey) : undefined,
          source: (d.source as NetworkMapClientPin['source']) || 'manual',
          updatedAtMs: Number(d.updatedAtMs || Date.now()),
          updatedBy: d.updatedBy ? String(d.updatedBy) : undefined,
        });
      });
      onData(items);
    },
    (err) => onError?.(err)
  );
}

export async function saveNetworkMapClientPin(
  pin: Omit<NetworkMapClientPin, 'id' | 'updatedAtMs'> & { id?: string }
): Promise<string> {
  const id = pin.id || buildClientPinDocId(pin.clienteId, pin.pontoId);
  await setDoc(
    doc(db, CLIENT_PINS_COLLECTION, id),
    {
      pontoId: pin.pontoId || null,
      clienteId: pin.clienteId,
      nome: pin.nome,
      latitude: Number(pin.latitude),
      longitude: Number(pin.longitude),
      ctoId: pin.ctoId ?? null,
      ctoPorta:
        typeof pin.ctoPorta === 'number' && Number.isFinite(pin.ctoPorta) && pin.ctoPorta > 0
          ? Math.round(pin.ctoPorta)
          : null,
      enderecoSnapshot: pin.enderecoSnapshot || null,
      ruaKey: pin.ruaKey || null,
      bairroKey: pin.bairroKey || null,
      source: pin.source || 'manual',
      updatedAtMs: Date.now(),
      updatedBy: pin.updatedBy || null,
    },
    { merge: true }
  );
  return id;
}

export async function deleteNetworkMapClientPin(id: string): Promise<void> {
  await deleteDoc(doc(db, CLIENT_PINS_COLLECTION, id));
}

// =====================================================================
// LOCAL + FIRESTORE GEOCODE CACHE
// =====================================================================

export function loadLocalGeocodeCache(): Record<string, NetworkMapGeocodeEntry> {
  try {
    const raw = localStorage.getItem(LOCAL_GEOCODE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const filtered: Record<string, NetworkMapGeocodeEntry> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, NetworkMapGeocodeEntry>)) {
      if (v && k.includes('_ni_v3|') && isGeocodeEntryInNovaIguacu(v)) {
        filtered[k] = v;
      }
    }
    return filtered;
  } catch {
    return {};
  }
}

export function persistLocalGeocodeCache(cache: Record<string, NetworkMapGeocodeEntry>): void {
  try {
    const entries = Object.entries(cache);
    const trimmed =
      entries.length > 1500
        ? Object.fromEntries(entries.slice(entries.length - 1500))
        : cache;
    localStorage.setItem(LOCAL_GEOCODE_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota overflow
  }
}

export function subscribeNetworkMapGeocodeCache(
  onData: (entries: Record<string, NetworkMapGeocodeEntry>) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, GEOCODE_CACHE_COLLECTION),
    (snapshot) => {
      const next: Record<string, NetworkMapGeocodeEntry> = {};
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Partial<NetworkMapGeocodeEntry> & {
          streetLineFlat?: number[];
          streetSegmentsData?: Array<{ pts?: number[] }>;
        };
        if (!d.key || !String(d.key).includes('_ni_v3|')) return;

        let streetSegments: LatLngTuple[][] | undefined;
        if (Array.isArray(d.streetSegmentsData) && d.streetSegmentsData.length > 0) {
          const parsedSegs: LatLngTuple[][] = [];
          for (const segObj of d.streetSegmentsData) {
            const flat = segObj?.pts;
            if (!Array.isArray(flat) || flat.length < 4) continue;
            const segPts: LatLngTuple[] = [];
            for (let i = 0; i + 1 < flat.length; i += 2) {
              const lat = flat[i];
              const lng = flat[i + 1];
              if (isInNovaIguacuBounds(lat, lng)) segPts.push([lat, lng]);
            }
            if (segPts.length >= 2) parsedSegs.push(segPts);
          }
          if (parsedSegs.length > 0) streetSegments = parsedSegs;
        }

        let streetLine: LatLngTuple[] | undefined;
        if (Array.isArray(d.streetLine) && d.streetLine.length >= 2) {
          streetLine = d.streetLine.filter(
            (pt): pt is LatLngTuple =>
              Array.isArray(pt) && pt.length === 2 && isInNovaIguacuBounds(pt[0], pt[1])
          );
        } else if (Array.isArray(d.streetLineFlat) && d.streetLineFlat.length >= 4) {
          const parsedPts: LatLngTuple[] = [];
          for (let i = 0; i + 1 < d.streetLineFlat.length; i += 2) {
            const lat = d.streetLineFlat[i];
            const lng = d.streetLineFlat[i + 1];
            if (isInNovaIguacuBounds(lat, lng)) parsedPts.push([lat, lng]);
          }
          if (parsedPts.length >= 2) streetLine = parsedPts;
        }
        if (!streetSegments && streetLine && streetLine.length >= 2) {
          streetSegments = [streetLine];
        }

        const entry: NetworkMapGeocodeEntry = {
          key: String(d.key),
          type: d.type === 'street' ? 'street' : 'address',
          query: String(d.query || ''),
          latitude: Number(d.latitude || 0),
          longitude: Number(d.longitude || 0),
          displayName: d.displayName ? String(d.displayName) : undefined,
          streetKey: d.streetKey ? String(d.streetKey) : undefined,
          bairroKey: d.bairroKey ? String(d.bairroKey) : undefined,
          streetLine,
          streetSegments,
          status: d.status === 'not_found' ? 'not_found' : 'found',
          updatedAtMs: Number(d.updatedAtMs || 0),
        };
        if (!isGeocodeEntryInNovaIguacu(entry)) return;
        next[entry.key] = entry;
      });
      onData(next);
    },
    (err) => onError?.(err)
  );
}

export async function saveGeocodeCacheEntry(
  entry: NetworkMapGeocodeEntry
): Promise<void> {
  const docId = buildGeocodeDocId(entry.key);
  // Firestore não aceita arrays aninhados (`[number, number][]`); serializamos plano.
  const streetLineFlat: number[] = [];
  if (entry.streetLine && entry.streetLine.length >= 2) {
    for (const [lat, lng] of entry.streetLine) {
      streetLineFlat.push(lat, lng);
    }
  }
  const streetSegmentsData = (entry.streetSegments || [])
    .filter((seg) => seg.length >= 2)
    .slice(0, 28)
    .map((seg) => {
      const pts: number[] = [];
      for (const [lat, lng] of downsampleLine(seg, 120)) {
        pts.push(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
      }
      return { pts };
    });

  await setDoc(
    doc(db, GEOCODE_CACHE_COLLECTION, docId),
    {
      key: entry.key,
      type: entry.type,
      query: entry.query,
      latitude: entry.latitude,
      longitude: entry.longitude,
      displayName: entry.displayName || null,
      streetKey: entry.streetKey || null,
      bairroKey: entry.bairroKey || null,
      streetLineFlat: streetLineFlat.length >= 4 ? streetLineFlat : null,
      streetSegmentsData: streetSegmentsData.length > 0 ? streetSegmentsData : null,
      status: entry.status,
      updatedAtMs: entry.updatedAtMs,
    },
    { merge: true }
  );
}

// =====================================================================
// GEOJSON & GEOCODING (OPENSTREETMAP NOMINATIM + OVERPASS API)
// =====================================================================

function downsampleLine(coords: LatLngTuple[], maxPts = 120): LatLngTuple[] {
  if (coords.length <= maxPts) return coords;
  const step = (coords.length - 1) / (maxPts - 1);
  const out: LatLngTuple[] = [];
  for (let i = 0; i < maxPts - 1; i++) {
    out.push(coords[Math.round(i * step)]);
  }
  out.push(coords[coords.length - 1]);
  return out;
}

function extractAllLinesFromGeoJson(geojson: unknown): LatLngTuple[][] {
  if (!geojson || typeof geojson !== 'object') return [];
  const g = geojson as { type?: unknown; coordinates?: unknown };
  const type = String(g.type || '');
  const coords = g.coordinates;
  if (!Array.isArray(coords)) return [];

  if (type === 'LineString') {
    const pts = coords
      .map((pair: unknown) =>
        Array.isArray(pair) && pair.length >= 2
          ? ([Number(pair[1]), Number(pair[0])] as LatLngTuple)
          : null
      )
      .filter((p): p is LatLngTuple => Boolean(p && isInNovaIguacuBounds(p[0], p[1])));
    return pts.length >= 2 ? [downsampleLine(pts, 120)] : [];
  }

  if (type === 'MultiLineString') {
    const out: LatLngTuple[][] = [];
    for (const seg of coords) {
      if (!Array.isArray(seg)) continue;
      const pts = seg
        .map((pair: unknown) =>
          Array.isArray(pair) && pair.length >= 2
            ? ([Number(pair[1]), Number(pair[0])] as LatLngTuple)
            : null
        )
        .filter((p): p is LatLngTuple => Boolean(p && isInNovaIguacuBounds(p[0], p[1])));
      if (pts.length >= 2) out.push(downsampleLine(pts, 120));
    }
    return out;
  }

  return [];
}

function escapeRegexLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPortugueseAccentPattern(text: string): string {
  return normalizePlainText(text)
    .split('')
    .map((ch) => {
      if (ch === 'a') return '[aáàâãAÁÀÂÃ]';
      if (ch === 'e') return '[eéèêEÉÈÊ]';
      if (ch === 'i') return '[iíìîIÍÌÎ]';
      if (ch === 'o') return '[oóòôõOÓÒÔÕ]';
      if (ch === 'u') return '[uúùûUÚÙÛ]';
      if (ch === 'c') return '[cçCÇ]';
      if (/\s/.test(ch)) return '[[:space:]]+';
      return escapeRegexLiteral(ch);
    })
    .join('')
    .replace(/(\[\[:space:\]\]\+)+/g, '[[:space:]]+');
}

function segmentDistanceToPointKm(seg: LatLngTuple[], target: LatLngTuple): number {
  let best = Infinity;
  for (const pt of seg) {
    const d = haversineDistanceKm(pt[0], pt[1], target[0], target[1]);
    if (d < best) best = d;
  }
  return best;
}

function segmentsAreNearKm(a: LatLngTuple[], b: LatLngTuple[], maxKm = 0.22): boolean {
  const stepA = Math.max(1, Math.floor(a.length / 10));
  const stepB = Math.max(1, Math.floor(b.length / 10));
  for (let i = 0; i < a.length; i += stepA) {
    const pa = a[i];
    for (let j = 0; j < b.length; j += stepB) {
      const pb = b[j];
      if (haversineDistanceKm(pa[0], pa[1], pb[0], pb[1]) <= maxKm) return true;
    }
  }
  const aEnd = a[a.length - 1];
  const bEnd = b[b.length - 1];
  return (
    haversineDistanceKm(aEnd[0], aEnd[1], b[0][0], b[0][1]) <= maxKm ||
    haversineDistanceKm(a[0][0], a[0][1], bEnd[0], bEnd[1]) <= maxKm ||
    haversineDistanceKm(aEnd[0], aEnd[1], bEnd[0], bEnd[1]) <= maxKm
  );
}

/**
 * Seleciona todos os trechos (`way`) que formam uma rua contínua a partir do
 * ponto de referência (evitando unir homônimos de bairros distantes).
 */
function selectConnectedStreetSegments(
  segments: LatLngTuple[][],
  anchor?: LatLngTuple
): LatLngTuple[][] {
  if (segments.length <= 1) return segments;

  let seedIdx = 0;
  if (anchor) {
    let bestDist = Infinity;
    for (let i = 0; i < segments.length; i++) {
      const d = segmentDistanceToPointKm(segments[i], anchor);
      if (d < bestDist) {
        bestDist = d;
        seedIdx = i;
      }
    }
    if (bestDist > 1.5) {
      return [];
    }
  } else {
    let bestLen = -1;
    for (let i = 0; i < segments.length; i++) {
      if (segments[i].length > bestLen) {
        bestLen = segments[i].length;
        seedIdx = i;
      }
    }
  }

  const chosen: LatLngTuple[][] = [segments[seedIdx]];
  const used = new Set<number>([seedIdx]);

  let added = true;
  while (added && chosen.length < 28) {
    added = false;
    for (let i = 0; i < segments.length; i++) {
      if (used.has(i)) continue;
      if (chosen.some((c) => segmentsAreNearKm(c, segments[i], 0.22))) {
        chosen.push(segments[i]);
        used.add(i);
        added = true;
      }
    }
  }
  return chosen;
}

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

/**
 * Busca diretamente no OpenStreetMap (Overpass API) todos os trechos curvos
 * (`way["highway"]`) reais da rua dentro de Nova Iguaçu - RJ.
 */
async function fetchStreetSegmentsOverpass(params: {
  cleanStreet: string;
  anchor?: LatLngTuple;
}): Promise<LatLngTuple[][]> {
  const streetNoPrefix = params.cleanStreet
    .replace(/^(rua|avenida|estrada|travessa|pra[cç]a|alameda|rodovia|viela|beco)\s+/i, '')
    .trim();
  const corePattern = buildPortugueseAccentPattern(streetNoPrefix || params.cleanStreet);
  if (!corePattern || corePattern.length < 2) return [];

  const fullPattern = buildPortugueseAccentPattern(params.cleanStreet);
  const nameRegex =
    streetNoPrefix && streetNoPrefix.toLowerCase() !== params.cleanStreet.toLowerCase()
      ? `^(${fullPattern}|(Rua|R[.]?|Avenida|Av[.]?|Estrada|Est[.]?|Travessa|Tv[.]?|Pra[cçCÇ]a|Alameda|Rodovia|Viela|Beco)[[:space:]]+${corePattern})$`
      : `^${fullPattern}$`;

  const areaClause = params.anchor
    ? `(around:2400,${params.anchor[0].toFixed(5)},${params.anchor[1].toFixed(5)})`
    : `(${NOVA_IGUACU_BOUNDS.south},${NOVA_IGUACU_BOUNDS.west},${NOVA_IGUACU_BOUNDS.north},${NOVA_IGUACU_BOUNDS.east})`;

  const ql = `[out:json][timeout:10];way["highway"]["name"~"${nameRegex}",i]${areaClause};out geom;`;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 9500);
      const res = await fetch(`${endpoint}?data=${encodeURIComponent(ql)}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timeoutId);
      if (!res.ok) continue;

      const data = (await res.json()) as {
        elements?: Array<{
          type?: string;
          geometry?: Array<{ lat?: number; lon?: number }>;
        }>;
      };
      const rawSegs: LatLngTuple[][] = [];
      for (const el of data.elements || []) {
        if (el.type !== 'way' || !Array.isArray(el.geometry)) continue;
        const pts = el.geometry
          .map((g) =>
            typeof g?.lat === 'number' && typeof g?.lon === 'number'
              ? ([g.lat, g.lon] as LatLngTuple)
              : null
          )
          .filter((p): p is LatLngTuple => Boolean(p && isInNovaIguacuBounds(p[0], p[1])));
        if (pts.length >= 2) {
          rawSegs.push(downsampleLine(pts, 120));
        }
      }

      if (rawSegs.length > 0) {
        const connected = selectConnectedStreetSegments(rawSegs, params.anchor);
        if (connected.length > 0) return connected;
      }
    } catch {
      // tenta o próximo mirror Overpass
    }
  }
  return [];
}

function cleanStreetForNominatim(rawStreet: string): string {
  return String(rawStreet || '')
    .replace(/\bR\.\s*/gi, 'Rua ')
    .replace(/\bAV\.\s*/gi, 'Avenida ')
    .replace(/\bEST\.\s*/gi, 'Estrada ')
    .replace(/\bTV\.\s*/gi, 'Travessa ')
    .replace(/\bPCA\.\s*/gi, 'Praça ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCityForNominatim(): string {
  // O mapa é estritamente restrito ao município de Nova Iguaçu - RJ
  return DEFAULT_CITY_FALLBACK;
}

async function queryNominatim(
  url: string,
  preferredCenter: LatLngTuple = DEFAULT_AVL_CENTER
): Promise<{
  lat: number;
  lng: number;
  displayName?: string;
  streetLine?: LatLngTuple[];
  streetSegments?: LatLngTuple[][];
} | null> {
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'pt-BR,pt;q=0.9',
      },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      lat?: string;
      lon?: string;
      display_name?: string;
      geojson?: unknown;
      class?: string;
      address?: {
        city?: string;
        town?: string;
        municipality?: string;
        village?: string;
        county?: string;
        state?: string;
      };
    }>;
    if (!Array.isArray(rows) || rows.length === 0) return null;

    // Aceita SOMENTE resultados dentro de Nova Iguaçu - RJ
    const scored = rows
      .map((r) => {
        const lat = parseFloat(String(r.lat || ''));
        const lng = parseFloat(String(r.lon || ''));
        if (!isInNovaIguacuBounds(lat, lng)) return null;
        if (!isNominatimRowInNovaIguacu(r)) return null;
        const dist = haversineDistanceKm(lat, lng, preferredCenter[0], preferredCenter[1]);
        const streetSegments = extractAllLinesFromGeoJson(r.geojson);
        const longest = streetSegments.slice().sort((a, b) => b.length - a.length)[0];
        let score = 0;
        if (r.class === 'highway') score += 50;
        if (longest && longest.length >= 2) score += 30;
        if (longest && longest.length >= 5) score += 15;
        if (dist <= 20) score += 15;
        return {
          lat,
          lng,
          displayName: r.display_name,
          streetLine: longest,
          streetSegments,
          dist,
          score,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.score - a.score || a.dist - b.dist);

    if (scored.length === 0) return null;
    const top = scored[0];
    return {
      lat: top.lat,
      lng: top.lng,
      displayName: top.displayName,
      streetLine: top.streetLine,
      streetSegments: top.streetSegments.length > 0 ? top.streetSegments : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Geocodifica uma rua inteira via OpenStreetMap (Nominatim + Overpass API)
 * restrita a Nova Iguaçu - RJ, obtendo o traçado real e curvo de todos os
 * segmentos da via (`streetSegments`).
 */
export async function geocodeStreetOsm(params: {
  ruaLabel: string;
  bairroLabel: string;
  ruaKey: string;
  bairroKey: string;
  cidade?: string;
  cep?: string;
}): Promise<NetworkMapGeocodeEntry> {
  const key = buildStreetCacheKey(params);
  const streetKey = buildStreetKey(params.bairroKey, params.ruaKey);
  if (!params.ruaKey || params.ruaKey === CHAVE_RUA_VAZIA) {
    return {
      key,
      type: 'street',
      query: '',
      latitude: 0,
      longitude: 0,
      streetKey,
      bairroKey: params.bairroKey,
      status: 'not_found',
      updatedAtMs: Date.now(),
    };
  }
  const cleanStreet = cleanStreetForNominatim(params.ruaLabel);
  const cityQuery = normalizeCityForNominatim();
  const hasBairro =
    params.bairroLabel && !/n[aã]o\s*informad/i.test(params.bairroLabel);

  const candidateQueries = [
    hasBairro
      ? `${cleanStreet}, ${params.bairroLabel}, ${cityQuery}`
      : `${cleanStreet}, ${cityQuery}`,
    `${cleanStreet}, ${cityQuery}`,
    params.cep && params.cep.replace(/\D/g, '').length === 8
      ? `${cleanStreet}, ${params.cep.replace(/\D/g, '')}, Nova Iguaçu, RJ, Brasil`
      : '',
  ].filter(Boolean);

  for (let i = 0; i < candidateQueries.length; i++) {
    const q = candidateQueries[i];
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=8&polygon_geojson=1&addressdetails=1&countrycodes=br&viewbox=${NOVA_IGUACU_VIEWBOX}&bounded=1&q=${encodeURIComponent(q)}`;
    const hit = await queryNominatim(url);
    if (hit) {
      // Busca TODOS os trechos curvos da rua via Overpass ao redor da via encontrada
      const overpassSegs = await fetchStreetSegmentsOverpass({
        cleanStreet,
        anchor: [hit.lat, hit.lng],
      });
      const finalSegments =
        overpassSegs.length > 0 ? overpassSegs : hit.streetSegments;
      const longestLine =
        finalSegments && finalSegments.length > 0
          ? finalSegments.slice().sort((a, b) => b.length - a.length)[0]
          : hit.streetLine;

      return {
        key,
        type: 'street',
        query: q,
        latitude: hit.lat,
        longitude: hit.lng,
        displayName: hit.displayName,
        streetKey,
        bairroKey: params.bairroKey,
        streetLine: longestLine,
        streetSegments: finalSegments,
        status: 'found',
        updatedAtMs: Date.now(),
      };
    }
    if (i < candidateQueries.length - 1) {
      await new Promise((r) => setTimeout(r, 1050));
    }
  }

  return {
    key,
    type: 'street',
    query: candidateQueries[0] || cleanStreet,
    latitude: 0,
    longitude: 0,
    streetKey,
    bairroKey: params.bairroKey,
    status: 'not_found',
    updatedAtMs: Date.now(),
  };
}

/**
 * Geocodifica o endereço específico de um cliente (rua + número) estritamente
 * dentro de Nova Iguaçu - RJ, reutilizando a polilinha da rua quando disponível.
 */
export async function geocodeAddressOsm(
  record: Pick<
    ISPFYClientRegionRecord,
    'ruaLabel' | 'bairroLabel' | 'ruaKey' | 'bairroKey' | 'numero' | 'cep' | 'cidade'
  >,
  streetCacheEntry?: NetworkMapGeocodeEntry
): Promise<NetworkMapGeocodeEntry> {
  const key = buildAddressCacheKey(record);
  const cleanStreet = cleanStreetForNominatim(record.ruaLabel);
  const cleanNum = extractHouseNumberToken(record.numero);
  const cityQuery = normalizeCityForNominatim();
  const hasBairro =
    record.bairroLabel && !/n[aã]o\s*informad/i.test(record.bairroLabel);

  const q = cleanNum
    ? hasBairro
      ? `${cleanStreet}, ${cleanNum}, ${record.bairroLabel}, ${cityQuery}`
      : `${cleanStreet}, ${cleanNum}, ${cityQuery}`
    : hasBairro
    ? `${cleanStreet}, ${record.bairroLabel}, ${cityQuery}`
    : `${cleanStreet}, ${cityQuery}`;

  if (cleanNum) {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&countrycodes=br&viewbox=${NOVA_IGUACU_VIEWBOX}&bounded=1&q=${encodeURIComponent(q)}`;
    const hit = await queryNominatim(
      url,
      streetCacheEntry && streetCacheEntry.status === 'found'
        ? [streetCacheEntry.latitude, streetCacheEntry.longitude]
        : DEFAULT_AVL_CENTER
    );
    if (hit) {
      // Verifica se o Nominatim caiu longe da rua já conhecida (fallback para evitar casa em outra cidade)
      const distFromStreet =
        streetCacheEntry && streetCacheEntry.status === 'found'
          ? haversineDistanceKm(
              hit.lat,
              hit.lng,
              streetCacheEntry.latitude,
              streetCacheEntry.longitude
            )
          : 0;
      if (distFromStreet <= 3.5) {
        return {
          key,
          type: 'address',
          query: q,
          latitude: hit.lat,
          longitude: hit.lng,
          displayName: hit.displayName,
          streetKey: buildStreetKey(record.bairroKey, record.ruaKey),
          bairroKey: record.bairroKey,
          status: 'found',
          updatedAtMs: Date.now(),
        };
      }
    }
  }

  // Fallback determinístico sobre a polilinha/centro da rua
  if (streetCacheEntry && streetCacheEntry.status === 'found') {
    const [lat, lng] = placePointAlongStreet(
      streetCacheEntry,
      `${record.ruaKey}:${record.numero || ''}:${record.cep || ''}`
    );
    return {
      key,
      type: 'address',
      query: q,
      latitude: lat,
      longitude: lng,
      displayName: streetCacheEntry.displayName,
      streetKey: buildStreetKey(record.bairroKey, record.ruaKey),
      bairroKey: record.bairroKey,
      status: 'found',
      updatedAtMs: Date.now(),
    };
  }

  return {
    key,
    type: 'address',
    query: q,
    latitude: 0,
    longitude: 0,
    streetKey: buildStreetKey(record.bairroKey, record.ruaKey),
    bairroKey: record.bairroKey,
    status: 'not_found',
    updatedAtMs: Date.now(),
  };
}

/**
 * Posiciona deterministicamente um ponto ao longo da `streetLine` (ou em volta
 * do centro da rua) usando número da casa/identificador para evitar pinos empilhados.
 */
export function placePointAlongStreet(
  streetEntry: Pick<
    NetworkMapGeocodeEntry,
    'latitude' | 'longitude' | 'streetLine' | 'streetSegments'
  >,
  seedText: string
): LatLngTuple {
  const numMatch = seedText.match(/\d{1,5}/);
  const hashVal = parseInt(fnv1aHash(seedText), 36) || 1;
  const side = hashVal % 2 === 0 ? 1 : -1;
  const latScale = 0.000009; // ~1m em latitude

  const segs =
    streetEntry.streetSegments && streetEntry.streetSegments.length > 0
      ? streetEntry.streetSegments.filter((s) => s.length >= 2)
      : streetEntry.streetLine && streetEntry.streetLine.length >= 2
      ? [streetEntry.streetLine]
      : [];
  const line =
    segs.length > 0 ? segs[hashVal % segs.length] : streetEntry.streetLine;
  if (line && line.length >= 2) {
    // Interpola t entre 0.08 e 0.92 com base no número (ou hash quando sem número)
    const tBase = numMatch
      ? ((Number(numMatch[0]) % 180) / 180) * 0.84 + 0.08
      : ((hashVal % 1000) / 1000) * 0.84 + 0.08;
    const totalSegs = line.length - 1;
    const scaled = Math.min(totalSegs - 0.0001, Math.max(0, tBase * totalSegs));
    const idx = Math.floor(scaled);
    const localT = scaled - idx;
    const p1 = line[idx];
    const p2 = line[idx + 1] || p1;

    const baseLat = p1[0] + (p2[0] - p1[0]) * localT;
    const baseLng = p1[1] + (p2[1] - p1[1]) * localT;

    // Deslocamento lateral (~7m) para lados da via conforme paridade
    const dx = p2[1] - p1[1];
    const dy = p2[0] - p1[0];
    const len = Math.hypot(dx, dy) || 1;
    const perpLat = (-dx / len) * (7 * latScale) * side;
    const perpLng = (dy / len) * (7 * latScale) * side;
    const tinySpread = (((hashVal % 7) - 3) * 1.4) * latScale;

    return [baseLat + perpLat + tinySpread, baseLng + perpLng + tinySpread];
  }

  // Sem geometria da via: distribui ao redor do ponto central (~12m a 55m)
  const angle = ((hashVal % 360) * Math.PI) / 180;
  const radius = (14 + (hashVal % 40)) * latScale;
  return [
    streetEntry.latitude + Math.sin(angle) * radius,
    streetEntry.longitude + Math.cos(angle) * radius * 1.08,
  ];
}

// =====================================================================
// MÉTRICAS DE CTOS (VAGAS / CLIENTES) & ROMPIMENTOS DE RUA
// =====================================================================

export function computeCtoMetricsMap(
  ctos: NetworkMapCto[],
  pins: NetworkMapClientPin[],
  recordsByPontoOrClient: Map<string, ISPFYClientRegionRecord>
): Map<string, NetworkMapCtoMetrics> {
  const map = new Map<string, NetworkMapCtoMetrics>();

  for (const cto of ctos) {
    map.set(cto.id, {
      ctoId: cto.id,
      capacidade: cto.capacidade,
      vinculadosCount: 0,
      ocupadasManual: cto.ocupadasManual,
      totalOcupadas: cto.ocupadasManual,
      vagasLivres: Math.max(0, cto.capacidade - cto.ocupadasManual),
      excedente: Math.max(0, cto.ocupadasManual - cto.capacidade),
      ocupacaoPercent:
        cto.capacidade > 0
          ? Math.min(100, Math.round((cto.ocupadasManual / cto.capacidade) * 100))
          : 0,
      onlineCount: 0,
      offlineCount: 0,
      blockedCount: 0,
      clientesVinculados: [],
    });
  }

  for (const pin of pins) {
    if (!pin.ctoId) continue;
    const m = map.get(pin.ctoId);
    if (!m) continue;
    const rec =
      (pin.pontoId && recordsByPontoOrClient.get(`p:${pin.pontoId}`)) ||
      recordsByPontoOrClient.get(`c:${pin.clienteId}`);

    const health = rec?.connectionHealth;
    const isOnline = rec?.isOnline;
    const isBlocked = rec?.isBlocked;

    m.vinculadosCount += 1;
    if (health === 'desconectado') m.offlineCount += 1;
    else if (isBlocked) m.blockedCount += 1;
    else if (isOnline) m.onlineCount += 1;

    m.clientesVinculados.push({
      pinId: pin.id,
      clienteId: pin.clienteId,
      pontoId: pin.pontoId,
      nome: rec?.nome || pin.nome,
      porta: pin.ctoPorta,
      connectionHealth: health,
      isOnline,
      isBlocked,
      enderecoCompleto: rec?.enderecoCompleto || pin.enderecoSnapshot,
      usuarioPppoe: rec?.usuarioPppoe,
    });
  }

  for (const m of map.values()) {
    m.totalOcupadas = m.vinculadosCount + m.ocupadasManual;
    m.vagasLivres = Math.max(0, m.capacidade - m.totalOcupadas);
    m.excedente = Math.max(0, m.totalOcupadas - m.capacidade);
    m.ocupacaoPercent =
      m.capacidade > 0 ? Math.min(100, Math.round((m.totalOcupadas / m.capacidade) * 100)) : 0;
    m.clientesVinculados.sort(
      (a, b) => (a.porta || 999) - (b.porta || 999) || a.nome.localeCompare(b.nome, 'pt-BR')
    );
  }

  return map;
}

export function buildActiveStreetOutages(params: {
  rompimentosEmMassa: ISPFYMassOutageAlert[];
  rompimentosConfirmados: ISPFYActiveRegionOutage[];
  outagesMonitorados: ISPFYOutageWatchRecord[];
  ruasResumo?: ISPFYStreetGroupSummary[];
}): {
  streets: ActiveStreetOutageSummary[];
  affectedStreetKeys: Set<string>;
  affectedBairroKeys: Set<string>;
} {
  const byStreet = new Map<string, ActiveStreetOutageSummary>();
  const affectedBairroKeys = new Set<string>();

  for (const conf of params.rompimentosConfirmados || []) {
    if (!conf.ativo && !conf.ativa) continue;
    for (const b of conf.bairros || (conf.bairro ? [conf.bairro] : [])) {
      const bKey = normalizarChaveBairro(b);
      if (bKey) affectedBairroKeys.add(bKey);
    }
  }

  for (const watch of params.outagesMonitorados || []) {
    if (!watch.active) continue;
    if (watch.bairroKey) affectedBairroKeys.add(watch.bairroKey);
    if (watch.ruaKey && watch.ruaLabel) {
      const sKey = buildStreetKey(watch.bairroKey, watch.ruaKey);
      byStreet.set(sKey, {
        streetKey: sKey,
        bairroKey: watch.bairroKey,
        bairroLabel: watch.bairroLabel,
        ruaKey: watch.ruaKey,
        ruaLabel: watch.ruaLabel,
        offlineCount: watch.offlineRua || watch.offlineBairro,
        totalCount: watch.totalRua || watch.totalBairro,
        percentOffline: Math.round(watch.percentualRua || watch.percentualBairro || 0),
        severity: 'confirmed',
        source: 'watch',
      });
    }
  }

  for (const alert of params.rompimentosEmMassa || []) {
    if (alert.bairroKey) affectedBairroKeys.add(alert.bairroKey);
    for (const rua of alert.ruasAfetadas || []) {
      const sKey = buildStreetKey(alert.bairroKey, rua.ruaKey);
      const existing = byStreet.get(sKey);
      byStreet.set(sKey, {
        streetKey: sKey,
        bairroKey: alert.bairroKey,
        bairroLabel: alert.bairroLabel,
        ruaKey: rua.ruaKey,
        ruaLabel: rua.ruaLabel,
        offlineCount: rua.desconectados,
        totalCount: rua.totalAtivos,
        percentOffline: Math.round(rua.percentualOffline),
        severity: existing ? 'confirmed' : rua.atingiuMetadeOuMais ? 'critical' : 'warning',
        source: existing?.source || 'mass',
      });
    }
  }

  // Ruas pertencentes a um bairro com rompimento confirmado E com >= 2 clientes offline também ficam vermelhas
  for (const r of params.ruasResumo || []) {
    if (!r.ruaKey || r.ruaKey === CHAVE_RUA_VAZIA || r.bairroKey === CHAVE_BAIRRO_VAZIO) {
      continue;
    }
    const sKey = buildStreetKey(r.bairroKey, r.ruaKey);
    if (byStreet.has(sKey)) continue;
    const totalCount = r.totalPontos || r.totalClientesUnicos || 0;
    const percentOffline =
      totalCount > 0 ? Math.round((r.desconectados / totalCount) * 100) : 0;
    const inConfirmedBairro = affectedBairroKeys.has(r.bairroKey);
    if (
      (inConfirmedBairro && r.desconectados >= 2) ||
      (r.desconectados >= 3 && percentOffline >= 45)
    ) {
      byStreet.set(sKey, {
        streetKey: sKey,
        bairroKey: r.bairroKey,
        bairroLabel: r.bairroLabel,
        ruaKey: r.ruaKey,
        ruaLabel: r.label,
        offlineCount: r.desconectados,
        totalCount,
        percentOffline,
        severity: inConfirmedBairro ? 'confirmed' : 'critical',
        source: inConfirmedBairro ? 'confirmed' : 'mass',
      });
    }
  }

  const severityRank: Record<ActiveStreetOutageSummary['severity'], number> = {
    confirmed: 3,
    critical: 2,
    warning: 1,
  };

  const streets = Array.from(byStreet.values()).sort(
    (a, b) =>
      severityRank[b.severity] - severityRank[a.severity] ||
      b.offlineCount - a.offlineCount ||
      b.percentOffline - a.percentOffline
  );

  return {
    streets,
    affectedStreetKeys: new Set(streets.map((s) => s.streetKey)),
    affectedBairroKeys,
  };
}
