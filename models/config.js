/* models\config.js  */

const mongoose = require('mongoose');
const { Schema } = mongoose;

const SystemConfigSchema = new Schema({
  configType: { type: String, required: true, index: true, trim: true }, // 'SystemSetting', 'RunningNumber', 'UserPreference', 'System:Config', 'User:Config', 'AuditRule', 'NotifyRule'
  configCode: {
    type: String,
    required: true,
    index: true,     // ยังคงมี index เพื่อความเร็วในการค้นหา
    uppercase: true,
    trim: true
  },
  configDescription: { type: String, trim: true }, // Label ที่แสดงใน UI หรือคำอธิบาย
  configValue: { type: String, default: "" },      // <<< เก็บ String "displayOrder:elementType"
  valueType: { type: String, enum: ["string", "number", "boolean", "json", "date"], default: "string" }, // ประเภทของ configValue
  items: { // สำหรับ SelectBox Items (ของ Preference หรือ Config ทั่วไป)
    type: [
      {
        value: { type: String, trim: true },
        label: { type: String, trim: true },
        status: { type: Boolean, default: true },
      }
    ],
    default: []
  },
  required: { type: Boolean, default: false }, // <<< ใช้ field นี้โดยตรงสำหรับ Required status
  updatedBy: { type: String, default: "system" } // ใครเป็นคนอัปเดต (สำหรับ Audit)
}, { timestamps: true }); // createdAt, updatedAt โดย Mongoose

// === Static Methods สำหรับ SystemConfig ===

/*
 * ดึงค่า configValue ตาม configCode
 * หากไม่พบและ autoCreate = true, จะสร้าง config ใหม่พร้อมค่า default
 * @param {string} code - configCode ที่ต้องการ
 * @param {string} type - configType ที่ต้องการ
 * @param {boolean} autoCreate - true เพื่อสร้าง config หากไม่พบ
 * @returns {Promise<object|null>} object { value: any, description: string, valueType: string, items: array, required: boolean } หรือ null
 */
SystemConfigSchema.statics.getValue = async function(code, type = 'SystemSetting', autoCreate = true) {
  let config = await this.findOne({ configCode: code, configType: type });

  if (!config && autoCreate) {
    config = new this({
      configCode: code,
      configDescription: `AUTO-GENERATED: please set description for ${code}`,
      configType: type,
      configValue: null,
      valueType: 'string',
      required: false, // Default required status
      updatedBy: 'system_auto_create'
    });
    await config.save();
  }

  // แปลง configValue ตาม valueType
  let parsedValue = config?.configValue;
  if (config && config.valueType === 'json' && typeof config.configValue === 'string') {
    try {
      parsedValue = JSON.parse(config.configValue);
    } catch (e) {
      console.warn(`SystemConfig.getValue: Failed to parse JSON configValue for code ${code}:`, e.message);
    }
  } else if (config && config.valueType === 'number' && typeof config.configValue === 'string') {
    parsedValue = parseFloat(config.configValue);
  } else if (config && config.valueType === 'boolean' && typeof config.configValue === 'string') {
    parsedValue = config.configValue.toLowerCase() === 'true';
  } else if (config && config.valueType === 'date' && typeof config.configValue === 'string') {
    parsedValue = new Date(config.configValue);
  }

  // คืนค่า object ที่มีข้อมูลครบถ้วน
  return config ? {
    value: parsedValue,
    description: config.configDescription,
    valueType: config.valueType,
    items: config.items,
    required: config.required // <<< ใช้ field นี้โดยตรง
  } : null;
};

/*
 * ดึงรายการ items จาก configCode
 * หากไม่พบและ autoCreate = true, จะสร้าง config ใหม่พร้อม items default
 * @param {string} code - configCode ที่ต้องการ
 * @param {string} type - configType ที่ต้องการ
 * @param {boolean} autoCreate - true เพื่อสร้าง config หากไม่พบ
 * @returns {Promise<Array<object>>} Array ของ items
 */
SystemConfigSchema.statics.getListItems = async function(code, type = 'SystemSetting', autoCreate = true) {
  let config = await this.findOne({ configCode: code, configType: type }); // ค้นหาด้วย configType ด้วย

  if (!config && autoCreate) {
    config = new this({
      configCode: code,
      configDescription: `AUTO-GENERATED list: please set items for ${code}`,
      configType: type, // ใช้ type ที่ส่งมา
      configValue: null,
      valueType: 'json', // items มักจะใช้คู่กับ valueType เป็น json หรือ list
      items: [ { value: 'genesis', label: 'Genesis Item', status: true } ], // Items default
      updatedBy: 'system_auto_create'
    });
    await config.save();
  }

  return config ? config.items : [];
};

