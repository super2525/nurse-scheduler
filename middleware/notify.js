// D:\WEB_PROJ\server\middleware\notify.js

const { appLogger } = require('../services/logservice'); // ชื่อถูกแล้ว แก้เป็นแบบนี้สั้นๆดีกว่า

/*
 * Helper function to send real-time notifications via Socket.IO.
 * This function is called by the responseWrapper when a notification is needed.
 * @param {object} notificationPayload - The payload (data) to send via Socket.IO.
 * @param {object} io - The Socket.IO server instance (accessed from req.app.get('socketio')).
 */
const sendSocketNotification = async (notificationPayload, io) => {
  if (!io) {
    // ถ้า Socket.IO instance ไม่มีอยู่ (เช่น server ยังไม่พร้อม หรือตั้งค่าผิด)
    appLogger.warn('SOCKET_NOTIFY_ERROR', { message: 'Socket.IO instance not available to send notification.', payload: notificationPayload });
    return; // ไม่ต้องทำอะไรต่อ
  }
   
  try {
    // io.emit('eventName', data) จะส่งข้อมูลไปยังทุก Client ที่เชื่อมต่ออยู่
    // ถ้าต้องการส่งไปเฉพาะห้อง (Room) สามารถใช้ io.to('roomName').emit(...)
    io.emit('serverNotification', notificationPayload); // 'serverNotification' คือชื่อ Event ที่ Client จะฟัง
    appLogger.info('SOCKET_EMIT_SUCCESS', { notification: notificationPayload, message: 'Real-time notification sent.' });
  } catch (error) {
    // บันทึก Error หากส่ง Notification ไม่สำเร็จ (เช่น Network มีปัญหา)
    appLogger.error('SOCKET_EMIT_FAILED', { notification: notificationPayload, error: error.message, stack: error.stack, message: 'Failed to send real-time notification.' });
  }
};

module.exports = { sendSocketNotification };