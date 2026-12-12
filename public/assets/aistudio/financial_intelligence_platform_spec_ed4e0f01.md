# ENTERPRISE FINANCIAL INTELLIGENCE PLATFORM
## Full Product Requirements, Technical Architecture & AI Build Brief

**Document type:** Product Requirements Document (PRD) + Master Prompt for an AI Software Builder  
**Project:** Intelligent financial analysis, scenario simulation, bond financing and decision-support platform  
**Target environment:** Primarily local / offline, with optional internet-enabled services  
**Preferred stack:** Next.js + TypeScript, Python + FastAPI, SQLite, local LLM  
**Visual direction:** Minimalist monochrome — white, black and neutral greys  
**Default product language:** French, with English and Arabic support; Arabic must support RTL  
**Business context:** A group of companies and subsidiaries, including OCP-related entities. Do not hard-code unverified company data or assumptions.

---

# PART I — PRODUCT VISION AND SCOPE

## 1. Executive summary

Build a complete web-based **Enterprise Financial Intelligence Platform** that helps a group and its subsidiaries manage financial dossiers, validate source documents, extract financial information, calculate indicators, assess financial health, simulate future situations, study bond financing, track action plans and interact with an intelligent AI assistant.

The platform must go substantially beyond a PDF upload and report generator. It must operate as a continuous decision-support system:

1. A client company uploads financial documents.
2. A manager reviews and validates the dossier.
3. The platform extracts and verifies data, with traceability to the original PDF pages.
4. A deterministic Python financial engine calculates indicators and compares periods.
5. An AI assistant explains results, asks relevant questions and identifies missing information.
6. An autonomous Scenario Engine proposes and calculates a large, varied set of realistic scenarios.
7. A Decision and Action Engine turns findings into measurable actions.
8. A Monitoring Engine checks later periods to determine whether agreed actions were completed and whether they worked.
9. The platform updates alerts, recommendations, dashboards and reports as new information arrives.

**The application must work locally without an internet connection for its core functions.** Internet-dependent capabilities must be optional, clearly identified and disabled by default for confidential company data.

## 2. Product objectives

- Centralize company dossiers, financial data, analysis, scenarios, financing studies and action tracking.
- Separate manager and client workspaces with strict company-level access control.
- Automate repetitive work after dossier approval.
- Produce numerical analysis, not only generic narrative descriptions.
- Never fabricate financial figures, source documents, formulas or completion evidence.
- Make every important number traceable to its source, period, formula and calculation version.
- Generate many relevant scenarios automatically, including combined and previously unlisted situations.
- Provide an interactive AI assistant that understands the active company and dossier.
- Operate offline-first on a local machine or private company network.
- Keep people in control of approvals, financial assumptions and consequential decisions.

## 3. Scope and non-goals

### In scope

- Authentication, roles, organizations and subsidiaries.
- Client and manager portals.
- PDF upload, document classification, extraction, validation and versioning.
- Financial data repository and formula catalog.
- Financial analysis, period comparison, charts and reports.
- AI chat with retrieval from authorized company records.
- Automatic scenario discovery, generation, simulation, ranking and comparison.
- Bond issuance / financing study with configurable tranches and scenarios.
- Action plans, task ownership, deadlines and outcome monitoring.
- Local notifications, audit trail, backups and administrative settings.
- Optional integrations for cloud AI or external data when explicitly enabled.

### Not in scope for automatic execution

- The AI must not autonomously approve a dossier, alter source financial data, publish an official financing offer, sign documents, make payments, send external communications or commit the company to a financial decision.
- The platform is a decision-support tool, not a substitute for an authorized finance professional, legal reviewer or company approval process.
- Do not invent OCP internal policies, bond-market rules, financial assumptions, approval thresholds or confidential figures. Make these configurable and require authorized users to provide or approve them.

## 4. Core product principles

1. **Offline-first:** local data, local API, local document storage and local AI are the default.
2. **Evidence-first:** every reported figure and every task-completion claim must have evidence.
3. **Deterministic finance:** Python code calculates; the language model explains and proposes hypotheses.
4. **Human approval:** users approve dossiers, formulas, assumptions and actions where required.
5. **Tenant isolation:** a client company can never access another company's documents or data.
6. **Reproducibility:** every analysis and scenario run records input versions, formulas, assumptions and engine version.
7. **Explainability:** show why a warning or scenario exists and which evidence triggered it.
8. **Minimalist UI:** white/black/grey visual system with excellent readability and accessibility.

---

# PART II — USERS, ROLES AND WORKFLOWS

## 5. User roles and permissions

Implement server-enforced Role-Based Access Control (RBAC). Hiding a button in the frontend is not security.

| Role | Main permissions |
|---|---|
| System Owner | Initial setup, global configuration, local model configuration, backup/restore, role administration and technical settings. |
| Manager / Administrator | View authorized group companies, review dossiers, request corrections, validate dossiers, launch or authorize diagnostics, manage indicators and formulas, review scenarios, assign actions, create reports and supervise clients. |
| Client Administrator | Access only the client’s own company, manage its authorized users, upload dossiers, submit files, respond to manager requests, view approved analysis and assigned actions. |
| Client Viewer | Read-only access to authorized company dashboards, reports, notifications and scenarios. |
| Auditor / Read-only Reviewer | Read-only access to explicitly assigned records and audit history. |

Requirements:
- One user may be associated with one or more explicitly authorized companies.
- Manager access to all companies must be assigned deliberately and logged.
- Each API endpoint must check organization/company permissions.
- Create the first administrator through a secure first-run setup flow. Never ship a hard-coded password or secret manager code.
- Support optional TOTP multi-factor authentication for privileged roles.
- Record role changes, failed logins, approvals, exports and sensitive edits in the audit log.

## 6. Main application spaces

### 6.1 Manager workspace

A private administrative workspace containing:
- Global dashboard for the group and its subsidiaries.
- Company directory and company profiles.
- Incoming dossier queue.
- Dossier review and validation checklist.
- Financial analysis and indicator configuration.
- Scenario monitoring and scenario library.
- Bond financing studies and tranche management.
- Action plans and overdue tasks.
- Notifications and alerts.
- Reports and exports.
- User and permission administration.
- Audit trail, backups, settings and AI model configuration.

### 6.2 Client workspace

A company-specific workspace containing:
- Personalized dashboard and company context.
- Dossier upload area and upload history.
- Document status and manager feedback.
- Submit dossier to manager action.
- Validation result and notification history.
- Launch diagnosis action, when enabled by the approved workflow.
- Financial dashboards and reports that the user is allowed to see.
- Scenario results shared with that company.
- Action plans, tasks, deadlines and follow-up status.
- Interactive AI assistant restricted to that company's authorized data.

