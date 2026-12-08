const logger = {
  info: (...args) => {
    if (process.env.NODE_ENV !== 'test') console.log('[identity-service][INFO]', ...args);
  },
  warn: (...args) => {
    if (process.env.NODE_ENV !== 'test') console.warn('[identity-service][WARN]', ...args);
  },
  error: (...args) => {
    if (process.env.NODE_ENV !== 'test') console.error('[identity-service][ERROR]', ...args);
  },
};

module.exports = logger;
