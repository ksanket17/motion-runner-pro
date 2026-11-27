# Motion Party (with Motion Runner Pro)

Body-controlled games for the TV, made for kids first. Kids see a cartoon version of themselves mirroring their moves, with no reading needed. Spoken instructions and a short demo before every round show what to do.

| Game | Ages | What you do |
|---|---|---|
| **Bubble Pop** | 3+ | Pop floating bubbles with your hands (gold = +3) |
| **Fruit Chop** | 4+ | Swipe to chop flying fruit; the spiky ball just says "oops" |
| **Copy Me** | 4+ | Match the pose shape. Your arms turn green when they're right. |
| **Runner** | 7+ | The 3D endless runner below |

- 60-second rounds, 1–3 stars, confetti, best scores, and no losing
- Two kids can play together (each gets their own colour)
- Pick games by **holding a hand over a card** (Kinect-style), with the TV remote, or by touch/mouse
- **Phone as camera**: the phone sends only body outlines (13 points per child), never video. The TV keeps its own pairing code, so a phone that joined once can rejoin.

---


A 3D endless runner you control with your body. Jump over hurdles, crouch under beams, and step or lean to switch lanes. Use the TV or laptop camera, or prop up a phone as the camera. It's an installable PWA with no server and no accounts, and camera frames never leave the device.

## What's in it

- **Animated 3D hero** (run, jump, slide, death, victory dance, facial reactions), six unlockable outfits
- **Train roofs**: run up ramps and along moving lines of trains. Moving trains sound their horn.
- **Guided tutorial**: the world pauses at each obstacle until you make the move. It runs automatically before your first body-controlled game.
- **Motion that learns you**: jump, crouch and lean thresholds tune themselves to how *you* move (see below)
- **Adaptive soundtrack**: a synthwave score generated live, with layers that build as you speed up and peak during power-ups. It muffles when you stumble or pause.
- **Fitness tracking**: active minutes, estimated calories, jumps, squats and side steps, plus a daily streak and a 7-day chart. All stored on the device.
- **Daily run**: a seeded course that's the same for everyone today, with its own best score
- **Missions and levels**, coins, continues, power-ups (Shield, Magnet, ×2, Jets), four districts, stumbles and close calls
- **Phone as camera** via QR code, plus **Spot Sprint** party mode for two players

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 (also on your LAN, so phones can join)
npm run build      # typecheck + production build in dist/
npm run preview    # serve the production build
npm run test:pose  # motion-tracking simulator (see below)
```

The camera needs a secure origin: `localhost` works, and so does any HTTPS deploy. To test phone-as-camera on your LAN during development, use an HTTPS tunnel (for example `npx localtunnel --port 5173`) or deploy a preview.

## Deploy (static hosting, no backend)

- **Vercel / Netlify**: import the repo. `vercel.json` and `netlify.toml` are included.
- **GitHub Pages**: push to `main`. `.github/workflows/pages.yml` builds with the right sub-path (`BASE=/<repo>/`) and publishes.
- **Anywhere else**: upload `dist/`. To serve from a sub-path, build with `BASE=/your/path/ npm run build`.

## How to play

| | Camera / phone | Keyboard | Gamepad / TV remote | Touch |
|---|---|---|---|---|
| Jump | Jump | Space / W / ↑ | A / D-pad up | Swipe up |
| Slide | Crouch | S / ↓ (in air: fast-fall) | B / D-pad down | Swipe down |
| Lanes | Step or lean left/right | A/D / ←/→ | Stick / D-pad | Swipe left/right |
| Restart / resume | Raise both hands for 1 s | Enter (buttons are focused) | Start / OK | Tap the button |
| Pause | Walk out of frame | Esc / P | Start | ⏸ |

- **Hurdles** (red/white board): jump, or you stumble.
- **Beams** (yellow/black, overhead): slide, or you stumble.
- **Barriers and trains**: change lanes. Moving trains sound their horn.
- **Stumbles**: two within 6 seconds and you're down. Scraping the side of a train also counts.
- **Power-ups**: Shield (absorbs one hit), Magnet, ×2 Score and Jets (fly over everything).
- **Missions**: three at a time. Finish all three to level up, which raises your score multiplier.
- **Runners**: spend coins on new outfits. **Continue**: spend coins to keep a run going (up to 3 times, and the cost doubles each time).

## The motion tracker (`src/game/pose.ts`)

[MediaPipe Pose Landmarker](https://developers.google.com/mediapipe/solutions/vision/pose_landmarker) gives 33 body points. On top of that:

- **Body-scaled.** Every threshold is measured in your own torso lengths, captured at calibration. It behaves the same at 1.5 m or 4 m from the camera, for kids and adults.
- **Jump**: upward hip velocity plus lift above your standing height, or both ankles leaving the floor. It fires on take-off, not at the peak, and a crouch-then-stand doesn't count as a jump.
- **Duck**: your shoulders drop below standing height, with hysteresis so the slide holds.
- **Lanes**: a side step plus torso lean, with hysteresis so it doesn't flicker.
- **Self-centring.** The baseline slowly re-centres while you stand still, so drift and small shuffles are absorbed.
- **Player lock.** With two people in view, it follows the one it locked on to.
- **New frames only.** It runs once per new camera frame, not twice per frame on 60 Hz screens.
- **Framing guidance**: "step back", "show your hips", "move left", and so on.
- **Auto-pause** when you leave the frame, and auto-resume when you come back.

- **Learns your movement size.** It watches how big your jumps, crouches and leans are, including attempts that fall just short of a threshold. It then rescales the thresholds within safe limits (×0.65–1.4). Small movers and kids get detected; big movers get stricter thresholds, so fidgeting doesn't trigger moves. Saved on the device. Reset it in Options.

`npm run test:pose` feeds synthetic 24/30 fps skeletons through the real tracker (jumps, hops, squats, leans and side steps at 1.6 m, 2.5 m and 3.5 m, with camera noise). It checks detection, false triggers and latency. Current result: every jump and crouch detected, zero false triggers, all lane changes correct, about 35–50 ms of tracker latency on top of the camera. Adaptation tests: a player moving at 35% of normal size goes from 0/4 to 4/4 crouches detected within three sessions. For a big mover, accidental jumps from small bounces drop from 12/22 untuned to 1/22.

## Phone as camera

The TV shows a QR code and a 4-letter code. The phone runs the body tracking itself and sends only tiny control messages (lane, duck, jump count) through a public MQTT-over-WebSocket relay (HiveMQ, then EMQX, then Mosquitto as fallbacks). No video is sent. To use your own relay, set `VITE_MQTT_URL=wss://…` at build time, or add `?relay=wss://…` to the TV URL. The QR code passes it on to the phone.

