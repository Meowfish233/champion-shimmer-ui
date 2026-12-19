# Champion Shimmer UI

A local DeepSeek Harness appearance plugin that adds a **Champions-inspired
shimmering dot field** to the existing dot-matrix UI. Dark surfaces, quiet
whale-blue accents, and a moving pale-gold gleam with short spark glints.

## What it changes

- **Full-screen pixel shimmer backdrop** — a chunky **7.3 px** dot-pixel field
  spans the whole window behind the conversation, side tool panes and sidebar
  buttons. The live field is rendered on the GPU by a single WebGL2 fragment
  shader; the slanted lane tiles are pre-rasterised once per resize and uploaded
  as RG8 textures (alpha + baked glyph outline flag), and per-frame JS only
  updates time/band/ring/palette uniforms. Its dots are about 2.4–2.7 px in radius (about 30% fewer lit dots
  than the earlier 6.1 px grid), while the `deepseek / harness` dot-matrix
  wordmark on the blank welcome page keeps its own denser 6.1 px grid.
  The whole background is also a giant typographic pixel wall: parallel slanted
  lanes of bold `DEEPSEEK` / `HARNESS` letters rise to the right by about 30°,
  matching the overlay arrows. Each glyph rotates with its lane. Neighbouring
  lanes loop in opposite directions along that slope—one moving up-right, the
  next down-left, alternating—and the word tiles repeat seamlessly. Letters
  stay completely dark before the sweep. Every lane cycles its word twice and
  then carries the supplied white whale icon in the following letter slot, so
  the whale travels with the letters and lights up under the band exactly like
  them. It is rendered from a 30×22 alpha silhouette and rotates with the
  lane's slant. As the band moves from upper left toward lower right, letters and
  ribbon flash together. Flicker is confined to a **68 px radius around the
  band centre** and its strength fades smoothly to zero by that edge; farther
  out pixels never flicker, they only dim steadily. Beyond the flicker circle
  the steady afterglow level is 32% of peak — clearly below the band's 52%
  dimmest phase, so swept pixels visibly step down before fading away. In the
  afterglow the glyph **outlines remain brighter**
  while the **interior is dimmer but still visible**. Letter afterglow is
  decoupled from the narrow band: only letters inside the band flicker with
  it. Once left behind, the flicker blends out and the letter pixels hold a
  steady afterglow for about **1.4 seconds**, easing down to complete darkness
  before the next sweep lights the letters anew. The plain background dots
  around them stay in the narrow band and fade with it.
  The **blank welcome page** also shows this huge slanted letter wall behind
  its original `deepseek / harness` dot-matrix wordmark, and the full-screen
  ambient band keeps running there. On the hero wordmark itself, the sweeping
  diagonal light band has been removed: only its own dot twinkle remains
  (breathing, sparse warm-gold / cool-white sparkle glints, pointer trail and
  click ripples). The slow brightness wave along the bottom of the welcome
  field has also been removed.
  There is no continuous ribbon or gradient fill: a muted blue-gold diagonal
  front exists only because individual pixels light up. It is a slim ribbon
  that stays completely straight with constant width as it travels, with
  brighter pockets of dots rather than one broad, blurred stripe. Peak
  brightness is confined to a small region at the band centre (squared
  envelope); both shoulders fall away quickly. Letters are the main light
  subject inside the band; plain dots outside the lettering only pick up a
  faint hint of the torch. Peak alpha is raised (0.70 dark / 0.46 light) for
  a brighter core; per-dot variation is narrower so the light is cohesive
  rather than scattered. Unlit
  The ripple's lighting now mirrors the wordmark's shimmer: the hottest
  centre turns into warm gold-to-cream pixels (up to about 72% of its dots),
  then cools to whale blue on the shoulders. Unlit
  pixels remain as a barely visible resting stipple, like the gun's display.
  Lit dots use
  the same physical dot volume as the wordmark and swell only slightly at the
  flash centre. A fast (~7.6 Hz) pulse behind the lattice flips only that
  central flicker zone between full and about 52% exposure in sync — bright
  overall, with the low phase staying mid-bright instead of going dark.
  Transmission varies subtly pixel to pixel but all pixels share that clock.
  Pixels begin with a soft leading buffer about 0.65 seconds before the head;
  after it passes, the band itself fades in about 1.5 seconds, while pixels
  that belong to letters keep the longer ~1.4-second afterglow described
  above. A new front crosses roughly every 12.7 seconds. The transparent layer sits above the active
  wallpaper and below the app, so text and controls keep their contrast; the
  frosted sidebar is eased slightly so the pixel sweep remains visible. Around
  the composer the seat is cleared and the card becomes an opaque raised
  surface without a blurred/drop-shadow halo, so the field continues cleanly
  to the card's border instead of showing a dark rectangle around it.
