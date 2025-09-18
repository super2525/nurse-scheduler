// D:\WEB_PROJ\server\models\config.js (SystemConfig Model - FINAL & POWERFUL Version)

const mongoose = require('mongoose');
const { Schema } = mongoose;

const SystemConfigSchema = new Schema({
  configType: { type: String, required: true, index: true, trim: true }, // <<< ไม่มี enum, เพิ่ม trim
  configCode: { type: String, required: true, unique: true, index: true, uppercase: true, trim: true },
  configDescription: { type: String, trim: true }, // Label ที่แสดงใน UI หรือคำอธิบาย
  configValue: { type: String, default: "" },      // <<< เก็บ String "order:elementType:required" หรือค่าหลัก
  valueType: { type: String, enum: ["string", "number", "boolean", "json", "date"], default: "string" }, // <<< NEW: ระบุประเภทของ configValue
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
  required: { type: Boolean, default: false }, // <<< NEW: ดึงมาจาก configValue หรือเป็น field แยกก็ได้
  updatedBy: { type: String, default: "system" } // ใครเป็นคนอัปเดต (สำหรับ Audit)
}, { timestamps: true }); // createdAt, updatedAt โดย Mongoose

// === Static Methods สำหรับ SystemConfig ===

/**
 * ดึงค่า configValue ตาม configCode
 * หากไม่พบและ autoCreate = true, จะสร้าง config ใหม่พร้อมค่า default
 * @param {string} code - configCode ที่ต้องการ
 * @param {boolean} autoCreate - true เพื่อสร้าง config หากไม่พบ
 * @returns {Promise<object|null>} object { value: any, description: string, valueType: string, items: array } หรือ null
 */
SystemConfigSchema.statics.getValue = async function(code, autoCreate = true) {
  let config = await this.findOne({ configCode: code });

  if (!config && autoCreate) {
    config = new this({
      configCode: code,
      configDescription: `AUTO-GENERATED: please set description for ${code}`,
      configType: 'SystemSetting', // Default configType
      configValue: null,
      valueType: 'string', // Default valueType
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
    required: config.required
  } : null;
};

/**
 * ดึงรายการ items จาก configCode
 * หากไม่พบและ autoCreate = true, จะสร้าง config ใหม่พร้อม items default
 * @param {string} code - configCode ที่ต้องการ
 * @param {boolean} autoCreate - true เพื่อสร้าง config หากไม่พบ
 * @returns {Promise<Array<object>>} Array ของ items
 */
SystemConfigSchema.statics.getListItems = async function(code, autoCreate = true) {
  let config = await this.findOne({ configCode: code });

  if (!config && autoCreate) {
    config = new this({
      configCode: code,
      configDescription: `AUTO-GENERATED list: please set items for ${code}`,
      configType: 'SystemSetting',
      configValue: null,
      valueType: 'json', // items มักจะใช้คู่กับ valueType เป็น json หรือ list
      items: [ { value: 'genesis', label: 'Genesis Item', status: true } ], // Items default
      updatedBy: 'system_auto_create'
    });
    await config.save();
  }

  return config ? config.items : [];
};

/**
 * ดึง Running Number ถัดไปสำหรับ configCode ที่กำหนด
 * @param {string} code - configCode (เช่น 'INVOICE_RUNNING')
 * @returns {Promise<string>} Running Number ในรูปแบบ YYYY-000001
 */
SystemConfigSchema.statics.getRunningNumber = async function(code) {
  const currentYear = new Date().getFullYear();
  const yearCode = `${code}_${currentYear}`; // เช่น INVOICE_RUNNING_2023

  let config = await this.findOne({ configCode: yearCode });

  let nextNumber = 1;
  if (config && config.configValue && !isNaN(parseInt(config.configValue, 10))) {
    nextNumber = parseInt(config.configValue, 10) + 1;
    config.configValue = String(nextNumber); // เก็บเป็น String
    config.updatedBy = 'system_running_number';
    await config.save();
  } else {
    // สร้าง config ใหม่หรืออัปเดตถ้ามีอยู่แล้วแต่ configValue ไม่ใช่ number
    await this.findOneAndUpdate(
      { configCode: yearCode },
      { $set: {
          configDescription: `Running number for ${code} in ${currentYear}`,
          configType: 'RunningNumber',
          configValue: String(nextNumber), // เก็บเป็น String
          valueType: 'number',
          updatedBy: 'system_running_number'
      } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  return `${currentYear}-${nextNumber.toString().padStart(6, '0')}`;
};

/**
 * แทรก config ใหม่
 * @param {object} data - ข้อมูล config
 * @returns {Promise<object>} config ที่สร้างใหม่
 */
SystemConfigSchema.statics.insertConfig = async function(data) {
  const newConfig = new this(data);
  await newConfig.save();
  return newConfig;
};

/**
 * อัปเดต config ที่มีอยู่
 * @param {string} code - configCode ที่ต้องการอัปเดต
 * @param {object} data - ข้อมูลที่จะอัปเดต
 * @returns {Promise<object|null>} config ที่อัปเดตแล้ว หรือ null หากไม่พบ
 */
SystemConfigSchema.statics.updateConfig = async function(code, data) {
  delete data.configCode; // ไม่ควรอัปเดต configCode ผ่าน updateConfig
  // delete data.configType; // อาจจะอนุญาตให้อัปเดต configType ได้ ถ้าไม่ใช้ใน logic สำคัญ

  // ตั้งค่า updatedBy
  data.updatedBy = data.updatedBy || 'system';

  const updatedConfig = await this.findOneAndUpdate(
    { configCode: code },
    { $set: data }, // ใช้ $set เพื่ออัปเดตเฉพาะ fields ที่ระบุ
    { new: true } // คืนค่า document ที่อัปเดตแล้ว
  );
  return updatedConfig;
};

// === Index เพิ่มเติม ===
SystemConfigSchema.index({ configType: 1, configCode: 1 });

// const SystemConfig = mongoose.models.SystemConfig || mongoose.model('SystemConfig', SystemConfigSchema);
// module.exports = SystemConfig;

module.exports = mongoose.model("SystemConfig", SystemConfigSchema);
