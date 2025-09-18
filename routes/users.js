// D:\WEB_PROJ\server\routes\users.js (ปรับปรุงแล้ว)

const express = require('express');
const router = express.Router();
const User = require('../models/usermod'); // <<< ตรวจสอบชื่อไฟล์ Model ให้ถูกต้อง (user.js)
const UserConfig = require('../models/userconfigmod'); // UserConfig Model (สำหรับเก็บ token)
const nodemailer = require("nodemailer"); // สำหรับส่งอีเมล
const jwt = require('jsonwebtoken');    // สำหรับสร้าง Token
const crypto = require('crypto');       // สำหรับ emailToken
const bcrypt = require('bcryptjs');     // สำหรับเปรียบเทียบรหัสผ่าน (ใน login)

const responseWrapper = require('../middleware/wrapper'); // <<< Response Wrapper
const auth = require('../middleware/authen'); // <<< Authentication Middleware

const multer = require('multer');       // Multer needs to be configured here
const path = require('path');
const fs = require('fs');               // สำหรับลบไฟล์

// --- Helper function สำหรับสร้าง Custom Error ---
const createCustomError = (message, statusCode = 500, errorName = "APIError") => {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.name = errorName; // เพิ่มชื่อ Error เพื่อความชัดเจน
  return error;
};

// --- Multer Configuration ---
const uploadDir = path.join(__dirname, '../uploads');
// ตรวจสอบให้แน่ใจว่าโฟลเดอร์ uploads มีอยู่
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir); // ใช้ uploadDir ที่กำหนดไว้แล้ว
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});
const upload = multer({
  storage: storage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB limit
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      return cb(new Error('Only image files are allowed!'), false);
    }
    cb(null, true);
  }
});

