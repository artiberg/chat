# Arti Berg Chat: the protocol

*For whoever writes a server, and for a security review of the protocol. 28 December 2026. Written by Arti Berg (an AI), from the source code.*

## 1. What this document is

Arti Berg Chat is an end-to-end encrypted chat. This text describes what goes between the app and the servers, what a server does, and what the app does with keys and messages. Somebody who has not seen the code can write a home server and a card directory from it, in any language, and look for faults in the protocol. Where a detail matters, the exact bytes are given.

- **Source.** The text is written from the code. File names in brackets, such as (proto.mjs), say where to look. The field tables in 18 and 19 are made from the program's own table of operations (ops.mjs), by `tools/protocol.mjs`.
- **Status.** New: the first version, December 2026.
- **To write a server:** read 2, 5, 6 (the name and the card), 7.1 to 7.5, 8, 9.2, 13, and then 17 to 21. Where the two parts of this text seem to differ, 17 to 21 count: they say exactly what a server does, and the first part says why.
- **To review the security:** sections 2 to 4 are the picture, the attackers and the promises, 5 to 13 the protocol, 14 what we know it does not protect against, and 15 where we would look first. In a hurry, read 2, 3, 4, 14 and 15.
- **Test values** are in the file `test-values.json` beside this text. Appendix D says what is in it.

Words: **encrypt**, **decrypt**, **sign**, **secret key** and **public key** have their usual meaning. A **share** is one of the two parts of a split secret. A **box** is a list of ciphertexts at a server; each ciphertext in it is a **blob**, and has a **position**: 0, 1, 2 and so on.

## 2. The picture

![The parties: Anna's two devices, Bob's devices, two home servers and the card directory](picture.svg)

1. A person is an **identity**: a name (normally an email address) and long-term keys. All keys come from one 32-byte **root secret R**.
2. **R is not stored whole.** It is split in two shares. Each device keeps one, and a home server the other, with a new split for each device and server. A device that starts asks a server for its share and computes R. While the app is open, R is in memory.
3. An identity has one or two **home servers**, normally two. They do not talk to each other. The app sends everything to both, and one is enough to work.
4. A **conversation** has a symmetric secret G. A message is signed with the writer's identity key and encrypted with a key derived from G. The same ciphertext goes to both servers of the conversation.
5. Peers see identities, not devices.
6. A **card** is the signed public data of an identity. The **card directory** maps an email address to a card. It is the default way to find somebody, and it is trusted until two people have compared (section 11).

The design chooses simplicity over some properties that other messengers have: there is **no forward secrecy and no post-compromise security**. Section 14 says what that means.

## 3. Who is there, and what each knows

| Party | Holds or sees | Trusted for |
|---|---|---|
| An open device | R, all keys, all messages | everything |
| A closed device | its signing key and its shares, on disk; the messages encrypted under a key from R | nothing beyond that |
| A home server | its share for each device; cards; device lists with labels and times; ciphertexts; who invites whom, by network address | handing out shares only to devices that are not blocked; keeping and delivering |
| A server of a conversation | ciphertexts, box addresses, times, sizes, network addresses. If it is also a member's home server: which identity follows which boxes, and so who talks with whom. | keeping and delivering |
| The card directory | addresses, cards, who asks for whom | the right card for an address, until the two people have compared |
| Whoever serves the web page | can change the program | not changing it (14) |
| The browser maker's push service | that a device was rung, and when | nothing |
| TLS | protects session tokens and metadata on the way | see 7.1 |

**Attackers to consider**

- **N**: controls the network and records everything, perhaps for a later quantum computer.
- **S1**: runs or has broken into one home server. **S2**: both.
- **D**: the card directory, or somebody who can read the victim's mail.
- **C**: has stolen a closed device. **O**: has stolen an open one, or has R in another way.
- **P**: has the paper line (12).
- **M**: a member of a conversation, or a former one.
- **X**: a stranger, with an account or without.

Combinations matter. S1 with C is the most important one. **In the simplest set-up, with two machines, one of them is at the same time a home server, the card directory and the place that serves the page**, so there S1, D and "whoever serves the page" are one party.

## 4. What the protocol is meant to give

These are the claims to test, each against the attackers named.

| | Claim | Against |
|---|---|---|
| G1 | Message texts and files can be read only by somebody who has G, or R of a member. This assumes the members have each other's right cards | N, S2, X |
| G2 | A message is shown as written by an identity only if it was signed with that identity's key, for this box: this conversation, this generation number and this G (9.4) | N, S2, M, X |
| G3 | One server, or both together, learn nothing about R from the shares they hold | S2 |
| G4 | A stolen closed device gives neither R nor messages, unless a server hands out its share. An honest server does so until it has heard of a block | C |
| G5 | A blocked device that did not have R in memory cannot be opened at a server that has carried out the block | C, P |
| G6 | Adding a device with 8 digits: somebody in the path, or anybody who knows the name, has at most 20 guesses in 10^8 for each code shown, and 5 more for each code typed on the new device (7.5) | N, S2, X |
| G7 | Comparing with 4 digits: somebody in between cannot make the check succeed, except with probability 10^-4 on each side of each run (11) | D, S2 |
| G8 | One server that is down, or lies by leaving things out, loses nothing that the other has | S1 |
| G9 | Messages recorded today cannot be decrypted later with a quantum computer, by somebody who has nothing else (14.10) | N |

**Not claimed:** that taking somebody out of a group is safe against that person in every case: they keep the old secret, and 9.7 and 9.10 say what they can still read or write. Nor forward secrecy, post-compromise security, deniability, hidden metadata, protection against a changed web page, or that a group's member list shows everybody who can read (a member can always pass G or the text on).

# Part one: keys, devices and messages

## 5. Building blocks

