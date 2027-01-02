#!/usr/bin/env node

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const mode = process.argv[2];
const forwardedArgs = process.argv.slice(3);
const validModes = new Set(['dev', 'start']);

if (!validModes.has(mode)) {
  console.error('Usage: node scripts/next-with-lan-access.mjs <dev|start> [next args...]');
  process.exit(1);
}

function isTruthyEnv(value) {
  if (!value) {
    return false;
  }

  return ['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable'].includes(
    value.trim().toLowerCase()
  );
}

/**
 * Node 的原生 fetch 只有启用 NODE_USE_ENV_PROXY 后才会读取代理变量，
 * 而 Next.js 要等 Node 启动完成后才会加载 .env.local，届时已经来不及启用。
 * 这里提前把本地代理配置注入子进程环境，让 next dev/start 里的豆瓣请求能走本机代理。
 */
const PROXY_ENV_KEYS = new Set([
  'NODE_USE_ENV_PROXY',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NO_PROXY',
  'http_proxy',
  'https_proxy',
  'all_proxy',
  'no_proxy',
]);

function loadLocalProxyEnv() {
  const envLocalPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envLocalPath)) {
    return {};
  }

  const proxyEnv = {};
  const lines = fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match || !PROXY_ENV_KEYS.has(match[1])) continue;

    let value = match[2].trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }

    proxyEnv[match[1]] = value;
  }

  return proxyEnv;
}

const localProxyEnv = loadLocalProxyEnv();
const lanAccessEnabled = isTruthyEnv(
  process.env.ALLOW_LAN_ACCESS ?? process.env.NEXT_PUBLIC_ALLOW_LAN_ACCESS
);
const hostname = process.env.HOSTNAME || process.env.NEXT_HOSTNAME || (lanAccessEnabled ? '0.0.0.0' : 'localhost');
const args = [mode, '--port', process.env.PORT || '3000'];

if (hostname) {
  args.push('--hostname', hostname);
}

args.push(...forwardedArgs);

const child = spawn('next', args, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...localProxyEnv,
    ...process.env,
  },
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 0);
});
