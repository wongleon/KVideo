'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { HomeFilterTabs, HOME_FILTERS, PopularFeatures } from '@/components/home/PopularFeatures';
import { Navbar } from '@/components/layout/Navbar';
import { clearSearchPageCache } from '@/lib/utils/search-page-cache';
import {
  flushFilterScroll,
  readFilterScroll,
  readSelectedFilter,
  saveFilterScroll,
  saveSelectedFilter,
} from '@/lib/utils/home-scroll-memory';

function HomePage() {
  const router = useRouter();
  const [selectedFilterId, setSelectedFilterId] = useState(HOME_FILTERS[0].id);
  // 标签与滚动位置恢复前不渲染信息流，避免先按默认标签发起一次无谓请求
  const [showFeed, setShowFeed] = useState(false);

  // 滚动监听回调里需要拿到最新标签，避免闭包捕获旧值
  const selectedFilterRef = useRef(selectedFilterId);
  // 待恢复的滚动位置：等对应标签内容渲染完成后执行，避免内容高度不足时滚不到目标位置
  const pendingScrollRef = useRef<{ filterId: string; top: number } | null>(null);
  // 恢复过程尚未结束时忽略滚动事件，防止浏览器自带的滚动恢复被误记到当前标签
  const restoringRef = useRef(true);
  // 用户在内容就绪前已主动滚动时放弃恢复，避免把页面强行拉回旧位置
  const userInteractedRef = useRef(false);
  const restoreTimerRef = useRef<number | null>(null);

  const beginRestore = useCallback((filterId: string, top: number) => {
    pendingScrollRef.current = { filterId, top };
    restoringRef.current = true;
    userInteractedRef.current = false;
    if (restoreTimerRef.current !== null) window.clearTimeout(restoreTimerRef.current);
    // 内容加载失败时不会回调 onContentReady，兜底解除滚动记录抑制
    restoreTimerRef.current = window.setTimeout(() => {
      restoringRef.current = false;
      restoreTimerRef.current = null;
    }, 3000);
  }, []);

  // 进入首页时恢复上次的标签及其滚动位置（从搜索页返回、刷新都会走到这里）
  useEffect(() => {
    // 延后到下一个任务执行，避免在 effect 内同步触发状态更新
    const timer = window.setTimeout(() => {
      const savedFilter = readSelectedFilter();
      const targetFilter =
        savedFilter && HOME_FILTERS.some((filter) => filter.id === savedFilter)
          ? savedFilter
          : selectedFilterRef.current;

      beginRestore(targetFilter, readFilterScroll(targetFilter));

      if (targetFilter !== selectedFilterRef.current) {
        selectedFilterRef.current = targetFilter;
        setSelectedFilterId(targetFilter);
      }
      setShowFeed(true);
    }, 0);

    return () => {
      window.clearTimeout(timer);
      if (restoreTimerRef.current !== null) {
        window.clearTimeout(restoreTimerRef.current);
        restoreTimerRef.current = null;
      }
    };
  }, [beginRestore]);

  // 用户主动交互标记：内容加载慢时用户可能先滚动，此时不应再强行恢复旧位置
  useEffect(() => {
    const markInteracted = () => {
      userInteractedRef.current = true;
    };
    window.addEventListener('touchstart', markInteracted, { passive: true });
    window.addEventListener('wheel', markInteracted, { passive: true });
    window.addEventListener('keydown', markInteracted);

    return () => {
      window.removeEventListener('touchstart', markInteracted);
      window.removeEventListener('wheel', markInteracted);
      window.removeEventListener('keydown', markInteracted);
    };
  }, []);

  // 持续记录当前标签的滚动位置，切换标签或离开页面时用
  useEffect(() => {
    let frame = 0;

    const handleScroll = () => {
      if (restoringRef.current || frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        saveFilterScroll(selectedFilterRef.current, window.scrollY);
      });
    };

    const flush = () => {
      saveFilterScroll(selectedFilterRef.current, window.scrollY);
      flushFilterScroll();
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
      if (frame) window.cancelAnimationFrame(frame);
      flushFilterScroll();
    };
  }, []);

  // 标签内容就绪后执行待恢复的滚动
  const handleContentReady = useCallback((filterId: string) => {
    const pending = pendingScrollRef.current;
    if (!pending || pending.filterId !== filterId) return;

    pendingScrollRef.current = null;
    restoringRef.current = false;
    if (restoreTimerRef.current !== null) {
      window.clearTimeout(restoreTimerRef.current);
      restoreTimerRef.current = null;
    }

    if (pending.top <= 0 || userInteractedRef.current) return;

    // 等两帧，确保列表完成布局、页面高度足够后再滚动
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: pending.top, behavior: 'auto' });
      });
    });
  }, []);

  const handleSelectFilter = useCallback(
    (id: string) => {
      if (id === selectedFilterRef.current) return;

      // 保存旧标签的位置，准备恢复新标签上次的位置
      saveFilterScroll(selectedFilterRef.current, window.scrollY);
      flushFilterScroll();
      saveSelectedFilter(id);
      selectedFilterRef.current = id;
      beginRestore(id, readFilterScroll(id));
      setSelectedFilterId(id);
      // 先回到顶部，待新标签内容渲染后再恢复到上次位置
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [beginRestore]
  );

  // 首页不再展示搜索框与搜索结果，点击影片直接进入搜索页
  const handleSearch = useCallback(
    (query: string) => {
      // 离开首页前保存当前位置，返回时才能准确恢复
      saveFilterScroll(selectedFilterRef.current, window.scrollY);
      flushFilterScroll();
      // 首页发起搜索属于新搜索，清空上次记录，避免进入搜索页后回显旧结果
      clearSearchPageCache();
      router.push(`/search?q=${encodeURIComponent(query)}`);
    },
    [router]
  );

  const handleReset = useCallback(() => {
    router.push('/');
  }, [router]);

  return (
    <div className="min-h-[100dvh]">
      {/* 顶栏与分类标签栏共用同一个吸顶容器，滚动时整体固定，避免两条独立吸顶栏相互错位抖动 */}
      {/* 抵消全局 .sticky 强制的 transform 合成层，避免滚动时吸顶位置出现逐帧抖动 */}
      <header
        className="relative sticky top-[env(safe-area-inset-top)] z-[2000] pt-2 pb-2"
        style={{ transform: 'none', backfaceVisibility: 'visible' }}
      >
        {/* 吸顶背景层：从状态栏下沿开始铺满整个头部。
            状态栏区域由 .pwa-status-bar 单独绘制，切换主题时才能可靠重绘 */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 top-0 bg-gradient-to-b from-[var(--navbar-bg-from)] to-[var(--navbar-bg-to)]"
        />
        <Navbar onReset={handleReset} embedded />
        <div className="relative max-w-7xl mx-auto px-4">
          <HomeFilterTabs selectedFilterId={selectedFilterId} onSelect={handleSelectFilter} />
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 pb-32">
        {showFeed && (
          <PopularFeatures
            selectedFilterId={selectedFilterId}
            onSearch={handleSearch}
            onContentReady={handleContentReady}
          />
        )}
      </main>
    </div>
  );
}

export default function Home() {
  return <HomePage />;
}
