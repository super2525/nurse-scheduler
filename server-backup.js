const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
require('dotenv').config(); // โหลด Environment Variables จาก .env
const usersRoutes = require('./routes/users');
const systemConfigRoutes = require('./routes/systemconfig');
const userConfigRoutes = require('./routes/userconfig');

const app = express();
app.use(cors());
app.use(express.json());

// === NEW: Import http module and Socket.IO ===
const http = require('http'); // Node.js built-in HTTP module
const { Server } = require('socket.io'); // Socket.IO Server class
// ===========================================

// Import Logger Service (สำหรับ Audit Log และ System Error Log)
const { appLogger } = require('./services/logservice');

const server = http.createServer(app); // <<< สร้าง HTTP Server โดยใช้ Express App ของคุณ

const io = new Server(server, { // <<< สร้าง Socket.IO Server และแนบไปกับ HTTP Server (server)
  /*cors: { // กำหนดค่า CORS *สำหรับ Socket.IO โดยเฉพาะ*
    origin: ['http://127.0.0.1:3000', 'null', 'file://', 'http://localhost:3000'],
    methods: ['GET', 'POST'], // Socket.IO ใช้ GET/POST สำหรับ Handshake และ Polling
    credentials: true
  } */
});

if (io){
  console.log('Socket.IO server initialized');
  appLogger.info('SOCKET_SERVER_INIT', { message: 'Socket.IO server has been successfully initialized.' });
}

app.use((req, res, next) => {
  if (req.originalUrl.startsWith('/socket.io/')) {
    // ถ้าเป็น Request ของ Socket.IO, ให้ Express หยุดประมวลผล routing ต่อไป
    // ปล่อยให้ HTTP Server (ซึ่ง Socket.IO ถูก Attach อยู่) เป็นผู้จัดการ
    return; // แค่ return, เพื่อป้องกัน Express ส่ง 404
  }
  next(); // สำหรับ Request อื่นๆ ทั้งหมด, ให้ Express ดำเนินการ routing ตามปกติ
});

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch(err => console.error(err));

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
// app.use('/api/nurses', nurseRoutes); //เอาออกก่อน
// app.use('/api/schedule', scheduleRoutes); //เอาออกก่อน
app.use('/api/users', usersRoutes);
app.use('/api/systemconfig', systemConfigRoutes);
app.use('/api/userconfig', userConfigRoutes);

// === NEW: Socket.IO connection handling ===
io.on('connection', (socket) => {
  console.log('Backend Socket.IO: A user connected:', socket.id);
  appLogger.info('SOCKET_CONNECTION', { socketId: socket.id, message: 'User connected via Socket.IO.' });

  // Example: Listen for custom events from client (if needed)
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

  // Handle disconnection
  socket.on('disconnect', () => {
    console.log('Backend Socket.IO: User disconnected:', socket.id);
    appLogger.info('SOCKET_DISCONNECTION', { socketId: socket.id, message: 'User disconnected from Socket.IO.' });
  });
});

// === EXPOSE IO GLOBALLY (Set io instance to app for access in wrapper/controllers) ===

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
