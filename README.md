# Bolo Guide (बोलो गाइड)

**A voice-first phone helper for India's elders.** The user says what they want in their own words, for example *"Screen ki brightness kam karo"* (reduce the screen brightness). Bolo Guide circles the exact button to tap and talks them through it in Hindi, one step at a time. If they would rather not tap at all, they say *"Aap kar do"* (you do it) and the guide finishes the task for them.

Theme: **Everyday access for all.**

## Run it

```bash
docker compose up
```

Open **http://localhost:8080** in Chrome or Edge, tap the mic and allow the microphone.

- No API keys, no `.env` file and no sign-up are needed. Speech recognition and speech output use the browser's built-in Web Speech API.
- If port 8080 is busy: `PORT=8090 docker compose up`.

This starts the guide on a built-in **practice phone**. To point it at a **real Android phone or emulator** instead, see [Real phone mode](#real-phone-mode-optional).

## Try the core flow

1. Tap **🎤 दबाकर बोलिए** (tap to speak) and allow the microphone.
2. Say **"ब्राइटनेस कम करो"** (*brightness kam karo*).
3. The guide answers in Hindi, dims everything except the Settings icon and puts a glowing ring on it. Tap it.
4. Follow the ring: Settings, then Display, then slide the brightness bar left.
5. The guide confirms **"हो गया!"** (done) and the screen really is dimmer.

Things to say at any point during a walkthrough:

| Say | Meaning | What happens |
| --- | --- | --- |
| दोबारा बताओ (*dobara batao*) | Tell me again | Repeats the current step |
| रुको (*ruko*) | Wait | Pauses and stops reminding |
| आगे (*aage*) | Continue | Resumes |
| आप कर दो (*aap kar do*) | You do it | The guide performs the remaining steps itself |
| रहने दो (*rehne do*) | Leave it | Cancels |

Other tasks it understands, in Hindi, Hinglish or English: **"अक्षर बड़े करो"** (make the text bigger), **"वाई-फाई चालू करो"** (turn on Wi-Fi), **"आवाज़ बढ़ाओ"** (raise the volume), each in both directions. After a font task, **"और बड़ा करो"** (even bigger) works without naming the topic again.

No microphone, or not on Chrome? The orange chips under the mic send the same sentences through the same code path. The 🌐 button switches the guide between Hindi and English.

## Real phone mode (optional)

The same guide can drive a real Android emulator or a USB-connected phone. The page mirrors the device's screen, reads the live screen contents to find the actual button (for example the real "Display & touch" row in Android's Settings app), draws the ring over it, and sends your taps and swipes to the device. A step counts as done only when the phone's own setting has changed.

1. Start an Android emulator from Android Studio, or plug in a phone with USB debugging on. `adb devices` should list it.
2. Start the app with real phone mode on:

   ```bash
   REAL_PHONE=1 docker compose up
   ```

3. Open http://localhost:8080. The page shows the live device, and a button switches back to the practice phone.

Notes:

- The container talks to the `adb` server on your machine (`ADB_HOST`, default `host.docker.internal`). On Linux, start that server so the container can reach it: `adb -a nodaemon server start`.
- Without Docker: `REAL_PHONE=1 node server.mjs` (needs Node 20+ and `adb` on your PATH). On macOS with Colima this is the steadier route: from inside the container every adb call crosses the VM's network, and under load a call can stall for several seconds. The guide retries a hands-free step that times out, but a direct server avoids the stall.
- Tested on the Android 17 emulator (Pixel image, English). Steps are found by their on-screen labels, so phones from other brands that name these rows differently will not match yet.
- Keep it on your own machine. While real phone mode is on, anyone who can open the page can tap on the connected device. The bridge only accepts taps, swipes and a fixed set of read-only queries, never arbitrary commands.
- Screenshots do not capture the backlight, so the mirror dims itself to match the device's real brightness setting.

## What is real and what is simulated

- **Real in both modes:** speech in, intent understanding, the step-by-step guide engine, the highlight, spoken Hindi instructions, the voice commands, the correction when the user taps the wrong thing, the reminder when they go quiet, and the hands-free mode.
- **Practice phone (default):** a small English-language Android-style settings app drawn in the page. It needs nothing installed, so it is what `docker compose up` shows.
- **Real phone mode:** an actual Android device and its actual Settings app, reached through `adb`.

In production the same guide engine runs inside an Android app. It uses the AccessibilityService API to read the screen and draw the ring on the phone itself, which is the same information real phone mode reads through `adb` today.

## How it works

