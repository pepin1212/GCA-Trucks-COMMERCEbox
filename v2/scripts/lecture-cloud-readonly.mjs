#!/usr/bin/env node
/**
 * Lecture seule du coffre COMMERCEbox V2.
 * GET uniquement sur les tables. Un POST Auth sert seulement à ouvrir la session lecteur.
 * N’ouvre pas l’app V2. Ne prend pas le verrou appareil. N’écrit pas v2_store / v2_parts.
 *
 * Secrets (environnement, jamais en argument) :
 *   COMMERCEBOX_V2_READER_EMAIL
 *   COMMERCEBOX_V2_READER_PASSWORD
 *
 * URL + clé publishable : lues dans v2/index.html, ou SUPABASE_V2_URL + SUPABASE_V2_ANON_KEY.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PARTS_STAGING_BASE = 1000000;
const ALLOWED_GET = [
  /^\/auth\/v1\/user(?:\?|$)/,
  /^\/rest\/v1\/v2_read_grants(?:\?|$)/,
  /^\/rest\/v1\/v2_store(?:\?|$)/,
  /^\/rest\/v1\/v2_parts(?:\?|$)/,
];

const here = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.resolve(here, '../index.html');

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

function parseArgs(argv) {
  const out = { summary: false, outPath: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--summary') out.summary = true;
    else if (a === '--out') {
      out.outPath = argv[i + 1];
      i += 1;
      if (!out.outPath) fail('Usage : --out <fichier.json>');
    } else if (a === '--help' || a === '-h') {
      console.log('Usage : node v2/scripts/lecture-cloud-readonly.mjs [--summary] [--out fichier.json]');
      process.exit(0);
    } else {
      fail('Argument inconnu. Lecture GET seulement. Voir --help.');
    }
  }
  return out;
}

function readPublicConfig() {
  const envUrl = process.env.SUPABASE_V2_URL || '';
  const envKey = process.env.SUPABASE_V2_ANON_KEY || '';
  if (envUrl && envKey) return { url: envUrl.replace(/\/$/, ''), key: envKey };

  let html = '';
  try {
    html = fs.readFileSync(indexPath, 'utf8');
  } catch {
    fail('Config V2 introuvable. Définir SUPABASE_V2_URL et SUPABASE_V2_ANON_KEY, ou lancer depuis le dépôt.');
  }
  const urlMatch = html.match(/var URL_='([^']+)'/);
  const keyMatch = html.match(/var KEY='([^']+)'/);
  if (!urlMatch || !keyMatch) fail('URL_ / KEY introuvables dans v2/index.html.');
  return { url: urlMatch[1].replace(/\/$/, ''), key: keyMatch[1] };
}

function readerSecrets() {
  const email = process.env.COMMERCEBOX_V2_READER_EMAIL || '';
  const password = process.env.COMMERCEBOX_V2_READER_PASSWORD || '';
  if (!email || !password) {
    fail(
      'Secrets lecteur absents. Enregistrer l’e-mail et le mot de passe du compte lecteur dans les secrets Grok Build (COMMERCEBOX_V2_READER_EMAIL, COMMERCEBOX_V2_READER_PASSWORD). Ne pas les coller dans le chat.'
    );
  }
  return { email, password };
}

function assertGetPath(pathname) {
  if (!ALLOWED_GET.some((re) => re.test(pathname))) {
    throw new Error('Chemin GET refusé (hors lecture coffre).');
  }
}

async function request(cfg, { method, pathname, token, body }) {
  if (method === 'GET') assertGetPath(pathname);
  else if (!(method === 'POST' && pathname.startsWith('/auth/v1/token?'))) {
    throw new Error('Écriture refusée : ce script ne fait que GET (hors connexion Auth).');
  }

  const headers = {
    apikey: cfg.key,
    Authorization: 'Bearer ' + (token || cfg.key),
    Accept: 'application/json',
  };
  if (body != null) headers['Content-Type'] = 'application/json';

  const res = await fetch(cfg.url + pathname, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { message: 'réponse non JSON' };
  }
  if (!res.ok) {
    const msg = (json && (json.message || json.msg || json.error_description || json.error)) || ('HTTP ' + res.status);
    const err = new Error(String(msg));
    err.status = res.status;
    throw err;
  }
  return json;
}

function assemblePayload(rows, expectCount) {
  const live = (rows || [])
    .filter((p) => {
      const i = Number(p.idx);
      return i >= 0 && i < PARTS_STAGING_BASE;
    })
    .sort((a, b) => Number(a.idx) - Number(b.idx));
  if (expectCount != null && live.length !== Number(expectCount)) {
    throw new Error('Snapshot cloud incomplet');
  }
  const raw = live.map((p) => p.data || '').join('');
  if (!raw) return null;
  const data = JSON.parse(raw);
  if (!data || !Array.isArray(data.clients)) throw new Error('Payload cloud illisible');
  return data;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cfg = readPublicConfig();
  const secrets = readerSecrets();

  const session = await request(cfg, {
    method: 'POST',
    pathname: '/auth/v1/token?grant_type=password',
    body: { email: secrets.email, password: secrets.password },
  });
  const token = session && session.access_token;
  if (!token) fail('Connexion lecteur refusée.');

  const user = await request(cfg, { method: 'GET', pathname: '/auth/v1/user', token });
  const readerId = user && user.id;
  if (!readerId) fail('Session lecteur sans identifiant.');

  const grants = await request(cfg, {
    method: 'GET',
    pathname: '/rest/v1/v2_read_grants?select=owner_id&reader_id=eq.' + encodeURIComponent(readerId) + '&limit=1',
    token,
  });
  const ownerId = grants && grants[0] && grants[0].owner_id;
  if (!ownerId) fail('Aucune autorisation de lecture. Alain doit exécuter supabase-v2-reader.sql.');

  const stores = await request(cfg, {
    method: 'GET',
    pathname:
      '/rest/v1/v2_store?select=user_id,device,clients,vehicles,parts,revision,updated_at,migrated_at,active_device_id,heartbeat_at&user_id=eq.' +
      encodeURIComponent(ownerId) +
      '&limit=1',
    token,
  });
  const meta = stores && stores[0];
  if (!meta) fail('Ligne v2_store propriétaire illisible.');

  const parts = await request(cfg, {
    method: 'GET',
    pathname:
      '/rest/v1/v2_parts?select=idx,data&user_id=eq.' +
      encodeURIComponent(ownerId) +
      '&order=idx.asc',
    token,
  });
  const payload = assemblePayload(parts, meta.parts);

  const summary = {
    revision: meta.revision,
    updated_at: meta.updated_at,
    clients: meta.clients,
    vehicles: meta.vehicles,
    parts: meta.parts,
    payload_clients: payload && Array.isArray(payload.clients) ? payload.clients.length : 0,
    payload_vehicles: payload && Array.isArray(payload.vehicles) ? payload.vehicles.length : 0,
    lock_untouched: true,
  };

  if (args.outPath) {
    fs.writeFileSync(args.outPath, JSON.stringify({ meta: { revision: meta.revision, updated_at: meta.updated_at, clients: meta.clients, vehicles: meta.vehicles, parts: meta.parts }, payload }, null, 2));
  }
  if (args.summary || !args.outPath) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('Lecture OK. Fichier écrit. Révision ' + meta.revision + '.');
  }
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  main().catch((err) => {
    fail(err && err.message ? err.message : 'Lecture impossible');
  });
}

export { assemblePayload, assertGetPath, ALLOWED_GET };
