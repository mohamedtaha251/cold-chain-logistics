# Manual Security Action Runbook

> **Status:** All items below are **Manual Gates** requiring direct access to your AWS console, database, API provider dashboards, or GitHub repository settings. Agents must **not** fabricate completion of these steps.

---

## Gate 1 — Rotate All Exposed / Demo Credentials

If `.env` or demo passwords were ever committed to Git or shared in docs, assume they are compromised and rotate every credential below:

- [ ] **SQL Server `sa` (`SQL_ADMIN_PASSWORD`)**
  - Replace the demo password (`FdeEnterprisePass123!` was referenced in old docs and local `.env`) with a 24+ character random password.
  - Run in SQL Server as `sa`:
    ```sql
    ALTER LOGIN sa WITH PASSWORD = '<NEW_STRONG_ADMIN_PASSWORD>';
    ```
  - Update `.env` on local machine and EC2 (`SQL_ADMIN_PASSWORD`).
- [ ] **SQL Server Agent (`USR_FDE_RO` / `SQL_AGENT_PASSWORD`)**
  - Run in SQL Server as `sa`:
    ```sql
    ALTER LOGIN USR_FDE_RO WITH PASSWORD = '<NEW_STRONG_AGENT_PASSWORD>';
    ```
  - Update `.env` on local machine and EC2 (`SQL_AGENT_PASSWORD`).
- [ ] **Qdrant API Key (`QDRANT_API_KEY`)**
  - Rotate the key in your Qdrant container config / Qdrant Cloud dashboard.
  - Update `.env` on local machine and EC2.
- [ ] **Gemini API Key (`GEMINI_API_KEY`)**
  - Revoke the old key in **Google AI Studio** (`https://aistudio.google.com/apikey`), create a new key with usage/quota caps, and update `.env`.
- [ ] **OpenAI API Key (`OPENAI_API_KEY`)** *(only if enabled later)*
  - Use a project-scoped key with spending limits.

---

## Gate 2 — Scrub `.env` from Git History

If `.env` was ever tracked in earlier commits (flagged commits: `b4860a9`, `994623e`, `4349713`), deleting it in a new commit does **not** remove it from history.

> **Warning:** This rewrites Git history and requires a force-push. Coordinate with anyone else who has a clone, and **back up your repo first**.

```bash
# 1. Verify if .env appears in git history
git log --all --full-history --stat -- .env

# 2. Install git-filter-repo (macOS)
brew install git-filter-repo

# 3. Make a safety mirror backup first
git clone --mirror "$(git remote get-url origin)" ../cold-chain-backup.git

# 4. Remove .env from every commit in history
git filter-repo --path .env --invert-paths

# 5. Re-add origin (filter-repo removes it for safety) and force-push
git remote add origin <YOUR_GITHUB_REPO_URL>
git push --force --all
git push --force --tags
```

After pushing:
- [ ] Confirm `git log --all -- .env` returns empty output.
- [ ] Rotate all keys (Gate 1) **after** scrubbing history — treat any previously pushed secret as permanently burned.

---

## Gate 3 — Restrict AWS EC2 Security Group Ports

Database and vector DB ports must **never** be exposed to `0.0.0.0/0`.

- [ ] **Port `1433` (SQL Server):** Remove `0.0.0.0/0` inbound rule. Allow only:
  - Internal Docker / VPC private subnet CIDR, **or**
  - Use an SSH tunnel from your laptop:
    ```bash
    ssh -i <your-key.pem> -N -L 1433:127.0.0.1:1433 ubuntu@<EC2_IP>
    ```
- [ ] **Port `6333` (Qdrant):** Remove `0.0.0.0/0` inbound rule. Allow only internal Docker / VPC private CIDR (or tunnel `-L 6333:127.0.0.1:6333`).
- [ ] **Port `22` (SSH):** Restrict source IP from `0.0.0.0/0` to `<YOUR_IP>/32` (My IP).
- [ ] **Ports `80` / `443` (Reverse Proxy / HTTPS):** Keep open only once Caddy/TLS proxy is configured in Step 25.

---

## Gate 4 — Configure GitHub Repository Secrets

Before enabling the hardened CI/CD workflow (Step 26), add these under **GitHub Repo → Settings → Secrets and variables → Actions**:

- [ ] `EC2_HOST` — EC2 instance hostname/IP
- [ ] `EC2_USER` — `ubuntu`
- [ ] `EC2_SSH_KEY` — Private SSH deploy key (dedicated key, not your personal `.pem`)
- [ ] `DEPLOY_APP_DIR` — `/home/ubuntu/cold-chain-logistics`
- [ ] *(Optional)* `GITLEAKS_LICENSE` (only if using GitHub org license; public/personal repos run OSS gitleaks free)
- [ ] *(Recommended)* Store runtime app secrets in **AWS Secrets Manager** or SSM Parameter Store instead of committing them anywhere.

---

## Gate 5 — Audit & Verify

- [ ] Run `gitleaks detect --source . --verbose` after Step 3 adds `.gitleaks.toml`.
- [ ] Verify public port scan shows `1433` and `6333` closed/filtered from outside the VPC.
- [ ] Confirm the app connects successfully using the **new** rotated passwords.
