import 'dotenv/config';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import pg from 'pg';

interface AssetFile {
  assetPath: string;
  diskPath: string;
  ext: string;
  originalSize: number;
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
};

function collectAssets(publicAssetsDir: string): AssetFile[] {
  const out: AssetFile[] = [];
  const rootDir = path.resolve(publicAssetsDir);
  if (!fs.existsSync(rootDir)) return out;

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const safeName = path.basename(entry.name);
      if (!safeName || safeName === '.' || safeName === '..') continue;
      const full = path.resolve(dir, safeName);
      if (!full.startsWith(rootDir + path.sep)) continue;

      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const rel = path.relative(rootDir, full).split(path.sep).join('/');
        out.push({
          assetPath: `/assets/${rel}`,
          diskPath: full,
          ext: path.extname(safeName).toLowerCase(),
          originalSize: fs.statSync(full).size,
        });
      }
    }
  };
  walk(rootDir);
  return out;
}

function compressBatchWithPillow(items: AssetFile[]): Map<string, { contentType: string; data: Buffer }> {
  const result = new Map<string, { contentType: string; data: Buffer }>();
  const rasterToCompress = items.filter(
    (i) => i.originalSize > 25_000 && ['.png', '.jpg', '.jpeg', '.webp'].includes(i.ext)
  );

  // Small/SVG files stored directly
  for (const i of items) {
    if (!rasterToCompress.includes(i)) {
      result.set(i.assetPath, {
        contentType: MIME_BY_EXT[i.ext] || 'application/octet-stream',
        data: fs.readFileSync(i.diskPath),
      });
    }
  }

  if (rasterToCompress.length === 0) return result;

  const tmpDir = path.resolve(process.cwd(), '.tmp_asset_opt');
  fs.mkdirSync(tmpDir, { recursive: true });
  const manifestPath = path.join(tmpDir, 'manifest.json');
  const outDir = path.join(tmpDir, 'out');
  fs.mkdirSync(outDir, { recursive: true });

  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      rasterToCompress.map((item, idx) => ({
        idx,
        diskPath: item.diskPath,
        assetPath: item.assetPath,
      }))
    ),
    'utf-8'
  );

  const pyScript = `
import json, os
from PIL import Image

with open(${JSON.stringify(manifestPath)}, 'r', encoding='utf-8') as f:
    items = json.load(f)

out_dir = ${JSON.stringify(outDir)}
for it in items:
    ap = it['assetPath'].lower()
    max_dim = 420 if '/players/' in ap else (1280 if ('/stadiums/' in ap or '/backgrounds/' in ap or '/auction/' in ap) else 512)
    q = 78 if '/players/' in ap else 80
    out_file = os.path.join(out_dir, f"{it['idx']}.webp")
    try:
        with Image.open(it['diskPath']) as im:
            if im.mode not in ('RGB', 'RGBA'):
                im = im.convert('RGBA' if 'A' in im.getbands() else 'RGB')
            im.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
            im.save(out_file, 'WEBP', quality=q, method=4)
    except Exception:
        with open(it['diskPath'], 'rb') as src, open(out_file, 'wb') as dst:
            dst.write(src.read())
`;

  try {
    execFileSync('python', ['-c', pyScript], { stdio: 'inherit' });
    for (let idx = 0; idx < rasterToCompress.length; idx++) {
      const item = rasterToCompress[idx];
      const outFile = path.join(outDir, `${idx}.webp`);
      const buf = fs.readFileSync(outFile);
      const isWebp = buf.slice(0, 4).toString('ascii') === 'RIFF';
      result.set(item.assetPath, {
        contentType: isWebp ? 'image/webp' : MIME_BY_EXT[item.ext] || 'application/octet-stream',
        data: buf,
      });
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return result;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const databaseUrl = process.env.DATABASE_URL;
  if (!dryRun && !databaseUrl) {
    console.error('Error: DATABASE_URL is required (or pass --dry-run to preview compressed size).');
    process.exit(1);
  }

  const iplAssets = collectAssets(path.resolve(process.cwd(), 'public', 'assets'));
  const auctionAssets = collectAssets(path.resolve(process.cwd(), '..', 'Auction', 'public', 'assets'));

  // Deduplicate by assetPath (IPLGame + Auction share /assets/players/... or /assets/teams/...)
  const mergedMap = new Map<string, AssetFile>();
  for (const a of [...iplAssets, ...auctionAssets]) {
    if (!mergedMap.has(a.assetPath)) mergedMap.set(a.assetPath, a);
  }
  const allAssets = Array.from(mergedMap.values());
  const totalOrigMB = allAssets.reduce((s, a) => s + a.originalSize, 0) / (1024 * 1024);

  console.log(`Compressing ${allAssets.length} unique assets (original: ${totalOrigMB.toFixed(2)} MB)...`);
  const optimized = compressBatchWithPillow(allAssets);
  let totalCompBytes = 0;
  for (const v of optimized.values()) totalCompBytes += v.data.length;
  console.log(`Compressed size: ${(totalCompBytes / (1024 * 1024)).toFixed(2)} MB (${((1 - totalCompBytes / (totalOrigMB * 1024 * 1024)) * 100).toFixed(1)}% saved)`);

  if (dryRun) return;

  const isLocalDb = databaseUrl!.includes('localhost') || databaseUrl!.includes('127.0.0.1');
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: isLocalDb ? false : true,
  });

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_assets (
        path TEXT PRIMARY KEY,
        content_type TEXT NOT NULL,
        data BYTEA NOT NULL,
        byte_size INTEGER NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);

    let uploaded = 0;
    for (const [assetPath, payload] of optimized.entries()) {
      await pool.query(
        `INSERT INTO app_assets (path, content_type, data, byte_size, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (path) DO UPDATE SET
           content_type = EXCLUDED.content_type,
           data = EXCLUDED.data,
           byte_size = EXCLUDED.byte_size,
           updated_at = NOW()`,
        [assetPath, payload.contentType, payload.data, payload.data.length]
      );
      uploaded++;
      if (uploaded % 100 === 0 || uploaded === optimized.size) {
        console.log(`Uploaded ${uploaded}/${optimized.size} assets...`);
      }
    }
    console.log(`Done! Stored ${uploaded} assets (${(totalCompBytes / (1024 * 1024)).toFixed(2)} MB) in PostgreSQL.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
