// D:\WEB_PROJ\server\routes\systemconfig.js
const express = require('express');
const router = express.Router();
const SystemConfig = require('../models/config');
const auth = require('../middleware/authen');
const responseWrapper = require('../middleware/wrapper');
const { route } = require('./userconfig');

// --- Helper function สำหรับสร้าง Custom Error ---
// เพื่อให้ Controller/Route ใช้ throw Error ได้ง่ายขึ้น
const createCustomError = (message, statusCode = 500) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

router.get('/types', auth, responseWrapper(async function getSystemConfigTypes(req, res) {
  const configTypes = await SystemConfig.distinct('configType');
  
  // === NEW: Filter out ":Config" types ===
  const formattedTypes = configTypes
    .filter(type => type && type !== 'undefined' && !type.includes(':Config')) // <<< เพิ่ม !type.includes(':Config')
    .map(type => ({ value: type, text: type }));
  // =====================================

  return {
    data: formattedTypes,
    message: 'Config types fetched successfully.',
    logActionType: 'SYSTEM_CONFIG_TYPES_READ',
    logResourceType: 'SystemConfig',
    logDetails: { user: req.user.username, ip: req.ip }
  };
}));

// ดึง configs ตาม type ที่เลือก
router.get('/type/:type',auth, responseWrapper(async function getTypeByType(req, res) { 
  const { type } = req.params; // ดึง type จาก req.params
  const configs = await SystemConfig.find({ configType: type });
  return { data: configs, message: `Configs for type ${type} fetched successfully.`, 
    logActionType: 'SYSTEM_CONFIG_TYPES_READ',
    logResourceType: 'SystemConfig',
    logDetails: { configType:type,user: req.user.username, ip: req.ip }
  };
}));

// GET value + description (auto-create ถ้ายังไม่มี)
router.get('/value/:code',auth, responseWrapper(async function  getValuebyCode(req, res) { 
  const { code } = req.params; // ดึง code จาก req.params
  const result = await SystemConfig.getValue(code); 
  if (!result) {
    throw createCustomError(`Config with code ${code} not found.`, 404);
  }
  return { data: { code: code, ...result }, 
    message: `Config code ${code} fetched successfully.`,
    logActionType: 'SYSTEM_CONFIG_VALUE_READ',
    logResourceType: 'SystemConfig',
    logDetails: { user: req.user.username, ip: req.ip }
  };
}));

router.get('/userConfigValue', responseWrapper(async function getUserConfigValue(req, res) { // <<< เพิ่ม Endpoint ใหม่
  const userId = req.user.userId; // ได้มาจาก token
  const username = req.user.username; // สำหรับ Audit Log
  const ipAddress = req.ip;           // สำหรับ Audit Log

  // ดึงค่า config (Preference) ทั้งหมดของ User คนนี้
  // configType จะเป็น userId:Config (เช่น "653a1b2c...:Config")
  const userConfigValues = await SystemConfig.find({ configType: `${userId}:Config` })
    .sort({ configCode: 1 }) // เรียงตาม configCode (ลำดับ)
    .select('configCode configValue valueType'); // ดึงเฉพาะ field ที่จำเป็น

  // แปลง Array ของ Config Objects ให้เป็น Object { prefCode: prefValue, ... }
  // และ Parse configValue ตาม valueType
  const formattedPreferences = userConfigValues.reduce((acc, config) => {
      let parsedValue = config.configValue;
      if (config.valueType === 'json') {
          try { parsedValue = JSON.parse(config.configValue); } catch (e) { /* ... */ }
      } else if (config.valueType === 'number') {
          parsedValue = parseFloat(config.configValue);
      } else if (config.valueType === 'boolean') {
          parsedValue = config.configValue.toLowerCase() === 'true';
      } else if (config.valueType === 'date') {
        parsedValue = new Date(config.configValue);
      }
      acc[config.configCode] = parsedValue;
      return acc; //  คืนค่า accumulator สำหรับรอบถัดไป
  }, {});

  return {
    data: formattedPreferences, // ส่งเป็น Object เช่น { USER_PREF_LANGUAGE: 'th', USER_PREF_TIME_FORMAT: '24h' }
    message: `All user config values fetched successfully.`,
    logActionType: 'USER_CONFIG_VALUES_READ',
    logResourceType: 'UserPreferences', // เปลี่ยน ResourceType
    logResourceId: userId,
    logDetails: { userId: userId, username: username, ipAddress: ipAddress }
  };
}));

