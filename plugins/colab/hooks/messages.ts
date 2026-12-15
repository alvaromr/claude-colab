import { DEAD_AFTER, PING_EVERY } from '../cli/protocol'
import type { Author, Line, Place } from '../types'
import { appended, cleaned, isForMe, lineOf, membersAfter, membersIn, quoted, shownTo, withHistory } from './chat'
import { isOthersMove } from './linking'
import { request } from './local'
import { backInRoom } from './rooms'
import {
  type Answer,
  complain,
  complained,
  done,
  type Engine,
  failed,
  LOG_SIZE,
  MARK,
  readLink,
  readRoom,
  readRooms,
  T,
  toLatest,
  unattended,
  updateColors,
  updateLog,
} from './state'

/** A message of the room as connect hands it on: its room's code, and the label people read. */
export type Message = Place & {
  id: number
  at: string
  from: string
  by?: Author
  color?: number
  to?: string
  text: string
  own: boolean
}

// What the person sent from the pane and the server has not echoed yet: the echo goes into the inbox, for a row.
const fromPane: string[] = []

export async function say($: Engine, text: string, by: Author, to?: string): Promise<Answer> {
  await backInRoom($)
  const here = await readRoom($)

  if (here === null) return failed(T.notInRoomToSay)
  // Said in the room connect is in: the request names none.
  const sent = await request($, 'say', { text, to, by })

  return sent.ok ? done(`${T.sent} «${here.label}»`) : sent
}

/** Tells the room whether this session's Claude is at work: any turn of its own, while it is in a room. */
export async function markBusy($: Engine, busy: boolean): Promise<Answer | undefined> {
  return (await readRoom($)) === null ? undefined : request($, 'busy', { busy })
}

/** How many people are in this session's room, as the server last said. */
async function peopleHere($: Engine) {
  return membersIn(await readRooms($), (await readRoom($))?.code)
}

/** A message this session sends, as its row draws it: the log gets it later, from the server's echo. */
export async function sentLine($: Engine, text: string, by: Author, to?: unknown): Promise<Line> {
  const current = await readLink($)
  const here = await readRoom($)
  const recipient = shownTo(to, await peopleHere($))

  return {
    n: 0,
    label: here?.label ?? '',
    code: '', // drawn in its own row, never looked up in the chat
    from: current.status === 'on' ? current.name : '', // drawn after the link ended: the name it went under is gone
    by,
    ...(recipient === undefined ? {} : { to: recipient }),
    text,
    own: true,
  }
}

/** What the person writes in the pane's chat: the model is told, as it is of what they say with /colab. */
export async function sayFromPane($: Engine, text: string): Promise<Answer> {
  await toLatest($) // where what is said shows
  fromPane.push(text)
  const sent = await say($, text, 'person')

  if (!sent.ok) fromPane.splice(fromPane.indexOf(text), 1)

  return sent
}

/**
 * Every message of the room, both ways and in the server's order, goes to the log the pane's chat draws. A received
 * one is given to the model as context; one for this session wakes it to judge.
 */
export async function show($: Engine, message: Message) {
  const people = membersIn(await readRooms($), message.code)
  const isMine = isForMe(message, await readLink($), people)
  const line: Line = lineOf(message, people)

  await updateColors($, all => ({ ...all, [line.from]: message.color ?? 0 }))
  await updateLog($, all => {
    const logged = appended(all, line, LOG_SIZE)

    line.n = Number(logged.at(-1)?.n) // the number it is logged under, which its row and the model read

    return logged
  })
  // What this session sent shows in the rows of the call or command that sent it; the pane's has none, so it goes
  // into the inbox: its row is drawn as the room's, and the model judges whether it concerns it.
  if (message.own) {
    const pending = fromPane.indexOf(message.text)

    if (pending === -1 || line.by !== 'person') return
    fromPane.splice(pending, 1)
    const said = `${MARK}#${line.n} · ${T.saidInPane(line.label)}\n\n${quoted(line.text)}`

    await post($, line, said)

    return
  }
  const told = T.received({
    from: line.from,
    isClaude: line.by === 'claude',
    isForMe: isMine,
    to: message.to === undefined ? undefined : cleaned(message.to),
    label: line.label,
  })
  const text = `${MARK}#${line.n} · ${told}\n\n${quoted(line.text)}`

  // One for this session goes into its inbox: the model wakes on it as on another session's message, and its row
  // is drawn as the room's. Any other is context alone, which wakes nothing: its row, which the mod names, is drawn as
  // the room's too, once the model reads it.
  if (isMine) return post($, line, text)
  const added = await $.session.append({
    message: { type: 'user', name: 'colab.context', content: [{ type: 'text', text }] },
  })

  if (added.deny !== undefined) await complain($, T.noContext(line.n, added.deny))
}

