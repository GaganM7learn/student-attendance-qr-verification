import ExcelJS from 'exceljs';

function formatRegisteredAt(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function safeCellText(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  // Neutralize spreadsheet formula triggers if someone enters leading =, +, -, or @
  if (/^[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export async function buildStudentsWorkbookBuffer(students) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Nxgen Registration Portal';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Registered Students', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: 'Serial Number', key: 'serial_number', width: 15 },
    { header: 'Full Name', key: 'full_name', width: 28 },
    { header: 'Roll Number', key: 'roll_number', width: 18 },
    { header: 'Email', key: 'email', width: 32 },
    { header: 'Section', key: 'section', width: 12 },
    { header: 'Branch', key: 'branch', width: 16 },
    { header: 'Accepted By', key: 'accepted_by', width: 24 },
    { header: 'Registration Date', key: 'registered_at', width: 24 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFF0FDF4' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF064E3B' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      bottom: { style: 'medium', color: { argb: 'FF10B981' } },
    };
  });

  for (const student of students) {
    const row = sheet.addRow({
      serial_number: Number(student.serial_number) || 0,
      full_name: safeCellText(student.full_name),
      roll_number: safeCellText(student.roll_number),
      email: safeCellText(student.email),
      section: safeCellText(student.section),
      branch: safeCellText(student.branch),
      accepted_by: safeCellText(student.accepted_by),
      registered_at: formatRegisteredAt(student.registered_at),
    });

    row.getCell('serial_number').alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell('section').alignment = { horizontal: 'center', vertical: 'middle' };
  }

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: 8 },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
}
