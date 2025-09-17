// D:\WEB_PROJ\server\models\usermod.js

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs'); // <<< เพิ่มการ require bcryptjs ที่นี่
const { Schema } = mongoose;

const userSchema = new Schema({
  username: { type: String, required: true, unique: true },
  displayName: { type: String },
  fullName: { type: String },
  password: { type: String, required: true, select: false },
  email: { type: String, required: true },
  phone: String,
  role: { type: String, enum: ['Nurse', 'Admin', 'Manager'], required: true },
  avatar: String,
  userStatus: { type: String, enum: ['Pending', 'Active', 'Inactive'], default: 'Pending' },
  address: String,
  emailToken: { type: String },
  preferences: {
    language: { type: String, enum: ['Thai', 'English'], default: 'Thai' },
    timeFormat: { type: String, enum: ['12h', '24h'], default: '24h' },
    notifyBeforeShift: { type: Number, default: 30 }
  },
  security: {
    twoFactorEnabled: { type: Boolean, default: false },
    lastLogin: Date,
    loginDevices: [String]
  }
}, { timestamps: true });

// --- เพิ่มส่วนนี้: Pre-save hook เพื่อ Hash รหัสผ่าน ---
userSchema.pre('save', async function(next) {
  // ตรวจสอบว่ามีการแก้ไขรหัสผ่าน (หรือเป็น User ใหม่) เท่านั้นถึงจะ Hash
  // this.isModified('password') จะเป็น true ถ้า password ถูก set หรือเปลี่ยน
  if (this.isModified('password')) {
    // Hash รหัสผ่าน
    const salt = await bcrypt.genSalt(10); // สร้าง salt (แนะนำ 10-12 rounds)
    this.password = await bcrypt.hash(this.password, salt);
  }
  next(); // ไปยังขั้นตอนการ Save ถัดไป
});
// ----------------------------------------------------

const User = mongoose.models.User || mongoose.model('User', userSchema);
module.exports = User;