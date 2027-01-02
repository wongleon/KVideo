'use client';

import React from 'react';
import { useDesktopPlayerState } from './hooks/useDesktopPlayerState';
import { useDesktopPlayerLogic } from './hooks/useDesktopPlayerLogic';
import { useHlsPlayer } from './hooks/useHlsPlayer';
import { useAutoSkip } from './hooks/useAutoSkip';
import { useStallDetection } from './hooks/useStallDetection';
import { useNetworkSpeedFallback } from './hooks/useNetworkSpeedFallback';
import { useVideoResolution } from './hooks/useVideoResolution';
import { isIosStandaloneWebApp } from './hooks/desktop/useFullscreenControls';
import { DesktopControlsWrapper } from './desktop/DesktopControlsWrapper';
import { DesktopOverlayWrapper } from './desktop/DesktopOverlayWrapper';
import { SkipSettingsDrawer } from './desktop/SkipSettingsDrawer';
import { SpeedSettingsDrawer } from './desktop/SpeedSettingsDrawer';
import { EpisodeSettingsDrawer } from './desktop/EpisodeSettingsDrawer';
import { SourceSettingsDrawer } from './desktop/SourceSettingsDrawer';
import type { SourceInfo } from './EpisodeList';
import { DanmakuCanvas } from './DanmakuCanvas';
import { usePlayerSettings } from './hooks/usePlayerSettings';
import { useDanmaku } from './hooks/useDanmaku';
import { useIsIOS, useIsMobile } from '@/lib/hooks/mobile/useDeviceDetection';
import { useDoubleTap } from '@/lib/hooks/mobile/useDoubleTap';
import { settingsStore, DEFAULT_SEEK_STEP_SECONDS } from '@/lib/store/settings-store';
import { premiumModeSettingsStore } from '@/lib/store/premium-mode-settings';
import { shouldHidePlayerCursor } from '@/lib/player/cursor-visibility';
import './web-fullscreen.css';

type WebFullscreenSize = 'full' | 'large' | 'focused';

const WEB_FULLSCREEN_SIZE_KEY = 'kvideo-web-fullscreen-size';
// 按剧缓存跳过片头/片尾设置的本地存储 key
const SHOW_SKIP_SETTINGS_STORAGE_KEY = 'kvideo-show-skip-settings';
// 播放速度可选档位
const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const WEB_FULLSCREEN_SIZE_ORDER: WebFullscreenSize[] = ['full', 'large', 'focused'];
const WEB_FULLSCREEN_SCALE: Record<WebFullscreenSize, number> = {
  full: 1,
  large: 0.92,
  focused: 0.84,
};

interface ViewportMetrics {
  width: number;
  height: number;
}

/** 单部剧的跳过片头/片尾设置 */
interface ShowSkipSettings {
  skipIntroSeconds: number;
  skipOutroSeconds: number;
}

/** 规范化跳过秒数到合法范围的整数（上限覆盖超长视频的一键设置） */
function clampSkipSeconds(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(24 * 60 * 60, Math.round(value)));
}

/** 读取所有剧的跳过设置缓存 */
function readShowSkipSettingsMap(): Record<string, ShowSkipSettings> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SHOW_SKIP_SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, ShowSkipSettings>
      : {};
  } catch {
    return {};
  }
}

/** 读取指定剧的跳过设置缓存，没有缓存时返回 null */
function readShowSkipSettings(showKey: string): ShowSkipSettings | null {
  if (!showKey) return null;
  const saved = readShowSkipSettingsMap()[showKey];
  if (!saved || typeof saved !== 'object') return null;
  return {
    skipIntroSeconds: clampSkipSeconds(Number(saved.skipIntroSeconds)),
    skipOutroSeconds: clampSkipSeconds(Number(saved.skipOutroSeconds)),
  };
}

