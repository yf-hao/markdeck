// 冷缓存时先用与 `vite` 完全相同的命令启动一次并完成依赖预打包，
// 避免 Tauri 窗口在 Vite 仍在 bundling 时加载页面导致连接中断。
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

const base = 'http://127.0.0.1:5173'

if (existsSync('node_modules/.vite/deps/_metadata.json')) process.exit(0)

const child = spawn('node_modules/.bin/vite', [], { stdio: 'ignore' })
const exited = new Promise((resolve) => child.on('exit', resolve))

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      return await (await fetch(`${base}/src/main.tsx`)).text()
    } catch {
      await new Promise((r) => setTimeout(r, 200))
    }
  }
  throw new Error('Vite dev server did not start')
}

try {
  const code = await waitForServer()
  const deps = [...code.matchAll(/["'](\/node_modules\/\.vite\/deps\/[^"']+)["']/g)].map((m) => m[1])
  await Promise.all(deps.map((d) => fetch(base + d).then((r) => r.arrayBuffer())))
} finally {
  child.kill('SIGTERM')
  await exited
}
