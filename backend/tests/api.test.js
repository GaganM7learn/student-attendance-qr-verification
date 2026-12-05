import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import ExcelJS from 'exceljs';
import { createVercelHandler } from '../../api/index.js';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { DEFAULT_HOST_ACCOUNTS, hashPassword } from '../src/config/hosts.js';
import { createLocalFileRepository } from '../src/db/localFileRepository.js';
import { createSupabaseRepository } from '../src/db/repository.js';
import { filterAndPaginateStudents } from '../src/services/studentQuery.js';
import {
  BRANCH_OPTIONS,
  SECTION_OPTIONS,
} from '../src/services/validation.js';
import { buildStudentQrPayload, parseAndVerifyStudentQrPayload } from '../src/services/qrService.js';

async function createInMemoryRepository() {
  const hosts = new Map();
  for (let i = 0; i < DEFAULT_HOST_ACCOUNTS.length; i += 1) {
    const h = DEFAULT_HOST_ACCOUNTS[i];
    hosts.set(h.email.toLowerCase(), {
      id: `host-${i + 1}`,
      email: h.email.toLowerCase(),
      display_name: h.displayName,
      password_hash: await hashPassword(h.password),
      role: h.role,
      is_active: true,
    });
  }

  const students = [];
  const pendingPasses = new Map();
  const settings = new Map();
  let nextSerial = 1;

  return {
    isConfigured: () => true,

    async findHostByEmail(email) {
      return hosts.get(email.toLowerCase().trim()) || null;
    },

    async touchHostLastLogin() {},

    async upsertHostAccounts(records = []) {
      for (const rec of records) {
        hosts.set(rec.email.toLowerCase(), {
          id: `host-${hosts.size + 1}`,
          email: rec.email.toLowerCase(),
          display_name: rec.display_name,
          password_hash: rec.password_hash,
          role: rec.role || 'host',
          is_active: rec.is_active !== false,
        });
      }
      return Array.from(hosts.values());
    },

    async findStudentByRollNumber(rollNumber) {
      const upper = rollNumber.toUpperCase().trim();
      return students.find((s) => s.roll_number === upper) || null;
    },

    async createPendingPass({ passToken, fullName, rollNumber, email, section, branch, expiresAt }) {
      const row = {
        id: `pass-${pendingPasses.size + 1}`,
        pass_token: passToken,
        full_name: fullName,
        roll_number: rollNumber,
        email,
        section,
        branch,
        status: 'pending',
        accepted_by: null,
        rejected_by: null,
        serial_number: null,
        created_at: new Date().toISOString(),
        expires_at: expiresAt,
      };
      pendingPasses.set(passToken, row);
      return row;
    },

    async getPendingPassByToken(passToken) {
      return pendingPasses.get(passToken) || null;
    },

    async acceptStudentPass(passToken, hostEmail) {
      const pass = pendingPasses.get(passToken);
      if (!pass) {
        return { ok: false, code: 'NOT_FOUND', error: 'Student QR pass not found.' };
      }
      if (pass.status === 'accepted') {
        return {
          ok: false,
          code: 'ALREADY_ACCEPTED',
          acceptedBy: pass.accepted_by,
          serialNumber: pass.serial_number,
          error: `Already accepted by ${pass.accepted_by}`,
        };
      }
      if (pass.status === 'rejected') {
        return { ok: false, code: 'ALREADY_REJECTED', error: 'This QR pass was already declined.' };
      }
      if (pass.status === 'expired' || (pass.expires_at && new Date(pass.expires_at).getTime() <= Date.now())) {
        pass.status = 'expired';
        return { ok: false, code: 'EXPIRED', error: 'This QR pass has expired.' };
      }

      const student = {
        id: `student-${nextSerial}`,
        serial_number: nextSerial,
        full_name: pass.full_name,
        roll_number: pass.roll_number,
        email: pass.email,
        section: pass.section,
        branch: pass.branch,
        accepted_by: hostEmail.toLowerCase(),
        registered_at: new Date().toISOString(),
      };
      nextSerial += 1;
      students.push(student);

      pass.status = 'accepted';
      pass.accepted_by = student.accepted_by;
      pass.serial_number = student.serial_number;

      return { ok: true, code: 'ACCEPTED', student };
    },

    async rejectStudentPass(passToken, hostEmail) {
      const pass = pendingPasses.get(passToken);
      if (!pass) {
        return { ok: false, code: 'NOT_FOUND', error: 'Student QR pass not found.' };
      }
      if (pass.status === 'accepted') {
        return { ok: false, code: 'ALREADY_ACCEPTED', error: 'Cannot decline an already accepted student.' };
      }
      pass.status = 'rejected';
      pass.rejected_by = hostEmail.toLowerCase();
      return { ok: true, code: 'REJECTED', status: 'rejected' };
    },

    async getSummaryStats() {
      const now = Date.now();
      return {
        totalStudents: students.length,
        cseStudents: students.filter((s) => s.branch === 'CSE').length,
        aimlStudents: students.filter((s) => s.branch === 'AI/ML').length,
        otherBranchStudents: students.filter((s) => s.branch !== 'CSE' && s.branch !== 'AI/ML').length,
        pendingCount: Array.from(pendingPasses.values()).filter(
          (p) => p.status === 'pending' && (!p.expires_at || new Date(p.expires_at).getTime() > now)
        ).length,
      };
    },

    async queryStudents(params) {
      return filterAndPaginateStudents(students, params);
    },

    async fetchAllStudentsForExport() {
      return [...students].sort((a, b) => a.serial_number - b.serial_number);
    },

    async getSetting(key) {
      return settings.get(key) || null;
    },

    async setSetting(key, value, updatedBy) {
      const row = { key, value, updated_by: updatedBy, updated_at: new Date().toISOString() };
      settings.set(key, row);
      return row;
    },
  };
}

class TestClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
    this.csrfToken = '';
  }

  captureCookies(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const line of setCookies) {
      const firstPart = line.split(';')[0];
      const eqIdx = firstPart.indexOf('=');
      if (eqIdx <= 0) continue;
      const name = firstPart.slice(0, eqIdx).trim();
      const val = decodeURIComponent(firstPart.slice(eqIdx + 1).trim());
      if (val === '' || /Max-Age=0/i.test(line)) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('; ');
  }

  async request(path, { method = 'GET', body, csrf = false, raw = false } = {}) {
    const headers = {};
    const cookieStr = this.cookieHeader();
    if (cookieStr) headers.Cookie = cookieStr;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (csrf && this.csrfToken) headers['X-CSRF-Token'] = this.csrfToken;

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.captureCookies(res);

    if (raw) {
      const buf = Buffer.from(await res.arrayBuffer());
      return { status: res.status, headers: res.headers, buffer: buf };
    }

    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (data?.csrfToken) {
      this.csrfToken = data.csrfToken;
    }
    return { status: res.status, headers: res.headers, data };
  }

  async initCsrf() {
    const res = await this.request('/api/csrf-token');
    assert.equal(res.status, 200);
    assert.ok(res.data.csrfToken);
    return res.data.csrfToken;
  }

  async login(email, password) {
    await this.initCsrf();
    return this.request('/api/admin/login', {
      method: 'POST',
      csrf: true,
      body: { email, password },
    });
  }
}

