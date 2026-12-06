/**
 * 首页标签与滚动位置记忆
 *
 * - 选中的标签、各标签上次的滚动位置持久化在 sessionStorage：
 *   从搜索页返回首页或整页刷新后都能恢复；
 * - 滚动位置先在内存中实时更新，sessionStorage 延迟写入，避免滚动时频繁序列化。
 */

const SELECTED_FILTER_KEY = 'kvideo_home_selected_filter';
const FILTER_SCROLL_KEY = 'kvideo_home_filter_scroll';

/** 进程内滚动位置表，页面导航期间一直有效，比 sessionStorage 更新更及时 */
let scrollMap: Record<string, number> | null = null;
let persistTimer: number | null = null;

function readScrollMap(): Record<string, number> {
  if (scrollMap) return scrollMap;
  if (typeof window === 'undefined') {
    scrollMap = {};
    return scrollMap;
  }
  try {
    const raw = sessionStorage.getItem(FILTER_SCROLL_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    scrollMap = parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    scrollMap = {};
  }
  return scrollMap;
}

/** 记录某个标签当前的滚动位置；滚动过程中高频调用，写入 sessionStorage 前做防抖 */
export function saveFilterScroll(filterId: string, top: number): void {
  if (typeof window === 'undefined') return;
  readScrollMap()[filterId] = Math.max(0, Math.round(top));
  if (persistTimer !== null) window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(flushFilterScroll, 200);
}

/** 立即把内存中的滚动位置写入 sessionStorage（切换标签、离开页面时调用） */
export function flushFilterScroll(): void {
  if (persistTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(persistTimer);
  }
  persistTimer = null;
  if (!scrollMap || typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(FILTER_SCROLL_KEY, JSON.stringify(scrollMap));
  } catch {
    // 隐私模式等场景下 sessionStorage 不可用，保留内存记忆即可
  }
}

/** 读取某个标签上次的滚动位置 */
export function readFilterScroll(filterId: string): number {
  if (typeof window === 'undefined') return 0;
  const top = readScrollMap()[filterId];
  return typeof top === 'number' && Number.isFinite(top) ? top : 0;
}

/** 记录当前选中的标签 */
export function saveSelectedFilter(filterId: string): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(SELECTED_FILTER_KEY, filterId);
  } catch {
    // 忽略
  }
}

/** 读取上次选中的标签，无记录时返回 null */
export function readSelectedFilter(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return sessionStorage.getItem(SELECTED_FILTER_KEY);
  } catch {
    return null;
  }
}
