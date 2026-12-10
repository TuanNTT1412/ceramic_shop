const logger = require('../config/logger')

const errorHandler = (err, req, res, next) => {
  const status = err.status || 500
  if (status >= 500) {
    const scope = req.originalUrl?.match(/^\/(?:api\/(?:v1\/)?)?(?:categories|products|attributes|internal)(?=\/|\?|$)/)?.[0]
    const route = [scope, req.route?.path].filter(Boolean).join(' ') || 'unmatched route'
    const errorType = /^(?:PrismaClient\w+Error|TypeError|RangeError)$/.test(err.name) ? err.name : 'Error'
    const codes = [err.appCode, err.code, err.errorCode].filter(value =>
      typeof value === 'string' && /^[A-Z][A-Z0-9_]{2,40}$/.test(value))
    logger.error(`${req.method} ${route} status=${status} type=${errorType} code=${codes.join(',') || 'none'}`)
  }
  const message = status >= 500 && !err.appCode ? 'Internal Server Error' : err.message

  res.status(status).json({
    success: false,
    message,
    ...(err.appCode ? { code: err.appCode } : {})
  })
}

module.exports = errorHandler
