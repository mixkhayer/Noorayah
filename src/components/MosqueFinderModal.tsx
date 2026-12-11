import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Compass, ExternalLink, MapPin, Navigation, Search, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';

interface MosquePlace {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number | null;
}

const DEFAULT_CENTER = { lat: 23.8103, lng: 90.4125 }; // Dhaka default center

interface MapPolylineLike {
  setMap: (map: unknown) => void;
  getMap: () => unknown;
  setOptions: (opts: { strokeColor?: string; strokeOpacity?: number; strokeWeight?: number }) => void;
}

interface ComputedRouteLike {
  createPolylines: () => MapPolylineLike[];
  viewport?: unknown;
  distanceMeters?: number;
  durationMillis?: number;
}

interface RoutesLibLike {
  Route: {
    computeRoutes: (req: {
      origin: { lat: number; lng: number };
      destination: { lat: number; lng: number };
      travelMode: 'WALKING' | 'DRIVING';
      fields: string[];
    }) => Promise<{ routes?: ComputedRouteLike[] }>;
  };
}

interface PlacesLibLike {
  Place: {
    searchByText: (req: {
      textQuery: string;
      fields: string[];
      locationBias: { center: { lat: number; lng: number }; radius: number };
      maxResultCount: number;
    }) => Promise<{
      places: Array<{
        id: string;
        displayName?: string | null;
        formattedAddress?: string | null;
        location?: { lat: (() => number) | number; lng: (() => number) | number } | null;
        rating?: number | null;
      }>;
    }>;
  };
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT');
}

