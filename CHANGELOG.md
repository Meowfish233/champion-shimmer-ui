# Changelog

## 0.4.2

- Marketplace/publishing metadata only; no runtime or visual changes.
- Removed `private: true` so the package can be published to npm when ready.
- Added repository, homepage, issues and keywords; included the Chinese
  install note in the published file set.

## 0.4.1

- Give the first 320 ms of a real send to DSH's message commit and the
  WebGL ring: the click handler adds `html.dc-burst-quiet` immediately; while
  the flag is set the thinking sphere / `Radiant focus` canvas skips its rAF
  work and is hidden, and the effort-field CSS sweep is `display:none` so it
  starts from the beginning once the flag lifts. The ambient state machine
  clears the flag 320 ms after the burst actually starts (and on
  hidden/disabled teardown), so the status effects then resume normally.
  The accidental model-switcher trigger is intentionally left untouched for
  the user's A/B testing; it adds the same temporary flag but has no running
  state to suppress.

## 0.4.0

- Rewrite the full-screen ambient light band from per-frame Canvas2D to a
  single WebGL2 fragment-shader pass (direction A from the 550C review).
  - Slanted DEEPSEEK/HARNESS + whale lane tiles are rasterised once per resize
    and uploaded as RG8 textures: R = glyph alpha, G = baked 8-neighbour
    outline flag. The shader needs one `texelFetch` per visible dot instead of
    nine, and rejects off-band dots before sampling.
  - Normal band, flicker, afterglow, glyph outline/interior, warm/blue colour
    buckets, send expand/hold/contract/morph and frozen-lane scroll all run in
    the shader or as uniforms. The old per-frame JS grid loop, cover map,
    Path2D construction and 48 full-screen fills are removed.
  - The adaptive post-send start and the 24 fps normal / up to 60 fps flourish
    cadence are unchanged. Reduced motion renders one static frame.
  - Standalone headless Edge check (1250×705, default GPU path, 2.5 s steady
    window): main-thread TaskDuration 0.180 s → 0.070 s, ScriptDuration
    0.132 s → 0.017 s while the ambient layer was active. The same harness
    confirmed shader compile/link, zero WebGL errors, normal band + send ring
    screenshots, and the full expand/hold/contract/morph timeline.
  - If WebGL2 is unavailable the ambient layer warns and disables itself
    rather than silently falling back to the slow Canvas2D renderer.

## 0.3.16

- Fix the rectangular plate around sent user bubbles: the whale-blue halo
  (box-shadow) is larger than the message row, and a theme rule applying
  `content-visibility:auto` to `[data-chat-flow-key]` adds paint containment
  that clips the rounded glow into a hard rectangle. User and steering flow
  items now override `content-visibility: visible`, `contain: none` and clear
  any rectangular row background, leaving only the rounded bubble and its
  natural halo over the dotted backdrop.

## 0.3.15

- Make the send expansion wait for the host UI instead of racing it: on click,
  store a `pendingBurst` and let the next ambient frame show the normal band
  while DSH commits the message/React render; start the ring on the following
  frame. This adapts automatically to UI latency, avoids a fixed 50 ms timer,
  and only freezes background lanes once the expansion actually starts.

## 0.3.14

- Borrow two low-risk ideas from the 550C boot/skin review:
  - Cap the status orb / "Radiant focus" overlay's DOM reads and canvas pass
    at 30 fps instead of following 60 Hz rAF; cache its `--dc-shimmer` colour
    lookup for up to 1 second and re-read immediately on theme change.
  - Coalesce the status overlay's MutationObserver/scroll refreshes into the
    already-queued animation frame instead of cancel/re-requesting rAF for
    every DOM record.
  - Throttle the welcome wordmark's composer-position scan from every frame
    to 4 Hz (its ResizeObserver still pushes size changes immediately).
  - On `visibilitychange`, tag `<html>` with `dc-runtime-idle` and pause the
    otherwise-infinite effort-field sweep pseudo-elements while the window is
    in the background.
  - Everything else (ambient 24 fps, send flourish 60 fps with frozen lanes,
    splash compositor-only animations, hidden-page stops, CSS field, cropped
    glow) was already aligned with the reference optimizations.

