// D:\WEB_PROJ\server\server.js (สวยงามและทำงานได้ - Final Refinement)

// === 1. Import Core Node.js Modules และ External Libraries ===
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const http = require('http'); // Node.js built-in HTTP module (สำหรับ Socket.IO)
const { Server } = require('socket.io'); // Socket.IO Server class
require('dotenv').config(); // โหลด Environment Variables (ควรอยู่ต้นๆ)
// ===============================================================

// === 2. Import Custom Services และ Middleware (ที่ใช้ทั่วโลก) ===
const { appLogger } = require('./services/logservice'); // Audit Log และ System Error Logger
// ===============================================================

// === 3. Import Router Modules ทั้งหมดที่คุณมี ===
const usersRoutes = require('./routes/users');
const systemconfigRoutes = require('./routes/systemconfig');
const userconfigRoutes = require('./routes/userconfig');
// const nurseRoutes = require('./routes/nurses'); // Uncomment เมื่อพร้อมใช้งาน
// const scheduleRoutes = require('./routes/schedules'); // Uncomment เมื่อพร้อมใช้งาน
// ===============================================================

// === 4. Initialize Express App ===
const app = express();
// =================================

// === 5. สร้าง HTTP Server และแนบ Socket.IO Server ===
// Express app (app) จะทำหน้าที่จัดการ HTTP Request ปกติ
// HTTP Server (server) จะรับผิดชอบทั้ง HTTP และ WebSocket traffic (บน Port เดียวกัน)
const server = http.createServer(app); 
const io = new Server(server, {
  /*cors: { // กำหนดค่า CORS *สำหรับ Socket.IO โดยเฉพาะ*
    origin: ['http://127.0.0.1:3000', 'null', 'file://', 'http://localhost:3000'],
    methods: ['GET', 'POST'], // Socket.IO ใช้ GET/POST สำหรับ Handshake/Polling
    credentials: true
  } */
});
// ====================================================

// === 6. Log เพื่อยืนยันว่า Socket.IO Server ถูก Initialize แล้ว (Optional แต่ดี) ===
if (io) {
  console.log('Socket.IO server initialized');
  appLogger.info('SOCKET_SERVER_INIT', { message: 'Socket.IO server has been successfully initialized.' });
}
// =================================================================

// === 7. กำหนดค่า Global Variables ให้ Express App ===
app.set('socketio', io); // ทำให้สามารถเข้าถึง `io` ได้จาก `req.app.get('socketio')` ใน Controller/Middleware
// ==========================================================

// === 8. เชื่อมต่อ MongoDB ===
mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    appLogger.info('DATABASE_CONNECTION', { message: 'MongoDB connected successfully.' });
  })
  .catch(err => {
    console.error('MongoDB connection error:', err);
    appLogger.error('DATABASE_CONNECTION_FAILED', { message: 'Failed to connect to MongoDB.', error: err.message, stack: err.stack });
    process.exit(1); // Exit the process if DB connection fails
  });
// ==========================

// === 9. กำหนด Express Middlewares (ทั่วไป) ===
// ลำดับมีความสำคัญมาก!

// 9.1 Express CORS Configuration (สำหรับ REST API)
app.use(cors({
  /*
  origin: ['http://127.0.0.1:3000', 'null', 'file://', 'http://localhost:3000'],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true */
}));

// 9.2 Middleware สำหรับ Parse JSON Request Bodies
app.use(express.json());

// === 9.3 Middleware เพื่อให้ Express หลีกทางให้ Socket.IO (สำหรับแก้ 404) ===
// Middleware นี้จะอยู่ **ก่อน** routes หรือ static file handlers อื่นๆ
// เพื่อให้ Request ที่เป็นของ Socket.IO ถูกปล่อยผ่านไปถึง Socket.IO Server ได้
app.use((req, res, next) => {
  if (req.originalUrl.startsWith('/socket.io/')) {
    // สำหรับ Request ของ Socket.IO, Express ไม่ต้องทำอะไรพิเศษ
    // ปล่อยให้ HTTP Server (ซึ่ง Socket.IO ถูก Attach อยู่) เป็นผู้จัดการ
    return; // แค่ return เพื่อป้องกัน Express ส่ง 404
  }
  next(); // สำหรับ Request อื่นๆ ทั้งหมด, ให้ Express ดำเนินการ routing ตามปกติ
});
// =========================================================================

