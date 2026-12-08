/**
 * Week 13 — Performance Monitoring & Memory Safety Utilities.
 * Digunakan untuk mencatat durasi render (Task 01), pagination daftar (Task 02),
 * dan pembatasan ukuran struktur data di memori (Task 03).
 */

export const FRAME_BUDGET_MS = 16.67;
export const DEFAULT_PAGE_SIZE = 12;

export function createPerformanceTracker({ maxSamples = 60, slowThresholdMs = FRAME_BUDGET_MS } = {}) {
  const samples = [];
  let totalRenders = 0;
  let slowRenders = 0;
  let maxDurationMs = 0;
  let totalDurationMs = 0;

  function recordRender({ id = 'App', phase = 'update', actualDuration = 0, baseDuration = 0 } = {}) {
    const duration = Number.isFinite(actualDuration) && actualDuration >= 0 ? actualDuration : 0;
    const base = Number.isFinite(baseDuration) && baseDuration >= 0 ? baseDuration : 0;
    totalRenders += 1;
    totalDurationMs += duration;
    if (duration > maxDurationMs) maxDurationMs = duration;
    if (duration > slowThresholdMs) slowRenders += 1;

    const entry = {
      id,
      phase,
      actualDuration: Number(duration.toFixed(2)),
      baseDuration: Number(base.toFixed(2)),
      isSlow: duration > slowThresholdMs,
      timestamp: Date.now(),
    };

    samples.push(entry);
    if (samples.length > maxSamples) {
      samples.shift();
    }
    return entry;
  }

  function getSummary() {
    const last = samples.length > 0 ? samples[samples.length - 1] : null;
    return {
      totalRenders,
      slowRenders,
      avgDurationMs: totalRenders > 0 ? Number((totalDurationMs / totalRenders).toFixed(2)) : 0,
      maxDurationMs: Number(maxDurationMs.toFixed(2)),
      lastDurationMs: last ? last.actualDuration : 0,
      recentSamples: [...samples],
    };
  }

  function reset() {
    samples.length = 0;
    totalRenders = 0;
    slowRenders = 0;
    maxDurationMs = 0;
    totalDurationMs = 0;
  }

  return { recordRender, getSummary, reset };
}

export function formatProfilerLog(entry) {
  if (!entry) return '';
  const tag = entry.isSlow ? '[SLOW RENDER]' : '[Profiler]';
  return `${tag} ${entry.id} (${entry.phase}) actual=${entry.actualDuration}ms base=${entry.baseDuration}ms`;
}

export function paginateItems(items, visibleCount = DEFAULT_PAGE_SIZE) {
  if (!Array.isArray(items) || items.length === 0) {
    return { visibleItems: [], totalCount: 0, hasMore: false };
  }
  const safeCount = Math.max(1, Number.isFinite(visibleCount) ? Math.floor(visibleCount) : DEFAULT_PAGE_SIZE);
  const visibleItems = items.slice(0, safeCount);
  return {
    visibleItems,
    totalCount: items.length,
    hasMore: visibleItems.length < items.length,
  };
}

export function addBoundedItem(set, value, maxSize = 200) {
  if (!(set instanceof Set) || value === undefined || value === null) return set;
  if (set.has(value)) return set;
  set.add(value);
  while (set.size > maxSize) {
    const oldest = set.values().next().value;
    set.delete(oldest);
  }
  return set;
}