## 0.3.13

- Give the outward send expansion 0.1 s more time: 660 → 760 ms. To keep the
  established relationship "contraction slightly slower than expansion",
  the contraction is adjusted 760 → 860 ms (about 13% slower). Hold (150 ms)
  and morph (420 ms) are unchanged; total flourish is now 2.19 s.

## 0.3.12

- Remove the 50 ms pre-expansion delay: the send burst now starts immediately
  on the next animation frame after the Send click (start time = now). The
  rest of the expand/hold/contract/morph timeline and all visuals are unchanged.

## 0.3.11

- Fix the remaining send-flourish lag: while the background lanes are frozen
  for the send animation, stop rebuilding the ~50k-cell cover grid every
  frame (it was being recomputed up to 120 times/s even though nothing moved).
  The frozen cover grid is sampled once at the start of the flourish (and
  again only if the window resizes); normal frames keep updating it as before.
- Lower the flourish frame-rate cap from 120 to 60 fps. Its linear radial
  travel already moves ~53 px/frame at 60 fps, smoothly within the ring's
  150+ px width; background pause/resume, timing and all visuals are unchanged.

## 0.3.10

- Correct the send-animation background behaviour (misunderstood in 0.3.9):
  during the entire send flourish the slanted background letter/whale lanes
  are now completely frozen, not sped up. Wall time spent in the flourish is
  subtracted from the background pattern clock so normal scrolling resumes
  from the same position afterwards without a jump.

## 0.3.9

- Make the background lane scrolling visibly continue during the send
  flourish: while a send animation is active, accumulate an extra 2.2× lane
  scroll offset from frame timestamps; after it ends keep the offset and
  resume normal speed seamlessly. This guarantees the slanted letters/whale
  tiles visibly travel behind the expanding/contracting ring.

## 0.3.8

- Make the ambient pixels larger and fewer: pitch 6.1 → 7.3 px and dot
  radius 2.02–2.28 → 2.42–2.73 px. At the same viewport this cuts the sampled
  grid and the number of lit dots by about 30%, with the static CSS resting
  lattice updated to the same 7.3 px pitch / 2.4 px radius. Speed, colours,
  glow behaviour and the separate 6.1 px welcome wordmark are unchanged.

## 0.3.7

- Lower the normal full-screen light band's frame interval from 30 fps to
  24 fps (about 20% fewer paint passes). The send-click flourish still runs
  at up to 120 fps; sweep speed, colours, geometry and timing are unchanged.

## 0.3.6

- Remove the ambient ripple's extra white-hot core layer: no more per-pixel
  spark timers, extra core Path2D buckets, core arc creation or core fill
  passes. The warm-gold/cream centre and whale-blue shoulders remain; the
  hero wordmark's own sparkle glints and halo/core paint are untouched.

## 0.3.5

- Shorten the full-screen ripple afterglow (the main remaining cost of
  drawing many dim dots behind the band): glyph tail 650 → 380 px and plain
  dot tail 250 → 150 px, cutting lit-dot lifetimes by ~42%. Sweep travel is
  pinned to its previous span with `SWEEP_TRAVEL_TAIL = 650`, so speed,
  timing, colours, glints and layout stay exactly as before.

## 0.3.4

- Smooth out the quick expansion of the send burst: replace the quadratic
  ease-out (which doubled the initial speed and skipped light across frames)
  with a constant-speed linear radial travel. Expansion is 660 ms and
  contraction 760 ms (about 15% slower), with the same 150 ms invisible hold
  and 420 ms circle-to-band morph. Raise the flourish cap from 60 to 120 fps
  (still limited by display refresh); normal ambient stays at 30 fps. Add a
  tiny 50 ms start delay so the send click's React/DOM commit does not collide
  with the first expansion frame.

