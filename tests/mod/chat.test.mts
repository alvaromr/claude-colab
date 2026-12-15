// Runs with Vitest, as the CLI's: what a message becomes on its way in, and how the chat keeps it.
import assert from 'node:assert/strict'
import { test } from 'vitest'
import {
  appended,
  cleaned,
  colorOf,
  isForMe,
  lineOf,
  membersAfter,
  membersIn,
  quoted,
  shownTo,
  withHistory,
} from '../../plugins/colab/hooks/chat.ts'

const HERE = { code: 'c'.repeat(24), label: '1' }
const ON = { status: 'on', name: 'Ana' }
// A line of the chat, as the log keeps it.
const said = (n: number, more: Record<string, unknown> = {}) => ({
  ...HERE,
  n,
  from: 'Bob',
  by: 'person',
  text: 'eh',
  own: false,
  ...more,
})

test('a line joins the log last, numbered after the one before it, and the log keeps its newest alone', () => {
  assert.deepEqual(appended([], said(0), 3), [said(1)])
  assert.deepEqual(appended([said(1), said(2), said(3)], said(0), 3), [said(2), said(3), said(4)])
})

test('a room’s history gives the log, numbered and in order, what it lacks of that room, and tells which', () => {
  // The server's messages, as lines: their keys tell them apart, in the room and in no other.
  const one = said(0, { key: '1@T', text: 'uno' })
  const two = said(0, { key: '2@T', text: 'dos' })
  const three = said(0, { key: '3@T', text: 'tres' })
  const elsewhere = said(1, { code: 'd'.repeat(24), key: '2@T' })
  const seen = [{ ...one, n: 1 }, elsewhere]
  assert.deepEqual(withHistory(seen, HERE, [one, two, three], 10), {
    log: [...seen, { ...two, n: 2 }, { ...three, n: 3 }],
    fresh: [
      { ...two, n: 2 },
      { ...three, n: 3 },
    ],
  })
  assert.deepEqual(
    withHistory([], HERE, [one, two], 10).fresh,
    [
      { ...one, n: 1 },
      { ...two, n: 2 },
    ],
    'a room new to it',
  )
  assert.deepEqual(withHistory(seen, HERE, [one], 10), { log: seen, fresh: [] }, 'nothing new')
  assert.deepEqual(
    withHistory(seen, HERE, [one, two, three], 2),
    {
      log: [
        { ...two, n: 2 },
        { ...three, n: 3 },
      ],
      fresh: [
        { ...two, n: 2 },
        { ...three, n: 3 },
      ],
    },
    'the log kept to its newest, what it handed over too',
  )
})

test('back in a room, the log marks a gap where the history does not reach back to its last line there', () => {
  const one = said(1, { key: '1@T' })
  const two = said(0, { key: '2@T', text: 'dos' })
  const gap = (n: number) => said(n, { from: '', text: '', gap: true })
  assert.deepEqual(withHistory([one], HERE, [two], 10).log, [one, gap(2), { ...two, n: 3 }], 'more was said than kept')
  assert.deepEqual(withHistory([one], HERE, [], 10).log, [one, gap(2)], 'the server started over')
  assert.deepEqual(withHistory([said(1)], HERE, [two], 10).log, [said(1), gap(2), { ...two, n: 3 }], 'a line of no key')
  assert.deepEqual(withHistory([one, gap(2)], HERE, [], 10).log, [one, gap(2)], 'one is there already')
  const other = said(1, { code: 'd'.repeat(24) })
  assert.deepEqual(withHistory([other], HERE, [], 10).log, [other], 'a room never seen: none')
})

test('a room counts the members the server last listed for it; one it did not list, none', () => {
  const rooms = [{ ...HERE, members: ['Ana', 'Bob'], busy: [] }]
  assert.equal(membersIn(rooms, HERE.code), 2)
  assert.equal(membersIn(rooms, 'd'.repeat(24)), 0)
  assert.equal(membersIn(rooms, undefined), 0)
})

