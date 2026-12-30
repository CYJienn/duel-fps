# Playing a three.js browser FPS on phones and tablets

Checked 29 December 2026. Labels on each fact:
- **[read]**: the page, data file or source code was opened.
- **[seen]**: only a search result summary was seen. Open it before relying on it.
- **[measured]**: tested or calculated here, on this Windows computer with desktop Chrome 159 or from the game's own files. Nothing was tested on a real phone.
- **[start]**: a starting value proposed here, not a sourced fact.

Browser support comes mostly from MDN's compatibility data 8.1.14, dated 17 December 2026 ("BCD" below).

## Short list for the report writer

1. **iPhone Safari still has no fullscreen for a canvas, no orientation lock, no pointer lock and no vibration.** Only a Home Screen web app removes the browser bars.
2. **Two parts of today's graphics are likely to fail on phones** (found by comparing sources with the game's code, not reproduced):
   - `medium` quality uses n8ao at half resolution. n8ao 2.1 loses the WebGL context on A13/A14 devices. The game would pick `medium` on an iPhone or iPad.
   - The light probe grid in r187 needs linear filtering of 32-bit float textures, which only about 58% of iOS and 77% of Android reports have. Characters and the gun may lose their bounced light.
3. **Touch needs no change to the network protocol.** Movement is sent as forward/back/left/right/walk bits, so the stick becomes eight directions plus walk.
4. **A backgrounded phone page stops within seconds to one minute.** Reconnecting is a normal event, not an error case.
5. **Official mobile shooters separate touch players from others** (Call of Duty: Mobile by input). In a private room with friends, showing each player's input device is the simplest fair answer.

## Touch controls in tactical mobile shooters

### Takeaway
The common pattern is stable: a floating stick on the left half, free dragging on the right half to look, fire and aim near the right thumb, an optional second fire button on the left, and a full layout editor. Aiming on touch is offered as tap or hold, and very often the fire button aims by itself. Exact button sizes in the commercial games were not found in official text.

### Cited Findings

