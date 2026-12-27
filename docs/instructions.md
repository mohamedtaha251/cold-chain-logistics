# Cold-Chain Logistics — Setup & Operations Guide

> **Security Notice:** Never commit real passwords or API keys. Keep secrets strictly in `.env` (gitignored) and rotate any demo credentials before exposing services. See [SECURITY_RUNBOOK.md](SECURITY_RUNBOOK.md) for required manual security actions.

## Phase 0 — Ingesting Fleet Telemetry Data

- Download the dataset listed in `data/source/data.txt`.
- Create an EC2 instance (or local Docker host) and run SQL Server 2022 (`mcr.microsoft.com/mssql/server:2022-latest`).
- Set `MSSQL_SA_PASSWORD` from a shell variable (never hardcode it in scripts or docs):

```bash
export MSSQL_SA_PASSWORD="<YOUR_STRONG_SQL_ADMIN_PASSWORD>"

# Linux / macOS / EC2 with persistent volume
docker run -v mssql_data:/var/opt/mssql \
  -e "ACCEPT_EULA=Y" \
  -e "MSSQL_SA_PASSWORD=${MSSQL_SA_PASSWORD}" \
  -p 127.0.0.1:1433:1433 \
  --name legacy-mssql \
  -d mcr.microsoft.com/mssql/server:2022-latest
```

- Install dependencies and load the legacy CSV data:

```bash
pip install -r requirements.txt
python scripts/ingest_legacy_data.py
```

## Connecting to SQL Server

- Recommended VS Code extension: **SQL Server (mssql)** by Microsoft (Azure Data Studio is also compatible).
- Connection parameters (use SSH tunneling / private VPC instead of public port `1433`):
  - **Profile Name:** `legacy-mssql`
  - **Server name:** `localhost` (or EC2 private IP via tunnel)
  - **Port:** `1433`
  - **Authentication type:** `SQL Login`
  - **User name:** `sa`
  - **Password:** `<YOUR_SQL_ADMIN_PASSWORD>` (from `.env` `SQL_ADMIN_PASSWORD`)
  - **Database name:** `master` (migrated to `ColdChainOps` in Step 11)
  - **Encrypt:** `Optional` for local Docker dev; `Mandatory` in production
  - **Trust server certificate:** `ON` for local self-signed Docker cert only

Verify row count:

```sql
SELECT COUNT(*) AS total_rows FROM dbo.TBL_SC_FLEET_HIST_RAW;
```

## EC2 Host Baseline

- Instance type: `c7i-flex.large` (Ubuntu Linux, 30 GB EBS).
- Attach a restrictive Security Group (see [SECURITY_RUNBOOK.md](SECURITY_RUNBOOK.md) — do **not** leave `1433` or `6333` open to `0.0.0.0/0`).
- SSH using your `.pem` key, install Docker, and run the container command above.

## Phase 1 — SOP Vector Ingestion (Qdrant)

- Start or connect to your **Qdrant** instance and configure `.env`:
  - `QDRANT_URL=http://<qdrant-host>:6333`
  - `QDRANT_API_KEY=<YOUR_QDRANT_API_KEY>` (if auth is enabled)
  - `QDRANT_COLLECTION=cold-chain-sops`
- Run the SOP ingestion script:

```bash
python scripts/ingest_sop_qdrant.py
```

## Phase 2 — Least-Privilege Data Security

- Execute `scripts/setup_security_and_view.sql` as admin.
- Test the read-only agent profile:
  - **Profile Name:** `agent-fde-ro`
  - **User name:** `USR_FDE_RO`
  - **Password:** `<YOUR_SQL_AGENT_PASSWORD>` (from `.env` `SQL_AGENT_PASSWORD`)
  - **Database name:** `master`

```sql
-- TEST 1: SHOULD succeed (access to clean view only)
SELECT TOP 5 * FROM FDE_VIEWS.VW_ACTIVE_FLEET;

-- TEST 2: SHOULD fail immediately (raw legacy table is DENIED)
SELECT TOP 5 * FROM dbo.TBL_SC_FLEET_HIST_RAW;
```

## Phase 3 — Agent Tooling & Smoke Prompts

```bash
python src/agent_tools.py
python src/orchestrator.py
```

- **Question 1 (Domino Effect Test):**
  > Find any active shipments near Los Angeles (Latitude ~33.8, Longitude ~-118.1). Check the local weather there, and tell me if the current cargo temperature violates the SOP for fresh perishables.
- **Question 2 (Restraint / No-Tool Routing Test):**
  > I'm a new dispatcher on the night shift. Can you quickly explain the difference between a Tier 1 and Tier 2 escalation?

## Phase 4 — Audit Log Table

Run `scripts/setup_audit_log.sql` as admin to create `FDE_VIEWS.AgentAuditLog`.

> **Note:** Audit write permissions are being split from `USR_FDE_RO` into a dedicated `INSERT`-only `USR_FDE_AUDIT_WRITER` login in Step 8 so prompt injection can never forge audit rows.

## Phase 5 — FastAPI Backend & Next.js Frontend

Run locally:

```bash
# Backend API (port 8000)
uvicorn src.api:app --host 127.0.0.1 --port 8000 --reload

# Frontend Web UI (port 3000)
cd frontend && npm run dev
```

## Phase 6 — EC2 Production Deployment (systemd + Nginx)

```bash
sudo apt update && sudo apt install -y python3-pip python3-venv git nginx
cd /home/ubuntu
git clone <YOUR_REPO_URL> cold-chain-logistics
cd cold-chain-logistics
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cd frontend && npm ci && npm run build
```

Install Microsoft ODBC Driver 18 for SQL Server:

```bash
curl -fsSL https://packages.microsoft.com/keys/microsoft.asc | sudo gpg --dearmor -o /usr/share/keyrings/microsoft-prod.gpg
curl -fsSL https://packages.microsoft.com/config/ubuntu/$(lsb_release -rs)/prod.list | sudo tee /etc/apt/sources.list.d/mssql-release.list
sudo apt-get update
sudo ACCEPT_EULA=Y apt-get install -y msodbcsql18 unixodbc-dev
```

Install and enable the production unit files and Nginx config from `deploy/`:

```bash
sudo cp deploy/coldchain-api.service deploy/coldchain-web.service /etc/systemd/system/
sudo cp deploy/nginx.conf /etc/nginx/sites-available/coldchain
sudo ln -sf /etc/nginx/sites-available/coldchain /etc/nginx/sites-enabled/coldchain
sudo systemctl daemon-reload
sudo systemctl enable --now coldchain-api coldchain-web
sudo nginx -t && sudo systemctl reload nginx
```
