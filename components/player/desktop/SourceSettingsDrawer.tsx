'use client';

import React from 'react';
import { Icons } from '@/components/ui/Icon';
import type { SourceInfo } from '../EpisodeList';

interface SourceSettingsDrawerProps {
    open: boolean;
    onClose: () => void;
    sources: SourceInfo[];
    currentSource?: string;
    currentSourceVideoId?: string | number | null;
    onSourceChange: (source: SourceInfo) => void;
}

/**
 * 换源设置抽屉
 * 全屏时点击控制条上的「换源」按钮后从播放器右侧滑出，点击线路切换播放源
 */
export function SourceSettingsDrawer({
    open,
    onClose,
    sources,
    currentSource,
    currentSourceVideoId,
    onSourceChange,
}: SourceSettingsDrawerProps) {
    // Esc 优先关闭抽屉，阻止继续冒泡触发退出全屏
    React.useEffect(() => {
        if (!open) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                onClose();
            }
        };

        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [open, onClose]);

    if (!open) return null;

    // 同源不同 ID 属于两条独立线路，与侧栏源列表保持一致
    const isCurrentSource = (item: SourceInfo) => {
        if (item.source !== currentSource) return false;
        if (currentSourceVideoId === undefined || currentSourceVideoId === null || currentSourceVideoId === '') {
            return true;
        }
        return String(item.id) === String(currentSourceVideoId);
    };

    return (
        <div
            className="absolute inset-0 z-[100]"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
        >
            {/* 遮罩 */}
            <div
                className="absolute inset-0 bg-black/50 animate-backdrop-fade-in"
                onClick={onClose}
                aria-hidden="true"
            />

            {/* 右侧抽屉 */}
            <aside
                role="dialog"
                aria-modal="true"
                aria-label="换源设置"
                className="absolute inset-y-0 right-0 flex w-[min(20rem,85%)] flex-col border-l border-white/10 bg-black shadow-[var(--shadow-md)] animate-drawer-slide-in"
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
            >
                {/* 标题栏 */}
                <div className="flex items-center justify-between px-5 pb-3 pt-5">
                    <div className="flex items-center gap-2">
                        <Icons.Layers size={18} className="text-white" />
                        <h2 className="text-base font-semibold text-white">换源</h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="关闭换源"
                        className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                        <Icons.X size={18} />
                    </button>
                </div>

                <p className="px-5 pb-4 text-xs text-white/60">
                    共 {sources.length} 条线路，点击切换播放源
                </p>

                <div className="flex-1 overflow-y-auto px-5 pb-5">
                    <div className="flex flex-col gap-2">
                        {sources.map((item) => {
                            const active = isCurrentSource(item);
                            return (
                                <button
                                    key={`${item.source}:${item.id}`}
                                    type="button"
                                    onClick={() => {
                                        if (!active) onSourceChange(item);
                                        onClose();
                                    }}
                                    aria-current={active ? 'true' : undefined}
                                    className={`flex items-center justify-between gap-2 rounded-[var(--radius-2xl)] border px-4 py-2.5 text-left text-sm font-medium transition-colors cursor-pointer ${active
                                        ? 'border-white bg-white text-black'
                                        : 'border-white/15 bg-white/5 text-white hover:bg-white/10'
                                        }`}
                                >
                                    <span className="truncate">{item.sourceName || item.source}</span>
                                    {active && <Icons.Check size={16} className="flex-shrink-0" />}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </aside>
        </div>
    );
}
