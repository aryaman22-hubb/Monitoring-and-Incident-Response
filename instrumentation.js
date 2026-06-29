const client = require('prom-client');
const winston = require('winston');
const { v4: uuidv4 } = require('uuid');

// Configure Winston Logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console()
  ]
});

// Configure Prometheus registry and metrics
client.collectDefaultMetrics({ register: client.register });

const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status']
});

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0]
});

const nodeActiveRequests = new client.Gauge({
  name: 'node_active_requests',
  help: 'Number of active HTTP requests'
});

// Request Monitoring Middleware
function requestMonitoringMiddleware(req, res, next) {
  const reqId = req.headers['x-request-id'] || uuidv4();
  req.id = reqId;
  
  nodeActiveRequests.inc();
  const start = process.hrtime();

  res.on('finish', () => {
    nodeActiveRequests.dec();
    const diff = process.hrtime(start);
    const durationSeconds = diff[0] + diff[1] / 1e9;
    
    // Fallback if req.route is not matched (e.g. 404s)
    const route = req.route ? req.route.path : req.path;
    const status = res.statusCode;
    const method = req.method;

    httpRequestsTotal.labels(method, route, status).inc();
    httpRequestDuration.labels(method, route, status).observe(durationSeconds);

    const logData = {
      message: `${method} ${req.path} ${status} - ${(durationSeconds * 1000).toFixed(2)}ms`,
      requestId: reqId,
      method,
      path: req.path,
      status,
      responseTimeMs: parseFloat((durationSeconds * 1000).toFixed(2))
    };

    if (status >= 500) {
      logger.error(logData);
    } else {
      logger.info(logData);
    }
  });

  next();
}

// Error handling middleware
function errorLoggingMiddleware(err, req, res, next) {
  const reqId = req.id || 'N/A';
  logger.error('Request error occurred', {
    message: err.message,
    stack: err.stack,
    requestId: reqId,
    method: req.method,
    path: req.path
  });
  
  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal Server Error', requestId: reqId });
  }
}

// Log uncaught exceptions and unhandled rejections
process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception detected', { message: err.message, stack: err.stack });
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection detected', {
    reason: reason instanceof Error ? reason.message : reason,
    stack: reason instanceof Error ? reason.stack : undefined
  });
});

module.exports = {
  logger,
  prometheusRegister: client.register,
  requestMonitoringMiddleware,
  errorLoggingMiddleware
};
