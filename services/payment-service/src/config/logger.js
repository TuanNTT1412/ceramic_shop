const format = (level, ...args) => {
  if (process.env.NODE_ENV === 'test' && level === 'info') return;
  console[level](`[payment-service]`, ...args);
};

module.exports = {
  info: (...args) => format('info', ...args),
  warn: (...args) => format('warn', ...args),
  error: (...args) => format('error', ...args),
};