## 0.3.3

- Performance and memory pass with no intended visual change:
  - Fix the main welcome-page jank: `attachWordmark.measure()` no longer assigns
    `canvas.width/height` on every animation frame (which reallocated and
    cleared the full backing store 30 times a second). It now resizes only
    when the box or dpr changes.
  - Ambient dot sampling: padded `coverMap`, precomputed per-cell lane /
    tile-row / along-lane lookup tables, incremental over the grid and no
    per-frame `edgeMap`; outlines are derived only for lit glyph cells.
  - Replace per-frame `Map` buckets in the ambient renderer with dense arrays,
    skip whole sampling/paint work while the send ring is in its invisible
    hold phase or the normal band is off-screen, and release temporary tile
    canvas backing stores immediately.
  - Memory: cache only the composer focus-glow bounding box instead of a
    full-viewport canvas, and paint the static welcome resting lattice as the
    hero canvas's CSS radial-gradient background rather than a full-size
    offscreen canvas (also removes a full-screen pattern fill per frame).
- Headless Edge regression harness: ambient+wordmark running together,
  no runtime errors; send flourish still shows expand / 150 ms pause /
  slightly slower contract / morph / normal sweep sequence.

## 0.3.2

- Rework the send-click flourish into the requested order: expand outward
  from the send button first (620 ms, fade out at the far corners), hold
  invisible for 150 ms, then contract back to the button slightly slower
  (720 ms — about 14% slower than expansion). Once the ring hugs the button,
  morph it into the straight diagonal band over 420 ms via an envelope blend
  (the normal band's head passes through the button during the morph), then
  resume the regular sweep after aligning its clock to the morph end.
  Everything still runs at 60 fps during the flourish with quadratic easing.

## 0.3.1

- Fix the choppy send-click burst: render the flourish at 60 fps (the normal
  ambient band stays at 30 fps) and switch gather/explode easing from cubic to
  quadratic, with timing 420 ms + 900 ms. The ring now advances less than its
  own width between frames, avoiding gaps/strobing while keeping the fast
  explosive feel. Lit-dot count stays at or below the normal bright band.

## 0.3.0

- Add a send-click light flourish to the full-screen ambient ripple. A capture
  click listener on the composer's primary Send / Continue button (ignoring
  Stop, busy buttons and reduced-motion mode) anchors a radial burst at the
  click point. The straight diagonal band gives way to a circular dot ring:
  it first contracts quickly from the farthest screen corner into a tight
  enclosure around the send button (380 ms, ease-out cubic), then explodes
  radially outward across the whole viewport (920 ms, ease-out cubic) with a
  smooth fade over its final 18%, after which the regular left-to-right
  diagonal sweep resumes. The radial ring reuses the same dot lattice, warm
  gold centre, 7.6 Hz shutter, contrast and afterglow rules.

## 0.2.12

- Remove the slow brightness wave along the bottom of the blank welcome page:
  delete the `fieldDots` bottom-band lattice, the multi-sine animated field
  brightness and field-ripple loop, plus the now-unused bottom-field ripple
  spawner and its bookkeeping. The static resting dot lattice remains, and the
  wordmark's own breathing, sparkle glints and pointer/click highlights stay.
  The full-screen ambient band is untouched.

## 0.2.11

- Revert the 0.2.10 welcome-page hiding: the full-screen ambient dot lattice,
  slanted DEEPSEEK / HARNESS + whale lanes and straight light band are shown
  on the blank welcome page again, and the ambient loop runs there normally.
- Remove only the sweeping diagonal light-band part of the welcome wordmark's
  own shimmer effect (sweep position, Gaussian band and the tone addition).
  The wordmark itself keeps its slow breathing, sparse warm-gold / cool-white
  sparkle glints, halo/core glint paint, pointer and click ripples, assembly
  and bottom field wave. Full-screen band and its lighting are untouched.

