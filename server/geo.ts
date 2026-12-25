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
const suggestCache = new Map<string, GeoPoint[]>();
const NIGERIA_BBOX = '2.668,4.273,14.678,13.892';

interface QueueJob {
  url: string;
  resolve: (value: any) => void;
  reject: (err: unknown) => void;
}
const urgent: QueueJob[] = [];
const background: QueueJob[] = [];
let busy = false;
let lastNominatimAt = 0;

async function pump() {
  if (busy) return;
  busy = true;
  while (urgent.length || background.length) {
    const job = urgent.shift() || background.shift();
    if (!job) break;
    const elapsed = Date.now() - lastNominatimAt;
    if (elapsed < 1100) {
      await new Promise((r) => setTimeout(r, 1100 - elapsed));
    }
    try {
      lastNominatimAt = Date.now();
      job.resolve(await getJson(job.url));
    } catch (e) {
      lastNominatimAt = Date.now();
      job.reject(e);
    }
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
  const cc = (process.env.COUNTRY_CODE || 'ng').toLowerCase();
  const data = await queued(
    `https://nominatim.openstreetmap.org/search?format=json&limit=8&countrycodes=${encodeURIComponent(cc)}&q=${encodeURIComponent(q)}`,
  );
  if (!Array.isArray(data)) return [];
  return data
    .map((p: any) => ({ name: String(p.display_name || '').trim(), lat: Number(p.lat), lng: Number(p.lon) }))
    .filter((p) => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

async function photon(q: string): Promise<GeoPoint[]> {
  const cc = (process.env.COUNTRY_CODE || 'ng').toUpperCase();
  const bboxParam = cc === 'NG' ? `&bbox=${NIGERIA_BBOX}` : '';
  const data = await getJson(
    `https://photon.komoot.io/api/?limit=20&lat=6.52&lon=3.38${bboxParam}&q=${encodeURIComponent(q)}`,
  );
  return (data.features || [])
    .filter((f: any) => {
      if (!cc) return true;
      const fcc = String(f.properties?.countrycode || '').toUpperCase();
      if (fcc) return fcc === cc;
      return cc === 'NG' && String(f.properties?.country || '').toLowerCase() === 'nigeria';
    })
    .map((f: any) => {
      const p = f.properties || {};
      const name = [...new Set([p.name, p.street, p.district, p.city, p.county, p.state].filter(Boolean))].join(', ');
      return { name, lat: Number(f.geometry?.coordinates?.[1]), lng: Number(f.geometry?.coordinates?.[0]) };
    })
    .filter((p: GeoPoint) => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'near',
  'opposite',
  'beside',
  'behind',
  'off',
  'after',
  'before',
  'around',
  'street',
  'road',
  'avenue',
  'close',
  'lane',
  'drive',
  'estate',
  'area',
  'nigeria',
]);

const wordsOf = (q: string) =>
  [...new Set(
    q
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w)),
  )];

function merge(into: GeoPoint[], more: GeoPoint[]) {
  for (const p of more) {
    const parts = p.name.toLowerCase().split(',').map((s) => s.trim());
    const first = parts[0] || '';
    const second = parts[1] || '';
    const isDup = into.some((x) => {
      const xp = x.name.toLowerCase().split(',').map((s) => s.trim());
      const dist = haversineKm(x, p);
      if (xp[0] === first && dist < 0.08) return true;
      if (xp[0] === first && second && xp[1] === second && dist < 0.6) return true;
      return false;
    });
    if (!isDup) into.push(p);
  }
}

function rank(list: GeoPoint[], q: string) {
  const cleanQ = q.toLowerCase().trim();
  const words = wordsOf(q);
  const score = (p: GeoPoint) => {
    const lower = p.name.toLowerCase();
    let s = lower.includes(cleanQ) ? 10 : 0;
    for (const w of words) {
      if (lower.includes(w)) {
        s += 3;
      } else if (w.length >= 5 && lower.includes(w.slice(0, 5))) {
        s += 1;
      }
    }
    return s;
  };
  return [...list].sort((a, b) => score(b) - score(a));
}

export async function suggest(q: string): Promise<GeoPoint[]> {
  const clean = q.trim();
  const key = clean.toLowerCase();
  if (suggestCache.has(key)) return suggestCache.get(key)!;

  const combined: GeoPoint[] = [];
  merge(combined, await photon(clean).catch(() => []));

  const words = wordsOf(clean);
  if (combined.length < 3 && words.length > 1) {
    const terms = [...words].sort((a, b) => b.length - a.length).slice(0, 3);
    const extras = (await Promise.all(terms.map((w) => photon(w).catch(() => [])))).map((arr) =>
      rank(arr, clean),
    );
    const maxLen = Math.max(0, ...extras.map((arr) => arr.length));
    for (let i = 0; i < maxLen && combined.length < 6; i++) {
      for (const arr of extras) {
        if (arr[i] && combined.length < 6) merge(combined, [arr[i]]);
      }
    }
  }

  const out = (words.length > 1 && combined.length > 1 ? combined : rank(combined, clean)).slice(0, 6);
  if (out.length) {
    if (suggestCache.size > 500) suggestCache.clear();
    suggestCache.set(key, out);
  }
  return out;
}

export async function search(q: string): Promise<GeoPoint[]> {
  const clean = q.trim();
  const key = clean.toLowerCase();
  if (cache.has(key)) return cache.get(key)!;
  let problem: Error | null = null;
  let successes = 0;
  const safe = (promise: Promise<GeoPoint[]>) =>
    promise
      .then((rows) => {
        successes += 1;
        return rows;
      })
      .catch((e: Error) => {
        problem = e;
        console.error('Place search:', e.message);
        return [] as GeoPoint[];
      });

  // Always show Nominatim results first, then Photon results without duplicates
  const [main, extra] = await Promise.all([safe(nominatim(clean)), safe(photon(clean))]);
  const results: GeoPoint[] = [];
  merge(results, main);

  const similar: GeoPoint[] = [];
  merge(similar, extra);

  const words = wordsOf(clean);
  if (results.length + similar.length < 5 && words.length > 1) {
    const longest = [...words].sort((a, b) => b.length - a.length).slice(0, 3);
    const photonExtras = (await Promise.all(longest.map((w) => safe(photon(w))))).map((arr) =>
      rank(arr, clean),
    );
    // Keep top matches from each remembered word before filling the rest
    const maxLen = Math.max(0, ...photonExtras.map((arr) => arr.length));
    for (let i = 0; i < maxLen; i++) {
      for (const arr of photonExtras) {
        if (arr[i]) merge(similar, [arr[i]]);
      }
    }

    // If still very few results, check individual words on Nominatim sequentially (1 req/sec queue)
    if (results.length + similar.length < 3) {
      for (const w of longest.slice(0, 2)) {
        const nomMore = await safe(nominatim(w));
        merge(results, nomMore);
      }
    }
  }

  merge(results, similar);

  if (!results.length && successes === 0 && problem) {
    throw Object.assign(
      new Error('Place search could not connect right now. Try again, or drop a pin on the map.'),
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
