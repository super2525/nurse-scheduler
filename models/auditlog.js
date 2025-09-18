// D:\WEB_PROJ\server\models\auditlog.js

const mongoose = require('mongoose');
const { Schema } = mongoose;

const AuditLogSchema = new Schema({
  // Who (ใคร)
  userId: { type: Schema.Types.ObjectId, ref: 'User', index: true, sparse: true }, // ID ผู้ใช้ที่กระทำ (optional, ถ้าเป็น system action)
  username: { type: String, index: true, sparse: true },                   // Username ผู้ใช้
  userRole: { type: String },                                              // บทบาทของผู้ใช้
  ipAddress: { type: String },                                             // IP Address ของผู้ใช้
   
  // What (ทำอะไร)
  actionType: { type: String, required: true, index: true },               // ประเภทการกระทำ (e.g., 'LOGIN_SUCCESS', 'USER_UPDATE', 'CONFIG_CREATE', 'AUTH_FAILED')
  resourceType: { type: String, required: true, index: true },             // ทรัพยากรที่ถูกกระทำ (e.g., 'User', 'SystemConfig', 'Schedule', 'Auth')
  resourceId: { type: Schema.Types.ObjectId, index: true, sparse: true },  // ID ของทรัพยากรที่ถูกกระทำ (optional)
  details: { type: Schema.Types.Mixed },                                   // รายละเอียดเพิ่มเติม (e.g., old/new values, request body, error message)

  // When (เมื่อไหร่)
  timestamp: { type: Date, default: Date.now, index: true },               // เวลาที่เกิดเหตุการณ์

  // Outcome (ผลลัพธ์)
  status: { type: String, enum: ['SUCCESS', 'FAIL'], default: 'SUCCESS' }, // ผลลัพธ์ของการกระทำ

  // Other (อื่นๆ)
  userAgent: { type: String }, // Browser/OS ของ Client
  errorMessage: { type: String }, // ข้อความ Error ถ้ามี
  errorStack: { type: String }, // Stack trace ถ้ามี (สำหรับ Dev Mode)

}, { timestamps: true }); // timestamps: true จะเพิ่ม createdAt และ updatedAt ให้อัตโนมัติ

// สร้าง TTL index เพื่อลบ Log เก่าๆ โดยอัตโนมัติ (เช่น เก็บ 90 วัน)
// ต้องตั้งค่าใน DB Atlas หรือ config ของ MongoDB
// AuditLogSchema.index({ "timestamp": 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 }); // 90 days

const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema);
module.exports = AuditLog;