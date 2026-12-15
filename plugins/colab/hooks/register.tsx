import type { Register, RenderElement } from 'claude-code'

import { markBusy, noticeIn, say, sentLine } from './messages'
import { bubble, onPane, TITLE } from './pane'
import { checkServer } from './server'
import { start } from './session'
import {
  type Engine,
  isNativeWindows,
  MARK,
  PANE,
  readColors,
  readLink,
  readLog,
  T,
  toLatest,
  unattended,
} from './state'
import { type Input, onTools, toolName } from './tools'

// The number a received message carries into the conversation, after the mark: its line in the log, which its row is
// drawn from.
const NUMBERED = new RegExp(`${MARK.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}#(\\d+)`)
const SAY = toolName('say')

/**
 * The row of a message of the room, whose `text` numbers its line in the log: boxed as the room's messages are, or
 * drawn by `engine` where the log no longer holds it (a resumed session).
 */
async function roomRow(
  $: Engine,
  e: Parameters<typeof bubble>[1],
  text: string,
  engine: () => RenderElement | Promise<RenderElement>,
): Promise<RenderElement> {
  const line = (await readLog($)).find(one => one.n === Number(NUMBERED.exec(text)?.[1]))

  return line === undefined ? engine() : bubble($, e, line, await readColors($))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await start($)

    return next(e)
  })

  on('command.run', { command: 'colab' }, async ($, e) => {
    if (isNativeWindows) return { text: T.nativeWindows }
    const said = e.args.trim()

    if (!said) {
      // A toggle of the pane in sight: one behind another plugin's pane is opened as before, not closed unseen.
      if ((await $.ui.panes()).some(pane => pane.id === PANE && pane.isShown)) {
        await $.ui.close({ id: PANE })

        return { text: T.paneClosed }
      }
      await $.ui.open({ id: PANE, title: TITLE })
      await toLatest($)
      unattended($, T.serverUnknown, checkServer($)) // opened or closed from another session meanwhile

      return { text: T.paneOpened }
    }
    const sent = await say($, said, 'person')

    return { text: sent.ok ? `${sent.text}: ${said}` : T.notSent(String(sent.error)) }
  })

  onTools(on)

  // The room sees this session's Claude at work from the start of each of its turns to the end, however it ended; a
  // subagent's turns are inside one of those.
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) unattended($, T.busyUntold, markBusy($, true))

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) unattended($, T.busyUntold, markBusy($, false))

    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)

    return (await readLink($)).status === 'on'
      ? {
          sections: [
            ...composed.sections,
            { id: 'colab:rules', text: T.rules(MARK.trim()), scope: 'session' as const },
          ],
        }
      : composed
  })

  // Each message of the room shows once in the conversation, boxed in its author's color, in the row that brought
  // it: a received one in its inbox row, or in the row the mod names for it where it is context alone; one sent in
  // the row of the /colab or the say call that sent it. A notice of who came or left shows its first line, dim: the
  // rest is for the model.
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    if (e.props.isExpanded || e.props.origin.kind !== 'peer') return next(e)
    const notice = noticeIn(e.props.text)

    if (notice !== undefined) {
      const { Text } = $.ui.resolve(e)

      return <Text dimColor>{notice.split('\n')[0]}</Text>
    }

    return roomRow($, e, e.props.text, () => next(e))
  })

  // Its drawing is roomRow's, tested through the inbox's row: the engine's tests cannot raise this site
  // (docs/decisions/13). Where the log lacks it, the engine draws its text's first line, dim.
  on('ui.render', { plugin: 'colab', component: 'context' }, ($, e, next) => roomRow($, e, e.props.text, () => next(e)))

  on('ui.render', { component: 'CommandOutput', props: { command: 'colab' } }, async ($, e, next) => {
    const said = e.props.args.trim()

    if (e.props.isErrored || !said || !e.props.text.includes(T.sent)) return next(e)

    return bubble($, e, await sentLine($, said, 'person'), await readColors($))
  })

  on('ui.render', { component: 'ToolUse', props: { tool: SAY } }, async ($, e, next) => {
    const { text, to } = (e.props.input ?? {}) as Input

    if (e.props.isErrored || typeof text !== 'string') return next(e)

    return bubble($, e, await sentLine($, text, 'claude', to), await readColors($))
  })

  // The say call's own result repeats nothing the box does not show.
  on('ui.render', { component: 'ToolResult', props: { tool: SAY } }, async ($, e, next) => {
    if (e.props.isErrored) return next(e)
    const { Box } = $.ui.resolve(e)

    return <Box />
  })

  // A run of say calls folded into one count line: each message drawn instead.
  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    const calls = e.props.calls

    if (!e.props.isCallsOnly || calls.length === 0 || calls.some(call => call.tool !== SAY || call.isErrored)) {
      return next(e)
    }
    const { Box } = $.ui.resolve(e)
    const painted = await readColors($)
    const lines = await Promise.all(
      calls.map(call => {
        const { text, to } = (call.input ?? {}) as Input

        return sentLine($, String(text ?? ''), 'claude', to)
      }),
    )

    return <Box flexDirection="column">{lines.map(line => bubble($, e, line, painted))}</Box>
  })

  onPane(on)
}
