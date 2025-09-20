// D:\WEB_PROJ\server\routes\systemconfig.js (FINAL & COMPLETE System Config Routes)

const express = require('express');
const router = express.Router();
const SystemConfig = require('../models/config'); // SystemConfig Model
const auth = require('../middleware/authen'); // Authentication Middleware
const responseWrapper = require('../middleware/wrapper'); // Response Wrapper

// --- Helper function สำหรับสร้าง Custom Error ---
const createCustomError = (message, statusCode = 500, errorName = "APIError") => {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.name = errorName;
  return error;
};

// =========================================================================
// PROTECTED ROUTES: ทุก Route ในไฟล์นี้ต้องการการยืนยันตัวตน (Authentication)
// =========================================================================

router.use(auth); // ใช้ auth Middleware สำหรับทุก Route ที่อยู่ด้านล่างนี้


// 1. GET /api/systemconfig/getTypesList
//    - ดึงประเภท config ต่าง ๆ (สำหรับ dxSelectBox ของ Admin)
router.get('/getTypesList', responseWrapper(async function getSystemConfigTypesList(req, res) { // <<< ตั้งชื่อฟังก์ชัน
  const configTypes = await SystemConfig.distinct('configType');
  const formattedTypes = configTypes
    .filter(type => type && type !== 'undefined' && !type.includes(':Config')) // Filter out ":Config" types
    .map(type => ({ value: type, text: type }));

  return {
    data: formattedTypes,
    message: 'Config types retrieved successfully.',
    logActionType: 'SYSTEM_CONFIG_TYPES_READ',
    logResourceType: 'SystemConfig',
    logDetails: { user: req.user.username, ip: req.ip }
  };
}));

// 2. GET /api/systemconfig/getConfigsByType/:type
//    - ดึง configs ทั้งหมดตาม configType ที่เลือก (สำหรับ dxDataGrid ของ Admin)
router.get('/getConfigsByType/:configType', responseWrapper(async function getSystemConfigsByType(req, res) { // <<< เปลี่ยน Parameter เป็น :configType
  const { configType } = req.params; // ดึง configType จาก req.params

  if (!configType || configType.trim() === '') {
    throw createCustomError('configType parameter is required.', 400);
  }
  const configs = await SystemConfig.find({ configType: configType }).sort({ configCode: 1 }); // เรียงตาม configCode
  
  return {
    data: configs,
    message: `Configs for type ${configType} retrieved successfully.`,
    logActionType: 'SYSTEM_CONFIG_READ_BY_TYPE',
    logResourceType: 'SystemConfig',
    logResourceId: configType, // resourceId คือ configType
    logDetails: { configType, user: req.user.username, ip: req.ip } // ใช้ configType
  };
}));

// 3. GET /api/systemconfig/getConfigValue/:configCode
//    - ดึงค่า configValue + description (auto-create ถ้ายังไม่มี)
router.get('/getConfigValue/:configCode', responseWrapper(async function getSystemConfigValueByCode(req, res) { // <<< เปลี่ยน Parameter เป็น :configCode
  const { configCode } = req.params; // ดึง configCode จาก req.params
  const configType = req.query.configType || 'SystemSetting'; // <<< NEW: รับ configType จาก req.query

  if (!configCode || configCode.trim() === '') { throw createCustomError('configCode parameter is required.', 400); } 
  if (!configType || configType.trim() === '') { throw createCustomError('configType query parameter is required.', 400); } 
  
  // เรียกใช้ SystemConfig.getValue (ต้องส่ง configType ไปด้วย)
  const result = await SystemConfig.getValue(configCode, configType, true); // true คือ autoCreate หากไม่พบ
  if (!result) {
    throw createCustomError(`Config with code ${configCode} and type ${configType} not found.`, 404);
  }
  return {
    data: { configCode, configType, configValue: result.value, configDescription: result.description, valueType: result.valueType, items: result.items, required: result.required },
    message: `Config code ${configCode} & type ${configType} retrieved successfully.`,
    logActionType: 'SYSTEM_CONFIG_VALUE_READ',
    logResourceType: 'SystemConfig',
    logResourceId: configCode,
    logDetails: { configCode, configType, user: req.user.username, ip: req.ip }
  };
}));