async function startTestServer() {
  const config = loadConfig({
    nodeEnv: 'test',
    supabaseUrl: 'https://kiqardymrpgqogusofgq.supabase.co',
    supabaseServiceRoleKey: 'test-service-key',
    sessionSecret: 'test-session-secret-that-is-very-secure-1234',
    qrSigningSecret: 'test-qr-secret-that-is-very-secure-5678',
    csrfSecret: 'test-csrf-secret-that-is-very-secure-9012',
  });
  const repo = await createInMemoryRepository();
  const { app, sseHub } = createApp({ config, repo });
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen({ port: 0, host: '127.0.0.1', backlog: 4096 }, resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    config,
    repo,
    close: async () => {
      sseHub.closeAll();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test('Registration validation, QR pass generation, host scan verify/accept, and status polling', async () => {
  const srv = await startTestServer();
  try {
    const studentClient = new TestClient(srv.baseUrl);
    const hostClient = new TestClient(srv.baseUrl);

    // 1. Validation check
    const badRes = await studentClient.request('/api/registrations', {
      method: 'POST',
      body: {
        fullName: 'A',
        rollNumber: 'bad roll!',
        email: 'not-an-email',
        section: 'Z',
        branch: 'UNKNOWN',
      },
    });
    assert.equal(badRes.status, 400);
    assert.ok(badRes.data.errors.fullName);
    assert.ok(badRes.data.errors.rollNumber);
    assert.ok(badRes.data.errors.email);
    assert.ok(badRes.data.errors.section);
    assert.ok(badRes.data.errors.branch);

    // 2. Valid registration produces QR pass
    const regRes = await studentClient.request('/api/registrations', {
      method: 'POST',
      body: {
        fullName: 'Aarav Sharma',
        rollNumber: '24cs001',
        email: 'AARAV@NXGEN.EDU',
        section: 'A',
        branch: 'CSE',
      },
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.data.status, 'pending');
    assert.equal(regRes.data.registration.rollNumber, '24CS001');
    assert.equal(regRes.data.registration.email, 'aarav@nxgen.edu');
    assert.match(regRes.data.qrDataUrl, /^data:image\/png;base64,/);

    // 3. Poll status -> pending
    const statusPending = await studentClient.request(
      `/api/registrations/status/${regRes.data.passToken}`
    );
    assert.equal(statusPending.status, 200);
    assert.equal(statusPending.data.status, 'pending');
    assert.equal(statusPending.data.serialNumber, null);

    // 4. Unauthenticated host route rejected
    const unauthStudents = await hostClient.request('/api/admin/students');
    assert.equal(unauthStudents.status, 401);

    // 5. No CSRF rejection even if client omits or has mismatched CSRF header/cookie
    const loginWithoutCsrf = await hostClient.request('/api/admin/login', {
      method: 'POST',
      body: { email: 'host1@nxgen.edu', password: 'NxgenHost01@2026' },
    });
    assert.equal(loginWithoutCsrf.status, 200);
    assert.equal(loginWithoutCsrf.data.authenticated, true);
    assert.equal(loginWithoutCsrf.data.admin.email, 'host1@nxgen.edu');

    // Also verify /api/csrf-token still returns a token for frontend compatibility
    const csrfRes = await hostClient.initCsrf();
    assert.ok(csrfRes);

    // 7. Tampered QR rejected safely
    const badQrRes = await hostClient.request('/api/admin/scan/verify', {
      method: 'POST',
      csrf: true,
      body: { qrData: 'https://evil.example.com/random' },
    });
    assert.equal(badQrRes.status, 400);

    // 8. Verify real signed QR payload
    const qrText = buildStudentQrPayload(regRes.data.passToken, srv.config.qrSigningSecret);
    const parsedCheck = parseAndVerifyStudentQrPayload(qrText, srv.config.qrSigningSecret);
    assert.equal(parsedCheck.valid, true);

    const verifyRes = await hostClient.request('/api/admin/scan/verify', {
      method: 'POST',
      csrf: true,
      body: { qrData: qrText },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.status, 'pending');
    assert.equal(verifyRes.data.alreadyRegistered, false);
    assert.equal(verifyRes.data.student.fullName, 'Aarav Sharma');
    assert.equal(verifyRes.data.student.rollNumber, '24CS001');

    // 9. Accept student
    const acceptRes = await hostClient.request('/api/admin/scan/accept', {
      method: 'POST',
      csrf: true,
      body: { passToken: verifyRes.data.passToken },
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.data.ok, true);
    assert.equal(acceptRes.data.student.serial_number, 1);
    assert.equal(acceptRes.data.student.accepted_by, 'host1@nxgen.edu');

    // 10. Student poll now shows accepted with serial #1
    const statusAccepted = await studentClient.request(
      `/api/registrations/status/${regRes.data.passToken}`
    );
    assert.equal(statusAccepted.status, 200);
    assert.equal(statusAccepted.data.status, 'accepted');
    assert.equal(statusAccepted.data.serialNumber, 1);

    // 11. Duplicate student registration (exact same roll/data) allowed unlimited times
    const dupRegRes = await studentClient.request('/api/registrations', {
      method: 'POST',
      body: {
        fullName: 'Aarav Sharma',
        rollNumber: '24CS001',
        email: 'aarav@nxgen.edu',
        section: 'A',
        branch: 'CSE',
      },
    });
    assert.equal(dupRegRes.status, 201);

    const dupVerify = await hostClient.request('/api/admin/scan/verify', {
      method: 'POST',
      csrf: true,
      body: { qrData: buildStudentQrPayload(dupRegRes.data.passToken, srv.config.qrSigningSecret) },
    });
    assert.equal(dupVerify.status, 200);
    assert.equal(dupVerify.data.alreadyRegistered, false);

    const dupAccept = await hostClient.request('/api/admin/scan/accept', {
      method: 'POST',
      csrf: true,
      body: { passToken: dupVerify.data.passToken },
    });
    assert.equal(dupAccept.status, 200);
    assert.equal(dupAccept.data.student.serial_number, 2);
    assert.equal(dupAccept.data.student.roll_number, '24CS001');
  } finally {
    await srv.close();
  }
});

test('All 30 host accounts authenticate and concurrent host scans remain atomic without race conditions', async () => {
  const srv = await startTestServer();
  try {
    // Verify all 30 host accounts can log in concurrently
    const hostClients = await Promise.all(
      DEFAULT_HOST_ACCOUNTS.map(async (account) => {
        const client = new TestClient(srv.baseUrl);
        const res = await client.login(account.email, account.password);
        assert.equal(res.status, 200, `Login failed for ${account.email}`);
        assert.equal(res.data.admin.email, account.email);
        return client;
      })
    );

    // Race-condition test: 10 hosts scan & try to accept the SAME student pass simultaneously
    const raceStudent = await new TestClient(srv.baseUrl).request('/api/registrations', {
      method: 'POST',
      body: {
        fullName: 'Race Test Student',
        rollNumber: '24RACE01',
        email: 'race@nxgen.edu',
        section: 'B',
        branch: 'AI/ML',
      },
    });
    assert.equal(raceStudent.status, 201);

    const raceResults = await Promise.all(
      hostClients.slice(0, 10).map((client) =>
        client.request('/api/admin/scan/accept', {
          method: 'POST',
          csrf: true,
          body: { passToken: raceStudent.data.passToken },
        })
      )
    );

    const successes = raceResults.filter((r) => r.status === 200);
    const conflicts = raceResults.filter((r) => r.status === 409);
    assert.equal(successes.length, 1);
    assert.equal(conflicts.length, 9);

    // Concurrency burst: 30 distinct students accepted simultaneously by all 30 hosts
    const branches = ['CSD', 'AI/ML', 'ECE', 'ICB', 'MECH', 'CCE', 'CSE'];
    const passes = await Promise.all(
      hostClients.map((_, idx) =>
        new TestClient(srv.baseUrl).request('/api/registrations', {
          method: 'POST',
          body: {
            fullName: `Student ${idx + 1}`,
            rollNumber: `24BURST${String(idx + 1).padStart(2, '0')}`,
            email: `student${idx + 1}@nxgen.edu`,
            section: SECTION_OPTIONS[idx % SECTION_OPTIONS.length],
            branch: branches[idx % branches.length],
          },
        })
      )
    );
    for (const p of passes) assert.equal(p.status, 201);

    const burstAccepts = await Promise.all(
      hostClients.map((client, idx) =>
        client.request('/api/admin/scan/accept', {
          method: 'POST',
          csrf: true,
          body: { passToken: passes[idx].data.passToken },
        })
      )
    );

    const serials = new Set();
    for (const res of burstAccepts) {
      assert.equal(res.status, 200);
      serials.add(res.data.student.serial_number);
    }
    assert.equal(serials.size, 30);

    // Unified dashboard stats reflect all 31 accepted students
    const dash = await hostClients[0].request('/api/admin/students?limit=50');
    assert.equal(dash.status, 200);
    assert.equal(dash.data.stats.totalStudents, 31);
    assert.equal(dash.data.excelSync.storageMode, 'supabase');
    assert.equal(dash.data.excelSync.ephemeralStorage, false);
    assert.equal(dash.data.excelSync.recordCount, 31);

    // Unified 1.xlsx download contains all 31 records
    const xlsxRes = await hostClients[15].request('/api/admin/excel/download', { raw: true });
    assert.equal(xlsxRes.status, 200);
    assert.match(
      xlsxRes.headers.get('content-type'),
      /spreadsheetml\.sheet/
    );

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxRes.buffer);
    const sheet = wb.getWorksheet('Registered Students');
    assert.ok(sheet);
    assert.equal(sheet.rowCount, 32); // 1 header + 31 students

    // CSV download option also works
    const csvRes = await hostClients[0].request('/api/admin/excel/download?format=csv', { raw: true });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type'), /text\/csv/);

    // Portal QR config & download
    const regenQr = await hostClients[0].request('/api/admin/qr/regenerate', {
      method: 'POST',
      csrf: true,
      body: { url: 'https://nxgen-event.vercel.app' },
    });
    assert.equal(regenQr.status, 200);
    assert.equal(regenQr.data.isLocalhost, false);

    const otherHostQr = await hostClients[29].request('/api/admin/qr');
    assert.equal(otherHostQr.status, 200);
    assert.equal(otherHostQr.data.url, 'https://nxgen-event.vercel.app');

    const qrPng = await hostClients[0].request('/api/admin/qr/download', { raw: true });
    assert.equal(qrPng.status, 200);
    assert.equal(qrPng.headers.get('content-type'), 'image/png');
    assert.ok(qrPng.buffer.length > 100);
  } finally {
    await srv.close();
  }
});

test('Declining a student pass and rejecting malformed/non-JSON payloads cleanly without crashes', async () => {
  const srv = await startTestServer();
  try {
    const student = new TestClient(srv.baseUrl);
    const host = new TestClient(srv.baseUrl);
    await host.login('host2@nxgen.edu', 'NxgenHost02@2026');

    const reg = await student.request('/api/registrations', {
      method: 'POST',
      body: {
        fullName: 'Decline Check',
        rollNumber: '24DEC01',
        email: 'dec@nxgen.edu',
        section: 'C',
        branch: 'ECE',
      },
    });
    assert.equal(reg.status, 201);

    const rejectRes = await host.request('/api/admin/scan/reject', {
      method: 'POST',
      csrf: true,
      body: { passToken: reg.data.passToken },
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.data.status, 'rejected');

    const statusRes = await student.request(`/api/registrations/status/${reg.data.passToken}`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.status, 'rejected');

    // Accepting after decline returns 409 cleanly
    const acceptAfterReject = await host.request('/api/admin/scan/accept', {
      method: 'POST',
      csrf: true,
      body: { passToken: reg.data.passToken },
    });
    assert.equal(acceptAfterReject.status, 409);

    // Unknown API route returns JSON 404
    const notFound = await student.request('/api/does-not-exist');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.data.code, 'NOT_FOUND');
  } finally {
    await srv.close();
  }
});

test('Unlimited rows, unlimited scans (>1,200 students), no rate limits, and zero CSRF errors', async () => {
  const srv = await startTestServer();
  try {
    const host = new TestClient(srv.baseUrl);
    await host.login('host3@nxgen.edu', 'NxgenHost03@2026');

    const total = 1250;
    const batchSize = 50;
    for (let start = 0; start < total; start += batchSize) {
      const chunkPromises = [];
      for (let i = start; i < start + batchSize; i += 1) {
        chunkPromises.push(
          (async () => {
            const student = new TestClient(srv.baseUrl);
            const reg = await student.request('/api/registrations', {
              method: 'POST',
              body: {
                fullName: `Unlimited Student ${i + 1}`,
                rollNumber: `24UNLIM${i + 1}`,
                email: `student${i + 1}@nxgen.edu`,
                section: SECTION_OPTIONS[i % SECTION_OPTIONS.length],
                branch: BRANCH_OPTIONS[i % BRANCH_OPTIONS.length],
              },
            });
            assert.equal(reg.status, 201);
            assert.equal(reg.data.expiresAt, null);

            // Deliberately call scan/accept WITHOUT X-CSRF-Token header to prove no CSRF error
            const accept = await host.request('/api/admin/scan/accept', {
              method: 'POST',
              csrf: false,
              body: { passToken: reg.data.passToken },
            });
            assert.equal(accept.status, 200);
          })()
        );
      }
      await Promise.all(chunkPromises);
    }

    // Query with limit=0 and limit=all (no 100-row cap)
    const allZero = await host.request('/api/admin/students?limit=0');
    assert.equal(allZero.status, 200);
    assert.equal(allZero.data.students.length, total);
    assert.equal(allZero.data.pagination.totalItems, total);

    const allWord = await host.request('/api/admin/students?limit=all');
    assert.equal(allWord.status, 200);
    assert.equal(allWord.data.students.length, total);

    // Export 1.xlsx contains all 1,250 rows (+1 header)
    const xlsxRes = await host.request('/api/admin/excel/download', { raw: true });
    assert.equal(xlsxRes.status, 200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxRes.buffer);
    const sheet = wb.getWorksheet('Registered Students');
    assert.equal(sheet.rowCount, total + 1);
  } finally {
    await srv.close();
  }
});

test('Supabase repository automatically paginates beyond 1,000-row PostgREST cap for unlimited export and query', async () => {
  const totalMockRows = 2350;
  const mockRows = Array.from({ length: totalMockRows }, (_, idx) => ({
    id: `id-${idx + 1}`,
    serial_number: idx + 1,
    full_name: `Student ${idx + 1}`,
    roll_number: `24SUP${idx + 1}`,
    email: `s${idx + 1}@nxgen.edu`,
    section: 'A',
    branch: 'CSE',
    accepted_by: 'host1@nxgen.edu',
    registered_at: '2026-12-05T00:00:00Z',
  }));

  const mockPostgrest = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    const from = Number.parseInt(reqUrl.searchParams.get('offset') || '0', 10) || 0;
    const requestedLimit = Number.parseInt(reqUrl.searchParams.get('limit') || '1000', 10) || 1000;
    // Simulate PostgREST capping every single HTTP response to at most 1000 rows
    const cappedLimit = Math.min(requestedLimit, 1000);
    const slice = from >= totalMockRows ? [] : mockRows.slice(from, from + cappedLimit);
    const contentRange =
      slice.length > 0 ? `${from}-${from + slice.length - 1}/${totalMockRows}` : `*/${totalMockRows}`;

    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Range': contentRange,
    });
    res.end(JSON.stringify(slice));
  });

  await new Promise((resolve) => mockPostgrest.listen(0, '127.0.0.1', resolve));
  const port = mockPostgrest.address().port;

  try {
    const repo = createSupabaseRepository(
      loadConfig({
        supabaseUrl: `http://127.0.0.1:${port}`,
        supabaseServiceRoleKey: 'mock-service-key',
      })
    );

    const exported = await repo.fetchAllStudentsForExport();
    assert.equal(exported.length, totalMockRows);
    assert.equal(exported[0].serial_number, 1);
    assert.equal(exported[totalMockRows - 1].serial_number, totalMockRows);

    const queriedAll = await repo.queryStudents({ limit: 'all' });
    assert.equal(queriedAll.students.length, totalMockRows);
    assert.equal(queriedAll.pagination.totalItems, totalMockRows);
  } finally {
    await new Promise((resolve) => mockPostgrest.close(resolve));
  }
});

test('Local preview repository persists host logins, pending passes, and accepted students across reloads', async () => {
  const tmpFile = path.join(os.tmpdir(), `nxgen-local-test-${Date.now()}.json`);
  try {
    const repo1 = createLocalFileRepository({ dataFilePath: tmpFile });
    await repo1.createPendingPass({
      passToken: 'tok_local_1',
      fullName: 'Local Check',
      rollNumber: '24LOC01',
      email: 'local@nxgen.edu',
      section: 'A',
      branch: 'CSE',
      expiresAt: null,
    });
    const accepted = await repo1.acceptStudentPass('tok_local_1', 'host1@nxgen.edu');
    assert.equal(accepted.ok, true);
    assert.equal(accepted.student.serial_number, 1);

    const repo2 = createLocalFileRepository({ dataFilePath: tmpFile });
    const exported = await repo2.fetchAllStudentsForExport();
    assert.equal(exported.length, 1);
    assert.equal(exported[0].roll_number, '24LOC01');
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

test('Vercel api/index.js handler routes rewritten POST/GET URLs and pre-parsed bodies without HTTP 405', async () => {
  const config = loadConfig({
    nodeEnv: 'test',
    supabaseUrl: 'https://kiqardymrpgqogusofgq.supabase.co',
    supabaseServiceRoleKey: 'test-service-key',
    sessionSecret: 'test-session-secret-that-is-very-secure-1234',
    qrSigningSecret: 'test-qr-secret-that-is-very-secure-5678',
    csrfSecret: 'test-csrf-secret-that-is-very-secure-9012',
  });
  const repo = await createInMemoryRepository();
  const { app, sseHub } = createApp({ config, repo });
  const handler = createVercelHandler({ app });

  // Simulate Vercel rewrite + @vercel/node pre-parsed req.body on POST
  const vercelSimServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (raw && req.headers['content-type']?.includes('application/json')) {
        req.body = JSON.parse(raw);
      }
      handler(req, res);
    });
  });

  await new Promise((resolve) => vercelSimServer.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${vercelSimServer.address().port}`;

  try {
    const apiRootRes = await fetch(`${baseUrl}/api`);
    assert.equal(apiRootRes.status, 200);
    const apiRootJson = await apiRootRes.json();
    assert.equal(apiRootJson.ok, true);

    const postRes = await fetch(`${baseUrl}/api?__nxgen_path=registrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Vercel Check',
        rollNumber: '53',
        email: 'vercel@nxgen.edu',
        section: 'A',
        branch: 'CSD',
      }),
    });
    assert.equal(postRes.status, 201);
    const postJson = await postRes.json();
    assert.equal(postJson.registration.rollNumber, '53');
    assert.equal(postJson.registration.branch, 'CSD');

    const loginRes = await fetch(`${baseUrl}/api?__nxgen_path=admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'host1@nxgen.edu',
        password: 'NxgenHost01@2026',
      }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.getSetCookie()[0].split(';')[0];

    const listRes = await fetch(
      `${baseUrl}/api?__nxgen_path=admin/students&search=53&limit=10`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.pagination.limit, 10);
  } finally {
    sseHub.closeAll();
    await new Promise((resolve) => vercelSimServer.close(resolve));
  }
});

test('Sustains 1,000 continuous concurrent user requests with coalescing, immediate cache invalidation, and zero failures', async () => {
  const srv = await startTestServer();
  try {
    let statusDbReads = 0;
    let exportDbReads = 0;
    const origGetPass = srv.repo.getPendingPassByToken.bind(srv.repo);
    const origExport = srv.repo.fetchAllStudentsForExport.bind(srv.repo);
    srv.repo.getPendingPassByToken = async (tok) => {
      statusDbReads += 1;
      return origGetPass(tok);
    };
    srv.repo.fetchAllStudentsForExport = async () => {
      exportDbReads += 1;
      return origExport();
    };

    const host = new TestClient(srv.baseUrl);
    await host.login('host1@nxgen.edu', 'NxgenHost01@2026');

    // Simulate 1,000 simultaneous student submissions (100 concurrent x 10 continuous waves)
    const tokens = [];
    for (let wave = 0; wave < 10; wave += 1) {
      const waveRes = await Promise.all(
        Array.from({ length: 100 }, (_, i) =>
          fetch(`${srv.baseUrl}/api/registrations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fullName: `Load User ${wave}-${i}`,
              rollNumber: '53',
              email: 'load@nxgen.edu',
              section: 'A',
              branch: 'CSE',
            }),
          }).then(async (r) => ({ status: r.status, data: await r.json() }))
        )
      );
      for (const res of waveRes) {
        assert.equal(res.status, 201);
        tokens.push(res.data.passToken);
      }
    }
    assert.equal(tokens.length, 1000);

    // Simulate 1,000 continuous status polls (4 rounds x 250 recent tokens) -> coalesced/cached DB reads
    const recentTokens = tokens.slice(-250);
    const statusPolls = [];
    for (let round = 0; round < 4; round += 1) {
      const chunk = await Promise.all(
        recentTokens.map((tok) =>
          fetch(`${srv.baseUrl}/api/registrations/status/${tok}`).then(async (r) => {
            assert.equal(r.status, 200);
            return r.json();
          })
        )
      );
      statusPolls.push(...chunk);
    }
    assert.equal(statusPolls.length, 1000);
    // 1,000 status polls hit DB at most once per token (<= 250 reads, 0 if cache still warm)
    assert.ok(statusDbReads <= 250, `Expected coalesced/cached DB reads <= 250, got ${statusDbReads}`);

    // Host accepts one pass -> status cache immediately updates to accepted without waiting for TTL
    const targetToken = tokens[0];
    const acceptRes = await host.request('/api/admin/scan/accept', {
      method: 'POST',
      body: { passToken: targetToken },
    });
    assert.equal(acceptRes.status, 200);

    const updatedStatus = await fetch(
      `${srv.baseUrl}/api/registrations/status/${targetToken}`
    ).then((r) => r.json());
    assert.equal(updatedStatus.status, 'accepted');
    assert.equal(updatedStatus.serialNumber, 1);

    // 30 hosts simultaneously trigger Excel download -> coalesced into a single export build
    const cookieStr = host.cookieHeader();
    const downloads = await Promise.all(
      Array.from({ length: 30 }, () =>
        fetch(`${srv.baseUrl}/api/admin/excel/download`, {
          headers: { Cookie: cookieStr },
        })
      )
    );
    for (const d of downloads) {
      assert.equal(d.status, 200);
      await d.arrayBuffer();
    }
    assert.equal(exportDbReads, 1);
  } finally {
    await srv.close();
  }
});
