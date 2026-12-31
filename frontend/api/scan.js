import { decodeStudentBarcode, getBangkokNowParts } from './_decoder.js';
import {
  applySecurityHeaders,
  checkRateLimit,
  getClientIp,
  getGasConfig,
  isAllowedOrigin,
} from './_security.js';

export default async function handler(req, res) {
  applySecurityHeaders(res);

  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'ERROR', message: 'Method not allowed' });
  }

  if (!isAllowedOrigin(req)) {
    return res.status(403).json({ status: 'ERROR', message: 'Origin not allowed' });
  }

  const clientIp = getClientIp(req);
  if (!checkRateLimit(clientIp, 'scan', 20, 10000)) {
    return res.status(429).json({
      status: 'ERROR',
      message: 'มีการส่งคำขอบันทึกถี่เกินไป กรุณารอสักครู่แล้วลองใหม่',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ status: 'ERROR', message: 'Invalid JSON payload' });
    }
  }

  const rawBarcode = String(body?.barcode ?? '').trim();
  const visitorType =
    body?.visitor_type === 'STAFF' ||
    body?.visitor_type === 'EXTERNAL' ||
    body?.visitor_type === 'STUDENT'
      ? body.visitor_type
      : 'AUTO';
  const decoded = decodeStudentBarcode(rawBarcode, { visitorType });
  const nowParts = getBangkokNowParts();

  if (!decoded.is_valid) {
    return res.status(200).json({
      status: 'INVALID',
      student_code: decoded.student_code,
      entry_year: '-',
      study_year: decoded.study_year,
      degree_level: decoded.degree_level,
      faculty: decoded.faculty,
      department: decoded.department,
      access_time: nowParts.iso,
      message: `ปฏิเสธการบันทึก: ${decoded.error_reason}`,
    });
  }

  const { webhookUrl, apiSecret } = getGasConfig();
  let todayUniqueStudents = null;

  if (webhookUrl) {
    try {
      const gasPayload = {
        action: 'APPEND_LOG',
        secret: apiSecret,
        data: {
          timestamp: nowParts.timestamp,
          access_time: nowParts.iso,
          student_code: decoded.student_code,
          study_year: decoded.study_year,
          entry_year: decoded.entry_year,
          degree_level: decoded.degree_level,
          faculty: decoded.faculty,
          department: decoded.department,
        },
      };

      const gasRes = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(gasPayload),
        redirect: 'follow',
        signal: AbortSignal.timeout(9000),
      });

      if (gasRes.ok) {
        const gasData = await gasRes.json().catch(() => null);
        if (gasData && gasData.status === 'ERROR') {
          console.error('Google Apps Script rejected scan:', gasData.message);
          return res.status(502).json({
            status: 'ERROR',
            message: 'ไม่สามารถบันทึกลง Google Sheets ได้',
          });
        }
        if (typeof gasData?.today_unique_students === 'number') {
          todayUniqueStudents = gasData.today_unique_students;
        }
      } else {
        console.error('Google Apps Script HTTP error:', gasRes.status);
        return res.status(502).json({
          status: 'ERROR',
          message: 'การเชื่อมต่อ Google Sheets ขัดข้อง',
        });
      }
    } catch (err) {
      console.error('Google Apps Script request failed:', err);
      return res.status(502).json({
        status: 'ERROR',
        message: 'ไม่สามารถติดต่อ Google Sheets ได้ในขณะนี้',
      });
    }
  }

  return res.status(200).json({
    status: 'RECORDED',
    student_code: decoded.student_code,
    entry_year: decoded.entry_year,
    study_year: decoded.study_year,
    degree_level: decoded.degree_level,
    faculty: decoded.faculty,
    department: decoded.department,
    access_time: nowParts.iso,
    today_unique_students: todayUniqueStudents,
    message: 'บันทึกข้อมูลเข้า Google Sheets สำเร็จ',
  });
}
