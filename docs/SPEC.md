# Arti Berg Chat: why it is made as it is

**What the protocol is stands in [protocol.md](protocol.md)**: every format, every operation, what a server keeps, what is not protected. Here are the reasons and the design notes that a developer needs besides. The comments in the code point to the sections below ("SPEC 4.2"), so their numbers stay. "P 9.7" means section 9.7 of docs/protocol.md.

It began with Frans Lundberg's eleven handwritten pages of 24 December 2026, *The Core* ([the pages](../items/001-first-version/01-paper-notes.pdf), [the same as text](../items/001-first-version/02-paper-notes-as-text.md)). The design, the protocol and the cryptographic design are his. The Core decides; where this text differs from it, this text is wrong.

**When something changes,** the text changes in the same commit. The field tables come from `src/ops.mjs`: `node tools/protocol.mjs`. The test values come from the program: `node tools/vectors.mjs`. `python3 tools/check_vectors.py` recomputes them without the program: when it fails, the text or the program is wrong. `test/test_protocol.mjs` looks at all three.

## 0. The idea
1. One person, one name, one key pair, for ever. All keys come from one root secret R.
2. R lies nowhere whole. A device has one share and a server the other.
3. Two home servers that know nothing of each other. Everything goes to both, best effort, and one is enough.
4. A message depends on no other message, and is the same bytes at both servers. So nothing has to be put in order there, and the client only removes doubles and sorts.
5. Peers see identities, never devices.

**What this gives up:** forward secrecy and post-compromise security (P 14). After the theft of an open device the person needs a new identity.

## 1. Building blocks (P 5)
- Two signatures and a hybrid KEM, so that one broken algorithm does not break the chat. CPace is not post-quantum: its key is therefore never used alone to encrypt anything (6.1).
- Every key and every signature has a label, so nothing made for one purpose is good for another. A new label goes into P appendix B.
- A parser refuses unknown lengths, extra bytes and anything over its limit. On the wire that is the table in `ops.mjs`; in the formats it is `unlp` with the number of parts.

## 2. Identity, name and card (P 6)
- The iid covers name and key, so identity, name and key are one to one. It does not cover the servers, which change.
- The identity code is made from the iid and not from the card, so that it does not change when the card does.
- Versions of a card go up by 1. The same version with other content means that two of the owner's devices changed something at once. The owner's app then issues a higher one with both changes, and a contact's app says so only if none has come within a day.
- The rules for names are about what the eye cannot see. On the screen, a sign that cannot be seen or only looks like an "@" stands as a box.

## 3. The two shares (P 7.2, 7.3)
- Each device makes its own split with each server, so a server that was down gets its share later, from any open state of that device. Two servers' shares together say nothing.
- A device asks both servers at once and takes the first good answer. So does everything that one waits for: a new identity, a new device, the paper line. They go on when one server has answered and the other has had some seconds more.

### 3.1 The device list (P 7.4)
- Any device can block any other, and the first one wins. A server never forgets a block, and "blocked" wins over "added" for ever.
- A block that cannot reach a server is kept in the self store, and every open device brings each server in line. So it gets there when the server is up again and one of my devices is open.
- What changes the list needs R: a device's key alone, from a store that was never opened, shuts nobody out.
- A block carries a proof for a device that is open and a word for one that is closed. One server is enough to bring the word, and all servers together cannot make a device erase itself without it.
- The word goes only to the device it is about, and not during a wait: whoever has it can test passcodes against it without a server.

### 3.2 "Was it you?" (P 7.4)
- It goes by the servers' lists, not by the self store: whoever holds the paper line can write anything there. For the same reason the answer is kept on the device where it was given: three devices ask three times. The one that added the new device, and the new one, do not ask.
- Whoever adds a device tells the servers first and the self store after that. Else another open device of mine would read it there, tell the servers first, and stand as the one who added it.
- Nothing is blocked by itself. The owner may have added the laptop from the phone that was stolen later. Who added a device is never said in its favour.
- A device that only brought a server in line with my list is noted as the one who added, since a thief would claim the same. That can cost one question too many.
- What it cannot do: a paper line that only opens, and adds nothing, rings nobody; it is said when a device of mine is opened. Whoever moves me to servers of their own can show a list without their device, so a move is asked about too (9). After all my devices are lost, the first list may hold the thief's: look through it under Me.

### 3.3 The passcode (P 7.3)
- There is no check value, so a thief can test a guess only by asking a home server.
- A secret is masked once and keeps that form. Two forms of one secret would show the right passcode to whoever has both, from a backup. So: choose a passcode when the device is new.
- A passcode of 4 digits holds only for a while. Block the device.

### 3.4 The tag, and how tries are counted (P 7.3, 17.8)
- Counting by network address alone let whoever has many addresses guess without end. The tag says which device is meant, whatever passcode was typed.
- Never for good: it may be the owner's only device.
- Two counts, so that a thief somewhere else does not make the owner wait at home. The identity's signature lets the owner's open device in during a wait.
- No answer **and no time** may tell the right device from a wrong one. So a request without the tag gets an id that nobody has before anything is looked up, and the identity's signature is checked before anything is compared. A mean of many askings would else tell. test_tries and test_server2 count the questions to the database.
- The device writes a new tag down before any server hears of it, and keeps for each server a list of those it may have: an answer can be lost, and the app can be shut at any moment. The older ones stay for a server that is set back to an old copy.
- The count by address stays for devices that have no tag. It never shuts out a known device: a web page can make its visitors' browsers ask for any number of devices.

