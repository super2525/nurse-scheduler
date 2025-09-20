/* routes\userconfig.js */

const express = require('express');
const router = express.Router();
const User = require('../models/user'); // User Model
const SystemConfig = require('../models/config'); // SystemConfig Model (สำหรับโครงสร้าง Preference)
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken'); // สำหรับ re-issue token (ถ้าใช้)
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const auth = require('../middleware/authen');
const responseWrapper = require('../middleware/wrapper');

// --- Helper function สำหรับสร้าง Custom Error ---
const createCustomError = (message, statusCode = 500, errorName = "APIError") => {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.name = errorName;
  return error;
};

// --- Multer Configuration สำหรับ Profile Avatar ---
const uploadDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) { fs.mkdirSync(uploadDir, { recursive: true }); }
const storage = multer.diskStorage({
  destination: function (req, file, cb) { cb(null, uploadDir); },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});
const upload = multer({
  storage: storage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB limit
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) { throw createCustomError('Only image files are allowed!', 400, "InvalidFileTypeError"); }
    cb(null, true);
  }
});

// =========================================================================
// PROTECTED ROUTES: ทุก Route ในไฟล์นี้ต้องการการยืนยันตัวตน (Authentication)
// =========================================================================

router.use(auth); // ใช้ auth Middleware สำหรับทุก Route ที่อยู่ด้านล่างนี้


// GET current user info (for profile page)
router.get('/getUserInfo', responseWrapper(async function getUserInfo(req, res) { // <<< ตั้งชื่อฟังก์ชัน
  const userId = req.user.userId;
  const username = req.user.username;
  const ipAddress = req.ip;

  const user = await User.findById(userId).select('-password');
  if (!user) { throw createCustomError('User profile not found.', 404); }

  return {
    data: user,
    message: "User information retrieved successfully.",
    logActionType: 'USER_PROFILE_READ',
    logResourceType: 'User',
    logResourceId: userId,
    logDetails: { userId: userId, username: username, ipAddress: ipAddress }
  };
}));

// POST update user info (for profile page)
router.post('/postUserInfo', upload.single('avatar'), responseWrapper(async function postUserInfo(req, res) { // <<< ตั้งชื่อฟังก์ชัน
  const userId = req.user.userId;
  const username = req.user.username;
  const ipAddress = req.ip;
  const avatarFile = req.file;

  try {
    const user = await User.findById(userId);
    if (!user) {
      if (avatarFile) fs.unlinkSync(avatarFile.path);
      throw createCustomError('User not found for update.', 404);
    }

    // ลบรูปเก่าถ้ามีการอัปโหลดรูปใหม่
    if (avatarFile && user.avatar && user.avatar.startsWith('/uploads/')) {
        const oldAvatarFilename = path.basename(user.avatar);
        if (oldAvatarFilename !== path.basename(avatarFile.filename)) {
            const oldAvatarPath = path.join(uploadDir, oldAvatarFilename);
            if (fs.existsSync(oldAvatarPath)) {
                fs.unlink(oldAvatarPath, (err) => {
                    if (err) console.error('Error deleting old avatar:', err);
                });
            }
        }
    }

    // อัปเดตข้อมูลผู้ใช้
    user.username = req.body.username || user.username; // พิจารณาว่าอนุญาตให้เปลี่ยน username หรือไม่
    user.displayName = req.body.displayName || user.displayName;
    user.fullName = req.body.fullName || user.fullName;
    user.email = req.body.email || user.email; // ถ้าเปลี่ยนอีเมล อาจต้องส่งยืนยันใหม่
    user.phone = req.body.phone || user.phone;
    user.avatar = avatarFile ? `/uploads/${avatarFile.filename}` : user.avatar;

    // อัปเดต preferences ถ้ามี
    if (req.body.preferences) {
      try { user.preferences = JSON.parse(req.body.preferences); }
      catch (jsonErr) { user.preferences = req.body.preferences; }
    }
    
    await user.save();
    const updatedUser = await User.findById(userId).select('-password');

    return {
      data: updatedUser,
      message: 'Profile updated successfully',
      logActionType: 'USER_PROFILE_UPDATE',
      logResourceType: 'User',
      logResourceId: userId,
      logDetails: { userId, updatedFields: req.body, newAvatar: !!avatarFile, ipAddress: ipAddress },
      notifyClients: true
    };
  } catch (err) {
    console.error('Error updating user info in handler:', err);
    if (avatarFile && fs.existsSync(avatarFile.path)) { fs.unlinkSync(avatarFile.path); }
    throw err;
  }
}));

