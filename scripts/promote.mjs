#!/usr/bin/env node
/**
 * Phoenix A/B Promotion & Verification Gate (scripts/promote.mjs)
 * Runs 5 checks on slot_b/:
 * 1. Required schema/files present
 * 2. Isolated namespace conflict check
 * 3. SecretSanitizer zero-leak scan across all slot_b files
 * 4. Microkernel size budget (< 15 MB) & zero defunct Reddit .json URLs
 * 5. doctor() critical runtime integrity
 *
 * Usage:
 *   node scripts/promote.mjs --dry-run   (verify only)
 *   node scripts/promote.mjs --approve   (promote slot_b -> slot_a after human approval)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SecretSanitizer } from '../slot_b/auth_passkey.js';
import { runDoctor, runPhoenixChecks } from '../slot_b/doctor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const slotB = path.join(repoRoot, 'slot_b');
const slotA = path.join(repoRoot, 'slot_a');

const REQUIRED_FILES = [
  'index.html',
  'au_core.html',
  'device_doctor.html',
  'manifest.json',
  'sw.js',
  '_headers',
  'styles.css',
  'auth_passkey.js',
  'auto_parts_store.js',
  'mcp_host.js',
  'doctor.js',
  'core_app.js',
  'cartridges/c1_dream_studio.js',
  'cartridges/c2_device_doctor.js',
  'cartridges/c3_media_studio.js',
  'cartridges/c4_quant_gis.js',
  'cartridges/c5_ein_vault.js',
  'cartridges/c6_academy.js'
];

async function walkFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files.push(...(await walkFiles(p)));
    else files.push(p);
  }
  return files;
}

async function main() {
  const approve = process.argv.includes('--approve');
  const missing = [];
  for (const rel of REQUIRED_FILES) {
    try {
      await fs.access(path.join(slotB, rel));
    } catch {
      missing.push(rel);
    }
  }

  const allFiles = await walkFiles(slotB);
  let totalBytes = 0;
  const sourceTexts = [];
  let redditHits = [];

  for (const file of allFiles) {
    const stat = await fs.stat(file);
    totalBytes += stat.size;
    const text = await fs.readFile(file, 'utf8');
    sourceTexts.push(text);
    if (/reddit\.com\/[^\s"'`]*\.json/i.test(text)) {
      redditHits.push(path.relative(slotB, file));
    }
  }

  const doctorReport = await runDoctor({
    stateObj: { slot: 'slot_b', totalBytes },
    sourceTexts
  });
  const phoenix = runPhoenixChecks({
    stateObj: { slot: 'slot_b', files: REQUIRED_FILES.length },
    quotaStatus: { blocked: false, percent: Number(((totalBytes / (15 * 1024 * 1024)) * 100).toFixed(2)) },
    doctorReport
  });

  const under15MB = totalBytes < 15 * 1024 * 1024;
  const passed = missing.length === 0 && under15MB && redditHits.length === 0 && phoenix.allPassed;

  console.log('=== AU-OS v3.0 Phoenix A/B Verification (slot_b) ===');
  console.log(`Files verified: ${allFiles.length} (missing: ${missing.length})`);
  console.log(`Total microkernel size: ${(totalBytes / 1024).toFixed(2)} KB (< 15 MB cap: ${under15MB})`);
  console.log(`Defunct Reddit .json refs: ${redditHits.length}`);
  console.log(`doctor() critical pass: ${doctorReport.passedCritical}`);
  for (const c of phoenix.checks) {
    console.log(`  [${c.pass ? 'PASS' : 'FAIL'}] ${c.name}`);
  }

  if (!passed) {
    if (missing.length) console.error('Missing files:', missing);
    if (redditHits.length) console.error('Reddit .json refs found in:', redditHits);
    process.exit(1);
  }

  if (!approve) {
    console.log('\nDry-run PASSED. Hard-stop active: run `npm run promote` after human approval to promote slot_b -> slot_a.');
    return;
  }

  await fs.rm(slotA, { recursive: true, force: true });
  await fs.cp(slotB, slotA, { recursive: true });
  console.log(`\nPromoted slot_b -> slot_a (${allFiles.length} files copied cleanly).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
