import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const sskruData = JSON.parse(
  readFileSync(join(__dirname, '../src/data/sskruPrograms.json'), 'utf-8')
);

/**
 * Returns current date parts in Asia/Bangkok timezone.
 */
export function getBangkokNowParts(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = {};
  for (const part of formatter.formatToParts(now)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }

  const year = Number(parts.year);
  const month = Number(parts.month);
  const hour = parts.hour === '24' ? '00' : parts.hour;
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  const timeStr = `${hour}:${parts.minute}:${parts.second}`;

  return {
    year,
    month,
    dateStr,
    timeStr,
    timestamp: `${dateStr} ${timeStr}`,
    iso: `${dateStr}T${timeStr}+07:00`,
  };
}

export function getCurrentAcademicYear(bkkYear, bkkMonth) {
  const beYear = bkkYear + 543;
  return bkkMonth >= 6 ? beYear : beYear - 1;
}

export function calculateStudyYear(entryYearBE, currentAcademicYear) {
  const yearNum = currentAcademicYear - entryYearBE + 1;
  if (yearNum >= 1 && yearNum <= 4) {
    return `ปี ${yearNum}`;
  }
  return '-';
}

const EXTERNAL_VISITORS = sskruData.externalVisitors || {};

/**
 * Strictly validates and decodes a 10-digit SSKRU student ID,
 * external visitor code (0001-0006), or library staff member ID.
 */
export function decodeStudentBarcode(rawBarcode, options = {}) {
  const cleanCode = String(rawBarcode ?? '').trim();
  const visitorType = options?.visitorType || 'AUTO';

  // 1. External visitors (0001 - 0006, including 00005 alias)
  const externalInfo = EXTERNAL_VISITORS[cleanCode];
  if (externalInfo && visitorType !== 'STAFF') {
    return {
      student_code: externalInfo.code,
      entry_year: '-',
      study_year: externalInfo.group,
      degree_level: externalInfo.group,
      faculty: externalInfo.group,
      department: externalInfo.category,
      is_valid: true,
    };
  }

  // 2. University staff (library member ID)
  if (visitorType === 'STAFF') {
    if (!/^[A-Za-z0-9_-]{3,20}$/.test(cleanCode)) {
      return {
        student_code: cleanCode,
        entry_year: '-',
        study_year: 'ข้อมูลไม่ถูกต้อง',
        degree_level: 'ไม่ตรงรูปแบบ',
        faculty: 'ข้อมูลไม่ถูกต้อง',
        department: 'รหัสสมาชิกต้องมี 3-20 ตัวอักษร/ตัวเลข',
        is_valid: false,
        error_reason: 'กรุณากรอกรหัสสมาชิกห้องสมุด 3-20 ตัวอักษรหรือตัวเลข',
      };
    }

    return {
      student_code: cleanCode,
      entry_year: '-',
      study_year: 'บุคลากร',
      degree_level: 'สมาชิกห้องสมุด',
      faculty: 'บุคลากร ม.ราชภัฏศรีสะเกษ',
      department: 'รหัสสมาชิกห้องสมุด',
      is_valid: true,
    };
  }

  if (!/^\d+$/.test(cleanCode)) {
    return {
      student_code: cleanCode,
      entry_year: '-',
      study_year: 'ข้อมูลไม่ถูกต้อง',
      degree_level: 'ไม่ตรงรูปแบบ',
      faculty: 'ข้อมูลไม่ถูกต้อง',
      department: 'รหัสต้องเป็นตัวเลขล้วนเท่านั้น',
      is_valid: false,
      error_reason: 'รหัสนักศึกษาต้องเป็นตัวเลข 10 หลักเท่านั้น (ห้ามมีตัวอักษร)',
    };
  }

  if (cleanCode.length !== 10) {
    return {
      student_code: cleanCode,
      entry_year: '-',
      study_year: 'ข้อมูลไม่ถูกต้อง',
      degree_level: 'ไม่ตรงรูปแบบ',
      faculty: 'ข้อมูลไม่ถูกต้อง',
      department: `รหัสมี ${cleanCode.length} หลัก (ต้องมี 10 หลัก)`,
      is_valid: false,
      error_reason: `รหัสนักศึกษาต้องมี 10 หลักเท่านั้น (พบ ${cleanCode.length} หลัก)`,
    };
  }

  const { year, month } = getBangkokNowParts();
  const currentAcademicYear = getCurrentAcademicYear(year, month);

  const yearPrefix = cleanCode.slice(0, 2);
  const degreeCode = cleanCode.slice(2, 3);
  const programCode = cleanCode.slice(3, 7);
  const facultyCode = cleanCode.slice(3, 5);
  const majorCode = cleanCode.slice(5, 7);

  const entryYearInt = Number(`25${yearPrefix}`);
  const entryYear = String(entryYearInt);

  if (entryYearInt > currentAcademicYear) {
    const diffAhead = entryYearInt - currentAcademicYear;
    return {
      student_code: cleanCode,
      entry_year: entryYear,
      study_year: 'ข้อมูลไม่ถูกต้อง',
      degree_level: 'ปีการศึกษาล่วงหน้า',
      faculty: 'ข้อมูลไม่ถูกต้อง',
      department: `ปีการศึกษา ${entryYear} เกินปีปัจจุบัน (${diffAhead} ปี)`,
      is_valid: false,
      error_reason: `ปีการศึกษา พ.ศ. ${entryYear} เกินปีปัจจุบัน (เกินไป ${diffAhead} ปี ยังไม่เปิดรับ)`,
    };
  }

  const degreeLevel = sskruData.degreeLevels[degreeCode];
  if (!degreeLevel) {
    return {
      student_code: cleanCode,
      entry_year: entryYear,
      study_year: 'ข้อมูลไม่ถูกต้อง',
      degree_level: `รหัส ${degreeCode} ไม่ถูกต้อง`,
      faculty: 'ข้อมูลไม่ถูกต้อง',
      department: 'รูปแบบหลักสูตรไม่ถูกต้อง',
      is_valid: false,
      error_reason: `รูปแบบหลักสูตรไม่ถูกต้อง (รหัสตำแหน่งที่ 3 คือ ${degreeCode})`,
    };
  }

  let faculty;
  let department;
  const programInfo = sskruData.programs[programCode];

  if (programInfo) {
    faculty = programInfo.faculty;
    department = programInfo.major;
  } else if (sskruData.faculties[facultyCode] && sskruData.majors[majorCode]) {
    faculty = sskruData.faculties[facultyCode];
    department = sskruData.majors[majorCode];
  } else {
    return {
      student_code: cleanCode,
      entry_year: entryYear,
      study_year: 'ข้อมูลไม่ถูกต้อง',
      degree_level: degreeLevel,
      faculty: 'ไม่พบข้อมูลสาขาวิชาในระบบ',
      department: `รหัสสาขา/คณะ ${programCode} ไม่ถูกต้อง`,
      is_valid: false,
      error_reason: `ไม่พบข้อมูลคณะหรือสาขาวิชาในระบบ (รหัส ${programCode})`,
    };
  }

  const studyYear = calculateStudyYear(entryYearInt, currentAcademicYear);

  return {
    student_code: cleanCode,
    entry_year: entryYear,
    study_year: studyYear,
    degree_level: degreeLevel,
    faculty,
    department,
    is_valid: true,
  };
}