// Change Password Route
router.post('/change-password', responseWrapper(async function changePassword(req, res) { // <<< ตั้งชื่อฟังก์ชัน
  const userId = req.user.userId;
  const username = req.user.username;
  const ipAddress = req.ip;

  try {
    const { oldPassword, newPassword } = req.body;
    if (!oldPassword || !newPassword) { throw createCustomError('Current password and new password are required.', 400); }
    const user = await User.findById(userId).select('+password');
    if (!user) { throw createCustomError('User not found.', 404); }
    const passwordMatch = await bcrypt.compare(oldPassword, user.password);
    if (!passwordMatch) { throw createCustomError('Current password is incorrect.', 401, "InvalidPassword"); }

    user.password = newPassword;
    user.security.lastPasswordChange = new Date();
    await user.save();

    return {
      message: 'Password changed successfully.',
      logActionType: 'USER_CHANGE_PASSWORD',
      logResourceType: 'Auth',
      logResourceId: userId,
      logDetails: { userId: userId, username: username, ipAddress: ipAddress },
      notifyClients: true
    };
  } catch (err) {
    console.error("Change password error in handler:", err);
    throw err;
  }
}));

// GET User Preferences (ดึงค่า Preferences ส่วนตัว)
router.get('/preferences', responseWrapper(async function getUserPreferences(req, res) { // <<< ตั้งชื่อฟังก์ชัน
    const userId = req.user.userId;
    const username = req.user.username;
    const ipAddress = req.ip;

    // ดึงโครงสร้างของ User Preferences จาก SystemConfig Model
    const preferencesStructureResponse = await SystemConfig.find({ configType: 'User:Config' })
        .sort({ configCode: 1 })
        .select('configCode configDescription configValue valueType items required'); // <<< select fields ครบถ้วน

    // ดึงค่า Preferences ของ User จาก SystemConfig Model (configType: 'userId:Config')
    const userConfigType = `${userId}:Config`;
    const userConfigValues = await SystemConfig.find({ configType: userConfigType })
        .sort({ configCode: 1 })
        .select('configCode configValue valueType');

    // สร้าง Map ของค่า Preference ปัจจุบันของ User
    const currentUserValuesMap = userConfigValues.reduce((acc, config) => {
        let parsedValue = config.configValue;
        if (config.valueType === 'json') { try { parsedValue = JSON.parse(config.configValue); } catch (e) { /* ... */ } }
        else if (config.valueType === 'number') { parsedValue = parseFloat(config.configValue); }
        else if (config.valueType === 'boolean') { parsedValue = config.configValue.toLowerCase() === 'true'; }
        else if (config.valueType === 'date') { parsedValue = new Date(config.configValue); }
        acc[config.configCode] = parsedValue;
        return acc;
    }, {});
    
    // ผสานโครงสร้างและค่าปัจจุบันเข้าด้วยกัน
    const formattedPreferences = preferencesStructureResponse.map(pref => {
        const [orderStr, elementType] = (pref.configValue || "0:string").split(':');
        const displayOrder = parseInt(orderStr, 10) || 0;
        
        // คืนค่าที่รวมโครงสร้าง + ค่าปัจจุบัน + default (ถ้าไม่มีค่าปัจจุบัน)
        return {
            code: pref.configCode,
            label: pref.configDescription,
            elementType: elementType,
            required: pref.required,
            defaultValue: pref.configValue, // ใช้ค่า Default จากโครงสร้าง (ถ้ามี)
            options: pref.items && pref.items.length > 0 ? pref.items.filter(item => item.status) : undefined,
            displayOrder: displayOrder,
            currentValue: currentUserValuesMap[pref.configCode] !== undefined ? currentUserValuesMap[pref.configCode] : pref.configValue // ค่าปัจจุบันของ User หรือ Default จากโครงสร้าง
        };
    });

    return {
        data: formattedPreferences, // ส่งโครงสร้างและค่าปัจจุบันให้ Frontend
        message: "User preferences retrieved successfully.",
        logActionType: 'USER_PREFERENCES_READ',
        logResourceType: 'User',
        logResourceId: userId,
        logDetails: { userId: userId, username: username, ipAddress: ipAddress }
    };
}));

