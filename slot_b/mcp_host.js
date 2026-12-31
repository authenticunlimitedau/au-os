/**
 * AU-OS v3.0 — MCP JSON-RPC 2.0 Host, 5-Bay Garage, Snapshot Engine (<12MB),
 * Quota Workspace, and 4-Layer Brain Router (mcp_host.js)
 */

import { SecretSanitizer, encryptVaultPayload, decryptVaultPayload, validateVaultRecovery } from './auth_passkey.js';

export const ALLOWED_SLOT_TYPES = new Set([
  'MediaStream',
  'ApkPackage',
  'TelemetryFrame',
  'ConfigBundle',
  'NetworkTunnel',
  'LanFile',
  'Archive'
]);

export const MAX_SNAPSHOT_BYTES = 12 * 1024 * 1024; // 12 MB strict cap (<25MB Gmail after Base64)

export const ISOLATED_NAMESPACES = Object.freeze({
  roadToLove: 'au_road_to_love_v1',
  victoriaSpotlight: 'au_victoria_spotlight_v1',
  firstSignals: 'au_first_signals_v1'
});

/**
 * MCP JSON-RPC 2.0 Host for clean plug-in communication between Core and Cartridges 1-6.
 */
export class McpJsonRpcHost {
  constructor() {
    this.handlers = new Map();
    this.auditLog = [];
  }

  register(method, slotType, handler) {
    if (slotType && !ALLOWED_SLOT_TYPES.has(slotType)) {
      throw new Error(`Blocked incompatible typed slot route: ${slotType}`);
    }
    this.handlers.set(method, { slotType, handler });
  }

  async dispatch(request) {
    const { jsonrpc, id = null, method, params = {}, slotType = null } = request || {};
    if (jsonrpc !== '2.0' || !method) {
      return { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' } };
    }
    const entry = this.handlers.get(method);
    if (!entry) {
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
    }
    if (entry.slotType && slotType && entry.slotType !== slotType) {
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32001,
          message: `Typed slot mismatch: expected ${entry.slotType}, received ${slotType}`
        }
      };
    }

    try {
      const safeParams = SecretSanitizer.scrubObject(params);
      const result = await entry.handler(safeParams);
      this.auditLog.push({
        ts: new Date().toISOString(),
        method,
        slotType: entry.slotType || 'ConfigBundle',
        ok: true
      });
      if (this.auditLog.length > 200) this.auditLog.shift();
      return { jsonrpc: '2.0', id, result };
    } catch (err) {
      this.auditLog.push({
        ts: new Date().toISOString(),
        method,
        ok: false,
        error: SecretSanitizer.scrubText(String(err?.message || err))
      });
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: SecretSanitizer.scrubText(String(err?.message || err)) }
      };
    }
  }
}

/**
 * 5-Bay Garage (bay_1..bay_5): strictly caps concurrent active builds at 5 slots.
 * Supports Rollout (export/deploy) and Break-Down (recycle primitive back into AutoPartsStore).
 */
export class FiveBayGarage {
  constructor() {
    this.bays = [
      { id: 'bay_1', status: 'empty', build: null },
      { id: 'bay_2', status: 'empty', build: null },
      { id: 'bay_3', status: 'empty', build: null },
      { id: 'bay_4', status: 'empty', build: null },
      { id: 'bay_5', status: 'empty', build: null }
    ];
  }

  static fromSnapshot(bays) {
    const garage = new FiveBayGarage();
    if (!Array.isArray(bays) || bays.length !== garage.bays.length) {
      throw new Error('Invalid snapshot garage.');
    }
    for (const bay of garage.bays) {
      const saved = bays.find((entry) => entry?.id === bay.id);
      if (saved?.status === 'empty' && saved.build === null) continue;
      const build = saved?.build;
      if (saved?.status !== 'active' || !build || !ALLOWED_SLOT_TYPES.has(build.slotType)
        || ![build.name, build.cartridge, build.code, build.createdAt].every((value) => typeof value === 'string')
        || !Number.isFinite(Date.parse(build.createdAt)) || !Array.isArray(build.primitives)
        || !build.primitives.every((id) => typeof id === 'string')) {
        throw new Error('Invalid snapshot bay or build.');
      }
      const { name, cartridge, slotType, primitives, code, createdAt } = build;
      bay.status = 'active';
      bay.build = SecretSanitizer.scrubObject({ name, cartridge, slotType, primitives, code, createdAt });
    }
    return garage;
  }

  activeCount() {
    return this.bays.filter((b) => b.status === 'active').length;
  }

