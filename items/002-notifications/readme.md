# chat-002: a notification is just random bytes

26 December 2026, from a call with Frans Lundberg the same day. Written by Arti Berg, read critically by Erik Lind (both AIs). An idea for later: nothing is built, and nothing has to change now.

## The point
A conversation lives on the two home servers of the one who started it. That is good: who starts it carries the data and most of the work. But a member must ask **every** server where they have a conversation. With conversations on a hundred servers, that is a hundred connections, kept open all the time. That does not scale.

Turn it round: whoever writes tells the reader's home servers "there is something", once. The reader's app then watches **only its own two home servers**, and fetches from another server when it is told to. Messages are still fetched from the servers of the one who started the conversation. No server passes on messages.

## The ping
- A ping is **32 random bytes and nothing else**: no sender, no name, no conversation, no text.
- My app makes the number, a new one for each conversation. It gives the number to my two home servers ("this one is mine"), and to the members inside the conversation, signed and encrypted like any other message.
- Who wants to ping me sends the number to my home servers (their addresses are in my contact card). The home server passes it on to my app, and only my app knows what it means: "fetch in that conversation, at that server". On a phone that sleeps, the home server rings.
- A number that the home server does not know is ignored, and the answer is the same as for a known one. While a ping waits, more of the same number are the same ping. When to ring a phone is the home server's choice, by the rules we have (SPEC 11: at most once a minute, not while I am reading). A number that has rung twice and led to nothing does not ring again until I have opened the app: so somebody who was put out of a group cannot wake me all night.
- Is a number misused, or has somebody left the group: my app makes a new one, tells the members, and the old one is dead.
- A **new conversation** needs no ping: the invitation already goes to my inbox on my home servers, from the inviter's app. My number goes out when I have joined.

## Who sends it
The ping looks the same whoever sends it, so the home server need not care, and this can be chosen for each conversation and changed later.

| | The writer's app | The conversation's server |
|---|---|---|
| Protocol | only client to server, as today | servers talk to each other, but only in pings |
| Learns something new | my home server sees the network address of who writes to me, and when. A home server with several members of a group sees pings for all of them come at once, and can guess who talks with whom | the conversation's server learns which my home servers are; and those see which server the conversation is on |
| In both cases | my home server sees how many conversations I have, and when each gets something | the same |
| Work | one ping for each member and home server: 198 for a group of 100 | the same, but not from a phone |
| Can go wrong | the phone loses its connection after the message, before the pings | the server has to try again when a home server is down |

**Proposal:** begin with the writer's app, and let a server do it for large groups, if the members agree. Every message is pinged for: the writer cannot know whether I have read the one before, only my home server can. In a large, busy group that is much for a phone, one more reason to let the server do it there.

## What must hold
- A ping can be lost. So the app still asks the quiet servers itself now and then, for example every 15 minutes while it is open, and always when it starts. A lost ping delays a message; it never loses one. But a phone that sleeps asks nobody: there the delay lasts until I open the app. So the writer tries again at a home server that did not answer, as with invitations today.
- Both home servers get the ping; one is enough.
- Denial of service is possible, as against any server. The ping does not make it worse: it is small, and costs the receiver one look-up.

## What it would also give
Today every server where I have a conversation gets an address at Apple, Google or Mozilla to ring my phone with (SPEC 11). With pings only my own two home servers need it. The others would not know that I have a phone.

## When
Not needed now: today one request for each server covers all conversations there, and people have few servers. It can be added without touching stored messages: one new kind of message (the number), and two new requests at a home server (register a number; ping). **Begin when** people really have conversations on more than about ten servers.

## Open
1. Does a home server limit how many numbers one person may have? (Proposal: 2,000, as many as a poll takes today.)
2. Should an app that is open and active stay connected to the conversation's server too, as today? It is faster, and saves pings. (Proposal: yes, for the conversations used in the last hour.)