// PUT Update User Preferences (อัปเดตค่า Preferences ส่วนตัว)
router.put('/preferences', responseWrapper(async function updatePreferences(req, res) { // <<< ตั้งชื่อฟังก์ชัน
    const userId = req.user.userId;
    const username = req.user.username;
    const ipAddress = req.ip;

    const updatedPreferences = req.body; // รับ Object { prefCode: prefValue, ... } จาก Frontend

    try {
        // วนลูปผ่าน updatedPreferences เพื่อ upsert ค่าแต่ละ Preference ลงใน SystemConfig
        const savedConfigRecords = [];
        for (const prefCode in updatedPreferences) {
            if (Object.hasOwnProperty.call(updatedPreferences, prefCode)) {
                const prefValue = updatedPreferences[prefCode];

                // 1. ดึงโครงสร้างของ Preference นั้นๆ เพื่อหา valueType, required (จาก configType: 'User:Config')
                const prefStructure = await SystemConfig.findOne({ configType: 'User:Config', configCode: prefCode });

                // 2. กำหนด valueTypeToSave และ valueToSave ให้เหมาะสม
                let valueTypeToSave = prefStructure?.valueType || 'string';
                let valueToSave;

                if (valueTypeToSave === 'json') { valueToSave = JSON.stringify(prefValue); }
                else if (valueTypeToSave === 'boolean') { valueToSave = String(!!prefValue); }
                else if (valueTypeToSave === 'number') { valueToSave = String(parseFloat(prefValue)); }
                else if (valueTypeToSave === 'date') { valueToSave = new Date(prefValue).toISOString(); }
                else { valueToSave = String(prefValue); }

                // 3. ทำการ upsert (Update หรือ Insert) ลงใน SystemConfig
                const updatedRecord = await SystemConfig.findOneAndUpdate(
                  { configType: `${userId}:Config`, configCode: prefCode }, // ค้นหาด้วย configType: 'userId:Config'
                  {
                    $set: {
                      configValue: valueToSave,
                      valueType: valueTypeToSave,
                      configDescription: prefStructure?.configDescription || `User preference for ${prefCode}`,
                      updatedBy: username
                    },
                    $setOnInsert: { // ถ้าเป็น Insert ใหม่, ให้ตั้งค่าเหล่านี้
                        required: prefStructure?.required || false
                    }
                  },
                  { upsert: true, new: true, setDefaultsOnInsert: true }
                );
                savedConfigRecords.push(updatedRecord);
            }
        }
        
        // คืนค่า Preferences ล่าสุดของ User (เหมือน GET /userConfigValue)
        const finalPreferences = await SystemConfig.find({ configType: `${userId}:Config` })
            .sort({ configCode: 1 })
            .select('configCode configValue valueType');
        const formattedFinalPreferences = finalPreferences.reduce((acc, config) => {
            let parsedValue = config.configValue;
            if (config.valueType === 'json') { try { parsedValue = JSON.parse(config.configValue); } catch (e) { /* ... */ } }
            else if (config.valueType === 'number') { parsedValue = parseFloat(config.configValue); }
            else if (config.valueType === 'boolean') { parsedValue = config.configValue.toLowerCase() === 'true'; }
            else if (config.valueType === 'date') { parsedValue = new Date(config.configValue); }
            acc[config.configCode] = parsedValue;
            return acc;
        }, {});

        return {
            data: formattedFinalPreferences,
            message: "User preferences updated successfully.",
            logActionType: 'USER_PREFERENCES_UPDATE',
            logResourceType: 'User', // <<< เปลี่ยนเป็น User
            logResourceId: userId,
            logDetails: { userId: userId, username: username, ipAddress: ipAddress, updatedPreferences: req.body },
            notifyClients: true
        };

    } catch (err) {
        console.error("Error updating user preferences in handler:", err);
        throw err;
    }
}));


module.exports = router;