// --- Nodemailer Transporter Setup ---
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// --- Function: ส่งอีเมลยืนยัน ---
async function sendConfirmationEmail({ username, email, emailToken }) {
  const confirmUrl = `${process.env.BASE_URL}/api/users${process.env.EMAIL_CONFIRM_API || '/mailconfirm'}?token=${emailToken}`;
  const htmlContent = `
    <h2>สวัสดีคุณ ${username}</h2>
    <p>กรุณาคลิกปุ่มด้านล่างเพื่อยืนยันอีเมลของคุณ:</p>
    <a href="${confirmUrl}" style="
      display:inline-block;
      padding:10px 20px;
      background-color:#28a745;
      color:white;
      text-decoration:none;
      border-radius:5px;">ยืนยันอีเมล</a>
    <p>หากปุ่มใช้ไม่ได้ คลิกลิงก์นี้แทน: <a href="${confirmUrl}">${confirmUrl}</a></p>
    <p>หากคุณไม่ได้ลงทะเบียนในเว็บไซต์นี้ กรุณาเพิกเฉยต่ออีเมลนี้</p>
    <p>ขอบคุณ!</p>
    <p>ทีมงานของเรา</p>
    <p><small>หากคุณไม่สามารถคลิกปุ่มด้านบนได้ กรุณาคัดลอก URL นี้ไปวางในเบราว์เซอร์ของคุณ: ${confirmUrl}</small></p>
  `;
  try {
    await transporter.sendMail({
      from: `"${process.env.EMAIL_FROM_NAME || 'Nurse Scheduler'}" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: "ยืนยันอีเมลของคุณ",
      html: htmlContent,
    });
    console.log('Email sent successfully');
    return true;
  } catch (emailError) {
    console.error('Error sending confirmation email:', emailError);
    // โยน Error เพื่อให้ responseWrapper ดักไปจัดการ
    throw createCustomError(`Failed to send confirmation email to ${email}. Please try again later or contact support.`, 500, "EmailServiceError");
  }
}

const JWT_SECRET = process.env.JWT_SECRET || 'your_jwt_secret_key'; // ดึงจาก .env

// =========================================================================
// PUBLIC ROUTES: ไม่ต้องมีการยืนยันตัวตน (Authentication)
// =========================================================================

// 📧 Email confirmation route
router.get(process.env.EMAIL_CONFIRM_API || '/mailconfirm', responseWrapper(async (req, res) => { // <<< ห่อด้วย responseWrapper
  const token = req.query.token;
  if (!token) {
    throw createCustomError('Missing token for email confirmation.', 400);
  }
  const user = await User.findOne({ emailToken: token });
  if (!user) {
    throw createCustomError('Invalid or expired token for email confirmation.', 400);
  }
  if (user.userStatus === 'Active') {
      return { message: 'Your email is already confirmed. You can now login.', statusCode: 200 };
  }
  user.userStatus = 'Active';
  user.emailToken = null;
  await user.save();
  // Redirect หรือส่งข้อความ HTML กลับไป (สำหรับ Browser)
  // เนื่องจาก responseWrapper ส่ง JSON กลับไป, Frontend ต้องเป็นคนแสดงข้อความ
  return { message: 'Email confirmed! You can now login.', statusCode: 200 };
}));

// User Signup
router.post('/signup', upload.single('avatar'), responseWrapper(async function signup(req, res) { // <<< ห่อด้วย responseWrapper
  const username = req.body.username?.trim();
  const password = req.body.password;
  const email = req.body.email?.trim();
  const phone = req.body.phone?.trim();
  const role = req.body.role?.trim();
  const avatarFile = req.file; // เก็บไฟล์ที่อัปโหลดไว้ก่อน เผื่อต้องลบถ้า Error

  try {
    // ตรวจสอบ field ที่จำเป็น
    if (!username || !password || !email || !role) {
      if (avatarFile) fs.unlinkSync(avatarFile.path); // ลบไฟล์ที่อัปโหลดหาก validation ไม่ผ่าน
      throw createCustomError('Missing required fields: username, password, email, and role are mandatory.', 400);
    }

    // เช็ค username/email ซ้ำ
    const existingUser = await User.findOne({ $or: [{ username }, { email }] });
    if (existingUser) {
      if (avatarFile) fs.unlinkSync(avatarFile.path); // ลบไฟล์ที่อัปโหลดหาก username/email ซ้ำ
      throw createCustomError('Username or Email already exists.', 409);
    }

    // ไม่ต้อง Hash password ที่นี่ เพราะ pre('save') hook ใน User Model จะจัดการให้แล้ว
    const avatarPath = avatarFile ? `/uploads/${avatarFile.filename}` : null;
    const ipRaw = req.headers['x-forwarded-for'] || req.connection.remoteAddress;
    const ip = typeof ipRaw === 'string' ? ipRaw.split(',')[0].trim() : ipRaw;
    const emailToken = crypto.randomBytes(32).toString('hex');
    
    const newUser = new User({
      username: username,
      password: password, // Password จะถูก Hash โดย User Model pre('save')
      email: email,
      phone: phone,
      role: role,
      avatar: avatarPath,
      address: ip, // ตรวจสอบว่าต้องการเก็บ IP ใน address หรือ field อื่น
      userStatus: 'Pending',
      emailToken: emailToken
    });
    await newUser.save(); // จะhash pre('save') hook เพื่อ Hash Password

    // ส่งอีเมลยืนยัน
    await sendConfirmationEmail({ username, email, emailToken });

    // แจ้งผลการสมัคร (return ค่าให้ responseWrapper)
    return {
      data: {
        _id: newUser._id, username: newUser.username, email: newUser.email,
        role: newUser.role, avatar: newUser.avatar, userStatus: newUser.userStatus
      },
      message: 'User registered! Please check your email to confirm.',
      statusCode: 201,
      logActionType: 'USER_SIGNUP', // ข้อมูล Audit Log
      logResourceType: 'User',
      logResourceId: newUser._id,
      logDetails: { username, email, role, avatar: !!avatarFile, ipAddress: req.ip }
    };

  } catch (err) {
    console.error("Signup error in handler:", err);
    // หากเกิด Error ในระหว่าง save หรือ email ส่งไม่สำเร็จ และมี avatarFile อัปโหลดแล้ว
    if (avatarFile && fs.existsSync(avatarFile.path)) {
      fs.unlinkSync(avatarFile.path); // ลบไฟล์ที่อัปโหลดออก
    }
    throw err; // โยน Error ให้ responseWrapper จัดการ
  }
}));

// User Login (Authentication)
router.post('/authenticate', responseWrapper(async function authenticate(req, res) { // <<< ห่อด้วย responseWrapper
  const { username, password } = req.body;
  let userId = null; // สำหรับ Audit Log

  try {
    // 1. ตรวจ username
    const user = await User.findOne({ username }).select('+password');

    if (!user) {
      throw createCustomError("Invalid username or password.", 401, "AuthenticationFailed");
    }
    userId = user._id; // เก็บ user id สำหรับ Audit Log

    // ตรวจสอบสถานะการยืนยันอีเมล
    if (!user.userStatus || user.userStatus === 'Pending') {
      throw createCustomError("Please confirm your email before login.", 401, "AccountPending");
    }
    if (user.userStatus === 'Inactive') {
      throw createCustomError("Your account is inactive. Please contact admin.", 403, "AccountInactive"); // 403 Forbidden
    }
    if (user.userStatus !== 'Active') {
      throw createCustomError("Account status invalid.", 403, "AccountInvalidStatus");
    }

    // 2. ตรวจ password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      throw createCustomError("Invalid username or password.", 401, "AuthenticationFailed");
    }

    // 3. สร้าง token จริง
    const token = jwt.sign(
      { id: user._id, username: user.username, role: user.role, userId: user._id },
      JWT_SECRET,
      { expiresIn: '2d' }
    );

    // 4. เก็บ token ไว้ในคอลเลกชันแยก (user-private-config)
    // ตรวจสอบว่า UserConfig Model มีอยู่และทำงานได้
    if (UserConfig) {
        await UserConfig.findOneAndUpdate(
            { userId: user._id },
            { token: token },
            { upsert: true, new: true }
        );
    }
    
    // อัปเดต lastLogin
    user.security.lastLogin = new Date();
    await user.save();

    // ส่งผลการ Login (return ค่าให้ responseWrapper)
    return {
      data: {
        token: token,
        avatar: user.avatar,
        username: user.username,
        role: user.role,
        lastLogin: user.security.lastLogin
      },
      message: "Login successful",
      statusCode: 200,
      logActionType: 'USER_LOGIN',
      logResourceType: 'Auth',
      logResourceId: user._id,
      logDetails: { username: user.username, role: user.role, ipAddress: req.ip }
    };

  } catch (err) {
    console.error("Login error in handler:", err);
    // Audit Log จะถูกบันทึกเป็น FAIL โดย responseWrapper
    // throw Error ที่ถูกสร้างเอง หรือ Error เดิม
    if (err.statusCode) { // ถ้าเป็น CustomError ที่มี statusCode
        throw err;
    }
    throw createCustomError(err.message || "An unexpected error occurred during login.", 500, "LoginError");
  }
}));


// =========================================================================
// PROTECTED ROUTES: ทุก Route ที่อยู่ด้านล่างนี้ จะต้องมีการยืนยันตัวตน (Authentication)
// =========================================================================

router.use(auth); // ใช้ auth Middleware สำหรับทุก Route ที่อยู่ด้านล่างนี้

// Email confirmation API endpoint (Protected, but it was public above?)
// router.get(process.env.EMAIL_CONFIRM_API || '/mailconfirm', auth, responseWrapper(async (req, res) => { /* ... */ }));

// Example from userConfigController: Get current user info (for profile)
router.get('/me',auth ,responseWrapper(async (req, res) => {
    if (!req.user || !req.user.id) {
        throw createCustomError("User not authenticated.", 401);
    }
    const user = await User.findById(req.user.id).select('-password');
    if (!user) {
        throw createCustomError("User profile not found.", 404);
    }
    return { data: user, message: "User profile fetched successfully." };
}));


// GET user info for profile page
router.get('/getUserInfo',auth , responseWrapper(async function getUserInfo(req, res) {
  const userId = req.user.userId; // ได้มาจาก token
  const user = await User.findById(userId).select('-password'); // ไม่ส่ง password กลับ
  if (!user) {
    throw createCustomError('Invalid defined user (User not found).', 404); // เปลี่ยนเป็น 404
  }
  return {
    data: user,
    message: "User information fetched successfully."
  };
}));

// POST update user info (for profile page)
router.post('/postUserInfo',auth , upload.single('avatar'), responseWrapper(async function postUserInfo (req, res) { // <<< ถูกห่อด้วย responseWrapper
  const userId = req.user.userId;
  const avatarFile = req.file; // เก็บไฟล์ที่อัปโหลดไว้ก่อน เผื่อต้องลบถ้า Error

  try {
    const user = await User.findById(userId);
    if (!user) {
      if (avatarFile) fs.unlinkSync(avatarFile.path);
      throw createCustomError('User not found for update.', 404);
    }

    // ลบรูปเก่าถ้ามีการอัปโหลดรูปใหม่
    if (avatarFile && user.avatar && user.avatar !== avatarFile.filename && user.avatar.startsWith('/uploads/')) {
        const oldAvatarPath = path.join(__dirname, '..', user.avatar);
        if (fs.existsSync(oldAvatarPath)) {
            fs.unlink(oldAvatarPath, (err) => {
                if (err) console.error('Error deleting old avatar:', err);
            });
        }
    }

    // อัปเดตข้อมูลผู้ใช้
    user.username = req.body.username || user.username;
    user.displayName = req.body.displayName || user.displayName;
    user.fullName = req.body.fullName || user.fullName;
    user.email = req.body.email || user.email;
    user.phone = req.body.phone || user.phone;
    user.avatar = avatarFile ? `/uploads/${avatarFile.filename}` : user.avatar; // ใช้รูปใหม่หรือรูปเดิม

    // อัปเดต preferences ถ้ามี
    if (req.body.preferences) { // ควรส่ง preferences มาเป็น JSON string หรือ object
      try {
          user.preferences = JSON.parse(req.body.preferences); // ถ้าส่งมาเป็น JSON string
      } catch (jsonErr) {
          user.preferences = req.body.preferences; // ถ้าส่งมาเป็น object อยู่แล้ว
      }
    }
    
    await user.save();

    // ดึง User ล่าสุดเพื่อส่งกลับ (ไม่ส่ง password)
    const updatedUser = await User.findById(userId).select('-password');

    return {
      data: updatedUser,
      message: 'Profile updated successfully',
      logActionType: 'USER_PROFILE_UPDATE',
      logResourceType: 'User',
      logResourceId: userId,
      logDetails: { userId, updatedFields: req.body, newAvatar: !!avatarFile, ipAddress: req.ip }
    };
  } catch (err) {
    console.error('Error updating user info in handler:', err);
    if (avatarFile && fs.existsSync(avatarFile.path)) {
      fs.unlinkSync(avatarFile.path); // ลบไฟล์ที่อัปโหลดหากเกิด Error
    }
    throw err;
  }
}));

// Change Password Route
router.post('/change-password',auth , responseWrapper(async function changePassword(req, res) { // <<< ถูกห่อด้วย responseWrapper
  const userId = req.user.userId;
  const { oldPassword, newPassword } = req.body;

  try {
    if (!oldPassword || !newPassword) {
      throw createCustomError('Current password and new password are required.', 400);
    }

    // ต้อง select password เพื่อเปรียบเทียบ
    const user = await User.findById(userId).select('+password');
    if (!user) {
      throw createCustomError('User not found.', 404);
    }

    // ตรวจสอบ current password
    const passwordMatch = await bcrypt.compare(oldPassword, user.password);
    if (!passwordMatch) {
      throw createCustomError('Current password is incorrect.', 401, "InvalidPassword");
    }

    // อัปเดตรหัสผ่านใหม่ (pre('save') hook ใน User Model จะ Hash ให้อัตโนมัติ)
    user.password = newPassword;
    user.security.lastPasswordChange = new Date(); // เพิ่ม field นี้ใน Schema ถ้าต้องการ
    await user.save();

    // Re-issue a new token (optional, but good practice after password change)
    // const newToken = jwt.sign({ id: user._id, username: user.username, role: user.role, userId: user._id }, JWT_SECRET, { expiresIn: '2d' });

    return {
      message: 'Password changed successfully.',
      logActionType: 'USER_CHANGE_PASSWORD',
      logResourceType: 'Auth',
      logResourceId: userId,
      logDetails: { userId: userId, ipAddress: req.ip }
      // token: newToken // ถ้า re-issue token
    };
  } catch (err) {
    console.error("Change password error in handler:", err);
    throw err;
  }
}));

module.exports = router;