## 0.2.9

- Stop the blank welcome page's dot-matrix wordmark from flashing when the
  full-screen light band sweeps past. Remove the shared ambient-frame state,
  the per-letter flash path buckets, the extra highlight paint pass and all
  corresponding bookkeeping. The wordmark's own shimmer wave, breathing,
  pointer ripples and the full-screen band itself are unchanged.

## 0.2.8

- Add the supplied white whale icon to every slanted background lane as a
  30×22 dot-matrix silhouette. Each lane repeats its word twice, then shows
  the whale in the next letter slot, cycling seamlessly and scrolling with
  the lane's existing alternation. The icon uses the same lighting, edge,
  gold highlight and afterglow rules as the background letters.

## 0.2.7

- Straighten the full-screen light band: remove both travelling sine bends
  and the width pinch, so the band is now a straight diagonal front with a
  constant width. The wordmark's ambient per-letter flash uses the same
  straight-front equation. Speed, flicker rate, colours and layout are
  unchanged.

## 0.2.6

- Slow the full-screen ripple by 25%: speed becomes 0.75× of 0.2.5 and the
  cycle lengthens from 9.5 s to about 12.7 s (12,667 ms). Flicker frequency
  (7.6 Hz), lane layout, colours, glints and afterglow distances stay unchanged.

## 0.2.5

- Double the full-screen ripple's sweep speed: its cycle shortens from 19 s
  to 9.5 s. The high-frequency flicker stays at 7.6 Hz, and lane layout,
  colours, glints and afterglow distances are unchanged.

## 0.2.4

- Double the full-screen ripple's high-frequency flash rate from 3.8 Hz to
  7.6 Hz. This only changes how fast the central band flickers between bright
  and mid exposure; sweep speed, geometry, colour, glints and afterglow are
  unchanged.

## 0.2.3

- Change only the full-screen ripple's lighting to match the hero shimmer:
  warm gold-to-cream pixels now dominate the brightest centre of the ripple
  (up to ~72% warm at the peak), cooling back to whale blue on the shoulders.
- Add scattered small white-hot core glints on the brightest golden/cool
  pixels, echoing the hero wordmark's shimmer sparkles. All geometry, lane
  motion, timing, flicker radius, afterglow levels and settings are unchanged.

## 0.2.2

- Remove the dot-matrix portrait completely: embedded portrait grids, decoder
  helpers, portrait layout, paths, animation, debug hooks and the visible
  `portrait` settings row are gone.
- The blank welcome page now renders only the `deepseek / harness` dot-matrix
  wordmark (plus pointer, field, wave and ambient effects). Its canvas and
  frame registration are renamed from `dwe-whale` / `dot-whale` to
  `dwe-wordmark` / `dot-wordmark`.
- Keep `portrait` only as a hidden legacy config key in the host schema so
  existing profile patches (which may still contain `portrait: false`) load
  without validation errors; the client ignores it completely.
- Keep the slanted background lanes available on the blank welcome page and
  flash the hero wordmark only where the ambient band centre physically
  touches its letter pixels.

## 0.2.1

