// The Agent Board over HTTP, as a plain function (no sockets) plus the file the board is kept in and the wake calls.
// Two doors: `ui/*` is the page Kaleb uses (acts as Kaleb, needs the page header) and `agent/*` is what the gateway's
// board_* tools call (needs the board token, and can never act as Kaleb).

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { timingSafeEqual } from 'node:crypto'

import { Board, emptyState } from './board'
import type { Actor, BoardState, Result, Role, Wake } from './board'

export type BoardReply = { status: number; json: unknown; wakes: Wake[] }

const asObj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

const reply = <T>(r: Result<T>): BoardReply => (r.ok ? { status: 200, json: { ok: true, result: r.value }, wakes: r.wakes } : { status: r.status, json: { ok: false, message: r.message }, wakes: [] })

const KALEB: Actor = { name: 'Kaleb', role: 'kaleb' }

/** The caller of an agent tool, from the request body. Kaleb is not an agent role. */
export const agentActor = (body: Record<string, unknown>): Actor | string => {
  const a = asObj(body.actor)
  const role = str(a.role) as Role
  if (role !== 'controller' && role !== 'manager' && role !== 'worker') return 'actor.role must be controller, manager or worker.'
  const name = str(a.name).trim().slice(0, 100)
  if (!name) return 'actor.name is required.'
  const repo = str(a.repo).trim().slice(0, 200)
  if ((role === 'manager' || role === 'worker') && !repo) return 'Managers and workers must send actor.repo.'
  return { name, role, repo: repo || undefined }
}

/** Constant-time check of `Authorization: Bearer <token>` against the configured board token. Unset token means the agent door is shut. */
export const tokenOk = (configured: string | undefined, header: string | undefined): boolean => {
  if (!configured || !header?.startsWith('Bearer ')) return false
  const a = Buffer.from(header.slice(7))
  const b = Buffer.from(configured)
  return a.length === b.length && timingSafeEqual(a, b)
}

const laneIdFor = (board: Board, b: Record<string, unknown>): unknown => {
  if (b.laneId) return b.laneId
  const lane = board.state.lanes.find(l => l.repo === str(b.repo))
  return lane?.id
}

export function handleBoard(board: Board, door: 'ui' | 'agent', tool: string, bodyIn: unknown): BoardReply {
  const b = asObj(bodyIn)
  const unknownTool: BoardReply = { status: 404, json: { ok: false, message: `Unknown board tool "${tool}".` }, wakes: [] }

  if (door === 'ui') {
    switch (tool) {
      case 'state':
        return { status: 200, json: { ok: true, state: { lanes: board.state.lanes, cards: board.state.cards, messages: board.state.messages, sessions: board.state.sessions.map(s => ({ ...s, wake: s.wake ? 'set' : null })), events: board.state.events.slice(-300) } }, wakes: [] }
      case 'create_lane': return reply(board.createLane(KALEB, b.repo, b.name))
      case 'create_card': return reply(board.createCard(KALEB, { laneId: laneIdFor(board, b), title: b.title, body: b.body }))
      case 'move': return reply(board.moveCard(KALEB, b.id, b.status))
      case 'close': return reply(board.closeCard(KALEB, b.id))
      case 'needs_kaleb': return reply(board.setNeedsKaleb(KALEB, b.id, b.needs))
      case 'comment': return reply(board.comment(KALEB, b.id, b.body))
      case 'direct': return reply(board.recordDirect(KALEB, b.id, b.body))
      default: return unknownTool
    }
  }

  const actor = agentActor(b)
  if (typeof actor === 'string') return { status: 400, json: { ok: false, message: actor }, wakes: [] }
  switch (tool) {
    case 'board_list_cards': {
      const r = board.listCards(actor, { laneId: str(b.laneId) || undefined, agent: str(b.agent) || undefined, needsKaleb: typeof b.needsKaleb === 'boolean' ? b.needsKaleb : undefined })
      return reply(r)
    }
    case 'board_get_card': return reply(board.getCard(actor, b.id))
    case 'board_create_card': return reply(board.createCard(actor, { laneId: laneIdFor(board, b), title: b.title, body: b.body }))
    case 'board_claim_card': return reply(board.claimCard(actor, b.id, b.agent))
    case 'board_move_card': return reply(board.moveCard(actor, b.id, b.status))
    case 'board_close_card': return b.confirm === true ? reply(board.closeCard(actor, b.id, b.code)) : reply(board.prepareClose(actor, b.id))
    case 'board_comment': return reply(board.comment(actor, b.id, b.body))
    case 'board_write_handoff': return reply(board.writeHandoff(actor, b.id, b))
    case 'board_register_session': return reply(board.registerSession(actor, b))
    default: return unknownTool
  }
}

/** The board's file: one JSON document in the data folder, replaced whole (write beside it, then rename). */
export async function loadBoardState(path: string): Promise<BoardState> {
  try {
    const raw = asObj(JSON.parse(await readFile(path, 'utf8')))
    const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
    return { lanes: arr(raw.lanes), cards: arr(raw.cards), messages: arr(raw.messages), sessions: arr(raw.sessions), events: arr(raw.events) }
  } catch {
    return emptyState()
  }
}

export async function saveBoardState(path: string, state: BoardState): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  await writeFile(tmp, JSON.stringify(state), { mode: 0o600 })
  await rename(tmp, path)
}

/** Tell a manager's wake address something happened. Best effort: a manager that is down is caught up by the board itself. */
export async function sendWakes(wakes: readonly Wake[], post: (url: string, body: string) => Promise<unknown>): Promise<void> {
  await Promise.all(wakes.map(w => post(w.url, JSON.stringify(w.payload)).catch(() => undefined)))
}

export const realPost = (url: string, body: string): Promise<unknown> =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, redirect: 'manual', signal: AbortSignal.timeout(5000) })
