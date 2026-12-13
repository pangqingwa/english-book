export type SwipeDecisionOutcome = 'mastered' | 'review';
export type SwipeAxisLock = 'undecided' | 'horizontal' | 'vertical';

export const SWIPE_DECISION_THRESHOLD_PX = 84;
export const SWIPE_AXIS_LOCK_PX = 10;

export interface SwipeDragPreview {
  offsetX: number;
  rotationDeg: number;
  /** Non-null only when displacement crosses the commit threshold */
  intent: SwipeDecisionOutcome | null;
  /** Subtle directional hint as soon as the user drags past 18px */
  nearIntent: SwipeDecisionOutcome | null;
  /** Normalized 0..1 progress toward commit threshold */
  progressRatio: number;
}

export type FlashcardKeyboardAction =
  | 'mark_mastered'
  | 'mark_review'
  | 'flip_card'
  | 'speak_word'
  | 'undo_last';

export type BrowseKeyboardAction =
  | 'mark_mastered'
  | 'mark_review'
  | 'prev_word'
  | 'next_word'
  | 'speak_word';

export interface KeyboardEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

export interface KeyboardTargetLike {
  tagName?: string;
  isContentEditable?: boolean;
}

export function resolveSwipeAxisLock(
  dx: number,
  dy: number,
  axisLockPx: number = SWIPE_AXIS_LOCK_PX,
): SwipeAxisLock {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < axisLockPx && absY < axisLockPx) {
    return 'undecided';
  }
  return absX >= absY * 1.1 ? 'horizontal' : 'vertical';
}

export function computeSwipeDragPreview(
  rawDx: number,
  thresholdPx: number = SWIPE_DECISION_THRESHOLD_PX,
): SwipeDragPreview {
  const safeThreshold = Math.max(24, thresholdPx);
  const clampedX = Math.max(-220, Math.min(220, rawDx));
  const rotationDeg = Math.max(-14, Math.min(14, Number((clampedX * 0.055).toFixed(2))));
  const intent: SwipeDecisionOutcome | null =
    clampedX >= safeThreshold ? 'mastered' : clampedX <= -safeThreshold ? 'review' : null;
  const nearIntent: SwipeDecisionOutcome | null =
    clampedX > 18 ? 'mastered' : clampedX < -18 ? 'review' : null;
  const progressRatio = Math.min(1, Number((Math.abs(clampedX) / safeThreshold).toFixed(3)));

  return {
    offsetX: clampedX,
    rotationDeg,
    intent,
    nearIntent,
    progressRatio,
  };
}

export function isEditableKeyboardTarget(target: KeyboardTargetLike | null | undefined): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = (target.tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function resolveFlashcardKeyboardAction(
  event: KeyboardEventLike,
  options: { hasActiveWord: boolean; isEditableTarget: boolean },
): FlashcardKeyboardAction | null {
  if (!options.hasActiveWord || options.isEditableTarget) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;

  const key = event.key;
  if (key === 'ArrowRight') return 'mark_mastered';
  if (key === 'ArrowLeft') return 'mark_review';
  if (key === ' ' || key === 'Spacebar' || key === 'ArrowUp' || key === 'ArrowDown' || key === 'Enter') {
    return 'flip_card';
  }
  if (key === 'r' || key === 'R') return 'speak_word';
  if (key === 'z' || key === 'Z' || key === 'Backspace') return 'undo_last';

  return null;
}

export function resolveBrowseKeyboardAction(
  event: KeyboardEventLike,
  options: { hasActiveWord: boolean; isEditableTarget: boolean },
): BrowseKeyboardAction | null {
  if (!options.hasActiveWord || options.isEditableTarget) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;

  const key = event.key;
  if (key === 'ArrowRight') return 'mark_mastered';
  if (key === 'ArrowLeft') return 'mark_review';
  if (key === 'ArrowUp') return 'prev_word';
  if (key === 'ArrowDown') return 'next_word';
  if (key === 'r' || key === 'R') return 'speak_word';

  return null;
}

export function stepListWordIndex(
  currentIndex: number,
  totalCount: number,
  delta: -1 | 1,
): number {
  if (totalCount <= 0) return -1;
  const normalized = currentIndex >= 0 && currentIndex < totalCount ? currentIndex : 0;
  return Math.max(0, Math.min(totalCount - 1, normalized + delta));
}