- Add the optional `ambient` switch: a full-window 6.1 px dot-pixel sweep behind
  the conversation, side tool panes and sidebar buttons. Its density and
  ~2 px dot radius now match the hero `deepseek / harness` dot-matrix wordmark,
  which remains on the blank welcome page. About ten closely packed columns
  of giant upright uppercase `DEEPSEEK` / `HARNESS` letters stack top to bottom
  across the whole background in parallel lanes rising to the right at about
  30° with the glyphs rotated to match; adjacent lanes scroll in opposite
  directions (up-right / down-left) and loop seamlessly. Along-lane letter
  slots are tightened to 0.90em and lanes use a 1.08em normal step (up to 12
  lanes) so the lettering feels dense rather than spread out. Letters stay fully
  dark until swept. During the
  afterglow, an edge pass makes glyph outlines brighter than a dimmer but
  still-visible interior; both keep easing down and disappear with the tail,
  so every sweep reveals them anew. Flicker is limited to a small circle
  (68 px radius) around the band centre: its spatial strength falls smoothly
  and quickly to zero at that edge, so pixels farther out never flicker and
  only decay steadily at a 0.32 afterglow level (well below the band's 0.52
  low phase). Letter pixels use a longer afterglow
  (about 3s) than the narrow band (~1.5s), so the swept letters keep glowing
  outside the band region for several seconds. The band keeps its original
  upper-left-to-lower-right sweep and flashes both ribbon and letters. It is made only of
  lit pixels — no continuous wash or wide painted ribbon. The light is a slim
  S-curved wave (two sine harmonics) that pinches in width and has brighter
  pockets along its path; unlit pixels stay as a barely visible resting
  stipple. One
  shared ~3.8 Hz pulse behind the lattice flips that central flicker zone between 100% and a
  mid-bright 52% low exposure in sync — fast flashing, but the low phase never
  goes dark. Peak
  brightness is confined to a small region at the band centre: the envelope
  is raised to the 1.8 power and both shoulders drop quickly. Letter pixels
  are the main light subject (plain dots only receive a faint lift), so the
  type flashes and leaves the pattern while the surrounding field stays dark.
  Peak alphas are raised to 0.70 dark / 0.46 light for a brighter, steadier
  glow; per-dot variation and brightness pockets are softened so the light
  reads as a cohesive ribbon rather than scattered sparkle.
  Per-pixel transmission adds
  texture. Pixels now have soft buffers on both sides — roughly 0.65s of leading
  rise before the peak, 1.5s trailing afterglow for plain background dots,
  and ~3s for letter pixels. Rest dots use
  a 2 px radius and lit dots 2.02–2.28 px, with alphas balanced to keep the
  flash brightness restrained. A new front crosses
  about every 19 seconds.
- Keep the backdrop in a transparent layer above the active wallpaper and below
  the app, with a static fallback for `prefers-reduced-motion`. No text, hit
  targets or floating panels are covered.
- Keep the giant slanted background lettering on the blank welcome page too.
  The hero `deepseek / harness` wordmark now responds per letter: only dots
  physically under the ambient flash centre flash brightly; untouched letters
  stay still, and after the band passes those dots return to the normal bright
  baseline.
- Share one ambient-aware 68% veil across the stock-theme docked tool grounds
  and global pages, while cards and floating panels stay opaque. Around the
  composer, clear the seat's dark fade and use an opaque raised card with no
  backdrop blur or drop-shadow halo so no black frame is cut out of the field.
- Add a slightly clearer frosted-sidebar veil and clear the sidebar column/root
  grounds while the backdrop is on so the band remains visible in the button
  rail, including on the Cyrene theme.

## 0.2.0

- Split the combined `hero` switch into independent `portrait` and `wordmark`
  switches in the profile schema and sidebar settings sheet.
- Reflow the welcome canvas for each combination: both share one lattice and
  centered pair; either one alone takes the freed space and centres itself;
  both off restores the stock DSH blank home with no custom canvas.
- Kept `hero` as a hidden legacy field so existing profile configs stay valid.

## 0.1.0

- Forked from DeepClear UI 1.3.3 (MIT).
- Added a diagonal gold/blue shimmer sweep and spark glints to the shared
  portrait + wordmark dot lattice.
- Added warm glints to the thinking sphere and warm cores to the caret trail
  and sidebar hover field.
- Re-inked the splash with warm gold accents and changed the live English
  status line to `Radiant focus for …`.
- Repackaged as `champion-shimmer-ui` with its own settings identity, icon,
  title and profile config, leaving the upstream plugin untouched.