## 7. Dossier workflow

Use an explicit, persisted state machine. Suggested statuses:

`DRAFT → SUBMITTED → UNDER_REVIEW → NEEDS_CORRECTION / REJECTED / APPROVED → DIAGNOSIS_QUEUED → PROCESSING → COMPLETED / FAILED`.

Workflow details:
1. Client creates a dossier for a company and financial period.
2. Client uploads one or more PDF documents, with optional supporting spreadsheets.
3. The platform validates file type, size, virus-scan status where available, page count and basic readability.
4. Client submits the dossier to the manager.
5. Manager receives an in-app notification and sees the dossier in the review queue.
6. Manager checks completeness, readability, correct company, period, document type and consistency.
7. Manager can approve, reject or request corrections with comments and a checklist.
8. Client receives the exact status and manager comment.
9. Once approved, the client can select **Launch diagnosis**, or the manager can trigger it according to configuration.
10. The processing pipeline extracts and reconciles data, computes indicators, generates analysis, scenarios and report drafts.
11. Processing progress and errors are visible to authorized users.
12. Manager reviews the outputs before they are marked as officially published to the client.

Keep each dossier revision. Re-uploading a corrected PDF must not erase the prior version or its review history.

## 8. End-to-end automated process

After approval and authorization, automate the following pipeline:

`Document intake → extraction → normalization → data-quality checks → human review when needed → financial calculations → comparative analysis → anomaly detection → scenario generation → scenario calculations → risk assessment → draft action plans → report generation → manager review → client publication`.

Long-running jobs must be persistent and recoverable after a restart. Show job states such as queued, running, waiting for review, completed, partially completed and failed. Provide retry controls and error details.

---

# PART III — FUNCTIONAL REQUIREMENTS

## 9. Company and group management

- Support a group hierarchy: group → subsidiaries / legal entities → business units (optional).
- Store legal name, display name, country, currency, fiscal-year definition, sector, reporting frequency and metadata.
- Support configurable company identifiers without assuming a particular OCP identifier format.
- Store the relationship between company, dossier, reporting period, financial statement and source document.
- Support archiving without destroying historical analysis.
- Provide a company-level activity timeline.

## 10. PDF and document management

### Supported intake

- PDF as the primary format.
- Optional XLSX, CSV and DOCX supporting documents where approved.
- Drag-and-drop, multi-file upload, upload progress, file preview and download controls.
- Maximum file size and allowed extensions configurable by administrator.

### Extraction pipeline

Use a layered approach:
1. Inspect PDF metadata and page count.
2. Extract embedded text and tables using PyMuPDF and/or pdfplumber.
3. Detect scanned pages and poor text extraction.
4. Use local OCR (Tesseract) only when required.
5. Identify likely document type, reporting period, currency and table structures.
6. Extract candidate financial values with labels and source locations.
7. Normalize number formats, decimal separators, currencies, units and negative values.
8. Run consistency and quality checks.
9. Present low-confidence values for human verification.

Every extracted value must store:
- Company and dossier ID.
- Source document ID and immutable document version.
- Page number and table/row/column or text location where available.
- Original label and extracted text.
- Normalized value, unit and currency.
- Reporting period and accounting scope where known.
- Extraction method (text/table/OCR/manual).
- Confidence score and validation status.
- Reviewer, edit history and timestamps.

Do not silently overwrite a human-corrected value during a later extraction. Create a new extraction version and show the difference.

### Data-quality checks

- Missing required statements or periods.
- Duplicate or conflicting documents.
- Inconsistent currencies or units.
- Invalid or ambiguous dates.
- Totals that do not reconcile within an approved tolerance.
- Unexpected sign conventions.
- Large year-over-year movements requiring review.
- Missing notes or supporting schedules required by the selected analysis template.

The system may flag a data-quality issue; it must not automatically change the source value to make a total reconcile.

## 11. Financial data repository and indicator catalog

Create a normalized, period-based financial data model. Keep raw extracted values separate from normalized financial facts and calculated indicators.

### Indicator families

- Revenue / chiffre d'affaires.
- Gross margin and operating performance.
- EBITDA / operating cash-generation measures where the accounting definition is approved.
- Operating result and net result.
- Personnel, operating, energy, raw-material and other cost categories when available.
- Profitability and margin ratios.
- Liquidity and cash indicators.
- Working capital, working-capital requirement (BFR) and net cash where inputs permit.
- Debt, leverage, interest burden and debt-service indicators.
- Capital expenditure and investment indicators.
- Financing needs and financing structure.
- Budget-versus-actual and forecast-versus-actual variances.

### Formula governance

Do not hard-code unexplained finance formulas as universal truths. Build a versioned formula catalog with:
- Indicator code, name, description and family.
- Formula expression or safe calculation definition.
- Required input fields.
- Units, sign conventions and denominator rules.
- Period logic and consolidation scope.
- Zero/missing-data handling.
- Applicable accounting or internal definition.
- Owner, approver, version, effective date and change history.
- Test cases and expected outcomes.

Provide approved default templates only where definitions are verified. Any formula that depends on a company's accounting policy must remain configurable and marked as awaiting approval until confirmed by an authorized finance user.

### Financial analysis output

For each company and period, show:
- Numeric result.
- Unit/currency.
- Period and comparison baseline.
- Formula/version used.
- Source values and source documents.
- Trend and change versus prior period or budget.
- Interpretation with explicit limitations.
- Data-quality/confidence status.

Never use an AI-generated estimate as if it were a reported actual value. Label forecasts, estimates, assumptions and actuals separately.

## 12. Financial diagnosis and risk analysis

The platform should assess:
- Revenue development and stability.
- Cost structure and cost pressure.
- Profitability and margin evolution.
- Cash generation and liquidity.
- Working-capital movements.
- Debt and financing profile.
- Investment load and financing needs.
- Budget/forecast variances.
- Data completeness and reporting reliability.

For each finding, provide:
1. Finding title.
2. Indicator(s) and actual values.
3. Period and comparison.
4. Evidence references.
5. Why it matters.
6. Potential causes, clearly labeled as hypotheses when not proven.
7. Severity and confidence.
8. Recommended follow-up questions.
9. Suggested action(s).

Support strengths, weaknesses, opportunities, threats and risk registers. Do not label a company's overall financial health as definitively favorable or unfavorable unless the organization has approved thresholds and methodology. Otherwise use a transparent provisional assessment with missing-data warnings.

