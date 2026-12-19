# best-flight-game-20261219-1200

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/ryukiheun/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/ryukiheun/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Sunhaven Skimmer** — a seaplane ring-race at golden hour. Skim the bay into the harbour mouth, then thread 12 gold rings past Sunhaven's rooftops, the lighthouse, the river valley, Mount Cinder's alpenglow snow cap and the wind farm, and put her down on Sunhaven Strip (or splash into the bay — she floats) for your grade before dark. Centre hits and fast combos multiply the score; the clock is always running.

Two ways to fly the island, not just the rings: **ride the golden thermal spirals** — visible columns of rising air over the harbour, the rooftops, the river bend and the Cinder slopes carry you up for free altitude and speed, and the first ride of each column pays a bonus — and **skim the bay**, floats nearly touching the water at speed, for points by the second (up to a per-run cap) and a rooster tail of spray.

A hand-rolled perspective renderer over Canvas 2D draws the whole island from one analytic heightfield under one low west-north-west sun: dusk gradient sky with first stars, a glitter path on the sea, raking amber light and mauve shadow on flat-shaded terrain, amber wheat fields, a carved river mirroring the sunset, pine forest and palms, a harbour town with lit windows and a glowing church clock, sailboats with running lights, blinking channel buoys, twin rotating lighthouse beams, spinning wind turbines with red beacons, rose-lit clouds and bird flocks — no libraries, no assets, no network requests. Chase and cockpit cameras (lamp-lit steam gauges, attitude ball, prop disc), a slim full HUD with speed/altitude tapes, compass strip, ring pips, thermal markers on a live island minimap, and fully synthesised WebAudio engine, wind, thermal glissando and chimes.

**Controls:** mouse steers (bank & climb), `A`/`D` or `←`/`→` bank, `W`/`↑` climb, `S`/`↓` dive, `+`/`−` throttle, `Shift` boost, `Space` air brake, `C` chase/cockpit camera, `P` pause, `H` help, `M` mute, `R` restart.

## Run it

```sh
node serve.ts   # then open http://localhost:8080
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=r5cs55h2&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
