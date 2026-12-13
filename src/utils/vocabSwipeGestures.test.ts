import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSwipeDragPreview,
  isEditableKeyboardTarget,
  resolveBrowseKeyboardAction,
  resolveFlashcardKeyboardAction,
  resolveSwipeAxisLock,
  stepListWordIndex,
  SWIPE_DECISION_THRESHOLD_PX,
} from './vocabSwipeGestures';

test('resolveSwipeAxisLock differentiates horizontal swipe from vertical scroll', () => {
  assert.equal(resolveSwipeAxisLock(3, 4), 'undecided');
  assert.equal(resolveSwipeAxisLock(22, 6), 'horizontal');
  assert.equal(resolveSwipeAxisLock(-28, 10), 'horizontal');
  assert.equal(resolveSwipeAxisLock(8, 24), 'vertical');
});

test('computeSwipeDragPreview identifies mastered (right) vs review (left) thresholds and clamping', () => {
  const slightRight = computeSwipeDragPreview(24);
  assert.equal(slightRight.nearIntent, 'mastered');
  assert.equal(slightRight.intent, null);
  assert.ok(slightRight.rotationDeg > 0);
  assert.ok(slightRight.progressRatio > 0 && slightRight.progressRatio < 1);

  const commitRight = computeSwipeDragPreview(SWIPE_DECISION_THRESHOLD_PX + 10);
  assert.equal(commitRight.intent, 'mastered');
  assert.equal(commitRight.progressRatio, 1);

  const commitLeft = computeSwipeDragPreview(-(SWIPE_DECISION_THRESHOLD_PX + 16));
  assert.equal(commitLeft.intent, 'review');
  assert.equal(commitLeft.nearIntent, 'review');
  assert.ok(commitLeft.rotationDeg < 0);

  const overClamped = computeSwipeDragPreview(500);
  assert.equal(overClamped.offsetX, 220);
  assert.equal(overClamped.rotationDeg, 12.1);
});

test('isEditableKeyboardTarget protects form controls from hijacking shortcuts', () => {
  assert.equal(isEditableKeyboardTarget({ tagName: 'INPUT' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'textarea' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'SELECT' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'DIV', isContentEditable: false }), false);
  assert.equal(isEditableKeyboardTarget(null), false);
});

test('resolveFlashcardKeyboardAction maps arrow keys, flip, speak, and undo safely', () => {
  assert.equal(
    resolveFlashcardKeyboardAction({ key: 'ArrowRight' }, { hasActiveWord: true, isEditableTarget: false }),
    'mark_mastered',
  );
  assert.equal(
    resolveFlashcardKeyboardAction({ key: 'ArrowLeft' }, { hasActiveWord: true, isEditableTarget: false }),
    'mark_review',
  );
  assert.equal(
    resolveFlashcardKeyboardAction({ key: ' ' }, { hasActiveWord: true, isEditableTarget: false }),
    'flip_card',
  );
  assert.equal(
    resolveFlashcardKeyboardAction({ key: 'ArrowUp' }, { hasActiveWord: true, isEditableTarget: false }),
    'flip_card',
  );
  assert.equal(
    resolveFlashcardKeyboardAction({ key: 'r' }, { hasActiveWord: true, isEditableTarget: false }),
    'speak_word',
  );
  assert.equal(
    resolveFlashcardKeyboardAction({ key: 'z' }, { hasActiveWord: true, isEditableTarget: false }),
    'undo_last',
  );
  // Modifiers or editable inputs must not trigger
  assert.equal(
    resolveFlashcardKeyboardAction(
      { key: 'ArrowRight', ctrlKey: true },
      { hasActiveWord: true, isEditableTarget: false },
    ),
    null,
  );
  assert.equal(
    resolveFlashcardKeyboardAction({ key: 'ArrowRight' }, { hasActiveWord: true, isEditableTarget: true }),
    null,
  );
});

test('resolveBrowseKeyboardAction & stepListWordIndex navigate and grade browse mode cleanly', () => {
  assert.equal(
    resolveBrowseKeyboardAction({ key: 'ArrowDown' }, { hasActiveWord: true, isEditableTarget: false }),
    'next_word',
  );
  assert.equal(
    resolveBrowseKeyboardAction({ key: 'ArrowUp' }, { hasActiveWord: true, isEditableTarget: false }),
    'prev_word',
  );
  assert.equal(
    resolveBrowseKeyboardAction({ key: 'ArrowRight' }, { hasActiveWord: true, isEditableTarget: false }),
    'mark_mastered',
  );
  assert.equal(
    resolveBrowseKeyboardAction({ key: 'ArrowLeft' }, { hasActiveWord: true, isEditableTarget: false }),
    'mark_review',
  );
  assert.equal(stepListWordIndex(0, 5, -1), 0);
  assert.equal(stepListWordIndex(0, 5, 1), 1);
  assert.equal(stepListWordIndex(4, 5, 1), 4);
  assert.equal(stepListWordIndex(0, 0, 1), -1);
});
