# Stratum Finance — Enterprise Financial Intelligence Platform

Offline-first enterprise financial intelligence, dossier validation, traceable PDF extraction, deterministic financial calculation, autonomous scenario simulation, bond issuance structuring, and action-plan monitoring platform.

## Local Installation (Windows & Linux)

### Prerequisites
- Node.js >= 22.14 (includes built-in `node:sqlite` WAL support)
- Optional local LLM: [Ollama](https://ollama.com) (`ollama pull qwen2.5:7b-instruct`)

### Run Locally (Offline-First)
1. Install dependencies: `npm install`
2. Start server: `npm run dev` (or `npm run build && npm start` for production)
3. Open `http://localhost:3000`
4. Complete the **First-Run Administrator Setup** (choose your own password; optionally enable synthetic `DEMO DATA` for evaluation).

## Strict Local-Only vs Connected Mode
- By default, `local_only_mode` is set to `true` in **Paramètres & Sauvegardes**.
- In Strict Local-Only Mode, all financial calculations, document extraction, scenario generation, reports (XLSX/CSV/PDF), and AI Assistant responses operate locally without outbound internet calls (using local Ollama if running, or the grounded deterministic financial RAG engine).
- Connected Mode (optional) uses server-side `@google/genai` only when `local_only_mode` is turned off AND the user explicitly opts in per session.

## Backup & Restore
- Create full backups (SQLite WAL checkpoint + uploaded source documents + SHA-256 checksum) in **Paramètres & Sauvegardes**.
- System Owners can verify checksums and restore any saved backup snapshot directly from the interface.

## Automated Tests
- Run deterministic engine unit tests: `npx --yes tsx --test src/engine/engines.test.ts`
- Run TypeScript check: `npm run lint`
- Run production build: `npm run build`