// 4. GET /api/systemconfig/getItemsList/:configCode
//    - ดึงรายการ items (auto-create ถ้ายังไม่มี)
router.get('/getItemsList/:configCode', responseWrapper(async function getSystemConfigListItems(req, res) { // <<< เปลี่ยน Parameter เป็น :configCode
  const { configCode } = req.params; // ดึง configCode จาก req.params
  const configType = req.query.configType || 'SystemSetting'; // <<< NEW: รับ configType จาก req.query

  if (!configCode || configCode.trim() === '') { throw createCustomError('configCode parameter is required.', 400); } 
  if (!configType || configType.trim() === '') { throw createCustomError('configType query parameter is required.', 400); }   
  
  // เรียกใช้ SystemConfig.getListItems (ต้องส่ง configType ไปด้วย)
  const items = await SystemConfig.getListItems(configCode, configType, true);
  return {
    data: { configCode, configType, items: items }, // <<< ส่ง configType กลับไปด้วย
    message: `Config list for code ${configCode} & type ${configType} retrieved successfully.`,
    logActionType: 'SYSTEM_CONFIG_LIST_READ',
    logResourceType: 'SystemConfig',
    logResourceId: configCode,
    logDetails: { configCode, configType, user: req.user.username, ip: req.ip }
   };
}));

// 5. GET /api/systemconfig/getRunning/:configCode
//    - ดึง Running Number ถัดไปใน format yyyy-000001
router.get('/getRunning/:configCode', responseWrapper(async function getRunningNumber(req, res) { // <<< เปลี่ยน Parameter เป็น :configCode
  const { configCode } = req.params;
  // const configType = req.params.configType || 'RunningNumber'; // <<< รับ configType จาก req.query
  const configType = req.query.configType || 'RunningNumber'; // <<< ควรรับจาก req.query

  if (!configCode || configCode.trim() === '') { throw createCustomError('configCode parameter is required.', 400); }
  
  const next = await SystemConfig.getRunningNumber(configCode, configType); // <<< ส่ง configType
  return {
    data: { configCode, configType, running: next }, // <<< ส่ง configType กลับไปด้วย
    message: `Next running number for ${configCode} & type ${configType} retrieved.`,
    logActionType: 'SYSTEM_CONFIG_RUNNING_READ',
    logResourceType: 'SystemConfig',
    logResourceId: configCode,
    logDetails: { configCode, nextNumber: next, configType, user: req.user.username, ip: req.ip }
  };
}));

// 6. POST /api/systemconfig/insertConfig
//    - แทรก config ใหม่
router.post('/insertConfig', responseWrapper(async function insertSystemConfig(req, res) { // <<< ตั้งชื่อฟังก์ชัน
  req.body.updatedBy = req.user.username || "unknown";
  const config = await SystemConfig.insertConfig(req.body);
  console.log('req.body Data: ',req.body);
  console.log('req.body.data Data: ',req.body.data);
  
  return {
    data: config,
    message: "Config inserted successfully.",
    statusCode: 201,
    logActionType: 'SYSTEM_CONFIG_CREATE',
    logResourceType: 'SystemConfig',
    logResourceId: config._id,
    logDetails: { newConfig: req.body, createdBy: req.user.username, ip: req.ip },
    notifyClients: true,
    notificationLink: `/pages/systemconfig.html?type=${config.configType}&code=${config.configCode}`,
    notificationIcon: 'wrench'
  };
}));

// 7. PUT /api/systemconfig/updateConfig
//    - อัปเดต config ที่มีอยู่ (รับ configCode และ configType จาก req.body)
router.put('/updateConfig', responseWrapper(async function updateSystemConfig(req, res) { // <<< เปลี่ยนเป็น PUT และ Path เป็น /updateConfig
  const { configCode, configType } = req.body.data; // <<< รับ configCode และ configType จาก req.body
  req.body.updatedBy = req.user.username || "unknown";

  if (!configCode || configCode.trim() === '') { throw createCustomError('configCode in body is required.', 400); }
  if (!configType || configType.trim() === '') { throw createCustomError('configType in body is required.', 400); }

  const updated = await SystemConfig.updateConfig(configCode, configType, req.body);
  if (!updated) {
    throw createCustomError(`Config with code ${configCode} and type ${configType} not found for update.`, 404);
  }
  return {
    data: updated,
    message: `Config code ${configCode} updated successfully.`,
    logActionType: 'SYSTEM_CONFIG_UPDATE',
    logResourceType: 'SystemConfig',
    logResourceId: configCode,
    logDetails: { configCode, configType, updatedFields: req.body, updatedBy: req.user.username, ip: req.ip },
    notifyClients: true,
    notificationLink: `/pages/systemconfig.html?type=${updated.configType}&code=${updated.configCode}`,
    notificationIcon: 'wrench'
  };
}));

