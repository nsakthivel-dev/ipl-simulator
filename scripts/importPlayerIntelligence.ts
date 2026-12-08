import fs from 'fs';
import path from 'path';

export interface PlayerIntelligenceRecord {
  playerId: string;
  playerName: string;
  role: string;
  nationality: string;
  battingStyle: string | null;
  bowlingStyle: string | null;
  ovr: number;
  ratingConfidence: 'High' | 'Medium' | 'Low';
  primaryTrait: string;
  secondaryTrait: string;
  weakness: string;
  traitConfidence: 'High' | 'Medium' | 'Low';
  traitEvidence: string;
  gameplayImpact: string;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseCsv(content: string): Record<string, string>[] {
  const lines = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim().length > 0);
  const headers = parseCsvLine(lines[0]);
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = parseCsvLine(lines[i]);
    const obj: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = vals[j] ?? '';
    }
    rows.push(obj);
  }
  return rows;
}

function main() {
  const auctionCsvPath = path.resolve(process.cwd(), '..', 'Auction', 'IPL_498_Player_Intelligence_Final.csv');
  const retainedJsonPath = path.resolve(process.cwd(), 'server', 'data', 'retained-squads.json');
  const outJsonPath = path.resolve(process.cwd(), 'shared', 'playerIntelligence.json');
  const reportPath = path.resolve(process.cwd(), 'IPLGame_Player_Intelligence_Integration_Report.md');

  if (!fs.existsSync(auctionCsvPath)) {
    throw new Error(`Source CSV not found at: ${auctionCsvPath}`);
  }

  const rawRows = parseCsv(fs.readFileSync(auctionCsvPath, 'utf-8'));
  const seenIds = new Set<string>();
  const duplicateIds: string[] = [];
  const missingOvr: string[] = [];
  const missingTraits: string[] = [];
  const records: Record<string, PlayerIntelligenceRecord> = {};

  for (const r of rawRows) {
    const playerId = (r.playerId || '').trim();
    if (!playerId) continue;
    if (seenIds.has(playerId)) {
      duplicateIds.push(playerId);
      continue;
    }
    seenIds.add(playerId);

    const ovr = Number(r.ovr);
    if (!Number.isFinite(ovr) || ovr < 1 || ovr > 100) {
      missingOvr.push(playerId);
    }
    if (!r.primaryTrait || !r.secondaryTrait || !r.weakness) {
      missingTraits.push(playerId);
    }

    records[playerId] = {
      playerId,
      playerName: r.playerName,
      role: r.role,
      nationality: r.nationality,
      battingStyle: r.battingStyle || null,
      bowlingStyle: r.bowlingStyle || null,
      ovr,
      ratingConfidence: (r.ratingConfidence as 'High' | 'Medium' | 'Low') || 'Low',
      primaryTrait: r.primaryTrait,
      secondaryTrait: r.secondaryTrait,
      weakness: r.weakness,
      traitConfidence: (r.traitConfidence as 'High' | 'Medium' | 'Low') || 'Low',
      traitEvidence: r.traitEvidence,
      gameplayImpact: r.gameplayImpact,
    };
  }

  // Match against IPLGame's 184 retained squad players
  const retainedData = JSON.parse(fs.readFileSync(retainedJsonPath, 'utf-8'));
  const retainedPlayers: Array<{ id: string; name: string; franchiseCode: string }> = [];
  for (const f of retainedData.franchises) {
    for (const p of f.players) {
      retainedPlayers.push({ id: p.id, name: p.name, franchiseCode: f.franchiseCode });
    }
  }

  const matchedRetained: string[] = [];
  const unmatchedRetained: Array<{ id: string; name: string; franchiseCode: string }> = [];
  for (const rp of retainedPlayers) {
    if (records[rp.id]) {
      matchedRetained.push(rp.id);
    } else {
      unmatchedRetained.push(rp);
    }
  }

  const payload = {
    version: '2.0',
    generatedAt: new Date().toISOString(),
    totalRecords: Object.keys(records).length,
    records,
  };
  fs.writeFileSync(outJsonPath, JSON.stringify(payload, null, 2), 'utf-8');

  const report = [
    '# IPLGame Player Intelligence Integration Report',
    '',
    '## 1. Import Summary',
    `- **Source CSV:** \`Auction/IPL_498_Player_Intelligence_Final.csv\``,
    `- **Local Dataset:** \`IPLGame/shared/playerIntelligence.json\``,
    `- **Total Source Records:** ${rawRows.length}`,
    `- **Total Successfully Imported Records:** ${Object.keys(records).length}`,
    `- **IPLGame Retained Squad Players:** ${retainedPlayers.length}`,
    `- **Matched Retained Players:** ${matchedRetained.length}`,
    `- **Unmatched Retained Players:** ${unmatchedRetained.length}`,
    `- **Duplicate IDs:** ${duplicateIds.length}`,
    `- **Missing / Invalid OVR Values:** ${missingOvr.length}`,
    `- **Missing Traits / Weaknesses:** ${missingTraits.length}`,
    '',
    '## 2. Unmatched Retained Players',
    unmatchedRetained.length === 0
      ? '- None (100% of retained squad players matched by stable `playerId`).'
      : unmatchedRetained.map((u) => `- \`${u.id}\` (${u.name}, ${u.franchiseCode})`).join('\n'),
    '',
    '## 3. Validation Results',
    `- [${rawRows.length === 498 ? 'x' : ' '}] All 498 source records processed`,
    `- [${Object.keys(records).length === 498 ? 'x' : ' '}] 498 unique player intelligence records stored locally`,
    `- [${matchedRetained.length === retainedPlayers.length ? 'x' : ' '}] All ${retainedPlayers.length} retained IPLGame players matched by stable playerId`,
    `- [${duplicateIds.length === 0 ? 'x' : ' '}] Zero duplicate player intelligence mappings`,
    `- [${missingOvr.length === 0 && missingTraits.length === 0 ? 'x' : ' '}] Zero missing OVR, primaryTrait, secondaryTrait, or weakness values`,
  ];

  fs.writeFileSync(reportPath, report.join('\n'), 'utf-8');
  console.log(`Imported ${Object.keys(records).length} records; matched ${matchedRetained.length}/${retainedPlayers.length} retained players.`);
}

main();