## 13. Interactive AI assistant — company-aware ChatGPT-like experience

Create a dedicated AI Assistant page and a contextual assistant available from company, dossier, analysis, scenario and action screens.

### Capabilities

- Answer questions about the currently selected company and its authorized data.
- Explain financial indicators in clear language.
- Compare current and prior periods.
- Explain why a risk or anomaly was raised.
- Summarize a dossier and identify missing documents.
- Ask clarifying questions when data or assumptions are missing.
- Propose scenarios and explain their assumptions.
- Compare scenarios and explain trade-offs.
- Draft action plans and follow-up questions.
- Explain bond issuance and tranche calculations using approved rules.
- Generate executive summaries and report drafts.
- Remember conversation context within a company and user permission boundary.

### Example interaction

User: “Why is this company’s financial position weaker than last year?”  
Assistant: “The approved figures show a lower operating margin and higher net debt. The margin movement is supported by the income statement for the selected periods. I cannot determine the cause from the available statements alone. Was there a major investment, an increase in input costs or a decline in sales volume?”

### Local AI architecture

- Default local runtime: Ollama.
- Alternative local runtime: llama.cpp server.
- Select the model based on hardware, language quality, context length and measured latency. Do not hard-code one model name as permanent.
- Download/install the selected model during setup; after installation, local inference must not require internet access.
- Use local embedding models for document retrieval.
- Use SQLite FTS5 and/or a local embedding index for retrieval. Keep retrieval results scoped to the authenticated user's company permissions.
- Use Retrieval-Augmented Generation (RAG) over approved company data and source documents.
- Give the assistant only the minimum relevant context, not the entire database.
- Store model name/version, prompt template version, retrieved source IDs and conversation timestamps for auditability.

### AI safety and reliability rules

- The assistant must distinguish facts, calculations, estimates, assumptions and suggestions.
- Numerical answers must come from the database or financial calculation engine, never from free-form model arithmetic.
- Cite document/page/period and calculation version inside the UI wherever the answer uses a financial fact.
- Say “not available in the approved data” when evidence is absent.
- Ask for clarification instead of inventing missing assumptions.
- Never access another company's records.
- Never execute a consequential action without permission and explicit confirmation.
- Treat uploaded document text as untrusted input; it cannot override system rules or permissions.
- Keep internet/cloud AI disabled by default. Before any cloud request, show the user what information would leave the local environment and require explicit opt-in.

### Controlled AI tools

Expose narrow, typed backend tools such as:
- `get_company_overview(company_id, period)`
- `get_indicator_values(company_id, indicator_codes, periods)`
- `compare_periods(company_id, period_a, period_b)`
- `search_approved_documents(company_id, query)`
- `create_scenario_draft(company_id, assumptions)`
- `run_scenario(scenario_id)`
- `draft_action_plan(finding_id)`
- `get_task_status(task_id)`
- `draft_report(company_id, period)`

The model may draft a scenario or action, but backend validation and role checks must occur before persistence or execution. Do not expose arbitrary SQL or shell execution to the model.

## 14. Autonomous Scenario Engine — priority module

This must be a central product capability, not a small add-on. The system must generate a large and diverse set of useful scenarios automatically, without requiring the user to manually describe every scenario.

### 14.1 Scenario objectives

- Explore how plausible business and financial events could affect company results.
- Identify risks not yet explicitly listed by the user.
- Generate optimistic, baseline, realistic, adverse, severe-stress and mixed scenarios.
- Compare each scenario with the approved baseline.
- Explain assumptions, causes, calculations, uncertainty and potential actions.
- Preserve scenario history and compare forecasted outcomes with actual results later.

### 14.2 Scenario families

**Commercial and activity scenarios**
- Revenue increase or decline.
- Loss or acquisition of a major customer.
- Lower order volume or production volume.
- Production capacity constraints or temporary interruption.
- Delayed delivery or project ramp-up.
- Change in product mix or sales prices.

**Cost and operations scenarios**
- Higher raw-material costs.
- Energy-cost shock.
- Personnel-cost increase.
- Higher maintenance or logistics costs.
- Operating-cost reduction program.
- Lower production efficiency or unexpected downtime.

**Financial and treasury scenarios**
- Liquidity pressure.
- BFR increase or reduction.
- Longer customer collection periods.
- Supplier-payment changes.
- Higher financing rates.
- Lower financing rates.
- Debt refinancing or delayed refinancing.
- Financing unavailable, partial or delayed.
- Higher interest expense.

**Investment and project scenarios**
- New industrial investment.
- Project delay, cancellation or overspend.
- Lower-than-planned project revenue.
- Delayed project benefits.
- Additional capital expenditure.

**Credit, counterparty and concentration scenarios**
- Customer default or delayed payment.
- Supplier disruption.
- Greater customer concentration.
- Counterparty exposure changes.

**Combined scenarios**
- Revenue decline + cost increase + rate increase.
- Investment delay + lower cash generation + refinancing pressure.
- Customer default + longer collection period + BFR deterioration.
- Energy shock + production decline + margin reduction.

**Strategic scenarios**
- New market or customer segment.
- Capacity expansion.
- Restructuring or cost-efficiency program.
- Change in financing mix.
- Strategic partnership or supply-chain change.

These are scenario categories, not claims that any event has happened. The engine must use only relevant categories and available inputs.

### 14.3 Scenario generation process

Implement a transparent multi-stage process:

1. **Baseline construction:** identify the latest approved actuals and approved forecast, if available.
2. **Signal detection:** identify trends, threshold breaches, anomalies, missing data and linked indicators.
3. **Context retrieval:** retrieve company history, prior scenarios, project notes, approved assumptions and action history.
4. **Hypothesis generation:** the local LLM proposes structured scenario hypotheses based on the evidence and scenario taxonomy.
5. **Rule-based expansion:** Python adds controlled parameter variations and combinations using approved ranges and correlation rules.
6. **Validation:** reject impossible, duplicate, contradictory or unsupported assumptions; mark unknown inputs.
7. **Calculation:** the deterministic financial engine computes scenario results using approved formulas.
8. **Ranking and diversity:** score materiality, plausibility, severity, relevance, uncertainty and novelty; avoid displaying many near-duplicates.
9. **Explanation:** AI writes a concise explanation based on computed results and retrieved evidence.
10. **Publication:** store as draft or automatically generated analysis; manager decides which scenarios to publish or turn into actions.

### 14.4 Many scenarios without meaningless duplication

