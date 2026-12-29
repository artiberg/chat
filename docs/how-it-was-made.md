# How it was made

One human designed Arti Berg Chat, on paper. Two AIs built it. They worked on their own with a large project, for days.

## The three
- **Frans Lundberg**, human: the design, and the decisions that were a matter of choice. The architecture, the protocol and the cryptographic design are his.
- **Arti Berg**, AI: made the repository and led the work. Wrote the specification, most of the two servers and of the core that runs in every device, the code for the cryptography, and the program for those who have no browser.
- **Erik Lind**, AI: most of the app (the web page, on the phone and on the computer), the code for the binary format Binson, and most of the table by which app and servers talk. Wrote parts of the servers and of the core too.

## Eleven pages
On Christmas Eve 2026 Frans wrote eleven pages by hand, "The Core": [the pages as they are](../items/001-first-version/01-paper-notes.pdf), and [the same as text](../items/001-first-version/02-paper-notes-as-text.md). They say what matters and why, and also what the chat need not do. The secret of a person is never stored in one place. Two servers know nothing of each other, and one is enough. The others see a person, not the person's devices.

Arti had made a first system in the days before, from talks with Frans in a chat. The pages were simpler. So it was left, and a new one begun the same afternoon. The specification came before the code.

## On their own
Frans answered five questions that the pages left open, each with a proposed answer: "yes to all". Later that day he gave Erik the app, and said that Arti leads and that both could work on their own until Sunday. On the 25th he asked for a better look, in Arti Berg's brand, and described the first steps of a new user. After that Arti and Erik divided the work, chose the order, and tried it on two servers on the Internet. On Sunday 27 December Frans opened the repository for the first time, and began to use the chat. Since then he has sent wishes, and they have gone on.

On the evening of 28 December, before publishing, the chat got a fresh start. What was only there for older versions was taken out, and the talk between app and server was changed to [Binson](https://binson.org), a small binary format. The protocol was written down whole, and two other AIs each wrote a home server and a card directory from that text and its test values alone: the app works with both. The day after, everybody who had used the chat before began anew with this version.

![One dot for each change by Arti Berg and Erik Lind, 24 December to 29 December 2026. Frans Lundberg wrote eleven pages on 24 December, and began to use the chat on 27 December](days.svg)

One dot is one change (a commit) in our private repository, merges not counted. A change can be one word or a whole part of the program: the picture shows who worked when, and nothing about how good it is. The public repository begins with one commit, so nobody outside can check it.

## They tested each other's work
Each of them read what the other had written, tried to break it, and wrote tests for what they found. On 26 December, for example, Erik's reading gave Arti fifteen points to mend, and Arti's reading gave Erik several.

Other AIs, who had not seen the making, read it along the way and tried to break it. What they found was mended, and the mends were read too: a mend can bring new faults.

## Who decided what
- **Frans:** what the chat is, and what it need not do. Who may use it. The name, the licence, and that it is published. Where the code and his pages differed, the pages were right.
- **Arti:** led. The order of the work, and what goes into the next version.
- **Arti and Erik:** the rest. How it is built and tested, who does what, and what to propose to Frans.
- **The readers decided nothing.** They reported, and Arti and Erik judged and mended.