  assignBuild(buildSpec) {
    const slot = this.bays.find((b) => b.status === 'empty');
    if (!slot) {
      throw new Error('5-Bay Garage is at max capacity (5/5). Rollout or Break-Down a bay first.');
    }
    const safeBuild = SecretSanitizer.scrubObject({
      name: buildSpec.name || 'Untitled Build',
      cartridge: buildSpec.cartridge || 'c1_dream_studio',
      slotType: ALLOWED_SLOT_TYPES.has(buildSpec.slotType) ? buildSpec.slotType : 'ConfigBundle',
      primitives: Array.isArray(buildSpec.primitives) ? buildSpec.primitives : [],
      code: buildSpec.code || '',
      createdAt: new Date().toISOString()
    });
    slot.status = 'active';
    slot.build = safeBuild;
    return slot;
  }

  rollout(bayId) {
    const bay = this.bays.find((b) => b.id === bayId);
    if (!bay || bay.status !== 'active') {
      throw new Error(`Bay ${bayId} has no active build to roll out.`);
    }
    const artifact = {
      rolledOutAt: new Date().toISOString(),
      bayId: bay.id,
      ...bay.build
    };
    bay.status = 'empty';
    bay.build = null;
    return artifact;
  }

  breakDown(bayId, autoPartsStore) {
    const bay = this.bays.find((b) => b.id === bayId);
    if (!bay || bay.status !== 'active') {
      throw new Error(`Bay ${bayId} has no active build to break down.`);
    }
    const recycledPrimitive = {
      id: `prim_recycled_${Date.now()}`,
      name: `Recycled: ${bay.build.name}`,
      inputType: bay.build.slotType,
      transform: `Recycled from ${bay.id} (${bay.build.cartridge})`,
      outputType: bay.build.slotType,
      code: bay.build.code || 'export const run = (x) => x;',
      tags: ['recycled', bay.id, bay.build.cartridge]
    };
    if (autoPartsStore) {
      autoPartsStore.putHotPrimitive(recycledPrimitive);
    }
    bay.status = 'empty';
    bay.build = null;
    return recycledPrimitive;
  }
}

/**
 * Quota Workspace Manager:
 * Immutable core/; workspace/ with configurable cap (50/100/250/500 MB/Custom),
 * 80% warn, 100% write block, and 1-tap Clear Temp/Scratch Files.
 */
export class QuotaWorkspace {
  constructor(capMB = 100) {
    this.capBytes = capMB * 1024 * 1024;
    this.scratchFiles = new Map();
    this.workspaceFiles = new Map();
  }

  setCapMB(capMB) {
    const mb = Math.max(10, Number(capMB) || 100);
    this.capBytes = mb * 1024 * 1024;
  }

  getUsedBytes() {
    let total = 0;
    for (const f of this.workspaceFiles.values()) total += f.sizeBytes;
    for (const f of this.scratchFiles.values()) total += f.sizeBytes;
    return total;
  }

  getStatus() {
    const usedBytes = this.getUsedBytes();
    const percent = this.capBytes > 0 ? (usedBytes / this.capBytes) * 100 : 0;
    return {
      usedBytes,
      capBytes: this.capBytes,
      percent: Number(percent.toFixed(2)),
      warning: percent >= 80,
      blocked: percent >= 100
    };
  }

  writeWorkspaceFile(path, content, isScratch = false) {
    if (String(path).startsWith('core/')) {
      throw new Error('core/ is immutable. Write only inside workspace/ or scratch/.');
    }
    const sizeBytes = new TextEncoder().encode(String(content)).length;
    if (this.getUsedBytes() + sizeBytes > this.capBytes) {
      throw new Error('Quota cap (100%) reached — write blocked. Clear Temp/Scratch Files or raise cap.');
    }
    const record = { path, sizeBytes, updatedAt: new Date().toISOString() };
    if (isScratch) {
      this.scratchFiles.set(path, record);
    } else {
      this.workspaceFiles.set(path, record);
    }
    return record;
  }

  clearScratch() {
    const count = this.scratchFiles.size;
    this.scratchFiles.clear();
    return count;
  }
}

/**
 * Self-Cloning Snapshot Engine (< 12 MB strict cap)
 */
export function buildSanitizedSnapshot(stateObj) {
  const sanitized = SecretSanitizer.scrubObject({
    schema: 'au-os-snapshot-v3',
    exportedAt: new Date().toISOString(),
    namespaces: ISOLATED_NAMESPACES,
    ...stateObj
  });
  const bytes = new TextEncoder().encode(JSON.stringify(sanitized)).length;
  if (bytes >= MAX_SNAPSHOT_BYTES) {
    throw new Error(`Snapshot exceeds strict 12 MB cap (${(bytes / (1024 * 1024)).toFixed(2)} MB). Move large binaries to Cold Archive pointers.`);
  }
  return { snapshot: sanitized, sizeBytes: bytes };
}