// GET list items (auto-create ถ้ายังไม่มี)
router.get('/list/:code',auth, responseWrapper(async function getListbyCode(req, res) { 
  const { code } = req.params; // ดึง code จาก req.params
  const items = await SystemConfig.getListItems(code); 
  return { data: { code: code, items: items }, 
    message: `Config list for code ${code} fetched successfully.`,
    logActionType: 'SYSTEM_CONFIG_LIST_READ',
    logResourceType: 'SystemConfig',
    logDetails: { user: req.user.username, ip: req.ip }
   };
}));

// GET next running number in format yyyy-000001
router.get('/running/:code',auth, responseWrapper(async function getRunningNo(req, res) { 
  const { code } = req.params;
  const next = await SystemConfig.getRunningNumber(code);
  return { data: { code: code, running: next }, 
    message: `Next running number for ${code} fetched.`,
    logActionType: 'SYSTEM_CONFIG_RUNNING_READ',
    logResourceType: 'SystemConfig',
    logDetails: { user: req.user.username, ip: req.ip }
   };
}));

// POST insert new config
router.post('/insert', auth, responseWrapper(async function insertConfig(req, res) { 
  // ตรวจสอบ req.user ว่ามีค่าหรือไม่
  if (!req.user || !req.user.username) {
    throw createCustomError("Authentication required: User info not available.", 401);
  }
  req.body.updatedBy = req.user.username ||  "unknown";
  const config = await SystemConfig.insertConfig(req.body);
  return { data: config, 
    message: "Config inserted successfully.", 
    statusCode: 201,
    logActionType: 'SYSTEM_CONFIG_CREATE',
    logResourceType: 'SystemConfig',
    logDetails: { user: req.user.username, ip: req.ip }
   };
}));

// update existing config by code
router.post('/update/:code', auth, responseWrapper(async function updateConfig(req, res)  {
  const { code } = req.params;
  req.body.updatedBy = req.user.username || "unknown";

  const updated = await SystemConfig.updateConfig(code, req.body);
  if (!updated) {
    throw createCustomError(`Config with code ${code} not found for update.`, 404);
  }
  return { data: updated, 
    message: `Config code ${code} updated successfully.`,
    logActionType: 'SYSTEM_CONFIG_UPDATE',
    logResourceType: 'SystemConfig',
    logDetails: { user: req.user.username, ip: req.ip }
   };
}));


// === NEW: GET Config Structure by configType Parameter ===
router.post('/configstructure',auth, responseWrapper(async function getConfigStructure(req, res) { // <<< เพิ่ม Endpoint ใหม่
  // ดึง configType จาก Query Parameter (เช่น /api/systemconfig/configstructure?configType=User:Config)
  const { configType } = req.body;

  if (!configType) {
    throw createCustomError('configType query parameter is required.', 400);
  }

  // ดึงโครงสร้าง config จาก SystemConfig Model
  // ซึ่ง configType ของ SystemConfig record นั้นเองก็คือ "User:Config" หรือ "System:Config"
  const configItemsStructure = await SystemConfig.find({ configType: configType })
    .sort({ configCode: 1 }) // เรียงตาม configCode (ลำดับ)
    .select('configCode configDescription configValue items required'); // เลือก field ที่ต้องการ

  const formattedStructure = configItemsStructure.map(pref => {
    // Parse configValue เพื่อดึง order, elementType, และ required
    const [orderStr, elementType, requiredStr] = (pref.configValue || "0:string:false").split(':');
    const displayOrder = parseInt(orderStr, 10) || 0;
    const isRequired = requiredStr === 'true';

    return {
      code: pref.configCode, // ใช้ configCode เป็น Key สำหรับ form data
      label: pref.configDescription, // Use configDescription as the label
      elementType: elementType, // ดึงจาก configValue
      required: isRequired, // ดึงจาก configValue
      defaultValue: pref.configValue, // ค่า Default (ต้องระบุใน configValue หรือ field อื่น)
      options: pref.elementType === 'select' ? pref.items.filter(item => item.status) : undefined, // ตัวเลือกสำหรับ select
      displayOrder: displayOrder // ลำดับการแสดงผล
    };
  });

  // เรียงลำดับตาม displayOrder
  formattedStructure.sort((a, b) => a.displayOrder - b.displayOrder);

  return {
    data: formattedStructure,
    message: `Config structure for type "${configType}" fetched successfully.`,
    logActionType: 'SYSTEM_CONFIG_STRUCTURE_READ',
    logResourceType: 'SystemConfig',
    logDetails: { configType, user: req.user.username, ip: req.ip }
  };
}));

module.exports = router;