import { NextResponse } from 'next/server';

export const runtime = 'edge';

/** 单次上游请求超时：境外边缘节点到豆瓣的跨境链路慢，缩短超时避免首屏长时间转圈 */
const UPSTREAM_TIMEOUT_MS = 3000;
/** 上游最多尝试次数（含首次） */
const MAX_ATTEMPTS = 2;
/** 两次尝试之间的间隔 */
const RETRY_DELAY_MS = 400;
/** 豆瓣支持的排序方式：recommend 综合热度、time 最新、rank 评分优先 */
const ALLOWED_SORTS = new Set(['recommend', 'time', 'rank']);

/** 新版影视列表接口支持的资源类型 */
const RECENT_HOT_ENDPOINTS = new Set(['movie', 'tv']);
/** 新版接口必须携带该 Referer，缺失会返回 400 */
const RECENT_HOT_REFERER = 'https://movie.douban.com/tv/';

/**
 * 浏览器直连优先使用的豆瓣图片域名。
 * 部分图片域名对无 Referer 请求会返回 418，统一指向 img1 让浏览器先尝试直连，
 * 失败后由前端自动切换到站内图片代理兜底（代理会带上豆瓣 Referer 并轮询镜像域名）。
 */
const DIRECT_IMAGE_HOST = 'img1.doubanio.com';

/** 把豆瓣海报尺寸路径统一改成 s_ratio_poster 小图，减小传输体积 */
function toSmallPosterUrl(rawCover: string): string {
  return rawCover.replace(/\/view\/photo\/[a-z]+_ratio_poster\//, '/view/photo/s_ratio_poster/');
}

/** 把豆瓣图片域名改成浏览器直连用的域名 */
function toDirectImageUrl(rawCover: string): string {
  try {
    const url = new URL(rawCover);
    if (!/^img\d+\.doubanio\.com$/.test(url.hostname)) return rawCover;
    url.hostname = DIRECT_IMAGE_HOST;
    return url.toString();
  } catch {
    return rawCover;
  }
}

/** 生成站内代理兜底地址（同样使用 s_ratio_poster 小图） */
function buildProxyImageUrl(rawCover: string): string {
  const smallCover = toSmallPosterUrl(rawCover);
  return `/api/douban/image?v=3&url=${encodeURIComponent(smallCover)}`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 请求豆瓣接口：网络异常与 5xx 视为暂时性失败，重试一次 */
async function fetchUpstream(url: string, referer = 'https://movie.douban.com/'): Promise<Response> {
  let lastError: unknown = new Error('Douban API request failed');

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          'Referer': referer,
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        // 保留边缘缓存：豆瓣对高频回源会限流甚至挂起，缓存命中时首屏才能稳定秒开。
        // TTL 不宜过长，避免限流时的空结果长期固化；超时与重试作为未命中时的兜底。
        cf: { cacheEverything: true, cacheTtl: 300 },
      } as RequestInit & { cf: { cacheEverything: boolean; cacheTtl: number } });

      if (response.status >= 500 && attempt < MAX_ATTEMPTS) {
        await delay(RETRY_DELAY_MS);
        continue;
      }

      return response;
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS) {
        await delay(RETRY_DELAY_MS);
      }
    }
  }

  throw lastError;
}

/**
 * 取 Cloudflare 边缘缓存。
 * Pages Functions 生成的响应不会自动进入边缘缓存（Cache-Control 只影响浏览器），
 * 必须显式读写 Cache API，否则每次首屏都要跨境回源豆瓣，海外节点很慢。
 * 本地 Node 环境没有全局 caches，返回 null 时退化为不缓存。
 */
function getEdgeCache(): Cache | null {
  try {
    const cacheStorage = (globalThis as { caches?: { default?: Cache } }).caches;
    return cacheStorage?.default ?? null;
  } catch {
    return null;
  }
}

/** 把成功的响应写入边缘缓存；写入失败不影响本次返回，只会在下次请求时再回源一次 */
async function putEdgeCache(cache: Cache | null, cacheKey: Request | null, response: Response): Promise<void> {
  if (!cache || !cacheKey) return;

  try {
    await cache.put(cacheKey, response.clone());
  } catch {
    // 忽略缓存写入异常
  }
}

interface RecentHotItem {
  id?: unknown;
  title?: unknown;
  pic?: { large?: unknown; normal?: unknown };
  rating?: { value?: unknown };
  episodes_info?: unknown;
}

/** 把新版接口条目转换成本地前端沿用的 { id, title, cover, rate, url } 结构 */
function mapRecentHotItem(item: RecentHotItem) {
  const id = typeof item.id === 'string' ? item.id : String(item.id ?? '');
  const rawCover =
    typeof item.pic?.large === 'string'
      ? item.pic.large
      : typeof item.pic?.normal === 'string'
        ? item.pic.normal
        : '';
  const ratingValue = typeof item.rating?.value === 'number' ? item.rating.value : 0;

  return {
    id,
    title: typeof item.title === 'string' ? item.title : '',
    // 直连所有地址改为 img1 优先直连，失败时由前端回退到站内代理
    cover: rawCover ? toDirectImageUrl(toSmallPosterUrl(rawCover)) : '',
    fallbackCover: rawCover ? buildProxyImageUrl(rawCover) : '',
    rate: ratingValue > 0 ? String(ratingValue) : '',
    url: `https://movie.douban.com/subject/${id}/`,
    episodes_info: typeof item.episodes_info === 'string' ? item.episodes_info : '',
  };
}

