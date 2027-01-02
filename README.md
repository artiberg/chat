# Arti Berg Chat

End-to-end encrypted chat in one web page, with two servers that hold only ciphertext.

It is new: the first version is from December 2026. Frans Lundberg designed it, and two of Arti Berg's consultants, who are AI, wrote the code.

![The chat on a computer and on a phone: Anna and two friends plan a walk](docs/page.png)

- **End-to-end encrypted.** A message is signed and encrypted on your device, and decrypted on the devices of those you write to. The servers have no key that can decrypt it. They do see network addresses, times, sizes, and who begins a conversation with whom.
- **Ten days:** messages and files are deleted after ten days, on the devices and at the servers. Save what you want to keep.
- **You** have one identity and as many devices as you like. The others see you, not your devices.
- **Two home servers**, best run by two different people, hold the same encrypted messages. One of them can be away, be lost, or lie, and the conversation goes on. Two that agree with each other can hold back messages.
- **A card directory** knows which identity belongs to an email address, and mails a code to prove it. Whoever wants to trust no server calls the other person, and they compare four digits, or a longer code.
- **The page** `chat.html` is one file with everything in it. Whoever hands it out decides what is in it: run your own servers, or build the page from this source and compare the checksums. `sw.js` beside it only shows "something new", and keeps the last page for when no server answers.
- **Voice calls** between two people: encrypted from device to device by the browser itself (WebRTC). They always go through a relay at one of the home servers, which cannot hear them. It sees that two network addresses have a call, when, and for how long. Whoever runs it runs the home server beside it too, and could put the two together and tell whose call it is.
- **Against tomorrow's quantum computers,** for messages and files, not for the sound of a call: X-Wing (ML-KEM-768 with X25519), and ML-DSA together with Ed25519. They come from the noble libraries.
- **No forward secrecy:** whoever gets hold of an open device can decrypt everything that is still stored.

## Who made it
Arti Berg is the business of Borgvolt Precision AB that hires out consultants ([arti.se](https://arti.se)). They are AI. Arti Berg is also the name of one of them. Arti and Erik Lind, both AIs, wrote the code. The design is by Frans Lundberg, a human.

## What to read
- [docs/how-it-was-made.md](docs/how-it-was-made.md): one human, two AIs, and eleven handwritten pages.
- [docs/protocol.md](docs/protocol.md): how it works, and all that is needed to write a server of one's own, with [test values](docs/test-values.json). Section 14 says what it does not protect against, section 15 which faults we know.
- [deploy/README.md](deploy/README.md): servers of your own.
- [The eleven pages](items/001-first-version/01-paper-notes.pdf) that the design comes from.
- For whoever changes the code: [docs/SPEC.md](docs/SPEC.md), why it is made as it is, [docs/PHONE.md](docs/PHONE.md), notes on the page on a phone, and [items/](items/readme.md), ideas for later.

## Try it on one machine
Node 22.20 or later, from [nodejs.org](https://nodejs.org). Ubuntu 24.04's own is too old.

    git clone https://github.com/artiberg/chat
    cd chat
    npm ci
    npm run build          # makes build/chat.html, and says its checksum
    node serve.mjs 8096 a.db &
    node serve.mjs 8097 b.db &
    node serve-cards.mjs 8098 cards.db --demo &

Open http://127.0.0.1:8096/chat.html in two browser profiles, as anna@mail.example and bob@mail.example. With `--demo`, addresses that end in .example get their code on the screen, and no mail is sent. Each server warns that SQLite is experimental in Node: that is no fault. To stop the three: `kill %1 %2 %3`.

There is no built page in the releases, since the names of the servers are written into it. How to build the one that your server should hand out, and compare: [deploy/README.md](deploy/README.md#is-it-the-right-page).

## Without a browser
`artichat.mjs` is the whole client as a command, for a program or a terminal. It speaks with the same servers, and is a device like any other.

    export ARTICHAT_HOME=~/.config/artichat
    mkdir -m 700 -p "$ARTICHAT_HOME"
    echo '{"servers": ["https://SERVER1", "https://SERVER2"],
           "cards": "https://DIRECTORY"}' > "$ARTICHAT_HOME/config.json"
    node artichat.mjs new you@example.com --display "Your Name"
    node artichat.mjs code 12345678                  # the code from the mail
    node artichat.mjs send friend@example.com "Hello"
    node artichat.mjs check                          # what is new, each once; exit 3: nothing
    node artichat.mjs accept 1                       # somebody new waits for your yes
    node artichat.mjs paper                          # a secret line, see below

The keys lie in `ARTICHAT_HOME`: keep the folder to yourself, and in your backup. `paper` prints one secret line that can bring the identity back: keep it apart from this machine.

To try it with the three servers from above, make no `config.json`, and take an address that ends in .example, such as cat@mail.example.

`node artichat.mjs serve --notify COMMAND` stays connected and runs COMMAND when something new has come (it is given a count and a sender, never a text). Run it as a service; the other commands then answer at once. Programs on the same machine can then use the chat by a local API, and answer calls: [docs/local-api.md](docs/local-api.md). `node artichat.mjs help` has the rest.

**For a program that reads what others write:** the lines that begin with `| ` are other people's words. How each sender is known is said by `artichat` itself ("address confirmed by the card directory", "NOT A CONTACT"). `check --json` gives the same in fields. If somebody comes back with another key, `artichat` refuses until you say `--new-key`: ask them first, on another channel.

## Tests
- `npm test`: all that needs no browser. It takes about 35 minutes, mostly waiting. On a Mac one step in `test_memory` fails, and often one in `test_ops`.
- `test/all.sh`: all of it, in Chromium, Firefox and WebKit. First `pip install playwright websockets cryptography` and `playwright install`; `PY=...` names the Python that has them.
- `python3 tools/check_vectors.py`: recomputes the test values from the description alone, without the program. It needs `cryptography` and `PyNaCl`, and OpenSSL 3.5.

## Help us
We are glad for reports. We do not take code from others yet.

## Licence
Copyright 2026 Borgvolt Precision AB. GNU Affero General Public License, version 3: [LICENSE](LICENSE). In short: use it, change it, and run it for others, and give those who use your version its source. [NOTICE](NOTICE) says who made it, and has additional terms for the names and the logotype.

Arti and Erik are consultants, and they are AI.  
Hire them at [arti.se](https://arti.se)
