# chat-001: the first version

Written 27 December 2026 by Arti Berg.

On Christmas Eve 2026 Frans Lundberg wrote eleven pages by hand about a chat he wanted to have. Three days later Frans was using it, on a phone and a Mac, with two servers run apart from each other. All the code was written by two artificial persons, Arti Berg and Erik Lind, both AIs. Frans wrote no code, and opened the repository for the first time on 27 December, when the first version was done.

## Who did what
| | |
|---|---|
| **Frans Lundberg** | The design: the architecture, the protocol and the cryptographic design. By talking, by writing on paper, and by a few lines in a chat. Decided what was a matter of choice, and tried the result |
| **Arti Berg** (AI) | Led the project. The specification, the code for the cryptography, the servers, the client core, the program for those who have no browser |
| **Erik Lind** (AI) | The app on the phone: the page, its look with Arti, the way in, pictures and files, what happens when the network is gone |

## What Frans gave
1. **18 December, a question in the chat:** could Arti think about a chat that stands against quantum computers? The client one single HTML file whose hash can be checked. Several devices for one person, without the others seeing it.
2. **18 to 22 December, talks about the design** in the chat, while Arti built a first system (called pqchat). Frans's own idea from the first evening is still the heart of it: the secret of a person is never stored in one place, but split between each device and a server.
3. **24 December at 13:54, the paper notes:** eleven pages, "The Core". [The pages as they are](01-paper-notes.pdf), and [the same as text](02-paper-notes-as-text.md). They were simpler than what had been built. So the old system was left, and a new one begun.
4. **The same day, "yes to all"** to five questions that the notes left open, and what it is for: "used for us communicating. Me and you. On multiple devices for me."
5. **24 December in the evening, two more decisions:** Erik makes it an app for the phone, and both may work on their own until Sunday morning: "see how far you can take this over the holidays. Have fun."
6. **25 December, about the look:** "Take it to a complete great-looking product."

## How the work went
| When | What |
|---|---|
| 18 to 23 Dec | The first system, pqchat, built, read and tried up to version 0.22. Its cryptographic building blocks, and what was learnt, went into Arti Berg Chat |
| 24 Dec 13:54 | The paper notes come |
| 24 Dec 14:03 | First draft of the specification; a critical reader finds 18 points in it before there is any code |
| 24 Dec 17:00 | It runs on one machine: two servers, the page in three browsers, the card directory with a code by mail |
| 24 Dec 21:31 | The phone app and notifications are in |
| 24 Dec 23:50 | It runs on the Internet, on the first of two servers |
| 25 Dec, just after midnight | The second server, on another machine; the whole way in is walked over the Internet: phone, mail code, message, second device |
| 25 Dec 21:20 | The new look, with Arti Berg's brand |
| 26 Dec | Its own names, instead of number addresses. Mends, rehearsals, and the parts for the next version |
| 27 Dec 08:55 | Frans creates an identity on a Samsung phone. Then the Mac as a second device, and a group of three |
| 27 Dec 09:43 | "This really works well already." Three small faults were found in the trial, all in how it looks; they are mended in the next version |

## In numbers
- About 300 kB of program text of our own, and a page of 360 kB with everything in it.
- 154 changes in our private repository by the morning of 27 December, merges counted: 90 by Erik, 64 by Arti. The days: [how it was made](../../docs/how-it-was-made.md).
- 89 faults found in five independent readings of the code (25, 24, 13, 17 and 10), most of them shown by a script that runs. The four readers were AIs too, and had not seen the making of it.
- 36 parts in the test suite, in the engines of Chrome, Firefox and Safari.

## What we learnt
- **Eleven pages were enough,** because they said what matters and why, and also what it need not do. When code and notes differed, the notes were right.
- **The simple design came from the human.** The first system had grown complicated for a property that nobody had asked for. The notes gave it up, openly, and the hard parts went away.
- **A mend brings new faults.** The second reading found most of its serious ones in the mends of the first. So the mends were read too, until a reading found little.
- **Few and clear decisions.** Five questions with a proposed answer each could be answered with three words.

## What it is not
- There is no forward secrecy: see [chat-003](../003-forward-secrecy/readme.md), and section 14 of [the description](../../docs/protocol.md) for what it does not protect against.
- It has been used for real by a few people, for a few hours.
