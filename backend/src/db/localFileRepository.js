import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_HOST_ACCOUNTS, hashPassword } from '../config/hosts.js';
import { filterAndPaginateStudents } from '../services/studentQuery.js';

export function createLocalFileRepository({ dataFilePath } = {}) {
  const filePath =
    dataFilePath || path.resolve(process.cwd(), 'backend', '.local-preview-data.json');

  let state = {
    nextSerial: 1,
    students: [],
    pendingPasses: {},
    settings: {},
  };

  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        state = {
          nextSerial: Number(parsed.nextSerial) || 1,
          students: Array.isArray(parsed.students) ? parsed.students : [],
          pendingPasses:
            parsed.pendingPasses && typeof parsed.pendingPasses === 'object'
              ? parsed.pendingPasses
              : {},
          settings:
            parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {},
        };
      }
    } catch {
      // Ignore corrupt local file and start clean
    }
  }

  let writeChain = Promise.resolve();
  function persist() {
    const snapshot = JSON.stringify(state, null, 2);
    writeChain = writeChain
      .then(() => fs.promises.writeFile(filePath, snapshot, 'utf8'))
      .catch((err) => {
        console.warn('[Local Preview Store] Failed to persist state:', err.message);
      });
    return writeChain;
  }

  const hostsPromise = Promise.all(
    DEFAULT_HOST_ACCOUNTS.map(async (h, idx) => [
      h.email.toLowerCase(),
      {
        id: `local-host-${idx + 1}`,
        email: h.email.toLowerCase(),
        display_name: h.displayName,
        password_hash: await hashPassword(h.password),
        role: h.role,
        is_active: true,
      },
    ])
  ).then((entries) => new Map(entries));

  return {
    storageMode: 'local-preview',
    isConfigured: () => true,

    async findHostByEmail(email) {
      const hosts = await hostsPromise;
      return hosts.get(email.toLowerCase().trim()) || null;
    },

    async touchHostLastLogin() {},

    async upsertHostAccounts() {
      const hosts = await hostsPromise;
      return Array.from(hosts.values());
    },

    async findStudentByRollNumber(rollNumber) {
      const upper = rollNumber.toUpperCase().trim();
      return state.students.find((s) => s.roll_number === upper) || null;
    },

    async createPendingPass({ passToken, fullName, rollNumber, email, section, branch, expiresAt }) {
      const row = {
        id: `pass-${Object.keys(state.pendingPasses).length + 1}`,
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
      state.pendingPasses[passToken] = row;
      await persist();
      return row;
    },

    async getPendingPassByToken(passToken) {
      return state.pendingPasses[passToken] || null;
    },

    async acceptStudentPass(passToken, hostEmail) {
      const pass = state.pendingPasses[passToken];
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
        await persist();
        return { ok: false, code: 'EXPIRED', error: 'This QR pass has expired.' };
      }

      const student = {
        id: `student-${state.nextSerial}`,
        serial_number: state.nextSerial,
        full_name: pass.full_name,
        roll_number: pass.roll_number,
        email: pass.email,
        section: pass.section,
        branch: pass.branch,
        accepted_by: hostEmail.toLowerCase(),
        registered_at: new Date().toISOString(),
      };
      state.nextSerial += 1;
      state.students.push(student);

      pass.status = 'accepted';
      pass.accepted_by = student.accepted_by;
      pass.serial_number = student.serial_number;
      await persist();

      return { ok: true, code: 'ACCEPTED', student };
    },

    async rejectStudentPass(passToken, hostEmail) {
      const pass = state.pendingPasses[passToken];
      if (!pass) {
        return { ok: false, code: 'NOT_FOUND', error: 'Student QR pass not found.' };
      }
      if (pass.status === 'accepted') {
        return { ok: false, code: 'ALREADY_ACCEPTED', error: 'Cannot decline an already accepted student.' };
      }
      pass.status = 'rejected';
      pass.rejected_by = hostEmail.toLowerCase();
      await persist();
      return { ok: true, code: 'REJECTED', status: 'rejected' };
    },

    async getSummaryStats() {
      const now = Date.now();
      return {
        totalStudents: state.students.length,
        cseStudents: state.students.filter((s) => s.branch === 'CSE').length,
        aimlStudents: state.students.filter((s) => s.branch === 'AI/ML').length,
        otherBranchStudents: state.students.filter((s) => s.branch !== 'CSE' && s.branch !== 'AI/ML').length,
        pendingCount: Object.values(state.pendingPasses).filter(
          (p) => p.status === 'pending' && (!p.expires_at || new Date(p.expires_at).getTime() > now)
        ).length,
      };
    },

    async queryStudents(params) {
      return filterAndPaginateStudents(state.students, params);
    },

    async fetchAllStudentsForExport() {
      return [...state.students].sort((a, b) => a.serial_number - b.serial_number);
    },

    async getSetting(key) {
      return state.settings[key] || null;
    },

    async setSetting(key, value, updatedBy) {
      const row = { key, value, updated_by: updatedBy, updated_at: new Date().toISOString() };
      state.settings[key] = row;
      await persist();
      return row;
    },
  };
}
