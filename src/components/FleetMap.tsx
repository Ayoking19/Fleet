import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { GeoPoint, Vehicle, VehicleStatus } from '../types.ts';

const STATUS_COLORS: Record<VehicleStatus, string> = {
  moving: '#168a4a',
  booked: '#d98200',
  free: '#2563c9',
};

export interface PinTarget {
  key: string;
  label: string;
  color: string;
  place: GeoPoint;
}

interface Props {
  vehicles: Vehicle[];
  selectedVehicleId: number | null;
  focusTrigger: number;
  historyPath: [number, number][] | null;
  historyTrigger: number;
  initialView?: [number, number, number];
  pickingLabel: string | null;
  bookingPins: PinTarget[];
  onMapViewChange: (view: [number, number, number]) => void;
  onSelectVehicle: (id: number) => void;
  onMapPick: (lat: number, lng: number) => void;
  onPinDrag: (key: string, lat: number, lng: number) => void;
  onCancelPicking: () => void;
}

export const FleetMap: React.FC<Props> = ({
  vehicles,
  selectedVehicleId,
  focusTrigger,
  historyPath,
  historyTrigger,
  initialView,
  pickingLabel,
  bookingPins,
  onMapViewChange,
  onSelectVehicle,
  onMapPick,
  onPinDrag,
  onCancelPicking,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const vehicleLayerRef = useRef<L.LayerGroup | null>(null);
  const pinLayerRef = useRef<L.LayerGroup | null>(null);
  const historyLayerRef = useRef<L.Polyline | null>(null);
  const callbacksRef = useRef({ onMapViewChange, onSelectVehicle, onMapPick, onPinDrag });
  const pickingRef = useRef<string | null>(pickingLabel);

  callbacksRef.current = { onMapViewChange, onSelectVehicle, onMapPick, onPinDrag };
  pickingRef.current = pickingLabel;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const view = initialView || [6.5244, 3.3792, 11];
    const map = L.map(containerRef.current, { zoomControl: true }).setView([view[0], view[1]], view[2]);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    vehicleLayerRef.current = L.layerGroup().addTo(map);
    pinLayerRef.current = L.layerGroup().addTo(map);

    map.on('moveend', () => {
      const c = map.getCenter();
      callbacksRef.current.onMapViewChange([c.lat, c.lng, map.getZoom()]);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!pickingRef.current) return;
      callbacksRef.current.onMapPick(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;
    setTimeout(() => map.invalidateSize(), 100);

    const ro = new ResizeObserver(() => {
      if (mapRef.current) mapRef.current.invalidateSize();
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Draw vehicles & active route polyline
  useEffect(() => {
    const layer = vehicleLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const v of vehicles) {
      if (!v.location) continue;
      const dot = L.divIcon({
        className: '',
        html: `<div class="ft-pin" style="background:${STATUS_COLORS[v.status]}"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      const marker = L.marker([v.location.lat, v.location.lng], { icon: dot })
        .bindTooltip(v.plate, {
          permanent: true,
          direction: 'top',
          offset: [0, -10],
          className: 'ft-label-tooltip',
        })
        .on('click', () => callbacksRef.current.onSelectVehicle(v.id))
        .addTo(layer);
      marker.getElement()?.setAttribute('title', `${v.plate} ${v.name}`);

      if (v.trip && v.trip.line && v.trip.line.length > 1 && selectedVehicleId === v.id) {
        L.polyline(v.trip.line, { color: '#f57c1f', weight: 5, opacity: 0.9 }).addTo(layer);
        L.circleMarker([v.trip.origin.lat, v.trip.origin.lng], {
          radius: 7,
          color: '#0f2238',
          fillColor: '#ffffff',
          fillOpacity: 1,
          weight: 3,
        })
          .bindTooltip('Pickup', { direction: 'top' })
          .addTo(layer);
        v.trip.stops.forEach((s, i) => {
          L.circleMarker([s.lat, s.lng], {
            radius: 7,
            color: '#f57c1f',
            fillColor: '#ffffff',
            fillOpacity: 1,
            weight: 3,
          })
            .bindTooltip(`Destination ${i + 1}`, { direction: 'top' })
            .addTo(layer);
        });
      }
    }
  }, [vehicles, selectedVehicleId]);

  // Pan to selected vehicle on explicit click
  useEffect(() => {
    if (!focusTrigger || !selectedVehicleId || !mapRef.current) return;
    const v = vehicles.find((x) => x.id === selectedVehicleId);
    if (!v?.location) return;
    mapRef.current.setView([v.location.lat, v.location.lng], 14, { animate: true });
    containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [focusTrigger]);

  // Draw draggable booking pins
  useEffect(() => {
    const layer = pinLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const p of bookingPins) {
      const icon = L.divIcon({
        className: '',
        html: `<div class="ft-pin" style="background:${p.color}; cursor:grab"></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      const marker = L.marker([p.place.lat, p.place.lng], {
        draggable: true,
        icon,
        zIndexOffset: 1000,
      }).addTo(layer);
      marker.bindTooltip(`${p.label} (drag to adjust)`, { direction: 'top', offset: [0, -10] });
      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        callbacksRef.current.onPinDrag(p.key, ll.lat, ll.lng);
      });
    }
  }, [bookingPins]);

  // Draw trip history polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (historyLayerRef.current) {
      historyLayerRef.current.remove();
      historyLayerRef.current = null;
    }
    if (historyPath && historyPath.length > 0) {
      const line = L.polyline(historyPath, { color: '#6d28d9', weight: 5, opacity: 0.9 }).addTo(map);
      historyLayerRef.current = line;
      if (historyPath.length > 1) {
        map.fitBounds(line.getBounds(), { padding: [32, 32] });
      } else {
        map.setView(historyPath[0], 15, { animate: true });
      }
      containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [historyPath, historyTrigger]);

  return (
    <div className="relative h-[250px] sm:h-[320px] lg:h-full lg:flex-1 w-full shrink-0 bg-slate-200">
      <div
        ref={containerRef}
        className={`h-full w-full ${pickingLabel ? 'cursor-crosshair' : ''}`}
      />
      {pickingLabel && (
        <div className="no-print absolute top-3 left-1/2 z-[500] flex max-w-[calc(100%-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-xl border border-[#0f2238] bg-[#0f2238] px-3 sm:px-4 py-2 text-center text-xs font-semibold text-white shadow-lg">
          <span>Tap the map to pin: {pickingLabel}</span>
          <button
            type="button"
            onClick={onCancelPicking}
            className="rounded bg-white/15 px-2 py-0.5 text-[11px] hover:bg-white/25 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
};