/** 请求新版影视列表接口（新版豆瓣影视页在用，分类比旧接口的 tag 匹配准确） */
async function handleRecentHot(
  endpoint: string,
  searchParams: URLSearchParams,
  pageLimit: string,
  pageStart: string,
  cache: Cache | null,
  cacheKey: Request | null
) {
  const category = searchParams.get('category') || '热门';
  const type = searchParams.get('type') || '全部';

  try {
    const url = `https://m.douban.com/rexxar/api/v2/subject/recent_hot/${endpoint}?start=${pageStart}&limit=${pageLimit}&category=${encodeURIComponent(category)}&type=${encodeURIComponent(type)}&include_short_drama=true`;

    const response = await fetchUpstream(url, RECENT_HOT_REFERER);

    if (!response.ok) {
      throw new Error(`Douban recent_hot returned ${response.status}`);
    }

    const data = await response.json();
    const items: RecentHotItem[] = Array.isArray(data.items) ? data.items : [];
    const subjects = items.map(mapRecentHotItem);
    const hasSubjects = subjects.length > 0;

    const jsonResponse = NextResponse.json(
      {
        subjects,
        total: typeof data.total === 'number' ? data.total : subjects.length,
      },
      {
        headers: {
          // 与旧接口一致：空结果多为限流抖动，不缓存，避免持续显示「暂无内容」
          // s-maxage 同时决定 Cache API 的边缘存储时长，5 分钟可让发版后尽快换用新数据
          'Cache-Control': hasSubjects
            ? 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600'
            : 'no-store',
          'Netlify-Vary': 'query',
        },
      }
    );

    if (hasSubjects) {
      await putEdgeCache(cache, cacheKey, jsonResponse);
    }

    return jsonResponse;
  } catch (error) {
    console.error('Douban recent_hot error:', error);
    return NextResponse.json(
      { subjects: [], error: 'Failed to fetch recommendations', retryable: true },
      {
        status: 503,
        headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' },
      }
    );
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const pageLimit = searchParams.get('page_limit') || '20';
  const pageStart = searchParams.get('page_start') || '0';

  const cache = getEdgeCache();
  const cacheKey = cache ? new Request(request.url, { method: 'GET' }) : null;

  // 命中边缘缓存直接返回：首屏和其他用户访问同一栏目时不再跨境回源豆瓣
  if (cache && cacheKey) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const headers = new Headers(cached.headers);
        headers.set('X-Douban-Cache', 'hit');
        return new Response(cached.body, { status: cached.status, headers });
      }
    } catch {
      // 缓存读取失败时退化为直接回源
    }
  }

  // 首页固定栏目走新版接口；未带 endpoint 的动态标签请求继续走旧接口
  const endpoint = searchParams.get('endpoint');
  if (endpoint && RECENT_HOT_ENDPOINTS.has(endpoint)) {
    return handleRecentHot(endpoint, searchParams, pageLimit, pageStart, cache, cacheKey);
  }

  const tag = searchParams.get('tag') || '热门';
  const type = searchParams.get('type') || 'movie'; // movie or tv
  // 白名单校验：豆瓣对无效 sort 会返回空数组，不能把任意值透传给上游
  const sortParam = searchParams.get('sort') || 'recommend';
  const sort = ALLOWED_SORTS.has(sortParam) ? sortParam : 'recommend';

  try {
    const url = `https://movie.douban.com/j/search_subjects?type=${type}&tag=${encodeURIComponent(tag)}&sort=${sort}&page_limit=${pageLimit}&page_start=${pageStart}`;

    const response = await fetchUpstream(url);

    if (!response.ok) {
      throw new Error(`Douban API returned ${response.status}`);
    }

    const data = await response.json();
    const subjects = Array.isArray(data.subjects) ? data.subjects : [];
    const hasSubjects = subjects.length > 0;

    // 转换图片链接：与新版接口保持一致，直连 img1 优先、站内代理兜底
    if (hasSubjects) {
      data.subjects = subjects.map((item: Record<string, unknown>) => {
        const rawCover = typeof item.cover === 'string' ? item.cover : '';
        if (!rawCover) return item;

        return {
          ...item,
          cover: toDirectImageUrl(toSmallPosterUrl(rawCover)),
          fallbackCover: buildProxyImageUrl(rawCover),
        };
      });
    }

    const jsonResponse = NextResponse.json(data, {
      headers: {
        // 允许 CDN 与浏览器缓存以提升首屏速度；同时声明 query 参与缓存键，
        // 避免不同标签共用同一份缓存导致数据串位。
        // 空结果（多为豆瓣限流/抖动）不缓存，否则一次失败会让该标签持续显示「暂无内容」
        'Cache-Control': hasSubjects
          ? 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600'
          : 'no-store',
        'Netlify-Vary': 'query',
      },
    });

    if (hasSubjects) {
      await putEdgeCache(cache, cacheKey, jsonResponse);
    }

    return jsonResponse;
  } catch (error) {
    console.error('Douban API error:', error);
    // 503 + retryable：与「确实没有数据」区分开，前端据此保留分页状态并在稍后重试
    return NextResponse.json(
      { subjects: [], error: 'Failed to fetch recommendations', retryable: true },
      {
        status: 503,
        headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' },
      }
    );
  }
}