- **Welcome canvas** — the dot-matrix `deepseek` / `harness` wordmark is the
  hero artwork. It has no sweeping diagonal band; it breathes in place and
  individual cells occasionally flare warm white or pale blue as sparkle
  glints, then cool down. Turning the
  `wordmark` switch off restores the stock DSH blank home. Slow twinkle,
  pointer trail, click ripple and halo/core glints animate while it is shown.
- **Send-click burst** — clicking the primary Send / Continue button in the
  composer bursts a glowing circular band outward from the send button very
  fast (760 ms, linear radius so the per-frame step stays bounded). Once it has expanded beyond the screen and faded out, it
  pauses for **150 ms**, then rushes back inward **slightly slower** than the
  expansion (860 ms, linear radius) until it hugs the send button again.
  The circle then smoothly morphs over 420 ms into the straight diagonal
  light band (its head passes through the button) and the regular sweep
  continues. Stop clicks and busy send buttons are ignored, and
  reduced-motion mode skips the flourish. The flourish renders at up to 60 fps
  and uses linear radial travel so the fast ring
  moves smoothly without gaps or strobing; normal ambient runs at 24 fps.
  The burst starts on the frame after the send click's own UI commit, so
  React/message rendering and the first expansion frame never share a frame
  (the startup wait adapts to the UI instead of being a fixed timer).
  For the first 320 ms of the flourish the plugin's own thinking orb /
  `Radiant focus` canvas and effort-field sweep are hidden and paused
  (`html.dc-burst-quiet`), so DSH's message commit and the ring get the main
  thread to themselves; they then start normally.
  During the ~2 s flourish the slanted background lanes stay completely
  **still**; when it ends they resume scrolling from the exact paused
  position with no jump. Because lane glyph coverage is a fixed texture and the
  scroll offset is only a shader uniform, freezing the lanes costs no per-frame
  CPU sampling at all.
- **Startup splash** — the dotted wordmark now rises over a gold/blue field
  with a warm sheen and ring.
- **Radiant focus** — while a turn runs, the 42-dot sphere spins with warm
  highlights on its front hemisphere and the English status line reads
  `Radiant focus for 12s. . .` with a whale-blue light sweep.
- **Composer** — frosted glass, a soft neutral focus ring, and the dotted
  reasoning-level seal. MAX stays whale blue; the other levels print in warm
  ivory in dark mode.
- **Caret trail** — drifting whale-blue afterglow with a pale warm core.
- **Sidebar** — every button lights a clipped dot field under the pointer.
  The nearest dots flare warm gold and a whale-blue rail marks the hovered
  button.
- **Reading & accents** — whale-blue bold runs, calm reading typography,
  muted syntax colours, and blue-family diffs.

The plugin draws no game artwork or logos. The gold/blue glow is a 2D
Canvas/CSS interpretation of the shimmer rhythm, not a copy of the game's 3D
materials or sound effects.

## Settings

The sidebar footer has a **Champion Shimmer UI** button (nine-dot glyph). Its
sheet has sixteen switches, one per feature:

`ambient`, `wordmark`, `field`, `wave`, `ripple`, `thinkingSphere`,
`thinkingLabel`, `glass`, `effortBadge`, `sidebarDots`, `sidebarRail`, `bold`,
`focusRing`, `diff`, `reading`, `code`

Every switch is a volatile profile config field. Changes apply immediately and
persist in the current profile's `cordis.patch.yml`; the Reset button restores
the defaults (all on). `ambient` is the low-glare full-window backdrop; turning
it off returns every region to its theme's original grounds without changing
the other effects. `wordmark` is the only visible hero-artwork switch; legacy
`hero` and `portrait` keys stay hidden only so older profiles still validate
(`portrait` no longer has any rendering code). The `wave` switch owns the
  wordmark's twinkling sparkle glints; turning it off leaves quiet per-dot
  breathing.

## Compatibility & boundaries

Built for DSH `0.3.0-rc.3` (modified as 0.4.1). Like the upstream plugin, it uses documented slots
(`conversation.hero.frame`, `shell.overlay`, `sidebar.footer.action`,
`plugins.bundle.config`), the Theme token override API, and visual overrides
that ride stable `data-*` markers plus some CSS-module class-name fragments.
Those visual hooks are not a guaranteed API: a future DSH release may rename
them and quietly drop a rule. Motion respects `prefers-reduced-motion`; the
ambient WebGL layer stops drawing while the document is hidden, and the other
overlay canvases pause with it. If WebGL2 is unavailable the ambient layer
logs a warning and disables itself instead of falling back to the slow
Canvas2D per-dot renderer.

## Attribution

Local fork of **DeepClear UI 1.3.3** by kunnnn, MIT licensed. Modified for this
workspace with the shimmer, warm highlights, Radiant status copy and refreshed
branding. See [NOTICE.md](NOTICE.md) and [LICENSE](LICENSE).
