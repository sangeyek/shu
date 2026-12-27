export interface WorldCountryPath {
  id: string;
  name: string;
  d: string;
}

const WORLD_WIDTH = 1000;
const WORLD_HEIGHT = 500;
const LAT_MAX = 84;
const LAT_MIN = -58;

export function projectWorldLatLon(lat: number, lon: number): { x: number; y: number } {
  const clampedLon = Math.max(-180, Math.min(180, lon));
  const clampedLat = Math.max(LAT_MIN, Math.min(LAT_MAX, lat));
  const x = ((clampedLon + 180) / 360) * WORLD_WIDTH;
  const y = ((LAT_MAX - clampedLat) / (LAT_MAX - LAT_MIN)) * WORLD_HEIGHT;
  return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
}

function ringToSvgPath(ring: number[][]): string {
  if (!Array.isArray(ring) || ring.length < 3) return '';
  let d = '';
  let prevLon: number | null = null;

  for (let i = 0; i < ring.length; i++) {
    const coord = ring[i];
    if (!Array.isArray(coord) || coord.length < 2) continue;
    const lon = Number(coord[0]);
    const lat = Number(coord[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;

    const { x, y } = projectWorldLatLon(lat, lon);
    // Break antimeridian wraparound segments (e.g. Chukotka / Fiji crossing ±180°)
    const cmd = i === 0 || (prevLon !== null && Math.abs(lon - prevLon) > 180) ? 'M' : 'L';
    d += `${cmd}${x},${y}`;
    prevLon = lon;
  }

  return d ? `${d}Z` : '';
}

export function geojsonToWorldPaths(geojson: any): WorldCountryPath[] {
  if (!geojson || !Array.isArray(geojson.features)) return [];
  const paths: WorldCountryPath[] = [];

  for (let idx = 0; idx < geojson.features.length; idx++) {
    const feat = geojson.features[idx];
    const name = String(feat?.properties?.name || feat?.id || `Country_${idx}`);
    if (name === 'Antarctica') continue;

    const geom = feat?.geometry;
    if (!geom || !Array.isArray(geom.coordinates)) continue;

    let d = '';
    if (geom.type === 'Polygon') {
      for (const ring of geom.coordinates) {
        d += ringToSvgPath(ring);
      }
    } else if (geom.type === 'MultiPolygon') {
      for (const polygon of geom.coordinates) {
        if (!Array.isArray(polygon)) continue;
        for (const ring of polygon) {
          d += ringToSvgPath(ring);
        }
      }
    }

    if (d) {
      paths.push({
        id: String(feat?.id || `${name}_${idx}`),
        name,
        d,
      });
    }
  }

  return paths;
}

const COUNTRY_ALIAS_MAP: Record<string, string> = {
  中国: 'China',
  china: 'China',
  cn: 'China',
  香港: 'China',
  'hong kong': 'China',
  台湾: 'China',
  taiwan: 'China',
  澳门: 'China',
  macao: 'China',
  macau: 'China',
  美国: 'United States of America',
  'united states': 'United States of America',
  'united states of america': 'United States of America',
  usa: 'United States of America',
  us: 'United States of America',
  英国: 'United Kingdom',
  'united kingdom': 'United Kingdom',
  uk: 'United Kingdom',
  日本: 'Japan',
  japan: 'Japan',
  韩国: 'South Korea',
  'south korea': 'South Korea',
  'korea, republic of': 'South Korea',
  新加坡: 'Singapore',
  singapore: 'Singapore',
  德国: 'Germany',
  germany: 'Germany',
  法国: 'France',
  france: 'France',
  加拿大: 'Canada',
  canada: 'Canada',
  澳大利亚: 'Australia',
  australia: 'Australia',
  俄罗斯: 'Russia',
  russia: 'Russia',
  'russian federation': 'Russia',
  印度: 'India',
  india: 'India',
  泰国: 'Thailand',
  thailand: 'Thailand',
  马来西亚: 'Malaysia',
  malaysia: 'Malaysia',
  越南: 'Vietnam',
  vietnam: 'Vietnam',
  荷兰: 'Netherlands',
  netherlands: 'Netherlands',
  意大利: 'Italy',
  italy: 'Italy',
  西班牙: 'Spain',
  spain: 'Spain',
  巴西: 'Brazil',
  brazil: 'Brazil',
};

export function normalizeCountryName(name: string): string {
  const cleaned = String(name || '').trim();
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  return COUNTRY_ALIAS_MAP[lower] || COUNTRY_ALIAS_MAP[cleaned] || cleaned;
}
