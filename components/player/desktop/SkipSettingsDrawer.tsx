'use client';

import React from 'react';
import { Icons } from '@/components/ui/Icon';

/** 跳过时间上限（秒），与更多设置中的跳过时长保持同一范围 */
const MAX_SKIP_SECONDS = 600;

interface SkipSettingsDrawerProps {
    open: boolean;
    onClose: () => void;
    skipIntroSeconds: number;
    skipOutroSeconds: number;
    onSkipIntroChange: (seconds: number) => void;
    onSkipOutroChange: (seconds: number) => void;
}

/** 将滑块数值规范化为 0-600 的整数秒 */
function normalizeSeconds(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.min(MAX_SKIP_SECONDS, Math.max(0, Math.round(value)));
}

/**
 * 片头/片尾跳过设置抽屉
 * 点击控制条上的「片头/尾」按钮后从播放器右侧滑出，仅修改当前剧集的跳过时间
 */
export function SkipSettingsDrawer({
    open,
    onClose,
    skipIntroSeconds,
    skipOutroSeconds,
    onSkipIntroChange,
    onSkipOutroChange,
}: SkipSettingsDrawerProps) {
    // Esc 优先关闭抽屉，阻止继续冒泡触发退出网页全屏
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

    const introSeconds = normalizeSeconds(skipIntroSeconds);
    const outroSeconds = normalizeSeconds(skipOutroSeconds);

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
                aria-label="片头/片尾设置"
                className="absolute inset-y-0 right-0 flex w-[min(20rem,85%)] flex-col border-l border-white/10 bg-black shadow-[var(--shadow-md)] animate-drawer-slide-in"
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
            >
                {/* 标题栏 */}
                <div className="flex items-center justify-between px-5 pb-3 pt-5">
                    <div className="flex items-center gap-2">
                        <Icons.Film size={18} className="text-white" />
                        <h2 className="text-base font-semibold text-white">片头/片尾</h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="关闭片头/片尾设置"
                        className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                        <Icons.X size={18} />
                    </button>
                </div>

                <p className="px-5 pb-4 text-xs text-white/60">
                    仅对当前剧生效，已自动保存，不同剧互不影响
                </p>

                <div className="flex flex-col gap-5 px-5 pb-5">
                    <div>
                        <div className="mb-2 flex items-center justify-between">
                            <label
                                htmlFor="skip-intro-range"
                                className="flex items-center gap-2 text-sm font-medium text-white"
                            >
                                <Icons.FastForward size={16} className="text-white" />
                                跳过片头
                            </label>
                            <span className="text-sm font-semibold tabular-nums text-white">
                                {introSeconds} 秒
                            </span>
                        </div>
                        <input
                            id="skip-intro-range"
                            type="range"
                            min={0}
                            max={MAX_SKIP_SECONDS}
                            step={1}
                            value={introSeconds}
                            onChange={(e) => onSkipIntroChange(normalizeSeconds(Number(e.target.value)))}
                            className="h-7 w-full cursor-pointer accent-white"
                            aria-label="设置跳过片头时间（秒）"
                        />
                        <div className="flex items-center justify-between text-[11px] text-white/50">
                            <span>0 秒（关闭）</span>
                            <span>{MAX_SKIP_SECONDS} 秒</span>
                        </div>
                    </div>

                    <div>
                        <div className="mb-2 flex items-center justify-between">
                            <label
                                htmlFor="skip-outro-range"
                                className="flex items-center gap-2 text-sm font-medium text-white"
                            >
                                <Icons.Rewind size={16} className="text-white" />
                                跳过片尾
                            </label>
                            <span className="text-sm font-semibold tabular-nums text-white">
                                {outroSeconds} 秒
                            </span>
                        </div>
                        <input
                            id="skip-outro-range"
                            type="range"
                            min={0}
                            max={MAX_SKIP_SECONDS}
                            step={1}
                            value={outroSeconds}
                            onChange={(e) => onSkipOutroChange(normalizeSeconds(Number(e.target.value)))}
                            className="h-7 w-full cursor-pointer accent-white"
                            aria-label="设置跳过片尾时间（秒）"
                        />
                        <div className="flex items-center justify-between text-[11px] text-white/50">
                            <span>0 秒（关闭）</span>
                            <span>{MAX_SKIP_SECONDS} 秒</span>
                        </div>
                    </div>
                </div>
            </aside>
        </div>
    );
}