const MosqueRouteRenderer: React.FC<{
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  travelMode: 'WALKING' | 'DRIVING';
  onRouteSummary: (summary: { distanceKm: string; durationMin: number } | null) => void;
}> = ({ originLat, originLng, destLat, destLng, travelMode, onRouteSummary }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes') as unknown as RoutesLibLike | null;
  const polylinesRef = useRef<MapPolylineLike[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: Promise<{ routes?: ComputedRouteLike[] }>;
  } | null>(null);

  useEffect(() => {
    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }
    const requestKey = `${originLat},${originLng}->${destLat},${destLng}:${travelMode}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: Promise<{ routes?: ComputedRouteLike[] }>;
    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        const route = routes?.[0];
        if (!route) {
          onRouteSummary(null);
          return;
        }
        const created = route.createPolylines();
        created.forEach((polyline: MapPolylineLike) => {
          polyline.setOptions({
            strokeColor: '#0f5c4d',
            strokeOpacity: 0.9,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = created;
        if (route.viewport) {
          (map as unknown as { fitBounds: (b: unknown) => void }).fitBounds(route.viewport);
        }
        const distKm = route.distanceMeters ? (route.distanceMeters / 1000).toFixed(1) : '—';
        const durMin = route.durationMillis ? Math.max(1, Math.round(route.durationMillis / 60000)) : 0;
        onRouteSummary({ distanceKm: distKm, durationMin: durMin });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onRouteSummary(null);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, destLat, destLng, travelMode, onRouteSummary]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};

const MosqueSearchContent: React.FC<{
  center: { lat: number; lng: number };
  setCenter: (pos: { lat: number; lng: number }) => void;
}> = ({ center, setCenter }) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibLike | null;
  const [queryText, setQueryText] = useState('');
  const [mosques, setMosques] = useState<MosquePlace[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [routeTarget, setRouteTarget] = useState<MosquePlace | null>(null);
  const [travelMode, setTravelMode] = useState<'WALKING' | 'DRIVING'>('WALKING');
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: string; durationMin: number } | null>(null);
  const [searching, setSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runSearch = useCallback(
    async (searchTerm: string, biasCenter: { lat: number; lng: number }) => {
      if (!placesLib) return;
      setSearching(true);
      setErrorMsg(null);
      setRouteTarget(null);
      setRouteSummary(null);
      try {
        const text = searchTerm.trim() ? `${searchTerm.trim()} mosque` : 'mosque masjid';
        const { places } = await placesLib.Place.searchByText({
          textQuery: text,
          fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating'],
          locationBias: { center: biasCenter, radius: 5000 },
          maxResultCount: 10,
        });
        const mapped: MosquePlace[] = [];
        for (const p of places) {
          const loc = p.location;
          if (!loc) continue;
          const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
          const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          mapped.push({
            id: p.id,
            name: p.displayName || 'Masjid',
            address: p.formattedAddress || '',
            lat,
            lng,
            rating: p.rating ?? null,
          });
        }
        setMosques(mapped);
        if (mapped[0] && map) {
          map.panTo({ lat: mapped[0].lat, lng: mapped[0].lng });
          setSelectedId(mapped[0].id);
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setErrorMsg(err instanceof Error ? err.message : 'Unable to search nearby mosques right now.');
      } finally {
        setSearching(false);
      }
    },
    [map, placesLib]
  );

  // Initial load once placesLib is ready
  const didInitialRef = useRef(false);
  useEffect(() => {
    if (placesLib && !didInitialRef.current) {
      didInitialRef.current = true;
      void runSearch('', center);
    }
  }, [placesLib, center, runSearch]);

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Location detection is unavailable in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCenter(next);
        map?.panTo(next);
        void runSearch(queryText, next);
      },
      () => {
        setErrorMsg('Location permission declined. Search by city or neighborhood above.');
      },
      { timeout: 8000 }
    );
  };

  const selectedMosque = mosques.find((m) => m.id === selectedId) || null;

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(queryText, center);
        }}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search area or city (e.g. Dhanmondi, East London)..."
            className="min-h-[44px] w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent-primary)]"
          />
        </div>
        <button
          type="submit"
          disabled={searching || !placesLib}
          className="min-h-[44px] rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 whitespace-nowrap"
        >
          {searching ? 'Searching...' : 'Search'}
        </button>
        <button
          type="button"
          onClick={handleUseMyLocation}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-hairline)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] whitespace-nowrap"
        >
          <Compass className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <span>Near Me</span>
        </button>
      </form>

      {errorMsg && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          {errorMsg}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Map Container (explicit height required) */}
        <div className="lg:col-span-2 h-[360px] w-full overflow-hidden rounded-2xl border border-[var(--border-hairline)]">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={center}
            defaultZoom={14}
            gestureHandling="greedy"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            className="h-full w-full"
          >
            <AdvancedMarker position={center} title="Your Reference Point">
              <Pin background="#0f5c4d" borderColor="#ffffff" glyphColor="#ffffff" />
            </AdvancedMarker>

            {mosques.map((m) => (
              <AdvancedMarker
                key={m.id}
                position={{ lat: m.lat, lng: m.lng }}
                title={m.name}
                onClick={() => setSelectedId(m.id)}
              >
                <Pin background="#b45309" borderColor="#ffffff" glyphColor="#ffffff" />
              </AdvancedMarker>
            ))}

            {selectedMosque && (
              <InfoWindow
                position={{ lat: selectedMosque.lat, lng: selectedMosque.lng }}
                onCloseClick={() => setSelectedId(null)}
              >
                <div className="max-w-[220px] space-y-1 p-1 text-slate-900">
                  <p className="text-xs font-bold">{selectedMosque.name}</p>
                  {selectedMosque.address && (
                    <p className="text-[11px] text-slate-600">{selectedMosque.address}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => setRouteTarget(selectedMosque)}
                    className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-800 px-2.5 py-1 text-[11px] font-medium text-white"
                  >
                    <Navigation className="h-3 w-3" />
                    <span>Show Route</span>
                  </button>
                </div>
              </InfoWindow>
            )}

            {routeTarget && (
              <MosqueRouteRenderer
                originLat={center.lat}
                originLng={center.lng}
                destLat={routeTarget.lat}
                destLng={routeTarget.lng}
                travelMode={travelMode}
                onRouteSummary={setRouteSummary}
              />
            )}
          </GoogleMap>
        </div>

        {/* Results Sidebar */}
        <div className="flex max-h-[360px] flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
          {routeTarget && (
            <div className="mb-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)] truncate">
                  Route to {routeTarget.name}
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setTravelMode('WALKING')}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                      travelMode === 'WALKING'
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Walk
                  </button>
                  <button
                    type="button"
                    onClick={() => setTravelMode('DRIVING')}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                      travelMode === 'DRIVING'
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Drive
                  </button>
                </div>
              </div>
              {routeSummary && (
                <p className="mt-1.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                  {routeSummary.distanceKm} km · ~{routeSummary.durationMin} min
                </p>
              )}
            </div>
          )}

          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
            {mosques.length === 0 ? (
              <p className="p-3 text-xs text-[var(--text-muted)]">
                {searching ? 'Finding nearby mosques...' : 'No mosques found for this search yet.'}
              </p>
            ) : (
              mosques.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl border p-3 transition-colors ${
                    selectedId === m.id
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(m.id);
                      map?.panTo({ lat: m.lat, lng: m.lng });
                    }}
                    className="w-full text-left"
                  >
                    <p className="text-xs font-semibold text-[var(--text-primary)]">{m.name}</p>
                    {m.address && (
                      <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] line-clamp-2">
                        {m.address}
                      </p>
                    )}
                  </button>
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(m.id);
                        setRouteTarget(m);
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 text-[11px] font-medium text-white hover:bg-[var(--accent-primary-hover)]"
                    >
                      <Navigation className="h-3 w-3" aria-hidden="true" />
                      <span>Directions</span>
                    </button>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${m.name} ${m.address}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <span>Maps</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const MosqueFinderModal: React.FC = () => {
  const { mosqueModalOpen, setMosqueModalOpen } = useApp();
  const [center, setCenter] = useState(DEFAULT_CENTER);

  useEffect(() => {
    if (!mosqueModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMosqueModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mosqueModalOpen, setMosqueModalOpen]);

  if (!mosqueModalOpen) return null;

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mosque-finder-title"
    >
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div className="flex items-center gap-2.5">
            <MapPin className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
            <div>
              <h2 id="mosque-finder-title" className="text-lg font-bold text-[var(--text-primary)]">
                Nearby Mosques Finder
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Locate nearby mosques and get walking or driving directions via Google Maps.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMosqueModalOpen(false)}
            aria-label="Close nearby mosques finder"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!mapsApiKey ? (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]">
            Google Maps API key is not configured for this environment.
          </div>
        ) : (
          <APIProvider apiKey={mapsApiKey} libraries={['places', 'routes']}>
            <MosqueSearchContent center={center} setCenter={setCenter} />
          </APIProvider>
        )}
      </div>
    </div>
  );
};
