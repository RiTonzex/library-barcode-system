import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import {
  decodeStudentBarcode,
  getBangkokNowParts,
  getCurrentAcademicYear,
  calculateStudyYear,
} from '../api/_decoder.js';
import {
  applySecurityHeaders,
  checkRateLimit,
  getClientIp,
  isAllowedOrigin,
} from '../api/_security.js';
import scanHandler from '../api/scan.js';
import statsHandler from '../api/stats.js';
import todayCountHandler from '../api/today-count.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const sskruData = JSON.parse(
  readFileSync(join(__dirname, '../src/data/sskruPrograms.json'), 'utf-8')
);
const codeGsSource = readFileSync(
  join(__dirname, '../../google_apps_script/Code.gs'),
  'utf-8'
);

function createMockRes() {
  const headers = {};
  return {
    statusCode: 200,
    body: null,
    headers,
    setHeader(k, v) {
      headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
}

// ============================================================================
// 1. DECODER & SSKRU PROGRAMS TESTS
// ============================================================================
test('Decoder: validates all 43 programs in sskruPrograms.json', () => {
  const programCodes = Object.keys(sskruData.programs);
  assert.ok(programCodes.length >= 43, `Expected >= 43 programs, got ${programCodes.length}`);

  const { year, month } = getBangkokNowParts();
  const currentAcad = getCurrentAcademicYear(year, month);
  const yy = String(currentAcad).slice(-2);

  for (const progCode of programCodes) {
    assert.match(progCode, /^\d{4}$/, `Program code ${progCode} must be 4 digits`);
    const barcode = `${yy}1${progCode}119`;
    const res = decodeStudentBarcode(barcode);
    assert.equal(res.is_valid, true, `Expected ${barcode} (${progCode}) to be valid: ${res.error_reason}`);
    assert.equal(res.student_code, barcode);
    assert.equal(res.entry_year, `25${yy}`);
    assert.equal(res.study_year, 'ปี 1');
    assert.equal(res.degree_level, 'ภาคปกติ');
    assert.equal(res.faculty, sskruData.programs[progCode].faculty);
    assert.equal(res.department, sskruData.programs[progCode].major);
  }
});

test('Decoder: rejects invalid lengths, characters, future years, bad degree & unknown majors', () => {
  const invalidCases = [
    '',
    '   ',
    null,
    undefined,
    '681273211',        // 9 digits
    '68127321190',      // 11 digits
    '681273211A',       // letter
    '=681273211',       // formula-like
    '9912732119',       // future year 2599
    '6802732119',       // invalid degree 0
    '6852732119',       // invalid degree 5
    '6892732119',       // invalid degree 9
    '6812725160',       // faculty 27 exists, major 25 missing
    '6819932119',       // faculty 99 missing, major 32 exists
    '6819999119',       // both missing
  ];

  for (const code of invalidCases) {
    const res = decodeStudentBarcode(code);
    assert.equal(res.is_valid, false, `Expected "${code}" to be rejected`);
    assert.ok(res.error_reason && res.error_reason.length > 0, `Expected error_reason for "${code}"`);
  }
});

test('Decoder: trims whitespace & handles degree levels (1, 2, 3) and alumni study_year', () => {
  const { year, month } = getBangkokNowParts();
  const currentAcad = getCurrentAcademicYear(year, month);
  const yy = String(currentAcad).slice(-2);

  const regular = decodeStudentBarcode(`  ${yy}12732119 \r\n`);
  assert.equal(regular.is_valid, true);
  assert.equal(regular.degree_level, 'ภาคปกติ');

  const special = decodeStudentBarcode(`${yy}22732119`);
  assert.equal(special.is_valid, true);
  assert.equal(special.degree_level, 'กศ.บป.');

  const postgrad = decodeStudentBarcode(`${yy}32732119`);
  assert.equal(postgrad.is_valid, true);
  assert.equal(postgrad.degree_level, 'ปริญญาโท และ ปริญญาเอก');

  const alumni = decodeStudentBarcode('6012732119');
  assert.equal(alumni.is_valid, true);
  assert.equal(alumni.study_year, '-');
});

test('Decoder: supports external visitor codes (0001-0006 & 00005) and library staff IDs', () => {
  const expectedExternal = [
    ['0001', '0001', 'นักเรียน'],
    ['0002', '0002', 'นักศึกษาสถาบันอื่น'],
    ['0003', '0003', 'อาจารย์ / ครู'],
    ['0004', '0004', 'บุคลากรหน่วยงานภาครัฐ'],
    ['0005', '0005', 'บุคลากรภาคเอกชน'],
    ['00005', '0005', 'บุคลากรภาคเอกชน'],
    ['0006', '0006', 'ประชาชนทั่วไป'],
  ];

  for (const [input, canonical, category] of expectedExternal) {
    const res = decodeStudentBarcode(input);
    assert.equal(res.is_valid, true, `Expected external code ${input} to be valid`);
    assert.equal(res.student_code, canonical);
    assert.equal(res.study_year, 'บุคคลภายนอก');
    assert.equal(res.faculty, 'บุคคลภายนอก');
    assert.equal(res.department, category);
  }

  // Staff member ID (requires STAFF visitorType)
  const staffOk = decodeStudentBarcode('LIB042', { visitorType: 'STAFF' });
  assert.equal(staffOk.is_valid, true);
  assert.equal(staffOk.student_code, 'LIB042');
  assert.equal(staffOk.study_year, 'บุคลากร');
  assert.equal(staffOk.degree_level, 'สมาชิกห้องสมุด');

  const staffBad = decodeStudentBarcode('12', { visitorType: 'STAFF' });
  assert.equal(staffBad.is_valid, false);
});

test('Decoder: academic year & Bangkok hour 24 normalization', () => {
  assert.equal(getCurrentAcademicYear(2026, 5), 2568);
  assert.equal(getCurrentAcademicYear(2026, 6), 2569);
  assert.equal(calculateStudyYear(2569, 2569), 'ปี 1');
  assert.equal(calculateStudyYear(2566, 2569), 'ปี 4');
  assert.equal(calculateStudyYear(2565, 2569), '-');

  // Midnight in Bangkok (17:00 UTC)
  const bkkMidnight = getBangkokNowParts(new Date('2026-06-01T17:00:00.000Z'));
  assert.ok(!bkkMidnight.timeStr.startsWith('24:'), `Time must not start with 24:, got ${bkkMidnight.timeStr}`);
  assert.equal(bkkMidnight.dateStr, '2026-06-02');
});

// ============================================================================
// 2. SECURITY & RATE LIMITING TESTS
// ============================================================================
test('Security: headers, client IP, and origin checks', () => {
  const res = createMockRes();
  applySecurityHeaders(res);
  assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(res.headers['X-Frame-Options'], 'DENY');
  assert.equal(res.headers['Cache-Control'], 'no-store');

  assert.equal(getClientIp({ headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' } }), '203.0.113.5');
  assert.equal(getClientIp({ headers: {}, socket: { remoteAddress: '127.0.0.1' } }), '127.0.0.1');

  // Non-browser hardware client (no Origin header) must be allowed
  assert.equal(isAllowedOrigin({ headers: { host: 'library-barcode-system.vercel.app' } }), true);
  // Same-origin & localhost allowed
  assert.equal(isAllowedOrigin({ headers: { origin: 'https://library-barcode-system.vercel.app', host: 'library-barcode-system.vercel.app' } }), true);
  assert.equal(isAllowedOrigin({ headers: { origin: 'http://localhost:5173', host: 'localhost:5173' } }), true);
  // Cross-site evil origin blocked
  assert.equal(isAllowedOrigin({ headers: { origin: 'https://evil-attacker.example', host: 'library-barcode-system.vercel.app' } }), false);
  assert.equal(isAllowedOrigin({ headers: { origin: 'not-a-valid-url', host: 'library-barcode-system.vercel.app' } }), false);
});

test('Security: sliding-window rate limiter enforces maxRequests per IP & bucket', () => {
  const ip = '198.51.100.42';
  for (let i = 0; i < 5; i++) {
    assert.equal(checkRateLimit(ip, 'test_bucket', 5, 10000), true);
  }
  assert.equal(checkRateLimit(ip, 'test_bucket', 5, 10000), false);
  // Different bucket for same IP is independent
  assert.equal(checkRateLimit(ip, 'other_bucket', 5, 10000), true);
});

// ============================================================================
// 3. SERVERLESS API HANDLERS (scan, stats, today-count)
// ============================================================================
test('API /api/scan: validates method, origin, JSON, invalid code, and GAS forwarding', async () => {
  const prevWebhook = process.env.GAS_WEBHOOK_URL;
  const prevSecret = process.env.GAS_API_SECRET;
  const origFetch = globalThis.fetch;

  try {
    // Method guard
    const res405 = createMockRes();
    await scanHandler({ method: 'GET', headers: {} }, res405);
    assert.equal(res405.statusCode, 405);

    // Origin guard
    const res403 = createMockRes();
    await scanHandler({ method: 'POST', headers: { origin: 'https://evil.com', host: 'library-barcode-system.vercel.app' }, body: {} }, res403);
    assert.equal(res403.statusCode, 403);

    // Bad JSON
    const res400 = createMockRes();
    await scanHandler({ method: 'POST', headers: { 'x-forwarded-for': '10.1.1.1' }, body: '{bad-json' }, res400);
    assert.equal(res400.statusCode, 400);

    // Invalid barcode must return 200 INVALID without calling fetch
    let fetchCalled = false;
    globalThis.fetch = async () => {
      fetchCalled = true;
      throw new Error('fetch should not be called');
    };
    process.env.GAS_WEBHOOK_URL = 'https://script.google.com/macros/s/test/exec';
    process.env.GAS_API_SECRET = 'secret-xyz';

    const resInvalid = createMockRes();
    await scanHandler({ method: 'POST', headers: { 'x-forwarded-for': '10.1.1.2' }, body: { barcode: '6812725160' } }, resInvalid);
    assert.equal(resInvalid.statusCode, 200);
    assert.equal(resInvalid.body.status, 'INVALID');
    assert.equal(fetchCalled, false);

    // Valid barcode forwards to GAS with secret
    let capturedBody = null;
    globalThis.fetch = async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'SUCCESS', today_unique_students: 42 }),
      };
    };

    const resValid = createMockRes();
    await scanHandler({ method: 'POST', headers: { 'x-forwarded-for': '10.1.1.3' }, body: { barcode: '6812732119' } }, resValid);
    assert.equal(resValid.statusCode, 200);
    assert.equal(resValid.body.status, 'RECORDED');
    assert.equal(resValid.body.today_unique_students, 42);
    assert.equal(capturedBody.action, 'APPEND_LOG');
    assert.equal(capturedBody.secret, 'secret-xyz');
    assert.equal(capturedBody.data.student_code, '6812732119');

    // GAS error returns 502
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ status: 'ERROR', message: 'Unauthorized' }),
    });
    const res502 = createMockRes();
    await scanHandler({ method: 'POST', headers: { 'x-forwarded-for': '10.1.1.4' }, body: { barcode: '6812732119' } }, res502);
    assert.equal(res502.statusCode, 502);
  } finally {
    process.env.GAS_WEBHOOK_URL = prevWebhook;
    process.env.GAS_API_SECRET = prevSecret;
    globalThis.fetch = origFetch;
  }
});