/**
 * What the server keeps of a room, which comes on going in: the chat gets what it lacks, and the model too, in one
 * block of context. It never wakes the model, and none of it is for this session: it is past, whoever it was for.
 * Its row, which the mod names, the terminal draws as its first line, dim: how many messages, of which room.
 */
export async function showHistory($: Engine, history: Place & { messages: Message[] }) {
  const people = membersIn(await readRooms($), history.code)
  const label = cleaned(history.label)
  let fresh: Line[] = []

  // A color the chat knows is newer than one of the history's.
  await updateColors($, all => ({
    ...Object.fromEntries(history.messages.map(message => [cleaned(message.from), message.color ?? 0])),
    ...all,
  }))
  await updateLog($, all => {
    const added = withHistory(
      all,
      history,
      history.messages.map(message => lineOf(message, people)),
      LOG_SIZE,
    )

    fresh = added.fresh

    return added.log
  })
  if (fresh.length === 0) return
  const told = fresh.map(line => {
    const from = T.pastAuthor({ from: line.from, isClaude: line.by === 'claude', own: line.own, to: line.to })

    return `#${line.n} · ${from}:\n${quoted(line.text)}`
  })
  const text = [`${MARK}${T.earlier(label, fresh.length)}`, ...told].join('\n\n')
  const added = await $.session.append({
    message: { type: 'user', name: 'colab.history', content: [{ type: 'text', text }] },
  })

  if (added.deny !== undefined) await complain($, T.noEarlier(label, added.deny))
}

/** Posts `text` into this session's inbox, which wakes the model; a failure shows in the pane. */
async function post($: Engine, line: Line, text: string) {
  const posted = await request($, 'inbox', { text })

  if (!posted.ok) await complain($, T.noNotice(line.n, String(posted.error)))
}

/** Someone coming into a room or leaving it, as connect hands it on. */
export type Move = Place & { name: string; action: 'join' | 'leave' }

// How long one who left may take to come back and count as never gone: the window in which a dropped link is made
// again, as the mod waits for its own (a reload comes back in a second; a link that died unseen, once the server
// frees its name and the next try lands).
const BACK_WITHIN = (DEAD_AFTER + 1) * PING_EVERY
// The leaves still held, by room and name, until they last longer than a drop. A reload of this module forgets them.
const leaving = new Map<string, ReturnType<Engine['clock']['after']>>()

/**
 * Someone else coming into this session's room or leaving it wakes the model, as a message for it would, so that what
 * its person asked of such a case is done at once: a notice, with who is in the room now. A leave waits BACK_WITHIN
 * first, and one who comes back within it was never gone: a drop or a reload tells nothing.
 */
export async function showMove($: Engine, move: Move) {
  if (!isOthersMove(move, await readRoom($), await readLink($))) return
  const key = `${move.code}:${move.name}`
  const held = leaving.get(key)

  held?.cancel()
  leaving.delete(key)
  if (move.action === 'join') {
    if (held === undefined) await complained($, T.noMove(whatOf(move)), tellMove($, move))

    return
  }
  leaving.set(
    key,
    $.clock.after(BACK_WITHIN, () => {
      leaving.delete(key)
      unattended($, T.noMove(whatOf(move)), tellMove($, move))
    }),
  )
}

/** What happened in `move`, in the person's words. */
const whatOf = (move: Move) => (move.action === 'join' ? T.joined : T.left)(cleaned(move.name), cleaned(move.label))

/** Tells the model of `move` through the inbox, unless this session has left its room meanwhile. */
async function tellMove($: Engine, move: Move): Promise<Answer | undefined> {
  const current = await readLink($)

  if (current.status !== 'on' || !isOthersMove(move, await readRoom($), current)) return undefined
  const members = membersAfter(await readRooms($), move).map(cleaned)
  const text = `${MARK}${T.moved(whatOf(move), members, current.name)}`

  notices.add(text)
  return request($, 'inbox', { text })
}

// The notices of who came or left that this session posted to its inbox, whose rows show their first line alone.
const notices = new Set<string>()

/**
 * The notice this session posted that the inbox row of `text` brings, whole and from a line's start, within the words
 * the engine puts around what another session sends; none for any other row. A room's message cannot hold one, since
 * its lines are quoted, and one that only reads like a notice may say more below its first line than the person sees.
 */
export const noticeIn = (text: string) =>
  [...notices].find(notice => text.startsWith(notice) || text.includes(`\n${notice}`))
