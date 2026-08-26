export interface AgentDefinition {
  agentId: string;
  name: string;
  model: string;
  temperature?: number;
  tools: string[];
  instructions: string;
}