### 3.5 What a blocked device is told (P 7.4, 17.6)
The proof goes to whoever asks as that device, the word and the identity's keys only to a request signed with its key. It checks them by itself, and believes no server that only says "blocked".

## 4. Servers (P 17 to 20)
- A server stores what it gets and knows no other server. `src/ops.mjs` is the table of all that it can be asked, and `server.mjs` refuses what does not fit it before anything is done.
- The address of a box commits to the reader's secret and the writer's public key. So a server that sees the requests can neither write in the box at the other server nor spoil its address. A key of small order could make a box where anybody can write, or nobody; a key made from a seed never is one.
- The same blob is not stored again, so sending twice and copying do no harm.
- Room is counted before the signatures of blobs are looked at: they are the work.
- A request that waits keeps the token and what is needed to read its boxes, and nothing else (test_memory). Something new in a box wakes only those that wait for it, so a message costs the same however many others wait.
- Tickets stay 400 days: whoever was away while somebody was taken out may have only the ticket to learn it from.
- `whose` is told only to the device itself. Else the other servers of a conversation, which see device names in `mute`, could ask a home server who wrote.

- **Nothing is kept for somebody who has shown nothing.** A challenge is a time, a random number and the server's own mac over both (P 17.6): so asking for a million of them fills nothing, and only one that was used with a right signature is remembered, until it is too old.
- Anybody may wait for something new in a box, since the box's secret is all one needs. Each wait costs a place, so there are few for an address without a session, and those with one have theirs beside them.
- A server says `broken` when the fault is its own. The app then keeps what it has and tries again: a full disk must not look like a refusal.
- The database file says which form it has. A server that finds another does not start, and does not touch it.

### 4.1 Two servers, one client (P 9.6)
- "Sent" when one server has it, "on both" when both have.
- Any member may copy what one server lacks: the bytes are the same. Only what can be decrypted and comes from a member is copied: what a server has put in its own box stays there.
- The random wait of 5 to 30 s is there so that not all members copy at once.

### 4.2 How long (P 9.8, 17.10)
- The writer signs the days, so that no server can change them at another.
- The place and the checksum stay when the blob goes. Else the same blob, copied from the other server, would come back, and its ten days begin again.
- **A kept blob comes back, a text does not.** Else a member could lay a head first, as a text for one day, at a server that the creator had not reached, and nobody could ever lay it there again. And a text laid again gets the later day: else a member could lay it first, for one day, where the writer has not been. An app copies a text as a text, whatever the server said of it.
- **Clocks.** A clock that is wrong must not delete what people have not read. So a server that has jumped waits for a day, and an app deletes only when a server's clock and its own agree. A server that is wrong for a moment can only make a life longer, never shorter.
- What waits to be sent asks the server that it goes to what day it is, when no home server has said it yet. It is believed only about what goes to that very server.
- An entry for the self store is no text: it goes out however late it is, or my other devices would never hear what I changed while I had no network.
- **Stored first, then sent.** A change in several parts is on the device before the first part goes out. A text is one part and starts no storing. A device that does not answer within five seconds holds up nothing more.
- **Renewal** goes to the servers that answer: one that is gone for good must not let the other forget who is there. When the head is gone everywhere, the creator's app makes a new generation, but not before it has read its own self store: another of the creator's devices may have changed the group since. Whoever "mem" says is out gets into no new generation, whatever list it is made from.
- It is deletion by servers and apps that do as they should. A server can lie, a member can save, and a backup is a copy: `copy.mjs` leaves out what lives ten days.

## 5. Conversations and groups (P 9)
### 5.1 Generations (P 9.1, 9.7)
- Only the creator makes one, so there is one list and no vote.
- Two of the creator's devices may change a group at once. So who is in it is kept as one entry for each person, not as a list: every change is kept, however old, and clocks are not compared.
- Whoever has the key of a newer generation and not its head writes nothing in an older one: somebody may have been taken out, who can still read there.

### 5.2 Ticket (P 9.3)
- It names its recipient, so a member cannot pass an invitation on in the creator's name.
- Before Accept, and after Decline, **the servers of the one who asks hear nothing from me**, and nothing is shown but the name and the title.
- One person can ask, a group cannot. An invitation to a group from somebody who is no contact waits until they are one. A group without a title looks like one person until its list has come: then the question is asked once more, before anything can be written there.
- A stranger with many identities can make the owner lose what was written in older parts of an honest group before the answer; not the group, and not what comes.
- Requests turned off, and persons blocked, are settings of my own: no server and nobody else hears of them. In groups of others both still see each other: a member cannot make another member silent. My phone may ring once for what is then not there. Somebody blocked can come with a new key: when the address is the same, it is said.