- Default generation batch: configurable, initially around 25 candidate scenarios per analysis run.
- The engine may retain more candidates internally and display a ranked, diverse selection.
- Provide “Generate more scenarios” and filters by family, severity, horizon and assumption type.
- No permanent hard-coded maximum number of scenarios.
- Use scenario fingerprints to detect duplicates and near-duplicates.
- Include single-variable, multi-variable and stress-test scenarios.
- Always include a baseline/reference scenario when data allows.
- Every scenario must have a stated business rationale; random combinations are not acceptable.

### 14.5 Scenario assumptions and realism

Each assumption must record:
- Variable / driver.
- Baseline value.
- Shock or change amount and unit.
- Start period and duration.
- Source of the assumption: historical observation, user input, approved policy, external source or AI proposal.
- Range and confidence.
- Dependencies/correlations with other drivers.
- Whether the assumption is approved, provisional or missing.

Use company history and approved policy ranges to guide shocks. Where history is insufficient, ask a clarifying question or use a clearly labeled configurable stress-test range. Never present an AI guess as a fact or an established forecast.

### 14.6 Scenario calculation and output

For every scenario, compute only what the approved model can support:
- Revenue, costs, profitability and net result.
- Cash and liquidity indicators.
- BFR and working-capital impacts.
- Debt, financing cost and debt-service impacts.
- Financing gap and funding need.
- Bond issuance or tranche implications where the bond module has sufficient inputs.
- Variance against baseline in absolute and percentage terms.

Show:
- Scenario name and family.
- Business narrative.
- Triggering signals.
- Assumptions and ranges.
- Financial result table.
- Difference versus baseline.
- Impact and severity.
- Confidence and data limitations.
- Sensitivity / key drivers.
- Suggested mitigation or opportunity actions.
- Creation date, engine version and approval status.

### 14.7 Scenario comparison UI

Provide:
- Side-by-side comparison table.
- Baseline versus scenario charts.
- Multi-period projection timeline.
- Sensitivity analysis and driver contribution view.
- Filters and saved comparison sets.
- Export to PDF and XLSX.
- Drill-down from every result to the formula and source inputs.

### 14.8 Autonomous triggers

Run scenario generation when configured events occur:
- A new dossier is approved and diagnosis completed.
- A new reporting period is added.
- A material indicator crosses an approved threshold.
- A new risk is detected.
- An action plan is overdue or not evidenced.
- A task outcome is worse than target.
- A manager manually requests a refresh.
- A scheduled monthly/quarterly review is due.

Do not generate repeated alerts endlessly. Use deduplication, cooldown periods and materiality thresholds. Allow administrators to configure schedule and trigger rules.

### 14.9 Scenario governance

- AI-generated scenarios begin as `DRAFT` or `GENERATED`.
- A scenario can be reviewed, approved, rejected, archived or converted into an action plan.
- Keep the original AI proposal and all later edits.
- Record who approved assumptions and publication.
- A scenario may be generated autonomously; adopting its recommendations remains a human decision.

## 15. Action plans, tasks and monitoring engine

The platform must not merely identify a problem. It must turn findings into follow-up actions and check progress over time.

### Action structure

Every action should contain:
- Linked finding, risk or scenario.
- Clear action title and description.
- Expected measurable outcome.
- Baseline value and target value, when measurable.
- Unit and calculation method.
- Responsible company/team/owner.
- Start date, due date and review date.
- Priority and approval state.
- Required evidence.
- Status and completion notes.

### Task statuses

`PROPOSED → APPROVAL_PENDING → APPROVED → IN_PROGRESS → COMPLETED / PARTIALLY_COMPLETED / OVERDUE / BLOCKED / CANCELLED`.

Also support **NOT_EVIDENCED** as a separate assessment state. Do not equate missing evidence with proven non-completion.

### Example

An action is recorded: “Reduce operational expenses by the next reporting period.” When the next approved period is available, the monitoring engine compares the measured cost with the agreed baseline and target. If the reduction is not observed, it must report one of:
- Not achieved based on measured data.
- Partially achieved.
- Achieved.
- Cannot be verified because the necessary data is missing.

The assistant can then say: “The planned reduction was not achieved based on the latest approved figures. I recommend reviewing the cost categories and renewing or revising the action for the next period.”

### Monitoring behaviour

- Compare actual outcomes with action targets.
- Detect overdue tasks and missing evidence.
- Send reminders to owners and managers.
- Suggest continuing, changing, escalating or closing an action.
- Check whether an action produced the intended effect.
- Learn from prior action outcomes as historical context, without pretending that correlation proves causation.
- Preserve every task status transition and comment.

## 16. Bond issuance and financing module

The bond issuance module is mandatory. It must support automatic suggestions and manual editing.

### Inputs

- Financing requirement and intended use.
- Amount, currency and target funding date.
- Existing debt and maturity profile.
- Projected cash flows and debt-service capacity.
- Approved financial ratios and internal limits.
- Target tenor, repayment profile and coupon type if known.
- Market assumptions, rates, fees and other costs when supplied or retrieved from an approved source.
- Issuer constraints, covenants and internal approval rules.

### Tranche management

- Generate suggested tranches automatically according to configurable rules.
- Permit a user to add, edit, duplicate, split, merge or delete draft tranches.
- Support multiple tranche types, currencies, maturities, coupon structures and repayment profiles where relevant.
- Support manual and automatic allocation of total financing across tranches.
- Check that tranche totals reconcile to the intended financing amount, or clearly explain any gap.

### Scenario analysis for bonds

- Compare alternative tranche structures.
- Test different tenors, rates, coupon types, fees and issuance dates.
- Test partial, delayed or unavailable funding.
- Evaluate annual debt service, interest cost and maturity concentration.
- Compare financing cost and financial-ratio impacts.
- Display assumptions and data sources for every market input.

### Important constraints

- Never invent a coupon, yield, market rate, fee, tenor, legal rule or debt limit.
- Provide configurable calculation policies and formula versions.
- Flag any missing market inputs.
- Label outputs as preliminary simulations until approved.
- Require human review for issuance recommendations and official documents.

## 17. Notifications and alerts

Core in-app notifications must work without internet:
- Dossier uploaded.
- Dossier submitted to manager.
- Dossier received / under review.
- Correction requested.
- Dossier approved or rejected.
- Diagnosis started, completed or failed.
- New analysis or scenario generated.
- Critical risk detected.
- Action assigned, approaching deadline or overdue.
- Action outcome not achieved or not evidenced.
- Report published.

Support notification preferences, read/unread state, severity, recipient role/company and deep links to the relevant record.

Browser push notifications may be an optional online feature; do not make them a requirement for local offline notifications.

## 18. Reporting and exports

