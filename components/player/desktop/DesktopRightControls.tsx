import React from 'react';
import { Icons } from '@/components/ui/Icon';



interface DesktopRightControlsProps {
    isNativeFullscreen: boolean;
    isWebFullscreen: boolean;
    isPiPSupported: boolean;
    onToggleNativeFullscreen: () => void;
    onToggleWebFullscreen: () => void;
    // Speed menu
    showSpeedMenu: boolean;
    playbackRate: number;
    speeds: number[];
    onToggleSpeedMenu: () => void;
    onSpeedChange: (speed: number) => void;
    onSpeedMenuMouseEnter: () => void;
    onSpeedMenuMouseLeave: () => void;
    containerRef: React.RefObject<HTMLDivElement | null>;
    isRotated?: boolean;
    /** 网页全屏时提供片头/片尾设置 */
    showSkipDrawer: boolean;
    onToggleSkipDrawer: () => void;
    /** 全屏时提供选集/换源抽屉入口 */
    showEpisodeDrawer: boolean;
    onToggleEpisodeDrawer: () => void;
    hasEpisodes: boolean;
    showSourceDrawer: boolean;
    onToggleSourceDrawer: () => void;
    hasSources: boolean;
}

export function DesktopRightControls({
    isNativeFullscreen,
    isWebFullscreen,
    onToggleNativeFullscreen,
    onToggleWebFullscreen,
    showSpeedMenu,
    playbackRate,
    onToggleSpeedMenu,
    showSkipDrawer,
    onToggleSkipDrawer,
    showEpisodeDrawer,
    onToggleEpisodeDrawer,
    hasEpisodes,
    showSourceDrawer,
    onToggleSourceDrawer,
    hasSources,
}: DesktopRightControlsProps) {
    // 是否处于任一全屏状态：全屏时展示选集/换源/倍速等入口
    const isAnyFullscreen = isWebFullscreen || isNativeFullscreen;

    return (
        <div className="player-controls-right relative z-50 flex shrink-0 items-center gap-3">
            {/* 片头/片尾：网页全屏时显示，位于播放速度按钮左侧 */}
            {isWebFullscreen && (
                <button
                    onClick={onToggleSkipDrawer}
                    className={`btn-icon shrink-0 gap-1 px-2.5 text-xs sm:text-sm font-medium ${showSkipDrawer ? 'bg-white/20' : ''}`}
                    aria-label="片头/尾"
                    aria-expanded={showSkipDrawer}
                    title="片头/尾"
                >
                    <Icons.Film size={16} />
                    <span>片头/尾</span>
                </button>
            )}

            {/* 选集：仅全屏时显示，点击打开右侧抽屉 */}
            {isAnyFullscreen && hasEpisodes && (
                <button
                    type="button"
                    onClick={onToggleEpisodeDrawer}
                    className={`btn-icon shrink-0 gap-1 px-2.5 text-xs sm:text-sm font-medium ${showEpisodeDrawer ? 'bg-white/20' : ''}`}
                    aria-label="选集"
                    aria-expanded={showEpisodeDrawer}
                    title="选集"
                >
                    <Icons.List size={16} />
                    <span>选集</span>
                </button>
            )}

            {/* 换源：仅全屏时显示，点击打开右侧抽屉 */}
            {isAnyFullscreen && hasSources && (
                <button
                    type="button"
                    onClick={onToggleSourceDrawer}
                    className={`btn-icon shrink-0 gap-1 px-2.5 text-xs sm:text-sm font-medium ${showSourceDrawer ? 'bg-white/20' : ''}`}
                    aria-label="换源"
                    aria-expanded={showSourceDrawer}
                    title="换源"
                >
                    <Icons.Layers size={16} />
                    <span>换源</span>
                </button>
            )}

            {/* 播放速度：仅全屏时显示，点击打开右侧抽屉设置 */}
            {isAnyFullscreen && (
                <button
                    type="button"
                    onClick={onToggleSpeedMenu}
                    className={`btn-icon shrink-0 text-sm sm:text-base font-medium ${showSpeedMenu ? 'bg-white/20' : ''}`}
                    aria-label="播放速度"
                    aria-expanded={showSpeedMenu}
                    title="播放速度"
                >
                    {playbackRate}x
                </button>
            )}

            {/* Web Fullscreen / Native Fullscreen - 网页全屏时隐藏，通过返回按钮退出 */}
            {!isWebFullscreen && (
                <>
                    <button
                        onClick={onToggleWebFullscreen}
                        className="btn-icon shrink-0"
                        aria-label="网页全屏"
                        title="网页全屏 (W)"
                    >
                        <Icons.WebFullscreen size={20} />
                    </button>

                    <button
                        onClick={onToggleNativeFullscreen}
                        className="btn-icon shrink-0"
                        aria-label={isNativeFullscreen ? '退出系统全屏' : '系统全屏'}
                        title={isNativeFullscreen ? '退出系统全屏 (F)' : '系统全屏 (F)'}
                    >
                        {isNativeFullscreen ? <Icons.Minimize size={20} /> : <Icons.Maximize size={20} />}
                    </button>
                </>
            )}
        </div >
    );
}
