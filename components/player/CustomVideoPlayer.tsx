'use client';

import { DesktopVideoPlayer } from './DesktopVideoPlayer';
import type { SourceInfo } from './EpisodeList';


interface CustomVideoPlayerProps {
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

/**
 * Smart Video Player that renders different versions based on device
 * - Mobile/Tablet: Optimized touch controls, double-tap gestures, orientation lock
 * - Desktop: Full-featured player with hover interactions
 */
export function CustomVideoPlayer(props: CustomVideoPlayerProps) {
  return <DesktopVideoPlayer {...props} />;
}
