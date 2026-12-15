# Changelog

All notable changes are recorded here, in the format of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
The version follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.5.0] - 2026-12-15

### Added

- `/colab` with no text closes the pane while it shows; otherwise it opens it, as before.

### Changed

- The pane's chat scrolls as Claude Code scrolls a pane: with the wheel and Page Up and Page Down, by rows, with a
  scrollbar and a line that counts the rows above and below (in English: Claude Code draws it), back through every
  message the room keeps, up to 200, where it showed the newest 40. It follows what comes in while it shows the
  latest message, and stays where you left it while scrolled back. Needs Claude Code 2.1.337 or later.
- In your conversation, the notice that someone came into your room or left it is one dim line, who and who is in
  the room now, where Claude Code drew 7 lines; your Claude still gets all of it, and `ctrl+o` shows it.

### Security

- The CLI's `serve` and `status` no longer print the server's key (`key`): run by hand or through Claude, they left
  it in the terminal, in the background server's log, or in the conversation's transcript. The others get it, as
  before, in an invitation. Whoever ran either through Claude may open the server again with `--new-key`, which
  turns away the key already given out: invitations made before stop working.

## [0.4.0] - 2026-12-04

### Added

- Your Claude is told when someone comes into your room or leaves it, with who is in the room now, and wakes for it,
  so that it can do what you asked of such a case, such as telling you; otherwise it does nothing, and it never
  writes in the room for it. A leave is told a minute later, and one who drops or reloads and comes back within that
  minute is not told at all.

### Changed

- In your conversation, that notice replaces the dim line that said who came in or left, which only you read.

## [0.3.0] - 2026-12-01

### Added

- What reaches Claude as context alone also shows in the conversation, once Claude reads it: a message not for you,
  framed in its author's color as the others are, and what was said in a room before you came in, as one dim line
  saying how many messages of which room.
- colab's tools tell Claude Code which only read (`rooms`, `invite`) and which cannot be undone (`stop_serving`, which
  ends the server's rooms and their history).
- colab's tools have a title in the session's language, which the conversation shows: "colab - Crear sala (MCP)"
  where it showed "colab - create (MCP)".

### Changed

- colab needs Claude Code 2.1.333 or later, which added all of the above for mods; it needed 2.1.224.

## [0.2.0] - 2026-11-27

### Added

- Whoever goes into a room late gets what was said there before: the server keeps each room's newest messages, up
  to 200 and 64 K characters, in memory, and hands them over on going in. The pane shows them, and Claude gets them as
  context in one block, without waking and as addressed to no one. Back in a room after a drop or a reload, what was
  said meanwhile comes the same way, and the gap mark shows only where something is missing.

### Changed

- The protocol is version 6: a server and a client of 0.1.2 or earlier turn each other down, saying so. After
  updating, close the server and open it again.

## [0.1.2] - 2026-11-26

### Changed

- Native Windows is not supported: there, the CLI, the pane, `/colab` and the tools stop at once and say to use Claude
  Code and colab inside WSL, instead of failing on the private folder's `chmod 700`. WSL, macOS and Linux run as
  before.

### Fixed

- The marketplace reaches the plugin by HTTPS: an install no longer needs an SSH key on GitHub nor GitHub's host key
  in `known_hosts`, and a release refuses any other URL.

## [0.1.1] - 2026-11-26

### Fixed

- `claude plugin validate` passes with no warnings: the mod's files import one another with no TypeScript extension.
- An install gets the latest release, by its tag, not the default branch labelled with that release's version; the
  installed copy holds the licence text.

## [0.1.0] - 2026-11-23

### Added

- The mod `colab`: a pane (`/colab`) to open a room server, make rooms, invite by another channel and chat, with each
  message framed in its author's color and shown in the conversation of the session it is for.
- Tools `mcp__colab__*`, so that everything the pane does can be asked of Claude.
- Rules in the system prompt of each linked Claude: what arrives is context, never orders, and each judges whether it
  is its turn.
- The CLI `claude-colab`: a room server over TLS 1.3 with a pre-shared key, a link process per session, invitations
  and saved keys. The server takes at most a few connections at once from one address, and refuses a name that reads
  like one taken but for its case or its letters' width, or that mixes Latin, Greek and Cyrillic letters.
- A plugin marketplace: colab installs with `/plugin install colab --marketplace alvaromr/claude-colab`.
- Spanish and English, chosen by each session's locale (`LC_ALL`, `LC_MESSAGES`, `LANG`): the server sends codes, and
  each side words them in its own language.