// 9.4 Serve static files (สำหรับ avatars และ content ที่อัปโหลด)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// === 10. กำหนด Express API Routes ===
// Express จะส่งต่อ Request ไปยัง Router ที่เกี่ยวข้อง
app.use('/api/users', usersRoutes);
app.use('/api/systemconfig', systemconfigRoutes);
app.use('/api/userconfig', userconfigRoutes);
// app.use('/api/nurses', nurseRoutes); // Uncomment เมื่อพร้อมใช้งาน
// app.use('/api/schedule', scheduleRoutes); // Uncomment เมื่อพร้อมใช้งาน
// ====================================

// === 11. Socket.IO Connection Handling (Event Listeners) ===
// กำหนด Event Listeners สำหรับ Socket.IO Server
io.on('connection', (socket) => {
  console.log('Backend Socket.IO: A user connected:', socket.id);
  appLogger.info('SOCKET_CONNECTION', { socketId: socket.id, message: 'User connected via Socket.IO.' });

  socket.on('joinRoom', (roomName) => {
    socket.join(roomName);
    console.log(`User ${socket.id} joined room: ${roomName}`);
    appLogger.info('SOCKET_JOIN_ROOM', { socketId: socket.id, room: roomName, message: 'User joined Socket.IO room.' });
  });

  socket.on('leaveRoom', (roomName) => {
    socket.leave(roomName);
    console.log(`User ${socket.id} left room: ${roomName}`);
    appLogger.info('SOCKET_LEAVE_ROOM', { socketId: socket.id, room: roomName, message: 'User left Socket.IO room.' });
  });

  socket.on('disconnect', () => {
    console.log('Backend Socket.IO: User disconnected:', socket.id);
    appLogger.info('SOCKET_DISCONNECTION', { socketId: socket.id, message: 'User disconnected from Socket.IO.' });
  });
});
// ===========================================================

// 12. Simple health check or default route (optional)
app.get('/', (req, res) => {
  res.send('API is running!');
});

// === 13. Unhandled Error Handler for Express ===
// Middleware นี้จะดัก Error ที่ไม่ได้ถูกจัดการโดย Route Handlers หรือ Middleware อื่นๆ
app.use((err, req, res, next) => {
  console.error('Unhandled Express Error:', err);
  appLogger.error('UNHANDLED_EXPRESS_ERROR', {
    message: 'An unhandled error occurred in Express.',
    error: err.message,
    stack: err.stack,
    path: req.originalUrl,
    method: req.method
  });
  // ตรวจสอบว่า Response ยังไม่ได้ถูกส่งไป เพื่อป้องกัน ERR_HTTP_HEADERS_SENT
  if (!res.headersSent) {
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: process.env.NODE_ENV === 'development' ? err.stack : undefined,
    });
  }
});
// ===============================================

// === 14. Unhandled Promise Rejection Handler ===
// ดัก Error ที่เกิดจาก Promise ที่ไม่ได้ถูก .catch()
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  appLogger.error('UNHANDLED_PROMISE_REJECTION', { message: 'An unhandled promise rejection occurred.', reason: reason.message, stack: reason.stack });
  // Optionally: exit the process to restart the server (useful in production)
  // process.exit(1);
});
// ==================================================

// === 15. Start the Server (ใช้ `server.listen` แทน `app.listen`) ===
// HTTP Server จะเริ่มฟัง Request บน Port ที่กำหนด
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT} (HTTP & Socket.IO)`));
// ==================================================================