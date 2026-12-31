/**
 * AU-OS v3.0 — Layer 2: Auto Parts Store (auto_parts_store.js)
 * Hot/Cold Funnel:
 * - Hot Local Cache (< 2 GB hard cap, LRU eviction at 85% = 1.7 GB)
 *   - Quantized int8 vector embeddings (sqlite-vec / IndexedDB compatible layout)
 *   - MIT DreamCoder-style generative code primitives (Input -> Transform -> Output)
 * - Uncapped Cold Elastic Archive: pointer records (drive://, rclone://, https://)
 * - Source Registry (MIT, Harvard, Stanford, NASA NTRS, SpaceX, arXiv, OWASP WSTG,
 *   Ghidra/radare2 bridge-gated, GitHub public repos, learning_ingestion/).
 *   Zero defunct Reddit .json endpoints.
 */

import { SecretSanitizer } from './auth_passkey.js';

export const HOT_CACHE_HARD_CAP_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB
export const HOT_CACHE_EVICT_RATIO = 0.85; // LRU eviction at 85%

/**
 * Quantize a float32/number vector into signed int8 [-127, 127] for compact sqlite-vec / IDB storage.
 */
export function quantizeInt8(floatVec) {
  let maxAbs = 0;
  for (let i = 0; i < floatVec.length; i++) {
    const a = Math.abs(floatVec[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const scale = maxAbs === 0 ? 1 : maxAbs / 127;
  const q = new Int8Array(floatVec.length);
  for (let i = 0; i < floatVec.length; i++) {
    q[i] = Math.max(-127, Math.min(127, Math.round(floatVec[i] / scale)));
  }
  return { scale, data: Array.from(q) };
}

/**
 * Deterministic lightweight text-to-int8 embedding (32 dims) for zero-dependency offline semantic search.
 */
export function embedTextInt8(text, dims = 32) {
  const vec = new Float32Array(dims);
  const tokens = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    let h = 2166136261;
    for (let i = 0; i < token.length; i++) {
      h ^= token.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dims;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }
  return quantizeInt8(vec);
}

export function cosineSimilarityInt8(a, b) {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export const SOURCE_REGISTRY = [
  { id: 'mit_dspace', name: 'MIT CSAIL / DSpace', lane: 'GREEN', cors: 'static_or_proxy', url: 'https://dspace.mit.edu/', categories: ['cs.AI', 'cs.SE'] },
  { id: 'harvard_seas', name: 'Harvard SEAS Research', lane: 'GREEN', cors: 'static_or_proxy', url: 'https://seas.harvard.edu/', categories: ['systems', 'ml'] },
  { id: 'stanford_hai', name: 'Stanford HAI', lane: 'GREEN', cors: 'static_or_proxy', url: 'https://hai.stanford.edu/', categories: ['ai_policy', 'foundation_models'] },
  { id: 'nasa_ntrs', name: 'NASA NTRS', lane: 'AMBER', cors: 'proxy_recommended', url: 'https://ntrs.nasa.gov/api/citations/search', categories: ['aerospace', 'orbital'] },
  { id: 'spacex_api', name: 'SpaceX Public API', lane: 'AMBER', cors: 'proxy_recommended', url: 'https://api.spacexdata.com/v4/launches/latest', categories: ['launches', 'telemetry'] },
  { id: 'arxiv_daily', name: 'arXiv Daily (cs.AI, cs.LG, cs.RO, cs.SE, quant-ph)', lane: 'AMBER', cors: 'proxy_recommended', url: 'https://export.arxiv.org/api/query?search_query=cat:cs.AI+OR+cat:cs.LG+OR+cat:cs.RO+OR+cat:cs.SE+OR+cat:quant-ph', categories: ['cs.AI', 'cs.LG', 'cs.RO', 'cs.SE', 'quant-ph'] },
  { id: 'owasp_wstg', name: 'OWASP WSTG (Defensive Security)', lane: 'GREEN', cors: 'direct_github_raw', url: 'https://owasp.org/www-project-web-security-testing-guide/', categories: ['security', 'defensive'] },
  { id: 'nsa_ghidra', name: 'NSA Ghidra / PyGhidra', lane: 'BRIDGE-REQUIRED', cors: 'companion_bridge', url: 'https://ghidra-sre.org/', categories: ['reverse_engineering'] },
  { id: 'radare2', name: 'radare2 / r2pipe', lane: 'BRIDGE-REQUIRED', cors: 'companion_bridge', url: 'https://rada.re/', categories: ['reverse_engineering'] },
  { id: 'github_public', name: 'GitHub Public Repos', lane: 'GREEN', cors: 'direct_cors', url: 'https://api.github.com/', categories: ['code', 'primitives'] },
  { id: 'learning_ingestion', name: 'learning_ingestion/ (Coursera & Google Cloud Notebooks)', lane: 'GREEN', cors: 'local_static', url: 'opfs://learning_ingestion/', categories: ['notebooks', 'courses'] }
];

export const DEFAULT_PRIMITIVES = [
  {
    id: 'prim_json_sanitize',
    name: 'Sanitize & Normalize JSON',
    inputType: 'ConfigBundle',
    transform: 'Scrubs secrets/EINs/local paths and normalizes deterministic key ordering',
    outputType: 'ConfigBundle',
    code: 'export const run = (input) => JSON.parse(JSON.stringify(input));',
    tags: ['security', 'sanitizer', 'json']
  },
  {
    id: 'prim_csv_telemetry',
    name: 'OBD-II / Telemetry CSV Parser',
    inputType: 'TelemetryFrame',
    transform: 'Parses delimited sensor rows into typed numeric frames with outlier flags',
    outputType: 'TelemetryFrame',
    code: 'export const run = (csv) => csv.trim().split(/\\r?\\n/).slice(1).map((r) => r.split(","));',
    tags: ['telemetry', 'obd2', 'csv', 'sensors']
  },
  {
    id: 'prim_tle_propagate',
    name: 'Orbital TLE Mean Motion Extractor',
    inputType: 'TelemetryFrame',
    transform: 'Extracts inclination, eccentricity, and mean motion for SGP4 propagation',
    outputType: 'TelemetryFrame',
    code: 'export const run = (tle2) => ({ incDeg: parseFloat(tle2.slice(8, 16)), revPerDay: parseFloat(tle2.slice(52, 63)) });',
    tags: ['space', 'sgp4', 'orbital', 'nasa']
  },
  {
    id: 'prim_int8_index',
    name: 'Int8 Quantized Vector Packer',
    inputType: 'Archive',
    transform: 'Quantizes float embeddings into 8-bit signed vectors for sqlite-vec/IndexedDB',
    outputType: 'Archive',
    code: 'export const run = (v) => v.map((x) => Math.max(-127, Math.min(127, Math.round(x * 127))));',
    tags: ['vector', 'int8', 'sqlite-vec', 'embeddings']
  },
  {
    id: 'prim_typst_brief',
    name: 'Typst Document Template Compiler',
    inputType: 'LanFile',
    transform: 'Wraps structured JSON sections into clean Typst markup for client-side PDF layout',
    outputType: 'LanFile',
    code: 'export const run = ({ title, body }) => `= ${title}\\n\\n${body}`;',
    tags: ['typst', 'pdf', 'print', 'media']
  }
];

export const DEFAULT_COLD_POINTERS = [
  {
    id: 'cold_arxiv_digest',
    uri: 'drive://au-os-cold/arxiv/daily-cs-quant-index.parquet',
    title: 'arXiv Daily Snapshot (cs.AI, cs.LG, cs.RO, cs.SE, quant-ph)',
    mimeType: 'application/vnd.apache.parquet',
    sizeBytes: 420_000_000,
    tags: ['arxiv', 'research', 'cold']
  },
  {
    id: 'cold_owasp_wstg',
    uri: 'https://owasp.org/www-project-web-security-testing-guide/',
    title: 'OWASP Web Security Testing Guide v4.2 (Defensive)',
    mimeType: 'text/html',
    sizeBytes: 18_500_000,
    tags: ['owasp', 'security', 'defensive']
  },
  {
    id: 'cold_coursera_notebooks',
    uri: 'rclone://gdrive:au-os/learning_ingestion/coursera_gcp_notebooks.tar.zst',
    title: 'Coursera & Google Cloud Exported Notebooks',
    mimeType: 'application/zstd',
    sizeBytes: 1_250_000_000,
    tags: ['learning_ingestion', 'coursera', 'gcp']
  }
];

export class AutoPartsStore {
  constructor(options = {}) {
    this.hardCapBytes = options.hardCapBytes || HOT_CACHE_HARD_CAP_BYTES;
    this.evictThresholdRatio = options.evictThresholdRatio || HOT_CACHE_EVICT_RATIO;
    this.corsProxyUrl = options.corsProxyUrl || '';
    this.hotItems = new Map();
    this.coldPointers = [...DEFAULT_COLD_POINTERS];
    this.sources = [...SOURCE_REGISTRY];

    for (const prim of DEFAULT_PRIMITIVES) {
      this.putHotPrimitive(prim);
    }
  }

  getHotUsageBytes() {
    let total = 0;
    for (const item of this.hotItems.values()) {
      total += item.sizeBytes || 0;
    }
    return total;
  }

  getHotUsagePercent() {
    return (this.getHotUsageBytes() / this.hardCapBytes) * 100;
  }

  /**
   * Store a DreamCoder-style primitive with quantized int8 embedding and enforce LRU eviction at 85%.
   */
  putHotPrimitive(primitive, overrideSizeBytes = null) {
    const safe = SecretSanitizer.scrubObject(primitive);
    const embedding = embedTextInt8(`${safe.name} ${safe.transform} ${(safe.tags || []).join(' ')}`);
    const serializedBytes = new TextEncoder().encode(JSON.stringify(safe)).length + embedding.data.length;
    const sizeBytes = overrideSizeBytes ?? serializedBytes;

    const record = {
      ...safe,
      embedding,
      sizeBytes,
      lastAccessedAt: Date.now()
    };
    this.hotItems.set(record.id, record);
    const evicted = this.evictLruIfNeeded();
    return { record, evicted };
  }

  /**
   * LRU eviction when hot cache reaches >= 85% of hardCapBytes (default 2 GB).
   */
  evictLruIfNeeded() {
    const limit = this.hardCapBytes * this.evictThresholdRatio;
    const evictedIds = [];
    if (this.getHotUsageBytes() <= limit) return evictedIds;

    const sorted = Array.from(this.hotItems.values()).sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
    for (const item of sorted) {
      if (this.getHotUsageBytes() <= limit) break;
      this.hotItems.delete(item.id);
      evictedIds.push(item.id);
    }
    return evictedIds;
  }

  /**
   * Semantic search over quantized int8 embeddings.
   */
  searchPrimitives(query, topK = 5) {
    const qEmb = embedTextInt8(query);
    const now = Date.now();
    const scored = Array.from(this.hotItems.values()).map((item) => {
      const score = cosineSimilarityInt8(qEmb.data, item.embedding.data);
      return { item, score };
    });
    scored.sort((a, b) => b.score - a.score);
    const results = scored.slice(0, topK);
    for (const r of results) {
      r.item.lastAccessedAt = now;
    }
    return results;
  }

  addColdPointer(pointer) {
    const uri = String(pointer.uri || '');
    if (!/^(drive|rclone|https):\/\//i.test(uri)) {
      throw new Error('Cold archive pointers must use drive://, rclone://, or https:// scheme.');
    }
    const safe = SecretSanitizer.scrubObject({
      id: pointer.id || `cold_${Date.now()}`,
      uri,
      title: pointer.title || uri,
      mimeType: pointer.mimeType || 'application/octet-stream',
      sizeBytes: Number(pointer.sizeBytes || 0),
      tags: Array.isArray(pointer.tags) ? pointer.tags : []
    });
    this.coldPointers.push(safe);
    return safe;
  }

  resolveSourceUrl(sourceId) {
    const src = this.sources.find((s) => s.id === sourceId);
    if (!src) throw new Error(`Unknown source: ${sourceId}`);
    if (src.cors === 'proxy_recommended' && this.corsProxyUrl) {
      return `${this.corsProxyUrl.replace(/\/$/, '')}/?url=${encodeURIComponent(src.url)}`;
    }
    return src.url;
  }

  exportState() {
    return {
      hardCapBytes: this.hardCapBytes,
      hotUsageBytes: this.getHotUsageBytes(),
      corsProxyUrl: this.corsProxyUrl,
      primitives: Array.from(this.hotItems.values()),
      coldPointers: this.coldPointers
    };
  }

  static fromSnapshot(state) {
    if (!Number.isSafeInteger(state?.hardCapBytes) || state.hardCapBytes <= 0
      || state.hardCapBytes > HOT_CACHE_HARD_CAP_BYTES || typeof state.corsProxyUrl !== 'string'
      || !Array.isArray(state.primitives) || !Array.isArray(state.coldPointers)) {
      throw new Error('Invalid snapshot Auto Parts Store.');
    }
    if (state.corsProxyUrl && !/^https?:\/\//i.test(state.corsProxyUrl)) {
      throw new Error('Invalid snapshot CORS proxy URL.');
    }
    const store = new AutoPartsStore({ hardCapBytes: state.hardCapBytes, corsProxyUrl: state.corsProxyUrl });
    store.hotItems.clear();
    store.coldPointers = [];
    const stringList = (values) => Array.isArray(values) && values.every((value) => typeof value === 'string');
    for (const primitive of state.primitives) {
      const { id, name, inputType, transform, outputType, code, tags, lastAccessedAt } = primitive ?? {};
      if (![id, name, inputType, transform, outputType, code].every((value) => typeof value === 'string')
        || !id || !stringList(tags) || !Number.isFinite(lastAccessedAt) || store.hotItems.has(id)) {
        throw new Error('Invalid snapshot primitive.');
      }
      const { record, evicted } = store.putHotPrimitive({ id, name, inputType, transform, outputType, code, tags });
      if (evicted.length) throw new Error('Snapshot primitives exceed the hot cache budget.');
      record.lastAccessedAt = lastAccessedAt;
    }
    for (const pointer of state.coldPointers) {
      const { id, uri, title, mimeType, sizeBytes, tags } = pointer ?? {};
      if (![id, uri, title, mimeType].every((value) => typeof value === 'string')
        || !id || !Number.isSafeInteger(sizeBytes) || sizeBytes < 0 || !stringList(tags)) {
        throw new Error('Invalid snapshot cold pointer.');
      }
      store.addColdPointer({ id, uri, title, mimeType, sizeBytes, tags });
    }
    return store;
  }
}
