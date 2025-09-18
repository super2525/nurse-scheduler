// D:\WEB_PROJ\server\middleware\wrapper.js (FINAL Version - With Audit Log & Notification)
const SystemConfig = require('../models/config');
const { logAuditAction, appLogger } = require('../services/logservice'); // Audit Log & System Error Logger
const { sendSocketNotification } = require('./notify'); // <<< Import Notification Helper

// Helper function เพื่อดึงชื่อ Controller/Route Function (สำหรับ Default Log ActionType)
const getHandlerLocation = (handler) => {
    return handler.name || 'AnonymousHandler';
};

function responseWrapper(handler) {
  const handlerFunctionName = getHandlerLocation(handler); // ชื่อฟังก์ชันของ Controller/Route Handler

  return async function (req, res) {
    let logEntry = {
      // ข้อมูลผู้ใช้และ Request ที่จำเป็นสำหรับ Audit Log (เตรียมไว้ก่อน)
      userId: req.user?.id,
      username: req.user?.username || 'GUEST',
      userRole: req.user?.role || 'NONE',
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      actionType: `${handlerFunctionName.toUpperCase()}_ACTION`, // Default Action Type
      resourceType: req.baseUrl + req.route?.path || 'API_CALL', // Default Resource Type (จาก API Path)
      resourceId: null,
      details: {
          method: req.method,
          path: req.originalUrl,
          body: process.env.NODE_ENV === 'production' ? 'Body data masked' : req.body,
          params: req.params,
          query: req.query
      },
      status: 'FAIL', // ค่า Default เป็น FAIL, จะถูกเปลี่ยนเป็น SUCCESS ถ้าสำเร็จ
      timestamp: new Date()
    };

    let notifyClientsFlag = false; // <<< Flag ที่ Controller จะตั้งค่ามา (เพื่อบอกว่าต้องการส่ง Notify หรือไม่)
    let handlerResponseData = {}; // เก็บข้อมูลที่ Controller return มา (data, message ฯลฯ)

    try {
      // === 1. เรียก Controller/Route Handler Function ของคุณ ===
      const handlerResult = await handler(req, res); // handlerResult คือ Object ที่ Controller return มา

      // ดึง statusCode จาก handlerResult หรือใช้ 200 เป็นค่า Default
      const statusCode = handlerResult?.statusCode || 200;
      
      // เตรียม responseData ที่จะส่งกลับ Client (ลบ Field ที่ใช้ภายใน wrapper ออก)
      handlerResponseData = { ...handlerResult };
      delete handlerResponseData.statusCode;
      delete handlerResponseData.logActionType;
      delete handlerResponseData.logResourceType;
      delete handlerResponseData.logResourceId;
      delete handlerResponseData.logDetails;
      delete handlerResponseData.notifyClients; // <<< ดึง flag นี้ออก ไม่ให้ส่งไป Client

      // === 2. อัปเดต logEntry สำหรับกรณี SUCCESS ===
      logEntry.status = 'SUCCESS';
      logEntry.actionType = handlerResult.logActionType || `${handlerFunctionName.toUpperCase()}_SUCCESS`;
      logEntry.resourceType = handlerResult.logResourceType || logEntry.resourceType;
      logEntry.resourceId = handlerResult.logResourceId || handlerResult.data?._id || null;
      logEntry.details = { ...logEntry.details, ...handlerResult.logDetails, responseData: handlerResponseData };
      logEntry.message = handlerResult.message || 'OK';

      // === 3. ตรวจสอบว่า Controller ต้องการส่ง Real-time Notification หรือไม่ ===
      notifyClientsFlag = handlerResult.notifyClients === true; // ถ้า Controller return notifyClients: true มา

      // === 4. ตรวจสอบ Log Info ที่สำคัญและแจ้งเตือนถ้า Controller ไม่ได้กำหนดมา ===
      if (!handlerResult.logActionType || !handlerResult.logResourceType) {
          appLogger.warn('AUDIT_LOG_MISSING_INFO', {
              message: `Handler "${handlerFunctionName}" returned without explicit logActionType or logResourceType. Using default.`,
              endpoint: req.originalUrl,
              userId: logEntry.userId
          });
      }

      // === 5. ส่ง HTTP Response JSON กลับ Client ===
      res.status(statusCode).json({
        result: handlerResponseData.result || "success",
        message: handlerResponseData.message || "OK",
        data: handlerResponseData.data,
        ...handlerResponseData
      });

    } catch (err) { // ถ้า Controller Function throw Error, จะมาถูกดักที่นี่
      const isDev = process.env.NODE_ENV !== "production";

      // === อัปเดต logEntry สำหรับกรณี FAIL ===
      logEntry.status = 'FAIL';
      logEntry.actionType = logEntry.actionType.replace('_SUCCESS', '_FAILED'); // เปลี่ยน ActionType จาก _SUCCESS เป็น _FAILED
      logEntry.errorMessage = err.message;
      logEntry.errorStack = isDev ? err.stack : undefined;
      logEntry.message = err.message || "Internal Server Error";
      logEntry.details = { ...logEntry.details, errorReason: err.message, errorStack: isDev ? err.stack : undefined };

      // === บันทึก System Error Log (ระดับร้ายแรง) ===
      appLogger.error('SYSTEM_ERROR', { // Error นี้จะถูกบันทึกลง error-YYYY-MM-DD.log
        ...logEntry, // รวมข้อมูล logEntry ที่มีอยู่
        message: err.message,
        stack: isDev ? err.stack : undefined
      });

      // === ส่ง HTTP Response JSON (FAIL) กลับ Client ===
      res.status(err.statusCode || 500).json({
        result: "fail",
        message: err.message || "Internal Server Error",
        error: isDev ? err.stack : undefined,
      });

    } finally {
      // === 6. บันทึก Audit Log เสมอ (ไม่ว่าจะสำเร็จหรือล้มเหลว) ===
      await logAuditAction(logEntry); // Log นี้จะถูกบันทึกลง audit-YYYY-MM-DD.log

      // === 7. ส่ง Real-time Notification ถ้า Controller ต้องการและ Action สำเร็จ ===
      if (logEntry.status === 'SUCCESS' && notifyClientsFlag) {
        const io = req.app.get('socketio'); // ดึง Socket.IO instance จาก Express app
        if (io) {
            const notificationPayload = {
                action: logEntry.actionType,
                resource: logEntry.resourceType,
                resourceId: logEntry.resourceId,
                message: logEntry.message,
                data: handlerResponseData.data, // ส่งข้อมูล 'data' จาก Response ที่ส่งให้ Client
                triggeredBy: {
                    userId: logEntry.userId,
                    username: logEntry.username,
                    role: logEntry.userRole
                },
                timestamp: logEntry.timestamp
            };
            await sendSocketNotification(notificationPayload, io);
        }
      }
    }
  };
}

module.exports = responseWrapper;
