// 冷缓存时先用与 `vite` 完全相同的命令启动一次并完成依赖预打包，
// 避免 Tauri 窗口在 Vite 仍在 bundling 时加载页面导致连接中断。
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

const base = 'http://127.0.0.1:5173'

if (existsSync('node_modules/.vite/deps/_metadata.json')) process.exit(0)

const child = spawn('node_modules/.bin/vite', [], { stdio: 'ignore' })
const exited = new Promise((resolve) => child.on('exit', resolve))

async function warmServer() {
  for (let i = 0; i < 100; i++) {
    try {
      const entryResponse = await fetch(`${base}/src/main.tsx`)
      if (!entryResponse.ok) throw new Error(`Vite returned ${entryResponse.status} for the app entry`)
      const code = await entryResponse.text()
      const deps = [...code.matchAll(/["'](\/node_modules\/\.vite\/deps\/[^"']+)["']/g)].map((m) => m[1])
      const responses = await Promise.allSettled(deps.map(async (dependency) => {
        const response = await fetch(base + dependency)
        if (!response.ok) throw new Error(`Vite returned ${response.status} for ${dependency}`)
        await response.arrayBuffer()
      }))
      if (responses.some((response) => response.status === 'rejected')) {
        throw new Error('Vite restarted while preparing dependencies')
      }
      return
    } catch {
      // Vite restarts its optimizer the first time it discovers dependencies.
      // Retry the entry too, since that restart may change the dependency URLs.
      await new Promise((r) => setTimeout(r, 200))
    }
  }
  throw new Error('Vite dev server did not finish preparing dependencies')
}

try {
  await warmServer()
} finally {
  child.kill('SIGTERM')
  await exited
}
