# Agentic QE Platform: Governed, Evidence-Driven Quality Engineering Platform

![Playwright](https://img.shields.io/badge/Playwright-1.x-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue)
![Architecture](https://img.shields.io/badge/Architecture-Contract--Driven%20Pipeline-purple)
![Governance](https://img.shields.io/badge/Governance-Human--in--the--Loop-green)
![Orchestrator](https://img.shields.io/badge/Orchestrator-7--Stage%20Lifecycle-orange)
![Tests](https://img.shields.io/badge/Tests-100%2B%20Passing-brightgreen)

An enterprise-grade, contract-driven **Agentic Quality Engineering (QE) Platform** built with **Playwright, TypeScript, and AI Agents**. The platform transforms raw software requirements (Jira) into validated, human-authorized, executable Playwright automation proposals, while maintaining full lineage traceability and zero autonomous code mutation boundaries.

---

## 🏛️ Core Governing Architecture

The platform cleanly enforces a **5-tier separation of concerns**:

> **Agents** $\rightarrow$ Reason about domain problems.  
> **Tools** $\rightarrow$ Perform controlled actions.  
> **Artifacts** $\rightarrow$ Record durable facts and decisions.  
> **Governance** $\rightarrow$ Control what is allowed to proceed.  
> **Orchestrator** $\rightarrow$ Coordinates when and in what order things happen.

```text
┌─────────────────────────────────────────────────────────────┐
│ ORCHESTRATOR (QEPlatformOrchestrator)                        │
│ Controls stage transitions, state persistence & workflow    │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ AGENTS (Jira, Analysis, Planner, Generator, Healer)         │
│ Domain reasoning over input contracts                       │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ TOOLS / CAPABILITIES (Jira MCP, Playwright MCP, Inspector)  │
│ Live browser interaction, DOM snapshotting, code runner     │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ ARTIFACTS (ART-001 through ART-007)                         │
│ Immutable evidence chain with sha256 checksums & lineage    │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ GOVERNANCE (ApprovalGateManager)                            │
│ Mandatory human QA authorization before code generation     │
└─────────────────────────────────────────────────────────────┘
```

---

## 🔄 The 7-Stage Artifact Pipeline (`ART-001` to `ART-007`)

```text
                         Target Product Issue (APP-3)
                                      │
                                      ▼
                           QEPlatformOrchestrator
                       (Deterministic Workflow Engine)
                                      │
    ┌─────────────────────────────────┼─────────────────────────────────┐
    │                                 │                                 │
    ▼                                 ▼                                 ▼
Stage 1: Ingestion              Stage 2: Analysis                 Stage 3: Planning
JiraExtractorAgent              RequirementAnalysisAgent          PlannerAgent + PlaywrightMCP
    │                                 │                                 │
    ▼                                 ▼                                 ▼
ART-001 JiraRequirement         ART-002 RequirementAnalysis       ART-003 TestPlan
    │                                 │                                 │
    └─────────────────────────────────┼─────────────────────────────────┘
                                      │
                                      ▼
                            Stage 4: Governance Gate
                              ApprovalGateManager
                            (PAUSE / HUMAN QA REVIEW)
                                      │
                              ┌───────┴───────┐
                              ▼               ▼
                          APPROVED        REJECTED
                              │               │
                              ▼               ▼
                           Stage 5           STOP
                       TestGeneratorAgent
                              │
                              ▼
                   ART-005 CodeGeneration
                              │
                              ▼
                           Stage 6
                      TestExecutionAgent
                              │
                              ▼
                     ART-006 Execution
                              │
                         ┌────┴────┐
                         ▼         ▼
                       PASSED    FAILED
                         │         │
                        STOP       ▼
                                Stage 7
                              HealerAgent
                                   │
                                   ▼
                    ART-007 FailureDiagnosis
```

### Stage Responsibilities & Artifact Lineage

| Stage | Responsibility | Component | Output Artifact |
| :--- | :--- | :--- | :--- |
| **Stage 1: Ingestion** | Extract software requirement specifications from Jira | `JiraExtractorAgent` | **`ART-001` JiraRequirementArtifact** |
| **Stage 2: Analysis** | Deconstruct business logic into QE dimensions | `RequirementAnalysisAgent` | **`ART-002` RequirementAnalysisArtifact** |
| **Stage 3: Planning** | Explore live application DOM & capture evidence | `PlannerAgent` + `PlaywrightMCPTool` | **`ART-003` TestPlanArtifact** |
| **Stage 4: Governance** | Human QA review & scenario authorization gate | `ApprovalGateManager` | **`ART-004` ApprovalArtifact** |
| **Stage 5: Generation** | Framework-aware Playwright test code proposals | `TestGeneratorAgent` + `FrameworkInspectorTool` | **`ART-005` CodeGenerationArtifact** |
| **Stage 6: Execution** | Deterministic test execution in isolated workspace | `TestExecutionAgent` + `PlaywrightRunnerTool` | **`ART-006` ExecutionArtifact** |
| **Stage 7: Diagnosis** | AI root cause failure analysis & remediation proposal | `HealerAgent` | **`ART-007` FailureDiagnosisArtifact** |

---

## 🛡️ Key Platform Safety & Architectural Invariants

### 1. Mandatory Human QA Governance Boundary
Downstream code generation is **strictly forbidden** without an explicit `ApprovalArtifact` (ART-004). Scenarios classified as `ASSUMPTION_REQUIRES_REVIEW` or `REJECTED_UNSUPPORTED` cannot be authorized without evidence upgrade. Rejection halts pipeline execution cleanly.

### 2. Isolated Execution Workspace (`.runs/<runId>/execution/`)
Proposed Playwright tests are materialized and executed inside an isolated workspace directory (`.runs/<runId>/execution/`). The primary developer repository working tree remains **100% untouched** during test execution.

### 3. Source-Code Audit Checksum (`sourceCodeHash`)
A Sha256 checksum is computed over all materialized test files during execution and stored in `ExecutionArtifact` (ART-006) for complete source provenance and auditability.

### 4. Zero Autonomous Code Mutation Boundary
Both `TestExecutionAgent` (Stage 6) and `HealerAgent` (Stage 7) operate under zero code-mutation authority. They do not rewrite locators or edit test code directly during execution. `HealerAgent` outputs structured failure diagnosis and remediation proposals as an immutable artifact (`ART-007`).

### 5. Persistent `RunStateStore` & True Process Pause/Resume
Pipeline lifecycle state (`PipelineRunState`) is persisted to disk at `.runs/<runId>/state.json`. The orchestrator can pause execution after Stage 3 (`AWAITING_HUMAN_APPROVAL`), terminate the process, and later reload state in a new orchestrator instance to resume pipeline execution.

### 6. Deterministic State Machine & Idempotent Submissions
A deterministic state transition matrix (`validateStateTransition`) enforces legal lifecycle state jumps and rejects illegal status transitions. Human approval submissions are idempotent; duplicate calls on active or completed runs are rejected cleanly.

---

## 📁 Repository Structure

```text
ts-pw-e2e-agentic-platform/
├── config/
│   └── agents/                     # Declarative YAML policies for agents
│       ├── jira_extractor.yaml
│       ├── requirement_analysis.yaml
│       ├── planner.yaml
│       ├── test_generator.yaml
│       ├── test_execution.yaml
│       └── healer.yaml
├── src/
│   ├── pages/                      # Page Object Model classes
│   ├── qe-platform/                # Core Agentic QE Platform
│   │   ├── agents/                 # AI Agents (BaseAgent implementations)
│   │   │   ├── JiraExtractorAgent.ts
│   │   │   ├── RequirementAnalysisAgent.ts
│   │   │   ├── PlannerAgent.ts
│   │   │   ├── TestGeneratorAgent.ts
│   │   │   ├── TestExecutionAgent.ts
│   │   │   └── HealerAgent.ts
│   │   ├── artifacts/              # Strongly typed Artifact Schemas & File Store
│   │   │   ├── BaseArtifact.ts
│   │   │   ├── FileArtifactStore.ts
│   │   │   └── schemas/            # ART-001 through ART-007
│   │   ├── governance/             # ApprovalGateManager (Stage 4)
│   │   ├── connectors/             # Jira REST Connector & Mappers
│   │   ├── tools/                  # PlaywrightMCPTool, BrowserSession, RunnerTool
│   │   ├── workspace/              # CodeProposalMaterializer (Isolated workspace)
│   │   ├── orchestrator/           # QEPlatformOrchestrator, RunState, RunStateStore
│   │   └── runtime/                # AgentRuntime & ToolCallingEngine
├── tests/
│   └── qe-platform/                # Unit & Integration Test Suites (100+ tests)
│       ├── agents/                 # Unit tests for each agent
│       ├── artifacts/              # Artifact schema tests
│       ├── governance/             # Governance gate tests
│       ├── integration/            # 2, 3, 4, 5, 6, and 7-node pipeline chain integration tests
│       └── orchestrator/           # Orchestrator pause, resume & state machine tests
```

---

## 📚 Platform Documentation

- 📄 **[Platform Architecture Specification](docs/qe-platform/platform-architecture.md)** — Comprehensive 5-tier architecture & 7-stage lineage.
- ⚙️ **[Orchestration & State Management Specification](docs/qe-platform/orchestration-and-state.md)** — State machine, atomic persistence, mutex locking & pause/resume.
- 🛡️ **[Governance Gate & Artifact Contract Specification](docs/qe-platform/governance-and-artifacts.md)** — Human authorization gate, empty test plan guard & `ART-001..007` contract lineage.
- 📐 **[ADR-001: Jira Connector vs MCP Tool Integration](docs/qe-platform/decisions/ADR-001-Jira-Connector-vs-MCP.md)** — Architectural decision record for requirement ingestion.
- 📖 **[Playwright Framework Handbook](docs/framework-architecture.md)** — Deep dive into the underlying Playwright framework.

---

## 🚀 Getting Started

### Prerequisites
- Node.js 18+ installed
- Chromium installed (`npx playwright install chromium`)

### Installation & Setup
```bash
# Clone the repository
git clone https://github.com/rajeshyemul/agentic-qe-platform.git
cd agentic-qe-platform

# Install dependencies
npm install
```

### Verification & Testing
```bash
# 1. Run TypeScript static type checking
npm run type-check

# 2. Run full Agentic QE Platform test suite (100+ unit and integration tests)
npx playwright test tests/qe-platform
```

---

## 📄 License
This project is licensed under the MIT License.
