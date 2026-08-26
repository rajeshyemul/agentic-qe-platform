import { RequirementUnderstanding } from '../artifacts/schemas/RequirementAnalysisArtifact';
import { LLMReasoningHandler } from './LLMReasoningHandler';

export class MockLLMReasoningHandler implements LLMReasoningHandler {
  private readonly mockResponse?: unknown;

  constructor(mockResponse?: unknown) {
    this.mockResponse = mockResponse;
  }

  public async generateStructuredOutput<T>(
    instructions: string,
    input: unknown
  ): Promise<T> {
    if (this.mockResponse) {
      return this.mockResponse as T;
    }

    // Default mock response matching RequirementUnderstanding interface for testing
    const inputStr = typeof input === 'string' ? input : JSON.stringify(input);

    const defaultUnderstanding: RequirementUnderstanding = {
      businessObjective: 'Provide automated Quality Engineering analysis for hotel room management.',
      primaryActor: inputStr.toLowerCase().includes('admin') ? 'Administrator' : 'User',
      coreRules: [
        'Room number must be mandatory and unique',
        'Room type must be selected from Single, Double, Twin, Family, Suite',
        'Price per night must be a positive number',
      ],
      implicitEdgeCases: [
        'Submitting empty room number',
        'Attempting to register a duplicate room number',
        'Entering negative or non-numeric price',
      ],
      ambiguitiesOrRisks: [
        'Unstated upper boundary for price per night',
        'Missing specification for concurrent room creation',
      ],
      suggestedTestDimensions: [
        'Validation',
        'Uniqueness',
        'Persistence',
        'UI Error State',
      ],
    };

    return defaultUnderstanding as unknown as T;
  }
}
