/* \routes\users.js */

const express = require('express');
const router = express.Router();
const User = require('../models/user'); // <<< User Model (user.js)
// const UserConfig = require('../models/userconfigmod'); // UserConfig Model (ถ้ายังต้องการเก็บ token แยกต่างหาก)
const nodemailer = require("nodemailer");
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const responseWrapper = require('../middleware/wrapper');
const auth = require('../middleware/authen');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// --- Helper function สำหรับสร้าง Custom Error ---
const createCustomError = (message, statusCode = 500, errorName = "APIError") => {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.name = errorName;
  return error;
};

// --- Multer Configuration ---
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
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) { throw createCustomError('Only image files are allowed!', 400, "InvalidFileTypeError"); }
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
    throw createCustomError(`Failed to send confirmation email to ${email}. Reason: ${emailError.message}`, 500, "EmailServiceError");
  }
}

const JWT_SECRET = process.env.JWT_SECRET || 'your_jwt_secret_key'; // ดึงจาก .env

// =========================================================================
// PUBLIC ROUTES: ไม่ต้องมีการยืนยันตัวตน (Authentication)
// =========================================================================

// 📧 Email confirmation route
router.get(process.env.EMAIL_CONFIRM_API || '/mailconfirm', responseWrapper(async function mailconfirm(req, res) { // <<< ตั้งชื่อฟังก์ชัน
  const token = req.query.token;
  try {
    if (!token) { throw createCustomError('Missing token for email confirmation.', 400); }
    const user = await User.findOne({ emailToken: token });
    if (!user) { throw createCustomError('Invalid or expired token for email confirmation.', 400); }
    if (user.userStatus === 'Active') {
        return { message: 'Your email is already confirmed. You can now login.', statusCode: 200, logActionType: 'EMAIL_CONFIRM_ALREADY_ACTIVE' };
    }
    user.userStatus = 'Active';
    user.emailToken = null;
    await user.save();
    
    return {
      message: 'Email confirmed! You can now login.',
      statusCode: 200,
      logActionType: 'EMAIL_CONFIRM_SUCCESS',
      logResourceType: 'User',
      logResourceId: user._id,
      logDetails: { userId: user._id, username: user.username, email: user.email }
    };
  } catch (err) {
    console.error('Error confirming email in handler:', err);
    throw err;
  }
}));

// User Signup
router.post('/signup', upload.single('avatar'), responseWrapper(async function signup(req, res) { // <<< ตั้งชื่อฟังก์ชัน
  const username = req.body.username?.trim();
  const password = req.body.password;
  const email = req.body.email?.trim();
  const phone = req.body.phone?.trim();
  const role = req.body.role?.trim();
  const avatarFile = req.file;

  try {
    if (!username || !password || !email || !role) {
      if (avatarFile) fs.unlinkSync(avatarFile.path);
      throw createCustomError('Missing required fields: username, password, email, and role are mandatory.', 400);
    }
    const existingUser = await User.findOne({ $or: [{ username }, { email }] });
    if (existingUser) {
      if (avatarFile) fs.unlinkSync(avatarFile.path);
      throw createCustomError('Username or Email already exists.', 409);
    }

    const avatarPath = avatarFile ? `/uploads/${avatarFile.filename}` : null;
    const ipRaw = req.headers['x-forwarded-for'] || req.connection.remoteAddress;
    const ip = typeof ipRaw === 'string' ? ipRaw.split(',')[0].trim() : ipRaw;
    const emailToken = crypto.randomBytes(32).toString('hex');
    
    const newUser = new User({
      username: username, password: password, email: email, phone: phone, role: role, avatar: avatarPath,
      address: ip, userStatus: 'Pending', emailToken: emailToken
    });
    await newUser.save(); // pre('save') hook จะ Hash Password

    await sendConfirmationEmail({ username, email, emailToken });

    return {
      data: {
        _id: newUser._id, username: newUser.username, email: newUser.email,
        role: newUser.role, avatar: newUser.avatar, userStatus: newUser.userStatus
      },
      message: 'User registered! Please check your email to confirm.',
      statusCode: 201,
      logActionType: 'USER_SIGNUP',
      logResourceType: 'User',
      logResourceId: newUser._id,
      logDetails: { username, email, role, avatar: !!avatarFile, ipAddress: req.ip },
      notifyClients: true // ส่ง Notification
    };

  } catch (err) {
    console.error("Signup error in handler:", err);
    if (avatarFile && fs.existsSync(avatarFile.path)) { fs.unlinkSync(avatarFile.path); }
    throw err;
  }
}));

// User Login (Authentication)
router.post('/authenticate', responseWrapper(async function authenticate(req, res) { // <<< ตั้งชื่อฟังก์ชัน
  const { username, password } = req.body;
  let userId = null;

  try {
    const user = await User.findOne({ username }).select('+password');
    if (!user) { throw createCustomError("Invalid username or password.", 401, "AuthenticationFailed"); }
    userId = user._id;

    if (!user.userStatus || user.userStatus === 'Pending') { throw createCustomError("Please confirm your email before login.", 401, "AccountPending"); }
    if (user.userStatus === 'Inactive') { throw createCustomError("Your account is inactive. Please contact admin.", 403, "AccountInactive"); }
    if (user.userStatus !== 'Active') { throw createCustomError("Account status invalid.", 403, "AccountInvalidStatus"); }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) { throw createCustomError("Invalid username or password.", 401, "AuthenticationFailed"); }

    const token = jwt.sign(
      { id: user._id, username: user.username, role: user.role, userId: user._id },
      JWT_SECRET,
      { expiresIn: '2d' }
    );

    // ตรวจสอบว่า UserConfig Model มีอยู่และทำงานได้
    // if (UserConfig) { // Uncomment หากต้องการใช้ UserConfig ใน users.js
    //     await UserConfig.findOneAndUpdate(
    //         { userId: user._id },
    //         { token: token },
    //         { upsert: true, new: true }
    //     );
    // }
    
    user.security.lastLogin = new Date();
    await user.save();

    return {
      data: {
        token: token, avatar: user.avatar, username: user.username, role: user.role, lastLogin: user.security.lastLogin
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
    if (err.statusCode) { throw err; }
    throw createCustomError(err.message || "An unexpected error occurred during login.", 500, "LoginError");
  }
}));

module.exports = router;