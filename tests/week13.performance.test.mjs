import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PAGE_SIZE,
  FRAME_BUDGET_MS,
  addBoundedItem,
  createPerformanceTracker,
  formatProfilerLog,
  paginateItems,
} from '../utils/performanceMonitor.mjs';

test('Week 13 Task 01: performance tracker mencatat render dan menghitung rata-rata & render lambat', () => {
  const tracker = createPerformanceTracker({ maxSamples: 5, slowThresholdMs: FRAME_BUDGET_MS });
  const fast = tracker.recordRender({ id: 'AppMainContent', phase: 'mount', actualDuration: 8.5, baseDuration: 10 });
  const slow = tracker.recordRender({ id: 'AppMainContent', phase: 'update', actualDuration: 24.2, baseDuration: 26 });

  assert.equal(fast.isSlow, false);
  assert.equal(slow.isSlow, true);

  const summary = tracker.getSummary();
  assert.equal(summary.totalRenders, 2);
  assert.equal(summary.slowRenders, 1);
  assert.equal(summary.maxDurationMs, 24.2);
  assert.equal(summary.lastDurationMs, 24.2);
  assert.equal(summary.avgDurationMs, 16.35);
  assert.match(formatProfilerLog(slow), /\[SLOW RENDER\] AppMainContent \(update\)/);
});

test('Week 13 Task 01: performance tracker membatasi jumlah sampel dan mendukung reset', () => {
  const tracker = createPerformanceTracker({ maxSamples: 3 });
  for (let i = 1; i <= 5; i += 1) {
    tracker.recordRender({ id: 'List', phase: 'update', actualDuration: i });
  }
  assert.equal(tracker.getSummary().recentSamples.length, 3);
  assert.equal(tracker.getSummary().recentSamples[0].actualDuration, 3);

  tracker.reset();
  const resetSummary = tracker.getSummary();
  assert.equal(resetSummary.totalRenders, 0);
  assert.equal(resetSummary.slowRenders, 0);
  assert.equal(resetSummary.avgDurationMs, 0);
  assert.equal(resetSummary.recentSamples.length, 0);
});

test('Week 13 Task 02: paginateItems membagi daftar bertahap dan menandai hasMore dengan benar', () => {
  const items = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, nama: `Barang ${i + 1}` }));

  const page1 = paginateItems(items, DEFAULT_PAGE_SIZE);
  assert.equal(page1.visibleItems.length, DEFAULT_PAGE_SIZE);
  assert.equal(page1.totalCount, 25);
  assert.equal(page1.hasMore, true);

  const page2 = paginateItems(items, DEFAULT_PAGE_SIZE * 2);
  assert.equal(page2.visibleItems.length, 24);
  assert.equal(page2.hasMore, true);

  const page3 = paginateItems(items, DEFAULT_PAGE_SIZE * 3);
  assert.equal(page3.visibleItems.length, 25);
  assert.equal(page3.hasMore, false);

  const empty = paginateItems([], DEFAULT_PAGE_SIZE);
  assert.deepEqual(empty, { visibleItems: [], totalCount: 0, hasMore: false });
});

test('Week 13 Task 03: addBoundedItem menjaga ukuran Set tetap terbatas agar tidak memory leak', () => {
  const seen = new Set();
  addBoundedItem(seen, 'notif-1', 3);
  addBoundedItem(seen, 'notif-2', 3);
  addBoundedItem(seen, 'notif-3', 3);
  addBoundedItem(seen, 'notif-2', 3); // duplikat tidak menambah ukuran
  assert.equal(seen.size, 3);

  addBoundedItem(seen, 'notif-4', 3);
  assert.equal(seen.size, 3);
  assert.equal(seen.has('notif-1'), false);
  assert.equal(seen.has('notif-4'), true);
});
