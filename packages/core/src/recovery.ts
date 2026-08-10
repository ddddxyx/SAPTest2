import { randomUUID } from 'node:crypto';
import type { ActionIntent, AgentState } from '@visual-test/shared';
import type { BrowserRuntime } from './browser-runtime.js';
import type { VisualAutomationTool } from './visual-tool.js';

export interface CompensationResult { attempted: boolean; success: boolean; strategy: string; }
export interface CompensationStrategy { canHandle(action: ActionIntent, state: AgentState): boolean; compensate(action: ActionIntent, state: AgentState): Promise<CompensationResult>; }
export class NavigationCompensationStrategy implements CompensationStrategy {
  constructor(private readonly browser: BrowserRuntime) {} canHandle(action: ActionIntent) { return action.type === 'NAVIGATE'; }
  async compensate() { await this.browser.goBack(); return { attempted: true, success: true, strategy: 'browser-history' }; }
}
export class EscapeCompensationStrategy implements CompensationStrategy {
  constructor(private readonly visual: VisualAutomationTool) {} canHandle(action: ActionIntent) { return action.reversible && ['CLICK','SELECT','INPUT','OTHER'].includes(action.type); }
  async compensate(action: ActionIntent, state: AgentState) { const compensation: ActionIntent = { id: randomUUID(), semanticStepId: action.semanticStepId, type: 'KEYPRESS', targetDescription: 'currently open transient UI', instruction: action.compensationHint ?? 'Press Escape once to close the current modal, dropdown, or transient UI without submitting.', reason: 'Compensate the failed reversible action', preconditions: [], expectedPostconditions: ['The transient UI is closed and the previous page state is visible'], riskLevel: 'LOW', reversible: true }; const result = await this.visual.act({ runId: state.runId, action: compensation }); return { attempted: true, success: result.ok, strategy: 'visual-escape' }; }
}
export class CompensationEngine {
  private readonly strategies: CompensationStrategy[];
  constructor(browser: BrowserRuntime, visual: VisualAutomationTool) { this.strategies = [new NavigationCompensationStrategy(browser), new EscapeCompensationStrategy(visual)]; }
  async compensate(action: ActionIntent, state: AgentState): Promise<CompensationResult> { const strategy = this.strategies.find((item) => item.canHandle(action, state)); return strategy ? strategy.compensate(action, state) : { attempted: false, success: false, strategy: 'none' }; }
}

export interface EnvironmentRecoveryAdapter { createSnapshot?(): Promise<string>; restoreSnapshot?(id: string): Promise<void>; resetFixture?(name: string): Promise<void>; }
export class NoopEnvironmentRecoveryAdapter implements EnvironmentRecoveryAdapter {}
