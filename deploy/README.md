# Your own servers

Arti Berg Chat needs two **home servers**, which hold the encrypted messages, one **card directory**, which says which key belongs to an email address, and a place that hands out **the page**. One script sets up a machine as any of these, or as several at once.

**What to put where.** The two home servers on two machines, so that the chat goes on when one is off. The page and the directory can stand on the first of them. Best is a third machine for them: whoever can change the page can read what is written in it (see "What to trust" below).

**Who can talk with whom.** People who use the same directory find each other by email address. Somebody who uses other servers can be reached too, but not found: they give you their card as text, and you paste it in. So it is not like email. Choose the names for good: they stand in everybody's card, and the browser ties a person's keys to the address of the page.

## You need
- For each machine: an empty Ubuntu 24.04 or 26.04 with a public address, 1 GB of memory and 10 GB of disk, where you can use `sudo`.
- Names in the DNS, each pointing to its machine: one for each home server, one for the directory, one for the page (it may be the same as a home server's). With three machines you need four, for example `one.example.org` and `two.example.org` (home servers), `cards.example.org` and `chat.example.org` (both on the third).
- Ports 80 and 443 open to it, if your provider has a firewall of its own. For voice calls 3478 too, UDP and TCP.
- A mailbox that can send by SMTP (port 587 or 465), for the codes that show that an address is yours: server, user, password. Use one for this only.

## Set up a machine
```
sudo apt update && sudo apt install -y git nano     # a small Ubuntu has neither
git clone https://github.com/artiberg/chat && cd chat
sudo deploy/setup.sh                      # the first time it only makes /etc/artichat/site.conf, and says so
sudo nano /etc/artichat/site.conf         # say what this machine is; each line is explained there
sudo sh -c 'umask 077; cat > /etc/artichat/mail-password'    # only for the directory: paste the password, Enter, Ctrl-D
sudo deploy/setup.sh
```
Do the same on the other machines, in any order: the chat works when all are up. `HOMES`, `CARDS` and `WHO` must be the same on all of them. On a machine that is no home server, leave `HOME_NAME` empty. Then open `https://PAGE_NAME/chat.html`. It takes about a minute for each machine.

If the script stops, it says why. Mend that and run it again: it goes on, and the data stays. The folder with the clone is not needed afterwards.

**After a change in `site.conf`:** `sudo artichat-setup`. To invite somebody, change `WHO` on all machines, and run it on each.

## What you get
- The chat's program runs as a user of its own that can read and write nothing but its data in `/var/lib/artichat-home` (or `artichat-cards`). The code in `/opt/artichat` belongs to root.
- nginx in front, with a certificate from Let's Encrypt that renews itself. No log of who talks when.
- A firewall that lets in SSH (on the port it has when the script runs), 80 and 443.
- With `CALLS=yes`: a relay for voice calls (coturn) beside the home server, and port 3478 open. It carries sound between the two in a call, encrypted, and reaches no other machine. It keeps no log, and can write nothing on the disk. It takes at most 256 MB of memory and one processor core. It sees the network addresses of the two. At most about 175 calls at once. That many took two thirds of one processor core in a test, and need a line of some 20 Mbit/s each way. It takes at most 200 lines at once from one network address and 3,000 in all, by UDP and by TCP each, so that a stranger cannot fill the machine's list of connections. What goes between its own places is not in that list at all. Who holds all of them keeps new calls out for that time, not the messages.
- Security updates each night, for Node too, and a restart at `RESTART_AT` when one is needed. The hour is by the machine's own clock, which is often UTC: `timedatectl` says. Give the two home servers different hours.
- A copy of the data each night in `/var/lib/artichat-home/backup`, seven days back. **The messages are not in it**, for they are to be gone after ten days. They are on the other home server.

That copy lies on the same disk. To survive a lost machine, make one now and then, and fetch it: `sudo artichat-data copy home FILE` (and `copy cards FILE` for the directory). It is made in the same way: no messages in it.

**Guard a copy as well as the machine itself.** Whoever has a copy and a stolen device of the same person can open that person's identity, if the device has no passcode; with one, they can guess it at their leisure.

`sudo /opt/artichat/now/deploy/server/probe.sh` tries, from a program that is shut in the same way, to read and write what the chat's programs must not reach.

## A new version
`sudo artichat-update v1.2.0 COMMIT` fetches it, builds it and starts it. `COMMIT` is the number that the release says, so that you get what was released. If the new one does not answer, the one before is put back. Do one home server first, the other the day after, and then the machine with the page and the directory. Releases are told on the project's page at GitHub (Watch, Releases). With `CALLS=yes` an update starts the relay anew: the calls that are on break, and the app calls again.

**Back to a version before the calls (v0.11.1 or older):** first `CALLS=` in `site.conf` and `sudo artichat-setup`. The old version knows nothing of the relay, and would leave it running and its port open.

## When something is wrong
- `systemctl status artichat@home` (or `artichat@cards`), and `journalctl -u artichat@home`.
- Is it reachable? `curl -s --data-raw '@A' https://NAME/v2/info | cat -v` answers with its address. (@A is an empty Binson object. With `CERT=self`, add `-k`.)
- One home server is off: the chat goes on with the other, and the first catches up by itself.
- **A home server is lost:** set up a new one with the same name, and point the name to it. Leave it empty: people's apps register there by themselves, and bring back from the other server what they need. Ask everybody to open the app once.
- **Both home servers are lost:** that is the day for a copy. Set up a new one, and `sudo artichat-data in home FILE` before the name points there. The copy knows nothing of what came after it: a device that was blocked since then is let in again until its owner has opened the app, and people who joined since are not in it. So ask everybody to open the app at once.
- **The machine with the page and the directory is lost:** set up a new one, and `sudo artichat-data in cards FILE`. A copy that is older than a few days can give out the old key of somebody who has begun again since; if in doubt, begin without. Without a copy each person confirms their address once more, by a code. No messages are lost.

Each month it is worth a few minutes to look at `systemctl --failed` and `df -h /` on each machine, to fetch a copy, and to join with a test address: that is the only thing that shows that the mail with the codes still goes. Nothing here sends a message when something is wrong; something outside that sends the line above would.

## To move a home server
The name must stay, for it is written into everybody's devices. The other home server carries the chat meanwhile. (The directory moves in the same way, with `cards` for `home`; meanwhile nobody can be found by their address.)

1. The day before: give the name a short life in the DNS (300 seconds).
2. New machine: set it up with the same `site.conf`, but with `CERT=self`.
3. Old machine: `sudo artichat-data out home move.db`. It stops the program for good, and copies all the data, the messages too. Take the file to the new machine: `scp you@OLD:move.db .` and `scp move.db you@NEW:` (it belongs to the one who ran `sudo`).
4. New machine: `sudo artichat-data in home move.db`. It looks at the file first, starts the program with it, and says how many identities are there: the same number as on the old one. Both also print a line `sha256`: it must be the same one. Was it cut off, by lost power for instance? Then the program stays stopped, and the same command once more puts all right.
5. Point the name in the DNS to the new machine. When it has taken effect, empty `CERT=` in `site.conf` on the new one, and `sudo artichat-setup`: now it gets its real certificate. If the old machine also hands out the page, write `PAGE_NAME` on the new one too; there is nothing to copy.
6. When all is well: delete `move.db` in all places, the folder `/var/lib/artichat-home/before-…` on the new machine if there is one, and the old machine. The messages are in all of them. If the old machine lives on with other tasks: take `HOME_NAME` out of its `site.conf`, `sudo artichat-setup`, and `sudo artichat-remove home`. If it was a home server and nothing else, there is no name left to set up: `sudo artichat-remove all` instead. (To delete `/var/lib/artichat-home` by hand is not enough: it is only a link, and the messages lie elsewhere.)

A way back: until step 4 is done, the last line of `out` says how. After that, move it back in the same way, with `out` on the new machine.

## To move the page to another name
The browser ties a person's keys to the name that the page came from. So everybody adds their devices once more at the new one, with 8 digits from the old page, or with the paper line. Let both hand out the page for some weeks. Then take `PAGE_NAME` out at the old one, and write `PAGE_MOVED_TO=https://NEW` there: whoever comes to the old address is told where it is now.

## To take it away
**First the people.** Nothing is lost for them as long as one of their two home servers is there, but a home server that is gone for good must be changed for another in each person's app, under Me, Advanced, Home servers. Leave the old one on for some weeks meanwhile, and write the new one in `HOMES` for those who come later. If the whole chat is to end, tell them to save what they want to keep.

**Then the machine.** `sudo artichat-remove all` stops the program and takes away all its data, the copies, the settings and the page. It says what goes, and asks first. nginx, Node, the firewall and the updates of the night stay. Is the machine there only for this? Then give it back to the provider instead. Take the names out of the DNS, and end the mailbox for the codes.

Copies that you have fetched yourself lie where you put them. They have no messages in them, but the names of everybody.

## What to trust
- The home servers see who writes to which box and when, and how much. They cannot read or change messages.
- **Whoever hands out the page can change it, and a changed page can read everything.** So run your own. Whoever builds the same version with the same `HOMES` and `CARDS` gets the same page to the letter: `setup.sh` prints its checksum, also on a home server that does not hand it out. If the machine with the page shows another, its page has been changed.
- What is not solved yet: [docs/protocol.md](../docs/protocol.md), sections 14 and 15.

## Is it the right page?
The same source gives the same page, byte for byte. So anybody can build it, and compare it with the one that is handed out:

    npm ci
    node build.mjs https://one.example.org,https://two.example.org https://cards.example.org      # says its sha256
    curl -s https://chat.example.org/chat.html | sha256sum
    curl -s https://chat.example.org/sw.js | sha256sum; sed 's/__NAME__/Arti Berg Chat/; s/__SHORT__/Chat/' src/sw.js | sha256sum

Take the source of the release that the server runs, and `HOMES` in the same order. Their names are in the page, so the checksum is another than that of a page made for other servers. And a server could give you the right page, and somebody else a wrong one.

## If you change the program
The licence (AGPL-3.0, section 13) says that whoever uses your changed version over the network must be offered its source. Write where it is in `SOURCE` in `src/brand/name.mjs`: the page shows it. And give it a name and a picture of its own: [NOTICE](../NOTICE).
