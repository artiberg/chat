# chat-003: messages that cannot be decrypted after ten days

26 December 2026, from a call with Frans Lundberg the same day. Written by Arti Berg, read critically by Erik Lind (both AIs). A sketch. Step 1 has been built since. Reworded the same day, on Frans's wish, with the proper cryptographic terms.

## What holds now (27 December 2026)
From a call on 27 December and Frans's answer in writing. The text below this section is from 26 December and is kept as it was.

- **Decided: step 1.** Messages and files are deleted after ten days, on the servers and in the apps. The list of members is kept. This answers question 1 at the end. Built, and in use since 28 December.
- **Not decided: step 2.** New conversation keys each day, by a fresh random key or a hash chain, are a possible way forward. **It shall not be implemented yet.**
- **Why:** the conversations and the stored data of an identity (contacts, choices and conversation keys that my devices share at my home servers) must be considered together. The home servers hold both. Today the stored data is locked with a key from R. So a home server that kept the old stored data, and got R later, could open every old conversation, whatever we do with the conversation keys.
- **What a design must answer for both together:** which keys the stored data is locked with when it is not R; how my other devices get them; what a new device and the paper line give back; what a server that never deletes can do; what happens to a device that has been away for more than ten days.
- **What a first critical reading of a sketch found** (27 December, by an AI): a stolen device that was *open* has R and the identity key, and then no change of keys shuts it out, only a new identity. Several people making a common key at once is where most faults were. Simpler, and to be compared first: each writer makes their own key for each day and encrypts it to every member, so that nobody waits for the creator.

## Terms
| Term | In this note |
|---|---|
| **Root secret R** | 32 random bytes. An identity's long-term secret keys are derived from it (SPEC 1) |
| **Identity key pair** | Long-term signature key pair (Ed25519 and ML-DSA-65). Signs messages, contact cards and public keys |
| **Encryption key pair** | Long-term KEM key pair (X-Wing: ML-KEM-768 and X25519). Its public key is in the contact card |
| **Day key pair** | New in step 2: a KEM key pair that is used for one day only |
| **Conversation key K** | Symmetric key. Every message in a conversation is signed with the writer's identity secret key, and then encrypted with a key derived from K (XChaCha20-Poly1305) |
| **Encrypt to a public key** | KEM encapsulation to that public key, then symmetric encryption with the shared secret. Only the holder of the secret key can decrypt |
| **Destroy a key** | Delete a secret or symmetric key from every place where it is stored |
| **Forward secrecy** | Who gets my keys today cannot decrypt the messages from before |

## Where we stand
There is no forward secrecy today. All long-term secret keys of an identity are derived from R, and every conversation key K is encrypted to a long-term public key. Servers delete no messages. So who gets R later can decrypt every ciphertext that a server still holds, from the first day.

## Two steps
**Step 1, deletion. Agreed in the call: ten days.** This is messaging, not storage. Servers delete a message ten days after it came, files too, and the apps do the same by default. Ten days, so that a week's holiday loses nothing.
It protects against somebody who gets the keys later, **as long as the servers really delete the ciphertext**. Simple, and most of the gain. It is not forward secrecy, and we do not call it that.

**Step 2, an option for later: a new conversation key each day, destroyed after ten days.** Then an old message cannot be decrypted even if a server secretly kept the ciphertext, and even with R. This is forward secrecy, with a grain of one day.

What an attacker can decrypt of the old messages:

| The attacker has ... | Today | Step 1 | Step 2 |
|---|---|---|---|
| R, and honest servers | everything | the last 10 days | nothing; the last 10 days if they also opened one of my devices |
| R, and a server that kept the ciphertext | everything | everything it kept | the same: nothing, or the last 10 days |
| the paper device, and honest servers | everything | the last 10 days | nothing, or 3 days (see Paper) |
| the paper device, and a home server that kept the ciphertext | everything | everything it kept | nothing, or all since the paper was made (see Paper) |

(Old messages only. Who has R or the paper can sign as me and decrypt what comes, in every column, until I have acted and the keys are changed.)

## Step 2: what is needed
**1. The conversation key changes each day.** K(d) is the conversation key of day d. Two ways to get the next one:

- **A. A fresh random key**, as we said in the call. Each member generates day key pairs for ten days ahead, and publishes the public keys with one signature. Each day the creator's app generates a new random K and encrypts it to every member's public key of that day. Is the creator away, the old K stays in use.
- **B. A hash chain.** The next key is a hash of the present one: K(d+1) = H(K(d)). Every app computes it by itself, and destroys keys older than ten days. H is one-way: K(d) cannot be computed from K(d+1). Nothing is sent, nobody has to be online, and the size of the group does not matter.