/** 写入指定剧的跳过设置缓存，不同剧使用不同的缓存条目 */
function writeShowSkipSettings(showKey: string, settings: ShowSkipSettings): void {
  if (!showKey || typeof window === 'undefined') return;
  try {
    const map = readShowSkipSettingsMap();
    map[showKey] = {
      skipIntroSeconds: clampSkipSeconds(settings.skipIntroSeconds),
      skipOutroSeconds: clampSkipSeconds(settings.skipOutroSeconds),
    };
    localStorage.setItem(SHOW_SKIP_SETTINGS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // 本地存储不可用时忽略
  }
}

type LegacyInlineVideoProps = React.VideoHTMLAttributes<HTMLVideoElement> & {
  'webkit-playsinline'?: 'true';
};

const LEGACY_INLINE_VIDEO_PROPS: LegacyInlineVideoProps = {
  'webkit-playsinline': 'true',
};

/** 取当前屏幕方向下的屏幕尺寸（iOS 的 screen 宽高固定按竖屏基准，需要换算） */
function readScreenMetrics(): ViewportMetrics {
  if (typeof window === 'undefined' || !window.screen) {
    return { width: 0, height: 0 };
  }

  // 优先用系统方向判断，避免视口尺寸异常时把横竖屏判反
  const orientationType = window.screen.orientation?.type;
  const isPortrait = orientationType
    ? orientationType.startsWith('portrait')
    : window.innerWidth <= window.innerHeight;

  const { width, height } = window.screen;
  return isPortrait ? { width, height } : { width: height, height: width };
}

function readViewportMetrics(): ViewportMetrics {
  if (typeof window === 'undefined') {
    return { width: 0, height: 0 };
  }

  // iOS 主屏 PWA 没有浏览器工具栏，布局视口才是网页全屏实际占据的区域。
  // 切到其它 App 或下拉通知中心（快捷回复）再返回时，WebKit 可能把视口报成
  // 缩小后的尺寸且不再恢复，会把全屏舞台锁成小尺寸、视频缩在中间，
  // 因此这里优先读布局视口。
  if (isIosStandaloneWebApp()) {
    const layoutWidth = document.documentElement.clientWidth;
    const layoutHeight = document.documentElement.clientHeight;
    if (layoutWidth > 0 && layoutHeight > 0) {
      // 主屏 PWA 下布局视口应约等于屏幕尺寸，明显偏小时（通知中心/控制中心
      // 收起后残留的异常视口）用屏幕尺寸兜底，避免全屏舞台随之缩小
      const screenMetrics = readScreenMetrics();
      const isShrunk = screenMetrics.width > 0 &&
        screenMetrics.height > 0 &&
        (layoutWidth < screenMetrics.width * 0.9 || layoutHeight < screenMetrics.height * 0.9);

      return isShrunk ? screenMetrics : { width: layoutWidth, height: layoutHeight };
    }
  }

  const viewport = window.visualViewport;
  const scale = viewport?.scale ?? 1;
  // 页面被缩放后可视视口尺寸是缩放后的值，按比例换算回布局视口尺寸
  if (viewport && Math.abs(scale - 1) > 0.01) {
    return {
      width: Math.round(viewport.width * scale),
      height: Math.round(viewport.height * scale),
    };
  }

  return {
    width: Math.round(viewport?.width ?? window.innerWidth ?? 0),
    height: Math.round(viewport?.height ?? window.innerHeight ?? 0),
  };
}

interface DesktopVideoPlayerProps {
  src: string;
  videoId?: string;
  poster?: string;
  onError?: (error: string) => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  initialTime?: number;
  shouldAutoPlay?: boolean;
  /** 返回上一页，用于播放器左上角的返回按钮 */
  onBack?: () => void;
  // Episode navigation props for auto-skip/auto-next
  totalEpisodes?: number;
  currentEpisodeIndex?: number;
  onNextEpisode?: () => void;
  isReversed?: boolean;
  // Danmaku props
  videoTitle?: string;
  episodeName?: string;
  isPremium?: boolean;
  // 全屏抽屉：选集与换源
  episodes?: Array<{ name?: string; url: string }> | null;
  onEpisodeSelect?: (index: number) => void;
  sources?: SourceInfo[];
  currentSource?: string;
  onSourceChange?: (source: SourceInfo) => void;
  onToggleReverse?: (reversed: boolean) => void;
  // Resolution callback
  onResolutionDetected?: (info: import('./hooks/useVideoResolution').VideoResolutionInfo) => void;
}

export function DesktopVideoPlayer({
  src,
  videoId,
  poster,
  onError,
  onTimeUpdate,
  initialTime = 0,
  shouldAutoPlay = false,
  onBack,
  totalEpisodes = 1,
  currentEpisodeIndex = 0,
  onNextEpisode,
  isReversed = false,
  videoTitle = '',
  episodeName = '',
  isPremium = false,
  episodes = null,
  onEpisodeSelect,
  sources,
  currentSource,
  onSourceChange,
  onToggleReverse,
  onResolutionDetected,
}: DesktopVideoPlayerProps) {
  const { refs, data, actions } = useDesktopPlayerState();
  const {
    fullscreenType: settingsFullscreenType,
    autoSkipIntro: settingsAutoSkipIntro,
    skipIntroSeconds: settingsSkipIntroSeconds,
    autoSkipOutro: settingsAutoSkipOutro,
    skipOutroSeconds: settingsSkipOutroSeconds,
  } = usePlayerSettings(isPremium);

  // 以规范化剧名作为跨源稳定的剧标识，换源后仍沿用同一份跳过设置，不同剧互不影响
  const normalizedShowTitle = videoTitle.trim().toLowerCase().replace(/\s+/g, '');
  const showKey = normalizedShowTitle ? `title:${normalizedShowTitle}` : videoId ? `id:${videoId}` : '';
  const readCurrentShowSkipSettings = React.useCallback(() => {
    const direct = readShowSkipSettings(showKey);
    if (direct) return direct;
    // 兼容旧缓存：此前按源视频 ID 或未规范化的标题存储
    const legacyKeys = [
      videoId ? `id:${videoId}` : '',
      videoTitle ? `title:${videoTitle}` : '',
    ].filter((key) => key && key !== showKey);
    for (const legacyKey of legacyKeys) {
      const legacy = readShowSkipSettings(legacyKey);
      if (legacy) {
        writeShowSkipSettings(showKey, legacy);
        return legacy;
      }
    }
    return null;
  }, [showKey, videoId, videoTitle]);
  const [showSkipCache, setShowSkipCache] = React.useState<{ showKey: string; settings: ShowSkipSettings } | null>(() => {
    const saved = readCurrentShowSkipSettings();
    return saved ? { showKey, settings: saved } : null;
  });
  // 切换剧的当次渲染直接读取新剧缓存，避免短暂回退到全局设置
  const activeShowSkipSettings = showSkipCache?.showKey === showKey
    ? showSkipCache.settings
    : readCurrentShowSkipSettings();
  const isIOS = useIsIOS();
  const isMobile = useIsMobile();
  const [viewportMetrics, setViewportMetrics] = React.useState<ViewportMetrics>(() => readViewportMetrics());
  const [seekStepSeconds, setSeekStepSeconds] = React.useState(DEFAULT_SEEK_STEP_SECONDS);
  const [webFullscreenSize, setWebFullscreenSize] = React.useState<WebFullscreenSize>(() => {
    if (typeof window === 'undefined') return 'full';
    const saved = localStorage.getItem(WEB_FULLSCREEN_SIZE_KEY);
    return saved === 'large' || saved === 'focused' || saved === 'full' ? saved : 'full';
  });

  // Detect actual video resolution
  const videoResolution = useVideoResolution(refs.videoRef);

  // Notify parent when resolution is detected
  React.useEffect(() => {
    if (videoResolution && onResolutionDetected) {
      onResolutionDetected(videoResolution);
    }
  }, [videoResolution, onResolutionDetected]);

  // Danmaku
  const { danmakuEnabled, comments: danmakuComments } = useDanmaku({
    videoTitle,
    episodeName,
    episodeIndex: currentEpisodeIndex,
  });

  const updateViewportMetrics = React.useCallback(() => {
    setViewportMetrics((current) => {
      const next = readViewportMetrics();
      if (current.width === next.width && current.height === next.height) {
        return current;
      }
      return next;
    });
  }, []);

  React.useEffect(() => {
    updateViewportMetrics();

    const visualViewport = window.visualViewport;
    window.addEventListener('resize', updateViewportMetrics);
    window.addEventListener('orientationchange', updateViewportMetrics);
    visualViewport?.addEventListener('resize', updateViewportMetrics);

    return () => {
      window.removeEventListener('resize', updateViewportMetrics);
      window.removeEventListener('orientationchange', updateViewportMetrics);
      visualViewport?.removeEventListener('resize', updateViewportMetrics);
    };
  }, [updateViewportMetrics]);

  // iOS 主屏 PWA 切到其它 App（例如回微信消息）再返回时，视口尺寸在恢复动画期间
  // 会短暂异常且可能不再派发 resize，导致全屏舞台停留在错误尺寸。
  // 页面重新可见/重新获得焦点后按帧与多次延时重新量取，覆盖这些不稳定的中间值。
  React.useEffect(() => {
    if (data.fullscreenMode !== 'window') return;

    let retryTimers: number[] = [];

    const resyncViewport = () => {
      retryTimers.forEach((timer) => window.clearTimeout(timer));
      retryTimers = [100, 300, 700, 1500].map((delay) =>
        window.setTimeout(updateViewportMetrics, delay)
      );
      updateViewportMetrics();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        resyncViewport();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', resyncViewport);
    window.addEventListener('focus', resyncViewport);

    // 下拉通知栏快捷回复时页面可能始终未离开前台，不会触发 visibilitychange，
    // 收起通知栏后用户首次触摸时补一次校正，及时纠正残留的异常尺寸
    const handleUserInteraction = () => updateViewportMetrics();
    window.addEventListener('touchstart', handleUserInteraction, { passive: true });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', resyncViewport);
      window.removeEventListener('focus', resyncViewport);
      window.removeEventListener('touchstart', handleUserInteraction);
      retryTimers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [data.fullscreenMode, updateViewportMetrics]);

  // Use user preference for fullscreen type, resolving 'auto' to device default
  // Auto Rules:
  // - Mobile: Window Fullscreen (Better for Danmaku/Controls)
  // - Desktop: Native Fullscreen (Better for PiP/Performance)
  const fullscreenType = settingsFullscreenType === 'auto'
    ? (isIOS ? 'window' : isMobile ? 'window' : 'native') // Treat all mobile as window for consistency if auto
    : settingsFullscreenType;

  const isLandscape = viewportMetrics.width > viewportMetrics.height;

  // Check if we need to force landscape (iOS + Fullscreen + Portrait)
  const shouldForceLandscape = data.fullscreenMode === 'window' && isIOS && !isLandscape;

  React.useEffect(() => {
    updateViewportMetrics();

    if (data.fullscreenMode !== 'window') return;

    const rafId = window.requestAnimationFrame(updateViewportMetrics);
    const timeoutId = window.setTimeout(updateViewportMetrics, 250);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
    };
  }, [data.fullscreenMode, src, updateViewportMetrics]);

  React.useEffect(() => {
    localStorage.setItem(WEB_FULLSCREEN_SIZE_KEY, webFullscreenSize);
  }, [webFullscreenSize]);

  React.useEffect(() => {
    const store = isPremium ? premiumModeSettingsStore : settingsStore;

    const syncSeekStep = () => {
      setSeekStepSeconds(store.getSettings().seekStepSeconds ?? DEFAULT_SEEK_STEP_SECONDS);
    };

    syncSeekStep();
    const unsubscribe = store.subscribe(syncSeekStep);
    return () => unsubscribe();
  }, [isPremium]);

  // Initialize HLS Player
  useHlsPlayer({
    videoRef: refs.videoRef,
    src,
    isPremium,
    autoPlay: shouldAutoPlay,
    playbackRate: data.playbackRate
  });

  const {
    videoRef,
    containerRef,
    moreMenuTimeoutRef,
  } = refs;

  const {
    isPlaying,
    currentTime,
    duration,
  } = data;

  const {
    setShowControls,
    setBufferedTime,
    setIsLoading,
  } = actions;

  // Reset loading state and show spinner when source changes
  React.useEffect(() => {
    setIsLoading(true);
    setBufferedTime(0);
  }, [src, setBufferedTime, setIsLoading]);

  const logic = useDesktopPlayerLogic({
    src,
    initialTime,
    shouldAutoPlay,
    onError,
    onTimeUpdate,
    refs,
    data,
    actions,
    fullscreenType,
    isForceLandscape: shouldForceLandscape,
    seekStepSeconds,
  });

  // 切换剧后加载该剧的缓存跳过设置并关闭抽屉；同一部剧切集/换源时保留设置
  React.useEffect(() => {
    setShowSkipCache((prev) => {
      if (prev?.showKey === showKey) return prev;
      const saved = readCurrentShowSkipSettings();
      return saved ? { showKey, settings: saved } : null;
    });
    actions.setShowSkipDrawer(false);
  }, [showKey, readCurrentShowSkipSettings, actions]);

  // 退出网页全屏时关闭抽屉
  React.useEffect(() => {
    if (data.fullscreenMode !== 'window') {
      actions.setShowSkipDrawer(false);
    }
  }, [data.fullscreenMode, actions]);

  // 退出全屏时关闭全屏抽屉
  React.useEffect(() => {
    if (data.fullscreenMode === 'none') {
      actions.setShowSpeedMenu(false);
      actions.setShowEpisodeDrawer(false);
      actions.setShowSourceDrawer(false);
    }
  }, [data.fullscreenMode, actions]);

  const activeSkipOverride = React.useMemo(() => {
    if (!activeShowSkipSettings) return null;
    return {
      autoSkipIntro: activeShowSkipSettings.skipIntroSeconds > 0,
      skipIntroSeconds: activeShowSkipSettings.skipIntroSeconds,
      autoSkipOutro: activeShowSkipSettings.skipOutroSeconds > 0,
      skipOutroSeconds: activeShowSkipSettings.skipOutroSeconds,
    };
  }, [activeShowSkipSettings]);

  // 抽屉展示：该剧未单独设置时回退到全局跳过设置（开关关闭视为 0 秒）
  const drawerSkipIntroSeconds = activeShowSkipSettings
    ? activeShowSkipSettings.skipIntroSeconds
    : (settingsAutoSkipIntro ? settingsSkipIntroSeconds : 0);
  const drawerSkipOutroSeconds = activeShowSkipSettings
    ? activeShowSkipSettings.skipOutroSeconds
    : (settingsAutoSkipOutro ? settingsSkipOutroSeconds : 0);

  // 保存当前剧的跳过设置到本地缓存，不修改全局设置
  const saveShowSkip = React.useCallback((partial: Partial<ShowSkipSettings>) => {
    const base = activeShowSkipSettings ?? {
      skipIntroSeconds: settingsAutoSkipIntro ? settingsSkipIntroSeconds : 0,
      skipOutroSeconds: settingsAutoSkipOutro ? settingsSkipOutroSeconds : 0,
    };
    const next = { ...base, ...partial };
    writeShowSkipSettings(showKey, next);
    setShowSkipCache({ showKey, settings: next });
  }, [activeShowSkipSettings, showKey, settingsAutoSkipIntro, settingsSkipIntroSeconds, settingsAutoSkipOutro, settingsSkipOutroSeconds]);

  const handleSkipIntroChange = React.useCallback((seconds: number) => {
    saveShowSkip({ skipIntroSeconds: clampSkipSeconds(seconds) });
  }, [saveShowSkip]);

  const handleSkipOutroChange = React.useCallback((seconds: number) => {
    saveShowSkip({ skipOutroSeconds: clampSkipSeconds(seconds) });
  }, [saveShowSkip]);

  const closeSkipDrawer = React.useCallback(() => {
    actions.setShowSkipDrawer(false);
  }, [actions]);

  // Auto-skip intro/outro and auto-next episode
  const { isTransitioningToNextEpisode } = useAutoSkip({
    videoRef,
    currentTime,
    duration,
    isPlaying,
    isPremium,
    totalEpisodes,
    currentEpisodeIndex,
    onNextEpisode,
    isReversed,
    src,
    skipOverride: activeSkipOverride,
  });

  // 倍速播放时缓冲不足则逐档降速，避免长时间转圈
  const showToastNotification = logic.showToastNotification;
  const handleAutoDowngrade = React.useCallback((nextRate: number) => {
    actions.setPlaybackRate(nextRate);
    showToastNotification(`网络跟不上，已自动降到 ${nextRate}x 播放`);
  }, [actions, showToastNotification]);

  useNetworkSpeedFallback({
    videoRef,
    playbackRate: data.playbackRate,
    isDraggingProgressRef: refs.isDraggingProgressRef,
    isTransitioningToNextEpisode,
    onDowngrade: handleAutoDowngrade,
  });

  // Sensitive stalling detection (e.g. video stuck but HTML5 state says playing)
  useStallDetection({
    videoRef,
    isPlaying: data.isPlaying,
    isDraggingProgressRef: refs.isDraggingProgressRef,
    setIsLoading: actions.setIsLoading,
    isTransitioningToNextEpisode
  });

  const {
    handleMouseMove,
    handleTouchToggleControls,
    togglePlay,
    handlePlay,
    handlePause,
    handleTimeUpdateEvent,
    handleLoadedMetadata,
    handleProgressEvent,
    handleVideoError,
  } = logic;

  const cycleWebFullscreenSize = React.useCallback(() => {
    setWebFullscreenSize((current) => {
      const currentIndex = WEB_FULLSCREEN_SIZE_ORDER.indexOf(current);
      return WEB_FULLSCREEN_SIZE_ORDER[(currentIndex + 1) % WEB_FULLSCREEN_SIZE_ORDER.length];
    });
  }, []);

  const webFullscreenStyle = React.useMemo<React.CSSProperties | undefined>(() => {
    if (data.fullscreenMode !== 'window') return undefined;
    if (viewportMetrics.width <= 0 || viewportMetrics.height <= 0) return undefined;

    const stageWidth = shouldForceLandscape ? viewportMetrics.height : viewportMetrics.width;
    const stageHeight = shouldForceLandscape ? viewportMetrics.width : viewportMetrics.height;

    return {
      ['--kvideo-viewport-width' as string]: `${viewportMetrics.width}px`,
      ['--kvideo-viewport-height' as string]: `${viewportMetrics.height}px`,
      ['--kvideo-stage-viewport-width' as string]: `${stageWidth}px`,
      ['--kvideo-stage-viewport-height' as string]: `${stageHeight}px`,
      ['--kvideo-web-scale' as string]: WEB_FULLSCREEN_SCALE[webFullscreenSize].toString(),
    };
  }, [data.fullscreenMode, shouldForceLandscape, viewportMetrics, webFullscreenSize]);

  const shouldHideCursor = shouldHidePlayerCursor({
    isFullscreen: data.isFullscreen,
    isPlaying: data.isPlaying,
    showControls: data.showControls,
    hasInteractiveOverlay: data.showSpeedMenu || data.showMoreMenu || data.showVolumeBar || data.showSkipDrawer || data.showEpisodeDrawer || data.showSourceDrawer,
  });

  const containerStyle = React.useMemo<React.CSSProperties>(() => ({
    ...(webFullscreenStyle ?? {}),
    cursor: shouldHideCursor ? 'none' : undefined,
  }), [webFullscreenStyle, shouldHideCursor]);

  const stageClassName = data.fullscreenMode === 'window'
    ? 'kvideo-stage kvideo-web-fullscreen-stage'
    : 'kvideo-stage absolute inset-0';

  // 存在下一集时在控制条显示「下一集」按钮（全屏，或移动端始终显示）
  const hasNextEpisode = Boolean(onNextEpisode) && totalEpisodes > 1;
  const showNextEpisode = hasNextEpisode && (data.isFullscreen || isMobile);

  // Mobile double-tap gesture for skip forward/backward
  // 双击切换播放后，同一次触摸序列末尾的 click 可能落在刚出现的中心播放按钮上，短暂忽略
  const overlayPlayGuardRef = React.useRef(0);

  const { handleTap } = useDoubleTap({
    onSingleTap: handleTouchToggleControls,
    onDoubleTapLeft: () => {
      logic.skipBackward();
      handleMouseMove(); // Reset 3s auto-hide timer
    },
    onDoubleTapRight: () => {
      logic.skipForward();
      handleMouseMove(); // Reset 3s auto-hide timer
    },
    // 双击中间区域切换播放/暂停，再次双击恢复
    onDoubleTapCenter: () => {
      overlayPlayGuardRef.current = Date.now();
      togglePlay();
    },
    onSkipContinueLeft: () => {
      logic.skipBackward();
      handleMouseMove();
    },
    onSkipContinueRight: () => {
      logic.skipForward();
      handleMouseMove();
    },
    isSkipModeActive: data.showSkipForwardIndicator || data.showSkipBackwardIndicator,
  });

  // 触摸手势绑定在播放器容器上，任何落点都能捕获；
  // 交互控件（按钮/进度条/控制条）上的触摸不参与手势判定
  const lastTouchAtRef = React.useRef(0);

  const handleContainerTap = React.useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    lastTouchAtRef.current = Date.now();
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, [role="slider"], [data-player-controls]')) return;
    handleTap(e);
  }, [handleTap]);

  // 触摸设备上的 click 由触摸手势统一处理，避免同一次操作触发两次播放状态切换
  const handleVideoClick = React.useCallback(() => {
    if (Date.now() - lastTouchAtRef.current < 600) return;
    togglePlay();
  }, [togglePlay]);

  // 中心播放按钮：双击刚切换完的 500ms 内忽略 click，避免同一次触摸把它又切回去
  const handleOverlayTogglePlay = React.useCallback(() => {
    if (Date.now() - overlayPlayGuardRef.current < 500) return;
    togglePlay();
  }, [togglePlay]);

  return (
    <div
      ref={containerRef}
      className={`kvideo-container relative aspect-video bg-black group ${data.fullscreenMode === 'window' ? `is-web-fullscreen web-size-${webFullscreenSize}` : ''
        } ${shouldForceLandscape ? 'force-landscape' : ''} overflow-hidden rounded-none sm:rounded-[var(--radius-2xl)]`}
      style={containerStyle}
      onMouseMove={() => { handleMouseMove(); }}
      onMouseLeave={() => isPlaying && setShowControls(false)}
      onTouchStart={handleContainerTap}
    >
      <div className={stageClassName}>
        {/* Clipping Wrapper for video and overlays - Restores the 'Liquid Glass' rounded look */}
        <div className={`absolute inset-0 overflow-hidden pointer-events-none ${data.fullscreenMode === 'window' ? 'rounded-none' : 'rounded-none sm:rounded-[var(--radius-2xl)]'
          }`}>
          <div className="absolute inset-0 pointer-events-auto">
          {/* Video Element */}
          <video
            ref={videoRef}
            className="w-full h-full object-contain"
            poster={poster}
            x-webkit-airplay="allow"
            playsInline={true} // Crucial for iOS custom fullscreen to work without native player taking over
            controls={false} // Explicitly disable native controls
            onPlay={handlePlay}
            onPause={handlePause}
            onTimeUpdate={handleTimeUpdateEvent}
            onLoadedMetadata={handleLoadedMetadata}
            onProgress={handleProgressEvent}
            onError={handleVideoError}
            onWaiting={() => setIsLoading(true)}
            onCanPlay={() => setIsLoading(false)}
            onClick={handleVideoClick}
            {...LEGACY_INLINE_VIDEO_PROPS} // Legacy iOS support
          />

          {/* Danmaku Canvas */}
          {danmakuEnabled && danmakuComments.length > 0 && (
            <DanmakuCanvas
              comments={danmakuComments}
              currentTime={currentTime}
              isPlaying={isPlaying}
              duration={duration}
            />
          )}

          <DesktopOverlayWrapper
            data={data}
            showControls={data.showControls}
            isFullscreen={data.isFullscreen}
            isRotated={shouldForceLandscape}
            onBack={onBack}
            onTogglePlay={handleOverlayTogglePlay}
            onSkipForward={logic.skipForward}
            onSkipBackward={logic.skipBackward}
            isTransitioningToNextEpisode={isTransitioningToNextEpisode}
            // More Menu Props
            showMoreMenu={data.showMoreMenu}
            isPremium={isPremium}
            isProxied={src.includes('/api/proxy')}
            onToggleMoreMenu={() => actions.setShowMoreMenu(!data.showMoreMenu)}
            onMoreMenuMouseEnter={() => {
              if (moreMenuTimeoutRef.current) {
                clearTimeout(moreMenuTimeoutRef.current);
                moreMenuTimeoutRef.current = null;
              }
            }}
            onMoreMenuMouseLeave={() => {
              if (moreMenuTimeoutRef.current) {
                clearTimeout(moreMenuTimeoutRef.current);
              }
              moreMenuTimeoutRef.current = setTimeout(() => {
                actions.setShowMoreMenu(false);
                moreMenuTimeoutRef.current = null;
              }, 800); // Increased timeout for better stability
            }}
            onCopyLink={logic.handleCopyLink}
            seekStepSeconds={seekStepSeconds}
            // 右上角快捷入口：画中画 + 全屏时的投屏
            isPiPSupported={data.isPiPSupported}
            onTogglePictureInPicture={logic.togglePictureInPicture}
            isCastAvailable={data.isCastAvailable}
            onShowCastMenu={logic.showCastMenu}
            isAirPlaySupported={data.isAirPlaySupported}
            onShowAirPlayMenu={logic.showAirPlayMenu}
            isWebFullscreen={data.fullscreenMode === 'window'}
            onToggleWebFullscreen={logic.toggleWindowFullscreen}
            webFullscreenSize={webFullscreenSize}
            onCycleWebFullscreenSize={cycleWebFullscreenSize}
            // Portal container
            containerRef={containerRef}
            // 全屏时左上角展示的视频名称与集数
            videoTitle={videoTitle}
            episodeName={episodeName}
            currentEpisodeIndex={currentEpisodeIndex}
          />

            <DesktopControlsWrapper
              src={src}
              data={data}
              logic={logic}
              refs={refs}
              onToggleSpeedMenu={() => {
                actions.setShowSpeedMenu(!data.showSpeedMenu);
                actions.setShowSkipDrawer(false);
                actions.setShowEpisodeDrawer(false);
                actions.setShowSourceDrawer(false);
              }}
              isRotated={shouldForceLandscape}
              hasNextEpisode={hasNextEpisode}
              showNextEpisode={showNextEpisode}
              onNextEpisode={onNextEpisode}
              onToggleSkipDrawer={() => {
                actions.setShowSkipDrawer(!data.showSkipDrawer);
                actions.setShowSpeedMenu(false);
                actions.setShowEpisodeDrawer(false);
                actions.setShowSourceDrawer(false);
              }}
              onToggleEpisodeDrawer={() => {
                actions.setShowEpisodeDrawer(!data.showEpisodeDrawer);
                actions.setShowSpeedMenu(false);
                actions.setShowSkipDrawer(false);
                actions.setShowSourceDrawer(false);
              }}
              onToggleSourceDrawer={() => {
                actions.setShowSourceDrawer(!data.showSourceDrawer);
                actions.setShowSpeedMenu(false);
                actions.setShowSkipDrawer(false);
                actions.setShowEpisodeDrawer(false);
              }}
              hasEpisodes={(episodes?.length ?? 0) > 0}
              hasSources={(sources?.length ?? 0) > 1}
            />
          </div>
        </div>
      </div>

      {/* 选集设置抽屉：全屏时点击选集按钮从右侧唤出 */}
      <EpisodeSettingsDrawer
        open={data.showEpisodeDrawer}
        onClose={() => actions.setShowEpisodeDrawer(false)}
        episodes={episodes ?? []}
        currentEpisodeIndex={currentEpisodeIndex}
        isReversed={isReversed}
        onSelect={(index) => onEpisodeSelect?.(index)}
        onToggleReverse={onToggleReverse}
      />

      {/* 换源设置抽屉：全屏时点击换源按钮从右侧唤出 */}
      <SourceSettingsDrawer
        open={data.showSourceDrawer}
        onClose={() => actions.setShowSourceDrawer(false)}
        sources={sources ?? []}
        currentSource={currentSource}
        currentSourceVideoId={videoId}
        onSourceChange={(source) => onSourceChange?.(source)}
      />

      {/* 播放速度设置抽屉：全屏时点击倍速按钮从右侧唤出 */}
      <SpeedSettingsDrawer
        open={data.showSpeedMenu}
        onClose={() => actions.setShowSpeedMenu(false)}
        playbackRate={data.playbackRate}
        speeds={PLAYBACK_SPEEDS}
        onSpeedChange={logic.changePlaybackSpeed}
      />

      {/* 片头/片尾设置抽屉：网页全屏时从右侧唤出 */}
      {data.fullscreenMode === 'window' && (
        <SkipSettingsDrawer
          open={data.showSkipDrawer}
          onClose={closeSkipDrawer}
          skipIntroSeconds={drawerSkipIntroSeconds}
          skipOutroSeconds={drawerSkipOutroSeconds}
          currentTime={data.currentTime}
          duration={data.duration}
          onSkipIntroChange={handleSkipIntroChange}
          onSkipOutroChange={handleSkipOutroChange}
        />
      )}
    </div>
  );
}
