import type { GeoPoint } from './types.ts';

const UA = process.env.MAP_USER_AGENT || 'FleetTrackLogistics/1.0 (company vehicle tracker)';

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`Map service returned ${res.status}`);
  return res.json();
}

export interface RouteResult {
  km: number;
  min: number;
  nextKm: number;
  line: [number, number][];
  estimated: boolean;
}

export async function route(...points: { lat: number; lng: number }[]): Promise<RouteResult> {
  try {
    const base = process.env.OSRM_URL || 'https://router.project-osrm.org';
    const path = points.map((p) => `${p.lng},${p.lat}`).join(';');
    const data = await getJson(`${base}/route/v1/driving/${path}?overview=full&geometries=geojson`);
    const r = data.routes[0];
    return {
      km: r.distance / 1000,
      min: r.duration / 60,
      nextKm: (r.legs?.[0]?.distance ?? r.distance) / 1000,
      line: r.geometry.coordinates.map(([lng, lat]: [number, number]) => [lat, lng]),
      estimated: false,
    };
  } catch {
    const legs = points.slice(1).map((p, i) => haversineKm(points[i], p) * 1.3);
    const km = legs.reduce((a, b) => a + b, 0);
    return {
      km,
      min: (km / 35) * 60,
      nextKm: legs[0] ?? 0,
      line: points.map((p) => [p.lat, p.lng]),
      estimated: true,
    };
  }
}

const cache = new Map<string, GeoPoint[]>();
interface QueueJob {
  url: string;
  resolve: (value: any) => void;
  reject: (err: unknown) => void;
}
const urgent: QueueJob[] = [];
const background: QueueJob[] = [];
let busy = false;

async function pump() {
  if (busy) return;
  busy = true;
  while (urgent.length || background.length) {
    const job = urgent.shift() || background.shift();
    if (!job) break;
    try {
      job.resolve(await getJson(job.url));
    } catch (e) {
      job.reject(e);
    }
    await new Promise((r) => setTimeout(r, 1100));
  }
  busy = false;
}

function queued(url: string, list: QueueJob[] = urgent): Promise<any> {
  return new Promise((resolve, reject) => {
    list.push({ url, resolve, reject });
    pump();
  });
}

async function nominatim(q: string): Promise<GeoPoint[]> {
  const cc = process.env.COUNTRY_CODE || 'ng';
  const data = await queued(
    `https://nominatim.openstreetmap.org/search?format=json&limit=8&countrycodes=${cc}&q=${encodeURIComponent(q)}`,
  );
  return data.map((p: any) => ({ name: p.display_name, lat: Number(p.lat), lng: Number(p.lon) }));
}

async function photon(q: string): Promise<GeoPoint[]> {
  const cc = (process.env.COUNTRY_CODE || 'ng').toUpperCase();
  const data = await getJson(
    `https://photon.komoot.io/api/?limit=20&lat=6.52&lon=3.38&q=${encodeURIComponent(q)}`,
  );
  return (data.features || [])
    .filter((f: any) => !cc || f.properties?.countrycode === cc)
    .map((f: any) => {
      const p = f.properties || {};
      const name = [...new Set([p.name, p.street, p.district, p.city, p.county, p.state].filter(Boolean))].join(', ');
      return { name, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
    });
}

const wordsOf = (q: string) =>
  q
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !['the', 'and', 'near', 'opposite', 'beside', 'behind'].includes(w));

function merge(into: GeoPoint[], more: GeoPoint[]) {
  for (const p of more) {
    const first = p.name.split(',')[0].toLowerCase();
    if (!into.some((x) => x.name.split(',')[0].toLowerCase() === first && haversineKm(x, p) < 0.05)) {
      into.push(p);
    }
  }
}

function rank(list: GeoPoint[], q: string) {
  const words = wordsOf(q);
  const score = (p: GeoPoint) => words.filter((w) => p.name.toLowerCase().includes(w)).length;
  return list.sort((a, b) => score(b) - score(a));
}

export async function suggest(q: string): Promise<GeoPoint[]> {
  return rank(await photon(q), q).slice(0, 6);
}

export async function search(q: string): Promise<GeoPoint[]> {
  const key = q.toLowerCase();
  if (cache.has(key)) return cache.get(key)!;
  let problem: Error | null = null;
  const safe = (promise: Promise<GeoPoint[]>) =>
    promise.catch((e: Error) => {
      problem = e;
      console.error('Place search:', e.message);
      return [] as GeoPoint[];
    });

  const [main, extra] = await Promise.all([safe(nominatim(q)), safe(photon(q))]);
  const results: GeoPoint[] = [...main];
  const similar: GeoPoint[] = [];
  merge(similar, extra);

  const words = wordsOf(q);
  if (results.length + similar.length < 5 && words.length > 1) {
    const longest = [...words].sort((a, b) => b.length - a.length).slice(0, 3);
    for (const more of await Promise.all(longest.map((w) => safe(photon(w))))) {
      merge(similar, more);
    }
  }
  merge(results, rank(similar, q));

  if (!results.length && problem) {
    throw Object.assign(
      new Error(`Place search could not connect (${(problem as Error).message}). Try again, or drop a pin.`),
      { status: 502 },
    );
  }
  const out = results.slice(0, 12);
  if (out.length && !problem) {
    if (cache.size > 500) cache.clear();
    cache.set(key, out);
  }
  return out;
}

const places = new Map<string, string | null>();

export function lookup(lat: number, lng: number): { name: string | null; done: Promise<string | null> } {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  if (places.has(key)) return { name: places.get(key) ?? null, done: Promise.resolve(places.get(key) ?? null) };
  if (places.size > 3000) places.clear();
  places.set(key, null);
  if (background.length >= 30) {
    places.delete(key);
    return { name: null, done: Promise.resolve(null) };
  }
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}`;
  const done = queued(url, background)
    .then((d: any) => {
      const a = d.address || {};
      const parts = [
        [a.house_number, a.road].filter(Boolean).join(' '),
        a.neighbourhood || a.suburb || a.village || a.hamlet,
        a.county || a.city_district || a.city || a.town,
        a.state,
      ].filter(Boolean);
      const name = [...new Set(parts)].join(', ') || d.display_name || null;
      places.set(key, name);
      return name;
    })
    .catch(() => {
      places.delete(key);
      return null;
    });
  return { name: null, done };
}
