// D:\WEB_PROJ\server\middleware\wrapper.js (FINAL & ULTIMATE Version - Auto-Upsert Config-Driven Log/Notify)

const { logAuditAction, appLogger } = require('../services/logservice');
const { sendSocketNotification } = require('./notify');
const SystemConfig = require('../models/config'); // <<< Require SystemConfig Model ที่นี่

// Helper function เพื่อดึงชื่อ Controller/Route Function
const getHandlerLocation = (handler) => {
    return handler.name || 'AnonymousHandler';
};
 
// Helper เพื่อสร้าง Default Rule Object
const createDefaultRule = (method) => {
    if (method === 'GET') {
        return { log: false, notify: false, description: "Default GET rule: No logging or notification for read operations unless explicitly overridden." };
    } else {
        return { log: true, notify: false, description: "Default CUD rule: Log all create/update/delete operations unless explicitly overridden." };
    }
};

function responseWrapper(handler) {
  const handlerFunctionName = getHandlerLocation(handler);
  const ruleConfigCode = handlerFunctionName.toUpperCase();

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
      timestamp: new Date()// ... (existing logEntry initialization) ...
    };

    let logThisRequest = false;
    let notifyClientsFlag = false;
    // === NEW: ประกาศ handlerResponseData และกำหนดค่า default เป็น Object ว่าง ===
    let handlerResponseData = {};
    // =========================================================================

    try {
      // === NEW: Auto-Upsert Rule และอ่าน Rule จาก DB ===
      // ... (auditNotifyRule, parsedRule logic) ...
      const auditNotifyRule = await SystemConfig.findOneAndUpdate(
        { configType: 'AuditRule', configCode: ruleConfigCode },
        { $setOnInsert: { configDescription: `Audit/Notify rule for handler: ${handlerFunctionName}`, configValue: JSON.stringify(createDefaultRule(req.method)), valueType: 'json', updatedBy: 'system_auto_upsert' } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      let parsedRule = createDefaultRule(req.method);
      if (auditNotifyRule && auditNotifyRule.configValue) {
        try { parsedRule = { ...parsedRule, ...JSON.parse(auditNotifyRule.configValue) }; }
        catch (e) { appLogger.error('AUDIT_RULE_PARSE_ERROR', { message: `Failed to parse configValue for rule ${ruleConfigCode}. Using default.`, error: e.message }); }
      }
      // ===============================================

      const handlerResult = await handler(req, res); // เรียก Handler Function

      const statusCode = handlerResult?.statusCode || 200;
      // === NEW: กำหนดค่า handlerResponseData ตรงนี้เลย ===
      handlerResponseData = { ...handlerResult }; // ใช้ handlerResult มากำหนดค่า
      // ===============================================
      delete handlerResponseData.statusCode;
      delete handlerResponseData.logActionType;
      delete handlerResponseData.logResourceType;
      delete handlerResponseData.logResourceId;
      delete handlerResponseData.logDetails;
      delete handlerResponseData.logRequest;
      delete handlerResponseData.notifyClients;

      logEntry.status = 'SUCCESS';
      logEntry.actionType = handlerResult.logActionType || `${handlerFunctionName.toUpperCase()}_SUCCESS`;
      logEntry.resourceType = handlerResult.logResourceType || logEntry.resourceType;
      logEntry.resourceId = handlerResult.logResourceId || handlerResult.data?._id || null;
      logEntry.details = { ...logEntry.details, ...handlerResult.logDetails, responseData: handlerResponseData };
      logEntry.message = handlerResult.message || 'OK';

      logThisRequest = parsedRule.log !== undefined ? parsedRule.log : createDefaultRule(req.method).log;
      notifyClientsFlag = parsedRule.notify !== undefined ? parsedRule.notify : createDefaultRule(req.method).notify;

      logThisRequest = handlerResult.logRequest !== undefined ? handlerResult.logRequest : logThisRequest;
      notifyClientsFlag = handlerResult.notifyClients !== undefined ? handlerResult.notifyClients : notifyClientsFlag;

      if (!handlerResult.logActionType || !handlerResult.logResourceType) {
          appLogger.warn('AUDIT_LOG_MISSING_INFO', {
              message: `Handler "${handlerFunctionName}" returned without explicit logActionType or logResourceType. Using default.`,
              endpoint: req.originalUrl,
              userId: logEntry.userId
          });
      }

      res.status(statusCode).json({
        success: handlerResponseData.success || true,
        message: handlerResponseData.message || "OK",
        data: handlerResponseData.data,
        ...handlerResponseData
      });

    } catch (err) {
      const isDev = process.env.NODE_ENV !== "production";

      logEntry.status = 'FAIL';
      logEntry.actionType = logEntry.actionType.replace('_SUCCESS', '_FAILED');
      logEntry.errorMessage = err.message;
      logEntry.errorStack = isDev ? err.stack : undefined;
      logEntry.message = err.message || "Internal Server Error";
      logEntry.details = { ...logEntry.details, errorReason: err.message, errorStack: isDev ? err.stack : undefined };

      appLogger.error('SYSTEM_ERROR', {
        ...logEntry,
        message: err.message,
        stack: isDev ? err.stack : undefined
      });

      res.status(err.statusCode || 500).json({
        success: false,
        message: err.message || "Internal Server Error",
        error: isDev ? err.stack : undefined,
      });

      logThisRequest = true; // เมื่อ Fail ควร Log เสมอ
      notifyClientsFlag = false; // เมื่อ Fail ไม่ Notify
    } finally {
      if (logThisRequest) {
          await logAuditAction(logEntry);
      }

      if (logEntry.status === 'SUCCESS' && notifyClientsFlag) {
        const io = req.app.get('socketio');
        if (io) {
            const notificationPayload = {
                action: logEntry.actionType,
                resource: logEntry.resourceType,
                resourceId: logEntry.resourceId,
                message: logEntry.message,
                data: handlerResponseData.data, // ใช้ handlerResponseData ที่มีค่าแล้ว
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
