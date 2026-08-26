# ADR-001: Platform JiraConnector vs. Jira MCP for Agent Jira Access

* **Status:** Accepted
* **Date:** 2026-08-14
* **Deciders:** Quality Engineering Lead & Agentic Platform Architecture Team
* **Target Issue Baseline:** `APP-3` (`Admin Room Management - Create Hotel Room`)

---

## 1. Context & Problem Statement

The **Agentic QE Platform** requires agents (such as `JiraExtractorAgent` and `TestCaseGenerationAgent`) to access application requirements and post execution evidence to Atlassian Product Jira (`APP`).

We needed to evaluate whether agents should:
- **Option A:** Access Product Jira through our deterministic, custom `JiraConnector` & `JiraRequirementMapper`.
- **Option B:** Access Product Jira directly via an external Model Context Protocol (MCP) server tool interface (`call_tool("jira_get_issue")`).

---

## 2. Empirical Comparison Matrix

Both options were evaluated against live Product Jira story `APP-3` across six core architectural dimensions:

| Dimension | Option A: Platform `JiraConnector` | Option B: Direct Jira MCP Server | Winner |
| :--- | :--- | :--- | :---: |
| **Capability** | Complete retrieval of Summary, Description, 6 AC items, Priority, and Labels | Complete retrieval of raw JSON / text payload | **TIED** |
| **Data Quality & Schema** | Clean ADF parsing into strongly typed `JiraRequirementPayload` | Raw ADF / string returned; requires extra LLM parsing step | **Option A** |
| **Agent Usability** | Instant, zero-LLM-token overhead for requirement ingestion | Requires LLM tool-calling loop (adds 1-2 prompt turns) | **Option A** |
| **Reliability & Errors** | Explicit `PlatformError` classification (`CONNECTOR`, `VALIDATION`) with `retryable` flags | Tool error wrapped in JSON-RPC string; requires LLM error parsing | **Option A** |
| **Performance & Latency** | ⚡ Direct HTTPS REST call (~529 ms) | 🐢 Protocol JSON-RPC + LLM tool choice overhead (~700-1500 ms) | **Option A** |
| **Platform Coupling** | Zero external runtime dependency; decoupled via `BaseArtifact` | Hard runtime dependency on external MCP server process | **Option A** |

---

## 3. Decision

**We ACCEPT Option A (`JiraConnector`) for core platform requirement ingestion and evidence write-back.**

### Decision Rule:
> **"Keep the deterministic `JiraConnector` for core platform pipeline operations, while selectively allowing MCP for ad-hoc, agent-driven exploratory context discovery."**

---

## 4. Rationale

1. **Determinism & Type Safety:** `JiraConnector` + `JiraRequirementMapper` converts Jira ADF trees into strongly typed `JiraRequirementArtifact` with 100% compile-time type safety. MCP tool responses require runtime schema validation and extra LLM parsing.
2. **Performance & Token Overhead:** Direct REST calls execute in ~500ms with zero token cost. MCP tool calling requires an LLM tool selection turn, increasing execution latency and API token cost.
3. **Error Isolation:** `PlatformError` cleanly distinguishes non-retryable 401/404 errors from retryable 5xx/network timeouts. MCP tool errors surface as unstructured text strings.
4. **Platform Lineage:** The `JiraConnector` output seamlessly populates `metadata.artifactId` and `parentArtifactId`, guaranteeing complete traceability across the artifact pipeline (`JiraRequirementArtifact` $\rightarrow$ `RequirementAnalysisArtifact` $\rightarrow$ `TestPlanArtifact`).

---

## 5. Consequences

- **Platform Stability:** Core platform ingestion pipeline remains fast, stable, and completely independent of third-party MCP server availability.
- **Zero Architectural Migration Required:** Current implementation (`SCRUM-35` through `SCRUM-41`) remains 100% intact with zero refactoring.
- **Future Flexibility:** If an agent during test generation needs to perform open-ended exploration (e.g. searching across linked Jira stories), it can call Jira MCP as an ad-hoc tool without breaking our primary artifact contracts.