## Offline

The service worker precaches the app and the MediaPipe WASM runtime. The pose model (~5.5 MB) is downloaded from Google once on first camera use, then cached. To host the model yourself, put `pose_landmarker_lite.task` in `public/models/` and build with `VITE_POSE_MODEL_URL=/models/pose_landmarker_lite.task`.

## Credits

- Hero model: "RobotExpressive" by Tomás Laulhé ([Quaternius](https://quaternius.com)), CC0 1.0, with face morphs added by Don McCurdy.
- Pose tracking: Google MediaPipe Tasks Vision (Apache 2.0).
- Everything else, including the music, is generated in code.

## Project layout

```
src/
  game3d/engine.ts   game loop, physics, collisions, level generator, scoring, missions, camera
  game3d/world.ts    sky, rail track, procedural city (GPU shader windows), lamps, gantries, districts
  game3d/robot.ts    animated hero: clip state machine + procedural slide/lean/trail/face
  game3d/runner.ts   fallback procedural runner (used if the model can't load)
  game3d/props.ts    hurdles, beams, barriers, trains, power-ups, instanced coins, sparks
  game/pose.ts       body tracker
  game/save.ts       save data, missions, outfits, fitness log, daily seed
  game/music.ts      adaptive soundtrack sequencer
  game/sprint.ts     Spot Sprint party mode (run on the spot, 2 players)
  lib/bus.ts         phone ↔ TV relay
  components/        React UI (menus, HUD, calibration, phone controller, skeleton overlay)
test/pose.sim.ts     motion tracker simulator
```

Graphics quality is automatic: it drops from high (bloom) to medium to low if the frame rate falls, and starts on low for smart-TV browsers. You can override it in Options.
