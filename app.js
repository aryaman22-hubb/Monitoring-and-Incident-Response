const express = require('express');
const {
  logger,
  prometheusRegister,
  requestMonitoringMiddleware,
  errorLoggingMiddleware
} = require('./instrumentation');

const app = express();
const PORT = process.env.PORT || 3000;

// Apply request logging and metrics middleware
app.use(requestMonitoringMiddleware);

app.get('/', (req, res) => {
  res.send('Hello Observability');
});

app.get('/health', (req, res) => {
  res.send('OK');
});

app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', prometheusRegister.contentType);
    res.end(await prometheusRegister.metrics());
  } catch (err) {
    logger.error('Failed to generate metrics', { error: err.message, stack: err.stack });
    res.status(500).end(err);
  }
});

app.get('/fail', (req, res) => {
  const shouldFail = Math.random() < 0.5;
  if (shouldFail) {
    throw new Error('Random simulated service failure (HTTP 500)');
  }
  res.status(200).send('Success (HTTP 200)');
});

// Endpoint to receive alerts from Alertmanager
app.post('/webhook', express.json(), (req, res) => {
  const alertData = req.body;
  logger.info('Alertmanager Notification Received', {
    receiver: alertData.receiver,
    status: alertData.status,
    alerts: alertData.alerts ? alertData.alerts.map(a => ({
      status: a.status,
      labels: a.labels,
      annotations: a.annotations,
      startsAt: a.startsAt
    })) : []
  });
  res.status(200).send('Webhook Alert Logged successfully');
});

// Apply error logger (must be defined last)
app.use(errorLoggingMiddleware);

app.listen(PORT, () => {
  logger.info(`Application started on port ${PORT}`);
});
