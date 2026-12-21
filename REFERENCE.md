# Reference Project

This workspace is **my own Cold-Chain Logistics project** (built by hand).

## Official Reference / Instructor Repository
- **GitHub URL:** https://github.com/nimowhyca/cold-chain-logistics-FDE-Project.git
- **Local path:** `reference/cold-chain-logistics-FDE-Project/`
- **Purpose:** Official course project used **strictly as a read-only reference**. Do not copy-paste blindly or edit files inside `reference/cold-chain-logistics-FDE-Project/`.

## Usage Rule
Whenever I ask about the **main project**, **reference project**, or **instructor project** (or ask how something is done there), inspect `reference/cold-chain-logistics-FDE-Project/` and explain how it works there, while keeping my own implementation in the root project directory.

## Updating the Reference
To pull the latest changes from the official repo:
```bash
git -C reference/cold-chain-logistics-FDE-Project pull
```

## Reference Repo Structure
- `data/policy/Cold_Chain_Incident_SOP_v2.md` — Incident SOP policy document
- `data/raw/dynamic_supply_chain_logistics_dataset.csv` — Supply chain dataset
- `data/source/data.txt` — Dataset source link/info
- `data/cache/ingestion_hash_cache.json` — Ingestion hash cache
- `docs/instrutions.md` — Course instructions
- `Misc/Materials/` — Business presentation & Technical Design Document (TDD) PDFs
- `notes.pdf` — Course notes
- `requirements.txt` — Python dependencies
- `scripts/ingest_legacy_data.py` — Legacy data ingestion script
- `scripts/ingest_sop_pinecone.py` — SOP ingestion into Pinecone
- `scripts/setup_security_and_view.sql` — SQL security and views setup
- `src/agent_tools.py` — Agent tools
- `src/orchestrator.py` — Agent orchestrator
- `src/prompts/system_prompt.txt` — System prompt
- `src/ui.py` — Streamlit UI
- `.streamlit/config.toml` — Streamlit config