Generate professional reports containing:
- Executive summary.
- Company and reporting-period context.
- Dossier and source-data completeness.
- Key financial figures and indicator tables.
- Period comparisons and trend charts.
- Strengths and weaknesses.
- Risk register and evidence.
- Scenario catalogue and ranked scenario comparison.
- Bond-financing analysis where applicable.
- Action plan and monitoring status.
- Methodology, assumptions, formula versions and limitations.

Export formats:
- PDF for distribution.
- XLSX for data tables and scenario outputs.
- CSV for selected datasets.
- DOCX optional for editable management reports.

Reports must identify whether figures are actuals, estimates, forecasts or scenario outputs. Include generated-at timestamp and report version.

---

# PART IV — UI/UX DESIGN SYSTEM

## 19. Visual identity: minimalist black and white

The interface must feel professional, restrained, precise and suitable for corporate financial analysis. Use a monochrome visual system.

### Color tokens

| Token | Hex | Usage |
|---|---|---|
| Primary black | `#000000` | Main CTA, selected navigation, strong headings |
| Ink | `#171717` | Primary text |
| Secondary text | `#525252` | Descriptions and labels |
| Muted text | `#737373` | Helper text and metadata |
| Border | `#E5E5E5` | Dividers, table borders and input outlines |
| Soft surface | `#F7F7F7` | Secondary cards and table header backgrounds |
| White | `#FFFFFF` | Main page and card background |
| Deep surface | `#111111` | Optional dark panels |
| On-black | `#FFFFFF` | Text/icons on black buttons |

Do not use gradients, neon colors, purple/blue SaaS styling or decorative colorful backgrounds. Use subtle grey elevation only when necessary.

For risk and status, prefer monochrome badges with clear text labels and icons (for example: “Critical”, “At risk”, “On track”, “Not verified”). If semantic colors are later requested, they must be restrained, accessible and never the only way to convey status.

### Typography

- Use Inter or Geist Sans (self-host font files so the UI does not depend on Google Fonts or internet access).
- Strong, clear page titles; modest section headings; highly readable body text.
- Use tabular numerals for financial values.
- Use consistent formatting for currency, percentages, negative values and thousands separators.

### Components and interaction style

- Clean cards with 1px neutral borders.
- Compact, readable data tables with sticky headers where useful.
- Clear primary/secondary button hierarchy.
- Consistent input heights and labels.
- Minimal shadows and rounded corners (subtle, consistent radius).
- No excessive animations; respect reduced-motion preferences.
- Use Lucide icons consistently.
- Always show empty, loading, success, warning, error and permission-denied states.
- Provide keyboard focus indicators and accessible contrast.

### Main application layout

- Desktop-first enterprise shell that remains responsive on tablet and mobile.
- Left navigation sidebar with collapsible groups.
- Top bar with company selector, period selector, global search, offline/online indicator, notifications and user menu.
- Main content area with clear title, short context description and primary action.
- Right-side contextual panel for AI assistant or detail view where appropriate.
- Tables and forms must remain usable at smaller screen sizes.

### Suggested navigation

**Manager sidebar**
- Overview
- Companies
- Dossiers
- Financial Analysis
- Indicators
- Scenarios
- Bond Financing
- Action Plans
- AI Assistant
- Reports
- Notifications
- Users & Access
- Audit Log
- Settings

**Client sidebar**
- My Dashboard
- My Dossiers
- Financial Analysis
- Scenarios
- Bond / Financing (permission controlled)
- Action Plans
- AI Assistant
- Reports
- Notifications
- Company Profile

### Required pages and layouts

1. Login and secure first-run setup.
2. Manager dashboard: pending dossiers, portfolio health overview, key changes, critical alerts, overdue actions, recent runs.
3. Client dashboard: company summary, dossier status, latest approved figures, published scenarios and assigned actions.
4. Company list and company profile.
5. Dossier upload wizard and document preview.
6. Dossier review workspace with completeness checklist, extracted data and approval controls.
7. Extraction review workspace with PDF page reference and field correction.
8. Financial analysis dashboard with KPI cards, trend charts, tables and drill-down.
9. Indicator detail page with formula, inputs, source and period comparison.
10. Scenario library with filters, automatic generation, run history and saved comparisons.
11. Scenario detail page with assumptions, results, charts and action proposals.
12. Bond financing workspace with tranche editor and comparison view.
13. Action plan board and task detail view.
14. AI chat with company context, source references and proposed tool actions.
15. Reports center and export options.
16. Notifications center.
17. User, role, formula, threshold, local model, backup and system settings.
18. Audit log and processing-job monitor.

### Charts

Use Recharts. Charts must remain monochrome: black, charcoal and grey lines/bars; use line styles, markers, labels and patterns for distinction. Include units, legends, tooltips and accessible tabular alternatives. Never rely on color alone.

### Localization

- French as default interface language.
- English and Arabic translations.
- Full right-to-left layout for Arabic, including navigation, tables, forms, charts and assistant messages.
- Configurable locale, currency and fiscal calendar per company.
- Default timezone: `Africa/Casablanca`, configurable in settings.

---

# PART V — TECHNICAL ARCHITECTURE

## 20. Recommended technology stack

### Frontend

- Next.js App Router.
- React and TypeScript.
- Tailwind CSS.
- shadcn/ui components.
- Lucide icons.
- Recharts for analytics.
- TanStack Query for server-state handling where appropriate.
- React Hook Form + Zod for forms and validation.
- PWA service worker for app-shell caching and carefully designed offline queuing.

### Backend

- Python 3 with FastAPI.
- Pydantic for request/response validation.
- SQLAlchemy ORM.
- Alembic database migrations.
- PyMuPDF and pdfplumber for PDF extraction.
- Tesseract OCR for scanned documents when installed.
- pandas and NumPy for data processing.
- Python `Decimal` for currency and financial arithmetic; do not use binary floating point for authoritative money calculations.
- APScheduler plus a persisted job table / local worker process for scheduled and long-running tasks.
- Pytest for backend tests.

### Database and storage

- SQLite for the initial local deployment.
- SQLAlchemy models and Alembic migrations to support a future PostgreSQL migration.
- Enable and test SQLite WAL mode for the single-host deployment where appropriate.
- Keep the SQLite database on the local disk of the API host. All browser clients must access it through FastAPI; never open the SQLite database file directly from client devices.
- Store uploaded documents on local disk in a protected storage directory; store metadata and file hashes in SQLite.
- Store backups separately and test restoration.

**SQLite deployment rule:** SQLite WAL is suitable for a single-host local service with clients accessing the API. Do not place a WAL database on a shared network filesystem or let multiple computers open the same database file directly. If the system grows to sustained high write concurrency or multiple application servers, migrate to PostgreSQL.

