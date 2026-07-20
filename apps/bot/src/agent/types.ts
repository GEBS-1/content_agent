import type { ChatMessage } from '@prepromo/shared';

export type AgentMode = 'factory' | 'personal';

export interface SessionState {
  agentMode: AgentMode;
  agentMessages: ChatMessage[];
  updatedAt: string;
}

export interface AgentStep {
  status: 'tool' | 'reply';
  thought?: string;
  tool?: string;
  args?: Record<string, unknown>;
  message?: string;
}

export interface ToolResult {
  ok: boolean;
  summary: string;
  data?: Record<string, unknown>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  modes: AgentMode[];
  execute: (args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolResult>;
}

export interface ToolContext {
  session: SessionState;
  chatId: string;
  onModeChanged?: (mode: AgentMode) => void | Promise<void>;
}

export function defaultSession(): SessionState {
  return {
    agentMode: 'personal',
    agentMessages: [],
    updatedAt: new Date().toISOString(),
  };
}
