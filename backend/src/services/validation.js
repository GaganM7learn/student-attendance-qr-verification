export const SECTION_OPTIONS = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'OTHER',
];

export const BRANCH_OPTIONS = [
  'CSD',
  'AI/ML',
  'ECE',
  'ICB',
  'MECH',
  'CCE',
  'CSE',
];

export const ALLOWED_SORT_COLUMNS = [
  'serial_number',
  'full_name',
  'roll_number',
  'email',
  'section',
  'branch',
  'accepted_by',
  'registered_at',
];

export function validateRegistrationInput(body) {
  const payload = body && typeof body === 'object' ? body : {};
  const errors = {};

  const fullName = typeof payload.fullName === 'string' ? payload.fullName.trim() : '';
  const rollNumber = typeof payload.rollNumber === 'string' ? payload.rollNumber.trim().toUpperCase() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const section = typeof payload.section === 'string' ? payload.section.trim() : '';
  const branch = typeof payload.branch === 'string' ? payload.branch.trim() : '';

  if (!fullName) {
    errors.fullName = 'Full Name is required.';
  } else if (fullName.length < 2) {
    errors.fullName = 'Full Name must be at least 2 characters.';
  } else if (!/\p{L}/u.test(fullName) || /[<>]/.test(fullName)) {
    errors.fullName = 'Please enter a valid Full Name.';
  }

  if (!rollNumber) {
    errors.rollNumber = 'Roll Number is required.';
  } else if (!/^[A-Z0-9][A-Z0-9\-_/]*$/.test(rollNumber)) {
    errors.rollNumber = 'Roll Number may contain letters, digits, -, _, and /.';
  }

  if (!email) {
    errors.email = 'Email Address is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    errors.email = 'Please enter a valid Email Address.';
  }

  if (!SECTION_OPTIONS.includes(section)) {
    errors.section = 'Please select a valid section.';
  }

  if (!BRANCH_OPTIONS.includes(branch)) {
    errors.branch = 'Please select a valid branch.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      fullName,
      rollNumber,
      email,
      section,
      branch,
    },
  };
}

export function validateHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, error: 'Please provide a valid URL starting with http:// or https://.' };
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, error: 'URL must start with http:// or https://.' };
    }
    return { valid: true, url: parsed.toString().replace(/\/+$/, '') };
  } catch {
    return { valid: false, error: 'Invalid URL format.' };
  }
}

export function sanitizePostgrestSearch(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/[,()*%\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
