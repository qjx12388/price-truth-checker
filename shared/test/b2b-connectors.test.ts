import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runB2bAudit } from '../src/b2b-audit.js';
import {
  concurCsvNormalizer,
  navanCsvNormalizer,
  normalizeB2bBookings,
} from '../src/b2b-connectors/index.js';

const CONCUR_CSV = [
  'Record Locator,Employee Name,Employee ID,Email,Phone,Card Last4,Passport,Frequent Flyer ID,Cost Center,Vendor Name,Origin,Destination,Departure Date,Base Fare,Taxes/Fees,Total Paid,Currency,Cabin Class,Direct Baseline',
  'CNCR-991122,Alice Zhang,EMP-404,alice@corp.invalid,+1-415-555-0199,4242,E98765432,CA889900,CC-ENG,Ctrip Corporate,SHA,PEK,2026-12-24,720.00,100.00,820.00,CNY,Economy,600.00',
  'CNCR-334455,Bob Li,EMP-505,bob@corp.invalid,+86-13800138000,1111,E11223344,MU776655,CC-SALES,Airline Direct,SHA,PEK,2026-12-25,500.00,100.00,600.00,CNY,Economy,600.00',
].join('\n');

const NAVAN_CSV = [
  'Booking ID,employee_name,email,phone,card_last4,passport,frequent_flyer_id,Custom Note,Provider,Route,Departure,Net Fare,Fees,Taxes,Total,Policy Benchmark,Currency',
  'NVN-887766,Carol Chen,carol@corp.invalid,555-0100,9876,P55443322,UA123456,VIP secret note,Airbnb,SFO→NYC,2026-12-28,300.00,120.00,45.00,465.00,400.00,USD',
  'NVN-112299,David Wu,david@corp.invalid,555-0101,6543,P99887766,DL654321,Other note,Best Buy,SFO→NYC,2026-12-29,200.00,0.00,18.00,218.00,218.00,USD',
].join('\n');

const PII_VALUES = [
  'Alice Zhang',
  'EMP-404',
  'alice@corp.invalid',
  '+1-415-555-0199',
  '4242',
  'E98765432',
  'CA889900',
  'CC-ENG',
  'Bob Li',
  'bob@corp.invalid',
  '13800138000',
  'Carol Chen',
  'carol@corp.invalid',
  '555-0100',
  '9876',
  'P55443322',
  'UA123456',
  'VIP secret note',
  'David Wu',
  '991122',
  '887766',
];