```
speech  ->  text            ->  intent           ->  walkthrough     ->  find the button        ->  ring + speech
(mic)       Web Speech API      intent.js            list of steps       practice phone: page       speechSynthesis
            hi-IN / en-IN       keyword matcher      in index.html       real phone: live screen    hi-IN / en-IN
                                                                         read through adb
```

- `intent.js`: turns a sentence into `{ topic, dir }` or `{ command }`. It matches Hindi (Devanagari), Hinglish (Latin script) and English keywords and normalises Devanagari nukta dots, so "आवाज़" and "आवाज" both match.
- `index.html`: the guide engine, the voice input and output, the practice phone, and the real phone mirror. A walkthrough is a list of steps; each step is one thing to highlight, one sentence to speak and an optional "did it work" check. Two small drivers know how to find and press that thing, one per kind of phone.
- `server.mjs`: serves the page and, in real phone mode, bridges it to `adb`. Node standard library only, no packages to install.
- `Dockerfile`, `docker-compose.yml`: one small container.
- `test.mjs`: intent tests. Run `node test.mjs`.

## Environment variables

See `.env.example`. All are optional and none is a secret.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Port on your machine that serves the app |
| `REAL_PHONE` | empty | Set to `1` to guide a real Android device through adb |
| `ADB_HOST` | `host.docker.internal` | Where the adb server runs, as seen from the container |
| `ADB_PORT` | `5037` | Port of that adb server |
| `ANDROID_SERIAL` | empty | Which device to use when several are connected |

## Third-party dependencies

| Dependency | Used for | Cost | Risk |
| --- | --- | --- | --- |
| Web Speech API, `SpeechRecognition` (Chrome, Edge) | Speech to text | Free, no key | Chrome and Edge only. Audio is processed by the browser vendor's servers, so it needs internet. No uptime or quota guarantee. |
| Web Speech API, `speechSynthesis` | Hindi and English speech output | Free, no key | Hindi voice quality and availability vary by device. If a device has no Hindi voice the guide speaks the English line, and captions always show the Hindi text. |
| Android Debug Bridge (`adb`) | Real phone mode only | Free | A developer tool that needs USB debugging, so it suits a prototype and not end users. Production uses AccessibilityService instead. |
| Node.js (Docker image) | Serving the page and the adb bridge | Free, open source | None of note |

The pitch deck covers the production choices (Bhashini, a paid speech API as fallback, self-hosted open models, Android AccessibilityService) with their costs and risks.

## How the demo video was made

The demo video is one recorded take of the real app with a narrator over it, made with the scripts in `video/`:

- `video/record.mjs` opens the app in Chrome and records the screen. A person speaks the Hindi commands into the laptop microphone when cued, and Chrome's speech recognition hears them live. The script moves a visible cursor and taps only where the guide's ring points. Every event (what was heard, what the guide said, each tap) is logged with a timestamp.
- `video/build.mjs` lines the recording up with that log. A browser's speech output cannot be captured, so the guide's voice is re-rendered from the log with the same system voice the app used, sentence by sentence at the logged times. The microphone track carries the speaker's voice.
- `video/narration.json` is the narrator's script. Each line is anchored to a moment in the take so that it never talks over a spoken command. The narrator is a synthetic voice: one audio file per line, generated with a text-to-speech service, goes in `video/edit/public/narration/`, and `video/narration.mjs` works out the timings.
- `video/edit/` is a Remotion project that adds the opening story, the captions, the scene labels and the closing card. The guide's voice is lowered, not removed, while the narrator speaks. Scenes are not sped up or reordered.
- `video/verify.py` checks the result: it transcribes each line's own stretch of the final audio with Whisper and confirms the narrator's lines, the spoken commands and the guide's sentences are where the logs say they should be.

## Limits of this prototype

- Four tasks. Real phone mode is tuned to stock Android Settings in English.
- The real phone is mirrored from screenshots at about two frames a second, which is enough to follow a ring but not smooth.
- Voice input needs Chrome or Edge with internet. Other browsers fall back to the chips.
- Intent understanding is keyword matching. It handles the four tasks well. Anything else, such as Bluetooth, gets a spoken "I cannot do that yet" with the list of what it can do.
- Hindi and English only.
- With the mic on, the guide stops listening while it speaks, so you cannot interrupt it mid-sentence.

## Roadmap

1. Android app with an AccessibilityService overlay on the phone itself, replacing the adb bridge.
2. The 25 most-asked tasks, including WhatsApp and UPI basics, with label tables for the most common phone brands.
3. More Indian languages through Bhashini, with a paid provider as fallback.
4. An LLM for requests the keyword matcher does not recognise.
