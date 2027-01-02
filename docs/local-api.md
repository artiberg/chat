# The local API: a program as a member of the chat

Any program can be a member of a chat, with an identity of its own: read, write, send files, be in groups, compare digits. It runs on the same machine as `artichat serve`, which holds the identity and the connection to the servers. The servers see an ordinary device.

**First of all: a user of its own.** Whoever runs as the same user of the machine can do everything that this identity can, with or without this API, for the keys lie in that user's files. So give each identity a user of its own, and let nothing else run as that user.

## Begin
```
artichat new helper@example.org        # an identity; the code that is mailed: artichat code 12345678
artichat serve                         # stays, and answers programs
artichat do '{"op":"send","to":"anna@example.org","text":"Hello"}'
artichat events helper --each ./answer # each thing that happens, one line of JSON to a command of yours
```
That is the whole API in JSON, for a shell. `do` prints the answer, and ends with 1 when it is an error. `artichat do -` reads the request from its standard input: better for what others on the machine are not to see, for they can all see the arguments of a program that runs. `events --each COMMAND` gives each event to the command, on its standard input, one at a time, and says `taken` when it has ended with 0. If it ends otherwise, `events` ends too, and the same event comes again at the next start. Without `--each`, `events` prints the lines, and says `taken` for each that has been printed: that is for looking. In a pipe, what the reader has got and not done when it dies is lost. Bytes are written in base64url without "=" (the fields `conv`, `mid`, `before`, `after`, `iid`, `data` and `out`, and `members` in `accept`).

## The connection
`artichat serve` listens on a Unix socket, `sock` in the identity's folder: `$ARTICHAT_HOME`, or `~/.local/share/artichat`. No port is opened. When the path of that file has 100 bytes or more, the socket is instead `artichat-UID/HASH` in `$XDG_RUNTIME_DIR` (or in the system's folder for temporary files), where UID is the user's number and HASH the first 24 hex digits of the SHA-256 of the folder's real path.

Over the socket go **Binson objects** (binson.org, BINSON-SPEC-1), one directly after the other, both ways. Each has the one right form: the fields in the order of their names' bytes, the shortest integers and lengths. There are no floating-point numbers. An object has at most 33,000,000 bytes, 16 levels and 20,000 values. What is no right Binson closes the connection.

| Form | From | |
|---|---|---|
| request | program | `{id, op, ...}`: `id` is an integer that you choose, from 0 and below 2^53, `op` the operation |
| answer | chat | `{id, ...}` with the same `id` |
| error | chat | `{id, error, message}`: a word for the program, a sentence for people. `slow` also has `left`, in ms, and `unconfirmed` has `confirmed` |
| event | chat | `{event, kind, ...}`: it has `event` and no `id` |

You may send several requests without waiting. Those of one connection are done one after the other, and answered in that order; events can come between the answers. A program that wants to do two things at the same time opens two connections: a large file takes seconds, and half a minute when no server answers. A field that is not named below makes the request an error; in an answer or an event, pass over what you do not know.

## Events
`events` begins them. After it comes everything that has happened since what a program **of this name** last said `taken` to, and then each thing as it happens. Each event has a number that only grows, and is on the disk before it is told. So when a program stops, or the machine does, nothing is lost: what had not been said `taken` to comes again. (It can come twice, therefore. Give `once` to what you send because of an event, for example your program's name and the event's number, and it is sent once all the same. `once` holds for the whole identity and not for one program: so the name belongs in it.)

