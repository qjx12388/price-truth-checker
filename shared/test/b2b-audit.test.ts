import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  exportB2bAuditCsv,
  parseB2bBaselines,
  parseB2bBookings,
  runB2bAudit,
} from '../src/b2b-audit.js';

describe('shared/b2b-audit — FR-10 CSV/JSON leakage exporter & CLI', () => {
  it('strips PII columns, masks booking refs, joins baselines, and exports CSV/JSON accurately', () => {
    const bookingsCsv = [
      'booking_ref,employee_name,email,merchant,route_or_sku,date,region_bucket,currency,booked_tier,booked_base,booked_fees,booked_tax,booked_total,baseline_source',
      'ORD-2026-998877,Alice Zhang,alice@corp.invalid,ctrip,SHA-PEK:CA1234,2026-12-24,CN-SH,CNY,member_paid,720.00,40.00,100.00,860.00,direct_official',
      'ORD-2026-112233,Bob Li,bob@corp.invalid,ctrip,SHA-PEK:MU5101,2026-12-25,CN-SH,CNY,guest,500.00,0.00,100.00,600.00,direct_official',
      'ORD-2026-445566,Carol,carol@corp.invalid,airbnb,"SFO-LOFT,01",2026-12-26,US-CA-SFO,USD,guest,248.00,227.00,40.00,515.00,public_guest',
    ].join('\n');

    const baselinesJson = JSON.stringify([
      {
        merchant: 'ctrip',
        route_or_sku: 'SHA-PEK:CA1234',
        date: '2026-12-24',
        currency: 'CNY',
        baseline_source: 'direct_official',
        baseline_total_minor: 60000,
      },
      {
        merchant: 'ctrip',
        route_or_sku: 'SHA-PEK:MU5101',
        date: '2026-12-25',
        currency: 'CNY',
        baseline_source: 'direct_official',
        baseline_total_minor: 60000,
      },
      {
        merchant: 'airbnb',
        route_or_sku: 'SFO-LOFT,01',
        date: '2026-12-26',
        currency: 'USD',
        baseline_source: 'public_guest',
        baseline_total_minor: 45000,
      },
    ]);

    const bookings = parseB2bBookings(bookingsCsv);
    const baselines = parseB2bBaselines(baselinesJson);
    const report = runB2bAudit(bookings, baselines, '2026-12-22T06:00:00.000Z');

    expect(report.record_count).toBe(3);
    expect(report.pii_fields_stripped).toBe(true);
    const jsonText = JSON.stringify(report);
    expect(jsonText).not.toContain('alice@corp.invalid');
    expect(jsonText).not.toContain('Alice Zhang');
    expect(jsonText).not.toContain('998877');
    expect(jsonText).toContain('****8877');

    const ctripSummary = report.summaries.find((s) => s.merchant === 'ctrip')!;
    expect(ctripSummary.record_count).toBe(2);
    expect(ctripSummary.overpaid_count).toBe(1);
    expect(ctripSummary.total_booked_minor).toBe(146000);
    expect(ctripSummary.total_baseline_minor).toBe(120000);
    expect(ctripSummary.net_leakage_minor).toBe(26000);

    const csv = exportB2bAuditCsv(report);
    expect(csv).toContain('"SFO-LOFT,01"'); // RFC-4180 quoted comma
    expect(csv).toContain('****8877');
    expect(csv).not.toContain('alice@corp.invalid');
  });

  it('runs the compiled CLI (shared/dist/b2b-audit-cli.js) writing CSV and JSON outputs', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-b2b-'));
    try {
      const inputPath = path.join(tmpDir, 'bookings.json');
      const outDir = path.join(tmpDir, 'out');
      fs.writeFileSync(
        inputPath,
        JSON.stringify([
          {
            booking_ref: 'INV-778899',
            employee_name: 'Redacted Person',
            merchant: 'jd',
            route_or_sku: '10008899',
            currency: 'CNY',
            booked_tier: 'member_paid',
            booked_base_minor: 35200,
            booked_fees_minor: 0,
            booked_tax_minor: 0,
            booked_total_minor: 35200,
            baseline_source: 'public_guest',
            baseline_total_minor: 29900,
          },
        ]),
        'utf8',
      );
      const cliPath = path.resolve(__dirname, '../dist/b2b-audit-cli.js');
      execFileSync(process.execPath, [cliPath, '--input', inputPath, '--out-dir', outDir]);

      const outJson = JSON.parse(
        fs.readFileSync(path.join(outDir, 'b2b-audit-report.json'), 'utf8'),
      ) as { record_count: number; totals_by_currency: Array<{ net_leakage_minor: number }> };
      const outCsv = fs.readFileSync(path.join(outDir, 'b2b-audit-report.csv'), 'utf8');

      expect(outJson.record_count).toBe(1);
      expect(outJson.totals_by_currency[0]?.net_leakage_minor).toBe(5300);
      expect(outCsv).toContain('****8899');
      expect(outCsv).not.toContain('Redacted Person');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
