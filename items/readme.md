# Items

The larger pieces of work on Arti Berg Chat are items: a directory `items/nnn-short-name/` with a `readme.md`. One number series; a number is never used again. A subitem is a file or a directory `nn-short-name` in its item. In this repository an item is called by its number; written everywhere else it is `chat-001`, a subitem `chat-001-01`.

| Item | What it is | Status |
|---|---|---|
| [001-first-version](001-first-version/readme.md) | How the first version came to be, 18 to 27 December 2026: Frans's paper notes, and the course of the work | done |
| [002-notifications](002-notifications/readme.md) | A notification is just random bytes: how it could scale to very many servers | an idea for later, nothing built |
| [003-forward-secrecy](003-forward-secrecy/readme.md) | Messages that cannot be decrypted after ten days | step 1 (deleting after ten days) is built and in use; step 2 is only a possible way forward |
| 004 | A formal model of the protocol, and what can be proved about it | parked on 27 December, no model written; 005 instead |
| 005 | The protocol described for a security review: now [docs/protocol.md](../docs/protocol.md) | done, waits for a reviewer |
| 006 | Our own log of talks. What was decided stands in the other items | not in this repository |
| [007-groups-and-requests](007-groups-and-requests/readme.md) | Admins in groups, larger groups, contact requests | groups of 100 and contact requests are built (0.10); admins are decided in outline |
| 008 | A program as a member: a local API in Binson | a design, not decided yet, not in this repository |
