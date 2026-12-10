/**
 * Pure client-side tab-switch / anti-cheat detection helpers.
 * Deduplicates simultaneous visibilitychange + window.blur events from the same
 * tab switch and ignores component re-renders.
 */

export const TAB_SWITCH_LIMIT = 2;
export const VIOLATION_COOLDOWN_MS = 2000;
export const BLUR_CONFIRM_DELAY_MS = 350;

export type ViolationEventType = "visibility_hidden" | "window_blur";

export type TabDetectorState = {
  awayActive: boolean;
  lastViolationAt: number;
};

export function createInitialDetectorState(): TabDetectorState {
  return { awayActive: false, lastViolationAt: 0 };
}

export function createViolationEventId(attemptId: string): string {
  const prefix = attemptId.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 8) || "attempt";
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `ev-${prefix}-${ts}-${rand}`;
}

export function evaluateDeparture(
  state: TabDetectorState,
  nowMs: number,
  cooldownMs = VIOLATION_COOLDOWN_MS
): { shouldTrigger: boolean; nextState: TabDetectorState } {
  if (state.awayActive) {
    return { shouldTrigger: false, nextState: state };
  }
  if (state.lastViolationAt > 0 && nowMs - state.lastViolationAt < cooldownMs) {
    return {
      shouldTrigger: false,
      nextState: { ...state, awayActive: true },
    };
  }
  return {
    shouldTrigger: true,
    nextState: { awayActive: true, lastViolationAt: nowMs },
  };
}

export function evaluateReturn(state: TabDetectorState, isVisible: boolean): TabDetectorState {
  if (!isVisible) return state;
  if (!state.awayActive) return state;
  return { ...state, awayActive: false };
}