**Layout**
- Call of Duty: Mobile (official, 2019): the left control stick moves; "simply dragging a finger around the right side of your screen" looks around. A second, hip-fire button appears on the left in Advanced Mode. Tapping the score opens the scoreboard. Tapping the mini-map opens the whole map. Tapping a weapon icon switches weapon. Tap crouches, hold goes prone. Reload has its own button and also happens on an empty magazine. Pushing the stick forward sprints. [read] — [Activision](https://blog.activision.com/call-of-duty/2019-10/Getting-a-Grip-on-the-Call-of-Duty-Mobile-Controls)
- The same page: position, size and opacity of every element can be changed by drag and drop, including the stick on the right and fire on the left for left-handed players. [read] — [Activision](https://blog.activision.com/call-of-duty/2019-10/Getting-a-Grip-on-the-Call-of-Duty-Mobile-Controls)
- Warzone Mobile (official, 2024): eight layout presets, then size, visibility and position of every element, separate layouts for two modes, and a map that can change corner, shape and rotation. [read] — [Call of Duty blog](https://www.callofduty.com/blog/2024/03/call-of-duty-warzone-mobile-complete-control-plus-customization-controller-options)
- VALORANT Mobile (third-party guide): layout settings include a walk/run switch on the movement control, its size, and button transparency; "smart firing" can aim or crouch automatically while firing, set per weapon type. [read] — [Vortex Gaming](https://vortexgaming.io/en/postdetail/531736)
- Apple's guidelines: movement on the left, camera on the right, each with as large an input area as possible; show the thumbstick where the thumb lands, not at a fixed place; pan the camera by direct touch, not with a second thumbstick; put frequent buttons near the thumbs and menus at the top; hide controls that cannot be used now; combine actions in one control. [read] — [Apple HIG, Game controls](https://developer.apple.com/design/human-interface-guidelines/game-controls.md)
- Apple, WWDC 2026: a virtual right stick can cause over-rotation and feel sluggish. With relative touch the camera moves "exactly as far as their finger moves", with no drift. Sprint is chosen by how far the stick is pushed, because pressing and moving with two fingers is hard. [read] — [WWDC26 session 358](https://developer.apple.com/videos/play/wwdc2026/358/)
- Research summary in a 2017 paper: position control ("move as far as the finger") performed significantly better than velocity control in an earlier study by Teather and MacKenzie, for both tilt and touch. [read] — [Teather et al., Tilt-Touch synergy](https://www.csit.carleton.ca/~rteather/pdfs/ec2017.pdf)

**Aim: hold or tap**
- Warzone Mobile: aiming can be set to toggling or holding; quick aim-and-fire can be tied to a finger touch; each weapon type can default to hip fire or aimed fire. [read] — [Call of Duty blog](https://www.callofduty.com/blog/2024/03/call-of-duty-warzone-mobile-complete-control-plus-customization-controller-options)
- Call of Duty: Mobile, Advanced Mode: the main fire button aims first, then fires, where the weapon allows it. A separate aim button also exists. [read] — [Activision](https://blog.activision.com/call-of-duty/2019-10/Getting-a-Grip-on-the-Call-of-Duty-Mobile-Controls)
- Call of Duty: Mobile offers tap and hold, tap, hybrid and double tap for aiming, used by Xbox as an accessibility example. [read by an earlier researcher in this project, not reopened] — [Xbox guideline 107](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-107-input)

**Sensitivity and acceleration**
- VALORANT Mobile guide: separate sensitivity for the camera and for each scope; a fixed-speed mode and an acceleration mode exist, and the guide recommends fixed speed because acceleration changes with finger speed. [read] — [Vortex Gaming](https://vortexgaming.io/en/postdetail/531736)
- Standoff 2 has sensitivity, scope sensitivity, acceleration and aim smoothing. One guide uses 2.30, 1.80, 0.05 and 0. The units are not explained. [read, third party] — [BlueStacks](https://www.bluestacks.com/blog/game-guides/standoff-2/so2-season-11-best-settings-en.html)
- Warzone Mobile has separate sliders for normal view and aiming, and a choice of when the aiming sensitivity starts: instant, gradual or after zoom. [read] — [Call of Duty blog](https://www.callofduty.com/blog/2024/03/call-of-duty-warzone-mobile-complete-control-plus-customization-controller-options)

**Gyroscope**
- Warzone Mobile: off by default; can be limited to aiming; each axis can be reversed; own sensitivity per axis and per zoom. The company calls it sensitive and slow to learn. [read] — [Call of Duty blog](https://www.callofduty.com/blog/2024/03/call-of-duty-warzone-mobile-complete-control-plus-customization-controller-options)
- PUBG Mobile: off, only with the scope, or always. The writer advises starting with scope only. [read] — [Android Central](https://www.androidcentral.com/how-use-gyroscope-controls-aiming-pubg-mobile)
- On phones, touch gave the best results in one study; using tilt to turn the view changed and sometimes harmed navigation. [read] — [Teather et al. 2017](https://www.csit.carleton.ca/~rteather/pdfs/ec2017.pdf)
- With 11 participants and an Xbox controller, gyroscope aiming was less accurate and slower than a normal stick, and the mouse was the most accurate. Small study, not phones. [read, abstract] — [arXiv 2411.15538](https://arxiv.org/abs/2411.15538)

**Aim assist and fairness**
- Call of Duty: Mobile matches controller players only with controller players, and touch players only with touch players. One controller user moves the whole party. [read] — [Activision](https://blog.activision.com/call-of-duty/2019-11/Announcing-Controller-Support-for-Call-of-Duty-Mobile)
- PUBG Mobile moved emulator (mouse and keyboard) players into their own pool in 2018. [seen] — [HyperX blog](https://blog.hyperx.com/article/3999/emulator-players-on-pubg-mobile-are-now-in-their-own-matchmaking-pool). Reports at the time said such players had a big advantage over touch. [read] — [TechRadar](https://www.techradar.com/news/mouse-and-keyboard-players-using-emulation-to-dominate-pubg-mobile)
- Aim assist can be switched off in Warzone Mobile. [read] — [Call of Duty blog](https://www.callofduty.com/blog/2024/03/call-of-duty-warzone-mobile-complete-control-plus-customization-controller-options)
- Apex Legends Mobile's design director said its assist was stronger than on PC, and that time to kill was slightly raised to balance it. [seen] — [Dot Esports](https://dotesports.com/news/does-apex-legends-mobile-have-aim-assist)

**Sizes**
- Apple: at least 44 × 44 pt for frequent game controls, 28 × 28 pt for less important ones such as menus. [read] — [Apple HIG, Game controls](https://developer.apple.com/design/human-interface-guidelines/game-controls.md)
- Google: at least 48 × 48 dp, about 9 mm, with 8 dp between targets. [read] — [Android Accessibility Help](https://support.google.com/accessibility/android/answer/7101858)
- Thumb study: 9.2 mm for single taps and 9.6 mm for repeated taps are large enough. One-handed use, 2006. [read, abstract] — [Microsoft Research](https://www.microsoft.com/en-us/research/?p=155150)
- Playwright's device list gives the usable page size in landscape: iPhone 17 756 × 352, iPhone SE (3rd generation) 667 × 375, Pixel 10 756 × 308, iPad gen 11 944 × 656 CSS px. [read in the installed package, 1.66.1] — [Playwright emulation](https://playwright.dev/docs/emulation)

### Inferences

**What fits this game**
- Movement is a bit mask (`forward`, `back`, `left`, `right`, `walk`, ...) in `src/shared/movement.ts` and `protocol.ts` [measured: read in the code]. So the stick should be rounded to eight directions and should set the walk bit for a small push. The server then treats touch and keyboard the same, with the same speeds. The view angle stays continuous.
- Look should be direct dragging without acceleration or smoothing. The project already does this for the mouse, and rule 4 in `CLAUDE.md` forbids effects that move bullets.
- Millimetres to CSS px [measured, from 460 ppi at 3x and 160 dp per inch]: 9.2 mm is about 56 px on an iPhone and 58 px on an Android phone. So 44 px is only about 7.3 mm on an iPhone. Use 56 px or more for combat buttons. (Google's "about 9 mm" for 48 dp does not match the nominal 160 dp per inch, which gives 7.6 mm.)

**Proposed default layout [start]** for a 756 × 352 page. Distances are from the safe-area edge to the button's centre. Gaps between neighbours are 11 px or more, and the 8 dp rule holds.

| Control | Diameter | From right | From bottom |
|---|---|---|---|
| Fire | 72 | 120 | 110 |
| Aim | 60 | 50 | 175 |
| Jump | 56 | 46 | 100 |
| Crouch | 56 | 50 | 32 |
| Reload | 48 | 200 | 40 |
| Plant / defuse / pick up, shown only when possible | 64 | 215 | 125 |

| Control | Size | Place |
|---|---|---|
| Stick | 120 base, 50 knob | Appears under the thumb, anywhere in the left half below the top bar |
| Left fire (optional) | 60 | 60 from left, 215 from bottom |
| Weapon slots | 3 × (64 × 44) | Bottom centre |
| Mini-map | 96 × 96 | Top right, tap to expand |
| Score, tap for scoreboard | at least 44 high | Top centre |
| Menu, settings | 44 | Top left |

On pages narrower than about 670 px (iPhone SE) the three weapon slots come closer than 8 px to the reload button. Use two slots there (current and next).

- Stick [start]: dead zone 8 px; up to 55% of the radius is silent walk; beyond that is normal running. In CS-style rules running makes noise, so walking must be easy to hold. Add an optional walk lock button.
- A press that starts on fire, aim or jump must also turn the view when the finger moves. Otherwise the player cannot track a target while shooting. Keep each finger bound to its job from press to release.
- Look sensitivity [calculated]: with the game's 73.7° vertical view and a 402 px high screen, "the world follows the finger" at the centre is 0.21° per CSS px. A 180° turn would then need about 840 px, almost the full screen. Start at 0.40° per px (about 450 px, 75 mm for 180°), slider 0.1 to 1.0, and divide by the weapon zoom (1.7 or 1.3) as the mouse code does. Base it on CSS px, so it stays the same when the picture resolution changes.

**Aim setting**
- With two thumbs, holding the aim button with the right thumb leaves no thumb for the fire button. Holding works only with a left fire button, a third finger, or a fire button that aims by itself.
- Proposal [start]: a touch-only setting *Aim button*: `Mixed` (default: short press under 0.3 s stays on until pressed again, longer press aims until release), `Hold`, `Tap`. Add *Fire button aims first*: on or off, default off. The user's rule "right mouse button held = scope, released = no scope" stays unchanged for the mouse.
- *User decision needed:* the user asked for hold only. For touch, hold only would be hard to use, so ask before choosing the default.

**Plant and defuse**: a press-and-hold context button that appears only inside a zone or at the bomb. Allow a drag on the right half while holding, and offer "tap to start, move to cancel" as an accessible choice.

**Aim assist**
- The server must stay in charge. Two kinds that keep rule 1 and rule 4: (a) lower look sensitivity while the crosshair is on or near a visible enemy, done on the client because it only changes how the finger moves the view; (b) no assist in bullet direction. Avoid automatic rotation and automatic fire at first.
- Start value [start]: 40% slower look within 1.5° of a visible enemy's body, only for touch input, no effect through walls or smoke, switchable by the room owner for the whole match.
- The client already knows enemy positions, so slowdown gives no new information. It does reveal a hidden enemy if visibility is not checked first.
- Fairness proposal: show a small phone or mouse icon beside each name, and let the room owner choose "aim assist for touch: on / off". Separate pools make no sense for private rooms.

**Gyroscope**: leave out of the first version. If added: off by default, scope only, HTTPS and a permission tap needed (see next section).

### Gaps
- No official VALORANT Mobile, PUBG Mobile or Standoff 2 text on button sizes, default sensitivity in degrees, or aim assist strength was found. Chinese guide sites refused the request.
- No official explanation of how strong slowdown, rotation or bullet assist is in any mobile shooter was found.
- Whether Standoff 2 has a gyroscope option is unclear. App Store reviewers asked for one [seen].
- Two details came only from search summaries whose source page could not be identified: a 0.3 s limit between tap and hold in PUBG Mobile's "mixed" lean mode, and a dead zone around Call of Duty: Mobile's aim button that stopped the player's movement. Do not cite them.
- A 2022 thesis on touch aiming in shooters (İzmir University of Economics) could not be downloaded.

## Browser limits in 2026

### Takeaway
Android Chrome allows fullscreen plus a landscape lock after one tap. iPhone Safari allows neither, so the page must work inside the browser bars and show its own "turn your phone" message. Page gestures can be blocked almost completely with CSS plus a few listeners, with one open iOS zoom bug.

### Cited Findings

**Support table** — all [read], from [MDN compatibility data 8.1.14](https://unpkg.com/@mdn/browser-compat-data@8.1.14/data.json)

| Feature | Android Chrome | iOS Safari |
|---|---|---|
| Pointer lock | Yes, from 144 (for an attached mouse) | No |
| `requestFullscreen()` | Yes | iPad only, not iPhone |
| `screen.orientation.lock()` | Yes, from 38 | No |
| Manifest `orientation` | Yes | No |
| Manifest `display: standalone` | Yes | Yes |
| Manifest `display: fullscreen` | Yes | No |
| Install prompt event | Yes | No |
| `touch-action: none` | Yes | Yes, from 13 |
| `-webkit-touch-callout` | No | Yes |
| `user-select` | Yes | `-webkit-` prefix; without prefix from 27.3 |
| `contextmenu` event | Yes | No |
| `setPointerCapture()` | Yes | Yes, from 13 |
| `getCoalescedEvents()` | Yes, from 58 | Yes, from 18.2 |
| `pointerrawupdate` | Yes, from 77 | No |
| Screen Wake Lock | Yes, from 84 | 16.4; in Home Screen apps from 18.4 |
| `navigator.vibrate()` | Yes, after a tap | No |
| `navigator.audioSession` | No | Yes, from 16.4 |
| Motion sensor permission call | From 152 | From 14.5 |
| `navigator.deviceMemory` | Yes (1, 2, 4 or 8) | No |
| GPU timer query for WebGL 2 | No | No |
| Compute Pressure | No | No |
| WebTransport | Yes, from 97 | Yes, from 26.4 |

- Conflict: caniuse showed pointer lock as "not supported" for Chrome for Android 152 [seen] — [caniuse](https://caniuse.com/pointerlock). The Chrome 144 release notes list "Pointer lock on Android" as shipped [read] — [Chrome 144](https://developer.chrome.com/release-notes/144). The release notes are the better source.

**Fullscreen**
- The WebKit request "Add Fullscreen API to iOS" is still open; its latest activity was in October 2026. [read] — [WebKit 206854](https://bugs.webkit.org/show_bug.cgi?id=206854)
- A March 2026 report says only video elements can go fullscreen on iPhones, which limits games; it was closed as a duplicate. [read] — [WebKit 310661](https://bugs.webkit.org/show_bug.cgi?id=310661)
- Release notes for Safari 26.0 to 27.4 (27.4 was a beta of 15 December 2026) contain no line that adds element fullscreen or orientation lock for iPhone. [read: searched by keyword] — [Safari 27](https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes), [Safari 27.3](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes)
- On iPad, fullscreen shows an overlay button that cannot be removed, and swiping down leaves fullscreen, "making it unsuitable for some use cases like games". [read] — [MDN data](https://unpkg.com/@mdn/browser-compat-data@8.1.14/data.json)
- `requestFullscreen()` needs a user gesture. `navigationUI: "hide"` asks for the whole screen. [read] — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestFullscreen)
- From Safari 27.3 the call also uses up the gesture, so do not start several gesture-only actions from the same tap after it. [read] — [Safari 27.3](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes)

**Orientation**
- `lock()` can fail with `NotSupportedError`, `SecurityError` or `AbortError`, so its promise must be caught. [read] — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/ScreenOrientation/lock)

**Home Screen web app**
- From iOS 26, every site added to the Home Screen opens as a web app by default, with or without a manifest. [read] — [WebKit, Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)

**Zoom, scroll, selection, menus**
- Safari has ignored `user-scalable=no` since iOS 10. WebKit closed the request to change this on 27 December 2026: "We don't plan to change this behavior." [read] — [WebKit 185794](https://bugs.webkit.org/show_bug.cgi?id=185794)
- Open bug: `touch-action: none` does not stop double-tap zoom on absolutely positioned elements. Confirmed on iOS 13.5 and 14; still marked NEW, last touched January 2026. [read] — [WebKit 218015](https://bugs.webkit.org/show_bug.cgi?id=218015)
- Fixed in 26.5: `preventDefault()` on `pointerdown` did not stop scrolling when only passive touch listeners existed. [read] — [Safari 26.5](https://developer.apple.com/documentation/safari-release-notes/safari-26_5-release-notes)
- Fixed in 27: touch event properties were sometimes swapped with neighbouring values. [read] — [Safari 27](https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes)

**Edge swipe back**
- From iOS 13.4, `preventDefault()` in `touchstart` near the screen edge stops the back swipe. [read] — [PQINA](https://pqina.nl/blog/blocking-navigation-gestures-on-ios-13-4). Forum posts say it is not fully reliable, and no official switch exists for Home Screen apps. [seen] — [W3C list](https://lists.w3.org/Archives/Public/public-webapps-github/2025May/0270.html)

**Notch and safe areas**
- `viewport-fit=cover` plus `env(safe-area-inset-left/right/top/bottom)` is the method on iOS. [read] — [WebKit](https://webkit.org/blog/7929/designing-websites-for-iphone-x/)
- Android Chrome uses the same key for edge-to-edge pages, and adds `safe-area-max-inset-bottom`. [read] — [Chrome](https://developer.chrome.com/docs/css-ui/edge-to-edge)

**Sound**
- Web Audio is muted by the iPhone's silent switch by default. Setting `navigator.audioSession.type = "playback"` avoids that; a WebKit engineer gives iOS 17 as the starting version. [read] — [WebKit 237322](https://bugs.webkit.org/show_bug.cgi?id=237322)
- `playback` pauses other sound on the phone, such as music. `ambient` mixes with it. [read] — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/AudioSession/type)
- Web Audio started outside a user action follows the autoplay rules. [read] — [MDN autoplay guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay)

**Motion sensors**
- `DeviceMotionEvent.requestPermission()` must be called from a tap and returns "granted" or "denied". [read] — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static)

**Background and network**
- Android Chrome announced a change of the background freeze from 5 minutes to 1 minute. The notice adds that Android 15 cuts background network after 1 minute anyway. The notice's release version was not visible. [read] — [blink-dev notice](https://groups.google.com/a/chromium.org/g/blink-dev/c/NXZ_aTNzR2w)
- In the frozen state timers and fetch callbacks do not run. [read] — [Chrome page lifecycle](https://developer.chrome.com/docs/web-platform/page-lifecycle-api)
- iOS: after about 10 seconds or more in the background, a report describes the socket closing with code 1006 on return. New sockets then hung in "connecting", but only with plain `ws://` to a local IP address. Using a host name avoided it. [read] — [WebKit 308073](https://bugs.webkit.org/show_bug.cgi?id=308073)

**WebGL context loss**
- MDN: handle `webglcontextlost`, which can happen when the GPU runs out of memory, and offer lower quality settings. [read] — [MDN WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)
- iOS often gives no such event: pages with many textures are ended by memory pressure and reloaded in a loop until "A problem repeatedly occurred". [read] — [WebKit 300782](https://bugs.webkit.org/show_bug.cgi?id=300782)
- three.js r187 listens for loss and restore itself; the game has no handler of its own. [measured: read in `node_modules/three` and `src`]

**Frame rate**
- Safari still renders pages near 60 FPS by default, also on 120 Hz iPhones; the 120 Hz option is a hidden Safari setting. [read] — [WebKit 173434](https://bugs.webkit.org/show_bug.cgi?id=173434), [Rida F'kih, November 2026](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit)
- Low Power Mode limits `requestAnimationFrame` to 30 FPS on iOS. Shipped in 2017. A November 2026 blog still says Low Power Mode throttles further, without a number. [read] — [WebKit 168837](https://bugs.webkit.org/show_bug.cgi?id=168837)

### Inferences

**Page setup**

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="manifest" href="/manifest.webmanifest">
```
```css
html, body { position: fixed; inset: 0; overflow: hidden; overscroll-behavior: none; }
#view, #touch { touch-action: none; -webkit-user-select: none; user-select: none;
  -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
```
- Add non-passive `touchstart` and `touchmove` listeners on the game area that call `preventDefault()`. They cover the back swipe and the double-tap zoom bug. Do not add them to menus, which must scroll and stay zoomable.
- The game now has no `viewport-fit`, manifest, `touch-action` or safe-area rule [measured: read in `index.html` and `style.css`].
- `position: fixed; inset: 0` avoids the `100vh` problem with moving browser bars. The guide panel uses `100vh` and should use `100dvh`.

**Start of a match on a phone**: one "Play" tap should do, in this order: resume the AudioContext and set `audioSession.type`, call `requestFullscreen({ navigationUI: 'hide' })`, then `screen.orientation.lock('landscape')` after fullscreen succeeded, then the wake lock. Catch every failure separately and continue.

**iPhone**: play inside Safari with about 352 px of height, or offer a short hint "Share, then Add to Home Screen" for more space. Keep it a hint. The invite link opens in Safari and not in the Home Screen app, so a friend should be able to play without installing. (Separate storage between the two is likely and was not checked.)

**Pointers**: use one Pointer Events handler with a map from `pointerId` to job (stick, look, button). Handle `pointerup`, `pointercancel` and `lostpointercapture` in the same way, and clear all input when the page is hidden, or a player keeps running. Sum `getCoalescedEvents()` positions or simply use the last position; the total is the same because look is a difference between positions.

**Reconnect rule**: on `visibilitychange` to visible and on `pageshow`, ping the socket; without an answer within about 1.5 s [start], open a new one with the existing `reconnectToken`. While away, the server should keep the seat until the end of the round and let the player stand still or be taken by a bot. In a bomb match a phone call must not end the match for nine other people.

**Wake lock** is released when the page is hidden, so request it again on return.

**Vibration**: optional extra on Android only; never the only signal.

### Gaps
- No source confirms the exact safe-area values for new iPhones in landscape. Use `env()` and never fixed numbers.
- Not verified: whether iOS zooms into text fields with a font under 16 px (well known, no source opened). The room name and chat fields should use 16 px or more to be safe.
- The Android version in which the 1-minute freeze reached everybody is unknown. Plan for one minute.
- No current Apple document states how long Safari keeps a socket after locking the phone.

## Performance on phones

### Takeaway
The game's geometry and textures are already modest. Pixels, light effects and memory peaks are the risk. A phone needs its own quality level: pixel ratio 1.25 to 1.5, no ambient occlusion, no bloom, no SMAA pass if possible, no dynamic shadow map or a very small one, and a resolution that adapts with one-way steps.

### Cited Findings

**What developers and documents recommend**
- three.js forum, October 2026: cap the pixel ratio at 2 (`Math.min`, not `Math.max`), avoid post effects, use KTX2, and free the decoders after loading. [read, community advice] — [three.js forum](https://discourse.threejs.org/t/what-are-your-best-practices-for-keeping-three-js-scenes-performant-on-mobile-devices/95775)
- PlayCanvas: 100 to 200 draw calls is a rough target for low-end phones; post effects cost a lot of fill; each shadow-casting light is expensive. [read] — [PlayCanvas guidelines](https://developer.playcanvas.com/user-manual/optimization/guidelines/)
- PlayCanvas: native pixel ratio is a problem on low and mid-range phones, which have high-resolution screens but weak graphics chips; choose by a short benchmark or by the GPU name. [read] — [PlayCanvas pixel ratio](https://developer.playcanvas.com/user-manual/optimization/runtime-devicepixelratio/)
- Arm: a small Mali-G72 MP2 has only 9.6 shader cycles per pixel at 1080p 60 FPS. That is "impossible" for a high-end pipeline. At 720p 30 FPS it is over 40. Resolution and frame rate are the first things to lower. [read] — [Arm optimisation advice](https://documentation-service.arm.com/static/65952df1159ca73387227425)
- Arm: tiny triangles are very expensive; large numbers of draw calls load the CPU. [read] — [Arm optimisation advice](https://documentation-service.arm.com/static/65952df1159ca73387227425)
- MDN: drawing into a smaller buffer is the easy trade of quality for speed; keeping depth or multisample buffers is costly on phone GPUs, so discard them with `invalidateFramebuffer`; textures up to 4096 are safe everywhere. [read] — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)
- Android: phones hold high performance only for a limited time before heat slows them down. Its thermal API is for native apps. [read] — [Android thermal API](https://developer.android.com/games/optimize/adpf/thermal)

**Adaptive resolution**
- A tested method from November 2026: start at 1, try 1.25, then 1.5. Measure 45 frames, skip 30 after each change, use the 75th percentile. Undo a step that does not hold and never try it again in that visit. Compare with the fastest pace seen, within 15%, not with a fixed 16.7 ms, because of 120 Hz phones. [read] — [three.js forum](https://discourse.threejs.org/t/adaptive-pixel-ratio-on-phones-step-up-only-what-the-device-sustains/96534)
- Replies there: hysteresis alone is not enough, and lowering the resolution does not help when the limit is not pixels; keep the lower step only if it clearly helps. [read] — same thread

**Memory on iOS**
- iOS 26 log from a three.js app: the page process had a 2,048 MB limit and was ended by `per-process-limit` soon after 1,482 MB was reported. One device, one report. [read] — [three.js forum](https://discourse.threejs.org/t/memory-limit-crash-on-ios-26/86978)
- Comments in WebKit's tracker: comparable Android phones can load several times more; the usual cure is smaller or fewer textures. A WebKit engineer answered that such a difference sounds like a bug and asked for an example. [read] — [WebKit 300782](https://bugs.webkit.org/show_bug.cgi?id=300782)
- A developer runs pages of 500 to 800 MB on an iPhone 13 mini, but switching between 3D pages crashed, likely because the old page's memory was not freed in time. [read] — [WebKit 290623](https://bugs.webkit.org/show_bug.cgi?id=290623)
- An uncompressed 4096 × 4096 texture with mipmaps needs about 90 MB whatever the file size; GPU formats need 4 to 8 times less. [read] — [Don McCurdy](https://www.donmccurdy.com/2024/02/11/web-texture-formats/)

**Textures**
- ASTC support: 99.8% of iOS and 99.5% of Android reports, 6.9% on Windows. [read] — [Web3D Survey](https://web3dsurvey.com/webgl2/extensions/WEBGL_compressed_texture_astc)
- UASTC to ASTC is lossless. ETC1S to ETC is the preferred phone path. [read] — [Khronos KTX developer guide](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXDeveloperGuide.md)
- three r187's `KTX2Loader` picks ASTC 4x4 for UASTC and ETC1/ETC2 for ETC1S on phones by itself, after `detectSupport()`. [read in `node_modules/three`] — [KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html)

**Float textures**
- 16-bit and 32-bit float render targets: `EXT_color_buffer_float` in 99.9% of Android and 100% of iOS reports. [read] — [Web3D Survey](https://web3dsurvey.com/webgl2/extensions/EXT_color_buffer_float)
- Linear filtering of 32-bit float textures: only **57.6% of iOS** and **77.1% of Android** reports. [read] — [Web3D Survey](https://web3dsurvey.com/webgl2/extensions/OES_texture_float_linear)
- three r187 `LightProbeGridWebGL` creates its 3D texture with `FloatType` and `LinearFilter`, with no check. [read in `node_modules/three`]. three r188 falls back to half float when that filtering is missing. [read] — [r188 release](https://github.com/mrdoob/three.js/releases/tag/r188)
- `postprocessing` recommends `HalfFloatType` buffers against banding. [read] — [postprocessing README](https://github.com/pmndrs/postprocessing)

**Ambient occlusion**
- n8ao 2.1.0 at half resolution lost the WebGL context 8 to 13 s after load on A13 and A14 iPads, and WebGL stayed dead for the whole browser. iPhone 12 Pro Max users reported it too. An A16 iPad was fine. 2.0.2 was fine. Still open. [read] — [n8ao issue 59](https://github.com/N8python/n8ao/issues/59)
- The author then added `configuration.depthMips = false` as an off switch. Nobody has confirmed that it cures the crash. [read] — same issue
- n8ao recommends its "Performance" mode for phones, "Low" for high-end phones, and says half resolution is 2 to 4 times faster. [read] — [n8ao README](https://github.com/N8python/n8ao)

**This game today** [measured from the files and code]
- Installed n8ao is 2.1.2. `medium` sets `halfRes: true` and does not set `depthMips`. Quality is `low` only for GPU names that look like integrated PC chips, so "Apple GPU", "Adreno" and "Mali" get `medium`.
- Unique triangles: map 88,768, soldier 24,649, rifle 18,541, pistol 6,203, knife and sight 10,996. Mesh parts to draw: map 36, soldier 6.
- KTX2 textures: at most 91 MB on the GPU (1 byte per pixel, with mipmaps). On phones less, because ETC1S without alpha needs half a byte.
- Two baked light pictures: 2048 × 2048, half float, no mipmaps, 33.6 MB each, 67 MB together.
- Pixels per frame for an 874 × 402 screen, and the size of one half-float buffer:

| Pixel ratio | Picture | Megapixels | One buffer |
|---|---|---|---|
| 3 | 2622 × 1206 | 3.16 | 25.3 MB |
| 2 | 1748 × 804 | 1.41 | 11.2 MB |
| 1.5 | 1311 × 603 | 0.79 | 6.3 MB |
| 1 | 874 × 402 | 0.35 | 2.8 MB |

### Inferences

**Fix before any phone test**
1. Light probes: on r187, make the grid use half float when `OES_texture_float_linear` is missing. A copy of the class or setting `texture.type` before baking could work; neither was tested. Updating to r188 is not possible now, because `postprocessing` 6.39.6 accepts only three below 0.188 (see `Browser duel FPS open questions/rendering_pipeline.md`). Without the fix the texture cannot be sampled correctly, and dark characters are the likely result.
2. Never run n8ao on phones. For iPad quality levels above `phone`, set `depthMips = false` or pin 2.0.2, then test on an A13/A14 device.
3. Pick the phone level when the main pointer is coarse, before anything is loaded.

**Phone quality levels [start]**

| Setting | Phone low | Phone high | Tablet |
|---|---|---|---|
| Pixel ratio | 1.0 | starts at 1.25, may step to 1.5 | 1.0 to 1.25 |
| Frame target | 60, accepts a stable 30 | 60 | 60 |
| Ambient occlusion | off | off | off |
| Bloom | off | off | optional |
| Edge smoothing | off, or FXAA | FXAA, or 4x MSAA drawn straight to the canvas | FXAA or SMAA low |
| Tone mapping | in the material (`renderer.toneMapping`) | same | same as PC |
| Dynamic shadow | round blob under players | 512, one light | 1024 |
| Texture size | 1024 at most | 1024, faces and guns 2048 | as on PC |
| Draw calls | 100 | 150 | 200 |
| Visible triangles | 150k | 250k | 300k |

- Without AO and bloom, the whole `EffectComposer` can be skipped: draw world and gun directly to an antialiased canvas with AgX in the material. That removes every full-screen half-float pass, which is the largest saving on phone GPUs. It needs a check that the picture matches the PC version, because the canvas is now created without antialiasing.
- Triangles: 10 players at 24.6k each is 246k before the map. Phones need a simpler soldier (for example 8k near, 3k far) for 5v5. Fewer bones and animations updated at half rate for distant players also help the CPU.
- Three maps: load only the chosen map, and dispose of the old one before loading the next. If each has 67 MB of light pictures plus textures, keeping all three would triple it. On phones use 1024 light pictures (8.4 MB each).
- Memory goal [start]: under 500 MB for the page on iPhone. The 2 GB limit above is one report from one device, and older phones have less.
- iOS peak: files, decoded EXR pictures, transcoder and GPU copies exist together during loading. Unpack the two EXR files one after another on phones, and call `ktx.dispose()` and drop buffers afterwards.
- Simulation: the 60 Hz step must catch up when the picture runs at 30 FPS (Low Power Mode, heat). Cap the catch-up, for example at 5 steps, so a slow phone does not freeze.
- Heat: play 15 minutes, not 2, when measuring. Falling frame times without a scene change mean throttling. Step the resolution down and leave it down.
- Offer "30 FPS battery saver" and show "Low Power Mode limits this to 30 FPS" when the pace stays near 33 ms on iOS.

### Gaps
- No official three.js page with numbers for phone triangles, draw calls or memory was found. The old manual page on responsive design now returns 404, so its advice on pixel ratio could not be checked.
- No published measurement of these postprocessing effects on a phone was found.
- The triangle and draw call numbers in the table are judgement, not measurements.
- Nothing here was run on a phone. The two suspected failures come from reading code and bug reports.

## Detecting touch, hybrids and portrait

### Takeaway
Choose the first layout from the main pointer, then follow the input the player actually uses. Never decide from screen size or browser name. Do not test for pointer lock support to recognise phones: Android Chrome has it.

### Cited Findings
- web.dev: do not infer the input from the screen size; laptops can have touchscreens, and tablets can have a mouse or keyboard. `pointer` describes the main input and `any-pointer` any connected one. [read] — [web.dev](https://web.dev/learn/design/interaction)
- Adapting only to `pointer: coarse` misses people who have both kinds of input. [read] — [CSS-Tricks, Patrick Lauke](https://css-tricks.com/interaction-media-features-and-their-potential-for-incorrect-assumptions/)
- Some Samsung phones wrongly match `hover: hover`. [read] — [MDN data](https://unpkg.com/@mdn/browser-compat-data@8.1.14/data.json), [Chromium 41445959](https://crbug.com/41445959)
- A Bluesky developer found `pointer` the most consistent and `hover` and `any-pointer` full of false positives. [seen] — [Bluesky pull request](https://github.com/bluesky-social/social-app/pull/5919)
- Chrome with a phone profile reports `pointer: coarse`, `hover: none` and no fine pointer, and also reports `requestPointerLock` as present. [measured]

### Inferences

**Rule**
```ts
const touchFirst = matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
```
- Start with touch controls if `touchFirst`, else mouse and keyboard.
- Then switch on real use: a `pointerdown` with `pointerType === 'touch'` on the game shows touch controls; a mouse click on "Play" with successful pointer lock, or a WASD press, hides them. Wait about 1 s [start] before switching back, so a stray touch on a laptop does not flicker.
- Always offer *Controls: Automatic / Touch / Mouse and keyboard* in the settings.
- Android tablet with a mouse: pointer lock works from Chrome 144, so it can use the normal PC controls. iPad with a mouse: no pointer lock, so touch controls stay, with a clear message.
- Send the input type with the join message, so the server can show the icon and decide whether touch aim assist is allowed. A client can lie about this. Among friends that is acceptable.

**Portrait**
- Menus, lobby, character design and settings should work in portrait.
- The match should be landscape. On Android, lock it after fullscreen. On iPhone, show a full-screen "Turn your phone" message with an icon and also a line about the rotation lock in Control Centre.
- Use `matchMedia('(orientation: portrait)')`. Do not pause the match when it changes: it is online. Stop the player's input, keep the socket and keep the sound.
- Test `resize` on rotation: the renderer already listens to it, but the HUD must also read new safe-area values.

### Gaps
- Behaviour of `pointer` on iPad with an attached trackpad was not verified.
- Samsung DeX and foldable phones were not researched.

## Automated tests, and what needs a real phone

### Takeaway
The installed Playwright 1.66.1 and Chrome can press several fingers at once through the DevTools protocol, and the page receives real, trusted Pointer Events. Layout, input logic, safe areas, slow CPU and reconnects can be automated. Speed, heat, memory, iOS gestures and comfort need a real phone.

### Cited Findings
- `Input.dispatchTouchEvent` takes `touchStart`, `touchMove`, `touchEnd` or `touchCancel` with a list of all active points; one event is made per changed point. According to the document, `touchEnd` and `touchCancel` must have an empty list. [read] — [Chrome DevTools Protocol](https://chromedevtools.github.io/devtools-protocol/tot/Input/#method-dispatchTouchEvent)
- Playwright's own example for touch gestures builds events by hand with `dispatchEvent`; those are not trusted (`isTrusted` is false). [read] — [Playwright touch events](https://playwright.dev/docs/touch-events)
- Playwright phone profiles set screen size, pixel ratio, user agent, `isMobile` and `hasTouch`. [read] — [Playwright emulation](https://playwright.dev/docs/emulation)
- The protocol also has `Emulation.setSafeAreaInsetsOverride`, `Emulation.setTouchEmulationEnabled` (with `maxTouchPoints`), `Emulation.setCPUThrottlingRate`, `Page.setWebLifecycleState` (`frozen` or `active`) and `Page.setDeviceOrientationOverride`. Several are experimental. [read] — [protocol file](https://github.com/ChromeDevTools/devtools-protocol/blob/master/json/browser_protocol.json)

**Checked here with headless Chrome 159** [measured]
- Four fingers at once gave four `pointerId` values, each with its own moves, and `touchCancel` gave four `pointercancel` events. All events were trusted.
- A finger that started on the left half and moved to the right half kept sending its events to the left element, because touch pointers are captured automatically.
- To lift only one finger, send `touchEnd` with **that finger's point** in the list. The other finger stayed down and kept its `pointerId`. This works although the protocol document says the list must be empty. `touchEnd` with an empty list lifts all. Leaving a point out of `touchMove` lifts nothing. `touchCancel` with a point is refused.
- With the Pixel 8 profile alone, `navigator.maxTouchPoints` is 1 even though several fingers work. After `setTouchEmulationEnabled({ enabled: true, maxTouchPoints: 5 })` it is 5. So test code and game code must not demand more than 1.
- `getCoalescedEvents` was missing on an insecure page and present on `http://localhost`. The same is to be expected when a phone opens `http://192.168.x.x`.
- A left inset of 59 px set through the protocol reached CSS `env(safe-area-inset-left)`.
- `requestFullscreen()` succeeded in this headless run after a touch.

Working pattern:
```ts
const cdp = await context.newCDPSession(page);
await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
await touch('touchStart', [{ x: 100, y: 250, id: 1 }]);                              // stick
await touch('touchStart', [{ x: 100, y: 250, id: 1 }, { x: 600, y: 180, id: 2 }]);   // look
await touch('touchMove',  [{ x: 100, y: 200, id: 1 }, { x: 640, y: 180, id: 2 }]);
await touch('touchEnd',   [{ x: 100, y: 200, id: 1 }]);                              // lifts only the stick finger
await touch('touchEnd', []);                                                         // lifts the rest
```

### Inferences

**Automate**
1. Layout: on 667 × 375, 756 × 308, 756 × 352, 944 × 656 and one portrait size, with left and right insets of 59 px [start]: every button is at least 44 px, none overlap, all are inside the safe area, and the mini-map covers no button.
2. Input: move and look and fire at the same time; a finger dragged off a button; a cancelled touch; hiding the page while running (movement must stop).
3. Aim modes: hold, tap and mixed, with 200 ms and 400 ms presses.
4. Reconnect: `Page.setWebLifecycleState` frozen for 5 s, and `context.setOffline(true)`, then the player must be back in the same seat.
5. Slow device: CPU throttling at 4x. It does not slow the GPU, so it says nothing about graphics.
6. Lost graphics: `WEBGL_lose_context.loseContext()`, then the picture returns or a clear "Reload" message appears.
7. Test one phone player against one PC player in the same room.

Also unit-test the input class with plain pointer objects. That is faster than a browser and covers odd sequences.

**Only on a real phone**
- Frame rate, heat after 15 minutes, battery use.
- Memory limits and page reloads on iPhone.
- Safari: back swipe, double-tap zoom, long-press menu, browser bars, Home Screen mode, silent switch, calls and lock screen. Playwright's WebKit is not iPhone Safari.
- Real safe-area values, notch side in both landscape directions.
- Comfort, finger covering the target, sensitivity, vibration, gyroscope.
- Wi-Fi and mobile network changes in the middle of a match.

**Minimum device set** [start]: one iPhone with A13 to A15, one current iPhone, one low-cost Android with a Mali GPU, one mid-range Android with an Adreno GPU, one iPad. The user can test with the deployed HTTPS preview and the game's own debug panel. Add "copy report" there (GPU name, quality, pixel ratio, frame time percentiles, context losses), because Safari's own inspector needs a Mac.

### Gaps
- Lifting one finger relies on behaviour that contradicts the protocol document, so a later Chrome could change it.
- Not tested: whether the freeze command also closes the WebSocket as a real phone does.
- Firefox for Android and Samsung Internet were not tested.

## Accessibility

### Takeaway
Buttons must be big enough, movable without dragging, and never depend on a long press alone. A mirrored layout and a layout editor with size and opacity are standard in this genre.

### Cited Findings
- WCAG 2.2, 2.5.8 (level AA): targets at least 24 × 24 CSS px, with exceptions, for example for enough spacing. [read] — [W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- WCAG 2.2, 2.5.5 (level AAA): at least 44 × 44 CSS px. [read] — [W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)
- WCAG 2.2, 2.5.7 (level AA): anything done by dragging must also work with single taps, unless dragging is essential. [read] — [W3C](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)
- Apple: about 12 pt between buttons with a visible edge and about 24 pt around those without. [read] — [Apple HIG, Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility.md)
- Apple: every virtual control needs a visible press state that can be seen around the finger, plus sound and touch feedback; symbols should show the action. [read] — [Apple HIG, Game controls](https://developer.apple.com/design/human-interface-guidelines/game-controls.md)
- Call of Duty: Mobile supports the stick on the right and fire on the left for left-handed players. [read] — [Activision](https://blog.activision.com/call-of-duty/2019-10/Getting-a-Grip-on-the-Call-of-Duty-Mobile-Controls)

### Inferences
- **Layout editor**, in this order: (1) presets *Two thumbs*, *Three or four fingers*, *Left-handed* (mirrored); (2) select a button, then change it with size (80% to 160%), opacity (20% to 100%) and arrow buttons, or drag it; (3) *Reset* and *Undo*. The arrow buttons satisfy the dragging rule.
- Store positions relative to the nearest corner and in CSS px, not as a percentage of the screen, so buttons keep their size in the hand on a tablet. Apple's anchor points work the same way.
- Refuse positions outside the safe area, and warn on overlaps. Never let fire or the menu button be hidden without a way back.
- When mirrored, keep the mini-map at the top right as the user asked, unless it covers a button; then move it to the top left.
- Aim, crouch and walk each get *Hold* or *Tap*. Plant and defuse need an alternative to a long press.
- Do not block zoom in menus and in the guide, so people with low vision can enlarge text.
- Show sound cues also as pictures: many phone players play without sound, and the silent switch may mute the game.
- Move team colours away from red and green alone; add shapes or letters on the mini-map.

### Gaps
- WCAG was written for web pages and has no rule for games with several fingers at once. Using it here is a sensible choice, not a formal claim.
- No study was found on mirrored layouts for left-handed players of touch shooters.