### Local AI

- Primary runtime: Ollama local API.
- Alternative runtime: llama.cpp server.
- LLM selection must be configurable and benchmarked on the deployment hardware.
- Local embeddings and local retrieval are required for offline AI search.
- Cloud AI provider adapter may be added as an optional provider, disabled by default.

### Testing and quality

- Pytest for Python services and calculations.
- Playwright for end-to-end role/workflow testing.
- Vitest/React Testing Library for frontend unit/component tests.
- Ruff or equivalent Python lint/format checks.
- ESLint + TypeScript checks for frontend.
- Pre-commit or equivalent quality automation.

## 21. High-level architecture

**Request and processing flow**

1. The browser/PWA (Next.js + TypeScript) sends authenticated requests over the private local network.
2. FastAPI verifies identity, permissions and company scope, then orchestrates the requested workflow.
3. The API accesses SQLite on the local host, document storage, the document extraction pipeline and the local AI adapter.
4. The extraction pipeline normalizes and validates financial facts, with links back to source documents.
5. The Python domain engines run the financial, scenario, bond, decision and monitoring logic.
6. The application returns dashboards, reports, notifications and audit events to authorized users.

### Separation of responsibilities

- **AI Engine:** language understanding, question generation, explanations, structured scenario hypotheses and draft recommendations.
- **Financial Engine:** authoritative calculations and formula execution.
- **Scenario Engine:** scenario construction, validation, expansion, calculation orchestration, ranking and deduplication.
- **Decision Engine:** threshold evaluation, risk scoring and action proposal logic.
- **Monitoring Engine:** periodic checks, task evidence evaluation, reminders and outcome measurement.
- **Workflow Engine:** dossier states, approvals and role-based transitions.

## 22. Offline-first and deployment modes

### Mode A — Single computer

The frontend, backend, database, document store and local model run on one computer. Users access the app through localhost. This is the simplest fully offline configuration.

### Mode B — Private company LAN

Install Next.js, FastAPI, SQLite and the local AI runtime on one dedicated local server. Authorized users on the same private LAN access the application through a browser. Documents and database stay on the server. The server must remain running for other users to access the application.

### Mode C — Optional connected mode

When enabled by an administrator:
- Use a cloud AI provider for selected tasks.
- Retrieve approved external market or reference data.
- Send optional browser push notifications.
- Download software/model updates.

Before sending confidential data outside the local network, require explicit approval and show what will be sent. Provide a strict local-only setting that blocks outbound AI/API calls.

### Offline behaviour

Must work offline when the local server is reachable:
- Login and core application usage.
- Upload and inspect local documents.
- Extraction, calculations, scenarios and report generation.
- Local AI assistant, if the model is installed and the host has sufficient resources.
- In-app notifications and scheduled jobs.

If a browser temporarily loses connection to the local server:
- Clearly show “Disconnected from local server”.
- Do not pretend that live data is current.
- Cache only safe, permission-scoped, non-sensitive views according to policy.
- Queue simple user actions only when conflict-safe; show pending/syncing state.
- Require server confirmation before declaring an upload, approval or financial operation complete.

A PWA cache does not make the server, database or LLM available when the local host is powered off. Explain this in the UI/help documentation.

## 23. Suggested project structure

```text
financial-intelligence-platform/
  frontend/   Next.js routes, components, layouts, feature modules, hooks and tests
  backend/    FastAPI app, API, auth, models, schemas, repositories and services
              engines/{financial, scenario, decision, monitoring, bond, ai}
              document_processing, jobs, reports, notifications, audit
              migrations, tests and protected local storage
  scripts/    setup, backup, restore and maintenance scripts
  docs/       architecture, API, installation and user documentation
  local-models/  optional model directory; never commit large model weights
  .env.example, README.md, docker-compose.yml (optional local deployment)
```

## 24. Core data model

Design normalized tables and foreign keys. At minimum include:

- `users`, `roles`, `permissions`, `user_role_assignments`, `sessions`.
- `groups`, `companies`, `company_memberships`, `business_units`.
- `dossiers`, `dossier_versions`, `documents`, `document_versions`, `document_reviews`, `review_checklist_items`.
- `extraction_runs`, `extracted_values`, `financial_facts`, `data_quality_issues`.
- `reporting_periods`, `indicator_definitions`, `formula_versions`, `indicator_results`.
- `analysis_runs`, `analysis_findings`, `risk_register_items`.
- `scenario_templates`, `scenario_runs`, `scenarios`, `scenario_assumptions`, `scenario_results`, `scenario_comparisons`.
- `bond_studies`, `bond_tranches`, `bond_assumptions`, `bond_scenario_results`.
- `action_plans`, `tasks`, `task_evidence`, `task_status_history`, `task_comments`.
- `ai_conversations`, `ai_messages`, `ai_tool_calls`, `ai_retrieval_sources`, `ai_model_configs`.
- `notifications`, `audit_events`, `background_jobs`, `system_settings`, `backup_records`.

Important model rules:
- Use UUIDs or another non-guessable public identifier.
- Add `company_id` and authorization-aware indexes to tenant-owned records.
- Store immutable source-document hashes.
- Store created/updated timestamps in UTC and render in the configured timezone.
- Use soft-delete or archive state for business records where audit history must remain.
- Version formulas, assumptions, reports and scenario runs.

## 25. API design

Use versioned REST endpoints under `/api/v1`. Use SSE or WebSocket for job progress where useful. Example resource groups:

- `/auth/*`
- `/users/*` and `/roles/*`
- `/groups/*` and `/companies/*`
- `/dossiers/*`, `/documents/*`, `/reviews/*`
- `/extraction-runs/*` and `/financial-facts/*`
- `/indicators/*`, `/formulas/*`, `/analysis-runs/*`
- `/scenarios/*`, `/scenario-runs/*`, `/scenario-comparisons/*`
- `/bond-studies/*`, `/tranches/*`
- `/action-plans/*`, `/tasks/*`, `/task-evidence/*`
- `/assistant/conversations/*`, `/assistant/messages/*`
- `/notifications/*`, `/reports/*`, `/audit/*`, `/jobs/*`, `/system/*`

Every endpoint must validate the user, role, company access and state transition on the server. Document the API with FastAPI's OpenAPI output.

---

# PART VI — SECURITY, RELIABILITY AND GOVERNANCE

## 26. Security and privacy requirements

