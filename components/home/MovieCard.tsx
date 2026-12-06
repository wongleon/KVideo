/**
 * MovieCard - Individual movie card component
 * Displays movie poster, title, and rating
 */

import { memo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Icons } from '@/components/ui/Icon';

interface DoubanMovie {
  id: string;
  title: string;
  cover: string;
  /** 直连图片失败时回退的代理地址 */
  fallbackCover?: string;
  rate: string;
  url: string;
}

interface MovieCardProps {
  movie: DoubanMovie;
  onMovieClick: (movie: DoubanMovie) => void;
  /** 是否允许 Next.js 预取该链接；列表只对首屏前若干张开启 */
  prefetch?: boolean;
}

export const MovieCard = memo(function MovieCard({ movie, onMovieClick, prefetch = true }: MovieCardProps) {
  const [imageError, setImageError] = useState(false);
  const [fallbackError, setFallbackError] = useState(false);
  // 直连豆瓣图片 CDN 失败后是否已切换到代理地址
  const [usingProxy, setUsingProxy] = useState(false);
  const imageSrc = usingProxy && movie.fallbackCover ? movie.fallbackCover : movie.cover;
  // 点击后立即给出「正在打开」反馈：导航要等 RSC 请求返回，没有反馈会像点了没反应
  const [isOpening, setIsOpening] = useState(false);

  return (
    <Link
      href={`/search?q=${encodeURIComponent(movie.title)}`}
      prefetch={prefetch}
      onClick={(e) => {
        // Allow default behavior for modifier keys (new tab, etc.)
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

        e.preventDefault();
        onMovieClick(movie);
      }}
      onPointerDown={() => setIsOpening(true)}
      onPointerCancel={() => setIsOpening(false)}
      aria-busy={isOpening}
      data-focusable
      className={`group block cursor-pointer md:hover:translate-y-[-2px] transition-[transform,opacity] duration-200 ease-out ${isOpening ? 'opacity-60' : 'opacity-100'}`}
      style={{
        position: 'relative',
        zIndex: 1
      }}
      onMouseEnter={(e) => (e.currentTarget.style.zIndex = '2')}
      onMouseLeave={(e) => (e.currentTarget.style.zIndex = '1')}
    >
      <Card hover={false} className="p-0! relative overflow-hidden border-0! rounded-xl! shadow-[0_2px_8px_var(--shadow-color)] md:hover:shadow-[0_8px_24px_var(--shadow-color)] transition-shadow duration-200 ease-out" blur={false}>
        {/* 海报 */}
        <div className="relative aspect-[5/8] bg-[var(--glass-bg)]">
          {!imageError ? (
            <Image
              src={imageSrc}
              alt={movie.title}
              fill
              className="object-cover transition-transform duration-300 md:group-hover:scale-105"
              sizes="(max-width: 768px) 50vw, (max-width: 1024px) 25vw, 20vw"
              loading="lazy"
              unoptimized
              referrerPolicy="no-referrer"
              onError={() => {
                // 直连图失败先回退代理，代理也失败才显示占位图
                if (!usingProxy && movie.fallbackCover) {
                  setUsingProxy(true);
                  return;
                }
                setImageError(true);
              }}
            />
          ) : !fallbackError ? (
            <Image
              src="/placeholder-poster.svg"
              alt={movie.title}
              fill
              className="object-cover"
              sizes="(max-width: 768px) 50vw, (max-width: 1024px) 25vw, 20vw"
              unoptimized
              onError={() => setFallbackError(true)}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-[var(--glass-bg)]">
              <p className="text-sm text-[var(--text-muted)]">暂无图片</p>
            </div>
          )}
          {isOpening && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/20">
              <span
                aria-hidden
                className="h-8 w-8 animate-spin rounded-full border-2 border-white/80 border-t-transparent"
              />
            </div>
          )}
          {movie.rate && parseFloat(movie.rate) > 0 && (
            <div
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation(); // 阻止事件冒泡，防止触发外层卡片的搜索点击
                window.open(movie.url, '_blank', 'noopener,noreferrer');
              }}
              title="在豆瓣中查看"
              className="absolute top-2 right-2 bg-black/80 md:hover:bg-black/90 px-2.5 py-1.5 flex items-center gap-1.5 rounded-[var(--radius-full)] z-20 md:hover:scale-105 transition-all shadow-md"
            >
              <Icons.Star size={12} className="text-yellow-400 fill-yellow-400" />
              <span className="text-xs font-bold text-white">
                {movie.rate}
              </span>
            </div>
          )}
        </div>
      </Card>
      {/* 名称：放在卡片外部，与海报左对齐 */}
      <div className="pt-2">
        <h3 className="font-semibold text-sm text-left text-[var(--text-color)] line-clamp-2 md:group-hover:text-[var(--accent-color)] transition-colors">
          {movie.title}
        </h3>
      </div>
    </Link>
  );
});
