/* routes\systemconfig.js*/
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

router.get('/types', auth, responseWrapper(async function getSystemConfigTypes(req, res) {
  const configTypes = await SystemConfig.distinct('configType');
  
  // === NEW: Filter out ":Config" types ===
  const formattedTypes = configTypes
    .filter(type => type && type !== 'undefined' && !type.includes(':Config')) // <<< เพิ่ม !type.includes(':Config')
    .map(type => ({ value: type, text: type }));
  // =====================================

  return {
    data: formattedTypes,
    message: 'Config types retrieved successfully.',
    logActionType: 'SYSTEM_CONFIG_TYPES_READ',
    logResourceType: 'SystemConfig',
    logDetails: { user: req.user.username, ip: req.ip }
  };
}));

// ดึง configs ตาม type ที่เลือก
router.get('/type/:type',auth, responseWrapper(async function getTypeByType(req, res) { 
  const { type } = req.params; // ดึง type จาก req.params
  const configs = await SystemConfig.find({ configType: type });
  return { data: configs, message: `Configs for type ${type} retrieved successfully.`, 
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
    message: `Config code ${code} retrieved successfully.`,
    logActionType: 'SYSTEM_CONFIG_VALUE_READ',
    logResourceType: 'SystemConfig',
    logDetails: { user: req.user.username, ip: req.ip }
  };
}));

// GET list items (auto-create ถ้ายังไม่มี)
router.get('/list/:code',auth, responseWrapper(async function getListbyCode(req, res) { 
  const { code } = req.params; // ดึง code จาก req.params
  const items = await SystemConfig.getListItems(code); 
  return { data: { code: code, items: items }, 
    message: `Config list for code ${code} retrieved successfully.`,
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
    message: `Next running number for ${code} retrieved.`,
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
      // options: pref.elementType === 'select' ? pref.items.filter(item => item.status) : undefined, // ตัวเลือกสำหรับ select
      items: pref.items && pref.items.length > 0 ? pref.items.filter(item => item.status) : undefined, // ตัวเลือกสำหรับ select
      displayOrder: displayOrder // ลำดับการแสดงผล
    };
  });

  // เรียงลำดับตาม displayOrder
  formattedStructure.sort((a, b) => a.displayOrder - b.displayOrder);

  return {
    data: formattedStructure,
    message: `Config structure for type "${configType}" retrieved successfully.`,
    logActionType: 'SYSTEM_CONFIG_STRUCTURE_READ',
    logResourceType: 'SystemConfig',
    logDetails: { configType, user: req.user.username, ip: req.ip }
  };
}));