test('API /api/stats & /api/today-count: unconfigured, success, and fallback', async () => {
  const prevWebhook = process.env.GAS_WEBHOOK_URL;
  const prevSecret = process.env.GAS_API_SECRET;
  const origFetch = globalThis.fetch;

  try {
    delete process.env.GAS_WEBHOOK_URL;
    delete process.env.GAS_API_SECRET;

    const rStatsUnconf = createMockRes();
    await statsHandler({ method: 'GET', headers: { 'x-forwarded-for': '10.2.1.1' } }, rStatsUnconf);
    assert.equal(rStatsUnconf.statusCode, 200);
    assert.equal(rStatsUnconf.body.configured, false);
    assert.equal(rStatsUnconf.body.stats.today_unique_students, 0);

    const rCountUnconf = createMockRes();
    await todayCountHandler({ method: 'GET', headers: { 'x-forwarded-for': '10.2.1.2' } }, rCountUnconf);
    assert.equal(rCountUnconf.statusCode, 200);
    assert.equal(rCountUnconf.body.configured, false);

    // Configured + success
    process.env.GAS_WEBHOOK_URL = 'https://script.google.com/macros/s/test/exec';
    process.env.GAS_API_SECRET = 'sec123';
    globalThis.fetch = async (url) => {
      const u = new URL(url);
      if (u.searchParams.get('action') === 'dashboard') {
        assert.equal(u.searchParams.get('secret'), 'sec123');
        return {
          ok: true,
          json: async () => ({
            stats: { today_unique_students: 17, today_total_scans: 20 },
            recent_logs: [{ id: 2, student_code: '6812732119' }],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ today_unique_students: 17 }),
      };
    };

    const rStatsOk = createMockRes();
    await statsHandler({ method: 'GET', headers: { 'x-forwarded-for': '10.2.1.3' } }, rStatsOk);
    assert.equal(rStatsOk.statusCode, 200);
    assert.equal(rStatsOk.body.configured, true);
    assert.equal(rStatsOk.body.stats.today_unique_students, 17);
    assert.equal(rStatsOk.body.recent_logs.length, 1);

    const rCountOk = createMockRes();
    await todayCountHandler({ method: 'GET', headers: { 'x-forwarded-for': '10.2.1.4' } }, rCountOk);
    assert.equal(rCountOk.statusCode, 200);
    assert.equal(rCountOk.body.today_unique_students, 17);
  } finally {
    process.env.GAS_WEBHOOK_URL = prevWebhook;
    process.env.GAS_API_SECRET = prevSecret;
    globalThis.fetch = origFetch;
  }
});

// ============================================================================
// 4. GOOGLE APPS SCRIPT (Code.gs) SANITIZATION & SECURITY TESTS
// ============================================================================
test('Google Apps Script: verifyRequestSecret_, sanitizeCellValue_, parseTimestampToIso_', () => {
  let mockSecret = '';
  const sandbox = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k === 'API_SECRET' ? mockSecret : ''),
      }),
    },
    Utilities: {
      formatDate: (d) => d.toISOString().slice(0, 10),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({ setMimeType: () => txt }),
    },
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }),
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: () => null }),
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(codeGsSource, sandbox);

  // Formula injection protection
  assert.equal(sandbox.sanitizeCellValue_('=CMD()'), "'=CMD()");
  assert.equal(sandbox.sanitizeCellValue_('+SUM(A1)'), "'+SUM(A1)");
  assert.equal(sandbox.sanitizeCellValue_('@IMPORTXML()'), "'@IMPORTXML()");
  assert.equal(sandbox.sanitizeCellValue_('-1+1'), "'-1+1");
  assert.equal(sandbox.sanitizeCellValue_('-'), '-');
  assert.equal(sandbox.sanitizeCellValue_('ปี 1'), 'ปี 1');

  // Secret verification
  mockSecret = '';
  assert.equal(sandbox.verifyRequestSecret_('anything'), true);
  mockSecret = 'my-super-secret';
  assert.equal(sandbox.verifyRequestSecret_('my-super-secret'), true);
  assert.equal(sandbox.verifyRequestSecret_('wrong'), false);
  assert.equal(sandbox.verifyRequestSecret_('my-super-secreX'), false);

  // Timestamp parsing
  const parsed = sandbox.parseTimestampToIso_('2026-12-31 14:25:00');
  assert.equal(parsed.dayStr, '2026-12-31');
  assert.equal(parsed.hourNum, 14);
  assert.equal(parsed.iso, '2026-12-31T14:25:00+07:00');
});
