import sskruData from '../data/sskruPrograms.json';

export interface DecodedStudent {
  student_code: string;
  entry_year: string;
  study_year: string;
  degree_level: string;
  faculty: string;
  department: string;
  is_valid: boolean;
  error_reason?: string;
}

export type VisitorType = 'AUTO' | 'STUDENT' | 'STAFF' | 'EXTERNAL';

export interface DecodeOptions {
  visitorType?: VisitorType;
}

const DEGREE_LEVELS = sskruData.degreeLevels as Record<string, string>;
const EXTERNAL_VISITORS = (sskruData as {
  externalVisitors?: Record<string, { code: string; category: string; group: string }>;
}).externalVisitors ?? {};
const PROGRAMS = sskruData.programs as Record<string, { major: string; faculty: string }>;
const FACULTIES = sskruData.faculties as Record<string, string>;
const MAJORS = sskruData.majors as Record<string, string>;

export function getBangkokNow(now = new Date()) {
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

  const parts: Record<string, string> = {};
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
    iso: `${dateStr}T${timeStr}+07:00`,
  };
}

export function decodeStudentBarcode(
  rawBarcode: string,
  options?: DecodeOptions
): DecodedStudent {
  const cleanCode = String(rawBarcode ?? '').trim();
  const visitorType: VisitorType = options?.visitorType || 'AUTO';

  // 1. ตรวจสอบรหัสบุคคลภายนอกตามป้ายห้องสมุดกลาง (0001 - 0006 และ 00005 -> 0005)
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

  // 2. กรณีบุคลากรกรอกรหัสสมาชิกห้องสมุด (เลือกแท็บ บุคลากร)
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
      error_reason: 'รหัสนักศึกษาต้องเป็นตัวเลข 10 หลักเท่านั้น',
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

  const { year, month } = getBangkokNow();
  const beYear = year + 543;
  const currentAcademicYear = month >= 6 ? beYear : beYear - 1;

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
      error_reason: `ปีการศึกษา พ.ศ. ${entryYear} เกินปีปัจจุบัน (เกินไป ${diffAhead} ปี)`,
    };
  }

  const degreeLevel = DEGREE_LEVELS[degreeCode];
  if (!degreeLevel) {
    return {
      student_code: cleanCode,
      entry_year: entryYear,
      study_year: 'ข้อมูลไม่ถูกต้อง',
      degree_level: `รหัส ${degreeCode} ไม่ถูกต้อง`,
      faculty: 'ข้อมูลไม่ถูกต้อง',
      department: 'รูปแบบหลักสูตรไม่ถูกต้อง',
      is_valid: false,
      error_reason: `รูปแบบหลักสูตรไม่ถูกต้อง (ตำแหน่งที่ 3 คือ ${degreeCode})`,
    };
  }

  let faculty: string;
  let department: string;
  const programInfo = PROGRAMS[programCode];

  if (programInfo) {
    faculty = programInfo.faculty;
    department = programInfo.major;
  } else if (FACULTIES[facultyCode] && MAJORS[majorCode]) {
    faculty = FACULTIES[facultyCode];
    department = MAJORS[majorCode];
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

  const yearNum = currentAcademicYear - entryYearInt + 1;
  const studyYear = yearNum >= 1 && yearNum <= 4 ? `ปี ${yearNum}` : '-';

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
