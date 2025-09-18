// D:\WEB_PROJ\server\services\logservice.js

const winston = require('winston');
require('winston-daily-rotate-file'); // เพื่อใช้ transport สำหรับ log rotation
const path = require('path');

const logDir = path.join(__dirname, '..', 'logs'); // โฟลเดอร์ logs อยู่ที่ D:\WEB_PROJ\server\logs\

// สร้าง transport สำหรับ Audit Log
const auditLogTransport = new winston.transports.DailyRotateFile({
  filename: path.join(logDir, 'audit-%DATE%.log'), // ชื่อไฟล์: audit-2023-10-27.log
  datePattern: 'YYYY-MM-DD',                          // หมุนไฟล์ทุกวัน
  zippedArchive: true,                               // บีบอัดไฟล์เก่าเป็น .gz
  maxSize: '20m',                                    // ขนาดไฟล์สูงสุด 20MB ก่อนที่จะหมุนไฟล์
  maxFiles: '14d',                                   // เก็บไฟล์ย้อนหลัง 14 วัน
  level: 'info'                                      // Log ระดับ 'info' ขึ้นไป
});

// สร้าง transport สำหรับ Error Log แยกต่างหาก (สำหรับ Errors ทั่วไปของระบบ)
const errorLogTransport = new winston.transports.DailyRotateFile({
  filename: path.join(logDir, 'error-%DATE%.log'),  // ชื่อไฟล์: error-2023-10-27.log
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '30d',                                   // เก็บ Error Log นานขึ้น 30 วัน
  level: 'error'                                     // เฉพาะระดับ 'error'
});

// Logger หลักที่จะใช้สำหรับ Audit Log และ Console Output
const appLogger = winston.createLogger({
  // Format Log เป็น JSON เพื่อให้ง่ายต่อการวิเคราะห์และดึงข้อมูล
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.json()
  ),
  transports: [
    // แสดง Log ใน Console (สำหรับการพัฒนา)
    new winston.transports.Console({
      level: process.env.NODE_ENV === 'production' ? 'info' : 'debug', // ใน Production แสดงแค่ info, error
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple() // หรือ winston.format.json() เพื่อดูใน console เป็น JSON
      )
    }),
    auditLogTransport, // Audit Log จะถูกเขียนลงไฟล์นี้
    errorLogTransport // Error Log จะถูกเขียนลงไฟล์นี้ (สำหรับระดับ error)
  ]
});

// ฟังก์ชันสำหรับบันทึก Audit Log
const logAuditAction = async (logData) => {
  // สามารถกรองข้อมูลที่ละเอียดอ่อนออกก่อนบันทึกใน Production
  if (process.env.NODE_ENV === 'production') {
    // เช่น logData.errorStack = undefined;
    // หรือ mask sensitive data
  }
  appLogger.info('AUDIT_EVENT', logData); // บันทึก Log เป็นระดับ info, โดยมี 'AUDIT_EVENT' เป็น message หลัก
};
 
// ส่งออก Logger และ Log Audit Helper
module.exports = { appLogger, logAuditAction };