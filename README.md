# Monitoring and Incident Response (Observability Stack)

This repository contains a production-ready, fully containerized observability stack built for a Node.js + Express application. It integrates metrics tracking, structured JSON logging, dashboards, alerting rules, and notification endpoints.

---

## Architecture Diagram

```
                                 +-----------------------+
                                 |                       |
                  +------------->+       Grafana         +<------------+
                  |              |      (Port 3001)      |             |
                  |              +-----------+-----------+             |
                  |                          |                         |
                  | Queries                  | Reads                   |
                  |                          v                         |
        +---------+-----------+    Scrapes   |           +-------------+-------+
        |                     +<-------------+           |                     |
        |     Prometheus      |                          |   Alertmanager      |
        |     (Port 9090)     +------------------------->+   (Port 9093)       |
        |                     |      Sends Alerts        |                     |
        +---------^-----------+                          +----------+----------+
                  |                                                 |
                  | Scrapes                                         | Sends Webhook
                  |                                                 | (Alert details)
                  |                                                 v
        +---------+-----------+                          +----------+----------+
        |                     |                          |                     |
        |    Node.js App      +<-------------------------+     Node.js App     |
        |  (Express/Winston)  |                          |   POST /webhook     |
        |     (Port 3000)     |                          |                     |
        +---------------------+                          +---------------------+
```

---

## Technologies Used

* **Backend:** Node.js, Express, Winston (Structured JSON Logger), prom-client
* **Observability:** Prometheus, Alertmanager, Grafana
* **Deployment:** Docker, Docker Compose

---

## Setup & Running the Stack

To build and launch the entire stack:

```bash
docker-compose up --build
```

Verify that all containers are healthy:
```bash
docker ps
```

### Access URLs

| Service | Port | Endpoint URL | Credentials / Notes |
| :--- | :--- | :--- | :--- |
| **Node.js App** | `3000` | `http://localhost:3000` | Exposes application endpoints |
| **Prometheus** | `9090` | `http://localhost:9090` | Alert rules and scrape targets interface |
| **Grafana** | `3001` | `http://localhost:3001` | Pre-configured admin mode / Dashboard auto-loaded |
| **Alertmanager** | `9093` | `http://localhost:9093` | Notification routing and active alerts status |

---

## Traffic Generation & Verification

To verify that the monitoring works and to populate the Grafana graphs, you can generate traffic.

### 1. Normal Traffic Loop
Run this curl command in your terminal to hit `/` and `/health` endpoints continuously:
```bash
for i in {1..50}; do curl -s http://localhost:3000/ > /dev/null; curl -s http://localhost:3000/health > /dev/null; sleep 0.5; done
```

### 2. Triggering Alert (`HighErrorRate`)
The alert condition triggers when HTTP 500 error rates exceed **2%**. Hit the `/fail` endpoint (which fails randomly with a 500 status code) rapidly:
```bash
for i in {1..60}; do curl -s http://localhost:3000/fail; sleep 0.1; done
```

### 3. Observe the Alert in Action
1. **Prometheus UI:** Navigate to `http://localhost:9090/alerts`. You will see `HighErrorRate` move from `Pending` to `Firing`.
2. **Node App Logs:** When Alertmanager fires, it routes the webhook to the Node application. Check the logs:
   ```bash
   docker logs node-app | grep "Alertmanager Notification Received"
   ```
   You will see the fully serialized alert JSON printed cleanly to stdout as a Winston log event.

---

## System Configuration Details

### 1. Logging
Winston is configured to write logs in a single-line JSON format. Each log includes:
* `timestamp`
* Log `level` (`info`, `error`)
* `requestId` (correlation UUID assigned to every request)
* Request `method`, `path`, `status`, and `responseTimeMs`
* Error stack trace under the `stack` field for HTTP 500 / exceptions

### 2. Metrics
`prom-client` collects Node.js process metrics (GC, memory usage, CPU) and custom HTTP metrics:
* `http_requests_total`: Counter tracking total requests labeled with `method`, `route`, and `status`.
* `http_request_duration_seconds`: Histogram measuring response latency.
* `node_active_requests`: Gauge incrementing at request start and decrementing at termination.

### 3. Alertmanager Configuration
Routing rules map all active firing triggers to the backend webhook path `http://app:3000/webhook`.

### 4. Grafana Dashboards
Automatically provisioned using the JSON specification. It contains 6 panels:
1. **Total Requests**
2. **Active Requests**
3. **Error Rate %** (shows green below 2%, turns red above 2%)
4. **Requests/sec (per Route)**
5. **P95 Latency**
6. **Requests by Status Code**

---

## Runbook
For diagnostic and recovery steps when the `HighErrorRate` alert triggers, consult [runbook.md](file:///d:/kalvium%20assignment/Monitoring-and-Incident-Response/runbook.md).
