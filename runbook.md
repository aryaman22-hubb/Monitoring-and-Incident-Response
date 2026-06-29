# Runbook: HighErrorRate Alert

This operations runbook details the recovery, diagnosis, and triage procedures for the `HighErrorRate` alert on the Node.js Express service.

---

## Alert Metadata

* **Alert Name:** `HighErrorRate`
* **Trigger Condition:** `sum(rate(http_requests_total{status=~"5.."}[1m])) / sum(rate(http_requests_total[1m])) > 0.02`
* **Evaluation Period:** `30s` (fires if condition persists for 30 seconds)
* **Severity:** `Critical`
* **Dashboard Link:** [Grafana Dashboard](http://localhost:3001/d/node_service_observability)

---

## Meaning

The `HighErrorRate` alert fires when HTTP responses returning a `5xx` server error status code exceed **2%** of all request volume over a rolling 1-minute window. This indicates that the application is actively failing to handle requests successfully.

## Impact

* **User Experience:** Users will see server errors (typically HTTP 500), broken user interfaces, and failing actions.
* **Service Quality:** High SLA breach risk, degradation of downstream components that depend on this service, and potential cascaded failures.

## Possible Causes

1. **Backend Database Unavailable:** The service cannot read/write from/to database hosts.
2. **External API Failures:** Integration partners or dependent microservices are down or timing out.
3. **Application Bugs / Exceptions:** Code-level regressions, unhandled promise rejections, type errors, or syntax issues deployed during a release.

---

## Diagnosis Steps

### 1. Identify Service Status & Log Analysis
Check the active containers and view the structured Winston JSON logs to find stack traces:
```bash
# Check if all containers in the stack are up and running
docker ps

# Stream logs of the node-app container, looking for 'Request error occurred' or 5xx logs
docker logs --tail=100 node-app | grep -i "error"
```

### 2. View System Metrics via Prometheus / Grafana
- Navigate to the **Grafana Dashboard** (`http://localhost:3001/d/node_service_observability`) and check the **Error Rate %** panel and **Requests by Status Code** panel to verify the magnitude and start time of the failure.
- Check active requests. A spike in active requests combined with errors suggests processing bottleneck or timeouts.
- Query Prometheus directly at `http://localhost:9090`:
  ```promql
  # Check current HTTP 500 error count
  sum(http_requests_total{status="500"})
  ```

### 3. Generate Diagnostics Traffic Manually
Run test curls against the application health and failure generation endpoints:
```bash
# Verify base health endpoint
curl -i http://localhost:3000/health

# Verify main endpoint status
curl -i http://localhost:3000/
```

---

## Common Failure Modes & Resolution Steps

### Failure Mode 1: Database Unavailable
* **Symptom:** Logs show `ConnectionRefusedError`, database connection timeouts, or pool depletion errors. P95 latency is extremely high prior to failing.
* **Diagnosis Commands:**
  ```bash
  # Check connectivity from app container to db port (replace db-host:5432 with your target)
  docker exec -it node-app nc -zv db-host 5432
  ```
* **Recovery Actions:**
  1. Check database server resource usage (CPU/Memory/Disk IO).
  2. Verify database container/service status. If down, restart: `docker-compose restart db`.
  3. Scale up database connections or adjust pool settings.

### Failure Mode 2: External API Failures
* **Symptom:** Outgoing HTTP request logs show timeouts (e.g. `ETIMEDOUT`) or `502 Bad Gateway` from external systems.
* **Diagnosis Commands:**
  ```bash
  # Check dns resolution and outbound ping from container
  docker exec -it node-app ping api.partner.com
  ```
* **Recovery Actions:**
  1. Check partner status page or network routes.
  2. Implement circuit breakers, fallback options, or cache responses if acceptable.
  3. Configure shorter request timeouts in the code to release connection slots.

### Failure Mode 3: Application Bug / Exception
* **Symptom:** Structured Winston logs contain `Uncaught Exception` or `Unhandled Rejection` with a detailed node stack trace.
* **Diagnosis Commands:**
  ```bash
  # Look specifically for uncaught exception trace strings
  docker logs node-app | grep -A 10 "Uncaught Exception"
  ```
* **Recovery Actions:**
  1. Revert to the last stable deployment tag/commit immediately: `git checkout <tag> && docker-compose up -d --build`.
  2. Hotfix code issues (missing null checks, syntax errors, etc.) and redeploy.

---

## Escalation

If the error rate is not restored below 2% within 10 minutes of following the diagnosis and recovery steps:
1. Notify the **On-Call Engineering Team** with log snippets and Grafana screenshots.
2. Route status updates to status pages if customer-facing.
