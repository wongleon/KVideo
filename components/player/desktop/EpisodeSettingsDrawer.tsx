'use client';

import React from 'react';
import { Icons } from '@/components/ui/Icon';

interface EpisodeItem {
    name?: string;
    url: string;
}

interface EpisodeSettingsDrawerProps {
    open: boolean;
    onClose: () => void;
    episodes: EpisodeItem[];
    currentEpisodeIndex: number;
    isReversed?: boolean;
    onSelect: (index: number) => void;
    /** 切换剧集排序（正序/倒序） */
    onToggleReverse?: (reversed: boolean) => void;
}

/**
 * 选集设置抽屉
 * 全屏时点击控制条上的「选集」按钮后从播放器右侧滑出，点击剧集切换
 */
export function EpisodeSettingsDrawer({
    open,
    onClose,
    episodes,
    currentEpisodeIndex,
    isReversed = false,
    onSelect,
    onToggleReverse,
}: EpisodeSettingsDrawerProps) {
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

    // 按当前排列顺序展示，点击时仍回传原始索引
    const items = episodes.map((episode, index) => ({ episode, index }));
    const displayItems = isReversed ? [...items].reverse() : items;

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
                aria-label="选集设置"
                className="absolute inset-y-0 right-0 flex w-[min(20rem,85%)] flex-col border-l border-white/10 bg-black shadow-[var(--shadow-md)] animate-drawer-slide-in"
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
            >
                {/* 标题栏 */}
                <div className="flex items-center justify-between px-5 pb-3 pt-5">
                    <div className="flex items-center gap-2">
                        <Icons.List size={18} className="text-white" />
                        <h2 className="text-base font-semibold text-white">选集</h2>
                        {/* 排序切换图标：默认正序，点击切换正序/倒序 */}
                        <button
                            type="button"
                            onClick={() => onToggleReverse?.(!isReversed)}
                            aria-label={isReversed ? '当前倒序，点击切换为正序' : '当前正序，点击切换为倒序'}
                            aria-pressed={isReversed}
                            title={isReversed ? '倒序' : '正序'}
                            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer ${isReversed
                                ? 'bg-white text-black'
                                : 'text-white/60 hover:bg-white/10 hover:text-white'
                                }`}
                        >
                            <Icons.ArrowUpDown size={16} />
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="关闭选集"
                        className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                        <Icons.X size={18} />
                    </button>
                </div>

                <p className="px-5 pb-4 text-xs text-white/60">
                    共 {episodes.length} 集，点击切换剧集
                </p>

                <div className="flex-1 overflow-y-auto px-5 pb-5">
                    <div className="grid grid-cols-3 gap-2">
                        {displayItems.map(({ episode, index }) => {
                            const active = index === currentEpisodeIndex;
                            return (
                                <button
                                    key={index}
                                    type="button"
                                    onClick={() => {
                                        if (!active) onSelect(index);
                                        onClose();
                                    }}
                                    aria-current={active ? 'true' : undefined}
                                    className={`truncate rounded-[var(--radius-2xl)] border px-2 py-2.5 text-center text-xs font-medium transition-colors cursor-pointer ${active
                                        ? 'border-white bg-white text-black'
                                        : 'border-white/15 bg-white/5 text-white hover:bg-white/10'
                                        }`}
                                >
                                    {episode.name || `第${index + 1}集`}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </aside>
        </div>
    );
}
