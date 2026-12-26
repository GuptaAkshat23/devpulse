import { getOctokit } from '@/lib/github'
import { toGitHubError } from '@/lib/github-errors'

/**
 * A single file's changes within a PR diff.
 */
export type PRFile = {
  filename: string
  status: 'added' | 'modified' | 'removed' | 'renamed'
  additions: number
  deletions: number
  patch: string | null
}

/**
 * Fetches the list of files changed in a PR with their diffs.
 * Uses REST API — GitHub GraphQL doesn't expose raw diffs.
 */
export async function getPRDiff(
  accessToken: string,
  owner: string,
  repo: string,
  prNumber: number
): Promise<PRFile[]> {
  const octokit = getOctokit(accessToken)

  try {
    const { data } = await octokit.rest.pulls.listFiles({
      owner,
      repo,
      pull_number: prNumber,
      per_page: 30,
    })

    return data.map((file) => ({
      filename: file.filename,
      status: file.status as PRFile['status'],
      additions: file.additions,
      deletions: file.deletions,
      patch: file.patch ?? null,
    }))
  } catch (error) {
    throw toGitHubError(error)
  }
}

/**
 * Whether a repo is private. Asked on every review rather than cached,
 * because it decides which AI provider may see the code.
 */
export async function isPrivateRepo(
  accessToken: string,
  owner: string,
  repo: string
): Promise<boolean> {
  try {
    const { data } = await getOctokit(accessToken).rest.repos.get({ owner, repo })
    return data.private
  } catch (error) {
    throw toGitHubError(error)
  }
}

/**
 * Converts PR files into a single diff string for the AI.
 * Truncated to ~6000 chars to stay within token limits.
 */
export function formatDiffForAI(files: PRFile[]): string {
  const MAX_CHARS = 6000
  let output = ''

  for (const file of files) {
    if (!file.patch) continue

    const header = `
### ${file.filename} (${file.status})
+${file.additions} -${file.deletions}
\`\`\`diff
`
    const footer = '\n```\n'
    const room = MAX_CHARS - output.length - header.length - footer.length

    if (file.patch.length > room) {
      // Send as much of this file as fits rather than dropping it entirely
      if (room > 0) output += header + file.patch.slice(0, room) + footer
      output += '\n... (diff truncated for length)'
      break
    }

    output += header + file.patch + footer
  }

  return output || 'No diff available'
}