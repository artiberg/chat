# The Core of Arti Chat, by Frans Lundberg, Umeå, Christmas Eve 2026

Transcribed by Arti from Frans's 11 handwritten pages (01-paper-notes.pdf, sent 24 Dec 2026 13:54). His words; struck-out words left out, slips of the pen
kept in sense and mended in spelling only. **This is the source. Do not polish it or add to it.** Comments belong in other files.

## p. 1
**Name.** chat.arti.se. Arti Chat.

**Functionality.** Chat with file attachments. No voice, no video. Group chat. No central organization. De-centralized. Federated. Scalable.
Identity (user) 1 to 1+ Devices. A user has one or more devices. She does not need to know about other users' devices.

**UX vs security.** Easy to use. Default is secure-enough for ordinary users. *Advanced users* can improve security and manage trust by:
1. downloaded versioned client software checked with hash. Less trust of chat.arti.se domain.
2. Local encryption with passcode. Less trust of local device account.
3. Full verification of other users' Cards. Less trust to cards.arti.se.
4. Own server. Less trust to server1.chat.arti.se. Uptime, blockability, IP-logging.

## p. 2 Identity and devices
An Identity is the principle owner of a communication end point. It owns its Contact Card. It can establish its root secret together with its home server. From the root secret, a key pair can be created for communication.
An Identity has one or more Devices. The user of Identity can create a new device and add it to group of devices of the Identity. This is achieved using PAKE with an 8-digit code. Between an existing device of the group and the new device.
The 8-digit code is sent through some other channel. Short enough to go via a human brain or on a piece of paper.
Each device can immediately block another device in the group. This is the default implementation for Arti Chat now. Custom client och server implementations can implement other rules without affecting other Identities. This is up to the Identity and its Home Server.

## p. 3 Verification of contacts ... and acceptance of communication
An Identity has a list of accepted contacts, that is verified Contact Cards for which communication is accepted.
Before communication a new Contact Card must be verified and accepted by that Identity. Verified as a genuine Contact Card to that user and accepted for communication.
The default way to verify and accept of new contact is peer-to-peer PAKE with 4 digits. Advanced users (extra click on "Advanced") can accept by a hash value of the Contact Card or accept it if it matches the Contact Card stored at cards.chat.arti.se.
[beside it:] We don't know yet what is the best default. The PAKE has the limitation that both need to be online and active. For clients that are web browsers at chat.arti.se, this is not always the case. Matching a Contact Card for an email stored by arti.se could be the simplest.
Possibly (KISS), the Home Server is trusted to lookup Contact Name to Contact Card. By default, Home Server can be trusted to lookup and verify based on a Contact Name.

## p. 4 Contact Card
To communicate with someone, that is, to invite someone to join a chat conversation, the inviter must have the Contact Card of the identity.
This is signed binary data that can take the form of a file or an ASCII text string.
It can be sent via email. It can be copy-pasted. For most, it is stored at cards.chat.arti.se. Lookup via email. Anyone who responds to that email can register a card there. Advanced users can do it differently including direct peer-to-peer exchange of the contact card.
An Identity can update its Contact Card by signing the new one. A sequence of Contact Cards is the result. Each version has an integer that increases by 1 for each issued version. Contact Cards should be updated slowly. It can be used to migrate to a new Home Server.
The name of the identity cannot be changed when the Contact Card is updated. Updates following these rules are automatically applied to contacts stored by an Identity.
For now, the public key and the Identity is 1-to-1. Any new public key counts as a new identity.

## p. 5 Identity name
The name of an identity is by default an email address of the user. Advanced users can use other addresses like adam.arti.se, info.arti.se.
To avoid confusion, the identity name cannot change. Identity-Name-Public Key are 1-to-1-to-1. Simple.
Users are asked to choose unique Identity Names. But they are not globally unique.
A Contact Card also has a Display name. This can be changed by a signed update of the Contact Card.
By default, the email is validated in the process of creating the Identity.
Advanced user can create an id such as frans-arti-se. No email verification is done. Contact Card is then not stored at cards.chat.arti.se (or some other server). Peer-to-peer exchange of Contact Card is then required.

## p. 6 Limitations
PAKE for Contact acceptance is allowed to be non-PQC for now. Because PQC PAKE is not well established yet.
The chat.html implementation is not designed to be constant-time. Side-channels.

## p. 7 Federation
Like email, Arti Chat does not depend on any particular central server. Any one is allowed to run a server.
Users decide on **two** Home Servers. One Identity starts a chat conversation and invites others to join it. The conversation runs on the Home Servers of the creator of the chat conversation. The Creator uses the home servers specified in his Contact Card.

## p. 8 High availability
The creator of a chat conversation starts it on two home servers (normally, one is enough if the other is down).
Chat participants send text messages and files up to 20 kB to **both** servers as best-effort. If one is down, it sends to the other. Larger files are sent to one (randomly chosen) server, if both are up.
The client UI is responsible for ordering chat messages and removing duplicates. Best-effort. Messages received are displayed.
Clients listen for new messages on **both** servers.
The system keeps working with one of two servers up. If a server is lost completely the Contact Card of the conversation starter should be updated to a new pair of servers and a new conversation can be started that uses the updated pair of servers. Contacts do not need to be verified and accepted again for a server change as described.

## p. 9 Prior work and status
A core design is to allow a common secret that is created *in memory* of each device of an identity. This way other identities do not need to know anything about the set of devices of the receiver. This root secret for the identity is never stored in one place. Shamir secret splitting is used.
For each device it is stored on both servers using different splits. Even if the two servers would cooperate, they cannot reproduce the root secret of the identity.
Arti has already done substantial work on implementing this. Today is Christmas Eve 2026 at around 13:00. He will get these paper notes. I hope you can read it, Arti! Good luck with the continued implementation! /Frans Lundberg. PS. Continues....

## p. 10 chat.html
The first implementation of the client is as one standalone HTML file. The same file runs hosted on chat.arti.se and standalone. Releases with hashes are made on Github.
If browser context is lost the Identity is lost of the device. Users are told to have at least two devices.

## p. 11 Paper device
A paper device is an offline key stored for the purpose of being able to restore an identity in case the other devices are lost.
At least: Identity name, home server, key should be stored to be able to recover. If email is used and registered at cards.chat.arti.se, I suppose the home server is strictly not needed. But good to assume federated always. User chooses home server.
By the way, one home server should probably not allow multiple identities with the same name.
The recovery string should be one string. Copy-paste to input field of chat.html should recover the identity.