// 8. GET /api/systemconfig/configstructure
// Endpoint นี้จะดึงโครงสร้างของ Configs และจะสร้าง Default Structure ให้เองถ้ายังไม่มี
router.get('/configstructure',auth, responseWrapper(async function getConfigStructure(req, res) { // <<< ใช้ชื่อเดิม /configstructure
  const { configType } = req.query; // เช่น 'User:Config', 'SystemSetting:Config'

  if (!configType) { throw createCustomError('configType query parameter is required.', 400, "MissingParameter"); }

  let configItemsStructure = await SystemConfig.find({ configType: configType })
    .sort({ configCode: 1 })
    .select('configCode configDescription configValue items required valueType');

  // === 1. Logic เพื่อสร้าง Default Structure ถ้ายังไม่มี (Auto-Create) ===
  if (!configItemsStructure || configItemsStructure.length === 0) {

    let defaultStructureData = [];
    if (configType === 'User:Config') {
      const runningNumberPref = await SystemConfig.getRunningNumber('USER_PREF', 'RunningNumber', 'USR'); //3rd Parameter is Prefix for Running Number
      defaultStructureData = [
        { configCode: runningNumberPref, configDescription: "ภาษาที่ต้องการ", configType: "User:Config",
          configValue: "1:select", valueType: "string", required: true,
          items: [{ value: "th", label: "ไทย", status: true }, { value: "en", label: "English", status: true }]
        },
      ];
      // Note: runningNumber ต้องสร้าง ID ที่ไม่ซ้ำกันสำหรับแต่ละ Preference.
      // การใช้ .replace('USER_PREF', 'USR_FMT') เป็น workaround, อาจต้องปรับ Logic getRunningNumber
      // ให้สร้าง Code ที่ Unique กว่านี้สำหรับแต่ละ Field หรือใช้ UUID
    } else { // สำหรับ Config Type อื่นๆ (เช่น SystemSetting:Config, AuditRule:Config)
      const runningNumberSys = await SystemConfig.getRunningNumber('SYS_CONF', 'RunningNumber', 'SYS'); //3rd Parameter is Prefix for Running Number
      defaultStructureData = [
        {
          configCode: runningNumberSys, // รหัสชั่วคราว
          configDescription: "Please edit configuration details",
          configType: configType,
          configValue: "0:string",
          valueType: "string",
          required: false,
          items: []
        }
      ];
    }

    // ทำการ upsert Records เหล่านี้
    const savedDefaultStructures = [];
    for (const data of defaultStructureData) {
      const savedConfig = await SystemConfig.findOneAndUpdate(
        { configType: data.configType, configCode: data.configCode },
        { $set: data, updatedBy: req.user.username || 'system_auto_create' }, // เพิ่ม updatedBy
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      savedDefaultStructures.push(savedConfig);
    }
    configItemsStructure = savedDefaultStructures; // ใช้ Structure ที่เพิ่งสร้าง/อัปเดต
  }
  // =====================================================================

  // === 2. Format Structure สำหรับ Frontend (ทำงานเสมอ) ===
  const formattedStructure = configItemsStructure.map(pref => {
    const [orderStr, elementType] = (pref.configValue || "0:string").split(':');
    const displayOrder = parseInt(orderStr, 10) || 0;

    return {
      code: pref.configCode,
      label: pref.configDescription,
      elementType: elementType,
      required: pref.required,
      defaultValue: pref.configValue,
      items: pref.items ,
      displayOrder: displayOrder,
      valueType: pref.valueType
    };
  });

  formattedStructure.sort((a, b) => a.displayOrder - b.displayOrder);

  // === 3. Return Response ===
  return {
    data: formattedStructure,
    message: `Config structure for type "${configType}" retrieved successfully.`,
    logActionType: 'SYSTEM_CONFIG_STRUCTURE_READ',
    logResourceType: 'SystemConfig',
    logDetails: { configType, user: req.user.username, ip: req.ip }
  };
}));

module.exports = router;