/*
 * ดึง Running Number ถัดไปสำหรับ configCode ที่กำหนด
 * @param {string} code - configCode (เช่น 'INVOICE_RUNNING')
 * @param {string} type - configType ที่ต้องการ
 * @returns {Promise<string>} Running Number ในรูปแบบ YYYY-000001
 */
SystemConfigSchema.statics.getRunningNumber = async function(code, type = 'RunningNumber',Prefix='date') { // เพิ่ม type
  const currentYear = new Date().getFullYear();
  const yearCode = `${code}_${currentYear}`; // เช่น INVOICE_RUNNING_2023

  let config = await this.findOne({ configCode: yearCode, configType: type }); // ค้นหาด้วย configType ด้วย

  let nextNumber = 1;
  if (config && config.configValue && !isNaN(parseInt(config.configValue, 10))) {
    nextNumber = parseInt(config.configValue, 10) + 1;
    config.configValue = String(nextNumber); // เก็บเป็น String
    config.updatedBy = 'system_running_number';
    await config.save();
  } else {
    // สร้าง config ใหม่หรืออัปเดตถ้ามีอยู่แล้วแต่ configValue ไม่ใช่ number
    await this.findOneAndUpdate(
      { configCode: yearCode, configType: type }, // <<< ค้นหาด้วย configType ด้วย
      { $set: {
          configDescription: `Running number for ${code} in ${currentYear}`,
          configType: type, // ใช้ type ที่ส่งมา
          configValue: String(nextNumber), // เก็บเป็น String
          valueType: 'number',
          updatedBy: 'system_running_number'
      } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }
  if(Prefix==='year'){
    return `${currentYear}-${nextNumber.toString().padStart(6, '0')}`;
  }else if(Prefix==='date'){
    const currentDate = new Date();
    const month = (currentDate.getMonth() + 1).toString().padStart(2, '0'); // เดือน (0-11) +1 และเติม 0 ข้างหน้า
    const day = currentDate.getDate().toString().padStart(2, '0'); // วัน และเติม 0 ข้างหน้า
    return `${currentYear}${month}${day}-${nextNumber.toString().padStart(6, '0')}`;
  } else
    return `${Prefix}-${nextNumber.toString().padStart(6, '0')}`;
};

/*
 * แทรก config ใหม่
 * @param {object} data - ข้อมูล config
 * @returns {Promise<object>} config ที่สร้างใหม่
 */
SystemConfigSchema.statics.insertConfig = async function(data) {
  const newConfig = new this(data);
  await newConfig.save();
  return newConfig;
};

/*
 * อัปเดต config ที่มีอยู่
 * @param {string} code - configCode ที่ต้องการอัปเดต
 * @param {string} type - configType ที่ต้องการ
 * @param {object} data - ข้อมูลที่จะอัปเดต
 * @returns {Promise<object|null>} config ที่อัปเดตแล้ว หรือ null หากไม่พบ
 */
SystemConfigSchema.statics.updateConfig = async function(code, type, data) { // <<< เพิ่ม type
  delete data.configCode; // ไม่ควรอัปเดต configCode ผ่าน updateConfig
  // delete data.configType; // อาจจะอนุญาตให้อัปเดต configType ได้ ถ้าไม่ใช้ใน logic สำคัญ

  // ตั้งค่า updatedBy
  data.updatedBy = data.updatedBy || 'system';

  const updatedConfig = await this.findOneAndUpdate(
    { configCode: code, configType: type }, // <<< ค้นหาด้วย configType ด้วย
    { $set: data }, // ใช้ $set เพื่ออัปเดตเฉพาะ fields ที่ระบุ
    { new: true } // คืนค่า document ที่อัปเดตแล้ว
  );
  return updatedConfig;
};

// === Index เพิ่มเติม ===
// คู่ของ (configType, configCode) ต้องไม่ซ้ำกัน
SystemConfigSchema.index({ configType: 1, configCode: 1 }, { unique: true });

// === Export the Model ===
module.exports = mongoose.models.SystemConfig || mongoose.model('SystemConfig', SystemConfigSchema);

// module.exports = mongoose.model("SystemConfig", SystemConfigSchema);
