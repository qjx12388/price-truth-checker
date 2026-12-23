import fs from 'node:fs';
import path from 'node:path';
import {
  exportB2bAuditCsv,
  parseB2bBaselines,
  runB2bAudit,
  type B2bAuditReport,
} from './b2b-audit.js';
import {
  normalizeB2bBookings,
  type B2bProvider,
} from './b2b-connectors/index.js';
import { formatMoneyMinor } from './money.js';

interface CliArgs {
  input: string;
  baseline?: string;
  outDir: string;
  format: 'both' | 'json' | 'csv';
  provider: B2bProvider;
}

const USAGE =
  'Usage: b2b-audit [--provider concur|navan|generic|auto] --input <bookings.csv|json> [--baseline <fares.csv|json>] [--out-dir <dir>] [--format both|json|csv]';

function parseArgs(argv: readonly string[]): CliArgs | null {
  if (argv.includes('--help') || argv.includes('-h')) {
    return null;
  }
  let input = '';
  let baseline: string | undefined;
  let outDir = './b2b-audit-out';
  let format: 'both' | 'json' | 'csv' = 'both';
  let provider: B2bProvider = 'auto';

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
      } else {
        throw new Error(`Unsupported --format value: ${next}`);
      }
      i += 1;
    } else if (arg === '--provider' && next) {
      if (
        next === 'concur' ||
        next === 'navan' ||
        next === 'generic' ||
        next === 'auto'
      ) {
        provider = next;
      } else {
        throw new Error(`Unsupported --provider value: ${next}`);
      }
      i += 1;
    }
  }
  if (!input) {
    throw new Error(USAGE);
  }
  return { input, baseline, outDir, format, provider };
}

export function formatExecutiveLeakageSummary(report: B2bAuditReport): string {
  const lines: string[] = [
    '=== Executive Leakage Summary (Anonymized) ===',
    `source_format: ${report.source_format ?? 'generic'}`,
    `pii_fields_stripped: ${report.pii_fields_stripped}`,
    `stripped_pii_columns: ${(report.stripped_pii_columns ?? []).join(', ') || 'none'}`,
    `records_audited: ${report.record_count} (skipped_unmatched: ${report.skipped_unmatched_count})`,
  ];

  for (const tot of report.totals_by_currency) {
    lines.push(
      `[${tot.currency}] total_booked: ${formatMoneyMinor(tot.total_booked_minor, tot.currency)} | total_baseline: ${formatMoneyMinor(tot.total_baseline_minor, tot.currency)} | net_leakage: ${formatMoneyMinor(tot.net_leakage_minor, tot.currency)} | overpaid_rate_pct: ${tot.overpaid_rate_pct}`,
    );
  }

  const topMerchants = [...report.summaries]
    .sort((a, b) => b.net_leakage_minor - a.net_leakage_minor)
    .slice(0, 5)
    .map(
      (m) =>
        `${m.merchant}(${m.currency}): ${formatMoneyMinor(m.net_leakage_minor, m.currency)} [${m.overpaid_rate_pct}]`,
    );
  lines.push(`top_merchants: ${topMerchants.join('; ') || 'none'}`);
  return lines.join('\n') + '\n';
}

function main(): void {
  let args: CliArgs | null;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  }
  if (!args) {
    process.stdout.write(`${USAGE}\n`);
    process.exit(0);
  }
  let bookingText: string;
  let baselineText: string | null = null;
  try {
    bookingText = fs.readFileSync(path.resolve(args.input), 'utf8');
    if (args.baseline) {
      baselineText = fs.readFileSync(path.resolve(args.baseline), 'utf8');
    }
  } catch (err) {
    console.error(
      `b2b-audit: failed to read input file: ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exit(1);
  }
  const normalized = normalizeB2bBookings(bookingText, args.provider);
  const baselines = baselineText ? parseB2bBaselines(baselineText) : [];
  const baseReport = runB2bAudit(normalized.bookings, baselines);
  const report: B2bAuditReport = {
    ...baseReport,
    source_format: normalized.sourceFormat,
    stripped_pii_columns: normalized.strippedPiiColumns,
  };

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
    `b2b-audit: processed ${report.record_count} records (${report.skipped_unmatched_count} unmatched skipped, ${normalized.skippedRows} malformed skipped) -> ${written.join(', ')}\n`,
  );
  process.stdout.write(formatExecutiveLeakageSummary(report));
}

main();