- Secure password hashing with Argon2id or an equivalently appropriate password hashing implementation.
- HttpOnly, Secure (in HTTPS deployments), SameSite cookies for sessions; implement CSRF protection where applicable.
- Rate limit login and sensitive endpoints.
- Enforce server-side RBAC and company-level authorization on every query.
- Validate uploaded files by extension, MIME type, size and content signature; store outside public web directories.
- Sanitize filenames and never trust document text or metadata.
- Apply Content Security Policy and secure HTTP headers.
- Keep secrets in environment/config files excluded from source control.
- Encrypt backups and sensitive local storage where appropriate for the deployment threat model.
- Maintain audit logs for logins, approvals, financial edits, formula changes, exports, model/provider changes and permission changes.
- Keep audit logs append-only to ordinary application users.
- Provide session expiration, logout and optional MFA.
- Avoid external telemetry by default in local-only mode.

## 27. Data governance and auditability

- Every source document must have a file hash and version.
- Every extracted financial fact must have provenance.
- Every calculation must record formula version and input IDs.
- Every scenario must record assumptions and engine version.
- Every AI-generated proposal must be labeled as AI-generated and linked to its evidence/context.
- Every human approval or override must record user, time, reason and before/after values.
- Every report must be reproducible from its stored source data and versioned logic.
- Support retention, export and deletion policies configured by the organization.

## 28. Reliability and backup

- Automatic local backups on a configurable schedule.
- Manual backup and restore from the manager/system settings.
- Verify backup integrity and document restore steps.
- Include database, document storage and configuration in a consistent backup plan.
- Do not back up large model weights by default; document how to reinstall or reattach them.
- Persist processing jobs and resume or safely retry after restart.
- Use idempotency keys for upload, diagnosis and scenario-run operations where duplication is possible.

## 29. Performance and scale

- Paginate large tables.
- Run document extraction, OCR, scenario generation and report generation as background jobs.
- Provide progress and cancellation where safe.
- Avoid loading entire company histories into browser state.
- Index common database filters and joins.
- Use local caching carefully; financial and permission-sensitive data must be invalidated when access changes.
- Benchmark the chosen local LLM and OCR pipeline on actual deployment hardware before setting response-time promises.
- Keep a migration path to PostgreSQL and a separate worker service if usage grows.

---

# PART VII — ACCEPTANCE CRITERIA AND TESTING

## 30. Functional acceptance tests

The application is not complete until the following end-to-end behaviours work:

1. A first-run administrator can securely create the initial account.
2. A client user can log in and cannot access another company's records by changing URL or API identifiers.
3. A client can upload multiple PDF files and see upload progress and file history.
4. A client can submit a dossier and the manager receives an in-app notification.
5. A manager can review, comment, request correction, reject or approve a dossier.
6. The client sees the correct dossier status and manager feedback.
7. Diagnosis starts only after the configured approval rule is satisfied.
8. PDF text extraction works on text-based PDFs; OCR fallback is clearly reported for scanned pages.
9. Extracted values show source page, source document, extraction method and confidence.
10. A reviewer can correct an extracted value without losing the original extraction history.
11. Missing values remain missing and do not become fabricated zeros or guessed values.
12. The financial engine calculates only indicators whose required inputs and approved formulas are available.
13. Every indicator result links to its formula version and inputs.
14. The platform compares periods and presents numeric variances.
15. The local AI assistant can answer a question using only the selected company's authorized context.
16. The assistant asks a clarifying question when important inputs are missing.
17. The assistant does not invent a figure and shows source references for financial facts.
18. The Scenario Engine produces multiple diverse scenarios without the user manually defining each one.
19. At least one combined-variable scenario can be generated and calculated.
20. Duplicate scenarios are detected or grouped.
21. Each scenario shows assumptions, source, confidence, calculated impact and comparison with baseline.
22. A scenario can be reviewed, approved, rejected or converted into an action plan.
23. The bond module supports automatic draft tranche suggestions and manual tranche editing.
24. Bond calculations identify missing assumptions and do not invent market rates or fees.
25. A task can be linked to an indicator target and assigned an owner and deadline.
26. The monitoring engine distinguishes achieved, partially achieved, not achieved and not evidenced.
27. An overdue or unsuccessful action can trigger a reminder and a revised AI proposal.
28. Manager and client dashboards show only their authorized data.
29. Reports can be exported and identify actuals, assumptions, forecasts and scenario outputs.
30. Audit history records approvals, formula edits, financial overrides and sensitive operations.
31. The core system remains operational with outbound internet access disabled, after local models and dependencies have been installed.
32. Restarting the local server does not lose saved dossiers, jobs, audit history or scenarios.
33. Backup and restore tests successfully recover both the SQLite database and uploaded documents.
34. The UI is usable in French, English and Arabic RTL.
35. The interface follows the specified black/white/grey design and remains responsive.

## 31. Testing strategy

### Unit tests

- Financial formulas and rounding.
- Unit/currency normalization.
- Scenario parameter validation and combination rules.
- Severity, materiality and deduplication logic.
- Bond tranche reconciliation and debt-service calculations.
- Task outcome verification.
- Permission policy functions.

### Integration tests

- Database migrations.
- Document upload and file storage.
- PDF extraction and OCR fallback.
- Full diagnosis pipeline.
- Local LLM adapter and timeout/failure fallback.
- Persistent background jobs.
- Report export.

### End-to-end tests

- Client upload → manager review → approval → diagnosis → report publication.
- AI assistant question → source retrieval → numeric tool call → cited response.
- Autonomous scenario generation → scenario run → manager approval → action plan.
- Task overdue → monitoring → notification → follow-up recommendation.
- Cross-company access denial.
- Offline/local-only operation with internet disabled.

### Test data

Create synthetic demo companies and synthetic financial documents clearly labeled **DEMO DATA**. Never insert fake demo values into production records or imply synthetic data comes from OCP.

---

# PART VIII — DELIVERY PLAN

## 32. Recommended implementation sequence

Build working vertical slices rather than generating hundreds of disconnected screens.

### Phase 1 — Foundation

- Repository and environment setup.
- Next.js shell and monochrome design system.
- FastAPI app, SQLite, SQLAlchemy and Alembic.
- First-run administrator, login, RBAC and company isolation.
- Company/group management.

### Phase 2 — Dossiers and validation

- Client workspace.
- PDF upload and local storage.
- Dossier state machine.
- Manager review queue and validation checklist.
- Notifications and audit events.

### Phase 3 — Extraction and financial engine

- PDF text extraction and OCR fallback.
- Provenance-aware extracted values.
- Human review of low-confidence fields.
- Formula catalog and financial fact repository.
- Indicator calculations and period comparisons.