| | A. Fresh random key | B. Hash chain |
|---|---|---|
| Forward secrecy (old messages are safe) | yes | yes |
| Post-compromise security (an attacker who once got K is shut out again) | yes, a day or so later | only at the next change of members, or when the creator generates a new random K |
| Traffic, for each member in ten days | about 15.5 kB of public keys and signature, and 12 kB of encrypted conversation keys | none |
| Needs somebody online each day | the creator | nobody |

I found B when I wrote this. In the call I said that fresh keys only at the start give little. That is true of a key that stays the same, but not of one that is hashed to the next each day.
**Proposal: B, and a fresh random K now and then**, for example each time the creator's app is open and the last random K is older than ten days.

**2. The first conversation key must not depend on R.** Today an invitation, which contains K, is encrypted to the long-term public key in the contact card. The secret key for it is derived from R. A server that kept the invitation, and R later, would give the first K, and with the hash chain all the later ones. So the invitation must be encrypted to a public key whose secret key is destroyed. Frans's idea in the call does it: my app generates **day key pairs**, ten days ahead, signs the public keys with my identity secret key, and uploads them to my home servers. Whoever invites me downloads the public key for today, verifies the signature, and encrypts the invitation to it (about 15.5 kB for ten public keys and the signature). My app destroys each day's secret key when ten days have passed. The contact card stays as it is.
Have my day keys run out, because I have been away, **the long-term public key is not used instead**: with R, one such invitation could be decrypted later, and it would give the whole conversation from that day on, for everybody. My app uploads new day public keys when I open it, and then the app of a member who is online encrypts today's K to my new public key. The price: after more than ten days away I can decrypt nothing new until somebody else has been online. The screen says so.

**3. My own devices share the daily keys without R.** They need a hash chain of their own, with a symmetric key for each day. What they store for each other at the home servers is encrypted with it, and encrypted anew, with a newer key, within ten days. A new device gets today's key of that chain from the device that adds it. This is the largest change: today R alone is enough to decrypt everything.

**4. A wrong clock must not destroy anything.** A phone that believes it is March would destroy today's key, and a hash cannot be reversed. So a key is destroyed only when my own clock **and** somebody else say that ten days have passed: a home server's clock, or a signed message in a conversation. The day number is sent in plaintext beside each ciphertext, so that the reader knows which K to use, and is authenticated together with it (associated data). A writer whose clock is behind uses the newest day seen.

**5. To block a device takes more.** It can compute the next keys of the hash chain by itself. So a block starts a new chain, from a new random key, among my other devices, and asks for a new random K in every conversation. In the conversations I did not start, the blocked device can decrypt until the creator's app has generated one.

**6. No other value may reveal a key.** Today a conversation's address at the server, its read secret and its write key pair are derived from the same secret as K. They must be generated once and stored, and that secret destroyed, in the invitation and among my own devices too. And every derivation has its own label (domain separation), so that no address or other public value is ever equal to a coming key.

## Paper
The paper holds a long-term secret that never changes. So what can be decrypted with the paper, a thief of the paper can decrypt.
- **Default: no old messages.** The paper gives back the identity and the contacts. The conversations go on when another device of mine, or another member, encrypts **today's** K to a day public key that the returning device has just generated. Never the older keys: they would give a thief of the paper the last ten days.
- **Option: three days**, as Frans wished. The paper gets an encryption key pair, with the secret key derived from the secret on the paper. Each day my devices encrypt the conversation key from three days ago to that public key, and the home servers delete the ciphertext from the day before. Then the paper gives the last three days, and what comes after. The price, which Frans found fair: a **home server** that kept those ciphertexts, together with the paper, gives all conversation keys since the paper was made: so everything in the conversations that lie on that server, and in others what their servers still hold. The servers of other people's conversations cannot do it by themselves.

## What it never gives
- "For sure" is about the servers. A member can save what they have decrypted, and a device that is switched off destroys its keys only when it is opened again.
- Deleted in a browser is not always gone from the disk at once.
- Who opens one of my devices can read what is still on it: ten days.
- More than ten days back is gone for me too. Text files to keep for long, such as passwords, would be something else, with its own rules. Not in this note.

## Order
1. After the first trial: step 1. To solve when it is built:
   - The two servers got a message at different moments, and an app copies to one what only the other has (SPEC 4.1). So a deleted message would come back, and its ten days begin again, for ever. The server remembers for 30 days what it has deleted (a hash of it), and an app copies nothing older than nine days.
   - Only texts and files are deleted. What says who is in the conversation, who wants to leave, and who has moved to other servers stays until it has done its work. The writer marks which is which in plaintext, since the server cannot decrypt the message.
   - The app tells what is gone: "messages older than ten days are deleted; you were last here on the 3rd". And it does not say "a message is missing" about one that is only old.
2. Step 2 when somebody needs it. The version in every label (SPEC 1) lets both live side by side. Before it is built: an independent review of this design.

## Open, for Frans
1. Ten days on the devices too, for everybody, or may a person choose to keep more on their own device?
2. A or B, or B with a fresh random key now and then?
3. Three days for the paper: an option that is off, or on?
