# Governance Gate & Artifact Contract Specification

## 🛡️ `ApprovalGateManager` Governance Gate

The `ApprovalGateManager` implements Stage 4 of the pipeline. It evaluates human QA review decisions against a `TestPlanArtifact` (`ART-003`) before downstream code generation is authorized.

---

## 🔒 Governance Invariants & Validation Rules

1. **Mandatory Reviewer Identity**: Requires a non-empty `reviewer` string.
2. **Cross-Run Protection**: Asserts `context.runId === testPlanArtifact.metadata.runId`. Throws `CROSS_RUN_APPROVAL_FORBIDDEN` if cross-run authorization is attempted.
3. **Classification Eligibility**: Only scenarios classified as `VERIFIED` can be approved. Scenarios classified as `ASSUMPTION_REQUIRES_REVIEW` or `REJECTED_UNSUPPORTED` are ineligible for automation approval.
4. **Empty Test Plan Guard**: If `testPlanArtifact.payload.scenarios` contains 0 scenarios, approving the test plan is forbidden (`EMPTY_TEST_PLAN_APPROVAL_FORBIDDEN`). Only `REJECTED` is permitted for empty test plans.
5. **Decision Consistency Rules**:
   - `APPROVED`: Requires all `VERIFIED` scenarios to be included in `approvedScenarioIds`.
   - `PARTIALLY_APPROVED`: Requires `approvedScenarioIds.length > 0` and `excludedScenarioIds.length > 0`.
   - `REJECTED`: Requires `approvedScenarioIds.length === 0`.

---

## 📜 Complete Artifact Contract Lineage (`ART-001` to `ART-007`)

All artifacts extend `BaseArtifact<T>` and implement standard metadata fields:
- `artifactId`: Unique artifact identifier (e.g., `ART-jira-requirement-APP-3-123456`)
- `artifactType`: Strongly typed enum identifier
- `runId`: Shared execution run context ID
- `parentArtifactId`: Pointer to immediate predecessor artifact
- `createdBy`: Agent or component identity
- `createdAt`: ISO 8601 timestamp

```text
ART-001 JiraRequirementArtifact (Ingestion)
  │
  ▼
ART-002 RequirementAnalysisArtifact (Analysis) [parent: ART-001]
  │
  ▼
ART-003 TestPlanArtifact (Planning & Evidence) [parent: ART-002]
  │
  ▼
ART-004 ApprovalArtifact (Human Authorization) [parent: ART-003]
  │
  ▼
ART-005 CodeGenerationArtifact (CodeGen Proposal) [parent: ART-004]
  │
  ▼
ART-006 ExecutionArtifact (Execution Facts & sha256) [parent: ART-005]
  │
  ▼
ART-007 FailureDiagnosisArtifact (Diagnosis & Remediation) [parent: ART-006]
```

### `FileArtifactStore` Safety Properties:
- **Immutability Guard**: Overwriting existing artifact files is forbidden.
- **Atomic Writes**: Writes serialized JSON to `${path}.tmp.${timestamp}`, then renames atomically.
- **Path Traversal Protection**: Asserts `runId` and `artifactId` contain no path traversal characters (`..`, `/`, `\`).

