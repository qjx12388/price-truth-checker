import fs from 'node:fs';
import path from 'node:path';
import {
  exportB2bAuditCsv,
  parseB2bBaselines,
  parseB2bBookings,
  runB2bAudit,
} from './b2b-audit.js';

interface CliArgs {
  input: string;
  baseline?: string;
  outDir: string;
  format: 'both' | 'json' | 'csv';
}

function parseArgs(argv: readonly string[]): CliArgs {
  let input = '';
  let baseline: string | undefined;
  let outDir = './b2b-audit-out';
  let format: 'both' | 'json' | 'csv' = 'both';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--input' && next) {
      input = next;
      i += 1;
    } else if (arg === '--baseline' && next) {
      baseline = next;
      i += 1;
    } else if (arg === '--out-dir' && next) {
      outDir = next;
      i += 1;
    } else if (arg === '--format' && next) {
      if (next === 'json' || next === 'csv' || next === 'both') {
        format = next;
      }
      i += 1;
    }
  }
  if (!input) {
    throw new Error(
      'Usage: b2b-audit --input <bookings.csv|json> [--baseline <fares.csv|json>] [--out-dir <dir>] [--format both|json|csv]',
    );
  }
  return { input, baseline, outDir, format };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const bookingText = fs.readFileSync(path.resolve(args.input), 'utf8');
  const bookings = parseB2bBookings(bookingText);
  const baselines = args.baseline
    ? parseB2bBaselines(fs.readFileSync(path.resolve(args.baseline), 'utf8'))
    : [];
  const report = runB2bAudit(bookings, baselines);

  const outDir = path.resolve(args.outDir);
  fs.mkdirSync(outDir, { recursive: true });

  const written: string[] = [];
  if (args.format === 'json' || args.format === 'both') {
    const jsonPath = path.join(outDir, 'b2b-audit-report.json');
    fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
    written.push(jsonPath);
  }
  if (args.format === 'csv' || args.format === 'both') {
    const csvPath = path.join(outDir, 'b2b-audit-report.csv');
    fs.writeFileSync(csvPath, exportB2bAuditCsv(report), 'utf8');
    written.push(csvPath);
  }

  process.stdout.write(
    `b2b-audit: processed ${report.record_count} records (${report.skipped_unmatched_count} unmatched skipped) -> ${written.join(', ')}\n`,
  );
}

main();
