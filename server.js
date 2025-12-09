/**
 * server.js
 *
 * Simple, secure Node.js server to import GitHub release metadata and serve the frontend.
 * - Reads GITHUB_TOKEN from environment (do NOT hardcode or commit the token).
 * - Exposes POST /import-from-github { releaseUrl } to fetch release metadata (finds .apk asset).
 * - Serves static files from current directory (index.html, style.css, script.js).
 *
 * Usage (local dev):
 *   1) Install deps:
 *        npm install express cors
 *   2) Set token securely (do NOT paste it into public places):
 *        export GITHUB_TOKEN="ghp_xxx"   # Linux/macOS
 *        setx GITHUB_TOKEN "ghp_xxx"     # Windows (PowerShell: $env:GITHUB_TOKEN = "ghp_xxx")
 *   3) Run:
 *        node server.js
 *
 * Notes:
 * - Token is used server-side only. Client never sees the token.
 * - This server does not perform APK content parsing. It returns metadata from the GitHub Release API:
 *     { id, name, version, size, rating, category, link, description, source }
 * - If you need APK manifest/icon extraction, add a separate endpoint that downloads and parses the APK.
 */

const express = require('express');
const cors = require('cors');

const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const PORT = Number(process.env.PORT || 3000);

if (!GITHUB_TOKEN) {
  console.error('GITHUB_TOKEN environment variable is required. Set it securely before running the server.');
  process.exit(1);
}

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('.')); // serve index.html, style.css, script.js from current directory

// Helper: convert common GitHub release URLs to GitHub API endpoints
function toGitHubApiEndpoint(releaseUrl) {
  try {
    const u = new URL(releaseUrl);
    // If user already supplied an API endpoint, return as-is
    if (u.hostname === 'api.github.com') return releaseUrl;

    if (u.hostname.endsWith('github.com')) {
      const parts = u.pathname.split('/').filter(Boolean);
      const owner = parts[0];
      const repo = parts[1];
      if (!owner || !repo) throw new Error('Invalid GitHub URL (owner/repo not found)');

      // /releases/latest
      if (parts[2] === 'releases' && parts[3] === 'latest') {
        return `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
      }
      // /releases/tag/<tag>
      if (parts[2] === 'releases' && parts[3] === 'tag' && parts[4]) {
        return `https://api.github.com/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(parts[4])}`;
      }
      // fallback: releases list
      return `https://api.github.com/repos/${owner}/${repo}/releases`;
    }

    throw new Error('Unsupported host: ' + u.hostname);
  } catch (err) {
    throw new Error('Invalid URL');
  }
}

// Helper: perform authenticated fetch to GitHub API
async function fetchGitHubJson(apiUrl) {
  const res = await fetch(apiUrl, {
    headers: {
      Accept: 'application/vnd.github.v3+json',
      Authorization: `token ${GITHUB_TOKEN}`,
      'User-Agent': 'apk-vault-server'
    }
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    const msg = txt || res.statusText || `HTTP ${res.status}`;
    throw new Error(`GitHub API error ${res.status}: ${msg}`);
  }

  return res.json();
}

// Import logic: given a release URL, return a normalized app object
async function importFromGitHub(releaseUrl) {
  const apiUrl = toGitHubApiEndpoint(releaseUrl);
  let rel = await fetchGitHubJson(apiUrl);

  // If releases list returned, pick the first (most recent)
  if (Array.isArray(rel)) {
    if (rel.length === 0) throw new Error('No releases found for this repository');
    rel = rel[0];
  }

  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  // Prefer .apk asset if present, otherwise use first asset
  const apkAsset = assets.find(a => /\.apk$/i.test(a.name)) || assets[0];
  if (!apkAsset) throw new Error('No assets found in release (no .apk present)');

  const sizeBytes = apkAsset.size || 0;
  const sizeMb = sizeBytes / (1024 * 1024);
  const sizeText = sizeMb >= 1 ? `${sizeMb.toFixed(1)} MB` : `${Math.round(sizeBytes / 1024)} KB`;

  const appName = (rel.name && rel.name.trim()) || apkAsset.name || 'Unnamed App';
  const version = rel.tag_name || rel.name || apkAsset.name || 'v1.0.0';
  const description = (rel.body || '').trim();

  const app = {
    id: `gh_${(rel.id || Date.now()).toString()}`,
    name: appName,
    version,
    size: sizeText,
    rating: 4.5,
    category: 'Uncategorized',
    link: apkAsset.browser_download_url,
    description,
    source: {
      repo_release_url: releaseUrl,
      asset_name: apkAsset.name,
      release_id: rel.id || null
    }
  };

  return app;
}

// Endpoint: import release metadata
app.post('/import-from-github', async (req, res) => {
  try {
    const { releaseUrl } = req.body || {};
    if (!releaseUrl || typeof releaseUrl !== 'string') {
      return res.status(400).json({ error: 'releaseUrl is required in request body' });
    }

    // Validate and import
    const appObj = await importFromGitHub(releaseUrl);
    return res.json({ ok: true, app: appObj });
  } catch (err) {
    console.error('Import error:', err.message || err);
    return res.status(500).json({ error: err.message || 'Import failed' });
  }
});

// Health check
app.get('/health', (req, res) => res.json({ ok: true }));

// Start server
app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});