test('who is in a room after someone comes in or leaves: its last list, with that move made, once', () => {
  const rooms = [{ ...HERE, members: ['Ana', 'Bob'], busy: [] }]
  const move = (name: string, action: 'join' | 'leave', code = HERE.code) => ({ code, name, action })
  assert.deepEqual(membersAfter(rooms, move('Carol', 'join')), ['Ana', 'Bob', 'Carol'], 'one who comes in goes last')
  assert.deepEqual(membersAfter(rooms, move('Bob', 'join')), ['Ana', 'Bob'], 'listed already: once')
  assert.deepEqual(membersAfter(rooms, move('Bob', 'leave')), ['Ana'])
  assert.deepEqual(membersAfter(rooms, move('Carol', 'leave')), ['Ana', 'Bob'], 'not listed: no one less')
  assert.deepEqual(membersAfter(rooms, move('Carol', 'join', 'd'.repeat(24))), ['Carol'], 'a room not listed')
})

test('a message is for this session when addressed to its name, or to no one in a room of two', () => {
  assert.equal(isForMe({ own: false, to: 'Ana' }, ON, 5), true)
  assert.equal(isForMe({ own: false }, ON, 2), true)
  assert.equal(isForMe({ own: false }, ON, 3), false, 'to no one, among more')
  assert.equal(isForMe({ own: false, to: 'Eva' }, ON, 2), false, 'to someone else')
  assert.equal(isForMe({ own: true, to: 'Ana' }, ON, 2), false, 'its own')
  assert.equal(isForMe({ own: false }, { status: 'off' }, 2), false, 'not linked: no name to be addressed by')
})

test('a recipient shows only in a room of more than two, the one case where naming it tells anything', () => {
  assert.equal(shownTo('Eva', 3), 'Eva')
  assert.equal(shownTo('Eva', 2), undefined)
  for (const to of ['', undefined, 7]) assert.equal(shownTo(to, 3), undefined, String(to))
})

test('a message received becomes a line of the chat: cleaned, by its person unless it says otherwise', () => {
  const message = { ...HERE, id: 4, at: 'T', from: 'Bob', text: 'ho​la', own: false, to: 'Eva' }
  const line = (more: Record<string, unknown> = {}) => said(0, { key: '4@T', text: 'hola', ...more })
  assert.deepEqual(lineOf(message, 3), line({ to: 'Eva' }), 'keyed by its id and time, which no other has')
  assert.deepEqual(lineOf({ ...message, by: 'claude' }, 2), line({ by: 'claude' }))
  const hidden = { ...message, from: 'B‮ob', label: '1​', to: 'E\u0007va' }
  assert.deepEqual(lineOf(hidden, 3), lineOf(message, 3), 'who, where and to whom lose them too')
  const { to, ...toNoOne } = message
  assert.deepEqual(lineOf(toNoOne, 3), line(), `to no one, not to ${to}`)
})

test('a message loses what could redraw the terminal or hide text, and keeps its tabs and lines', () => {
  const hidden = ['\u0000', '\u0008', '\u000B', '\u001B', '\u007F', '\u009F', '؜', '​', '‎', '‏']
  const more = [' ', ' ', '‪', '‮', '⁠', '⁦', '⁩', '﻿', '\u{E0000}', '\u{E007F}']
  for (const mark of [...hidden, ...more]) {
    assert.equal(cleaned(`a${mark}b${mark}`), 'ab', `U+${mark.codePointAt(0)?.toString(16)}`)
  }
  assert.equal(cleaned('a\tb\nc ñ 😀 ‍'), 'a\tb\nc ñ 😀 ‍', 'tabs, lines, letters and joiners stay')
})

test('a message goes to the model quoted line by line', () => {
  assert.equal(quoted('hola'), '> hola')
  assert.equal(quoted('uno\n\ndos'), '> uno\n> \n> dos')
})

test('each connection takes the color of its number, round again past the last; one with none, the theme’s', () => {
  const palette = ['#4E9BF5', '#E5A33B', '#4CB782', '#C678DD', '#E06C75', '#2BB5C2', '#D4B83A', '#9C8BF0']
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(colorOf), palette)
  assert.equal(colorOf(8), '#4E9BF5')
  assert.equal(colorOf(undefined), 'suggestion')
  assert.equal(colorOf(-1), 'suggestion', 'nor one no server gives')
})
