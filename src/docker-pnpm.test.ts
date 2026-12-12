import fs from 'node:fs'
import path from 'node:path'

function read(file: string): string {
  return fs.readFileSync(path.join(process.cwd(), file), 'utf8')
}

function match(text: string, pattern: RegExp, name: string): string {
  const found = pattern.exec(text)?.[1]
  if (found === undefined) {
    throw new Error(`Could not find the pnpm version in ${name}`)
  }
  return found
}

describe('pnpm version pins', () => {
  const packageManager = match(
    read('package.json'),
    /"packageManager":\s*"pnpm@(\d+\.\d+\.\d+)/,
    'package.json'
  )

  it('uses the packageManager version in the Dockerfile image tag', () => {
    const tag = match(
      read('Dockerfile'),
      /^FROM ghcr\.io\/pnpm\/pnpm:(\d+\.\d+\.\d+)-alpine AS pnpm$/m,
      'Dockerfile'
    )
    expect(tag).toBe(packageManager)
  })

  it('uses the packageManager version in the devcontainer', () => {
    const version = match(
      read('.devcontainer/devcontainer.json'),
      /npm install -g pnpm@(\d+\.\d+\.\d+)/,
      'devcontainer.json'
    )
    expect(version).toBe(packageManager)
  })
})
