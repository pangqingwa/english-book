export interface AnchorRectLike {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ViewportMetrics {
  scrollX: number;
  scrollY: number;
  viewportWidth: number;
}

export interface ComputedPopoverPosition {
  top: number;
  left: number;
  arrowLeft: number;
}

/**
 * 根据触发元素 getBoundingClientRect() 的屏幕坐标与页面滚动偏移，
 * 计算悬浮词典在触发元素正下方的绝对定位坐标 (document 坐标系)，
 * 并确保不超出可视区域左右边界。
 */
export function calculateWordPopoverPosition(
  anchorRect: AnchorRectLike,
  viewport: ViewportMetrics,
  popoverWidth = 288,
  gapPx = 8,
  edgePadding = 12,
): ComputedPopoverPosition {
  const scrollX = Number.isFinite(viewport.scrollX) ? viewport.scrollX : 0;
  const scrollY = Number.isFinite(viewport.scrollY) ? viewport.scrollY : 0;
  const vw = Math.max(popoverWidth + edgePadding * 2, viewport.viewportWidth || 1024);

  // 始终定位在触发元素正下方（叠加垂直滚动偏移）
  const top = Math.round(anchorRect.bottom + scrollY + gapPx);

  // 水平方向以单词左侧为基准，并限制在当前视口可见范围内
  const rawLeft = anchorRect.left + scrollX;
  const minLeft = scrollX + edgePadding;
  const maxLeft = scrollX + vw - popoverWidth - edgePadding;
  const left = Math.round(Math.max(minLeft, Math.min(rawLeft, maxLeft)));

  // 小三角指示箭头对准单词水平中心
  const anchorCenterX = anchorRect.left + anchorRect.width / 2 + scrollX;
  const arrowLeft = Math.round(
    Math.max(16, Math.min(anchorCenterX - left, popoverWidth - 16)),
  );

  return { top, left, arrowLeft };
}