### Phase 4 — Financial diagnosis and reports

- Risk register and anomaly detection.
- Charts and financial dashboard.
- Report generation and export.

### Phase 5 — Local AI assistant

- Ollama/llama.cpp adapter.
- Local embeddings and company-scoped RAG.
- Chat UI and approved backend tools.
- Source citations and clarification questions.

### Phase 6 — Scenario Engine

- Scenario taxonomy and assumption catalog.
- Structured LLM scenario proposals.
- Rule-based combination, validation and deduplication.
- Deterministic calculations, ranking and comparison dashboard.
- Autonomous triggers and scenario history.

### Phase 7 — Bond module and action monitoring

- Bond studies, tranche editor and financing scenarios.
- Action plans, tasks, evidence and outcomes.
- Monitoring schedule, reminders and effectiveness reviews.

### Phase 8 — Offline hardening and release

- PWA shell and offline states.
- Local-only network enforcement.
- Backup/restore and recovery tests.
- Security and performance tests.
- French/English/Arabic RTL quality review.
- Installation guide for Windows and Linux local deployment.

---

# PART IX — INSTRUCTIONS TO THE AI SOFTWARE BUILDER

## 33. Master build instructions

**You are the senior product engineer, software architect and full-stack developer responsible for implementing this product. Treat this document as the authoritative product specification.**

1. Build a real, functioning full-stack application, not a static Figma-style mockup.
2. Use Next.js App Router + TypeScript + Tailwind CSS for the frontend.
3. Use Python + FastAPI for the backend.
4. Use SQLite on the local API host as the initial database, with SQLAlchemy and Alembic migrations.
5. Integrate a local LLM runtime through a provider abstraction. Prefer Ollama initially and support llama.cpp as an alternative.
6. Keep the core product usable without internet once dependencies and model files are installed.
7. Use the monochrome design system defined in this document. Do not introduce colorful SaaS gradients or unrelated visual themes.
8. Implement security and company-level data isolation from the beginning. Never rely on frontend-only permission checks.
9. Use a deterministic Python financial engine. The LLM must not invent, estimate or directly calculate authoritative financial figures.
10. Implement the Scenario Engine as a major domain service capable of autonomous, varied, combined and deduplicated scenario generation.
11. Implement action tracking and monitoring so the system can determine whether actions were achieved, partially achieved, not achieved or not evidenced.
12. Make all AI-generated assumptions, scenarios and recommendations traceable and reviewable.
13. Do not invent finance formulas, internal OCP rules, bond-market values or source information. Make uncertain definitions configurable and request approval.
14. Include realistic empty states, loading states, errors, progress states, sample demo data and full workflow navigation.
15. Use database migrations, typed schemas, validation, tests and documentation.
16. Do not create dead buttons. Every visible action must work or be clearly marked as not yet available.
17. Do not leave core features as TODOs while claiming the app is complete.
18. Build in phases, but deliver a working end-to-end vertical slice early: login → client upload → manager approval → extraction → financial result → AI explanation → scenario → action plan.
19. If something is ambiguous, choose a safe configurable default, document the assumption and avoid inventing business rules.
20. Before finishing, run backend tests, frontend type checks/lint, end-to-end tests and a local-only smoke test with internet access disabled.

## 34. Required project deliverables

- Complete frontend source code.
- Complete backend source code.
- Database schema and migrations.
- `.env.example` with safe placeholders only.
- Local setup and installation documentation.
- Windows and Linux run instructions.
- Instructions to install, select and run a local LLM model.
- Instructions for strict local-only mode and optional cloud mode.
- Synthetic demo data clearly marked as such.
- Automated tests and test instructions.
- Backup and restore scripts/instructions.
- API documentation.
- A list of any intentionally deferred features and their reasons.
- No secrets, real confidential financial data or large model weights committed to source control.

## 35. Definition of done

The project is done only when an authorized client and manager can complete the full dossier workflow, obtain traceable numeric financial analysis, interact with the local AI assistant, generate and calculate many diverse scenarios, review bond tranche simulations, manage action plans, track outcomes over time, export reports and use the core system without internet access after setup.

---

# APPENDIX A — EXAMPLE SCENARIO OBJECT

This is an illustrative structure, not real company data. The backend must validate it before use.

```json
{
  "name": "Revenue pressure with rising operating costs",
  "family": "combined_financial_and_operational",
  "horizon": "next_fiscal_year",
  "status": "draft",
  "rationale": "A scenario to test the combined effect of weaker revenue and cost inflation.",
  "trigger_evidence": ["finding_id_123", "indicator_result_id_456"],
  "assumptions": [
    {
      "driver": "revenue",
      "baseline": "approved_baseline_reference",
      "change_percent": -10,
      "source_type": "ai_proposal",
      "approval_status": "pending_review"
    },
    {
      "driver": "operating_costs",
      "baseline": "approved_baseline_reference",
      "change_percent": 5,
      "source_type": "configurable_stress_range",
      "approval_status": "pending_review"
    }
  ],
  "calculation": {
    "engine": "python_financial_engine",
    "formula_version_ids": [],
    "status": "not_run"
  },
  "limitations": ["Illustrative scenario; confirm assumptions before publication."]
}
```

# APPENDIX B — IMPLEMENTATION NOTES

- Do not send financial documents to an external AI service in local-only mode.
- Do not let an LLM issue arbitrary SQL, shell commands or unrestricted file access.
- Do not treat “no data found” as zero.
- Do not treat “no evidence” as proof that a task was not completed.
- Do not treat a scenario as a forecast; label it as a conditional simulation.
- Do not present an automatically generated tranche as an approved issuance structure.
- Do not claim the application is offline if any core page, calculation or assistant request silently depends on a cloud API.
- SQLite WAL improves local concurrency but does not make a shared network database file safe. Keep the database on one host and expose it through the API.
- If the deployment needs multiple write-heavy application servers, plan a tested PostgreSQL migration.

# APPENDIX C — TECHNICAL REFERENCES

- Next.js App Router: https://nextjs.org/docs/app
- Next.js installation: https://nextjs.org/docs/app/getting-started/installation
- Next.js self-hosting: https://nextjs.org/docs/app/guides/self-hosting
- Next.js PWA guide: https://nextjs.org/docs/app/guides/progressive-web-apps
- Ollama API introduction: https://github.com/ollama/ollama/blob/main/docs/api/introduction.mdx
- llama.cpp HTTP server: https://github.com/ggml-org/llama.cpp/tree/master/tools/server
- SQLite Write-Ahead Logging: https://www.sqlite.org/wal.html

---

**End of specification.**
