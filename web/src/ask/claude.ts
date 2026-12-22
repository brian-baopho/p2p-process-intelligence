// The optional Claude mode. Claude decides which governed tool to call, the tools run here in
// the page, and only their small results travel. Three ways to reach Claude, one loop.

import type { BetaMessage, BetaMessageParam, BetaToolResultBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import type { Dataset } from '../core/types.ts'
import { buildRequest, MAX_ROUNDS, RULES } from './request.ts'
import { runTool, TOOLS } from './tools.ts'

export type Problem = 'key' | 'rate' | 'credit' | 'network' | 'refused' | 'declined' | 'stopped' | 'cut' | 'other'
export class ClaudeError extends Error {
  constructor(public problem: Problem) {
    super(problem)
  }
}

export interface ToolCall {
  name: string
  input: unknown
}
export interface ClaudeAnswer {
  text: string
  calls: ToolCall[]
  /** Everything a figure in the answer may come from. */
  facts: unknown[]
  cut: boolean
}

export interface Route {
  kind: 'key' | 'server' | 'viewer'
  /** Answer one question; keeps the conversation inside. */
  ask: (question: string, d: Dataset, on: { call: (c: ToolCall) => void; signal: AbortSignal }) => Promise<ClaudeAnswer>
  reset: () => void
}

/** A longer conversation starts afresh: the server takes 60 messages, one question adds up to 17. */
const MAX_HISTORY = 40
const MAX_HISTORY_CHARS = 200_000

type Send = (messages: BetaMessageParam[], signal: AbortSignal) => Promise<BetaMessage>

/** The tool-use loop, for any way of sending one request. */
export function conversation(kind: Route['kind'], send: Send): Route {
  let history: BetaMessageParam[] = []
  let facts: unknown[] = []
  return {
    kind,
    reset: () => {
      history = []
      facts = []
    },
    async ask(question, d, on) {
      if (history.length > MAX_HISTORY || JSON.stringify(history).length > MAX_HISTORY_CHARS) {
        history = []
        facts = []
      }
      // Work on a copy: a failed question must not leave half a turn behind.
      const messages: BetaMessageParam[] = [...history, { role: 'user', content: question }]
      const seen: unknown[] = [...facts, question]
      const calls: ToolCall[] = []
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const reply = await send(messages, on.signal)
        // An answer that arrives after a stop or a change of log must not be remembered.
        if (on.signal.aborted) throw new ClaudeError('stopped')
        if (reply.stop_reason === 'refusal') throw new ClaudeError('refused')
        if (reply.stop_reason === 'schema_enforcement_failed') throw new ClaudeError('other')
        // The whole content goes back unchanged, thinking blocks included.
        messages.push({ role: 'assistant', content: reply.content })
        if (reply.stop_reason === 'pause_turn') continue
        if (reply.stop_reason !== 'tool_use') {
          const text = reply.content
            .flatMap((b) => (b.type === 'text' ? [b.text] : []))
            .join('\n\n')
            .trim()
          const cut = reply.stop_reason === 'max_tokens' || reply.stop_reason === 'model_context_window_exceeded'
          if (!text) throw new ClaudeError(cut ? 'cut' : 'other')
          if (!cut) {
            history = messages
            facts = seen
          }
          return { text, calls, facts: seen, cut }
        }
        const results: BetaToolResultBlockParam[] = []
        for (const block of reply.content) {
          if (block.type !== 'tool_use') continue
          const call = { name: block.name, input: block.input }
          calls.push(call)
          on.call(call)
          try {
            const result = runTool(d, block.name, block.input)
            seen.push(result)
            results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) })
          } catch (e) {
            results.push({ type: 'tool_result', tool_use_id: block.id, is_error: true, content: (e as Error).message })
          }
        }
        messages.push({ role: 'user', content: results })
      }
      throw new ClaudeError('cut')
    },
  }
}

/** The visitor's own API key. It stays in memory and goes to api.anthropic.com only. */
export async function withKey(apiKey: string): Promise<Route> {
  // Loaded on demand: nobody else pays for the size of the SDK.
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 })
  const guard = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await run()
    } catch (e) {
      if (e instanceof Anthropic.APIUserAbortError) throw new ClaudeError('stopped')
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new ClaudeError('key')
      if (e instanceof Anthropic.RateLimitError) throw new ClaudeError('rate')
      if (e instanceof Anthropic.APIConnectionError) throw new ClaudeError('network')
      if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) throw new ClaudeError('credit')
      throw new ClaudeError('other')
    }
  }
  // Newest first. Asking for the list also proves that the key works before the first question.
  const page = await guard(() => client.models.list({ limit: 50 }))
  const model = (page.data.find((m) => m.id.startsWith('claude-opus-')) ?? page.data[0])?.id
  if (!model) throw new ClaudeError('key')
  return conversation('key', (messages, signal) => guard(() => client.beta.messages.create(buildRequest(model, messages), { signal })))
}

/** This site's own small server, which holds the key (web/server). */
export function withServer(url = 'api/ask'): Route {
  return conversation('server', async (messages, signal) => {
    let r: Response
    try {
      r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages }), signal })
    } catch {
      throw new ClaudeError(signal.aborted ? 'stopped' : 'network')
    }
    if (r.status === 429) throw new ClaudeError('rate')
    if (!r.ok) throw new ClaudeError('other')
    return (await r.json()) as BetaMessage
  })
}

export const serverHasClaude = () => document.querySelector('meta[name="p2p-claude"]')?.getAttribute('content') === 'server'

// --- inside claude.ai, where the visitor's own account answers -------------------------------

interface Sample {
  (
    input: { role: 'user' | 'assistant'; content: string }[],
    options: {
      signal: AbortSignal
      tools: { name: string; description: string; inputSchema: object; execute: (input: Record<string, unknown>) => unknown }[]
    },
  ): Promise<{ text: string; truncated: boolean }>
}
declare global {
  interface Window {
    claude?: { use: (name: string) => Promise<unknown> }
  }
}

export async function withViewer(): Promise<Route | null> {
  const sample = (await window.claude?.use('sample').catch(() => null)) as Sample | null | undefined
  if (!sample) return null
  let turns: { role: 'user' | 'assistant'; content: string }[] = []
  let facts: unknown[] = []
  return {
    kind: 'viewer',
    reset: () => {
      turns = []
      facts = []
    },
    async ask(question, d, on) {
      const calls: ToolCall[] = []
      const seen: unknown[] = [...facts, question]
      try {
        const { text, truncated } = await sample([{ role: 'user', content: RULES }, ...turns, { role: 'user', content: question }], {
          signal: on.signal,
          tools: TOOLS.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.input_schema,
            execute: (input) => {
              const call = { name: t.name, input }
              calls.push(call)
              on.call(call)
              const result = runTool(d, t.name, input)
              seen.push(result)
              return result
            },
          })),
        })
        if (on.signal.aborted) throw new ClaudeError('stopped')
        turns = [...turns, { role: 'user' as const, content: question }, { role: 'assistant' as const, content: text }].slice(-12)
        facts = seen
        return { text, calls, facts: seen, cut: truncated }
      } catch (e) {
        if (e instanceof ClaudeError) throw e
        const code = (e as { code?: string }).code ?? ''
        const map: Record<string, Problem> = { cancelled: 'stopped', refused: 'refused', rate_limited: 'rate', not_granted: 'declined', sampling_disabled: 'declined', capability_disabled: 'declined', tools_unavailable: 'declined' }
        throw new ClaudeError(map[code] ?? 'other')
      }
    },
  }
}