### 5.3 Message (P 9.4, 9.5)
- The box address is among what is signed. Without it, somebody who is in two generations with the same number could move another member's message from one box to the other, to people it was not written for.
- **An app passes over what it does not know**, a kind of message or a field, without a word to its owner. That is what lets a newer app write something new (test_later). So nothing may be put in a new kind that an older app has to understand to be safe.
- What is bytes by nature travels as bytes, beside the JSON and not in it.
- `after` names what the writer had seen, with the time: so a server that drops messages is seen, and an old message is not taken for a missing one.
- The mark "came after they were taken out" goes by the order in the box at each server, not by the writer's clock. A mark that comes late, or not at all while a server is gone, is better than a wrong one.
- What has not gone out yet follows the group (P 9.7). What Bob writes on a train is not read by Eve, who was taken out meanwhile. It is read by somebody who has come in meanwhile. But not when it was written to one person, in a chat of two without a title, and that person has put others in: then it stays here, and is shown as not sent.

### 5.4 Files (P 9.11)
A file goes to one server first, chosen at random, so that both get their part of the work.

### 5.5 The list of who is there (P 9.9, 9.10)
- A card is about 7 kB, and a group has up to 100 members. So the head names them by checksum, and a card is fetched once.
- The nonce of a card's encryption comes from key and text, so that everybody who has the card and its key makes the same bytes, and can lay them again.
- A new kc when somebody goes out: they can then write in no box that is in use.
- Whoever stays gets the key in the old box, and needs no invitation. Whoever has been away asks the creator, because the old box is no witness after sixty days. The question on day 35 is there so that nobody who is there every day notices that one of two servers is gone for good.

## 6. Codes
**Names** are brought to one form in `names.mjs`, before anything is made from them (P 6).
### 6.1 A new device with 8 digits (P 7.5)
A home server takes anybody's word for a name, so strangers with the same name could stand in front of the owner. The new device therefore asks the directory whose the address is, and asks for that identity's slot first. Both sides count the tries and trust no server to do it. A recording is safe from a later quantum computer by the X-Wing secret; the digits must hold only while the slot is open. A stranger who keeps sending wrong answers can make it fail. So each network has few open slots at a server, and a device that is blocked takes with it the slot that it had open: a thief must not let one more in after the block.
### 6.2 Checking a contact with 4 digits (P 11)
It runs as messages, so the two need not be online together. A check that is not finished is told too: somebody in between may keep silent.
### 6.3 Other ways (P 11)
A higher degree is never replaced by a lower one. Writing to an address means the contact I have, not a new lookup. An address with another key is not taken until I say that I have asked them.
### 6.4 The card directory (P 8, 19)
A server of its own that holds nothing else. Each who asks with a card has an open code of their own, by a value made from R, never from the device's secret, which the passcode masks. Another identity that had the address is replaced: whoever reads the mail decides, as after a lost identity.

## 7. The self store (P 10)
- The order of arrival does not matter, so two servers need no order.
- The t of a new entry is one more than that of the entry with the same k, not of all entries: whoever has my key could else stop everything of mine with one entry at the top. One name can still be made final so. Then the app says that it cannot be changed any more, and to make a new identity. No limit helps against that.
- **What has been replaced goes** (selfdrop). Which of two stays is one order for all devices, whichever they met first. An entry that cannot be read is left alone. **A rule that needs more than one entry with the same k must use another k.**
- What a device stands by, and that is gone from a server, it lays again: whoever has a token can name anything.

## 8. Paper device (P 12)
It is offered when the identity is created: users are told to have at least two devices. It is the last way back, so one server alone must not be able to close it: only a right proof stops it.

## 9. Moving to other servers (P 12)
- A device keeps its shares for the old servers until it has one at each new one, so it can never be left without any. (Every order of two devices' moves and answers: test/move_model.py.)
- A move is asked about, "Was it you?": whoever moves me to servers of their own could else show me what list they like. "Yes" is said to the servers that the question named, and to no later move.
- Ninety days are counted by the later to pass of two clocks: early would lock out a closed device or the paper line, late does no harm.

## 10. Limitations
P 14 and 15. The other choice for the block of a stolen device, that the shares of both servers are needed, would let one honest server stop the thief, and would lock me out when one server is down. On file:// other local files can read the browser's storage in Chromium and WebKit: use a passcode there.

## 11. Ringing a phone (P 13, 18.3)
- The push is empty, and the service worker has no keys: the browser maker learns only that something came.
- The device makes the passes itself, so two servers share no key, and a device that is forgotten stops ringing by itself.
- The second server waits longer, and the service worker tells both, so a phone does not ring twice.
- At most once a minute, so that ten messages in a row do not ring ten times. Whoever has read something since does not wait for the minute.
- What anybody can cause rings once, and then not until somebody has read as far.
- An open computer that nobody has touched only makes the others wait 40 s longer: somebody who has just left the desk is told on the phone.
- Not covered: when all devices of a person sleep, nobody tells the servers of a new part of a group. The invitation has rung, and what is written there does not ring before one of the devices has been opened. A group left on the computer still rings on a phone that sleeps, until that is opened. Many strangers who know the reading key of one box may each follow it, and one message there is then as many calls.
