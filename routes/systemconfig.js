// D:\WEB_PROJ\server\routes\systemconfig.js
const express = require('express');
const router = express.Router();
const SystemConfig = require('../models/config');
const auth = require('../middleware/authen');
const responseWrapper = require('../middleware/wrapper');

// --- Helper function สำหรับสร้าง Custom Error ---
// เพื่อให้ Controller/Route ใช้ throw Error ได้ง่ายขึ้น
const createCustomError = (message, statusCode = 500) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

// =========================================================================
// PUBLIC ROUTES: ไม่ต้องมีการยืนยันตัวตน (Authentication)
// =========================================================================

// ดึง configType ต่าง ๆ
router.get('/types',auth, responseWrapper(async (req, res) => { // ไม่ต้องมี try...catch ตรงนี้ เพราะ responseWrapper จัดการให้แล้ว
  const types = await SystemConfig.distinct('configType');
  // แปลง Array of Strings เป็น Array of Objects ที่มี value และ text
  const formattedTypes = types
    .filter(type => type && type !== 'undefined')
    .map(type => ({ value: type, text: type }));

  return { data: formattedTypes, message: 'Config types fetched successfully.' };
}));

// ดึง configs ตาม type ที่เลือก
router.get('/type/:type',auth, responseWrapper(async (req, res) => { // ไม่ต้องมี try...catch ตรงนี้
  const { type } = req.params; // ดึง type จาก req.params
  const configs = await SystemConfig.find({ configType: type });
  return { data: configs, message: `Configs for type ${type} fetched successfully.` };
}));

// GET value + description (auto-create ถ้ายังไม่มี)
router.get('/value/:code',auth, responseWrapper(async (req, res) => { // ไม่ต้องมี try...catch ตรงนี้
  const { code } = req.params; // ดึง code จาก req.params
  const result = await SystemConfig.getValue(code); // SystemConfig.getValue ควรจะ return object
  if (!result) {
    throw createCustomError(`Config with code ${code} not found.`, 404);
  }
  return { data: { code: code, ...result }, message: `Config code ${code} fetched successfully.` };
}));

// GET list items (auto-create ถ้ายังไม่มี)
router.get('/list/:code',auth, responseWrapper(async (req, res) => { // ไม่ต้องมี try...catch ตรงนี้
  const { code } = req.params; // ดึง code จาก req.params
  const items = await SystemConfig.getListItems(code); // SystemConfig.getListItems ควรจะ return array
  return { data: { code: code, items: items }, message: `Config list for code ${code} fetched successfully.` }; // เปลี่ยนจาก data:items เป็น data: { code, items } ให้สอดคล้องกับ Frontend
}));

// GET next running number in format yyyy-000001
router.get('/running/:code',auth, responseWrapper(async (req, res) => { // <<< ห่อด้วย responseWrapper แล้ว
  const { code } = req.params;
  const next = await SystemConfig.getRunningNumber(code);
  return { data: { code: code, running: next }, message: `Next running number for ${code} fetched.` };
}));


// =========================================================================
// PROTECTED ROUTES: ต้องมีการยืนยันตัวตน (Authentication)
// =========================================================================

// POST insert new config
router.post('/insert', auth, responseWrapper(async (req, res) => { // <<< auth อยู่ถูกที่แล้ว
  // ตรวจสอบ req.user ว่ามีค่าหรือไม่
  if (!req.user || !req.user.username) {
    throw createCustomError("Authentication required: User info not available.", 401);
  }
  req.body.updatedBy = req.user.username || req.user.email || "unknown";
  const config = await SystemConfig.insertConfig(req.body);
  // insert สำเร็จ จะคืน status 201 แต่ responseWrapper จะใช้ status 200 default ถ้าไม่ return statusCode
  return { data: config, message: "Config inserted successfully.", statusCode: 201 }; // ส่ง statusCode: 201
}));

// PUT update existing config by code
router.post('/update/:code', auth, responseWrapper(async (req, res) => { // <<< auth อยู่ถูกที่แล้ว
  const { code } = req.params;
  // ตรวจสอบ req.user ว่ามีค่าหรือไม่
  if (!req.user || !req.user.username) {
    throw createCustomError("Authentication required: User info not available.", 401);
  }
  req.body.updatedBy = req.user.username || req.user.email || "unknown";

  const updated = await SystemConfig.updateConfig(code, req.body);
  if (!updated) { // ถ้า updateConfig คืนค่า null หรือ undefined เมื่อไม่พบ config
    throw createCustomError(`Config with code ${code} not found for update.`, 404);
  }
  return { data: updated, message: `Config code ${code} updated successfully.` };
}));

module.exports = router;