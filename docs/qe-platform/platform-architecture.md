# Agentic QE Platform Architecture Specification (v0.1.0)

## 🏛️ Executive Summary

The **Agentic Quality Engineering (QE) Platform** transforms software requirements (Jira) into validated, human-authorized, executable Playwright automation proposals and evidence-backed failure diagnoses. 

The platform strictly enforces a **5-tier separation of concerns**:

> **Agents** $\rightarrow$ Reason about domain problems.  
> **Tools** $\rightarrow$ Perform controlled actions.  
> **Artifacts** $\rightarrow$ Record durable facts and decisions.  
> **Governance** $\rightarrow$ Control what is allowed to proceed.  
> **Orchestrator** $\rightarrow$ Coordinates when and in what order things happen.

---

## 🔄 7-Stage Artifact Pipeline (`ART-001` to `ART-007`)

```text
                               Target Issue (APP-3)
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

### Stage Summary Table

| Stage | Responsibility | Primary Component | Output Artifact Contract |
| :--- | :--- | :--- | :--- |
| **Stage 1** | Ingest raw Jira requirement specification | `JiraExtractorAgent` + `JiraConnector` | `ART-001 JiraRequirementArtifact` |
| **Stage 2** | Deconstruct business logic & QE dimensions | `RequirementAnalysisAgent` | `ART-002 RequirementAnalysisArtifact` |
| **Stage 3** | Explore DOM via live Playwright MCP session | `PlannerAgent` + `PlaywrightMCPTool` | `ART-003 TestPlanArtifact` |
| **Stage 4** | Human QA review & authorization gate | `ApprovalGateManager` | `ART-004 ApprovalArtifact` |
| **Stage 5** | Generate framework-aware Playwright test code | `TestGeneratorAgent` + `FrameworkInspectorTool` | `ART-005 CodeGenerationArtifact` |
| **Stage 6** | Execute Playwright tests in isolated workspace | `TestExecutionAgent` + `PlaywrightRunnerTool` | `ART-006 ExecutionArtifact` |
| **Stage 7** | Diagnose test failure root cause & remediation | `HealerAgent` | `ART-007 FailureDiagnosisArtifact` |

---

## 🛡️ Core Platform Safety Invariants

1. **Governance Gate Boundary**: No code generation without explicit `ApprovalArtifact` (`ART-004`).
2. **Empty Test Plan Guard**: `ApprovalGateManager` forbids approving test plans containing 0 scenarios (`EMPTY_TEST_PLAN_APPROVAL_FORBIDDEN`).
3. **Evidence Integrity**: Browser action failures (`click`, `fill`, `goto`) report true failure status without synthetic success fallbacks (`isFallback: true`).
4. **Isolated Execution Workspace**: Code proposals materialized and executed under `.runs/<runId>/execution/`. Working tree remains 100% untouched.
5. **Source-Code Checksum**: Sha256 `sourceCodeHash` recorded in `ART-006` for source auditability.
6. **Zero Code Mutation Boundary**: `TestExecutionAgent` and `HealerAgent` operate with zero autonomous code mutation authority.
7. **Atomic Disk Writes**: `FileRunStateStore` and `FileArtifactStore` write to `.tmp` files then rename atomically.
8. **Path Traversal Sanitization**: All `runId` and `artifactId` operations reject path traversal strings (`..`, `/`, `\`).
9. **In-Process Concurrency Locks**: Mutex locking in `FileRunStateStore` serializes concurrent reads/writes per `runId`.
10. **Direct Code AST/Regex Scenario Authorization**: `AgentRuntime` parses generated TypeScript code content directly using `\bSC-[A-Z0-9]+-[0-9]+-[0-9]+\b` to enforce `generated ⊆ approved`.