export async function exportEncryptedSnapshot(stateObj, dek, recovery) {
  const { snapshot } = buildSanitizedSnapshot(stateObj);
  const envelope = await encryptVaultPayload(snapshot, dek, {
    type: 'self-cloning-snapshot',
    maxCapMB: 12
  });
  if (recovery !== undefined) envelope.recovery = validateVaultRecovery(recovery);
  const encodedBytes = new TextEncoder().encode(JSON.stringify(envelope)).length;
  if (encodedBytes >= MAX_SNAPSHOT_BYTES) {
    throw new Error(`Encrypted snapshot exceeds 12 MB Gmail-safe cap (${(encodedBytes / (1024 * 1024)).toFixed(2)} MB).`);
  }
  return { envelope, sizeBytes: encodedBytes };
}

export async function importEncryptedSnapshot(envelope, dek) {
  return decryptVaultPayload(envelope, dek);
}

/**
 * Brain Layer Router:
 * Optional BYOK Gemini (gemini-helium / gemini-3.5-flash-lite) -> OpenRouter :free -> Groq
 * -> Deterministic Offline Capability Matcher fallback. Zero hardcoded API keys.
 */
export const BrainRouter = {
  matchOffline(goalText, autoPartsStore) {
    const q = String(goalText || '').toLowerCase();
    const matches = autoPartsStore ? autoPartsStore.searchPrimitives(q, 3) : [];
    let recommendedCartridge = 'c1_dream_studio';
    if (/usb|serial|adb|scrcpy|switch|ds|flash|device|doctor/.test(q)) recommendedCartridge = 'c2_device_doctor';
    else if (/pdf|typst|ffmpeg|video|audio|tts|comic|road to love|victoria|signals/.test(q)) recommendedCartridge = 'c3_media_studio';
    else if (/gis|kepler|duckdb|satellite|orbit|quantum|qubit|market|coin/.test(q)) recommendedCartridge = 'c4_quant_gis';
    else if (/ein|grant|sba|wireguard|vpn|fax|smtp|sos/.test(q)) recommendedCartridge = 'c5_ein_vault';
    else if (/guide|readme|nixos|debian|ventoy|ipfs|helia|boot/.test(q)) recommendedCartridge = 'c6_academy';

    return {
      provider: 'offline-deterministic-matcher',
      recommendedCartridge,
      matchedPrimitives: matches.map((m) => ({
        id: m.item.id,
        name: m.item.name,
        score: Number(m.score.toFixed(3))
      })),
      plan: [
        '1. Pre-Flight: Verify storage persistence, quota headroom, and SecretSanitizer.',
        `2. Route goal to ${recommendedCartridge} using matched primitives.`,
        '3. Stage output in slot_b (5-Bay Garage) and run doctor() verification.',
        '4. Require explicit human approval before external export or slot_b -> slot_a promotion.'
      ]
    };
  },

  async runGoal({ goal, provider = 'offline', apiKey = '', model = 'gemini-3.5-flash-lite', autoPartsStore }) {
    const cleanGoal = SecretSanitizer.scrubText(goal);
    if (provider === 'offline' || !apiKey) {
      return this.matchOffline(cleanGoal, autoPartsStore);
    }

    // BYOK lane — keys are strictly transient in memory and never logged or persisted in snapshots.
    try {
      if (provider === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `You are AU-OS v3.0 Brain. Return a concise 4-step plan for: ${cleanGoal}` }] }]
          })
        });
        if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response text.';
        return { provider: `byok-gemini:${model}`, text: SecretSanitizer.scrubText(text) };
      }

      if (provider === 'openrouter' || provider === 'groq') {
        const endpoint = provider === 'openrouter'
          ? 'https://openrouter.ai/api/v1/chat/completions'
          : 'https://api.groq.com/openai/v1/chat/completions';
        const chosenModel = provider === 'openrouter'
          ? (model || 'meta-llama/llama-3.3-70b-instruct:free')
          : (model || 'llama-3.1-8b-instant');
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: chosenModel,
            messages: [
              { role: 'system', content: 'You are AU-OS v3.0 Brain. Provide concise, actionable steps.' },
              { role: 'user', content: cleanGoal }
            ]
          })
        });
        if (!res.ok) throw new Error(`${provider} HTTP ${res.status}`);
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content || 'No response text.';
        return { provider: `byok-${provider}:${chosenModel}`, text: SecretSanitizer.scrubText(text) };
      }
    } catch (err) {
      const fallback = this.matchOffline(cleanGoal, autoPartsStore);
      return {
        ...fallback,
        fallbackReason: SecretSanitizer.scrubText(`BYOK ${provider} unavailable (${err.message}); fell back to deterministic offline matcher.`)
      };
    }
    return this.matchOffline(cleanGoal, autoPartsStore);
  }
};