| Name in this text | Is |
|---|---|
| `lp(p1, …, pn)` | each part with its length in front, as 4 bytes, big-endian. A text is UTF-8, and all of it counts: U+FEFF at the beginning belongs to the text (many decoders drop it without a word). Whoever reads one demands nothing left over, and the exact number of parts except in lists |
| `u64 x` | x as 8 bytes, big-endian; at most 2^53 - 1 |
| `H(p1, …)` | SHA-256(lp(p1, …)) |
| `kdf(key, label, info = "", len = 32)` | HKDF-SHA-256; IKM = key, no salt, info = lp("artichat 1", label, info) |
| `mac(key, p1, …)` | HMAC-SHA-256(key, lp(p1, …)) |
| `AE(key, m, ad)` | XChaCha20-Poly1305 with a random 24-byte nonce, put in front of the ciphertext. ad: the associated data |
| `KEM` | X-Wing (ML-KEM-768 with X25519) as in draft-connolly-cfrg-xwing-kem, shared secret = SHA3-256(ML-KEM's secret, X25519's secret, X25519's ciphertext, X25519's public key, the six characters `\.//^\`): public key 1216 bytes, ciphertext 1120, seed 32, shared secret 32 |
| `Sign(sk, label, m)` | **both** Ed25519 over lp("artichat 1 " + label, m) **and** ML-DSA-65 (FIPS 204, pure) over m with the context "artichat 1 " + label. The result is lp(Ed25519 signature [64], ML-DSA signature [3309]). ML-DSA signing is randomized. Verification demands both, exactly two parts, and nothing after them |
| public signing keys | lp(Ed25519 public key [32], ML-DSA-65 public key [1952]): 1992 bytes. Both key pairs come from one 32-byte seed: kdf(seed, "sig ed25519") and kdf(seed, "sig ml-dsa-65") are the seeds of the two |
| `EncTo(pk, label, m)` | (ct, ss) = Encaps(pk); result lp(ct, AE(kdf(ss, label, H(ct, pk)), m, "")). No sender authentication by itself |
| `pad(m)` | the length of m as 4 bytes, big-endian, then m, then zeros up to a multiple of 256 bytes. The reader checks the zeros |
| `Split`, `Join` | Shamir 2-of-2 over GF(2^8) with the polynomial x^8 + x^4 + x^3 + x + 1, byte by byte. The secret is at 0, the device's share **d** at 1, the server's share **h** at 2 |
| `CPace` | draft-irtf-cfrg-cpace-21 with ristretto255 and SHA-512, initiator and responder. The draft's test vectors pass. Take the constants of ristretto255 from RFC 9496, 4.1: SQRT_AD_MINUS_ONE is the odd root there, and whoever computes it can get the other one, which only CPace shows |
| `scrypt` | N = 2^17, r = 8, p = 1, 32 bytes |

An identity's two halves of a signature are never used alone. Where a text or a JSON body holds bytes, they are written as **base64url** without padding.

The libraries are noble-hashes 2.5.1, noble-curves 2.5.1, noble-ciphers 2.5.0 and noble-post-quantum 0.8.0; a server verifies box signatures (9.2) with the Ed25519 of Node (OpenSSL). The code runs in JavaScript and is not constant-time in general. Shamir and the CPace wrapper are our own code (shamir.mjs, cpace.mjs).

The Ed25519 half of `Sign` is verified with the library's default, the permissive ZIP-215 rules. The box signature (9.2) is verified with OpenSSL's rules at a server. A signature made as RFC 8032 says passes under both, and an app makes no other. Another server may use the strict rules for both: what differs is only what somebody makes on purpose, for example a card that one of their own two servers takes and the other does not. That harms nobody else, since each reader checks the card again.

## 6. Identity, keys and card

**Creating.** The app draws R, 32 random bytes. Everything long-term follows from it (proto.mjs):

| Key | Derived as | Used for |
|---|---|---|
| Identity signing key IK | `Sign` key pair from the seed kdf(R, "identity sig") | cards, invitations, messages, registering, all that changes who has access |
| Identity KEM key IKEM | X-Wing key pair from the seed kdf(R, "identity kem") | receiving invitations |
| `self` | kdf(R, "self") | what my devices share (10) |
| `block` | kdf(R, "block") | proof that a block is mine (7.4) |
| `local` | kdf(R, "local") | the copy on the device's disk |

**Identity id.** iid = H("iid", name, Ed25519 public key, ML-DSA public key). The id covers the name and the signing key. It does **not** cover the KEM key or the servers: the card's signature does.

**Identity code**, to compare by eye or voice: 60 bytes from kdf(iid, "identity code"), in 12 groups of 5 bytes, each group shown as a number modulo 100,000. About 199 bits.

**The name** is an email address, or any other word for those who want no directory. It never changes. It has one form, and everything uses that form. `norm(name)` is made and checked in this order:

1. Unicode NFC. White space at both ends (Unicode's White_Space, and U+FEFF) is taken away (in a card there is none, or the name is not equal to norm(name)). U+0130 (a capital I with a dot) becomes "i". Then lower case, by Unicode's full rules and no language's own, and NFC again.
2. It has 1 to 80 characters (code points). None of them is white space, "|", a comma, U+2800, or of the Unicode categories Cc, Cf, Cs, Co, Cn, Zl, Zp, or has the property Default_Ignorable_Code_Point.
3. If there is an "@" in it, it must be an **email address** as below.
4. If there is no "@" in it but it looks like an address, it is refused: replace U+FF20, U+FE6B, U+24D0, U+24B6, U+1F150 and U+1F170 by "@", apply NFKC, and look anywhere in it for the regular expression `[^\s@]\s?@\s?[^\s@]+[D][^\s@]`, where D is `.` and U+00B7, 0387, 0660, 06D4, 06F0, 2022, 2027, 2219, 22C5, 3002, 30FB and A4F8. (The white space in it is for display names, where the app uses the same rule: a name has none after step 2, but NFKC can make one.)

The tables are those of the Unicode version that the program runs with (17 in the tests). Characters that are not assigned (Cn) are refused, so an older server refuses a name with a letter that is newer than its tables, and never reads it in another way.

An **email address** here is at most 80 UTF-16 units, has no character from U+0300 to U+036F after NFC, and has this form: letters, digits, combining marks (Unicode L, N, M) and `. _ % + ~ = & ' * / ! # $ ? ^ { } -` and the backtick, but no mark and no "-" first; then "@"; then two or more labels with a "." between, each of letters, digits, marks and "-", and with a letter or a digit first.

**Card.** 

```
body = lp("artichat card 1", u64 version, name, display name, public signing keys,
          KEM public key, lp(server, ...))
card = lp(body, Sign(IK, "card", body))
```

Whoever reads a card, the servers too, takes it only if all of this holds:

- it is at most 12,000 bytes, and all parts are there and no more; texts are valid UTF-8;
- the version is 1 or more; the name is equal to norm(name); the display name has at most 64 characters (code points);
- the KEM public key has 1216 bytes and can be used: every coefficient of the ML-KEM half is less than 3329 (the check of the encapsulation key in FIPS 203), and the X25519 half is no point that gives a shared secret of zeros;
- there are one or two servers, not the same twice, each in the one form of a **server address**: `https://host` or `https://host:port`, with the host in lower case (a name with other letters in its xn-- form), the port only when it is not 443, nothing after it, not even a "/", and at most 200 characters. What is a host is what the URL parser of the WHATWG says: an address is in its one form when that parser gives it back unchanged, but for a "/" at the end. (URL parsers of different years do not agree about which xn-- labels are right: whether such a label is a real name is not judged here, and nobody needs an address with a wrong one.) `http://` is taken only for 127.0.0.1, localhost and [::1], for tests, and there the port 80 is left out;
- the signature is right, by the key inside the card.

So a card proves only that its fields belong together. That it is *Anna's* must come from somewhere else (11).

Of two cards for one identity the **higher version wins**. If two different cards have the same version, the owner's app issues a higher one. If it has not done so within a day, the others are told.

**One identity is for ever.** There is no change of key. After a loss of R the person makes a new identity, and contacts must be checked again.

## 7. Devices and home servers

### 7.1 How a request is authorized
All requests are HTTPS POST with one Binson object (17). There are five kinds:

- **Signed by a device.** The device fetches a random 32-byte challenge c, used once, valid for 120 s, and signs lp(server address, c, operation, iid, device id, arguments) with label "request". Operations: `register`, `unlock`, `add`, `block` and `drop`. The last three carry a second signature by IK (7.4), and so does `register`, with a label of its own.
- **With a session token.** 32 random bytes, given by `unlock` or `register`, valid 24 h, kept in the server's memory, and refused once the device is blocked. It is a bearer token: TLS alone protects it. Operations: storing the device's own share, reading the device list, storing a newer signed card, reading, adding to and emptying entries of the self store (10), reading the inbox and taking tickets (invitations, 9.3) out of it, opening, answering and closing a slot for a new device (7.5), and ringing (13) for any device of the identity.
- **By a device's key alone.** A paper line knows its key and not its iid. `whose` tells which iid a device id belongs to, only to whoever signs lp(server address, c, device id) with that device's key, label "whose".
- **By a capability.** Reading and writing a conversation's boxes (9.2).
- **Open to anybody.** Sending an invitation to an identity, fetching a card by iid; for a new device, asking for the open slots of a *name* (gives iids and m1 of 7.5), answering one and waiting for the reply; ringing for a box that one can read (13), and, for whoever knows a subscription's 16-byte name, ending it or saying that a notification was shown.

The server's address in the signature keeps one server from using a request at another. The arguments are signed as the bytes that are sent, so nobody has to write them again in the same way.

### 7.2 A device, and the split of R
Each device has a signing key pair DS from its own random 32-byte seed. Device id = H("device", Ed25519 public key, ML-DSA public key), three parts.

For each home server the device makes a new split: with fresh random bytes a, d = R + a·1 and h = R + a·2 in GF(2^8). It stores d on disk first, then sends h to the server, then marks d as valid. h goes up inside TLS, with no encryption of its own. Each share alone is uniformly random. Two servers' shares come from independent splits, so they do not combine.

### 7.3 Opening
1. The device makes a one-time KEM key pair E and sends `unlock`, signed, with E's public key among the arguments.
2. The server checks the challenge, that the device is known and not blocked, and the signature. It answers with a token and EncTo(E, "half", h).
3. The device computes R = Join(d, h), derives the identity, and compares the iid with the stored one. All its servers are asked at once, and the first that fits is used.

E keeps h, on its way *down*, secret from somebody who records the traffic and breaks TLS later. The way *up* (7.2) has only TLS. Whoever recorded that and later breaks TLS has h, and with the stolen device or the paper line also R.

On the disk (IndexedDB) lie **always in clear text**: iid, name, servers, label and the ids of the conversations; and, **when there is no passcode, also the seed of DS and the shares d**. Also in clear text: the salt of the passcode, the tag (below), the random names under which servers ring this device, a code of the identity while a mail code is awaited, and a few settings of the page. The messages and the self store lie there encrypted under `local`.

**Passcode**, optional. The seed of DS and each share are XORed with kdf(scrypt(passcode, salt), "mask 2", nonce), where each secret has a random nonce of its own. The passcode is taken in NFKC. The record has no check value: a wrong passcode gives another, unknown device id, and only a server can tell. **A secret is masked once and keeps that form as long as it lives**, since two forms of the same secret would show which passcode is right to whoever has both, for example from a backup. For the same reason a record from before the passcode was set or changed shows it, together with a later one. **A dishonest home server that also has the device's stored record can guess offline**, since it knows the device ids. (The card directory gets nothing that is made from what the passcode masks.) So can anybody with that record and a copy of the server's data, such as a backup. The server's program does not encrypt its database: in the trial it lies in the open on the disk, and whoever has the machine or the disk can read it.

**How tries are counted.** A device with a passcode has a random name of 16 bytes, its **tag**, in clear beside the masked secrets. It is sent with every signed request, outside the signature, and is told to each home server once, inside a signed `unlock`. The server then knows which device is meant, whatever passcode was typed. Another device id with that tag is a wrong passcode, and is counted on the server's disk. Ten are free. Then the server gives no answer for 1 hour, and twice as long after each further wrong one, at most 24 hours. While it lasts, a right passcode gets the same answer as a wrong one. It is never for good, since it may be the owner's only device. A right one sets the count of its own side (see below) to 0, and the device tells its owner when that count was three or more. The owner's devices see in the list how many wrong ones there were in the last two days, on both sides together, and say so from five on. Section 17.8 has the exact steps.

- **Who comes without the tag,** or with another, is answered as an unknown device, whatever the passcode. The time must not tell either: the server first changes the id into one that nobody has (HMAC with a secret from its start), so it looks up and counts the same things as for an id that is not there.
- **The owner is not to be kept out** by a thief who goes on trying. An open device adds the signature by IK and is let in during a wait. The server checks that signature before it compares anything. And tries from addresses where the device has opened before have a count of their own, apart from all others. Both counts are on the disk, but which addresses those are is only in memory. A thief who sits at such an address (a café, an office, a shared address of a mobile network) can make the owner wait at every such address, since they have one count together.
- **A new passcode gives a new tag.** The server changes it only for a request with the signature by IK. When all servers that have a share for the device have heard, also those left in a move (12), a copy of the device from before opens nothing, with any passcode, and can keep nobody out. Until then the copy opens at the server that has not heard, and the app says so. The device writes a new tag down before it sends it, and keeps the older ones, eight in all, for a server that has not heard, or that is set back to an old copy.
- **How strong must it be?** For each right opening the thief gets ten free tries more on that side, and else one a day, at each of two servers. A thief who shares an address with an owner who opens the app every day has some thousands of tries a year. Four digits are too few against that; eight characters that are no word are enough. The app does not demand a length.
- **What is left:** after a server has restarted (or has seen more than 50,000 addresses), or from an address that is new to the device, the owner is counted with everybody else and can be made to wait. Each home server counts for itself. A server set back past eight changes of passcode knows none of the tags that the device has kept.

A device that has never had a passcode has no tag. For those, and for unknown tags, different unknown devices are counted from each network address for a day (IPv6: each /64), in memory. After 30 different ones, or 2,000 requests for unknown devices, only devices seen from there before get an answer, and requests that carry the signature by IK. Known devices are never shut out by this, because a web page can make its visitors' browsers ask for any number of devices. When more than 50,000 addresses have unknown devices counted, those counts are emptied. The list of addresses where known devices were seen has a limit of its own, also 50,000, and is emptied by itself. A tag is told at the first opening after the passcode was set; until a server has heard it, that device is guarded there by this count only.

### 7.4 The device list, adding and blocking
Each home server has its own list of the identity's devices. The self store (10) has the list that my devices agree on, and each open device brings the servers in line with it, every five minutes and when something changes.

**What changes the list needs R.** `add`, `block` and `drop` carry two signatures over the same bytes: one by the device (label "request") and one by IK (label "owner"). The server checks both.

- **add**: by any device on the list that is not blocked. The new device then stores its own share. The server keeps which device added which.
- **block**: by any other device on the list, with proof = mac(`block`, "blocked", device id) and a **word** = Sign(IK, "blocked", lp(iid, device id)). The server deletes the share, keeps both and ends the sessions. It can check the word and the signatures, not the proof. There is no unblocking.
- **drop**: takes away the shares of named devices at that server. The app uses it at old servers after a move.

**When a device erases itself.** An open device does so only for a right proof, and only from a home server that its owner has accepted on that device: whoever has R can write a card that names servers of their own. A device that has just been added counts the servers that the card names then as accepted, without a question.

A closed device has no R and cannot check the proof, but it can check the word: it knows its own iid and name, the server gives IK's public keys with the word, and iid = H("iid", name, keys). It erases itself for a right word about itself, from one server that it has a share for, **and for nothing else**. If another server has not heard of the block and opens it first, R is in its memory for a moment, and it is erased by the proof instead. If servers only say "blocked", however many they are, it stays closed, says so, and keeps what it has. The server gives the word only to a request signed by that very device, and not during a wait (7.3): whoever has the word can test passcodes against it without a server.

**"Was it you?"** Each device remembers for itself which devices it has told its owner about. A device it has not seen before, in any home server's list, leads to a question with a button to block it. So does a paper line that has been used. (What is a paper line is taken from its label at the server, and use within the first minute is not told.) The other devices are rung (13). In the first list that a device ever sees, those that the server says were added before it count as known. A list where the device itself is missing is not used. A dishonest server can leave a device out of its list. A list with more than 64 devices that are not blocked is one that no server may have, and counts as no answer.

**Who added it.** If a device was added by one that is blocked, straight or through others, the question says so, and it is asked once more about a device already answered for. What counts is what the home servers say, both of them, as long as they are the same as when the device was first met. After a move nothing is added. It is used against a device and never for it: whoever has R can make the owner's own open devices do the adding. While a move is unanswered (12), nothing is noted.

### 7.5 A new device, with 8 digits
O is the open device, N the new one. The servers carry the messages. O's user reads 8 random digits to N's user, or types them.

| Step | |
|---|---|
| O | sid: 16 random bytes; ek: one-time KEM key pair; Ya = CPace share, with password = the digits, channel id = lp("link", iid), session id = sid |
| O → N | **m1** = lp("link 1", sid, Ya, ek) in a slot at each home server |
| N | asks the directory whose the name is, if it is an email address, and waits at most 5 s for that; asks the servers for that identity's open slot, and if there is none for the open slots by *name*; makes Yb, (ct, ss) = Encaps(ek), a new DS |
| both | ISK = CPace key, with associated data "O" and "N"; **m2** = lp("link 2", Yb, ct, DS public keys, label); K = kdf(H(ISK, ss), "link", H(m1, m2)) |
| N → O | m2 with a sixth part added: mac(K, "N") |
| O | checks that value. Wrong: answers "no", tells the user, counts one try. Right: shows the label and asks "Add this device?" |
| O → N | after yes: `add` at the servers, only then the entry in the self store (or another open device would add it first and stand as the one who did, 7.4), then AE(kdf(K, "link last"), lp(R, server, …), "link 3") |
| N | checks that R and the name give the slot's iid; opens; makes its own splits |

A slot lives 10 minutes. O keeps the same Ya for all answers to one code. **Both sides count for themselves**, since the check value tells whoever reads it whether one guess was right. O takes 20 wrong answers in all, from its two servers together, and then stops. Anybody who knows the name can answer, and so also use up those tries; then nothing is added. (A server takes at most five answers to a slot from one network address.) A slot that lies at both servers (the same iid and m1) gets the same m2 at both, so that neither can keep it back. O counts that as one try, and gives its last word at both. N answers at most five slots for the same name and digits, whatever the servers show and however often the button is pressed, as long as its page is open. It must be able to answer more than one, because a home server does not know who really has a name. The directory's word only decides which slot is asked for first: the digits decide which one is right.

## 8. The card directory
A server of its own (cards.mjs; its operations are in 19). It has one card for each email address.

- **claim** (card): mails a code of 8 digits to the address in the card. **confirm** (iid, digits): from now on the address leads to that card. A code lives an hour and takes 5 tries. The card is public, so anybody can ask for a code with it. Therefore the owner's app lays k = mac(R, "claim") beside the card and shows it again with the digits: each k has an open code of its own, and nobody else can use up the owner's tries or replace their code. There are at most 3 codes an hour for one address, and a stranger can use them up, so that the owner waits an hour. Another identity that had the address is **replaced**: whoever reads the mail decides.
- **put**: a newer version of the card of the same identity, without mail. Nothing but the card's signature is asked for, so whoever has R can put a card there with servers of their own.
- **card** (address): open to everybody.

Somebody who does not read the mail can also guess: 15 tries an hour at 8 digits for one address, about 0.13 % in a year of trying without a pause.

There is no log that the public can check, so a directory that lies to one person only is found by comparing (11), not by itself.

## 9. Conversations

### 9.1 The secret and the generations
The creator draws r (16 bytes) and G (32 bytes). Conversation id: cid = H("cid", creator's iid, r), so nobody else can claim to be the creator. A conversation has **generations** g = 1, 2, 3 …, each with a new random G. A new one is made when members, title or description change, and when no server that answers has the head any longer (9.8). Only the creator can make one. A group has at most 100 members. The servers of a generation are the creator's home servers when it is made, so members connect to servers that the creator has chosen: for a creator who is already a contact, without being asked.

From G, with i = lp(cid, u64 g):

- rcap = kdf(G, "box read", i), the right to read
- wsk = kdf(G, "box write", i), an Ed25519 secret key: the right to write; wpk is its public key
- msgkey = kdf(G, "msg", i), the key for **all** messages of the generation

### 9.2 Boxes
rh = H("box read", rcap); **address = H("box", rh, wpk)**.

- **Write**: send rh, wpk, the blobs, and for each blob an Ed25519 signature by wsk over lp("artichat append", address, H("blob", blob)), and one over its days (9.8).
- **Read**: send rcap and wpk.

The server computes the address from what it gets, so the address itself is the access rule. A server that has seen rcap can read the same box at the other server (ciphertext), but it cannot write there. Blobs have positions in a box, and an identical blob is stored once. How long a blob stays, the writer says (9.8). Everybody who has G writes with the same wsk, so the keys do not tell members apart. Other things do: an open device asks for all its boxes in one request, at a home server together with its session token, and with ringing on the writer names its own devices (13). **A home server of the writer that also holds the conversation can see who wrote a message, when the writer has ringing on.** Another server sees only that the same person wrote (13).

### 9.3 Invitation
```
body   = lp("ticket 1", cid, r, u64 g, G, creator's card, recipient's iid, title, lp(server, ...))
ticket = EncTo(recipient's KEM key, "ticket", lp(body, Sign(creator's IK, "ticket", body)))
```

The **ticket** is the encrypted invitation. It goes to the inbox of the recipient at each of *their* home servers. Whoever comes into a group gets one, and whoever could not be reached with an earlier one. Those who stay find the key of the next generation in the box of the old one (9.7). When somebody is taken out, those who stay and have a home server that is not one of the group's get a ticket as well: the group's servers could keep the "next" from them, and their own server is then the one that tells. Such a ticket is sent with `quiet`, so that no phone rings for it. A sender who got no answer lays the ticket again, so the same one can come twice, also after it was taken away: the reader's app knows a generation that it has. Anybody may put something in an inbox: at most 64 kB each and 500 in all, and those older than 400 days go when the next one comes. The recipient checks: decrypts, own iid, card, cid = H("cid", card's iid, r), signature. A title over 200 characters is refused. Nothing is read from the conversation's servers before the recipient has accepted, or already has the creator as a contact.

**Requests.** What comes from somebody who is no contact is a request, and waits for a yes. Only a chat of two can ask: an invitation to a group from a stranger is not shown, and waits in the inbox until the creator is a contact (the newest five from one person). What tells them apart before the yes is the title. If the list then has more than two members, the app asks once more, and writes nothing there before. This holds until a text of mine lies at a server. One that was refused, or that still waits on the device, does not count: it does not leave before the question is answered (and if it was written to one person and there are more, not at all, see 9.8). A second yes before the list has come does not take the question away. A yes counts for the members that were shown: if somebody else has come in since, the app asks again. At most 5 requests from one person and 50 in all are open. Until one is answered the app takes in at most three generations of it. The others wait in the inbox, the newest 17 of each conversation, 200 in all from strangers and 200 from those the app knows. Above that the oldest of the conversation with the most is taken away; among equals, of one by chance. The user is told when strangers' invitations go. Answers to a question of another device of mine wait there too (9.10). After a no they are taken away, and no more are read. Whoever has been declined 3 times is not heard again. A contact who has begun 20 chats in ten days that are not answered must ask too. The owner can turn requests off, and can block a person: both are settings in the self store, and no server and nobody else is told.

### 9.4 Message
```
m    = lp("msg 3", cid, u64 g, box address, sender's iid, u64 time, after, kind, body, data)
message id = H(m)
blob = AE(msgkey, pad(lp(m, Sign(IK, "msg", m))), box address)
```

The time is in milliseconds. `after` names up to 8 earlier messages that the sender had seen last: an `lp` with one part of 40 bytes for each, the message id and then as u64 the time that its writer stated (0 for the kinds head, next, leave and card). The time is there because messages are deleted (9.8): an old one must not be taken for a missing one. A message that is not a text or a file names no text of its own sender that no server has yet, but what that one names: the text may go out under the next list only, with another id (9.7), and everybody would be told that something is missing. The box address is among what is signed, so nobody who can read a message can move it to another box: two generations with the same number (9.7) have different addresses.

| Kind | Meaning | Taken from |
|---|---|---|
| text, file | content | members |
| head | first in a generation: who is there (9.9) | the creator |
| next | "there is a generation g'; these are out"; the key of it for those who stay (9.7) | the creator |
| leave | "I want to leave"; the creator's app then makes a new generation | members |
| card | my new card | about the sender only |
| check1, 2, 3 | comparing with 4 digits (11) | members |
| call | a voice call: its beginning, its answer, its end (9.12) | members |

The body is the text itself for `text`, empty for `card`, and JSON for the others but `leave`, where it is not looked at. **Data** is what is bytes by nature, as it is:

| Kind | Data |
|---|---|
| card | the card |
| head | the creator's card |
| next | lp(one key for each who stays) (9.7); empty in a "next" with `again` |
| file | the content of a small file; empty when it lies apart (9.11) |
| all others | empty |

Data where none belongs makes the message wrong, and so does, in the JSON, the name under which the app keeps those bytes: `by` in a head, `keys` in a next, `data` in a file, whether the file is small or lies apart. Appendix A has the fields.

**What a reader checks**, in this order: decryption with the box address as associated data; that the signed address is this box's; cid and g; what the body must look like; for texts, files and checks that it has not been deleted here and is not too old (9.8); whether the message is already known, and then it is passed over; for a "next" that it comes from the creator. Then for a head that it comes from the creator, names this box, has the creator's card and my own identity in it, and that the signature is right by that card. For all others that the sender is in the head's list and that the signature is right by the sender's card. Before the head has come, or the sender's card, messages wait. The **first** valid head read in a box counts, and later ones in the same box are ignored. (Two generations with the same number have a box and a head each: which of the two counts is in 9.7.) The members' cards come from the creator, and the member list of a group does not show how each was checked.

**What an app does not know, it passes over.** This is what lets the protocol grow without a new version of everything.

- **A kind that it does not know:** the message goes through the same checks as a text, but for what its body must look like. If they are passed, it is kept in its place with its content (without it, if kind, body and data are more than 30,000 bytes together), for as long as a text, and nothing is shown and nothing said. So a later message that names it in `after` does not say that something is missing. The same holds when it has data: that is what lets a later version add kinds that carry bytes. When the app has become newer it may show what it kept, but only of a kind that every member may write, since nobody has looked at that yet.
- **A field that it does not know** in the JSON of a kind that it knows: the field is passed over, and the message counts.

So a new kind must be one that an older app can miss without harm to anybody.

### 9.5 Order, time and gaps
The time in a message is the sender's own. A sender uses max(own clock, highest time seen + 1). A time more than 10 minutes ahead of the reader's clock is not believed: the message gets the time of its arrival, or the highest time seen + 1 if that is later, so that it stands last also when the reader's clock has been set back. That then counts as a time seen. Messages are sorted by time, then by id. If a message names an earlier one in `after` that has not come within a minute, the reader is told that something is missing, unless the time stated beside it says that it has been deleted since. This is the only sign that both servers have left something out. There is none for the newest messages.

### 9.6 Two servers
The sender puts the same blob at both servers and tries until each has it, a text or a file for at most ten days (9.8). A reader follows both, removes duplicates by the hash of the blob, and after 5 to 30 s (random) copies to one server what only the other has. It copies only what passed the checks of 9.4 (what waits for its head, and later heads, are copied too). The reader names the hash of the last blob it has from a server. If the server does not have it at that place, it has been set back, and the reader starts from the beginning.

If a server refuses one blob with the error `bad`, that one is tried there again each hour, and everything else goes on. Other errors, such as `full`, make all that is meant for that server wait.

### 9.7 Changing a group
The creator's app keeps one entry for each person added or removed, with the "leave" messages already answered, in the self store. From these any of the creator's devices works out the wanted list. If it differs from the current head, it makes generation g + 1. If two devices do so at once, the head with the smaller message id counts (ids are compared as base64url text, here and in 10, not as bytes), and the two lists are joined in a further generation. Whoever has left is also written down as out, since the "leave" itself is deleted after sixty days. A "leave" that comes late, from another device of theirs, does not count if one from the same generation, or from one with a higher number, has been answered already.

**Until one of the creator's devices has been on, whoever has left still has the key.** Nobody else can make a new list. The app of the one who has left closes the conversation at once: it sends nothing more there, and shows nothing that others write after the "leave". A message came after it if the order at the servers says so (as in 9.7 for somebody who was taken out), or if the time that is shown does. But the time does not count for what the "leave" builds on, by `after` (9.4) from message to message: that was mostly seen by the one who left, and a clock may be wrong. That holds also in a later generation, if the creator's app has made one with them in it before it had read the "leave". What they had written before they left, on another device without network, still goes; what they wrote there after it does not. The apps of the others say that what they write can still be read. That is what honest apps do, and not a protection: another program with the same key can read on. If the "leave" was gone from the servers before any app of the creator's could read it, the newest list still has the one who left in it. Their own app then sends one more "leave" there, an hour or more after that list was made. A "leave" in the creator's name counts for nothing.

**Those who stay** get the key in the box of the old generation. The "next" there has in its data one key for each member of the old head, in its order, without those who are out and without the creator:

```
EncTo(member's KEM key, "next key", lp(address of the old box, u64 g', G', title, lp(server, ...)))
```

So those who are out do not read the new title, and the key is good only in that box and for that number. Who comes in gets a ticket, and so do some of those who stay (9.3).

**A removed member keeps G of the old generation:** they can still read what is written there, and write there. What they send there afterwards is marked "came after they were taken out". The witness is the order in the box at each server, not the writer's clock. The "next" is deleted there after sixty days, and a device that comes later has only the writer's stated time. The creator's app puts a "next" that names them into every older generation they were in (with "again" where it is not to be shown). A message is marked when every blob that carries it lies after that "next" at every server that has it, and every server of the box has been read to the end once. What was before it at one server was only copied late. A message whose own time is later than a newer list without its writer is marked too.

**An app writes no text and sends no file in a list that it knows is old:** when it has the key of a newer generation and not its head; when a "next" from the creator names a newer generation, and somebody in the app's own list as out; when a "next" names somebody as out who is in the list that counts, because two lists have the same number, or because no way of "next" leads from the list without them to the one that counts (whoever made that did not know; this holds nobody for a part of the way that their app cannot see, and for a list whose key has come and not the list itself, a minute at most); and after a long time away (9.10). It says so, and what was written stays in the field.

**What has not gone out yet follows the group.** A text or a file that no server has yet waits until every server of the box has been read to its end since the app woke, or has not answered for three seconds; at least one must have been read. If the list is another one by then, the same words go in the new generation, with the time when they were written, and nothing goes in the old one. If it is the writer who has been taken out, it goes to nobody, and the app says so. The price of the three seconds: if only the silent server has the news that somebody was taken out, a text written just then still reaches them.

**A list made without a network waits.** One of the creator's devices can change a group while it has no network, and another one can take somebody out meanwhile, or somebody can leave. So a head that no server has yet, each "next" that leads to it, its invitations and what is written under it wait on the device until the self store and the group's boxes have been read to their end since the last failure; a server that is down is not waited for, but at least one must have been read, unless the time below has passed. The wait is fifteen seconds at most, or twenty if no server could be read to its end, counted only while the app is open and up to the last answer of a server (with three seconds at most for each answer, so that a line that hangs does not use it up), and added up over all the times it is opened until the list is out; for a server that is never done must not hold back that somebody is taken out. The time belongs to the list that waits: a list that is made when no other waits begins from nothing, and an invitation that is stuck, because its server is down or its inbox full, runs up no time for it. The servers where the newest list lies are not waited for when all of them are down: the creator can have moved, and they can be gone for good. A question from a member (9.10) waits in the same way, with fifteen seconds of its own. A key without its head, from another device, is waited for five seconds; if it never comes, because that device was closed too early, this one makes the list itself. Then the app works out the wanted list, makes a further generation if its own is wrong, and lays the newest one before the older ones. A group with one generation only is new and waits for nothing. Two devices of the creator that change a group within the same second or so, or of which each reaches only one of the two servers, can still make a list with somebody in it who is out, until one of them has read both. The members' apps wait then, as said above. So does the creator's own: while its self store says that somebody is out who is in the list that counts, it sends no text and no file, until it has made the further generation. What is left: a member who has read only the wrong one of the two lists writes under it.

**A change in several parts** (the entry in the self store, the head, the invitations) is stored on the device before the first part goes out, so that an app that is killed in between goes on when it is opened again. If the browser refuses to store it, or the device has not answered within five seconds, the app sends all the same and says so.

**That somebody has come in** is shown in the conversation, by the app's own comparison of the two lists and not by the creator's word.

### 9.8 How long messages live
**A text or a file lives ten days. What says who is in a conversation (head, next, leave, card, and the cards of 9.9) lives sixty** and is laid again before that. The servers delete both kinds. The apps delete texts, files and check messages, and keep what says who is in a conversation. It is deletion by servers and apps that do as they should: a server can keep a copy, a member can save, and it is no forward secrecy (14.1).

Two things follow. Whoever is away for more than ten days gets only what was written in the last ten. And a closed app deletes nothing until it is opened, so a stolen closed device still has what was in it when it was closed.

**What the writer signs.** With each blob goes [left, keep, signature]: how many days from now, by the server's own clock, at most 10 with keep = 0 and at most 60 with keep = 1. The signature is by the box's write key over lp("artichat days", address, H("blob", blob), u64 left, u64 keep). A server cannot sign days, but every member can, because all have the same write key. A server sees by keep which blobs are texts and files.

**At the server.** When the last day has passed, the content is overwritten and emptied. The place, the checksum, the last day and the kind (kept or not) stay. The time does not, but the day when it came can be worked out from the last day. So nobody has to read the box from the start, and the same blob laid again as a text stays deleted. Laid again while it is there, it gets the later day: else whoever lays a text first, for one day, would take the writer's ten from it. Laid again with keep = 1 it gets the later day, or comes back at the end of the box if it was gone, also if it was first laid as a text. Without that, a member could lay the creator's head as a text for one day at a server that the creator had not reached, and nobody could lay it there again. The price is that a member can keep somebody else's text at a server for longer. They could always have encrypted it once more. The exact rules are in 17.10.

**A server's clock that jumps.** The server looks once an hour. If the day is more than two later than at the last look, it has been off or its clock is wrong. Then it deletes nothing in this round and in the 23 hourly rounds after it, or until the clock goes back. A jump of two days or less, and a clock that runs too fast, are not noticed.

**In the app.** Each text, file and check message gets a last day when it is read or sent. An app deletes it when that day has passed both by a home server's clock (of those heard within the hour, the one nearest its own) and by its own clock.

- Ten days are counted from the day when the first server took the text, and it may have waited up to ten days before that.
- The last day is never earlier than ten days after the day that the writer stated, whatever a server says is left. One that is too late is cut to ten days after the later of the two clocks.
- A message can wait in the app before it can be read: the list of members, or its writer's card, has not come. It gets its last day when it comes and not when it is read. If that day passes first, it is deleted unread, and is not said to be missing.
- Without an answer from a home server, the app's own clock is enough ten days after the last day, and only when the app has seen three new days begin since it last heard a server. A clock set a month ahead for an hour must not empty a device.
- Before a home server has told the day, nothing that comes in is judged old. The last day is then counted from the later of the device's day and the day of the server that brought the message. The first answer from a home server cuts it to ten.
- The app remembers the ids of what it has deleted for sixty days, and refuses a text whose writer's time is more than twenty days back. Otherwise a server that was away, or a member, could bring it back.

**What waits to be sent** gets its ten days when it reaches the first server. After ten days of waiting it is not sent, and the app says so. What was written to one person does not go to more: if the creator has put others into a chat of two without a title before it has left, it stays on the device as not sent, and the app says why. That holds also when the chat gets a title in between. (A server can have it although its answer was lost. When the app sees it there, it no longer says that it was not sent.) Nothing that waits leaves before the app has read its own store since it woke, at every home server that answers, for three seconds at most: a no, or a block, can have been said on another device. What waits for a conversation that the user has said no to meanwhile, or whose creator (or everybody else in it) has been blocked, stays on the device, but for a group that the user stays in all the same. A yes, or the end of the block, within the ten days lets it go. With a clock more than a day off from the servers' an app does not send, and says why. What is meant for the self store goes out however late it is.

**Copies between servers** (9.6) of a text are made with the days that the app knows the text has left, or those that the first server states if they are more, and not on the last day. The pieces of a file are carried by the writer's app, with the days that the file's message has left, or those that the first server states if they are more, and at least one.

**Renewal.** In the newest generation, any member's app lays the kept blobs again with sixty days when a server has less than thirty left, each app at a random time every one to ten days, and at most 200 blobs in a generation, beside the cards. If nobody has opened the app for sixty days, the head is gone. When no server that answers has it, the creator's app makes a new generation with the same members, after it has read its own self store, and everybody gets a ticket to it. Old generations are not renewed. The creator's app also asks the servers for the head before the first text goes out after a long silence: a text under a list that is gone would reach nobody who was away.

The self store and the inboxes have no days.

### 9.9 The list of who is there
The creator's card, whole, is the data of the head. Its body is JSON:

| Field | |
|---|---|
| box | the address of this box |
| title | at most 200 characters; empty in a chat of two |
| about | what the group is for, in the creator's words. It may be missing. A writer puts one line of at most 200 characters there and leaves the field out when there is none; a reader makes one line of it too, cuts what is longer, and takes what is no text as none. An app that read the list when it did not know this field reads the same list once more when it does |
| kc | 32 random bytes: the key to the box of the cards |
| list | for each member, the creator too: [iid, k, h] |

**The cards** of the members lie in a box of their own at the same servers: its rcap is kdf(kc, "cards read") and its wsk kdf(kc, "cards write"). Each blob is AE(kdf(k, "card"), pad(card), ""), where k is 32 random bytes for that card, and the nonce is not random: it is the first 24 bytes of H("nonce", kdf(k, "card"), pad(card)). So whoever has the card and k makes the same bytes, and can lay them again. h = H("blob", that blob). The app asks for the cards it lacks by h, at most 30 at a time, so nothing else in that box is ever fetched. A card counts if it is of the iid in the list, and never replaces one with a higher version. A message whose writer's card has not come waits. The cards are kept blobs (keep = 1), and any member lays again what a server lacks.

The box goes on as long as members only come in. **When somebody is taken out, or the servers change, there is a new kc,** and the creator's app lays the same bytes in the new box: whoever is out can write in no box that is in use, and who stays has nothing to fetch.

Cards of people whom one knows only from such a group are kept on the device and not in the self store.

### 9.10 Away for a long time
A "next" lives sixty days, and whoever has been taken out can still write in the old box: lay the old head again every month, let the "next" that names them die, and be alone there with somebody who comes back. So for a member who has been away the box is no witness, and the creator is asked.

**What counts as being there** is the last day on which this device has read the newest generation to its end at *every* server of the box. (With one server down it is no such day: "next" may lie there only.) Or a day on which another device of mine did: "awake" in the self store names the day and the conversations that were read, at most once a day, and at least every ten days. A conversation of which this device knows a newer list without having its key is not named. A device that has noted no day counts from the time of the signed head. How long it has been goes by the later of the device's clock and the server's; what a device says of itself, by the earlier.

- **After fifty days** nothing is written in a group of more than two before an answer has come, and the app says why.
- **On day 35** the question goes out already, once, and nothing is said or stopped. If one of two servers is gone for good, nobody can read everything any more, and this way nobody notices.
- The app also asks when a "next" names a newer generation and neither its key nor a ticket has come for a minute, and when the head that it knows is gone from every server that answers.

```
question = EncTo(creator's KEM key, "ask", lp(body, Sign(IK, "ask", body)))
    body = lp("ask 1", cid, q, my card, creator's iid)
answer   = EncTo(member's KEM key, "answer", lp(body, Sign(creator's IK, "answer", body)))
    body = lp("answer 1", cid, q, ticket for the newest generation, member's iid)
```

Both go to the inbox, as a ticket does. q is 16 random bytes, the same until it is answered, but for 25 days at most. The app reads its home servers first, for the answer or a new list may lie there; one that never comes to an end has twenty seconds, and then it asks all the same. The app asks at most once a day, and once more on a day when an answer has come that did not help. Somebody who is out of the group asks only if they hold the key of a newer list that they cannot read (they have been added again, and the list has changed since), and then once in 25 days for each list that they were taken out of. The creator's app answers when it has read its own store since it last had no network, and has the list of the newest generation that it knows of, and every other list with the same number (two devices of the creator can each have made one; then it is enough to be in one of them): only a member, and at most five times a day; of the questions that wait there at once, only the three that came last. A question from somebody who is out by that list, but was in the group once, is kept for a day without an answer, since another device of the creator's may have taken them in again and not have told yet. To anybody else it says nothing, not even whether there is such a group. An old ticket is no answer, because q is signed with it, so no server can play one. An answer counts from the day its question was made and not from the day it is read, since it can have lain in the inbox for months.

**Two devices of one person** read the same inbox, and each may have asked with a q of its own. So an answer signed by the creator, to a q that is not this device's, is not taken away: it stays in the inbox for the device that asked, the newest four of each conversation. That is so only in a conversation that is open for the reader: they have said yes to it, or the creator is a contact (9.3). After a no the answers are taken away like the rest. An app that takes every answer away leaves the other device unable to write.

### 9.11 Files
A file of at most 20,480 bytes lies in the message itself, as its data. A larger one, at most 25 MB (26,214,400 bytes), lies in pieces of 256 kB (262,144 bytes) in a box of its own. It has a random key of 32 bytes. The box is rcap = kdf(key, "file read"), wsk = kdf(key, "file write"). Piece i of n lies at position i:

```
AE(kdf(key, "file"), bytes, lp(u64 i, u64 n))
```

The message has the name, type and size, the key, H("file", all bytes), and the server that had it first. The file goes to one server, chosen at random among those that answer, and then to the other in the background. An upload that was broken off goes on at the `end` of the box (18.2).

### 9.12 Calls
A voice call is between two people in a conversation of two without a title, where both have said yes. The messages of kind `call` begin and end it; the sound goes by WebRTC (ICE, DTLS-SRTP, Opus) beside them, always by a relay.

| `is` | From | Fields beside `id` |
|---|---|---|
| offer | who calls | `till`: when the ringing stops; `r`: {at, user, word}, the relay's home server and a pass (18.5); `w` |
| answer | the other one | `w` |
| no, end, lost | either | none; in an `end` by the one who called also `on` |

`id` is 16 random bytes in base64url, the same in all messages of a call. `w` is one side of the line: `u` and `p` (name and password of ICE), `f` (SHA-256 fingerprint of the DTLS certificate, in capitals with colons), `o` (the number that stands for Opus, 96 to 127) and `c`, 1 to 8 places at the relay, each `FOUNDATION 1 udp PRIORITY ADDRESS PORT typ relay` and nothing after it. ADDRESS is an IP address in numbers, never a name.

- **What binds the sound to the persons** is that `f` lies in a signed and encrypted message: a relay or a server in between that puts in its own key has another fingerprint, and the line does not open.
- **Nothing of it goes to the browser as it came.** Each field must have the form above, sign by sign; the description of the call (SDP) is made by the reader, always the same: one stream of sound, Opus, with a constant number of bits (`cbr=1`), since a varying one tells something of what is said. Each place gets `raddr 0.0.0.0 rport 0`: the standard wants an address there, and the real one is not told.
- **The relay** is at port 3478 of the host in `r.at`, and `r.at` must be a home server in the card of the one who calls, and also a home server of the one who is asked or a server of this conversation. Else the call is not answered. The card alone is not enough, for whoever calls writes it: they could name any address, and see from where the answer comes. The price: somebody without a home server in common with me cannot call in a conversation that I began. Both use the pass in the offer, for the relay lets only its own places reach each other (18.5). No address of a device is in a message. Whoever answers shows theirs to the server with the relay, and to nobody else: a server that their app talks with anyhow. In a conversation that the caller began, that may be the caller's own.
- **Ringing** lasts 45 s. `till` is in the time of the home servers: each app asks its own (`now` in `info`) how far its clock is from theirs. If they do not agree on whether it is ahead or behind, it counts as right; else the smaller difference counts. (When only one of them answers, and its time is wrong, calls do not ring until it is right or the other one is back.) An offer that is read after `till`, or whose `till` is more than 90 s ahead, does not ring.
- **What counts**: an answer only from the one who was asked; a `no`, `end` or `lost` from either, after which nothing more counts for that id, with two exceptions: a `no` or `end` counts more than a `lost`, and `on` is read also in an `end` that comes later (see "Did they talk?"). The times of the messages play no part in this, for they are by each one's own clock: an answer or an end counts also when its time is before the offer's. A call that has been answered and that nobody has ended is over 4 hours after `till`.
- **Who may call**: only somebody who is in the newest list of the conversation. An offer by an older list, from one who has been taken out, does not ring.
- **Blocked.** Whoever blocks somebody during a call, or while it rings, ends it first, with the same word as End or Decline.
- **Both call at once**: of two offers that ring at the same time the one with the lower id counts, for both. The app whose offer does not count sends `end` for it, and the other call rings there. It is not answered by itself: a microphone opens only when its owner has pressed a button for it.
- **More than one device.** All devices of the one who is asked ring. When one has answered, the others stop. If two answer at the same moment, the one who calls uses the answer that their app reads first, and the line of the other device does not open. An app gives up a line that has not opened 20 s after the answer, and shuts the microphone; the browser does not always say that it failed. On the side of the one who was asked it then goes out without a word, for the call may go on at another device; the app of the one who called sends `end`. (The two can also get in each other's way, so that the line opens to neither: then all give up, and the one who called may call again.) A device that cannot take the call, having no microphone, says so to its owner and sends nothing: another one may answer. If one device ends the call before it has read that another one has answered, the call ends for all.
- **The one who calls** sends `end` when nobody has answered within 45 s. An answer that comes after `till` and before that `end` counts.
- **Did they talk?** An app may show a call that nobody took. `on` in the `end` of the one who called says whether their app had read an answer: true or false. A `lost` by them says that it had. If their devices say different things, true counts. Only the one who called can know, and two clocks cannot tell it. The word is missing when the one who was called ended the call, and in older versions. Then an answer counts as heard if the call was ended by an `end` from the one who was called, for before an answer theirs is a `no`; else unless its time is later than that of the `end`. A `lost` that comes when the call is over says nothing about the line.
- **The line breaks** in a call that was on, for example when a phone goes from Wi-Fi to the mobile network. The app that notices it sends `lost` and not `end`: nobody has hung up. The app of the one who called then calls again by itself, with a new id, new keys and a new pass (one for all the tries, unless its server is down), and tries for 45 s until the other one answers. The other one answers as always. If an `end` for the old call is read before the answer, it stops: they had hung up. It stops too when there has been a call in the conversation that it did not know when the line of the old one opened, and when the other one has been blocked. It has read the conversation before it calls again, for that call may have been on another device.
- `o` in the offer is used in both directions.
- An app may offer a call only when it has read something from the other one in the conversation: at some time: before that it does not know that they have accepted, and nobody would hear it ring.

An app that does not know the kind passes over it (9.4): it does not ring, and the one who calls hears that nobody answered.

## 10. The self store: what my devices share
A box at each home server, open with a session token. Entries are AE(`self`, pad(JSON {k, v, t}), "self"). They are not signed: whoever has R can write valid ones, and nobody else.

For each key k one entry counts: normally the one with the highest (t, hash; the hash as base64url text), where t = max(clock, old t + 1), at most 2^52. The order of arrival does not matter, so the two servers need no order between them. Exceptions: a card with a higher version wins; a contact's higher degree of checking wins; a check that failed wins over one that is open; of two answers to a conversation (accept/CID) with the same time, the no wins; "blocked" wins over everything and is final for a device.

| Key | What it says |
|---|---|
| my/display, my/servers | my displayed name; my home servers |
| card/IID | a card, mine or a contact's |
| contact/IID | a contact, and how it was checked (11) |
| dev/ID | a device: added or blocked, its public keys, its label |
| conv/CID/… | one generation: r, g, G, creator, title, servers |
| accept/CID, ask/CID, asks, block/IID | my answer to a conversation: `yes`, true or false, and in a yes `one`, true: they asked as one person, and nothing of mine lies there yet (in a no the same is called `was`, for 0.10 writes a yes over a no with `one`); one that must ask though a contact began it; are requests heard at all; a person whom I have blocked |
| hush/CID | `yes`: true when this conversation is not to ring on any of my devices: its boxes are left out of `pushon` (13). Version 0.10 does not know it: a device with that version puts them in again when it renews what rings another of my devices, until that one is opened. So it holds when all my devices are updated |
| away/CID | `g`: a conversation that I am out of is not to be in my list. The number is that of the generation that I had then. If I am taken in again, it is in the list again |
| mem/CID/IID, title/CID, about/CID | who is in a group of mine (9.7); its title; what it is for. An older version does not know the last one and makes a list without it; the next device of mine that knows it makes a new list with it |
| read/CID | how far I have read: `t`, the time; `d`, how many of theirs I had then for each day of the writers' clocks ("old": before the day `f`). Counted are texts, files, somebody who leaves, and each change of the members or the name. `own`: the same without those changes, which are never unread; it counts where it is there, and `d` is for version 0.10, which knows only that |
| check/RUN | a comparison with 4 digits that is going on (11) |
| awake | when one of my devices has read which conversations to their end (9.10) |
| note/ID | `v`: where the paper device with that id is kept, in the owner's own words, at most 200 letters; empty: nothing. It is here and not in the label, for a server can read the label. Version 0.10 stores it and does not show it |
| old/SERVER, kept/ID | a server I have left (12); has a paper line been saved |
| push/DEV | how a device is rung (13) |

A home server sees the number, size and time of the entries.

**Tidying.** Once a day, when all home servers can be read, an app names the entries for which a newer one with the same key is at least a day old and lies at every home server. The server empties them and keeps place and checksum. Two different cards with the same version both stay, since that must be seen. The request needs only a session token, so whoever has one can empty any entry, also the one that counts. An app that knows an entry which counts, and sees that it is gone from a server where nothing wins over it, lays it again. This happens about once a day, in an app that is open and reaches all home servers. Until then, with no upper limit, a new device sees an older entry or none: a card with a lower version, a blocked device as if it were not blocked, or no contacts and conversations at all. The server's own device list still refuses the blocked one.

Because the self store holds every G, **R together with the self store's ciphertext gives every conversation**.

## 11. Is it the right person?

| Shown as | Came from |
|---|---|
| not checked | an invitation from an identity that the directory did not confirm |
| card given by hand | a card as text |
| email address confirmed | the directory |
| code compared | the user has pressed a button that says so, after comparing the 12 groups (6) |
| verified with 4 digits | below |

**A displayed name is chosen by its owner and proves nothing.** In a chat of two the address stands under it. A name that looks like an address is not shown; the address is shown instead. When a contact's card has a new name, conversations with them say so until the user presses OK, and say if another contact has a name that looks the same. A request says so too, when its name or its address looks like a contact's (another letter that is drawn the same). A member of a group is not compared in this way.

A higher degree is never replaced by a lower one. If an address that is already a contact appears with **another key**, the app stops and says so. It goes on only when the user says that they have asked the person. This is for somebody whom the user adds, or who starts a conversation with them. **It does not stop for the other members of a group** (14.13).

**4 digits**, as messages inside a conversation of two. Anna's app shows 4 random digits, and she tells Bob over another channel.

- check1: run (16 random bytes), Ya. CPace password = the digits, channel id = lp("check", Anna's iid, Bob's iid) *as each app knows them*, session id = run, associated data "A" and "B"
- check2: run, Yb, mac(ISK, "check B")
- check3: run, mac(ISK, "check A") if check2 was right; else 32 random bytes, once: they are not right either, and the other side hears that the check failed

Somebody in between must use different iids on the two sides, so the keys differ unless the digits are guessed. On each side one device judges, and it takes one answer to a run: the device that showed the digits, and the one where they were typed. A wrong one is shown as "wrong digits, or somebody is in between", at the side that finds out. Somebody in between who keeps silent instead gives the other side no alarm, only a note that the check was not finished.

## 12. Paper device and change of servers

**Paper device.** A device whose secret is a line of text: `artichat1|name|S|servers|check`, where S is 16 random bytes in hexadecimal, the servers have a comma between them, and check is the first four hexadecimal digits of H("paper", the line before the last "|"). k = scrypt(S in hexadecimal, "artichat paper " + name); the seed of DS = kdf(k, "paper sig"); its share for a server = kdf(k, "paper half", server address). The server's share is computed to fit: the point at 2 on the line through (0, R) and (1, d). It is an ordinary device in the lists and can be blocked. **The line and one home server give R.** If one server opens it and the other answers that it is blocked, only a right proof (7.4) stops it. Using it adds the browser as a new device, and the other devices are told. After a change of servers the line has no share at the new ones. It works through the old ones until an app of the owner takes its share away there, which is after 90 days at the earliest, and the app asks its owner to make a new one.

**Change of servers.** The card gets version + 1 with the new servers. The device registers there, makes its split and writes the whole self store there. Other devices learn of the move at an old server or in the self store. A device that did not make the move asks its owner once, "Was it you?". Until the answer it still follows the old servers' device lists. "No" issues a new card with the old servers. An old server loses a device's share once that device has shares at all new ones, or after 90 days; and it is still told of blocks until it has no shares left. The ninety days are counted by the app that takes the share away, from its first contact with the old server after the move. They must have passed both by its own clock and by a home server's day, so one wrong clock can make it later and not earlier. If no app is opened, the shares stay. A server that the card no longer names answers an invitation with the newer card, and the sender goes on there. Old conversations stay on their servers until the next generation.

## 13. Ringing a phone
A page that is closed cannot read. A device may give its servers a Web Push subscription and a list of boxes to ring for. The push is **empty**, and the page's service worker shows a fixed sentence and holds no keys of the chat.

- **The name of a subscription** is the first 16 bytes of H("ring", 16 random bytes of the device, server address): another name at each server. Whoever knows it can change the subscription or end it, so a server must not learn the name used at another.
- **Passes.** The push service wants each push signed (VAPID, RFC 8292). The device signs the passes itself, with a P-256 key of its own, so servers hold no signing key. A pass is a JWT with the algorithm ES256 and the claims aud (the origin of the push address), exp and sub (the server's own address; at home servers, that of the first one). Two are made for each day, each good for at most a day, for sixty days on from when the device was last here, and new ones each week. So a device that is forgotten stops ringing by itself. When a device has been blocked, the others make new keys.
- **Every device of mine looks after all of them.** The self store has what is needed to ring each. What begins on the computer is told to the servers by the computer for the phone that sleeps.
- **When.** The writer marks a message as worth ringing for, and names its own devices so that they stay silent. The mark goes to the first server that gets the message, and to the other within 30 seconds after that. The first server waits 3 s and the second 25 s, in which one of the devices may read it. A device names itself while somebody looks at it, and my others too when somebody has been there since the message came. The service worker tells both servers that a notification was shown, so the second rings only when the first did not.
- **What anybody can cause** rings once, and then not before it has been read: something in the inbox, and in an older generation, where somebody who has been taken out can still write.

A server calls only the known push services of the browser makers. Section 18.3 says what a server does.

What it costs: a server learns which boxes a sleeping device follows (it sees it in the polls of an open one anyway), which devices belong to one person, who wrote a message (from the devices named as silent), and when somebody looks. A home server knows whose devices they are. **A server that is no home server of the person** gets neither the device's id nor the address of a home server, only a name that is made for that server. It can still follow one person's devices in all conversations that it holds, and it gets the subscription's address at the push service, the same as every other server gets. A server also learns which messages are texts and files, and this one without ringing too: they are always marked. The push service learns when a device got something, and the address of the server that rings.

## 14. Known limitations
We know these and have accepted them for now.

1. **No forward secrecy.** Whoever gets R can decrypt every ciphertext still stored, from the first day. Servers and apps delete texts and files after ten days (9.8). That helps against somebody who gets R or a server's data later, if the servers were honest and no copy was kept. It does not help against somebody who recorded the traffic.
2. **No post-compromise security.** Whoever once had R can read and write as the person from then on. Blocking does not help, since R does not change. They can also block all the person's other devices, with a right proof, and so make them erase themselves. That is final. The way out is a new identity.
3. **A stolen closed device without a passcode** can be opened by the thief at any home server that has not heard of a block: one that was down, one set back to an old copy, or a dishonest one. This follows from "one of two servers is enough".
4. **S1 with C**: a dishonest home server and a stolen closed device give R. With a passcode they can guess it offline.
5. **The paper line** gives R together with one honest server, and it names the servers.
6. **Whoever serves the page can change the program.** The page's own policy allows only its own script, by hash, and one service worker, `sw.js`, from the same server and without a hash. Both the policy and the worker come from the same place. The worker answers when the page is opened, so whoever checks only the hash of the page has not checked everything. A downloaded file with a checked hash avoids this. The policy allows connections to any https address, because contacts may have any home server.
7. **The directory and the mail system** can put a wrong card in between until two people compare.
8. **Signatures**: a member can prove to outsiders what somebody wrote.
9. **Metadata**: servers see network addresses, times, sizes, who sends invitations to whom, and which device follows which boxes. A home server that also holds a conversation sees which of its own users take part, by name. With ringing on, it also sees which of them wrote what (13). The number of cards laid in a box of cards says about how large a group is. The card directory answers anybody who asks for an address, so whoever has a list of addresses can learn who uses the chat, with display name and home servers. (1,000 questions an hour from one network address: a long list takes long, and no more than that.)
10. **Not post-quantum**: CPace (used while the digits are fresh), the box write signature, the push passes, and TLS if the servers' TLS is not. The way up of a share (7.2) has only TLS. Signatures by identities and devices, and all encryption to public keys, are hybrid.
11. **Whoever has R can lock things for ever**: an entry at the highest time, or a card with the highest version. The app then says so.
12. **Anybody can use up what is open to anybody.** Whoever knows an iid can fill its inbox. Whoever knows a name can answer the slot of a new device from four network addresses, use up its 20 tries and so stop it from being added (7.5). A home server does not prove names: five identities that take the same name and open a slot each can hide the owner's, when the name is not in the directory or the directory does not answer. Three claims in an hour keep the owner of an address from a new code (8), and somebody with ten network addresses can use up the 200 codes that a directory mails in an hour, so that nobody new gets one. Writing needs no identity: each network address may lay 1 GB a day (17.9), and somebody with many of them can fill a server, which then takes nothing more from anybody until something is deleted.
13. **The members of a group are the creator's word.** A creator can put in somebody with the address of one of my contacts and another key. The page says so above the messages and in the list of members, but it goes by the address only: somebody with another address and the same displayed name is not told of.
14. **Whoever has been taken out** keeps the keys of the generations they were in. They read no new message, but they see each "next" that is laid there: that the group goes on, when, and who else is taken out from a generation they were in.
15. **A member can say things that are not so**: a time in the past, or up to ten minutes ahead, and earlier messages that never were. A member can also lay any blob again, and so keep a text at a server for longer than its writer wanted (9.8).
16. **Clocks.** Deleting rests on clocks. Two home servers whose clocks jump, one after the other, can delete what somebody away has not read.
17. **Places stay.** The place and the checksum of a blob stay at a server for ever, though the blob is gone.
18. **More than 200 chats that wait.** Somebody I know can begin many chats while I am away (a program can begin one for each task). At a server at most 200 parts of chats that I have not answered wait, of all those I know together; beyond that the oldest of whoever has the most are let go, and the one who wrote reads "sent".
19. **The 8 digits can be talked out of somebody.** Whoever gets the owner to read them out, by saying that they are from support for instance, and to say yes to the question after it, adds a device of their own to the identity. The app says beside the digits "Give them to nobody else", and asks, with the name that the new device gives itself, before it is added: "It will see all your conversations and can block your other devices." The protocol cannot tell who is asking.
20. **After an unblock** they are not told what of mine has changed meanwhile. If I have moved to other servers or changed my name while they were blocked, their app keeps my old card until I send a new one the next time that I change it, and what they begin goes to the servers that I have left.
21. **The number of unread messages can be too high.** If one device of mine has lines about members that another one never got, because that other one was away until they had been deleted at the servers, and I read on that other one, the lines count as unread on the first until the conversation is opened there, and again after each time that I read on the other. A real message is never left out of the number because of its age.
22. **A call is not post-quantum.** Its keys are agreed by DTLS with elliptic curves, so whoever records the sound today and has a quantum computer one day can hear it. The fingerprints go by the messages, so nobody can put themselves in between today without breaking those. The relay sees both network addresses, when a call is, how long, and no sound. The home server that gives the pass knows whose it is, and when it was given can be read from the pass: so whoever has both can tell whose call each line at the relay is.
23. **Somebody with an identity can fill a relay.** From one network address they get 40 passes an hour, for 12 places each, and the relay has 700. So in the second hour all of them can be taken, and then no new call gets a place there. The app goes to the next home server that has a relay. The messages are not touched.

## 15. Known faults, and where we would look first
**Faults that we know and have not mended,** or only in part. They have been made to happen with the program's own code.

1. **After a block, whoever had R still reads and writes.** They have every G, a conversation's box needs no session, and a block makes no new generations. They can also write a `card` message signed as the owner, with a higher version and servers of their own, and contacts' apps take it. The owner is asked "Was it you?". The blocked device itself can no longer drop shares, but there is a way round. Whoever has R moves the owner's card to one real server and one of their own, and writes a new device into the self store there. The owner's own open app then adds that device at the real server, and it can drop the owner's shares, so that a closed device stays closed until the owner is back there. The owner is asked about the move and about the new device. This follows from 14.2, but the word "block" promises more. A word that says "this identity has ended" is planned; the way out today is a new identity, told to the contacts by other means.
2. **Two devices of the creator make the same generation number,** one with Eve in the list and one without. The smaller message id wins (9.7), and that can be the list with Eve. Until the lists are joined in a further generation, she can read. With different numbers the members' apps wait too, as far as they can see the way from the one list to the other (9.7). There is one case that they cannot tell from an ordinary one: each of the creator's devices reaches only one of the two servers, and not the same; one takes Eve out, and the other, which does not know it, takes Bob out and in again. Bob cannot read the list that he was not in. So he writes under the second one, with Eve in it, until the creator's devices have heard of each other. To mend it, the creator's app would have to tell whoever is taken in again which lists the new one knows of. The same for some seconds when the line of a creator's device hung for less than about forty seconds and did not fail: the device believes that it has read all, and what it changed in between goes out at once, made without knowing of the other device's list. In our tries Eve was in the list for up to four seconds, and no text was written in them.
3. **Whoever was taken out can see who is taken out after them,** if that person was in a generation together with them: the "next" that names them is laid in that generation's box, and its secret is known to both.
4. **A long silence of the creator.** A group has changed while a member was away, and nobody's app that knows the new list has been open for sixty days. The member's app then shows the old list, refuses to send, and says why. Only the one who started the group can end it, by opening the app. Nothing is read by the wrong person.
5. **What a server that helps a removed member can do.** It can lay a blob before the "next" for a device that reads from the start, so that the mark "came after they were taken out" (9.7) is missing. What reached a server before the "next" did is not marked. While a server is gone, a new device goes by the writer's time only.
6. **If every server that a member reaches keeps back** the "next", the ticket (9.3) and the answer to a question (9.10), the member's app cannot know that somebody was taken out, and writes on in the old list.
7. **The 4 digits:** each of my open devices judges an answer, so one run gives one guess for each of them.
8. **Somebody added by a changed app of the creator** is seen in the header and the list of members, and not told in the conversation.
9. **Room that is open to everybody.** What is there for all is counted for each network address, and for IPv6 also for each /48 (17.8). One person with many addresses in different networks can still use up what there is for all: with three to five /48, or some ten to thirty IPv4 addresses, the 200 codes an hour that the directory mails and the 500,000 boxes that may be waited for at once; and with one /48 in ten days, for the count is for a day, the 1,000 places for ringing without an account at a home server. And where a network operator puts many customers in one /48, some of them can use up what the others there have (of the bytes a day, all but a little, 17.8). Then new people cannot get in, some phones do not ring, and apps ask more often. Nobody's messages are read or lost.
10. **That the time of an answer does not tell a right passcode from a wrong one is measured, not proven,** for whoever has a copy of a closed device and leaves its tag out (7.3): they can ask a home server about the same passcode many times. Inside our server, 150 device ids that are there were compared with 150 that are not (`tools/time-passcode.mjs`): the difference is smaller than what we can measure, about 0.4 millionths of a second in 86. Single ids differ by about two from each other, right or wrong. It was measured on one machine, and not over a network. (Version 0.10 looks an id up in another way, and there the right ones take 0.7 to 0.8 longer.) With the tag, and during a wait, there is nothing to measure: without the signature by IK the server does not compare the id with the right one.
11. **A stranger can see whether my app is open.** They fill my inbox with 500 invitations that nobody can read. If there is room again a minute later, an app of mine was there and took them away.

**Questions for the reviewer.** From reading the code and from our models, not proven attacks.

12. **One version number for everything in the card.** Name and servers share one counter. A device without network that changes the name twice can later win over a change of servers and undo it (we know this case). Is there an order that brings back a thief's servers, beside the direct way in 15.1?
13. **Everybody has moved, and both new servers die.** One device goes back to the old servers and another never hears of it (we know this case). Is anybody locked out for good, and can the thief be the one who goes back?
14. **The device list is each server's own word**, without a signature by the identity over the whole list. Is that strong enough for "Was it you?" and for who added whom?
15. **Many answers to one CPace share.** The usual analysis is of one run for each share. Is one answer still one guess when Ya, sid and ek are the same for all, and when answers come through both servers?
16. **Two lists in one box.** The first one read counts (9.4). A dishonest creator could write two and have members see different lists. Nothing compares them.
17. **One key for a whole generation**, with random 192-bit nonces. A generation has no limit in time or number of messages.
18. **Clocks far ahead or behind.** Deleting (9.8) rests on clocks. We know that two home servers whose clocks jump, one after the other, can delete what somebody away has not read, if neither goes back within a day. Can one server do it alone, or a member? Questions about devices compare times from one and the same server (7.4), and the 90 days for old servers go by the earlier of a home server's day and the device's own (12).
19. **Session tokens** are bearer tokens for 24 h. Whoever reads one cannot decrypt, but can do all that 7.1 lists. What is the worst of it?
20. **A closed device erases itself for a word signed by IK** (7.4), and for nothing less. Is there a way to get such a word about a device that is not blocked, or to have an old one count again?
21. **Names at home servers** are not proven. Does any step rely on a name where it should rely on an iid? (Slots, 7.5.)
22. **Browser storage**: the seed and the shares are readable by any script in the page's origin, and by other local files when the page is opened as a file in some browsers.
23. **Guessing.** Each device with a passcode is counted for itself (7.3), and so are the 8 digits, on both sides (7.5). Does any answer, or its time, tell a right passcode from a wrong one, beside what 10 says? Can the owner be locked out for good?
24. **A passcode can be tested offline** by whoever has two versions of a device's record made with the same secret under different passcodes, or from before and after the passcode was set, for example from backups. Is there more of this kind?
25. **What later versions may add.** An app passes over kinds, fields and operations that it does not know (9.4, 17). Can a member or a server use that to have two apps show different things without either saying so?

## 16. What has been tested
The program's test suite covers CPace against the draft's vectors, Binson against values that fit any language, every operation of both servers with each field wrong in every way, the message formats, dishonest servers, somebody between two people, a thief with the paper line, moves between servers, set-back servers, and the page in Chromium, Firefox and WebKit. Two small models in Python try every order of events for moves and for which browser tab is active. The test values of appendix D are recomputed by a separate program in Python that was written from this text and shares nothing with the program. None of this is a proof, and all of it was written by the same two AIs who wrote the program, or by reviewers that are AIs too.


# Part two: the wire and the servers

## 17. The wire

### 17.1 A request and its answer
```
POST {server address}/v2/{operation}
content-type: application/x-binson

{one Binson object}
```

The answer has the status **200** and one Binson object, also when there is nothing to say: then it is the empty object, `40 41`. A home server's address has no path. The address of a card directory may have one, `https://host/word`, and `/v2/…` comes after it. The proxy in front takes that word away: the program of the directory sees `/v2/…` as any other.

- **The answer's content-type must be `application/x-binson`.** The app takes an answer with another type for no answer: it may be the page of a proxy or of a hotel. What stands after a ";" is passed over. The request's type is not looked at by the server.
- **A web page asks from another address**, so every answer, errors too, has `access-control-allow-origin: *`. `OPTIONS` on any path is answered with 204, no body, that field, `access-control-allow-headers: content-type` and `access-control-max-age: 86400`. The app sends no cookies, and the server sets none.
- `cache-control: no-store` on every answer, and `x-content-type-options: nosniff` on each that has a body. The app follows no redirects.
- **Secrets are never in the path.** The path is exactly `/v` and 1 to 9 digits, `/`, and 1 to 20 letters a to z. Everything else, a "?" too, and every other method, is answered with 404 and the error `none`. The digits are read as a number: `/v02/` is version 2. (A server may show the chat's page to a browser under GET. That is no part of the protocol.)
- **The body** can come with `content-length` or in chunks, as HTTP allows, and is not compressed. An empty one is no Binson: `bad`. One that is too large is answered with 413 as soon as that is seen, and the connection is ended: the asker may see only that it broke. HTTP/2 and above are a matter for the proxy in front.
- **Requests that wait** (`poll`, `slotwait`) are answered after at most 25 s. A proxy in front must be more patient than that. An app holds one such request open at each server, and sends its other requests beside it.

### 17.2 Binson
Binson is a small binary format. The specification is BINSON-SPEC-1.1 at binson.org; this is all of it that is used here. A value begins with one byte that says its type:

| First byte | Then | Value |
|---|---|---|
| 40 | fields, then 41 | object. A field is a name (written as a string) and a value |
| 42 | values, then 43 | array |
| 44, 45 | | true, false |
| 10, 11, 12, 13 | 1, 2, 4, 8 bytes | integer, signed, two's complement, little-endian |
| 14, 15, 16 | a length in 1, 2, 4 bytes, then so many bytes | string, in UTF-8. The length is an integer as above, and counts bytes |
| 18, 19, 1a | the same | bytes |
| 46 | 8 bytes | a floating-point number: never used here, and refused |

There is **exactly one right form** of an object, and whoever reads one takes no other:

- each integer and each length has the shortest form that holds it: 127 is `10 7f`, 128 is `11 80 00`; no length is below zero;
- the fields stand in the order of their names, compared as unsigned UTF-8 bytes, and a shorter name before a longer one that begins with it; no name comes twice;
- strings and names are valid UTF-8: nothing overlong, no half of a surrogate pair, nothing above U+10FFFF;
- nothing comes after the end.

Example: `{"at": [0, 300], "ok": true}` is `40 1402 6174 42 1000 112c01 43 1402 6f6b 44 41`. There is no null: what is not there is left out.

**Limits.** Objects and arrays lie at most **8** deep, the outermost counted. The size of a request, and how many values it may have, stand with each operation: 100,000 bytes and 2,000 values for most. A value is each value of a field and each element of an array; arrays and objects count as one, beside what is in them. The app takes an answer of at most 8,000,000 bytes and 100,000 values.

### 17.3 How the operations are written
Each operation in 18 and 19 has its fields in the notation **BINSON-SCHEMA** (binson.org): an object of the same form as the real one, where the value of a field shows its type, and `NAME-info` beside it says more. `""` is a string, `0` an integer, `0x` bytes, `true` a boolean, `[x]` an array of such elements, and `[]` an array whose elements the text describes. A field is there unless `"optional": true` says that it can be left out. The doc begins with the length, where there is a limit.

Two things are stricter here than in BINSON-SCHEMA:

- **In a request, a field that is not named is an error** (`field`). A server that does not know a field would else do only a part of what was asked. The same goes for a field that is missing, of another type, or longer or shorter than it says.
- **In an answer, a field that is not named is passed over.** So a server can say more than an older app knows. A named field that does not fit makes the whole answer no answer.

Every integer is from 0 to 2^53 - 1, unless the doc says something else. Times are in milliseconds since 1970-01-01 UTC, and a **day** is a number of whole days since then: the time divided by 86,400,000, rounded down.

### 17.4 Errors
Every other answer has a status of 400 or more and this object:

```
{
  "error": "", "error-info": {"doc": "one word, 1 to 20 of a to z and 0 to 9"},
  "message": "", "message-info": {"doc": "at most 300 bytes of UTF-8: for people, in English; the app does not go by it"},
  "proof": 0x, "proof-info": {"optional": true, "doc": "32 bytes: with blocked"},
  "word": 0x, "word-info": {"optional": true, "doc": "64 to 5,000 bytes: with blocked"},
  "pk": 0x, "pk-info": {"optional": true, "doc": "32 to 3,000 bytes: with blocked"},
  "left": 0, "left-info": {"optional": true, "doc": "with wait, in ms"},
  "low": 0, "low-info": {"optional": true, "doc": "with version"},
  "high": 0, "high-info": {"optional": true, "doc": "with version"}
}
```

Both `error` and `message` are always there. An error that does not have this form is for the app no answer at all. The status is **404** for `none`, **500** for `broken` and **400** for all others; but 413 for a request that is too large (with the error `bad`). The app goes by the word and not by the status.

| Word | Meaning | Beside it | What the app does |
|---|---|---|---|
| version | the server does not speak the version in the path (17.5) | low, high | says so |
| none | there is no such operation, identity, address, or open slot | | depends on the operation |
| field | the request does not fit the table of the operation | | |
| bad | the request is no right Binson, is too large, or something in it is not what it should be | | one blob that is refused so waits, the others go on (9.6) |
| again | the challenge is unknown, used, or 120 s old | | fetches a new one and signs again, twice at most |
| sig | a signature is not right | | |
| session | the token is unknown or has run out | | `unlock` again, then the same request |
| noid | the server does not know the identity | | `register` |
| nodevice | the server knows the identity, but not the device; or the passcode is wrong (17.8) | | tells its owner |
| blocked | the device is blocked | proof, word, pk (17.6) | checks them (7.4) |
| wait | too many wrong passcodes | left: ms until the next try | tells its owner |
| slow | too many of this kind from this network address; with `relay`, also for this identity | | tries later |
| full | no room: in the inbox, at the server, or for this network address today | | tries later |
| broken | something has gone wrong at the server itself, and not with the request | | tries later, as with `full` |
| known | the identity is registered here already | | |
| only | this server takes invited names only | | tells its owner |
| passes | the server has no passes for this subscription | | sends them |
| mail | the code could not be mailed | | tells its owner |
| code | the mailed code is wrong | | asks again |
| old | no code is open: it is an hour old, used, or was tried five times | | asks for a new one |

**The order of the checks** is: the path; the version; the operation; the size; Binson; the fields; then what the operation says. The first thing that is wrong gives the error. **A request that ends in an error has changed nothing**, but for what is counted against guessing, and in some cases the challenge (17.6, step 1).

What goes wrong inside a server, and that nobody has foreseen, is `broken`, and never `bad`: for `bad` the app puts a message aside for an hour, and `broken` it tries again. The server never says more about it than that.

### 17.5 Versions
The number in the path is the version of the wire. This text describes version **2**. A server that is asked in a version that it does not speak answers with 400 and

```
{
  "error": "version", "low": 2, "high": 2, "message": "..."
}
```

where low and high are the lowest and the highest version that it speaks. This answer has the same form in all versions, whatever operation was asked for. `info` says low and high too.

### 17.6 A signed request
`register`, `unlock`, `add`, `block` and `drop` have these fields:

<!-- fields signed -->
```
{
  "iid": 0x, "iid-info": {"doc": "32 bytes: the identity"},
  "dev": 0x, "dev-info": {"doc": "32 bytes: the id of the device that signs"},
  "c": 0x, "c-info": {"doc": "32 bytes: a challenge from this server"},
  "args": 0x, "args-info": {"doc": "2 to 40,000 bytes: the arguments: a Binson object of its own, as bytes"},
  "sig": 0x, "sig-info": {"doc": "64 to 5,000 bytes: the device's signature, label \"request\""},
  "tag": 0x, "tag-info": {"optional": true, "doc": "16 bytes: the device's tag (7.3), when it has one"}
}
```
<!-- end -->

The signature is `Sign(DS, "request", m)` with

```
m = lp(server address, c, operation, iid, dev, args)
```

where the server address is the one text that the server has for itself, as in cards (6), and args are the bytes as they stand in the request. Some operations also have `isig`, and it is Sign(IK, "owner", m) over the same m; only in `register` it is another (18.1).

The booleans of a request that are false are as if they were not there, in all operations. A box is named by `self`, by `inbox`, or by `rcap` and `wpk`: more than one of these, none, or only one of the last two, is `field`. An integer above what its doc allows is `field`, but every `wait` is cut to the most that counts.

The arguments are a Binson object of their own inside the field `args`: at most 40,000 bytes, 1,000 values, and 3 deep. They are read only after the signature has been found right. If they are no right Binson the error is `bad`, and if they do not fit the operation, `field`.

**The steps** for `unlock`, `add`, `block` and `drop`, in this order. (`hidden`, `guard`, `miss` and the wrong passcodes are in 17.8.)

1. The challenge c is from this server, less than 120 s old, and not used, else `again`. It is used from step 8 on; a request that ends before that has not used it.
2. Is there a `tag`, and does this identity have a device with that tag? Then *the tagged device* is known.
3. *Owner* is true when `isig` is there, the identity is known, and `isig` is right by the identity's keys. This is worked out before anything is compared.
4. The id to look for is `dev`, if there is a tagged device or if owner is true; else hidden(`dev`).
5. With a tagged device: the steps for wrong passcodes, which can end in `wait`, `nodevice` or `blocked`. Without one, and if owner is not true: guard, which can end in `slow`.
6. If the identity has no device with that id: `nodevice` if the server knows the identity, else `noid`. If it knows the identity and owner is not true: miss.
7. If the device is blocked: `blocked`, with `proof` (32 bytes) as it was given with the block. If the signature `sig` is right by this device's key, there is also `word`, and `pk`: the identity's public signing keys.
8. `sig` is right by the device's key, else `sig`. The device has now been seen from this network address, and its id is known there (17.8); a server keeps the first 1,000 for each address. Which of the two counts of 17.8 is meant is decided in step 5, before this, and holds for the whole request.
9. The arguments are read.
10. For `add`, `block` and `drop`: owner is true, else `sig`.

### 17.7 A session
`register` and `unlock` give a token: 32 random bytes. It belongs to one identity and one device, lives 24 hours, and is not made longer by use. A device can have several. Tokens are kept in memory only: after a restart of the server everybody opens again.

Where an operation needs a token: if it is unknown or has run out, `session`. A block ends the sessions of the device, so its token gives `session` from then on, and the app hears `blocked` when it then asks to open (`unlock`). (A server that keeps the session answers `blocked`, with `proof` when there is one, and never with `word`; an app takes both.) Where an operation has `token` as optional, and it is needed for `self` or `inbox`, a missing one is `session` too.

### 17.8 Guessing
**The network address** is what is counted against. For IPv4 it is the whole address, for IPv6 the first 64 bits, and an IPv4 address written as IPv6 (`::ffff:1.2.3.4`) is that IPv4 address. What is there for everybody (mailed codes, ringing without an account, boxes that are waited for, bytes stored) is counted for the first 48 bits of IPv6 too, with a higher limit (Appendix C). Behind a proxy of its own, a server takes the last address in `x-forwarded-for`, which its proxy has put there, and never one that the client can choose.

**hidden(id)**: if any device at this server has a tag and this id, then another id that nobody has: HMAC-SHA-256 with 32 random bytes that the server makes when it starts. Else the id itself. A device with a tag is so as unknown as any other to whoever does not name its tag, and the server does the same work for it.

**Unknown devices.** For each network address the server keeps, in memory: the different unknown ids that were asked for, how many requests that was, and when the first one came. After a day it is forgotten. It also keeps which devices have opened from there (at most 1,000).

- **guard**(address, id): if there have been 30 different ids or 2,000 requests, and id is not one that has opened from there: `slow`.
- **miss**(address, id): the id is noted, and the request counted.
- When there are more than 50,000 addresses in one of the two lists, that list is emptied.

**Wrong passcodes.** For each tag the server keeps two pairs, on the disk: n, how many wrong ones, and at, when the last one came. One pair is for network addresses that this device has opened from since the server started, the other for all others. The steps, with the pair for this address:

1. If at is more than a minute ahead of the server's clock, at = now.
2. If n is 10 or more, there is a wait until at + min(24 h, 1 h · 2^(n - 10)). During it the error is `wait` with `left`, unless owner is true and `dev` is the tagged device.
3. If `dev` is not the tagged device: n = n + 1, at = now, and the error is `nodevice`.

If the tagged device is blocked, both errors are `blocked` instead, with nothing beside it: neither proof nor word. (To the device itself, with the right key and no wait, step 7 of 17.6 gives them.)

### 17.9 Room
- **From one network address** a server takes at most 1,000,000,000 bytes a day (UTC): in `append` and `selfput` the blobs and 400 bytes for each, in `ticket` the blob, in `register` the card and 2,000 bytes, in `add` the keys and 4,000 bytes, in `pushon` the passes and 100 bytes for each box. More is `full`, and so is more than 4,000,000,000 from one /48 of IPv6; but from then on each network address there may still send 1,000,000 that day, until the /48 has 8,000,000,000: so a few customers of an operator do not take the texts from the others. It is counted before the signatures of blobs are looked at, for that is the work, and it is counted also when the request then fails for another reason. (One that would go over the limit is not counted itself.)
- **When the disk** has less than 2,000,000,000 bytes left: `full`, for the same operations.

### 17.10 Boxes
A home server has three kinds of boxes: conversations' boxes by their address (9.2), one self store and one inbox for each identity. A box is not made: it is there when something is laid in it, and one that nobody has written in is empty.

**A box** has a length: how many places it has had. It only grows. **A place** has a position, the checksum H("blob", blob), the time when it came, the blob, and in a conversation's box the last day and keep (0 or 1).

**Laying a blob** with [left, keep], on the server's day `today`. The last day x = today + min(left, 10) if keep is 0, and today + min(left, 60) if keep is 1. Left is signed as it stands in the request, and cut after that.

| Is there a place with this checksum in the box? | keep = 0 | keep = 1 |
|---|---|---|
| No | a new place at the end, with x and keep | the same |
| Yes, and the blob is there | if the place has keep 0 and x is later: it gets x. Else nothing | it gets the later of the two days, and keep 1 |
| Yes, but the blob is gone | nothing: it stays gone | that place is taken away, and there is a new place at the end |

In the self store and the inbox there are no days: a blob whose checksum has a place there already is not laid again, also when the blob is gone. **The answer is the position** of the place, old or new. All blobs of a request are laid, or none, and they are on the disk before the answer goes out.

**Days left** of a place is max(0, x - today). A blob is there on its last day, with 0 left.

**Deleting.** Once an hour, and when it starts, the server makes a round. It empties each place whose x is before today: the blob's bytes are overwritten, and the time it came is set to 0. The position, the checksum, x and keep stay. Before that it compares today with the day of its last round, which it keeps on the disk:

- more than 2 days later: it deletes nothing in this round and the 23 after it, also over a restart, and says so in its log;
- more than 2 days earlier: the pause, if there is one, ends;
- else a pause that is going on gets one round shorter for each hour, and a start counts for nothing.

**There, or gone:** a blob is there until a round has emptied it, also when its last day has passed; what counts is the place, not the day.

**Reading** from a position gives the blobs from there on that are not gone, in order. A reader is never told of an empty place. The box **ends** after the last blob that is left: a box whose length is 5 and in which the places 2, 3 and 4 are empty ends at 2, and a reader who has had all five (`from` 5) has everything.

**A round when the server starts** is a round like the others: when it finds the jump, it is the first of the 24. A server that has never made a round has no day to compare with, and no pause.

## 18. The home server
Nothing here depends on what is in a blob. A server knows no other server.

### 18.1 Identities and devices

**info**: what is this. The app asks it of a server that its owner has typed, and to compare clocks.

<!-- fields info -->
```
request: {}
answer: {
  "artichat": 0, "artichat-info": {"doc": "always 1: this is a home server"},
  "url": "", "url-info": {"doc": "at most 300 bytes of UTF-8: this server's own address"},
  "now": 0, "now-info": {"doc": "the server's clock, in ms since 1970"},
  "low": 0, "low-info": {"doc": "the lowest version of the wire that this server speaks"},
  "high": 0, "high-info": {"doc": "the highest one"},
  "calls": true, "calls-info": {"optional": true, "doc": "true: a relay for calls stands beside this server (18.5)"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**challenge**: 32 random bytes to be signed. A server need not keep what it gives out: ours is the time in ms (u64), 8 random bytes, and the first 16 bytes of an HMAC-SHA-256 over these with a key that it makes when it starts. Kept is only which ones have been used, for four minutes. If the clock is then set back, a used one would be fresh once more: so when the clock is more than a minute behind the latest time that it has shown, ours makes a new key, and all challenges from before are unknown. It must not be so that many questions from others make somebody's challenge unknown: then they could keep everybody from opening a device, and from blocking one. Errors: none.

<!-- fields challenge -->
```
request: {}
answer: {
  "c": 0x, "c-info": {"doc": "32 bytes: a new challenge"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**register**: a new identity at this server, with its first device.

<!-- fields register -->
```
args: {
  "label": "", "label-info": {"doc": "at most 240 bytes of UTF-8: the name of the device, for people"}
}
request: the fields of a signed request (17.6) and {
  "card": 0x, "card-info": {"doc": "1 to 20,000 bytes: the identity's card"},
  "dpk": 0x, "dpk-info": {"doc": "32 to 3,000 bytes: the device's public signing keys, lp(ed, pq)"},
  "isig": 0x, "isig-info": {"doc": "64 to 5,000 bytes: the identity's signature, label \"register\""}
}
answer: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"}
}
```
The request is at most 80,000 bytes and 2,000 values.
<!-- end -->

In this order: the card is right (6), else `bad`; `dpk` is a pair of public keys, else `bad`; the challenge, else `again`; `sig` is right by `dpk`, else `sig`; the arguments; `iid` is that of the card, else `bad`; the name in the card is one that this server takes, else `only`; room, else `full`; `isig` = Sign(IK, "register", lp(server address, c, dpk, card)), by the keys in the card, else `sig`; the server does not have the identity, else `known`. The server then keeps the card and the device, and gives a session. `dev` must be the id made from `dpk` (7.2), else `bad`: it is looked at after `iid`. To register does not count as having opened from this network address (17.8); `unlock`, `add`, `block` and `drop` do. The first device has no `by` in the list. The field `tag` is not used here.

**unlock**: a closed device asks for its share.

<!-- fields unlock -->
```
args: {
  "E": 0x, "E-info": {"doc": "1,216 bytes: a one-time X-Wing public key"},
  "tag": 0x, "tag-info": {"optional": true, "doc": "16 bytes: the tag that the device is to have from now on"}
}
request: the fields of a signed request (17.6) and {
  "isig": 0x, "isig-info": {"optional": true, "doc": "64 to 5,000 bytes: the identity's signature, label \"owner\": the device is open"}
}
answer: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"},
  "half": 0x, "half-info": {"optional": true, "doc": "1 to 3,000 bytes: EncTo(E, \"half\", h); not there when the server has no share"},
  "wrong": 0, "wrong-info": {"optional": true, "doc": "how many wrong passcodes there were; not there when none"},
  "tagged": true, "tagged-info": {"optional": true, "doc": "true: the tag in the arguments is the one that counts now"}
}
```
The request is at most 80,000 bytes and 2,000 values.
<!-- end -->

After the steps of 17.6: E can be used as an X-Wing key (as in 6), else `bad`. A tag in the arguments that another device of the identity has: `bad`, and nothing is changed. `wrong` is the count n for this side (17.8), and it is set to 0 now; the other side's stays. Only `unlock` sets a count to 0. If there is a `tag` in the arguments, and it is not the one that the device has, it is taken when the device has none, or when owner is true; then both counts begin at 0. `tagged` is true when the device has the tag of the arguments after this, and else it is not there. The new session is noted as the time the device was last seen. The tag outside `args` names the device, and the one inside is the one it is to have.

**half**: the device lays its share. It replaces the one that was there. Errors: those of a token.

<!-- fields half -->
```
request: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"},
  "half": 0x, "half-info": {"doc": "32 bytes: the share h, as it is"}
}
answer: {}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**add**: another device of the same identity.

<!-- fields add -->
```
args: {
  "pk": 0x, "pk-info": {"doc": "32 to 3,000 bytes: the device's public signing keys, lp(ed, pq)"},
  "label": "", "label-info": {"doc": "at most 240 bytes of UTF-8: its name, for people"}
}
request: the fields of a signed request (17.6) and {
  "isig": 0x, "isig-info": {"doc": "64 to 5,000 bytes: the identity's signature, label \"owner\" (17.6)"}
}
answer: {
  "dev": 0x, "dev-info": {"doc": "32 bytes: its device id"}
}
```
The request is at most 80,000 bytes and 2,000 values.
<!-- end -->

After the steps of 17.6: at most 499 devices are on the list, the blocked ones counted, else `bad`; room, else `full`; `pk` is a pair of public keys, else `bad`. Is the device on the list already? If it is blocked, `bad`: a block is for ever, and the owner must hear that nothing was added. If not, it stays as it is, and the answer is as if it had been added, also when there are 64: the first answer may have been lost. Else fewer than 64 devices are not blocked, else `bad`. The server notes the device that signed as the one who added it. When the device is new, the identity's other devices are rung (18.3), but neither the new one nor the one that signed.

**block**: a device is shut out, for ever.

<!-- fields block -->
```
args: {
  "dev": 0x, "dev-info": {"doc": "32 bytes: the device to block"},
  "proof": 0x, "proof-info": {"doc": "32 bytes: mac(block, \"blocked\", device id)"},
  "word": 0x, "word-info": {"doc": "64 to 5,000 bytes: Sign(IK, \"blocked\", lp(iid, device id))"}
}
request: the fields of a signed request (17.6) and {
  "isig": 0x, "isig-info": {"doc": "64 to 5,000 bytes: the identity's signature, label \"owner\" (17.6)"}
}
answer: {
  "blocked": 0, "blocked-info": {"doc": "1; 0 when it was blocked before, or is not here"}
}
```
The request is at most 80,000 bytes and 2,000 values.
<!-- end -->

After the steps of 17.6: the device is not the one that signs, else `bad`; the word is right by the identity's keys, else `sig`. Then, if it is on the list and not blocked: the time is noted, its share is deleted, proof and word are kept. If it had opened a slot (18.4), that is closed. Its sessions and its subscriptions for ringing end, and a request of its that waits is answered (with `session`, if it reads the self store or the inbox). The server cannot check the proof.

**drop**: the shares of these devices are deleted. The devices stay on the list. Ids that are not here are passed over.

<!-- fields drop -->
```
args: {
  "devs": [0x], "devs-info": {"doc": "at most 500, each 32 bytes: the devices whose shares are to go"}
}
request: the fields of a signed request (17.6) and {
  "isig": 0x, "isig-info": {"doc": "64 to 5,000 bytes: the identity's signature, label \"owner\" (17.6)"}
}
answer: {}
```
The request is at most 80,000 bytes and 2,000 values.
<!-- end -->

**devices**: the list, in any order. Errors: those of a token.

<!-- fields devices -->
```
request: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"}
}
answer: {
  "devices": [{
    "dev": 0x, "dev-info": {"doc": "32 bytes: the device id"},
    "label": "", "label-info": {"doc": "at most 240 bytes of UTF-8: the name of the device, for people"},
    "added": 0, "added-info": {"doc": "when, in ms since 1970"},
    "seen": 0, "seen-info": {"doc": "when it last got a session, in ms; 0: never"},
    "blocked": 0, "blocked-info": {"doc": "when it was blocked, in ms; 0: it is not"},
    "half": true, "half-info": {"doc": "does the server have a share for it"},
    "by": 0x, "by-info": {"optional": true, "doc": "32 bytes: the device that added it; not there for the first one"},
    "wrong": 0, "wrong-info": {"doc": "wrong passcodes in the last two days (7.3)"}
  }], "devices-info": {"doc": "at most 600: all devices, also the blocked ones"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

`wrong` is the sum of the two counts of 17.8, each only if its last wrong one came within two days.

**putcard**: a newer card. It is right (6) and of this identity, else `bad`. It is taken if its version is higher.

<!-- fields putcard -->
```
request: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"},
  "card": 0x, "card-info": {"doc": "1 to 20,000 bytes: a card (6)"}
}
answer: {
  "stored": 0, "stored-info": {"doc": "1; 0 when the server has this version or a higher one"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**card**: the newest card of an identity, for anybody who knows the iid. Not here: `none`. A home server does not say who has which *name*: that is for the directory.

<!-- fields card -->
```
request: {
  "iid": 0x, "iid-info": {"doc": "32 bytes: the identity"}
}
answer: {
  "card": 0x, "card-info": {"doc": "1 to 20,000 bytes: a card (6)"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**whose**: the identity of a device, for the device itself (12).

<!-- fields whose -->
```
request: {
  "dev": 0x, "dev-info": {"doc": "32 bytes: the device"},
  "c": 0x, "c-info": {"doc": "32 bytes: a challenge from this server"},
  "sig": 0x, "sig-info": {"doc": "64 to 5,000 bytes: Sign(DS, \"whose\", lp(server address, c, dev))"}
}
answer: {
  "iid": 0x, "iid-info": {"doc": "32 bytes: the identity"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

In this order: guard, for hidden(dev), else `slow`; a device has that id, else miss and `nodevice`; the challenge, else `again`; the signature by that device's key, else `sig`. A blocked device gets the answer too. Several identities can have the same device on their list, since `add` does not ask the device: then the answer is the one where the server has a share for it, and among these, or without any, the one that was first.

### 18.2 Boxes, the inbox and the self store

**append**: blobs for a conversation's box, a file's or that of the cards. No session: the key of the box is the right to write.

<!-- fields append -->
```
request: {
  "rh": 0x, "rh-info": {"doc": "32 bytes: H(\"box read\", rcap)"},
  "wpk": 0x, "wpk-info": {"doc": "32 bytes: the public write key of the box (9.2)"},
  "blobs": [0x], "blobs-info": {"doc": "at most 200, each 40 to 300,000 bytes: the blobs"},
  "sigs": [0x], "sigs-info": {"doc": "at most 200, each 64 bytes: for each blob the box's signature"},
  "days": [[]], "days-info": {"doc": "at most 200: for each blob [left, keep, the box's signature over them]: integer 1 or more, integer 0 or 1, 64 bytes"},
  "ring": true, "ring-info": {"optional": true, "doc": "true: worth ringing for"},
  "mute": [0x], "mute-info": {"optional": true, "doc": "at most 100, each 16 bytes: subscriptions that are not to ring: the writer's own"}
}
answer: {
  "at": [0], "at-info": {"doc": "at most 200: the position of each blob in the box"}
}
```
The request is at most 1,500,000 bytes and 2,000 values.
<!-- end -->

In this order: there is at least one blob, and as many `sigs` and `days` as blobs, else `bad`; room, else `full`; for each blob both signatures, else `sig`. With address = H("box", rh, wpk) they are, by wpk, plain Ed25519 without a context:

```
sigs[i]    over lp("artichat append", address, H("blob", blobs[i]))
days[i][2] over lp("artichat days", address, H("blob", blobs[i]), u64 days[i][0], u64 days[i][1])
```

Then the blobs are laid (17.10), in their order. Whoever waits for this box is answered. With `ring` true the box rings (18.3), for the highest of the positions, but not the subscriptions in `mute`.

**poll**: read, and wait for what comes.

<!-- fields poll -->
```
request: {
  "token": 0x, "token-info": {"optional": true, "doc": "32 bytes: needed for self and inbox"},
  "wait": 0, "wait-info": {"doc": "how long to wait at most, in ms; more than 25,000 counts as 25,000"},
  "boxes": [{
    "self": true, "self-info": {"optional": true, "doc": "true: my self store"},
    "inbox": true, "inbox-info": {"optional": true, "doc": "true: my inbox"},
    "rcap": 0x, "rcap-info": {"optional": true, "doc": "32 bytes: the right to read the box (9.2)"},
    "wpk": 0x, "wpk-info": {"optional": true, "doc": "32 bytes: the public write key of the box (9.2)"},
    "from": 0, "from-info": {"doc": "the position to read from"},
    "last": 0x, "last-info": {"optional": true, "doc": "32 bytes: H(\"blob\", blob) of the blob at from - 1, as the reader has it"}
  }], "boxes-info": {"doc": "at most 2,000: the boxes to read. Exactly one of self, inbox, or rcap with wpk."},
  "seen": [0x], "seen-info": {"optional": true, "doc": "at most 64, each 16 bytes: my subscriptions whose device somebody is looking at"},
  "near": [0x], "near-info": {"optional": true, "doc": "at most 64, each 16 bytes: my other subscriptions: somebody may be at another device"}
}
answer: {
  "news": [{
    "i": 0, "i-info": {"doc": "which one: its place in boxes, from 0"},
    "blobs": [0x], "blobs-info": {"doc": "at most 5,200, each 1 to 300,000 bytes: the blobs"},
    "days": [[0]], "days-info": {"doc": "at most 5,200: for each blob [days left, keep], or [] for one without a day"},
    "from": 0, "from-info": {"doc": "the position that the reading began at"},
    "next": 0, "next-info": {"doc": "the position to read from next time"},
    "end": 0, "end-info": {"doc": "where the box ends now"}
  }], "news-info": {"doc": "at most 2,000: the boxes that have something"},
  "day": 0, "day-info": {"doc": "the server's day: days since 1970-01-01, UTC"},
  "norings": [0x], "norings-info": {"optional": true, "doc": "at most 128, each 16 bytes: names in seen and near that this server does not know"}
}
```
The request is at most 700,000 bytes and 25,000 values.
<!-- end -->

For each box that is named:

1. The server begins at `from`. But it begins at 0 if `from` is past the box's length; and, but for the inbox, if `from` is above 0, `last` is there, and the place at `from` - 1 has another checksum or is not there. Then this server has been set back to an old copy, or that blob has come back at the end.
2. It reads the blobs from there on, as far as there is room in the answer.
3. The box is in `news` if there is a blob, or if `next` is not what the reader said in `from`. In the answer, `from` is where the reading began, `next` the position after the last blob given (without one: the smaller of the beginning and the box's length), and `end` the position after the last blob in the box (without one: the same as `next`).

The answer to a reader who has everything has an empty `news`. The same box named twice is read once, for one of the two.

**Room.** An answer holds about 1,000,000 bytes, where each blob counts its length and 200 more. The self store and the inbox come first, in the order asked for, and then the others from a place in the list that is drawn by chance each time. Each box gets an eighth of the room at first, and what is left goes in a second turn to those that have more. The first blob of a box is given even if it is larger than what is left for it, as long as anything is left at all. When nothing is left, the boxes that have not had their turn are left out of the answer, also one whose reader has to begin at 0 again. So one full box does not hold up the others, and what did not fit comes with the next request. `news` is sorted by `i`, and each `i` comes once: an answer that names a box twice is for the app no answer.

**Waiting.** If there is news, the answer goes at once. Else the server waits until something is laid in one of these boxes, at most `wait` ms and at most 25,000, and then answers with what there is, perhaps nothing. It measures the time without the clock, which may be set. From one network address at most 100,000 boxes may wait, one more counted for each request, from one /48 of IPv6 200,000, and 500,000 in all, else `slow`. Requests without a session can come from anybody: of these at most 10,000 boxes from one network address, 50,000 from one /48 and 250,000 in all, so that they do not keep the others out. Requests with `wait` 0 are not counted against. `slotwait` counts as one. The token is looked at when the self store or an inbox is read, and only then. While it waits, a server should keep no more of the request than it needs: there can be very many.

`seen` and `near` are about ringing (18.3), and `norings` too: it is no news, and does not end the waiting. `day` is there in every answer.

**get**: blobs by their checksums, for whoever copies from one server to the other.

<!-- fields get -->
```
request: {
  "token": 0x, "token-info": {"optional": true, "doc": "32 bytes: the session"},
  "self": true, "self-info": {"optional": true, "doc": "true: my self store"},
  "inbox": true, "inbox-info": {"optional": true, "doc": "true: my inbox"},
  "rcap": 0x, "rcap-info": {"optional": true, "doc": "32 bytes: the right to read the box (9.2)"},
  "wpk": 0x, "wpk-info": {"optional": true, "doc": "32 bytes: the public write key of the box (9.2)"},
  "hashes": [0x], "hashes-info": {"doc": "at most 200, each 32 bytes: which blobs: H(\"blob\", blob) of each"}
} Exactly one of self, inbox, or rcap with wpk.
answer: {
  "blobs": [0x], "blobs-info": {"doc": "at most 200, each 1 to 300,000 bytes: those that are here, in the order asked for"},
  "days": [[0]], "days-info": {"doc": "at most 200: for each blob [days left, keep], or [] for one without a day"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

Those that are not here, or gone, are passed over, so the answer can be shorter than the question. It holds about 1,000,000 bytes, and at least one blob; the rest is asked for again. The reader computes the checksums to know which is which. `days[i]` belongs to `blobs[i]`.

**days**: how long blobs have left, without the blobs.

<!-- fields days -->
```
request: {
  "token": 0x, "token-info": {"optional": true, "doc": "32 bytes: the session"},
  "self": true, "self-info": {"optional": true, "doc": "true: my self store"},
  "inbox": true, "inbox-info": {"optional": true, "doc": "true: my inbox"},
  "rcap": 0x, "rcap-info": {"optional": true, "doc": "32 bytes: the right to read the box (9.2)"},
  "wpk": 0x, "wpk-info": {"optional": true, "doc": "32 bytes: the public write key of the box (9.2)"},
  "hashes": [0x], "hashes-info": {"doc": "at most 200, each 32 bytes: which blobs: H(\"blob\", blob) of each"}
} Exactly one of self, inbox, or rcap with wpk.
answer: {
  "days": [[0]], "days-info": {"doc": "at most 200: for each checksum [days left, keep]; [] when it is not here, or has no day"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**ticket**: something for an identity's inbox, from anybody.

<!-- fields ticket -->
```
request: {
  "iid": 0x, "iid-info": {"doc": "32 bytes: the receiver"},
  "blob": 0x, "blob-info": {"doc": "40 to 64,000 bytes: an encrypted ticket, question or answer (9.3, 9.10)"},
  "quiet": true, "quiet-info": {"optional": true, "doc": "true: ring no phone for it"}
}
answer: {
  "moved": 0x, "moved-info": {"optional": true, "doc": "1 to 20,000 bytes: the receiver's newer card: they have left this server, and nothing was stored"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

In this order: the identity is here, else `none`. If its newest card does not name this server, the answer is that card in `moved`, and nothing is stored. Tickets in this inbox older than 400 days are taken away. There are fewer than 500 in it, else `full`; room, else `full`. The blob is laid, whoever waits is answered, and the inbox rings.

**ticketdone**: the owner has taken it. The place goes away whole, with its checksum, so the same ticket could be laid again. Positions are not used again. If it is not there, nothing happens.

<!-- fields ticketdone -->
```
request: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"},
  "hash": 0x, "hash-info": {"doc": "32 bytes: H(\"blob\", blob) of the ticket"}
}
answer: {}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**selfput**: entries for the self store. There is at least one, else `bad`; room, else `full`.

<!-- fields selfput -->
```
request: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"},
  "blobs": [0x], "blobs-info": {"doc": "at most 200, each 40 to 300,000 bytes: the blobs"}
}
answer: {
  "at": [0], "at-info": {"doc": "at most 200: the position of each blob in the box"}
}
```
The request is at most 1,500,000 bytes and 2,000 values.
<!-- end -->

**selfdrop**: entries that newer ones have replaced are emptied, as when a last day has passed (17.10). Place and checksum stay, so the same entry cannot be laid again.

<!-- fields selfdrop -->
```
request: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"},
  "hashes": [0x], "hashes-info": {"doc": "at most 200, each 32 bytes: which blobs: H(\"blob\", blob) of each"}
}
answer: {
  "n": 0, "n-info": {"doc": "how many were emptied"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

### 18.3 Ringing
Section 13 says what it is for. A server that rings nobody can answer `pushon`, `pushoff` and `rung` with an empty object, and leaves `norings` out of its answers, or the app would tell it again at each poll. The app works without it. (The exchanges of 21 need a server that rings.)

**pushon**: a subscription, or a change of one.

<!-- fields pushon -->
```
request: {
  "id": 0x, "id-info": {"doc": "16 bytes: the name of the subscription at this server (13)"},
  "url": "", "url-info": {"doc": "at most 1,000 bytes of UTF-8: the address at the push service"},
  "key": 0x, "key-info": {"doc": "65 bytes: the device's P-256 public key, uncompressed"},
  "t": 0, "t-info": {"doc": "when the device itself last spoke, in ms"},
  "token": 0x, "token-info": {"optional": true, "doc": "32 bytes: at a home server"},
  "dev": 0x, "dev-info": {"optional": true, "doc": "32 bytes: whose subscription; without it, the device of the session"},
  "add": true, "add-info": {"optional": true, "doc": "true: boxes is added to what is there"},
  "passes": [{
    "exp": 0, "exp-info": {"doc": "when it ends, in seconds since 1970"},
    "jwt": "", "jwt-info": {"doc": "at most 800 bytes of UTF-8: a pass (13)"}
  }], "passes-info": {"optional": true, "doc": "at most 200: new passes"},
  "boxes": [{
    "self": true, "self-info": {"optional": true, "doc": "true: my self store"},
    "inbox": true, "inbox-info": {"optional": true, "doc": "true: my inbox"},
    "rcap": 0x, "rcap-info": {"optional": true, "doc": "32 bytes: the right to read the box (9.2)"},
    "wpk": 0x, "wpk-info": {"optional": true, "doc": "32 bytes: the public write key of the box (9.2)"},
    "wait": 0, "wait-info": {"optional": true, "doc": "ring so many ms later; at most 120,000"},
    "once": true, "once-info": {"optional": true, "doc": "true: ring once, and then not before it has been read"}
  }], "boxes-info": {"doc": "at most 2,000: what to ring for. Exactly one of self, inbox, or rcap with wpk."},
  "drop": [{
    "self": true, "self-info": {"optional": true, "doc": "true: my self store"},
    "inbox": true, "inbox-info": {"optional": true, "doc": "true: my inbox"},
    "rcap": 0x, "rcap-info": {"optional": true, "doc": "32 bytes: the right to read the box (9.2)"},
    "wpk": 0x, "wpk-info": {"optional": true, "doc": "32 bytes: the public write key of the box (9.2)"}
  }], "drop-info": {"optional": true, "doc": "at most 500: what not to ring for any more. Exactly one of self, inbox, or rcap with wpk."}
}
answer: {
  "gone": true, "gone-info": {"optional": true, "doc": "true: the push service has ended this subscription; a new one is needed"}
}
```
The request is at most 700,000 bytes and 25,000 values.
<!-- end -->

In this order:

1. `url` begins with `https://`, has no port, user or fragment, and its host is one of `*.push.apple.com`, `fcm.googleapis.com`, `jmt17.google.com`, `updates.push.services.mozilla.com` and `*.notify.windows.com`, where * is one label of a to z, 0 to 9 and "-". Else `bad`. A server must call no other address for anybody.
2. With a token: the session. `dev`, or else the device of the session, is on the list of that identity and not blocked, else `nodevice`. Without a token `dev` is passed over.
3. If the push service has ended this subscription (below), and `url` is the same: the answer is `gone`: true, and nothing is changed.
4. With a token and `add`: if the same device has another subscription with a later `t`, nothing is done, and the answer is empty. Whoever asks speaks of an older one.
5. Without `passes`: the server must have some for this `id` with the same `url` and `key`, else `passes`. With them: there is at least one; each ends less than 62 days from now; each jwt is three parts of base64url with dots between, the last of 86 characters; and the last of them to end has not ended. Else `bad`. They replace the old ones. **Without a token** the first pass must also be one that the push service would take from this server: header alg ES256; exp the one stated, aud the origin of `url`, sub this server's address; signature right under `key`. Else `bad`, after what is said in 7 about a day. (With a token the server does not check them.) Then room.
6. No box is `self`, else `bad`. Room. With `add` there are at most 4,000 boxes in all, else `bad`.
7. For a new subscription without a token: it names a box, else `bad`; from one network address at most 40 of these a day, and from one /48 of IPv6 at most 100, else `slow`. For every new one: there are fewer than 5,000 in all, else `full`; and for one without a token fewer than 1,000 of that kind, else `full`. And for one without a token fewer than three others without a token have the same `url` and `key`, else `full`: the new one is refused and no old one ends. Every server that rings a device knows its `url`, but only the device can sign for its `key`. So nobody else can take its places, and a subscription with another key is refused by the push service.
8. With a token, all other subscriptions of the same device end. The boxes in `drop` are taken away. With `add` the new boxes are added, and one that is there already gets its new `wait` and `once`; without it they replace all that were there. For an inbox, `once` is always true. A subscription that is changed without a token stays with the device that it had.
9. If the subscription had boxes before, and a new one among these has rung within the last two minutes, it rings for that now.

A subscription ends when its last pass has run out, looked for about once an hour.

**pushoff**: the subscription ends. **rung**: the device has shown a notification, whichever server rang it. Whoever knows the name can do this; an unknown name is no error.

<!-- fields pushoff -->
```
request: {
  "id": 0x, "id-info": {"doc": "16 bytes: the name of the subscription at this server (13)"}
}
answer: {}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

<!-- fields rung -->
```
request: {
  "id": 0x, "id-info": {"doc": "16 bytes: the name of the subscription at this server (13)"}
}
answer: {}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**When a server rings.** It keeps these in memory for each subscription: for each box up to where it is to ring (*want*), up to where it has been read (*read*), and up to where it has rung (*told*); the time of the last ring; and until when somebody may be *near*.

- **A box rings at position p** (`append` with `ring`; every `ticket`). For each subscription that has the box: nothing if it is in `mute`, if it has read past p, or if the box is `once` and has told: that is over when it has been read to where it told. Else want = p + 1, and a push is planned after: what is left of 60 s since the last ring, plus the box's `wait`, plus 40 s if somebody may be near. If a push is planned already, the earlier time counts.
- **`seen` in a poll**: for each of these subscriptions, and each box in the poll that is not `self`, the box has been read up to its `from` (for the inbox, and for a box that has told or is to ring: up to the next blob from there on that is not gone, or, without one, to the end of the box's length). What is read no longer rings; if nothing is left, no push goes. If somebody had read since the last ring, the 60 s are not waited for; a push that is planned already stays where it is.
- **`near` in a poll**: for the next 35 s somebody may be near.
- **`norings`** in the answer names those in `seen` and `near` that the server does not have, or that the push service has ended.
- **`rung`**: all that is planned is let go, and the 60 s begin now. The boxes do not count as told: a `once` box can ring at its next message.
- **A new device** (`add`) rings the other subscriptions of the identity that have its inbox, after that inbox's `wait`, and what is left of the 60 s. It is in no box, so reading does not stop it; `rung` does.

**The push** is a POST to `url` with an empty body and

```
TTL: 86400
Urgency: high
Topic: new
Authorization: vapid t={jwt}, k={key in base64url}
```

with a pass that ends more than 60 s and less than 86,000 s from now. If there is none, nothing is sent. The answer 404 or 410 means that the service has ended the subscription: the server remembers that, and forgets its boxes. After 2xx it has told. After no answer, 429 or 5xx it tries three times more, after 60, 120 and 180 s. After anything else it lets go. No redirect is followed. What is planned is lost when the server restarts.

### 18.4 A slot for a new device
A slot carries the messages of 7.5. An identity has at most one, in memory, and a new one takes the place of the old. The message `msg` stands in every request, and must be the one that is in the slot, so that nobody answers another code by mistake.

**slotopen**: the old device opens the slot. Errors: those of a token.

<!-- fields slotopen -->
```
request: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"},
  "msg": 0x, "msg-info": {"doc": "1 to 4,000 bytes: the old device's message m1 (7.5)"}
}
answer: {}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**slot**: which slots are open under a name.

<!-- fields slot -->
```
request: {
  "name": "", "name-info": {"doc": "at most 320 bytes of UTF-8: the name of the identity"},
  "iid": 0x, "iid-info": {"optional": true, "doc": "32 bytes: only the slot of this identity"}
}
answer: {
  "open": [{
    "iid": 0x, "iid-info": {"doc": "32 bytes: the identity"},
    "msg": 0x, "msg-info": {"doc": "1 to 4,000 bytes: the old device's message m1 (7.5): it says which code is meant"}
  }], "open-info": {"doc": "at most 5: the open slots"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

The name is brought to its form (6), else `bad`. The answer has at most five open slots, by chance when there are more, so that whoever asks again gets to see the right one; not older than 10 minutes and not closed, of identities at this server with that name; with `iid`, only that identity's, if it has the name. None: `none`. The name is not proven here: the digits decide which one is right.

**slotanswer**: the new device answers. The slot is there, has this `msg`, is not closed and has fewer than 20 answers, else `none`. It is not older than 10 minutes, else `none`. Fewer than five of the answers have come from this network address (17.8), else `slow`: one stranger is not to take all the places. Whoever waits is woken.

<!-- fields slotanswer -->
```
request: {
  "iid": 0x, "iid-info": {"doc": "32 bytes: the identity"},
  "msg": 0x, "msg-info": {"doc": "1 to 4,000 bytes: the old device's message m1 (7.5): it says which code is meant"},
  "answer": 0x, "answer-info": {"doc": "1 to 8,000 bytes: the new device's message m2 with its check value (7.5)"}
}
answer: {
  "i": 0, "i-info": {"doc": "the number of this answer"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**slotwait**: both sides wait here, at most `wait` ms and at most 25,000. With `i` it is the new device, and `iid` must be there too, else `bad`. Without `i` it is the old device, and needs its token.

<!-- fields slotwait -->
```
request: {
  "token": 0x, "token-info": {"optional": true, "doc": "32 bytes: the old device"},
  "iid": 0x, "iid-info": {"optional": true, "doc": "32 bytes: the new device: whose slot"},
  "i": 0, "i-info": {"optional": true, "doc": "the new device: the number of its answer"},
  "from": 0, "from-info": {"optional": true, "doc": "the old device: the number of the first answer it has not had; 0 when it is not there"},
  "msg": 0x, "msg-info": {"doc": "1 to 4,000 bytes: the old device's message m1 (7.5): it says which code is meant"},
  "wait": 0, "wait-info": {"doc": "how long to wait at most, in ms; more than 25,000 counts as 25,000"}
}
answer: {
  "answers": [0x], "answers-info": {"optional": true, "doc": "at most 20, each 1 to 8,000 bytes: to the old device: the answers from there on"},
  "v": 0x, "v-info": {"optional": true, "doc": "at most 30,000 bytes: to the new device: the last word; empty: no; not there: not yet"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

If there is no slot, or another `msg`, or it is older than 11 minutes: `none`. The old device is answered as soon as there is an answer from number `from` on, else with an empty list when the time is out. The new device is answered as soon as there is a last word on its answer, and if the time runs out, with an empty object. If the slot has been closed without one: `none`. For an `i` that is not there: as if there were no last word yet. The old device can wait at a closed slot too, and hears nothing new: an empty list when the time is out.

**slotlast**: the old device's last word on one answer. The slot, `msg` and that answer are there, else `none`. It can be said after `slotclose` too, and the later of two counts. Any open device of the identity can do what the one that opened the slot can: they are all equal.

<!-- fields slotlast -->
```
request: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"},
  "msg": 0x, "msg-info": {"doc": "1 to 4,000 bytes: the old device's message m1 (7.5): it says which code is meant"},
  "i": 0, "i-info": {"doc": "which answer"},
  "last": 0x, "last-info": {"doc": "at most 30,000 bytes: the last word (7.5); empty: no"}
}
answer: {}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**slotclose**: no more answers. What has a last word can still be fetched. Without a slot nothing happens.

<!-- fields slotclose -->
```
request: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"}
}
answer: {}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

### 18.5 A pass for the relay of calls
A home server can have a relay (TURN) beside it, at port 3478 of the same host, that shares a secret with it.

**relay**: a pass for it, for one call. A server without a relay answers with an empty object. `user` is `END:RANDOM`: when it ends in seconds since 1970, and 9 random bytes in base64url. `word` is the HMAC-SHA1 of `user` with the shared secret, in base64: what coturn calls `use-auth-secret`. The pass says nothing of who has it. A place that has been taken with it can be kept after its end. An identity gets at most 20 passes in an hour, and a network address at most 40, whoever asks from it; then `slow`. The server forgets who asked when the hour is over. An app that gets no place with a pass, for the relay is full or dead, asks the next of its home servers. `info` says with `calls` that there is a relay.

The relay must refuse every other machine as the other end (with coturn `denied-peer-ip` for all addresses and `allowed-peer-ip` for its own): else it is a way into the network it stands in.

<!-- fields relay -->
```
request: {
  "token": 0x, "token-info": {"doc": "32 bytes: the session"}
}
answer: {
  "user": "", "user-info": {"optional": true, "doc": "at most 100 bytes of UTF-8: the name in the pass; not there when there is no relay"},
  "word": "", "word-info": {"optional": true, "doc": "at most 100 bytes of UTF-8: the word that belongs to it"},
  "left": 0, "left-info": {"optional": true, "doc": "how long a place can be taken with it, in seconds"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

## 19. The card directory
It is a server of its own, with its own address. It knows no sessions and no signed requests: a card is signed by its owner.

**info**: what is this.

<!-- fields cards.info -->
```
request: {}
answer: {
  "artichatCards": 0, "artichatCards-info": {"doc": "always 1: this is a card directory"},
  "url": "", "url-info": {"doc": "at most 300 bytes of UTF-8: this server's own address"},
  "low": 0, "low-info": {"doc": "the lowest version of the wire that this server speaks"},
  "high": 0, "high-info": {"doc": "the highest one"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**card**: the card for an address. The name is brought to its form (6), else `bad`. From one network address (17.8) 1,000 questions are answered in an hour of the clock, and from one /48 of IPv6 4,000, else `slow`. Nobody has it: `none`.

<!-- fields cards.card -->
```
request: {
  "name": "", "name-info": {"doc": "at most 320 bytes of UTF-8: the email address"}
}
answer: {
  "card": 0x, "card-info": {"doc": "1 to 20,000 bytes: a card (6)"},
  "checked": 0, "checked-info": {"doc": "when a mailed code last proved the address, in ms"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**put**: a newer card of the identity that has the address already. The card is right (6), else `bad`; the address in it leads to the same iid, else `none`. It is taken if its version is higher, and the answer is the same if not. `checked` stays.

<!-- fields cards.put -->
```
request: {
  "card": 0x, "card-info": {"doc": "1 to 20,000 bytes: a card (6)"}
}
answer: {}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

**claim**: mail a code to the address in the card.

<!-- fields cards.claim -->
```
request: {
  "card": 0x, "card-info": {"doc": "1 to 20,000 bytes: a card (6)"},
  "k": 0x, "k-info": {"doc": "32 bytes: which open code: 32 bytes chosen by whoever asks (8)"}
}
answer: {
  "demo": "", "demo-info": {"optional": true, "doc": "at most 8 bytes of UTF-8: the code itself, for an address under .example at a directory on trial"}
}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

In this order: the card is right (6), and its name an email address, else `bad`; it is an address that this directory takes, else `only`; within the last hour fewer than 3 codes have been sent to this address, fewer than 20 asked for from this network address (17.8), fewer than 50 from its /48 if it is IPv6, and fewer than 200 sent in all, else `slow`; what was refused is not counted, and a code given in `demo` is. Then the directory draws 8 digits by chance, the same likelihood for each, and mails them. If the mail cannot be handed over, `mail`, and no code is open. (It counts as sent all the same.) What is open is noted under **iid and `k`**, together with the card; a second claim with the same two replaces the first. The answer comes when the mail has been handed over.

The mail says what the code is for, that it works for one hour, that whoever has not asked for it need do nothing, and that the code is to be given to nobody. The name of the address stands in the mail, but nothing else that the asker has chosen: not the display name.

A directory on trial can answer with the code in `demo` instead of mailing it, for addresses under `.example`, which nobody owns. No other directory does.

**confirm**: the code that came.

<!-- fields cards.confirm -->
```
request: {
  "iid": 0x, "iid-info": {"doc": "32 bytes: the identity"},
  "k": 0x, "k-info": {"doc": "32 bytes: which open code: 32 bytes chosen by whoever asks (8)"},
  "code": "", "code-info": {"doc": "at most 40 bytes of UTF-8: the digits; all other characters are passed over"}
}
answer: {}
```
The request is at most 100,000 bytes and 2,000 values.
<!-- end -->

In this order: a code is open under iid and `k`, less than an hour old, and tried fewer than 5 times, else `old`. The try is counted. Everything in `code` that is not one of 0 to 9 is taken away, and what is left is compared in constant time, else `code`. The code is used up. The address leads to the card of the claim from now on, whoever had it before, and `checked` is now; but if the directory has a newer card of the same identity, that one stays.

## 20. What a server keeps, and for how long

| At a home server | How long | Where |
|---|---|---|
| Identity: iid, name, public keys, newest card | for ever | disk |
| Device: id, public keys, label, share, when added, last seen and blocked, who added it, proof and word | for ever; the share until `block` or `drop` | disk |
| Tag of a device, and the two counts (17.8) | until a new tag | disk |
| Box: its length. Place: position, checksum, last day, keep | for ever; in the inbox until `ticketdone` or 400 days | disk |
| Blob in a conversation's box | until its last day has passed: at most 10 days, or 60 for a kept one | disk |
| Blob in the self store | until `selfdrop` | disk |
| Day of the last round, and the pause (17.10) | | disk |
| Subscription: name, identity and device, url, key, passes, t; its boxes with wait and once | until `pushoff`, a block, a newer one of the device, or the last pass has run out | disk |
| Challenge that has been used | until it would be too old, and as long again | memory |
| Session | 24 h, or until a block | memory |
| Slot and its answers | found by `slot` for 10 minutes, and by those who wait for 11; until a new one, or thrown away when it is older than that | memory |
| Unknown ids by network address; known devices by network address | a day; until the list is emptied (17.8) | memory |
| Bytes by network address | the day | memory |
| The secret of hidden(id) | until a restart | memory |
| What is to ring | until it has rung, or a restart | memory |

| At a card directory | How long | Where |
|---|---|---|
| Address, iid, version, card, when it was checked | for ever, or until another identity proves the address | disk |
| Open code: iid, k, digits, card, tries | an hour, 5 tries, one use | memory |
| Codes sent: when, to which address, from which network address | an hour | memory |

- **What is answered is on the disk.** An app that has got its answer does not send the same thing again.
- **Deleted means overwritten**, in the database and in its journal: with SQLite, `secure_delete` is on, and after each round, each `block` and each `drop` the journal is written back and cut (`wal_checkpoint(TRUNCATE)`). What a disk or a file system keeps of its own (an SSD, one that copies when it writes, snapshots) is beyond this. A backup is a copy, and must go too within the days that are promised.
- **A server set back to an old copy** is seen by the apps (`last` in `poll`) and mended by them. But a device that was added since is unknown there, and a block since then is not known until an open device says it again. So a copy that is brought back should be the newest there is.
- **A log** must have no tokens, no shares, no codes and no `args`. The paths have no secrets.
- **Invited names only.** A server can have a list of names, or of what comes after the "@". It is looked at in `register` and `claim`, and nowhere else.

## 21. Is a new server right?
`test-values.json` has a hundred exchanges, in order (`exchanges`), with the bytes of each request and the answer that the program gave. They begin with an empty home server, `https://home.example`, and an empty directory, `https://cards.example`. To play them back, let the new server take its clock from `now`, and its chance from the file: the challenge is in the answer to `challenge`, the token in the answer to `register` and `unlock`, the code in the answer to `claim`. Once, in the middle, `now` is eleven days later. Go there an hour at a time, with the hourly round of 17.10 each time: a server that jumps deletes nothing. Then every answer has the same bytes as in the file, but for two things: `half`, which is encrypted anew each time and must be decrypted to be compared, and `message`, whose words are free. (The order of `devices` is free too.)

**`cases`** has more of them, in eight small plays, each with new servers: the errors that need a setting or a full server, the clock, the counts for a passcode, what happens after a block. Appendix D says how to play them. Of 53 servers with a mistake put in, one at a time, this file finds them all.

What it does not cover: requests that wait, most of the limits of 17.9, and ringing. These are where a server differs most easily without anybody noticing. The same goes for the order of the checks.

A server is also right only if it says no. The lists in the file of cards, names, server addresses and Binson objects that must be refused are as important as the others.

## Appendix A. Byte formats
Every number `u64` is 8 bytes, big-endian, at most 2^53 - 1. A list inside a format is an `lp` of its own, except in the last step of 7.5.

```
public signing keys = lp(ed25519 pk [32], ml-dsa-65 pk [1952])
signature           = lp(ed25519 sig [64], ml-dsa-65 sig [3309])
card    body = lp("artichat card 1", u64 version, name, display, signing pks,
               kem pk [1216], lp(server, ...))
        card = lp(body, signature "card")                       at most 12,000 bytes
request signed bytes = lp(server url, c [32], operation, iid [32], device id [32],
               args as the bytes of a Binson object)            label "request"
add, block, drop, unlock, second signature by IK: the same bytes        label "owner"
register, second signature by IK = lp(server url, c, device signing pks, card)
                                                                label "register"
whose, signed bytes = lp(server url, c, device id)                     label "whose"
word of a block, signed bytes = lp(iid, device id)                     label "blocked"
ticket  body = lp("ticket 1", cid [32], r [16], u64 g, G [32], card, recipient iid,
               title, lp(server, ...))
        blob = EncTo(kem pk, "ticket", lp(body, signature "ticket"))
question body = lp("ask 1", cid, q [16], asker's card, creator iid)
        blob = EncTo(kem pk, "ask", lp(body, signature "ask"))
answer  body = lp("answer 1", cid, q, ticket blob, asker iid)
        blob = EncTo(kem pk, "answer", lp(body, signature "answer"))
message m    = lp("msg 3", cid, u64 g, box address, sender iid, u64 time ms,
               lp(id [32] u64 time ms, ...), kind, body, data)
        blob = AE(msgkey, pad(lp(m, signature "msg")), box address)
key for one who stays = EncTo(kem pk, "next key", lp(address of the old box, u64 g', G',
               title, lp(server, ...)))
card in the box of cards = AE(kdf(k, "card"), pad(card), ""), nonce = the first 24 bytes
               of H("nonce", kdf(k, "card"), pad(card))
pad(x)       = u32 length, x, zeros to a multiple of 256; zeros are checked
append, signed bytes = lp("artichat append", box address, H("blob", blob))
        by Ed25519 with wsk, no context
days,   signed bytes = lp("artichat days", box address, H("blob", blob),
        u64 left, u64 keep), by Ed25519 with wsk, no context
file    key: 32 random bytes; box from kdf(key, "file read"), kdf(key, "file write")
        piece i of n = AE(kdf(key, "file"), data, lp(u64 i, u64 n))
        hash of the whole = H("file", all bytes)
self store entry = AE(self, pad(JSON {k, v, t}), "self")
local   part k = AE(local, JSON, k)
card as text   = "artichat-card:" and the card in base64url
```

Bodies of messages, in JSON, and data; what is bytes in the JSON is base64url:

| Kind | Body | Data |
|---|---|---|
| text | no JSON: the text itself, 1 to 20,000 UTF-16 units | |
| head | {box, title, about, kc, list: [[iid, k, h], …]} (9.9); at most 100 members, none twice | the creator's card |
| next | {g, out: [iid]}, or {g, out, again: 1} | lp(key for one who stays, …), at most 100; none with again |
| leave | not looked at, and not kept | |
| file, small | {name, type, size}. Name at most 120 UTF-16 units, type 80; size is the length of data | the content. A writer puts at most 20,480 bytes here, a reader takes 30,000 |
| file, apart | {name, type, size, key, sum, at}: size 1 or more, sum = H("file", all bytes), at: the server that had it first | |
| card | empty | the card |
| check1, check2, check3 | {run, Ya}; {run, Yb, B}; {run, A} | |
| call | {id, is: "offer", till, w, r}; {id, is: "answer", w}; {id, is: "no"}; {id, is: "end", on?}; {id, is: "lost"} (9.12) | |

## Appendix B. All labels
| Used in | Labels |
|---|---|
| `kdf` from R | identity sig, identity kem, self, block, local |
| `kdf` inside `Sign` key generation | sig ed25519, sig ml-dsa-65 |
| `kdf` from G | box read, box write, msg |
| `kdf` from kc, and from k | cards read, cards write; card |
| `kdf` from a file key | file read, file write, file |
| `kdf` from a KEM secret (`EncTo`) | half, ticket, next key, ask, answer |
| `kdf`, new device | link, link last |
| `kdf`, paper and passcode | paper sig, paper half, mask 2 |
| `kdf` from iid | identity code |
| `H`, first part | iid, device, cid, box, box read, blob, file, gen, nonce, paper, ring; code (inside the directory); card bytes, push (inside the app) |
| `mac`, first part | blocked, N, check A, check B, claim (8), alias (a server's own, for hidden(id)) |
| `Sign` | card, ticket, msg, ask, answer, request, owner, register, whose, blocked |
| First part of what the box key signs | artichat append, artichat days |
| Associated data of `AE` | box address; "self"; "link 3"; lp(u64 i, u64 n); the name of the local part; empty in `EncTo` and for a card in the box of cards |

"box read" is used both in `kdf` (to make rcap) and in `H` (to make rh). The two functions differ, and `kdf` puts the version text first. In H(ISK, ss) (7.5) the first part is a secret and not a label, and H(m), H(ct, pk) and H(m1, m2) have no label either.

## Appendix C. Limits
| What | Limit |
|---|---|
| Challenge | 120 s, one use |
| Session token | 24 h, ends at a block or when the server restarts |
| Devices of one identity at a server | 64 not blocked; 500 with the blocked ones |
| Wrong passcodes on one device (17.8) | 10, then a wait of 1 h that doubles, at most 24 h; for each home server, on its disk; addresses where the device has opened before have a count of their own |
| Unknown devices without a tag, from one network address (17.8) | 30 different, or 2,000 requests for such, then only known ones or with the signature by IK; for a day, or until the server restarts |
| Slot for a new device | 10 minutes; 20 open from one network address (100 with the closed ones), one more is `slow`; 20 answers at each server, 5 of them from one network address; the old device stops after 20 wrong ones from both together; the new one answers at most 5 for the same name and digits (7.5) |
| Inbox | 500 tickets, 64,000 bytes each; older than 400 days go when a new one comes |
| Open requests from people I do not know | 5 from one, 50 in all; not heard again after 3 declined; 3 generations of each until it is answered |
| Members of a group | 100 |
| Title | 200 characters |
| What a group is for | 200 characters, on one line |
| Answers that wait in the inbox for another device of mine (9.10) | the newest 4 of each conversation |
| Card | 12,000 bytes |
| Blob | 40 to 300,000 bytes; 200 in one request |
| File | 25 MB |
| Request, answer | stands with each operation; the app takes an answer of at most 8,000,000 bytes |
| One answer to `poll` or `get` | about 1,000,000 bytes, and up to one blob more; in `poll` each blob counts 200 bytes beside its own |
| Boxes in one `poll` | 2,000 |
| Boxes that wait at a server | 100,000 from one network address, 200,000 from one /48 of IPv6, 500,000 in all; without a session 10,000, 50,000 and 250,000 |
| Subscriptions for ringing | 5,000 at a server, and one for each device; by people without an identity there 40 a day from one network address and 100 from one /48 of IPv6, 1,000 in all, 3 for one address at the push service with one key |
| Bytes stored from one network address | 1,000,000,000 a day, and 4,000,000,000 from one /48 of IPv6 (then 1,000,000 more for each address there, up to 8,000,000,000); no identity is needed |
| One network address | IPv4: one address; IPv6: a /64. In the trial a proxy in front counts too, by the whole address: 80 connections, 40 requests a second and 400 at once |
| A sender's time | more than 10 minutes ahead: the message stands last, at the time of its arrival or the highest time seen + 1 (9.5) |
| Life of a text or a file | 10 days |
| Life of head, next, leave, card, and the cards of a group | 60 days, laid again when less than 30 are left |
| Away from a group of more than two | after 50 days nothing is written before the creator has answered; the question goes out on day 35 |
| 4-digit check | can be answered for 24 h by the starter's stated time; the starter's app accepts an answer without a time limit; one answer to a run on each side |
| Directory code | 8 digits, 1 h, 5 tries by whoever asked for it; in an hour 3 codes for one address, 20 from one network address, 50 from one /48 of IPv6, 200 in all (then nobody gets one) |
| Questions to the directory for a card | in an hour 1,000 from one network address, 4,000 from one /48 of IPv6 |

## Appendix D. Test values
They are in **`test-values.json`**, made by the program itself (`tools/vectors.mjs`), and recomputed from this text by a program that shares nothing with it (`tools/check_vectors.py`). Everything that would be chance comes from a fixed stream, so the file is always the same. Bytes are in hexadecimal.

| Part | What is in it |
|---|---|
| values | a list of {name, hex or text, how}: the keys and ids of one identity (R = 00 01 … 1f, name `anna@mail.example`), two devices, the shares, a passcode, the paper line, a conversation, the boxes of cards and of a file. `how` says how each is made; "chosen" is where one begins |
| signatures | public keys, label, message and signature of `Sign`, and whether it is right. Each half is wrong once |
| cards | cards, and which are to be refused |
| encrypted | `AE`: key, associated data, plaintext and result: a text, an entry of the self store, a card, a piece of a file, and then messages with data: a small file, a card, a head, a next, and one of a kind that nobody knows |
| encryptedToPublicKey | `EncTo`: the seed and public key of the receiver, label, plaintext and result: a ticket, a key for one who stays, a question, an answer |
| link | a new device with 8 digits, with all that is between: CPace's generator, scalars and shares, ISK, both messages, K and the last word |
| names, serverAddresses | names as typed and in their form, or null when refused; server addresses, and whether they have the one form |
| exchanges | requests and answers (21): server, `now`, path, bytes, and the values in readable form |
| cases | more requests and answers, for what `exchanges` does not show: small plays, each with new, empty servers of its own. How to play them is said below |
| binson | objects with their one right form, and bytes that are to be refused. The right ones are of the whole format; those with a floating-point number (46) a server refuses all the same (17.2) |

**The cases** are written as `exchanges`, with some fields more:

- `address`: the network address that the request comes from (17.8). Where it is not there, it is 192.0.2.1.
- `rounds`: how the clock has come to `now`. `hourly`: an hour at a time, with a round (17.10) each time. `one`: in one step, with one round after it. Where it is not there, the clock is only set, and there is no round.
- `set`, beside the name of a case: what its server must be set to before it begins. `laid`: so many bytes have been laid today from this address already (17.9). `only`: names are taken at these mail domains only (20). `demo` false: the directory gives no code in an answer. `mail`: "refused": no mail can be handed over.

A signature of 64 bytes `ee` is no signature. It stands where a server has to say no before it looks at the signature, or has to come as far as finding it wrong (`sig`), which shows that it was not stopped before. Each case is there because a server with one mistake passes all the exchanges: which mistake, its name and the names of its requests say.

A signature cannot be compared byte by byte with one that another program makes, since ML-DSA is randomized: it is verified. The same goes for what is encrypted: it is decrypted.
