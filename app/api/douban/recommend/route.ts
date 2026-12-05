import { NextResponse } from 'next/server';

export const runtime = 'edge';

/** 单次上游请求超时：豆瓣在部分边缘节点会挂起数十秒，缩短超时后重试，避免整页长时间等待 */
const UPSTREAM_TIMEOUT_MS = 4000;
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
    // v=3：与旧接口一致，走图片代理并沿用现有缓存键版本
    cover: rawCover ? `/api/douban/image?v=3&url=${encodeURIComponent(rawCover)}` : '',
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
  pageStart: string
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

    return NextResponse.json(
      {
        subjects,
        total: typeof data.total === 'number' ? data.total : subjects.length,
      },
      {
        headers: {
          // 与旧接口一致：空结果多为限流抖动，不缓存，避免持续显示「暂无内容」
          'Cache-Control': hasSubjects
            ? 'public, max-age=300, s-maxage=86400, stale-while-revalidate=3600'
            : 'no-store',
          'Netlify-Vary': 'query',
        },
      }
    );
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

  // 首页固定栏目走新版接口；未带 endpoint 的动态标签请求继续走旧接口
  const endpoint = searchParams.get('endpoint');
  if (endpoint && RECENT_HOT_ENDPOINTS.has(endpoint)) {
    return handleRecentHot(endpoint, searchParams, pageLimit, pageStart);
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

    // 转换图片链接使用代理
    if (hasSubjects) {
      data.subjects = subjects.map((item: Record<string, unknown>) => ({
        ...item,
        // v=3：绕过历史缓存。旧版本会在豆瓣返回占位图时把错误内容缓存数月，
        // 升级版本号可让 Service Worker、浏览器和边缘缓存同时换用新的缓存键，立即生效。
        cover:
          typeof item.cover === 'string'
            ? `/api/douban/image?v=3&url=${encodeURIComponent(item.cover)}`
            : item.cover,
      }));
    }

    return NextResponse.json(data, {
      headers: {
        // 允许 CDN 与浏览器缓存以提升首屏速度；同时声明 query 参与缓存键，
        // 避免不同标签共用同一份缓存导致数据串位。
        // 空结果（多为豆瓣限流/抖动）不缓存，否则一次失败会让该标签持续显示「暂无内容」
        'Cache-Control': hasSubjects
          ? 'public, max-age=300, s-maxage=86400, stale-while-revalidate=3600'
          : 'no-store',
        'Netlify-Vary': 'query',
      },
    });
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
