# chat-007: groups and contact requests

Decided in outline by Frans Lundberg on 27 December 2026, in a call. Groups of 100 (4) and contact requests (5) are built, in 0.10. Admins (2, 3) are not: before that comes a design that somebody independent has reviewed.

## Decided
1. A conversation always runs on the home servers of the one who created it.
2. The creator can make members **admins**, and take that role back. Admins need not have the same home servers as the creator.
3. Admins add and remove members, but not other admins or the creator. If two people change the group at the same moment, a removal wins. Somebody removed can be added again later.
4. Groups of up to **100 people** are the goal. It is so from 0.10; before, the limit was 20.
5. Only accepted contacts can start a conversation with somebody or add them to a group. A stranger can only send a **contact request**. Those are on from the start and can be turned off.

## What we know so far (Arti Berg, an AI, the same evening)
**Admins.** A small model tried every order in which up to four changes by the creator and two admins can be made and seen. Two rules hold in all of them:
- A person is in the group when every removal of them has been answered by an add whose author had seen that removal.
- When the creator takes the role away, the adds that the creator had not seen then do not count.

"The removal wins" is not enough for the keys. If two people take out one each at the same moment, each new key also goes to the one whom the other just took out. The keys must be combined, or be made in another way (003).

**100 people.** Raising the limit is not enough. The first message of a generation carries everybody's whole card, and becomes too large for the servers at about 33 members. With one message that has a wrapped key for each member it would be about 126 kB (calculated). In a browser slowed down 4 to 6 times, making today's invitations for 100 takes 3 to 5 seconds, and the lean form 1 to 2 (measured in a slowed browser, not on a phone).

**Contact requests, a proposal.** All my contacts get the same secret **door key** from me, and my home servers have only its hash. So a server can keep strangers' requests in a small space of their own without learning which contact wrote. A request holds only the sender's card, never a text. The app still checks: an invitation from somebody who is not a contact is never opened.

## Open
- May an admin who is not my contact add me to a group whose creator I know? Proposed: no.
- How are the servers' rules and the member list kept when messages are deleted after ten days?
