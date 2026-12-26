import { describe, expect, it } from 'vitest'
import { parseAIReview } from '@/lib/ai-review'
import { formatDiffForAI, type PRFile } from '@/lib/github-diff'

const file = (filename: string, patch: string | null): PRFile => ({
  filename,
  status: 'modified',
  additions: 1,
  deletions: 1,
  patch,
})

describe('parseAIReview', () => {
  it('accepts fenced JSON, odd casing and missing lists', () => {
    const reply = '```json\n{"summary":"Adds auth","riskLevel":"Low"}\n```'
    expect(parseAIReview(reply)).toEqual({
      summary: 'Adds auth',
      riskLevel: 'low',
      riskReason: '',
      reviewPoints: [],
      positives: [],
    })
  })

  it.each(['not json', '{broken}', '{"summary":"x","riskLevel":"severe"}', '{}'])(
    'rejects %s',
    (reply) => expect(parseAIReview(reply)).toBeNull()
  )
})

describe('formatDiffForAI', () => {
  it('sends the start of a file that is too long', () => {
    const diff = formatDiffForAI([file('big.ts', '+'.repeat(7000))])
    expect(diff).toContain('### big.ts')
    expect(diff).toContain('+'.repeat(5000))
    expect(diff).toContain('diff truncated')
    expect(diff.length).toBeLessThan(6100)
  })

  it('includes small files whole', () => {
    const diff = formatDiffForAI([file('a.ts', '+a'), file('image.png', null), file('b.ts', '+b')])
    expect(diff).toContain('+a')
    expect(diff).toContain('+b')
    expect(diff).not.toContain('truncated')
  })
})
