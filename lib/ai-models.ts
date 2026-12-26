import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createGroq } from '@ai-sdk/groq'
import { APICallError, generateText } from 'ai'
import { parseAIReview, type AIReviewResult } from '@/lib/ai-review'

const google = createGoogleGenerativeAI()
const groq = createGroq()

const GEMINI = {
  name: 'Gemini',
  model: google('gemini-helium'),
  hasKey: () => !!process.env.GOOGLE_GENERATIVE_AI_API_KEY,
}
const GROQ = {
  name: 'Groq',
  model: groq('openai/gpt-oss-120b'),
  hasKey: () => !!process.env.GROQ_API_KEY,
}

const TIMEOUT_MS = 40_000

/** Thrown when no model could review the PR. The message is safe to show. */
export class AIReviewError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'AIReviewError'
    this.status = status
  }
}

/**
 * Reviews a diff with Gemini, falling back to Groq if Gemini fails.
 * Google may use free tier prompts to improve its products, so code from
 * private repos must only ever go to Groq.
 */
export async function generateReview(
  system: string,
  prompt: string,
  isPrivate: boolean
): Promise<AIReviewResult> {
  const providers = (isPrivate ? [GROQ] : [GEMINI, GROQ]).filter((p) => p.hasKey())
  if (providers.length === 0) {
    throw new AIReviewError(
      isPrivate
        ? 'Reviews of private repos need a Groq API key, and none is set up.'
        : 'AI reviews need a Gemini or Groq API key, and none is set up.',
      503
    )
  }

  let failure = new AIReviewError('AI review failed. Try again later.', 502)

  for (const { name, model } of providers) {
    try {
      const { text } = await generateText({
        model,
        system,
        prompt,
        // Retrying a used-up quota only delays the fallback
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(TIMEOUT_MS),
        // Gemini's default level, high, can outlast the timeout. Groq ignores this.
        providerOptions: { google: { thinkingConfig: { thinkingLevel: 'medium' } } },
      })
      const review = parseAIReview(text)
      if (review) return review

      console.error(`AI review: ${name} returned an invalid review`)
      failure = new AIReviewError('AI returned an invalid review', 502)
    } catch (error) {
      console.error(`AI review: ${name} failed:`, error)
      failure =
        APICallError.isInstance(error) && error.statusCode === 429
          ? new AIReviewError('The free AI limit has been reached. Try again later.', 429)
          : new AIReviewError('AI review failed. Try again later.', 502)
    }
  }

  throw failure
}
