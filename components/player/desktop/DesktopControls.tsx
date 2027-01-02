import React from 'react';
import { DesktopProgressBar } from './DesktopProgressBar';
import { DesktopLeftControls } from './DesktopLeftControls';
import { DesktopRightControls } from './DesktopRightControls';

interface DesktopControlsProps {
    showControls: boolean;
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    bufferedTime: number;
    volume: number;
    isMuted: boolean;
    isFullscreen: boolean;
    isNativeFullscreen: boolean;
    isWebFullscreen: boolean;


    showVolumeBar: boolean;
    isPiPSupported: boolean;
    isAirPlaySupported: boolean;
    isCastAvailable: boolean;
    isProxied?: boolean;
    progressBarRef: React.RefObject<HTMLDivElement | null>;
    volumeBarRef: React.RefObject<HTMLDivElement | null>;
    videoRef: React.RefObject<HTMLVideoElement | null>;
    isDraggingProgressRef: React.MutableRefObject<boolean>;
    onTogglePlay: () => void;
    onToggleMute: () => void;
    onVolumeChange: (e: React.MouseEvent<HTMLDivElement>) => void;
    onVolumeMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
    onToggleFullscreen: () => void;
    onToggleNativeFullscreen: () => void;
    onToggleWebFullscreen: () => void;
    onTogglePictureInPicture: () => void;
    onShowAirPlayMenu: () => void;
    onShowCastMenu: () => void;
    onProgressClick: (e: React.MouseEvent<HTMLDivElement>) => void;
    onProgressMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
    onProgressTouchStart: (e: React.TouchEvent<HTMLDivElement>) => void;
    formatTime: (seconds: number) => string;
    // 倍速菜单（移动到了控制条右侧）
    showSpeedMenu: boolean;
    playbackRate: number;
    speeds: number[];
    onToggleSpeedMenu: () => void;
    onSpeedChange: (speed: number) => void;
    onSpeedMenuMouseEnter: () => void;
    onSpeedMenuMouseLeave: () => void;
    containerRef: React.RefObject<HTMLDivElement | null>;
    isRotated?: boolean;
    // 下一集
    hasNextEpisode?: boolean;
    showNextEpisode?: boolean;
    onNextEpisode?: () => void;
    /** 网页全屏时展示片头/片尾设置 */
    showSkipDrawer: boolean;
    onToggleSkipDrawer: () => void;
    /** 全屏时展示选集/换源抽屉入口 */
    showEpisodeDrawer: boolean;
    onToggleEpisodeDrawer: () => void;
    hasEpisodes: boolean;
    showSourceDrawer: boolean;
    onToggleSourceDrawer: () => void;
    hasSources: boolean;
}

export function DesktopControls(props: DesktopControlsProps) {
    const {
        showControls,
        currentTime,
        duration,
        bufferedTime,
        progressBarRef,
        onProgressClick,
        onProgressMouseDown,
        onProgressTouchStart,
        formatTime,
    } = props;

    return (
        <div
            data-player-controls
            className={`absolute bottom-0 left-0 right-0 z-30 transition-all duration-300 ${showControls ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'
                }`}
            style={{
                pointerEvents: showControls ? 'auto' : 'none',
                visibility: showControls ? 'visible' : 'hidden',
            }}
        >
            {/* Progress Bar */}
            <DesktopProgressBar
                progressBarRef={progressBarRef}
                videoRef={props.videoRef}
                isPlaying={props.isPlaying}
                playbackRate={props.playbackRate}
                isDraggingProgressRef={props.isDraggingProgressRef}
                currentTime={currentTime}
                duration={duration}
                bufferedTime={bufferedTime}
                isFullscreen={props.isFullscreen}
                formatTime={formatTime}
                onProgressClick={onProgressClick}
                onProgressMouseDown={onProgressMouseDown}
                onProgressTouchStart={onProgressTouchStart}
            />

            {/* Controls Bar */}
            <div className="player-controls-bar bg-gradient-to-t from-black/90 via-black/70 to-transparent px-4 pb-4 pt-2">
                <div className="player-controls-row flex min-w-0 items-center justify-between gap-4">
                    <DesktopLeftControls {...props} formatTime={formatTime} />
                    <DesktopRightControls {...props} />
                </div>
            </div>
        </div>
    );
}
