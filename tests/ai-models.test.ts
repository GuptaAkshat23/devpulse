import { APICallError } from 'ai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateReview } from '@/lib/ai-models'

const REVIEW = { summary: 'Adds auth', riskLevel: 'low', riskReason: '', reviewPoints: [], positives: [] }

const { generateText } = vi.hoisted(() => ({ generateText: vi.fn() }))
vi.mock('ai', async (original) => ({ ...(await original<typeof import('ai')>()), generateText }))

const quotaError = () =>
  new APICallError({ message: 'quota', url: '', requestBodyValues: {}, statusCode: 429 })

const modelsUsed = () => generateText.mock.calls.map(([options]) => options.model.modelId)

beforeEach(() => {
  generateText.mockReset().mockResolvedValue({ text: JSON.stringify(REVIEW) })
  vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'google-key')
  vi.stubEnv('GROQ_API_KEY', 'groq-key')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('generateReview', () => {
  it('uses Gemini for public repos', async () => {
    expect(await generateReview('system', 'diff', false)).toEqual(REVIEW)
    expect(modelsUsed()).toEqual(['gemini-helium'])
  })

  it('never sends private code to Gemini, even when Groq fails', async () => {
    generateText.mockRejectedValue(quotaError())
    await expect(generateReview('system', 'diff', true)).rejects.toMatchObject({ status: 429 })
    expect(modelsUsed()).toEqual(['openai/gpt-oss-120b'])
  })

  it('refuses private repos when only Gemini is set up', async () => {
    vi.stubEnv('GROQ_API_KEY', '')
    await expect(generateReview('system', 'diff', true)).rejects.toMatchObject({ status: 503 })
    expect(generateText).not.toHaveBeenCalled()
  })

  it.each([
    ['hits its limit', () => generateText.mockRejectedValueOnce(quotaError())],
    ['returns an invalid review', () => generateText.mockResolvedValueOnce({ text: 'sorry' })],
  ])('falls back to Groq when Gemini %s', async (_, failOnce) => {
    failOnce()
    expect(await generateReview('system', 'diff', false)).toEqual(REVIEW)
    expect(modelsUsed()).toEqual(['gemini-helium', 'openai/gpt-oss-120b'])
  })

  it('works for public repos with only a Groq key', async () => {
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', '')
    await generateReview('system', 'diff', false)
    expect(modelsUsed()).toEqual(['openai/gpt-oss-120b'])
  })
})