router.post('/saveUserConfig',auth, responseWrapper(async function saveUserConfig(req, res) { // <<< เพิ่ม Endpoint ใหม่
  const userId = req.user.userId;
  const username = req.user.username;
  const ipAddress = req.ip;

  const updatedPreferences = req.body; // รับ Object { prefCode: prefValue, ... } จาก Frontend
  console.log('saveUserConfig - updatedPreferences: ', updatedPreferences);
  try {
    const userConfigType = `${userId}:Config`; // configType สำหรับ User คนนี้ (เช่น "653a1b2c...:Config")
    console.log('userConfigType: ',userConfigType);

    // วนลูปผ่าน updatedPreferences เพื่อ upsert ค่าแต่ละ Preference ลงใน SystemConfig
    const savedConfigRecords = [];
    for (const prefCode in updatedPreferences) {
      // ตรวจสอบว่า property นั้นเป็นของ Object จริงๆ (ไม่ใช่จาก prototype chain)
      if (Object.hasOwnProperty.call(updatedPreferences, prefCode)) {
        const prefValue = updatedPreferences[prefCode];

        // 1. ดึงโครงสร้างของ Preference นั้นๆ เพื่อหา valueType, required (ถ้าจำเป็น)
        //    จาก SystemConfig ที่มี configType: 'User:Config'
        const prefStructure = await SystemConfig.findOne({ configType: 'User:Config', configCode: prefCode });

        // 2. กำหนด valueTypeToSave และ valueToSave ให้เหมาะสม
        let valueTypeToSave = prefStructure?.valueType || 'string'; // ใช้ valueType จากโครงสร้าง
        let valueToSave;

        if (valueTypeToSave === 'json') {
            valueToSave = JSON.stringify(prefValue);
        } else if (valueTypeToSave === 'boolean') {
            valueToSave = String(!!prefValue); // แปลงเป็น "true" หรือ "false" String
        } else if (valueTypeToSave === 'number') {
            valueToSave = String(parseFloat(prefValue)); // เก็บเป็น String
        } else if (valueTypeToSave === 'date') {
            valueToSave = new Date(prefValue).toISOString(); // เก็บเป็น ISO String
        } else { // 'string' หรือ unknown
            valueToSave = String(prefValue);
        }

        // 3. ทำการ upsert (Update หรือ Insert) ลงใน SystemConfig
        const updatedRecord = await SystemConfig.findOneAndUpdate(
          { configType: userConfigType, configCode: prefCode }, // ค้นหาด้วย configType และ configCode
          {
            $set: {
              configValue: valueToSave,
              valueType: valueTypeToSave,
              configDescription: prefStructure?.configDescription || `User preference for ${prefCode}`, // ใช้ Description จาก Structure
              updatedBy: username
            },
            $setOnInsert: { // ถ้าเป็น Insert ใหม่, ให้ตั้งค่าเหล่านี้
                required: prefStructure?.required || false // ใช้ required จาก Structure
            }
          },
          { upsert: true, new: true, setDefaultsOnInsert: true } // ถ้าไม่มีให้สร้างใหม่, คืนค่า document ที่อัปเดตแล้ว
        );
        savedConfigRecords.push(updatedRecord);
        console.log(`Preference ${prefCode} saved/updated for user ${userId}:`, updatedRecord);
      }
    }
    /*
    // 4. คืนค่า Preferences ล่าสุดของ User (เหมือน GET /userConfigValue)
    //    เพื่อให้ Frontend มีข้อมูลที่ถูกต้องหลังจาก Save
    const finalPreferences = await SystemConfig.find({ configType: userConfigType })
        .sort({ configCode: 1 })
        .select('configCode configValue valueType');
    const formattedFinalPreferences = finalPreferences.reduce((acc, config) => {
        let parsedValue = config.configValue;
        if (config.valueType === 'json') { try { parsedValue = JSON.parse(config.configValue); } catch (e) {  } }
        else if (config.valueType === 'number') { parsedValue = parseFloat(config.configValue); }
        else if (config.valueType === 'boolean') { parsedValue = config.configValue.toLowerCase() === 'true'; }
        else if (config.valueType === 'date') { parsedValue = new Date(config.configValue); }
        acc[config.configCode] = parsedValue;
        return acc;
    }, {});
    */

    return {
      data: {}, // เปล่าๆ เพราะ Frontend รู้แล้วว่าค่าเป็นอะไร
      message: "User preferences updated successfully.",
      logActionType: 'USER_PREFERENCES_UPDATE',
      logResourceType: 'UserPreferences',
      logResourceId: userId,
      logDetails: { userId: userId, username: username, ipAddress: ipAddress, updatedPreferences: req.body },
      notifyClients: true // ส่ง Notification เมื่อ Preferences ถูกอัปเดต
    };

  } catch (err) {
    console.error("Error saving user preferences in handler:", err);
    throw err; // โยน Error ให้ responseWrapper จัดการ
  }
}));

router.get('/userConfigValue',auth, responseWrapper(async function getUserConfigValue(req, res) { // <<< เพิ่ม Endpoint ใหม่
  const userId = req.user.userId; // ได้มาจาก token
  const username = req.user.username; // สำหรับ Audit Log
  const ipAddress = req.ip;           // สำหรับ Audit Log

  // ดึงค่า config (Preference) ทั้งหมดของ User คนนี้
  // configType จะเป็น userId:Config (เช่น "653a1b2c...:Config")
  const confUser = `${userId}:Config`;
  console.log('conUser: ',confUser);
  const userConfigValues = await SystemConfig.find({ configType: confUser })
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
    message: `All user config values retrieved successfully.`,
    logActionType: 'USER_CONFIG_VALUES_READ',
    logResourceType: 'UserPreferences', // เปลี่ยน ResourceType
    logResourceId: userId,
    logDetails: { userId: userId, username: username, ipAddress: ipAddress }
  };
}));

module.exports = router;