describe('shared/b2b-connectors — D05-4 Concur, Navan & generic PII-stripping alpha', () => {
  it('normalizes SAP Concur CSV with strict column allow-list & exact integer leakage math', () => {
    expect(concurCsvNormalizer.canParse(CONCUR_CSV)).toBe(true);
    const res = normalizeB2bBookings(CONCUR_CSV, 'auto');
    expect(res.sourceFormat).toBe('concur_csv');
    expect(res.skippedRows).toBe(0);
    expect(res.bookings).toHaveLength(2);
    expect(res.bookings[0]?.routeOrSku).toBe('SHA-PEK:2026-12-24:ECONOMY');
    expect(res.strippedPiiColumns).toEqual(
      expect.arrayContaining([
        'employee_name',
        'employee_id',
        'email',
        'phone',
        'card_last4',
        'passport',
        'frequent_flyer_id',
        'cost_center',
      ]),
    );

    const report = runB2bAudit(res.bookings);
    expect(report.pii_fields_stripped).toBe(true);
    expect(report.totals_by_currency[0]?.total_booked_minor).toBe(142000);
    expect(report.totals_by_currency[0]?.total_baseline_minor).toBe(120000);
    expect(report.totals_by_currency[0]?.net_leakage_minor).toBe(22000);

    const serialized = JSON.stringify(report);
    for (const secret of PII_VALUES) {
      expect(serialized).not.toContain(secret);
    }
    expect(serialized).toContain('****1122');
  });

  it('normalizes Navan CSV mapping Policy Benchmark to contract_benchmark and strips custom PII columns', () => {
    expect(navanCsvNormalizer.canParse(NAVAN_CSV)).toBe(true);
    const res = normalizeB2bBookings(NAVAN_CSV, 'auto');
    expect(res.sourceFormat).toBe('navan_csv');
    expect(res.bookings).toHaveLength(2);
    expect(res.bookings[0]?.baselineSource).toBe('contract_benchmark');
    expect(res.bookings[0]?.baselineTotalMinor).toBe(40000);
    expect(res.bookings[0]?.merchant).toBe('airbnb');
    expect(res.strippedPiiColumns).toEqual(
      expect.arrayContaining([
        'employee_name',
        'email',
        'phone',
        'card_last4',
        'passport',
        'frequent_flyer_id',
        'custom_note',
      ]),
    );

    const report = runB2bAudit(res.bookings);
    expect(report.totals_by_currency[0]?.net_leakage_minor).toBe(6500); // $465 - $400
    const serialized = JSON.stringify(report);
    for (const secret of PII_VALUES) {
      expect(serialized).not.toContain(secret);
    }
  });

  it('wraps generic CSV and JSON formats via normalizeB2bBookings and strips unknown fields', () => {
    const genericJson = JSON.stringify([
      {
        booking_ref: 'ORD-100200',
        employee_name: 'Alice Zhang',
        email: 'alice@corp.invalid',
        merchant: 'jd',
        route_or_sku: 'SKU-5566',
        currency: 'CNY',
        booked_base_minor: 30000,
        booked_total_minor: 33000,
        baseline_total_minor: 29900,
      },
    ]);
    const res = normalizeB2bBookings(genericJson, 'generic');
    expect(res.sourceFormat).toBe('generic_json');
    expect(res.bookings).toHaveLength(1);
    expect(res.strippedPiiColumns).toEqual(['email', 'employee_name']);
    expect(JSON.stringify(res.bookings)).not.toContain('alice@corp.invalid');
  });

  it('runs upgraded CLI with --provider concur|navan printing PII-free executive summary', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-b2b-conn-'));
    try {
      const concurPath = path.join(tmpDir, 'concur.csv');
      const navanPath = path.join(tmpDir, 'navan.csv');
      const outConcur = path.join(tmpDir, 'out-concur');
      const outNavan = path.join(tmpDir, 'out-navan');
      fs.writeFileSync(concurPath, CONCUR_CSV, 'utf8');
      fs.writeFileSync(navanPath, NAVAN_CSV, 'utf8');

      const cliPath = path.resolve(__dirname, '../dist/b2b-audit-cli.js');
      const stdoutConcur = execFileSync(
        process.execPath,
        [cliPath, '--provider', 'concur', '--input', concurPath, '--out-dir', outConcur, '--format', 'both'],
        { encoding: 'utf8' },
      );
      expect(stdoutConcur).toContain('Executive Leakage Summary');
      expect(stdoutConcur).toContain('pii_fields_stripped: true');
      expect(stdoutConcur).toContain('source_format: concur_csv');
      expect(stdoutConcur).toContain('¥220.00');
      for (const secret of PII_VALUES) {
        expect(stdoutConcur).not.toContain(secret);
      }

      const stdoutNavan = execFileSync(
        process.execPath,
        [cliPath, '--provider', 'navan', '--input', navanPath, '--out-dir', outNavan, '--format', 'both'],
        { encoding: 'utf8' },
      );
      expect(stdoutNavan).toContain('source_format: navan_csv');
      expect(stdoutNavan).toContain('$65.00');
      const csvOut = fs.readFileSync(path.join(outNavan, 'b2b-audit-report.csv'), 'utf8');
      const jsonOut = fs.readFileSync(path.join(outNavan, 'b2b-audit-report.json'), 'utf8');
      for (const secret of PII_VALUES) {
        expect(csvOut).not.toContain(secret);
        expect(jsonOut).not.toContain(secret);
        expect(stdoutNavan).not.toContain(secret);
      }

      const helpOut = execFileSync(process.execPath, [cliPath, '--help'], {
        encoding: 'utf8',
      });
      expect(helpOut).toContain('Usage: b2b-audit');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
