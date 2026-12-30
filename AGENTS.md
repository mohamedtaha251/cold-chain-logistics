# Project Instructions

- This repository is the user's own hand-built **Cold-Chain Logistics** project.

## Learning & Guidance Rules

1. **Goal — Senior FDE Mastery**: The entire target of this project is to educate the user to become a **Senior Forward Deployed Engineer (FDE)** and master the tools used in this stack. Frame guidance, architecture decisions, and trade-offs from a practical FDE perspective.
2. **One-Line Explanation for Everything**: For every action, recommendation, tool, invocation, or terminal command, always include a **short, summarized one-line explanation** of what it does and why—never long or detailed text.
3. **Compare New Concepts with Similar Tools & Competitors**: Whenever the user encounters a new technology, topic, or concept, briefly map it to **just 2** closest equivalents or competitors (2 bullet points max) so they can understand the difference and see the big picture quickly.

## Coding Rules

- **Minimum Code Only**: Implement everything with the smallest amount of code possible—never write redundant, unused, speculative, or unnecessary code.

## EC2 Public IP Updates

- Whenever the user sends a bare IPv4 address (e.g., `51.20.191.68`), treat it as the new public IP generated after restarting/reconnecting their EC2 instance.
- Immediately update `.env` with the new IP (`SQL_SERVER_HOST=<ip>` and `QDRANT_URL=http://<ip>:6333`) and report any other workspace references that still hold the old IP (never commit `.env`).
- Current saved EC2 IP: `16.16.11.221` (Elastic IP, updated in `.env`).
