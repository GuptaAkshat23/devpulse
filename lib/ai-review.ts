import { z } from 'zod'

/**
 * Shape of an AI review. The model's reply is untrusted input, so it is
 * validated here before it reaches the UI.
 */
const reviewSchema = z.object({
  summary: z.string(),
  riskLevel: z
    .string()
    .transform((level) => level.trim().toLowerCase())
    .pipe(z.enum(['low', 'medium', 'high'])),
  riskReason: z.string().default(''),
  reviewPoints: z.array(z.string()).default([]),
  positives: z.array(z.string()).default([]),
})

export type AIReviewResult = z.infer<typeof reviewSchema>

/**
 * Extracts and validates the review JSON from the model's reply.
 * Tolerates markdown fences or text around the object.
 * Returns null if the reply isn't a usable review.
 */
export function parseAIReview(text: string): AIReviewResult | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end < start) return null

  try {
    const result = reviewSchema.safeParse(JSON.parse(text.slice(start, end + 1)))
    return result.success ? result.data : null
  } catch {
    return null
  }
}
