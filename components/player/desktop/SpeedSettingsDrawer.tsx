'use client';

import React from 'react';
import { Icons } from '@/components/ui/Icon';

interface SpeedSettingsDrawerProps {
    open: boolean;
    onClose: () => void;
    playbackRate: number;
    speeds: number[];
    onSpeedChange: (speed: number) => void;
}

/**
 * 播放速度设置抽屉
 * 全屏时点击控制条上的倍速按钮后从播放器右侧滑出，点击选项立即生效
 */
export function SpeedSettingsDrawer({
    open,
    onClose,
    playbackRate,
    speeds,
    onSpeedChange,
}: SpeedSettingsDrawerProps) {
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
                aria-label="播放速度设置"
                className="absolute inset-y-0 right-0 flex w-[min(20rem,85%)] flex-col border-l border-white/10 bg-black shadow-[var(--shadow-md)] animate-drawer-slide-in"
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
            >
                {/* 标题栏 */}
                <div className="flex items-center justify-between px-5 pb-3 pt-5">
                    <div className="flex items-center gap-2">
                        <Icons.FastForward size={18} className="text-white" />
                        <h2 className="text-base font-semibold text-white">播放速度</h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="关闭播放速度设置"
                        className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                        <Icons.X size={18} />
                    </button>
                </div>

                <p className="px-5 pb-4 text-xs text-white/60">
                    点击选择播放速度，选择后立即生效
                </p>

                <div className="flex flex-col gap-2 px-5 pb-5">
                    {speeds.map((speed) => {
                        const active = playbackRate === speed;
                        return (
                            <button
                                key={speed}
                                type="button"
                                onClick={() => onSpeedChange(speed)}
                                aria-pressed={active}
                                className={`flex items-center justify-between rounded-[var(--radius-2xl)] border px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer ${active
                                    ? 'border-white bg-white text-black'
                                    : 'border-white/15 bg-white/5 text-white hover:bg-white/10'
                                    }`}
                            >
                                <span>{speed}x</span>
                                {active && <Icons.Check size={16} />}
                            </button>
                        );
                    })}
                </div>
            </aside>
        </div>
    );
}