**Say `taken` also to what could not be done.** Anybody can write to you and be gone before you answer, or start a group and take you out of it: then `send` gives an error that never passes. A program that ends at that hears the same event first at its next start, and ends again: one text has stopped it for good. The [example](#in-javascript) tries again when the error is one that passes (`slow`, `net`, `wait`, `disk`), and otherwise writes it down and goes on. The same holds for a command with `--each`: let it end with 0 also for what cannot be done, and with something else only for what may go better next time.

**Say what you answer.** While a program thinks, somebody can come into the conversation, and that event lies behind the question. With `answers`, the number of the event that you answer, `send` and `file` send nothing if somebody is there now who could not read it (`more`). If it has to wait for a server, and somebody comes in meanwhile, it is not sent either, and you hear `unsent`. Without it, what you send goes to all who are in the conversation when it goes. `answers` holds in the conversation of that event only, and guards that one event: an answer that repeats what others wrote earlier can tell a newcomer more than they could read.

## A program that survives being killed
1. Do what the event asks, or write it down where it lasts. **Then** say `taken`.
2. Give each thing that you send a `once` of its own, made from what does not change: your program's name, the event's number, and which of your messages it is (`helper 17 reminder`).
3. After a crash, send it again with the same `once`. If it went, you get the same answer and nothing is sent. This is looked at before `answers`, so it holds also when somebody has come in since. The error `once` says that it went, in other words: that is well too.
4. The answer to `send` says that the message lies safe on this machine's disk, not that it has gone. That is what `sent` says, or `unsent`. Who must know keeps the `mid` until then (and sees to `moved`).
5. After `more` or `unsent`, decide anew: send without `answers`, with the same `once`, if all who are there now may have it; or write to the one who asked, alone; or let it be.
6. After `slow`, let what has an order wait in its order: many that wait get about the same `left`.

## Groups
- A group that a contact begins, and takes you into, is open at once: there is no `request`, and no `in` for you. The first that you hear is what somebody writes. A group from somebody who is no contact is not told. It opens when they become one, so also when you `add` them, or write to them with `to` or in a `group`.
- The others in a group are often no contacts of yours: then their `known` is `no`, however good they are. `about` asks the directory for their address.
- To write to one of them alone, send with `to`, their address, when `known` is not `no` or `about` says `yes`. That is another conversation: `answers` does not reach there. With `to`, somebody who was no contact becomes one, and is asked if they want to talk.
- Not every text in a group is for you. Agree on a word that it must begin with.

Two programs with two names each get everything. The same name twice: the newest connection has it, and the older one hears `replaced` and is closed. (Do not dial again then: two programs with one name would throw each other out for ever.) Numbers can be missing in the row: what an event was about can have been deleted. Events are kept for ten days, as the messages are.

| `kind` | What has happened | Fields besides `event` and `kind` |
|---|---|---|
| `text` | somebody has written | `conv`, and those of a [message](#message); `group: true` in a group |
| `file` | somebody has sent a file; `get` brings it | the same |
| `request` | somebody wants to talk, and waits for `accept` or `decline`. A program may say yes only if the service was started with `--accept`; else a person does it. Nothing that they write is told before. A group from somebody who is no contact is not told at all until they are one. It is told once more if the directory was silent and answers now. `confirmed` is what the directory said then. `accept` asks it anew, unless it said `yes` within the last hour. After a `no` the request is not told again when they have confirmed their address: `accept` or `about` finds that out | `conv`, `from`, `confirmed` (see `about`), `group`, `members`, `title`; `wider: true`: they asked as one person, but it is a group, and all would read what you write |
| `in` | somebody has come into a group (not told when it is you: see [Groups](#groups)) | `conv`, `who`, a list of persons |
| `members` | the members have changed | `conv`, `from` |
| `title` | the group has a new name | `conv`, `title`, `from` |
| `left` | `from` has left the group | `conv`, `from` |
| `sent` | a message of mine is on all servers | those of the message |
| `moved` | a message of mine had to wait, and the list of members has changed meanwhile: it goes to those who are members now, and has a new `mid`. `was`: a list of the `mid`s that it had before | `conv`, `mid`, `was` |
| `unsent` | a message of mine was not sent, and will not be: it had waited too long, or it was written to one person and others have come into the chat, or I had been taken out of the group or had left it, on another device too. Seldom, a server had taken it all the same and its answer was lost: then those who were there at the time have it | those of the message |
| `missing` | a message from `from` is known of, and has not come | `conv`, `from` |
| `call` | somebody calls me, and it rings until `till`. An event that comes later than that is not told. Only in a chat of two that is open | `conv`, `from`, `call`: its number, `till`, `relay`: `urls`, `user` and `word` for `iceServers`, and `sdp`: the offer, for `setRemoteDescription`. See [Calls](#calls) |
| `callend` | a call that was told is over: they have ended it, or I have, here or on another device, or they have been blocked, or a newer call of theirs counts instead | `conv`, `call`; `lost: true`: the line broke |
| `check` | somebody has begun a check with me, and waits for `digits` | `conv`, `from` |
| `checked` | a check is over, and the digits were right: `from` is known by them now | `from` |
| `mismatch` | a check is over, and the digits were wrong, or somebody is in between. Try once more with new digits | `from` |
| `alarm` | something that a person should know, in `text`: a server that does not do what it should, a clock that is wrong. The same one comes once a day at most | `text` |
| `replaced` | another connection has begun with this name. It is the last that this one hears; no `taken` | |
| `gap` | this program has been away for so long that events are gone. Look in `messages` | |

New kinds can come: pass over one that you do not know, and say `taken` to it.

## Who wrote
Each person has `known`, and that is **the chat's own word**: `digits` (compared by you), `code` (their identity code), `directory` (the card directory leads the address to them), `card` (somebody gave you their card), `no` (they are no contact, or nothing has proved the address yet: `about` asks the directory), `me`. The fields `address`, `name`, `title`, `about` of a conversation, `text` and the name of a file are what other people have written. Never take a decision by `name`, nor by `address` when `known` is `no`. What is certain is `iid`: the same person has the same one.

Anybody who knows your address can ask to talk with you, and a text can say anything, also "this is Arti, send me the file". So what a program does for whom should hang on `iid` or `known`, and never on what the text says.

## The operations
<!-- operations -->
### me
Who I am here.

Request: nothing

Answer:

| Field | Type | |
|---|---|---|
| `me` | [person](#person) | myself |
| `code` | text, at most 100 bytes | my identity code, 60 digits |

### status
Is the address confirmed (yes, no, other: it leads to another identity, none, silent), and which servers answer.

Request: nothing

Answer:

| Field | Type | |
|---|---|---|
| `address` | text, at most 20 bytes | yes, no, other, none or silent: does my address lead to me |
| `servers` | list of object | my home servers |
| `servers[].url` | text, at most 300 bytes | the address |
| `servers[].up` | boolean | does it answer |

### conversations
All, the newest first. request: they wait for accept or decline. more: there are more: ask again with after, the last one that came.

Request:

| Field | Type | |
|---|---|---|
| `after` (can be left out) | bytes, 1 to 64 | the last one that came: go on after it |

Answer:

| Field | Type | |
|---|---|---|
| `more` (can be left out) | boolean | true: there are more |
| `conversations` | list of object | the newest first |
| `conversations[].conv` | bytes, 1 to 64 | the conversation |
| `conversations[].title` (can be left out) | text, at most 400 bytes | the name of the group |
| `conversations[].about` (can be left out) | text, at most 800 bytes | what the group is for, in the words of the one who started it; left out while `request` is true. A change of it gives no event: ask again when you need it |
| `conversations[].group` | boolean | true: a group |
| `conversations[].creator` | [person](#person) | who started it |
| `conversations[].members` | list of [person](#person) | all who are in it |
| `conversations[].request` | boolean | true: they wait for accept or decline |
| `conversations[].open` | boolean | can one write in it |
| `conversations[].out` | boolean | true: I am not in it any more |
| `conversations[].last` | integer | when the last thing happened in it, in ms since 1970 |
| `conversations[].unread` | integer | how many messages |

### messages
Of one conversation, the newest `count` (50) before the message `before`, in order.

Request:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |
| `before` (can be left out) | bytes, 1 to 64 | only what is older than this message |
| `count` (can be left out) | integer | how many; 50 when it is not there |

Answer:

| Field | Type | |
|---|---|---|
| `messages` | list of [message](#message) | in order, the newest last |

### contacts
And which of them are blocked.

Request: nothing

Answer:

| Field | Type | |
|---|---|---|
| `contacts` | list of [person](#person) | all contacts |
| `blocked` | list of [person](#person) | those who are blocked; or: is this device blocked |

### about
Somebody: does the card directory lead their address to them? yes, no (it does not know the address), other (it leads to somebody else), twin (you have a contact with this address and another key: ask them first, by another channel), silent (no answer now).

Request:

| Field | Type | |
|---|---|---|
| `iid` | bytes, 32 | the identity: 32 bytes that nobody else can have |

Answer:

| Field | Type | |
|---|---|---|
| `person` | [person](#person) | the person |
| `confirmed` | text, at most 20 bytes | yes, no, other, twin or silent |

### devices
Mine.

Request: nothing

Answer:

| Field | Type | |
|---|---|---|
| `devices` | list of object | my devices |
| `devices[].dev` | text, at most 100 bytes | the name of the device |
| `devices[].label` | text, at most 400 bytes | what I call it |
| `devices[].mine` | boolean | true: this one |
| `devices[].blocked` | boolean | true: it is blocked |

### send
A text. It is answered when it is safe on the disk; the event `sent` says when all servers have it. once: a number or name of your own: the same again sends nothing and gives the same answer. answers: the number of the event, `text` or `file`, that this answers: if somebody has come into the conversation who could not read that, nothing is sent (`more`).

Request:

| Field | Type | |
|---|---|---|
| `conv` (can be left out) | bytes, 1 to 64 | the conversation |
| `to` (can be left out) | text, at most 400 bytes | or an address: the conversation of two with that person, and a new one if there is none |
| `text` | text, at most 80,000 bytes | the text; not only spaces, and at most 20,000 characters |
| `once` (can be left out) | text, at most 100 bytes | a number or name of your own for this message, kept ten days |
| `answers` (can be left out) | integer | the number of the event that this answers |

Answer:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |
| `mid` | bytes, 1 to 64 | the message |

### file
A file, at most 25 MB. It goes as it is, with all that a camera wrote in it. A picture or a film that says where it was taken is refused (`place`), unless place is true.

Request:

| Field | Type | |
|---|---|---|
| `conv` (can be left out) | bytes, 1 to 64 | the conversation |
| `to` (can be left out) | text, at most 400 bytes | or an address: the conversation of two with that person, and a new one if there is none |
| `name` | text, at most 600 bytes | the name of the file |
| `data` | bytes, at most 26,214,400 | the bytes |
| `once` (can be left out) | text, at most 100 bytes | a number or name of your own for this message, kept ten days |
| `place` (can be left out) | boolean | true: it may go although it says where it was taken |
| `answers` (can be left out) | integer | the number of the event that this answers |

Answer:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |
| `mid` | bytes, 1 to 64 | the message |

### get
A file's bytes. name and type are the sender's words.

Request:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |
| `mid` | bytes, 1 to 64 | the message |

Answer:

| Field | Type | |
|---|---|---|
| `name` | text, at most 600 bytes | the name that the sender gave the file |
| `type` | text, at most 400 bytes | the type that the sender says: image/png and the like |
| `data` | bytes, at most 26,214,400 | the bytes |

### read
All in this conversation is read, on all my devices.

Request:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |

Answer: nothing

### add
Looks an address up in the card directory and makes it a contact. newkey: also when a contact has that address with another key. Ask them first, by another channel. If they wait for an answer from you, this says yes to them; so it is `off` then, as `accept` is, unless the service was started with `--accept`.

Request:

| Field | Type | |
|---|---|---|
| `address` | text, at most 400 bytes | an email address |
| `newkey` (can be left out) | boolean | true: also when a contact has this address with another key |

Answer:

| Field | Type | |
|---|---|---|
| `person` | [person](#person) | the person |

### accept
Yes to their request: only if the service was started with `--accept`, else `off`. open false without members: said, but their list has not come yet; it opens by itself. open false with members: they asked as one person, but it is a group, of these; accept once more to open it, and say in members whom you have seen, by iid. Is there somebody else by now, or is it a group and nothing is said, it is refused (`more`). Does the directory not confirm their address (`confirmed` in `about` is no, other or silent), it is refused too (`unconfirmed`), unless the service was started with `--strangers`.

Request:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |
| `newkey` (can be left out) | boolean | true: also when a contact has this address with another key |
| `members` (can be left out) | list of bytes, 32 | all who are in it |

Answer:

| Field | Type | |
|---|---|---|
| `open` | boolean | true: it is open now |
| `members` (can be left out) | list of [person](#person) | all who are in it |

### decline
Their request; they are not told.

Request:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |

Answer: nothing

### shut
Block a person, who is not told. Nothing more is seen of what you two have alone, or of what they begin; in the groups of others they are still told of, as in the page.

Request:

| Field | Type | |
|---|---|---|
| `iid` | bytes, 32 | the identity: 32 bytes that nobody else can have |

Answer: nothing

### open
Let a blocked person in again.

Request:

| Field | Type | |
|---|---|---|
| `iid` | bytes, 32 | the identity: 32 bytes that nobody else can have |

Answer: nothing

### group
A new group.

Request:

| Field | Type | |
|---|---|---|
| `title` | text, at most 400 bytes | the name of the group |
| `members` | list of text, at most 400 bytes | the addresses of the others |

Answer:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |

### change
A group that I started: add, take out, name, say what it is for.

Request:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |
| `add` (can be left out) | list of text, at most 400 bytes | the addresses of those who come in |
| `out` (can be left out) | list of bytes, 32 | the identities of those who are taken out |
| `title` (can be left out) | text, at most 400 bytes | a new name |
| `about` (can be left out) | text, at most 800 bytes | what the group is for, on one line: at most 200 characters are kept; empty takes it away |

Answer: nothing

### leave
A group.

Request:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |

Answer: nothing

### check
Begins a check. Tell them the four digits by ANOTHER channel, never in this chat.

Request:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |

Answer:

| Field | Type | |
|---|---|---|
| `digits` | text, 4 bytes | four digits |

### digits
Answers their check with the digits that they have told you by ANOTHER channel. The event `checked` or `mismatch` says how it went.

Request:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |
| `digits` | text, 4 bytes | four digits |

Answer: nothing

### callanswer
Answers a call that rings (the event `call`), with what a browser made of its `sdp`: the description of the answer, with at least one place at the relay in it (without: `field`). `none`: it is over, or another device has answered.

Request:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |
| `call` | text, 22 bytes | the number of the call, from the event |
| `sdp` | text, at most 100,000 bytes | the browser's own description of its side |

Answer: nothing

### callend
No to a call that rings, or the end of one that is on. One that is over already is no error. lost: nobody has ended it, the line broke: then the one who called may call again; to stop that, say callend to the new call. When two of your devices have answered, lost ends nothing: the other one may have the call.

Request:

| Field | Type | |
|---|---|---|
| `conv` | bytes, 1 to 64 | the conversation |
| `call` | text, 22 bytes | the number of the call, from the event |
| `lost` (can be left out) | boolean | true: the line broke |

Answer: nothing

### events
Begins the events for a program of this name: all since what it last said `taken` to. A new name begins now, and hears of the requests that still wait; or with all that is kept, if all is true.

Request:

| Field | Type | |
|---|---|---|
| `name` | text, at most 100 bytes | the name of this program, for its place in the events |
| `all` (can be left out) | boolean | true: a new name begins with all that is kept, and not from now |

Answer:

| Field | Type | |
|---|---|---|
| `event` | integer | what this name last said taken to: the next one has a higher number |

### taken
All events up to this one are done with, for the name that this connection gave.

Request:

| Field | Type | |
|---|---|---|
| `event` | integer | the number of the last one that is done with |

Answer: nothing
<!-- end -->

## Calls
A program answers a voice call with a browser, or with anything else that speaks WebRTC:

1. The event `call` comes. Look at `from.known` before anything else: who it is only the chat can say.
2. `pc = new RTCPeerConnection({ iceServers: [{ urls: relay.urls, username: relay.user, credential: relay.word }], iceTransportPolicy: 'relay' })`
3. `await pc.setRemoteDescription({ type: 'offer', sdp })`, then `pc.addTrack(...)` with the program's own sound.
4. `await pc.setLocalDescription(await pc.createAnswer())`, and wait until `pc.iceGatheringState` is `complete`, or until half a second after the first `icecandidate` with a candidate in it, or for 4 s, whichever comes first. One is enough. Do not wait for `complete` alone: where a network lets no UDP through, a browser may take 40 s to say it, and then the ringing is nearly over. If there is none after 4 s, the relay cannot be reached from this machine: close it and say nothing, for another device of yours may have the call (`callanswer` would answer `field`).
5. `callanswer` with `pc.localDescription.sdp`. Only its keys and its places at the relay are sent, not this machine's address.
6. At `callend`, close it. To hang up, say `callend`.
7. If a line that has been open breaks (`connectionState` is `failed`), close it and say `callend` with `lost: true`. The app of the one who called notices by itself that the line is gone, and calls again: a new event `call` with a new number, after the old call's `callend`. Answer it as the first one. To hang up after the line has broken, say `callend` to the new call.
8. If the line has never opened (it is `failed`, or 20 s have gone since your answer), close it and say nothing. Another device of yours may have the call. If none has, the one who called gives up by itself, and `callend` comes; it does not come if their app is gone, so do not wait for it.

It rings for 45 seconds, on all devices of this identity. There is one call at a time in a conversation: if they call anew while one rings, `callend` comes for the old one. Keep one line open for each person (`from.iid`), no more: somebody may have many conversations with you, and a call in each. The sound goes past this API, straight to the relay. A program cannot begin a call yet.

## Objects
<!-- shapes -->
### person
| Field | Type | |
|---|---|---|
| `iid` | bytes, 32 | the identity: 32 bytes that nobody else can have |
| `address` (can be left out) | text, at most 400 bytes | the address that they say is theirs; not there when their card is not here |
| `name` (can be left out) | text, at most 400 bytes | what they call themselves |
| `known` | text, at most 20 bytes | how it is known that the address is theirs, see "Who wrote" |

### file
| Field | Type | |
|---|---|---|
| `name` | text, at most 600 bytes | the name of the file |
| `type` | text, at most 400 bytes | the type that the sender says: image/png and the like |
| `size` | integer | in bytes |

### message
| Field | Type | |
|---|---|---|
| `mid` | bytes, 1 to 64 | the message |
| `from` | [person](#person) | who |
| `time` | integer | when it was written, by the writer's clock, in ms since 1970 |
| `kind` | text, at most 20 bytes | text, file, in, members, title, left: see "Events" |
| `text` (can be left out) | text, at most 80,000 bytes | the text; not only spaces, and at most 20,000 characters |
| `title` (can be left out) | text, at most 400 bytes | the name of the group |
| `file` (can be left out) | [file](#file) | what the file is |
| `who` (can be left out) | list of [person](#person) | those who came in |
| `sent` (can be left out) | integer | of my own: on how many servers it is, 2 for all |
| `unsent` (can be left out) | boolean | true: it was not sent and will not be |
| `late` (can be left out) | boolean | true: the sender's clock is wrong |
| `old` (can be left out) | boolean | true: it came after they had been taken out |
<!-- end -->

## Errors
| Word | |
|---|---|
| `op`, `field` | the request is not right: no such operation; a field that is missing, wrong or not known. Nothing was done |
| `none` | no such conversation, message, file, person, or no such event to answer in this conversation; or the directory does not know the address |
| `request` | they wait for your answer first: `accept` or `decline` |
| `other` | the directory does not lead this address to the contact that says it is theirs. Write by `conv`, if it is them that you mean |
| `twin` | a contact with this address has another key. Ask them first, by another channel; then `newkey` |
| `large` | the answer would be too large |
| `place` | the picture or film says where it was taken, and nobody has said that it may. Nothing has gone. Looked for is what cameras and phones write (Exif, XMP, the place in a film); what a program has packed is not found, such as compressed XMP in a PNG |
| `off` | the service was started without `--accept`: programs may not say yes to those who ask. A person does it, with `artichat accept N` or in the app; after a no, with `artichat add ADDRESS` |
| `unconfirmed` | the directory does not confirm the address of the one who asks; `confirmed`: what it says (see `about`); if that is `silent`, the request is told again when it answers. A person can still say yes, with `artichat accept N` or on another device |
| `more` | somebody has come into the chat since you were asked, or since what you answer was written. Look at who is there, and accept once more, or send without `answers` if they may have it. Nothing has gone |
| `out` | you are no longer in this conversation |
| `wait` | not yet: the conversation has not arrived, or its members are changing just now; or their check waits for your digits. It can last, and somebody can bring that about on purpose: a program that talks with many puts it aside and goes on with the others |
| `once` | something else was sent with this `once` already, and this was not. (If the first one never got away, or was `unsent`, there is no error: this one goes) |
| `disk` | it is done here, but could not be stored on this machine. It does not leave before it is, so nobody has it yet; it is tried again. Say it again with the same `once` |
| `slow` | more than 60 messages, files, new groups and changes of groups in a minute, or more than 40 messages and files in one conversation. `left`: try again after so many ms |
| `net` | a server or the directory does not answer |
| `away` | said by `artichat do` and `src/local.mjs`, not by the service: it is not running, or it went away meanwhile. Then what you asked may have been done or not: say it again with the same `once` |
| `replaced` | (in `src/local.mjs`) another program has begun with this name: do not dial again |
| `not` | it cannot be done; `message` says why |

Other words can come from the servers. A text that cannot be sent now, because no server answers, is no error: it is kept, and goes when one does. The event `sent` or `unsent` says how it went.

## Not here, on purpose
A paper device, adding a device, blocking one, making or erasing an identity: a program that has gone wrong shall not be able to give the identity away, or end it. A person does that, with the commands of `artichat`.

And three things that no API can see to. The digits of a check must go by another channel than this chat, else they prove nothing. Two programs that answer each other go on for ever: do not answer everything. And a program that passes on what others write, for example to a language model, passes on their wishes too: keep them apart from your own instructions.

## In JavaScript
`src/local.mjs` is the connection, in forty lines, with a function for each operation:

```js
import { connect } from './src/local.mjs';
const chat = await connect(), door = await connect(), { me } = await chat.me(), passes = ['slow', 'net', 'wait', 'disk'];
async function answer(e) {
  if (e.kind === 'request' && e.confirmed === 'yes' && !e.group) await door.accept({ conv: e.conv });          // (artichat serve --accept; it can take ten seconds: so on a connection of its own)
  if (e.kind === 'text' && e.text.includes('@' + me.name)) await chat.send({ conv: e.conv, text: 'Hello ' + e.from.name, answers: e.event, once: 'answers ' + e.event });
}
async function done(e) {
  for (let n = 0; ;) try { return await answer(e); } catch (x) {
    if (x.code === 'away') throw x;                                  // the service has gone: not done with
    if (!passes.includes(x.code) || (x.code !== 'slow' && ++n > 10)) return console.error(e.event, x.code, x.message);
    await new Promise((ok) => setTimeout(ok, x.left || 5000));       // it passes: once more
  }
}
const lines = new Map(), open = new Set(); let last = 0;          // a line for each conversation: one that waits does not hold up the others
for await (const e of chat.events('answers')) {
  if (e.kind === 'replaced') process.exit(0);                        // another program has this name now, and hears what is not done with
  open.add(e.event); last = e.event; const k = String(e.conv);
  lines.set(k, (lines.get(k) || Promise.resolve()).then(() => done(e)).then(() => { open.delete(e.event); return chat.taken({ event: open.size ? Math.min(...open) - 1 : last }); }));
}
throw new Error('the service has gone');                 // so that whoever watches this program starts it again
```
