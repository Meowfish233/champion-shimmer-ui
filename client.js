/**
 * Champion Shimmer UI — the blank New Session surface.
 *
 * The blank home becomes a dotted composition: the deepseek / harness
 * wordmark, driven by one canvas layer registered into
 * `conversation.hero.frame` (the HOC slot that
 * wraps the Conversation scroll body and reports whether the blank home shows).
 * The layer renders the wrapped `children` unchanged and paints below the
 * content (`z-index: -1`, `pointer-events: none`).
 *
 * It also hides the stock home chrome it replaces: the headline, the brand mark,
 * and the official pixel-whale canvas. A faint `champion-shimmer-ui` signature sits in
 * the page corner while the home is showing.
 *
 * The stylesheet below also carries the accent half in the same bundle:
 * whale-blue bold runs in chat prose, the whale-blue composer focus ring, and the
 * re-inked diff plates. One install, one stylesheet, one place to tune.
 */
window.__ModuleLoader__.load({
  id: 'champion-shimmer-ui',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /* ---------------------------------------------------------- hero wordmark */

    /** Wordmark set in dots on the left: two lines, sampled from live text. */
    const LOCKUP_LINES = ['deepseek', 'harness']
    const LOCKUP_COLUMNS = 140
    const LOCKUP_ROWS = 58

    /** Alpha buckets drawn per frame, so the twinkle costs one fill per level. */
    const LEVELS = 12
    const TAU = Math.PI * 2

    /**
     * Twinkle refresh rate. The field is dense, so the frame budget is kept
     * loose: slow alpha breathing reads the same at 16 fps, and the canvas is
     * only alive while the blank home is on screen.
     */
    const FRAME_MS = 1000 / 30

    /** One dot's cell in CSS pixels: fixed, so dots never scale with the window. */
    const DOT_PITCH = 9

    /** Smallest dot pitch the wordmark may use before it is dropped. */
    const TEXT_MIN_PITCH = 2.8

    /** Wordmark assembly: dots reveal left to right over this long. */
    const ASSEMBLY_MS = 1300

    /** Each line's slice of the assembly, in timeline fractions: line 1 starts
     *  while line 0 is still finishing, so the two never pop at once. */
    const ASSEMBLY_SECOND_LINE = 0.42
    const ASSEMBLY_LINE_SPAN = 0.58

    /** Temporary on-canvas readout used to diagnose layout mismatches. */
    const DEBUG = false

    /** Dot model of the wordmark, built once by rasterising live text. */
    let lockupModel

    /**
     * Rasterise the two wordmark lines with the UI font and reduce them to the
     * same dotted grid the wordmark uses.
     * @returns dots in normalised block space (`u`/`v` 0..1, `a` weight 0..1).
     */
    function lockupDots() {
      if (lockupModel !== undefined) return lockupModel
      const supersample = 4
      const family = '"Segoe UI", system-ui, sans-serif'
      // Display treatment: heavy italic with wide tracking, filled solid. Each
      // line is rasterised on its own canvas, so a descender that crosses the
      // other line's band still belongs to its own colour.
      const style = 'italic 700'
      const probe = document.createElement('canvas').getContext('2d')
      probe.font = `${style} 100px ${family}`
      if ('letterSpacing' in probe) probe.letterSpacing = '6px'
      const width = LOCKUP_COLUMNS * supersample
      const height = LOCKUP_ROWS * supersample
      const widest = Math.max(...LOCKUP_LINES.map(line => probe.measureText(line).width), 1)
      const size = ((width * 0.94) / widest) * 100
      const model = LOCKUP_LINES.map((line, lineIndex) => {
        const big = document.createElement('canvas')
        big.width = width
        big.height = height
        const bigContext = big.getContext('2d')
        bigContext.textAlign = 'left'
        bigContext.textBaseline = 'middle'
        if ('letterSpacing' in bigContext) bigContext.letterSpacing = '6px'
        bigContext.font = `${style} ${size.toFixed(1)}px ${family}`
        bigContext.fillStyle = 'rgba(255, 255, 255, 0.92)'
        bigContext.fillText(line, width * 0.02, height * (0.34 + 0.4 * lineIndex))

        const small = document.createElement('canvas')
        small.width = LOCKUP_COLUMNS
        small.height = LOCKUP_ROWS
        const smallContext = small.getContext('2d')
        smallContext.drawImage(big, 0, 0, LOCKUP_COLUMNS, LOCKUP_ROWS)
        const pixels = smallContext.getImageData(0, 0, LOCKUP_COLUMNS, LOCKUP_ROWS).data
        const dots = []
        for (let index = 0; index < LOCKUP_COLUMNS * LOCKUP_ROWS; index += 1) {
          const alpha = pixels[index * 4 + 3] / 255
          if (alpha < 0.08) continue
          dots.push({
            u: ((index % LOCKUP_COLUMNS) + 0.5) / LOCKUP_COLUMNS,
            v: (Math.floor(index / LOCKUP_COLUMNS) + 0.5) / LOCKUP_ROWS,
            a: Math.min(1, alpha * 1.25),
            phase: Math.random() * TAU,
            speed: 0.5 + Math.random() * 0.8,
          })
        }
        return dots
      })
      lockupModel = model
      return model
    }

    /**
     * Paint the dot-matrix wordmark into a canvas, twinkling in place.
     * @param canvas - the frame canvas sized to the conversation area.
     * @returns disposer that cancels the animation and observers.
     */
    function attachWordmark(canvas) {
      const context = canvas.getContext('2d')
      if (context === null) return () => {}
      const wordmark = lockupDots()
      const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
      let reduced = motion.matches
      const started = performance.now()
      // The reveal clock starts on the first paint that actually has a canvas to draw
      // into, otherwise the animation can finish while the element is still sizing.
      let revealStarted = 0
      let width = 1
      let height = 1
      let dpr = 1
      let frame = 0
      let drawnAt = 0
      let disposed = false
      /** Composer card geometry in canvas coordinates; the composition's bound. */
      let composerLeft = 0
      let composerWidth = 0
      let composerTop = 0
      let composerNode = null
      let lastComposerScan = -Infinity
      const composerObserver = new ResizeObserver(() => { readComposer() })

      /** Re-read the composer card (it mounts with the hero and resizes with it). */
      const readComposer = () => {
        const canvasRect = canvas.getBoundingClientRect()
        // Pick the composer card that actually overlaps this conversation area:
        // hidden or off-screen cards (other panels, mounted shells) must not
        // become the layout bound.
        let node = null
        let rect = null
        for (const candidate of document.querySelectorAll('[data-composer-card]')) {
          const box = candidate.getBoundingClientRect()
          if (box.width < 80 || box.height < 20) continue
          if (box.right <= canvasRect.left || box.left >= canvasRect.right) continue
          if (rect === null || box.width > rect.width) {
            node = candidate
            rect = box
          }
        }
        if (node !== composerNode) {
          composerObserver.disconnect()
          composerNode = node
          if (node !== null) composerObserver.observe(node)
        }
        if (node === null || rect === null) {
          composerLeft = 0
          composerWidth = 0
          composerTop = 0
          return
        }
        composerLeft = rect.left - canvasRect.left
        composerWidth = rect.width
        composerTop = rect.top - canvasRect.top
      }

      /** Last canvas box in viewport coordinates, for pointer hit-testing. */
      let boxLeft = 0
      let boxTop = 0
      let boxWidth = 0
      let boxHeight = 0
      /** Pointer position in canvas coordinates; inactive while outside. */
      let pointerX = -1e6
      let pointerY = -1e6
      let pointerActive = false
      const onPointerMove = (event) => {
        pointerX = event.clientX - boxLeft
        pointerY = event.clientY - boxTop
        pointerActive = pointerX >= 0 && pointerY >= 0 && pointerX <= boxWidth && pointerY <= boxHeight
        if (pointerActive) {
          trail.push({ x: pointerX, y: pointerY, at: performance.now() })
          if (trail.length > 8) trail.shift()
        }
        if (reduced) paint(performance.now())
      }
      const onPointerLeave = () => { pointerActive = false }
      /** Recent pointer samples so the light leaves a short, fading trail. */
      const trail = []
      /** Click ripples: origin plus start time, oldest first. */
      const ripples = []
      const onPointerDown = (event) => {
        const x = event.clientX - boxLeft
        const y = event.clientY - boxTop
        if (x < 0 || y < 0 || x > boxWidth || y > boxHeight) return
        ripples.push({ x, y, at: performance.now() })
        if (ripples.length > 5) ripples.shift()
      }


      const measure = () => {
        const rect = canvas.getBoundingClientRect()
        dpr = Math.min(window.devicePixelRatio || 1, 2)
        width = Math.max(1, rect.width)
        height = Math.max(1, rect.height)
        const pixelWidth = Math.round(width * dpr)
        const pixelHeight = Math.round(height * dpr)
        // Resizing a canvas reallocates its backing store and clears it. Only
        // touch width/height when the box or dpr actually changed; doing this
        // every animation frame was the main source of layout jank and GC churn.
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth
          canvas.height = pixelHeight
        }
        boxLeft = rect.left
        boxTop = rect.top
        boxWidth = width
        boxHeight = height
        // Composer size changes are pushed by its ResizeObserver; a periodic
        // scan (4 Hz) still catches position changes without measuring every
        // animation frame.
        const scanNow = performance.now()
        if (composerNode === null || scanNow - lastComposerScan > 250) {
          lastComposerScan = scanNow
          readComposer()
        }
      }

      /**
       * Draw one frame: the wordmark holds still and its alpha breathes.
       * @param now - frame timestamp.
       */
        let fieldStyleKey = ''
        let bgGlow = null
        let glowX = 0
        let glowY = 0
        let glowW = 0
        let glowH = 0
        let composerFocused = false
        let focusAmount = 0
        let bgKey = ''

        const paint = (now) => {
        frame = 0
        if (disposed || document.hidden) return
        const cfg = dcSettings
        const wantWordmark = cfg === undefined || cfg.wordmark !== false
        if (!wantWordmark) {
          context.setTransform(dpr, 0, 0, dpr, 0, 0)
          context.clearRect(0, 0, width, height)
          frame = requestAnimationFrame(paint)
          return
        }
        if (revealStarted === 0 && width > 200 && height > 200) revealStarted = now
        // The assembly is a short, fast reveal: give it a smoother frame rate
        // than the slow twinkle, then fall back to the cheap cadence.
        const assembling = now - revealStarted < ASSEMBLY_MS + 80
        const interval = (assembling ? 1000 / 60 : FRAME_MS) - 1
        if (!reduced && now - drawnAt < interval) {
          frame = requestAnimationFrame(paint)
          return
        }
        drawnAt = now
        const time = reduced ? 0 : (now - started) / 1000
        const dark = document.body.hasAttribute('data-ds-dark-theme')
        const ink = dark ? '236, 238, 242' : '102, 108, 120'
        // The composer card is the layout's bound: the wordmark is centred on it
        // and can never be wider than the input box.
        const limit = composerWidth > 160 ? composerWidth : width * 0.94
        const originX = composerWidth > 160 ? composerLeft : (width - limit) / 2
        const availW = limit * 0.94
        const bandTop = composerTop > 140 ? composerTop : height * 0.86
        const pitch = Math.min(
          DOT_PITCH,
          availW / LOCKUP_COLUMNS,
          Math.max(1, bandTop - 8) / LOCKUP_ROWS,
        )
        if (pitch < 2.2) {
          context.setTransform(dpr, 0, 0, dpr, 0, 0)
          context.clearRect(0, 0, width, height)
          return
        }
        const blockW = LOCKUP_COLUMNS * pitch
        const blockH = LOCKUP_ROWS * pitch
        const blockX = Math.min(
          Math.max(originX + (limit - blockW) / 2, 6),
          Math.max(6, width - blockW - 6),
        )
        const blockY = Math.max(8, (bandTop - blockH) / 2)
        const lockupRadius = Math.max(0.8, pitch * 0.34)

        // A faint dot field under everything, built on the wordmark's own pitch and
        // ink so the background reads as part of the same printed sheet.
        // Phase the background lattice onto the wordmark's own grid so the field
        // reads as the same printed sheet instead of a second, offset grid.
        // Artwork dots sit at the CENTRES of their cells (blockX + (col + 0.5) * pitch),
        // so the field has to be phased half a cell further: its dots land exactly on
        // the wordmark's dots, like stones on intersections, not inside the squares.
        const phaseX = (((blockX + pitch / 2) % pitch) + pitch) % pitch
        const phaseY = (((blockY + pitch / 2) % pitch) + pitch) % pitch
        const buildKey = pitch.toFixed(3) + '|' + ink + '|' + phaseX.toFixed(3) + '|'
          + phaseY.toFixed(3) + '|' + width + '|' + height + '|' + dpr + '|'
          + (cfg === undefined || cfg.field !== false ? 1 : 0)
        if (buildKey !== bgKey) {
          bgKey = buildKey
          const fieldRadius = Math.max(0.45, pitch * 0.11)

          // The resting field is a regular lattice, so let CSS paint it as the
          // canvas element's repeated radial-gradient background. This avoids a
          // full-viewport backing store and a per-frame full-screen pattern fill.
          const fieldCssKey = buildKey + '|' + (ink)
          if (fieldCssKey !== fieldStyleKey) {
            fieldStyleKey = fieldCssKey
            if (cfg !== undefined && cfg.field === false) {
              canvas.style.backgroundImage = 'none'
            } else {
              const r = fieldRadius
              canvas.style.backgroundImage = 'radial-gradient(circle at 50% 50%, rgba(' + ink + ', 0.1) 0px, rgba(' + ink + ', 0.1) '
                + r.toFixed(3) + 'px, rgba(' + ink + ', 0) ' + (r + 0.85).toFixed(3) + 'px)'
              canvas.style.backgroundSize = pitch.toFixed(3) + 'px ' + pitch.toFixed(3) + 'px'
              canvas.style.backgroundPosition = (phaseX - pitch / 2).toFixed(3) + 'px ' + (phaseY - pitch / 2).toFixed(3) + 'px'
              canvas.style.backgroundRepeat = 'repeat'
            }
          }

          // The focused field: the same lattice, but brighter close to the
            // composer card and fading out with distance, so the click lights the
            // dots around the input rather than the whole page. Cache only the
            // bounding box in which falloff >= 0.03 instead of another full-screen
            // backing store (saves tens of MB at high dpr).
            const cardLeft = composerWidth > 160 ? composerLeft : (width - limit) / 2
            const cardWidthForGlow = composerWidth > 160 ? composerWidth : limit
            const glowRadiusX = Math.max(160, cardWidthForGlow * 0.55)
            const glowRadiusY = Math.max(150, Math.min(height * 0.3, 260))
            const centerX = cardLeft + cardWidthForGlow / 2
            const centerY = composerTop + 8
            const falloffReach = Math.sqrt(-Math.log(0.03) / 2.1)
            glowX = Math.max(0, Math.floor(centerX - glowRadiusX * falloffReach - fieldRadius))
            glowY = Math.max(0, Math.floor(centerY - glowRadiusY * falloffReach - fieldRadius))
            const glowRight = Math.min(width, Math.ceil(centerX + glowRadiusX * falloffReach + fieldRadius))
            const glowBottom = Math.min(height, Math.ceil(centerY + glowRadiusY * falloffReach + fieldRadius))
            glowW = Math.max(0, glowRight - glowX)
            glowH = Math.max(0, glowBottom - glowY)
            bgGlow = null
            if (glowW > 0 && glowH > 0) {
              const glowCanvas = document.createElement('canvas')
              glowCanvas.width = Math.max(1, Math.round(glowW * dpr))
              glowCanvas.height = Math.max(1, Math.round(glowH * dpr))
              const glowContext = glowCanvas.getContext('2d')
              if (glowContext === null) {
                glowW = 0
                glowH = 0
              } else {
                glowContext.setTransform(dpr, 0, 0, dpr, -glowX * dpr, -glowY * dpr)
                const startX = phaseX + Math.ceil((glowX - phaseX) / pitch) * pitch
                const endX = glowX + glowW
                const startY = phaseY + Math.ceil((glowY - phaseY) / pitch) * pitch
                const endY = glowY + glowH
                for (let y = startY; y <= endY; y += pitch) {
                  for (let x = startX; x <= endX; x += pitch) {
                    const dx = (x - centerX) / glowRadiusX
                    const dy = (y - centerY) / glowRadiusY
                    const falloff = Math.exp(-(dx * dx + dy * dy) * 2.1)
                    if (falloff < 0.03) continue
                    glowContext.fillStyle = 'rgba(' + ink + ', ' + (0.3 * falloff).toFixed(3) + ')'
                    glowContext.beginPath()
                    glowContext.arc(x, y, fieldRadius, 0, TAU)
                    glowContext.fill()
                  }
                }
                bgGlow = glowCanvas
              }
          }
        }

        const wordmarkPaths = [[], []]
        for (let level = 0; level < LEVELS; level += 1) {
          wordmarkPaths[0].push(new Path2D())
          wordmarkPaths[1].push(new Path2D())
        }

        // Wordmark assembly: dots light up left to right, with a bright front.
        const assembly = reduced ? 1 : Math.min(1, (now - revealStarted) / ASSEMBLY_MS)
        while (ripples.length > 0 && now - ripples[0].at > 760) ripples.shift()
        const trailNow = trail.filter(sample => now - sample.at < 420)
        const rippleBoost = (x, y) => {
          let best = 0
          for (const ripple of ripples) {
            const age = (now - ripple.at) / 760
            const radius = age * 640
            const dx = x - ripple.x
            const dy = y - ripple.y
            if (dx * dx + dy * dy > (radius + 200) * (radius + 200)) continue
            const distance = Math.sqrt(dx * dx + dy * dy)
            if (Math.abs(distance - radius) > 160) continue
            const band = Math.exp(-Math.pow((distance - radius) / 44, 2))
            best = Math.max(best, band * (1 - age))
          }
          return 1 + 1.25 * best
        }
        const trailBoost = (x, y) => {
          let best = 0
          for (const sample of trailNow) {
            const age = Math.max(0, (now - sample.at) / 420)
            const dx = x - sample.x
            const dy = y - sample.y
            if (Math.abs(dx) > 260 || Math.abs(dy) > 260) continue
            best = Math.max(best, Math.exp(-(dx * dx + dy * dy) / (2 * 95 * 95)) * (1 - age))
          }
          return 1 + 0.95 * best
        }
        // Glints are collected during the same dot pass as the base paths. Only
        // the dots at the peak of their slow sparkle earn a second, brighter pass.
        const glints = []
        const shimmerOn = cfg === undefined || cfg.wave !== false
        const place = (target, dot, x, y, radius, line) => {
          // The wordmark breathes gently; heavier dots hold a steadier level.
          const breathe = reduced ? 0.6 : 0.5 + 0.5 * Math.sin(time * dot.speed + dot.phase)
          const eased = breathe * breathe * (3 - 2 * breathe)
          let tone = dot.a * (0.35 + 0.65 * eased)
          let reveal = 1
          if (assembly < 1) {
            // Whole-word fade: the line rises as one piece, no left-to-right sweep.
            const offset = line === 1 ? ASSEMBLY_SECOND_LINE : 0
            const progress = Math.max(0, Math.min(1, (assembly - offset) / ASSEMBLY_LINE_SPAN))
            const smooth = progress * progress * (3 - 2 * progress)
            if (smooth <= 0.02) return
            tone *= smooth
            reveal = smooth
          }
          if (pointerActive) tone *= trailBoost(x, y)
          tone = Math.min(1, tone * rippleBoost(x, y))
          if (!reduced && shimmerOn) {
            const sparkle = Math.pow(Math.max(0, Math.sin(time * (0.9 + dot.speed * 0.85) + dot.phase * 2.7)), 22)
            const shine = Math.min(1, sparkle * (0.26 + 0.42 * dot.a) * reveal)
            if (shine > 0.5) {
              glints.push({
                x,
                y,
                size: radius * (0.92 + 0.22 * dot.a),
                strength: shine,
                cool: line === 1,
              })
            }
          }
          const level = Math.min(LEVELS - 1, Math.max(0, Math.round(tone * (LEVELS - 1))))
          // Halftone weighting: heavier cells draw slightly larger dots, so the
          // field reads as printed ink rather than a uniform grid.
          const size = radius * (0.82 + 0.36 * dot.a)
          target[level].moveTo(x + size, y)
          target[level].arc(x, y, size, 0, TAU)
        }
        wordmark.forEach((dots, index) => {
          for (const dot of dots) {
            place(
              wordmarkPaths[index],
              dot,
              blockX + dot.u * blockW,
              blockY + dot.v * blockH,
              lockupRadius,
              index,
            )
          }
        })

        context.setTransform(dpr, 0, 0, dpr, 0, 0)
        context.clearRect(0, 0, width, height)
        // The resting field is the canvas element's CSS background; the canvas
        // bitmap itself only carries the animated wordmark and focus glow.
        const focusTarget = composerFocused ? 1 : 0
        focusAmount += (focusTarget - focusAmount) * 0.14
        if (focusAmount > 0.005 && bgGlow !== null && glowW > 0 && glowH > 0) {
          context.save()
          context.globalAlpha = Math.min(1, focusAmount)
          context.drawImage(bgGlow, glowX, glowY, glowW, glowH)
          context.restore()
        }

        const paintGroup = (paths, boost, color) => {
          for (let level = 0; level < LEVELS; level += 1) {
            const alpha = Math.min(1, (0.05 + (level / (LEVELS - 1)) * 0.5) * boost).toFixed(3)
            context.fillStyle = `rgba(${color}, ${alpha})`
            context.fill(paths[level])
          }
        }
        /**
         * Second pass for the gleam: a soft halo followed by a hot core. Warm
         * highlights belong to "deepseek"; "harness" glints in the cool
         * whale-blue family. On the light canvas the same roles become
         * deeper amber and ink-blue so the glow never washes out.
         */
        const paintGlints = () => {
          if (glints.length === 0) return
          const palette = dark
            ? { warm: '255, 211, 132', warmCore: '255, 247, 225', cool: '122, 170, 255', coolCore: '214, 235, 255', halo: 0.28, core: 0.9, blend: 'lighter' }
            : { warm: '166, 98, 12', warmCore: '96, 56, 8', cool: '40, 98, 172', coolCore: '20, 66, 126', halo: 0.2, core: 0.82, blend: 'source-over' }
          context.save()
          context.globalCompositeOperation = palette.blend
          // Halo pass.
          for (const glint of glints) {
            context.globalAlpha = palette.halo * glint.strength
            context.fillStyle = `rgb(${glint.cool ? palette.cool : palette.warm})`
            context.beginPath()
            context.arc(glint.x, glint.y, glint.size * 2.3, 0, TAU)
            context.fill()
          }
          // Core pass; draw every halo first so no core is dimmed by a neighbour.
          for (const glint of glints) {
            context.globalAlpha = Math.min(1, palette.core * glint.strength)
            context.fillStyle = `rgb(${glint.cool ? palette.coolCore : palette.warmCore})`
            context.beginPath()
            context.arc(glint.x, glint.y, glint.size * (1.04 + 0.28 * glint.strength), 0, TAU)
            context.fill()
          }
          context.restore()
        }
        paintGroup(wordmarkPaths[0], dark ? 1 : 1.2, ink)
        paintGroup(wordmarkPaths[1], dark ? 1 : 1.2, '122, 170, 255')
        paintGlints()
        if (DEBUG) {
          context.fillStyle = '#ff5555'
          context.font = '12px monospace'
          const readout = [
            'pitch=' + pitch.toFixed(2) + ' limit=' + limit.toFixed(0) + ' composerTop=' + composerTop.toFixed(0),
            'canvas=' + width.toFixed(0) + 'x' + height.toFixed(0) + ' dpr=' + dpr,
            'block=' + blockW.toFixed(0) + 'x' + blockH.toFixed(0)
              + ' @ ' + blockX.toFixed(0) + ',' + blockY.toFixed(0),
          ]
          readout.forEach((line, index) => context.fillText(line, 12, 20 + index * 16))
          context.strokeStyle = '#ff5555'
          context.strokeStyle = '#5599ff'
          context.strokeRect(blockX, blockY, blockW, blockH)
        }
        if (!reduced) frame = requestAnimationFrame(paint)
      }

      const observer = new ResizeObserver(() => {
        measure()
        if (reduced) paint(performance.now())
      })
      observer.observe(canvas)
      /** Focus inside the composer card lights the field around it. */
      const onFocusChange = () => {
        const active = document.activeElement
        composerFocused = active !== null && active !== document.body
          && typeof active.closest === 'function'
          && active.closest('[data-composer-card]') !== null
      }
      window.addEventListener('focusin', onFocusChange, { passive: true })
      window.addEventListener('focusout', onFocusChange, { passive: true })
      window.addEventListener('pointermove', onPointerMove, { passive: true })
      window.addEventListener('pointerleave', onPointerLeave, { passive: true })
      window.addEventListener('pointerdown', onPointerDown, { passive: true })
      const refresh = () => {
        if (disposed) return
        cancelAnimationFrame(frame)
        frame = 0
        if (!document.hidden) frame = requestAnimationFrame(paint)
      }
      const onMotion = () => { reduced = motion.matches; refresh() }
      const themeObserver = new MutationObserver(refresh)
      themeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
      const unsubscribeSettings = dcSubscribeSettings(refresh)
      motion.addEventListener('change', onMotion)
      document.addEventListener('visibilitychange', refresh)
      measure()
      refresh()

      return () => {
        disposed = true
        unsubscribeSettings()
        themeObserver.disconnect()
        motion.removeEventListener('change', onMotion)
        document.removeEventListener('visibilitychange', refresh)
        cancelAnimationFrame(frame)
        observer.disconnect()
        composerObserver.disconnect()
        window.removeEventListener('focusin', onFocusChange)
        window.removeEventListener('focusout', onFocusChange)
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('pointerleave', onPointerLeave)
        window.removeEventListener('pointerdown', onPointerDown)
      }
    }

    /**
     * Frame layer for the blank home: paint the dot-matrix wordmark below the content and
     * pass the wrapped scroll body through untouched.
     * @param props - the home flag and the wrapped Conversation body.
     * @returns the layout-neutral frame.
     */
    function HeroFrame({ hero, children }) {
      const { values } = useDcSettings()
      // Turning the wordmark off restores the stock DSH blank home untouched.
      const show = hero === true && values.wordmark !== false
      const canvasRef = React.useRef(null)
      React.useEffect(() => {
        const canvas = canvasRef.current
        if (!show || canvas === null) return undefined
        return attachWordmark(canvas)
      }, [show])
      return h('div', { className: 'dwe-frame' },
        show ? h('div', { key: 'sign', className: 'dwe-sign' }, 'champion-shimmer-ui') : null,
        show ? h('canvas', { key: 'wordmark', ref: canvasRef, className: 'dwe-wordmark', 'aria-hidden': 'true' }) : null,
        children)
    }


    /* ---------------------------------------------------------------- styles */

const CSS = `
/* Hero frame layer: layout-neutral wrapper (display: contents keeps the wrapped
   scroll body a direct flex item) plus one canvas that sits above the
   Conversation background and below its content. */
.dwe-frame {
  display: contents;
}
.dwe-wordmark {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
}

/* One whale on the blank home: the official pixel whale would otherwise sit
   behind this dot field, so its canvas is hidden. It keeps its slot layer and
   still renders the wrapped content; only its artwork is suppressed. */
:root:has(canvas.dwe-wordmark) [data-home-whale] {
  display: none !important;
}

/* Blank-home headline: drop the headline copy and the brand mark
   beside it, leaving the dot wordmark alone above the composer. The title group
   is a CSS-module class (matched by its local name inside the hash, scoped by
   the headline ancestor); the mark is the hero's own brand slot, matched by its
   public slot key. If upstream renames either hook the rule simply stops
   applying. */
:root:has(canvas.dwe-wordmark) [class*="headline"] [class*="titleGroup"],
:root:has(canvas.dwe-wordmark) [data-slot="conversation.hero.brand.mark"] {
  display: none !important;
}


/* Product signature: only while the blank home is on screen, because the
   element lives inside the hero frame layer. */
.dwe-sign {
  position: fixed;
  right: 14px;
  bottom: 10px;
  z-index: 2147483000;
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--dsw-alias-label-tertiary);
  opacity: 0.28;
  pointer-events: none;
  user-select: none;
}

/* ------------------------------------------------------------------ accents */

/* Composer focus: the shipped 0.5px hairline turns whale blue and an inset ring
   thickens the edge. The inset shadow follows the card radius and costs no
   layout, and a focused draft editor is the only trigger — toolbar buttons
   inside the card keep the resting look. */
/* Frosted composer, but only where something interesting runs behind it: while a
   Session is open the messages scroll under the card, so glass reads as glass. On
   the blank home the card sits on flat dotted paper, where translucency only muddies
   the surface — there it keeps the shipped solid background. */
/* On the blank home the card must be fully opaque: the shipped menu surface is
   slightly translucent, so the wave field behind it would show through the card as
   moving light bands. */
/* The blank home keeps the card solid only when frosting is switched off. */
:root.dc-off-glass body:has(canvas.dwe-wordmark) [data-composer-card] {
  background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1));
}

:root:not(.dc-off-glass) [data-composer-card] {
  /* Much more translucent than the host surface, with a stronger blur and a touch of
     saturation: the frosted look only reads if the backdrop is actually visible. */
  background:
    linear-gradient(
      180deg,
      color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent),
      color-mix(in srgb, var(--dsw-alias-label-primary) 2%, transparent) 42%,
      transparent
    ),
    color-mix(in srgb, var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1)) 54%, transparent);
  -webkit-backdrop-filter: blur(26px) saturate(1.25);
  backdrop-filter: blur(26px) saturate(1.25);
}

/* Composer focus: a soft whale-blue ring fades in under the card's own hairline
   instead of recolouring it (a rebinding token switches instantly and reads as a
   pop). Both states declare the same shadow layers so the transition interpolates
   every layer, and the easing starts quickly and settles slowly. */
/* Focus ring in light grey: the composer is a text surface, so the highlight stays
   neutral and the accent colour is reserved for content. */
:root {
  --dc-focus-ink: 124, 128, 136;
}

body[data-ds-dark-theme] {
  --dc-focus-ink: 224, 226, 232;
}

:root:not(.dc-off-focusring) [data-composer-card] {
  box-shadow:
    var(--dsw-elevation-soft),
    inset 0 0 0 1px rgba(var(--dc-focus-ink), 0),
    0 0 0 0 rgba(var(--dc-focus-ink), 0),
    0 0 12px 0 rgba(var(--dc-focus-ink), 0),
    0 0 32px 2px rgba(var(--dc-focus-ink), 0);
  transition: box-shadow 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

:root:not(.dc-off-focusring) [data-composer-card]:has(:is([contenteditable="true"], [role="textbox"], textarea):focus) {
  box-shadow:
    var(--dsw-elevation-soft),
    inset 0 0 0 1.2px rgba(var(--dc-focus-ink), 0.92),
    0 0 0 3px rgba(var(--dc-focus-ink), 0.12),
    0 0 14px 1px rgba(var(--dc-focus-ink), 0.22),
    0 0 40px 6px rgba(var(--dc-focus-ink), 0.1);
}

/* --------------------------------------------------- frame-wide ambient layer */
.dc-overlay {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  display: block;
  pointer-events: none;
}

/* ---------------------------------------- full-screen dot-matrix atmosphere */
/* A transparent layer below the application. There is no painted ribbon or
   background wash: every bit of moving light belongs to an individual dot
   pixel. Off pixels remain as a barely visible resting stipple, as on the gun
   display; lit pixels flicker, then dim smoothly back to that unlit state. */
.dc-atmosphere {
  --dc-atmo-rest: rgba(48, 99, 176, 0.015);
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
  /* A viewport-sized body child must not subtract the native window drag map. */
  -webkit-app-region: initial !important;
  app-region: initial !important;
}

body[data-ds-dark-theme] .dc-atmosphere {
  --dc-atmo-rest: rgba(139, 185, 255, 0.018);
}

.dc-atmosphere::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image: radial-gradient(circle at 3.65px 3.65px, var(--dc-atmo-rest) 2.4px, transparent 2.9px);
  background-size: 7.3px 7.3px;
  background-position: 0 0;
}

.dc-atmosphere-canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

:root.dc-off-ambient .dc-atmosphere {
  display: none;
}

/* The active Cyrene skin gives the frame a frosted sidebar. Let the travelling
   field show through that veil a little more, without changing the theme's
   colours or touching the near-opaque composer and floating panels. */
:root:not(.dc-off-ambient) body[data-dsh-cyrene][data-cyrene-skin='on'] [data-slot='sidebar'],
:root:not(.dc-off-ambient) body[data-dsh-cyrene][data-cyrene-skin='on'] [data-slot='sidebar.settings'] {
  background: linear-gradient(180deg, rgba(255, 250, 253, 0.68), rgba(255, 244, 250, 0.60));
}

:root:not(.dc-off-ambient) body[data-dsh-cyrene][data-cyrene-skin='on'][data-ds-dark-theme] [data-slot='sidebar'],
:root:not(.dc-off-ambient) body[data-dsh-cyrene][data-cyrene-skin='on'][data-ds-dark-theme] [data-slot='sidebar.settings'] {
  background: linear-gradient(180deg, rgba(40, 25, 40, 0.70), rgba(30, 18, 30, 0.64));
}

/* The sidebar column and its component carry their own fills as well. Clear
   those grounds while the field is on, on both stock and Cyrene skins; the
   Cyrene veil above stays in place (at a slightly clearer opacity, above). */
:root:not(.dc-off-ambient) body [class*='sidebarCol'],
:root:not(.dc-off-ambient) body [data-slot='sidebar'] > * {
  background: transparent !important;
}

/* On the stock theme only the full-column grounds are cleared; cards, code,
   menus and dialogs keep their own opaque surfaces. The Cyrene skin already
   publishes transparent base tokens, so these fallbacks stay out of its way. */
:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) :has(> [data-shell-overlay]),
:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) :has(> [data-shell-overlay])::before,
:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) [class*='centerCol'],
:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) [class*='rightbarCol'],
:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) [class*='bottomRow'],
:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) div[data-phase]:has([data-conversation-content]),
:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) [data-dockkit-host='dock'] > [class*='tabHost'],
:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) [data-dockkit-empty],
:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) [data-global-panel] > * {
  background: transparent !important;
}

/* Keep the stock theme's token-based tool/page grounds in the same atmosphere:
   they become a light veil over the shared base colour, so the dots and band
   also pass behind workspace files, terminal/source viewers and global pages,
   while individual cards and controls keep their own fills. */
body:not([data-cyrene-skin='on']) {
  --dc-atmo-page-base: var(--dsw-alias-bg-base);
}

:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) [data-dockkit-host='dock'],
:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) [data-global-panel] {
  --dsw-alias-bg-base: color-mix(in srgb, var(--dc-atmo-page-base) 68%, transparent);
}

/* Never leave the composer seat's stock dark fade as a dim rectangle over the
   pixel field. The field stays continuous right up to the card's own edge. */
:root:not(.dc-off-ambient) [data-composer-seat] {
  background: transparent !important;
}

/* Give the composer a clean opaque raised surface while the field is on:
   no blurred dots showing through the toolbar, and no large drop-shadow halo
   cutting a black frame out of the background. The plugin's inset focus ring
   remains untouched. */
:root:not(.dc-off-ambient) body:not([data-cyrene-skin='on']) [data-composer-card] {
  --dsw-elevation-soft: 0 0 0 0 transparent !important;
  background: var(--dsw-alias-bg-layer-1, var(--dc-atmo-page-base)) !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}

@media (prefers-reduced-motion: reduce) {
  .dc-atmosphere {
    opacity: 0.88;
  }
}

/* Background tab: the infinite effort-field sweep would otherwise keep
   repainting its background-position even though canvases/rAF are stopped. */
html.dc-runtime-idle [data-composer-card].dc-effort-on::before,
html.dc-runtime-idle [data-composer-card].dc-effort-on::after {
  animation-play-state: paused !important;
}

/* The first ~320 ms after a real send click belong to DSH's message commit
   and the expanding ring. Keep our own thinking orb and effort sweep out of
   paint/rAF during that window, then let them start normally. */
html.dc-burst-quiet .dc-thinking-overlay {
  display: none !important;
}
html.dc-burst-quiet [data-composer-card].dc-effort-on::before,
html.dc-burst-quiet [data-composer-card].dc-effort-on::after {
  display: none !important;
}

/* ------------------------------------------- composer stats in the button row */
.dc-stats {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-right: 2px;
  color: var(--dsw-alias-label-tertiary);
  font-size: var(--dsh-content-font-size-secondary, 12px);
  font-variant-numeric: tabular-nums;
  line-height: 20px;
  white-space: nowrap;
  user-select: none;
}

.dc-stats-item {
  opacity: 0.85;
}


/* ---------------------------------------------- reasoning effort celebration */
body[data-ds-dark-theme] {
  --dc-effort-field: rgba(255, 222, 164, 0.78);
  --dc-effort-ink: rgba(255, 235, 191, 0.96);
  --dc-effort-glow: rgba(255, 208, 128, 0.62);
  --dc-shimmer: #ffe3a6;
  --dc-shimmer-hot: #fff7e1;
}

body:not([data-ds-dark-theme]) {
  --dc-effort-field: rgba(112, 78, 30, 0.52);
  --dc-effort-ink: rgba(92, 57, 14, 0.94);
  --dc-effort-glow: rgba(150, 99, 32, 0.42);
  --dc-shimmer: #9a5b0b;
  --dc-shimmer-hot: #6e4108;
}

[data-composer-card] {
  position: relative;
  /* Own stacking context so the field can paint above the card surface but below its
     content without touching the host's children. */
  isolation: isolate;
}

[data-composer-card].dc-effort-on::before {
  content: '';
  position: absolute;
  left: 13%;
  right: 13%;
  bottom: 1px;
  height: 40px;
  z-index: -1;
  pointer-events: none;
  border-radius: 10px;
  opacity: 0.42;
  /* Two vertical highlight bars travel from the middle outwards while the model
     thinks; the third layer is the dot print itself. */
  background-image: linear-gradient(
      90deg,
      transparent 0%,
      var(--dc-effort-glow) 50%,
      transparent 100%
    ),
    linear-gradient(
      90deg,
      transparent 0%,
      var(--dc-effort-glow) 50%,
      transparent 100%
    ),
    radial-gradient(
      circle at 1px 1px,
      var(--dc-effort-field) 0.9px,
      transparent 1.15px
    );
  background-size: 0% 100%, 0% 100%, 4px 4px;
  background-repeat: no-repeat, no-repeat, repeat;
  background-position: 50% 50%, 50% 50%, 0 0;
  /* Fade the field out towards both edges so it reads as depth, not a band. */
  -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 26%, #000 74%, transparent 100%);
  mask-image: linear-gradient(90deg, transparent 0%, #000 26%, #000 74%, transparent 100%);
  clip-path: inset(0 50% 0 50%);
  animation: dc-effort-open 800ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

[data-composer-card].dc-effort-on::after {
  content: attr(data-dc-effort);
  position: absolute;
  left: 0;
  right: 0;
  bottom: 3px;
  height: 40px;
  z-index: 2;
  pointer-events: none;
  text-align: center;
  font: italic 900 30px / 40px "Segoe UI", system-ui, sans-serif;
  letter-spacing: 0.08em;
  background-image: radial-gradient(
    circle at 1px 1px,
    var(--dc-effort-ink) 0.95px,
    transparent 1.15px
  );
  background-size: 3px 3px;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  opacity: 0;
  /* The shadow follows the dot alpha, so the word carries a soft halo. */
  filter:
    drop-shadow(0 0 5px rgba(255, 255, 255, 0.4))
    drop-shadow(0 0 16px rgba(255, 255, 255, 0.2));
  animation: dc-effort-word 620ms 740ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

[data-composer-card].dc-effort-max::after {
  background-image: radial-gradient(
    circle at 1px 1px,
    var(--dc-accent) 0.95px,
    transparent 1.15px
  );
  filter:
    drop-shadow(0 0 6px rgba(122, 170, 255, 0.75))
    drop-shadow(0 0 20px rgba(122, 170, 255, 0.45));
}

body:has([data-chat-running]) [data-composer-card].dc-effort-on::before {
  animation:
    dc-effort-open 800ms cubic-bezier(0.22, 1, 0.36, 1) forwards,
    dc-effort-spread 2.2s 900ms ease-out infinite;
}

@keyframes dc-effort-open {
  from { clip-path: inset(0 50% 0 50%); }
  to { clip-path: inset(0 0 0 0); }
}

@keyframes dc-effort-word {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes dc-effort-spread {
  0% {
    background-size: 12% 100%, 12% 100%, 4px 4px;
    background-position: 50% 50%, 50% 50%, 0 0;
  }
  100% {
    background-size: 12% 100%, 12% 100%, 4px 4px;
    background-position: 0% 50%, 100% 50%, 0 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  [data-composer-card].dc-effort-on::before,
  [data-composer-card].dc-effort-on::after,
  body:has([data-chat-running]) [data-composer-card].dc-effort-on::before {
    animation: none;
    clip-path: inset(0 0 0 0);
    opacity: 1;
  }
}




/* ------------------------------------------------------------- startup splash */
.dc-splash {
  position: fixed;
  inset: 0;
  z-index: 2147483600;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #050507;
  pointer-events: none;
  animation: dc-splash-out 460ms 1860ms cubic-bezier(0.4, 0, 1, 1) forwards;
  contain: strict;
}

/* Compositor-only animation: every property below is opacity or transform. */
.dc-splash-grid {
  position: absolute;
  inset: -2px;
  background-image: radial-gradient(circle at 1px 1px, rgba(186, 196, 214, 0.5) 0.9px, transparent 1.15px);
  background-size: 18px 18px;
  opacity: 0;
  will-change: opacity;
  animation: dc-splash-grid-in 620ms 60ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.dc-splash-ring {
  position: absolute;
  width: 108vmax;
  height: 108vmax;
  border: 1px solid rgba(238, 201, 132, 0.6);
  border-radius: 50%;
  opacity: 0;
  transform: scale(0.08);
  will-change: transform, opacity;
  animation: dc-splash-ring 900ms 60ms cubic-bezier(0.16, 0.84, 0.36, 1) forwards;
}

.dc-splash-mark {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.08em;
  overflow: hidden;
}

.dc-splash-line {
  display: block;
  font: 800 clamp(38px, 7.8vw, 108px) / 1.14 "Segoe UI", system-ui, sans-serif;
  letter-spacing: 0.09em;
  color: transparent;
  background-size: 5px 5px;
  -webkit-background-clip: text;
  background-clip: text;
  opacity: 0;
  transform: translate3d(0, 14px, 0) scale(0.985);
  will-change: transform, opacity;
  animation: dc-splash-line 760ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  filter: drop-shadow(0 0 18px rgba(255, 208, 120, 0.18));
}

.dc-splash-deepseek {
  background-image: radial-gradient(circle at 1px 1px, #ffe4aa 1.1px, transparent 1.35px);
}

.dc-splash-harness {
  background-image: radial-gradient(circle at 1px 1px, #7aaaff 1.1px, transparent 1.35px);
  animation-delay: 170ms;
}

.dc-splash-sheen {
  position: absolute;
  top: -10%;
  bottom: -10%;
  left: 0;
  width: 34%;
  background: linear-gradient(
    90deg,
    rgba(255, 232, 178, 0) 0%,
    rgba(255, 236, 190, 0.58) 50%,
    rgba(255, 232, 178, 0) 100%
  );
  opacity: 0;
  transform: translate3d(-120%, 0, 0);
  will-change: transform, opacity;
  animation: dc-splash-sheen 820ms 1080ms cubic-bezier(0.4, 0, 0.6, 1) forwards;
}

.dc-splash-veil {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 50% 46%, rgba(0, 0, 0, 0) 38%, rgba(0, 0, 0, 0.62) 100%),
    linear-gradient(180deg, rgba(0, 0, 0, 0.5) 0%, rgba(0, 0, 0, 0) 26%);
}

@keyframes dc-splash-grid-in {
  to { opacity: 0.55; }
}

@keyframes dc-splash-ring {
  0% { opacity: 0; transform: scale(0.08); }
  30% { opacity: 0.5; }
  100% { opacity: 0; transform: scale(1.15); }
}

@keyframes dc-splash-line {
  to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
}

@keyframes dc-splash-sheen {
  0% { opacity: 0; transform: translate3d(-120%, 0, 0); }
  20% { opacity: 0.9; }
  100% { opacity: 0; transform: translate3d(300%, 0, 0); }
}

@keyframes dc-splash-out {
  to { opacity: 0; visibility: hidden; }
}

@media (prefers-reduced-motion: reduce) {
  .dc-splash,
  .dc-splash-grid,
  .dc-splash-ring,
  .dc-splash-line,
  .dc-splash-sheen {
    animation: none;
    opacity: 1;
    transform: none;
  }
}

/* ------------------------------------------------------------ settings page */
.dc-set {
  max-width: 720px;
  padding: 4px 2px 24px;
  color: var(--dsw-alias-label-primary);
  font-synthesis: none;
}

.dc-set-group {
  margin: 0 0 22px;
  padding: 0 0 6px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}

.dc-set-group:last-of-type {
  border-bottom: 0;
}

.dc-set-group-title {
  margin: 0 0 6px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.dc-set-row {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 0;
}

.dc-set-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
}

.dc-set-label {
  font-size: 14px;
  line-height: 1.4;
}

.dc-set-desc {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 1.45;
}

/* The control is an SVG capsule with a drawn circle knob, so the track ends are
   exact semicircles and the knob is an exact circle at any zoom. */
.dc-switch {
  flex: none;
  display: inline-flex;
  padding: 0;
  border: 0;
  border-radius: 14px;
  background: transparent;
  cursor: pointer;
}

.dc-switch:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, #7aaaff);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .dc-switch svg rect,
  .dc-switch svg g,
  .dc-switch svg circle {
    transition: none !important;
  }
}

.dc-set-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 8px;
}

.dc-set-reset {
  padding: 7px 14px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.dc-set-reset:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.1));
}

.dc-set-note {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

/* -------------------------------------------------------- sidebar entry + sheet */
.dc-foot {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.dc-foot-button {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 7px 10px;
  border: 0;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
}

.dc-foot-dots {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
}

.dc-foot-button > :not(.dc-foot-dots) {
  position: relative;
  z-index: 1;
}

.dc-foot-button:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.1));
  color: var(--dsw-alias-label-primary);
}

.dc-foot-button:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, #7aaaff);
  outline-offset: 1px;
}

.dc-foot-label {
  overflow: hidden;
  text-overflow: ellipsis;
}

.dc-sheet-root {
  position: fixed;
  inset: 0;
  z-index: 2147483001;
}

.dc-sheet-scrim {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.28);
}

.dc-sheet-panel {
  position: absolute;
  left: 14px;
  bottom: 78px;
  width: min(420px, calc(100vw - 28px));
  max-height: min(72vh, 640px);
  display: flex;
  flex-direction: column;
  border: 0;
  border-radius: 20px;
  /* Opaque on purpose: a raised surface layered over the base colour, so the panel is
     always solid and always uses the app's own palette instead of a hand-picked grey. */
  background-color: var(--dsw-alias-bg-base, #f6f6f8);
  background-image: linear-gradient(
    var(--dsw-alias-bg-layer-1, transparent),
    var(--dsw-alias-bg-layer-1, transparent)
  );
  box-shadow: var(--dsw-elevation-panel, 0 18px 48px rgba(0, 0, 0, 0.42));
  overflow: hidden;
  animation: dc-sheet-in 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes dc-sheet-in {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

.dc-sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}

.dc-sheet-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.dc-sheet-close {
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font-size: 18px;
  line-height: 1;
  padding: 2px 6px;
  border-radius: 6px;
  cursor: pointer;
}

.dc-sheet-close:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.1));
  color: var(--dsw-alias-label-primary);
}

.dc-sheet-body {
  padding: 4px 16px 8px;
  overflow-y: auto;
}

@media (prefers-reduced-motion: reduce) {
  .dc-sheet-panel { animation: none; }
}
/* champion-shimmer reading:start */
/* Champion Shimmer reading: semantic hooks only; never animate streamed text. */
body {
  --dc-accent: var(--dsw-alias-link);
  --dc-focus: color-mix(in srgb, var(--dc-accent) 18%, transparent);
}

:root:not(.dc-off-reading) [data-chat-flow-kind="assistant-step"]:not([data-chat-group-part="reasoning"]) :is(p, li) {
  line-height: 1.85;
  text-wrap: pretty;
}
:root:not(.dc-off-reading) [data-chat-flow-kind="assistant-step"] :is(h1, h2, h3, h4) {
  color: var(--dsw-alias-label-primary);
  letter-spacing: -0.015em;
  line-height: 1.45;
  text-wrap: balance;
}
:root:not(.dc-off-reading) [data-chat-flow-kind="assistant-step"] :is(h2, h3) {
  padding-block-start: 0.25em;
}
:root:not(.dc-off-reading) [data-chat-flow-kind="assistant-step"] blockquote {
  border-inline-start: 2px solid color-mix(in srgb, var(--dc-accent) 38%, transparent);
  padding-inline-start: 1em;
  color: var(--dsw-alias-label-secondary);
}
:root:not(.dc-off-reading) [data-chat-flow-kind="assistant-step"] :is(p, li) > code {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
  border-radius: 4px;
  padding: 0.12em 0.35em;
}
:root:not(.dc-off-code) [data-chat-flow-kind="assistant-step"] pre {
  font-variant-ligatures: none;
  tab-size: 2;
}
/* Sidebar brand: the whale mark and the product name carry a quiet halo so they read as
   part of the same light as the accent. */
[data-slot="sidebar.brand.mark"] {
  filter:
    drop-shadow(0 0 5px color-mix(in srgb, var(--dc-accent) 50%, transparent))
    drop-shadow(0 0 16px color-mix(in srgb, var(--dc-accent) 26%, transparent));
}

[data-slot="sidebar.brand.name"] {
  text-shadow:
    0 0 1px color-mix(in srgb, var(--dc-accent) 42%, transparent),
    0 0 9px color-mix(in srgb, var(--dc-accent) 34%, transparent),
    0 0 22px color-mix(in srgb, var(--dc-accent) 18%, transparent);
}

/* User messages carry a whale-blue halo: a hairline ring plus two soft halos. */
[data-message-bubble] {
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--dc-accent) 52%, transparent),
    0 0 14px 1px color-mix(in srgb, var(--dc-accent) 22%, transparent),
    0 0 38px 8px color-mix(in srgb, var(--dc-accent) 10%, transparent);
}

/* The user bubble's halo is intentionally larger than its message row. Some
   themes apply content-visibility:auto to every [data-chat-flow-key]; the
   implied paint containment clips that round halo to a hard rectangular plate.
   Keep user/steering rows fully painted and clear any rectangular row ground,
   so only the rounded bubble and its halo remain visible. */
body [data-chat-flow-key][data-chat-flow-kind="user"],
body [data-chat-flow-key][data-chat-flow-kind="steering"] {
  content-visibility: visible !important;
  contain: none !important;
  background: transparent !important;
}

/* Selected conversation: a flat black plate in dark theme instead of the host's
   translucent hover fill. */
body[data-ds-dark-theme] [class*="_sessionRow"][class*="_selected"] {
  background-color: #0d0d10;
}

body:not([data-ds-dark-theme]) [class*="_sessionRow"][class*="_selected"] {
  background-color: #e9e9ec;
}

:root:not(.dc-off-bold) [data-chat-flow-kind="assistant-step"] :is(p, li, td, blockquote) :is(strong, b) {
  color: var(--dc-accent);
  /* A soft halo so the accent reads as light rather than paint. */
  text-shadow:
    0 0 1px color-mix(in srgb, var(--dc-accent) 55%, transparent),
    0 0 8px color-mix(in srgb, var(--dc-accent) 42%, transparent),
    0 0 20px color-mix(in srgb, var(--dc-accent) 22%, transparent);
}
:root:not(.dc-off-thinkinglabel) [data-chat-running] [class*="_runningText"] {
  opacity: 0;
}
:root:not(.dc-off-thinkingsphere) [data-chat-running] [class*="_runningIcon"] {
  display: none;
}

/* Compact figures leave submit reachable in a narrow composer. */
.dc-stats {
  gap: 10px;
  font-size: 11px;
  letter-spacing: 0.015em;
  font-variant-numeric: tabular-nums;
}
.dc-stats-label {
  margin-inline-end: 4px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 9px;
  letter-spacing: 0.06em;
}
.dc-stats-item { color: var(--dsw-alias-label-secondary); }
@media (max-width: 640px) {
  .dc-stats-label { display: none; }
  .dc-stats { gap: 6px; }
}
@media (max-width: 420px) {
  .dc-stats-output { display: none; }
}
.dc-switch:disabled { cursor: default; opacity: 0.48; }
.dc-set-reset:disabled { cursor: default; opacity: 0.48; }
.dc-settings-status {
  margin: 0 0 16px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.dc-settings-status[role="alert"] { color: var(--dsw-alias-state-error-primary); }
@media (prefers-reduced-motion: reduce) {
  .dc-sheet-panel, .dc-sheet-scrim { animation: none; }
  [data-composer-card] { transition: none !important; }
}

/* champion-shimmer reading:end */
`

    /* champion-shimmer indicator:start */
    /**
     * Dot sphere and English status label.
     *
     * The host text keeps the real clock, so we read the elapsed seconds out of it and
     * redraw both the words and a sweeping highlight on our own overlay canvas. The host
     * label is hidden by `reading.css` while this is on; turning it off restores the host
     * row untouched and only parks the sphere to the left of the visible text.
     */
    function DcOverlay() {
      const canvasRef = React.useRef(null)
      const settings = useDcSettings()
      const sphereOn = settings.values.thinkingSphere !== false
      const labelOn = settings.values.thinkingLabel !== false
      React.useEffect(() => {
        const canvas = canvasRef.current
        if (!canvas) return
        const context = canvas.getContext('2d')
        if (!context) return
        const motion = matchMedia('(prefers-reduced-motion: reduce)')
        // Wall clock anchor. The host may remount its row on every tick, so an element
        // keyed start time resets constantly; a single anchor survives those remounts
        // and is dropped as soon as the row leaves the document.
        const clock = { since: 0 }
        let frame = 0
        let stopped = false
        const clear = () => context.clearRect(0, 0, canvas.width, canvas.height)

        // The hidden host text cannot be trusted for the clock (its digits are not the
        // elapsed value), so the label counts wall time from when the running row first
        // appeared and restarts whenever the row leaves the document.
        const elapsedOf = (now) => {
          if (clock.since === 0) clock.since = now
          return Math.max(0, Math.round((now - clock.since) / 1000))
        }

        const drawSphere = (cx, cy, spin, ink, warm) => {
          // Two batched passes: a soft halo under a crisp core, so the sphere reads as
          // light instead of loose dots. Only 42 dots, so buckets are cheap.
          const points = []
          for (let index = 0; index < 42; index += 1) {
            const v = 1 - (2 * (index + 0.5)) / 42
            const ring = Math.sqrt(1 - v * v)
            const angle = index * 2.39996323 + spin
            const depth = Math.sin(angle) * ring
            points.push({
              x: cx + Math.cos(angle) * ring * 8,
              y: cy + v * 8,
              alpha: 0.25 + (depth + 1) * 0.32,
              radius: 0.8 + (depth + 1) * 0.35,
              depth,
            })
          }
          context.fillStyle = ink
          const passes = [
            { grow: 2.1, scale: 0.28 },
            { grow: 1, scale: 1 },
          ]
          for (const pass of passes) {
            const buckets = new Map()
            for (const point of points) {
              const alpha = point.alpha * pass.scale
              if (alpha < 0.02) continue
              const level = Math.min(10, Math.max(1, Math.round(alpha * 10)))
              let bucket = buckets.get(level)
              if (bucket === undefined) {
                bucket = new Path2D()
                buckets.set(level, bucket)
              }
              const radius = point.radius * pass.grow
              bucket.moveTo(point.x + radius, point.y)
              bucket.arc(point.x, point.y, radius, 0, Math.PI * 2)
            }
            for (const [level, path] of buckets) {
              context.globalAlpha = level / 10
              context.fill(path)
            }
          }
          // Champion glint: the front hemisphere carries a small warm core on
          // each dot, so the highlight travels around the sphere as it spins.
          context.fillStyle = warm
          for (const point of points) {
            if (point.depth <= 0.36) continue
            context.globalAlpha = Math.pow((point.depth - 0.36) / 0.64, 1.3) * 0.58
            context.beginPath()
            context.arc(point.x, point.y, point.radius * 0.72, 0, Math.PI * 2)
            context.fill()
          }
          context.globalAlpha = 1
        }

        const drawLabel = (row, label, x, cy, seconds, now, ink) => {
          const style = getComputedStyle(label)
          const font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
          context.font = font
          context.textBaseline = 'middle'
          const text = 'Radiant focus for ' + seconds + 's. . .'
          const width = context.measureText(text).width
          const accent = (getComputedStyle(row).getPropertyValue('--dc-accent') || '').trim() || '#7aaaff'
          const band = motion.matches ? -1e4 : ((now % 2600) / 2600) * (width + 140) - 70
          context.save()
          context.beginPath()
          context.rect(x - 2, cy - 20, width + 4, 40)
          context.clip()
          context.fillStyle = ink
          context.globalAlpha = 0.92
          context.fillText(text, x, cy)
          context.globalAlpha = 1
          const gradient = context.createLinearGradient(x + band - 70, 0, x + band + 70, 0)
          gradient.addColorStop(0, 'rgba(122, 170, 255, 0)')
          gradient.addColorStop(0.5, accent)
          gradient.addColorStop(1, 'rgba(122, 170, 255, 0)')
          context.fillStyle = gradient
          context.fillText(text, x, cy)
          context.restore()
        }

        let lastOverlayPaint = 0
        let warmCache = ''
        let warmCacheDark = null
        let warmCacheAt = 0
        const paint = now => {
          frame = 0
          if (stopped || document.hidden) return
          if (document.documentElement.classList.contains('dc-burst-quiet')) {
            frame = requestAnimationFrame(paint)
            return
          }
          // The 24px status orb does not need 60 Hz DOM measurement: cap the
          // overlay's DOM reads + canvas pass at 30 fps (the rest of the page
          // keeps its own cadence).
          if (!motion.matches && lastOverlayPaint !== 0 && now - lastOverlayPaint < 1000 / 30 - 1) {
            frame = requestAnimationFrame(paint)
            return
          }
          lastOverlayPaint = now
          const dpr = Math.min(2, devicePixelRatio || 1)
          const width = innerWidth
          const height = innerHeight
          if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
            canvas.width = Math.round(width * dpr)
            canvas.height = Math.round(height * dpr)
          }
          clear()
          context.setTransform(dpr, 0, 0, dpr, 0, 0)
          const card = document.querySelector('[data-composer-card]')
          const cardTop = card === null ? height : card.getBoundingClientRect().top
          const spin = motion.matches ? 0.35 : now / 1800
          const running = document.querySelectorAll('[data-chat-running]')
          if (running.length === 0) clock.since = 0
          const darkNow = document.body.hasAttribute('data-ds-dark-theme')
          if (darkNow !== warmCacheDark || warmCache === '' || now - warmCacheAt > 1000) {
            const bodyStyle = getComputedStyle(document.body)
            warmCache = (bodyStyle.getPropertyValue('--dc-shimmer') || '').trim()
              || (darkNow ? '#FFE3A6' : '#9A5B0B')
            warmCacheDark = darkNow
            warmCacheAt = now
          }
          const warm = warmCache
          let visible = false
          for (const row of document.querySelectorAll('[data-chat-running]:not([data-holding])')) {
            const bounds = row.getBoundingClientRect()
            if (bounds.height === 0 || bounds.top < 0 || bounds.bottom > height) continue
            // The overlay paints above every column: never let the sphere or the label
            // sit over the composer card.
            if (bounds.bottom + 2 > cardTop) continue
            const label = row.querySelector('[class*="_runningText"]')
            if (label === null) continue
            const labelRect = label.getBoundingClientRect()
            const ink = getComputedStyle(label).color || 'rgb(200, 205, 215)'
            const size = 24
            let cx
            let cy
            if (labelOn) {
              cx = bounds.left + 2 + size / 2
              cy = bounds.top + Math.min(bounds.height, 30) / 2
            } else {
              if (labelRect.width === 0) continue
              // Keep clear of the host words: park the sphere in the gutter to their left.
              cx = Math.max(size / 2 + 6, labelRect.left - size / 2 - 8)
              cy = labelRect.top + labelRect.height / 2
            }
            visible = true
            if (sphereOn) drawSphere(cx, cy, spin, ink, warm)
            if (labelOn) {
              const seconds = elapsedOf(now)
              const x = bounds.left + 2 + (sphereOn ? size + 8 : 0)
              drawLabel(row, label, x, cy, seconds, now, ink)
            }
          }
          if (visible && !motion.matches) frame = requestAnimationFrame(paint)
        }

        const refresh = () => {
          if (document.hidden) {
            if (frame) cancelAnimationFrame(frame)
            frame = 0
            clear()
            return
          }
          // Coalesce bursts of mutations/scroll events into the frame already
          // queued instead of cancel/re-requesting rAF on every record.
          if (frame === 0) frame = requestAnimationFrame(paint)
        }
        const observer = new MutationObserver(refresh)
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['data-holding', 'data-ds-dark-theme'],
        })
        window.addEventListener('resize', refresh)
        document.addEventListener('scroll', refresh, true)
        document.addEventListener('visibilitychange', refresh)
        motion.addEventListener('change', refresh)
        refresh()
        return () => {
          stopped = true
          cancelAnimationFrame(frame)
          observer.disconnect()
          window.removeEventListener('resize', refresh)
          document.removeEventListener('scroll', refresh, true)
          document.removeEventListener('visibilitychange', refresh)
          motion.removeEventListener('change', refresh)
        }
      }, [sphereOn, labelOn])
      return sphereOn || labelOn
        ? h('canvas', { ref: canvasRef, className: 'dc-overlay dc-thinking-overlay', 'aria-hidden': 'true' })
        : null
    }

/* champion-shimmer indicator:end */

    /** Compact session stats for the composer button row. */
    function DcStats(props) {
      const { values } = useDcSettings()
      const usage = props.useProjection('tokenUsage')
      const pressure = props.useProjection('contextPressure')
      if (!values.stats) return null
      const billed = usage === undefined || usage === null
        ? 0
        : (usage.uncachedInputTokens || 0) + (usage.cacheReadTokens || 0)
          + (usage.cacheWriteTokens || 0) + (usage.outputTokens || 0)
      const used = pressure === undefined || pressure === null
        ? undefined
        : (pressure.projectedTokens !== undefined ? pressure.projectedTokens : pressure.pressureTokens)
      const windowSize = pressure === undefined || pressure === null ? undefined : pressure.contextWindow
      const percent = used === undefined || windowSize === undefined || windowSize === 0
        ? null
        : Math.max(0, Math.min(100, Math.round((used / windowSize) * 100)))
      if (billed === 0 && percent === null) return null
      const tokens = billed >= 1e6
        ? (billed / 1e6).toFixed(1) + 'm'
        : billed >= 1e3
          ? (billed / 1e3).toFixed(1) + 'k'
          : String(billed)
      return h('span', { className: 'dc-stats' }, [
        percent === null
          ? null
          : h('span', { key: 'ctx', className: 'dc-stats-item', title: dcUsesChinese() ? '上下文占用' : 'Context usage' }, [h('span', { key: 'label', className: 'dc-stats-label' }, 'CTX'), percent + '%']),
        billed === 0
          ? null
          : h('span', { key: 'tok', className: 'dc-stats-item dc-stats-output', title: dcUsesChinese() ? '累计 Token 用量' : 'Cumulative token usage' }, [h('span', { key: 'label', className: 'dc-stats-label' }, 'TOK'), tokens]),
      ])
    }

    /**
     * Hover dot field for every rows in the sidebar.
     *
     * No nodes are injected into host buttons: a single fixed canvas tracks the pointer,
     * finds the sidebar button under it, and prints a dot field clipped to that button.
     */
    function DcSidebarDots() {
      const canvasRef = React.useRef(null)
      const { values } = useDcSettings()
      const showDots = values.sidebarDots !== false
      const showRail = values.sidebarRail !== false
      React.useEffect(() => {
        const canvas = canvasRef.current
        if (canvas === null) return
        const context = canvas.getContext('2d')
        if (context === null) return
        const motion = matchMedia('(prefers-reduced-motion: reduce)')
        const state = {
          row: null,
          x: 0,
          y: 0,
          inside: false,
          rail: false,
          alpha: 0,
          frame: 0,
          live: false,
          dirty: false,
        }
        let stopped = false
        let dpr = Math.min(2, devicePixelRatio || 1)
        let rootCache = null

        // The sidebar column itself is the scope: walk up from our footer button to the
        // column landmark, once, and only light controls inside it. A lowest-common-ancestor
        // guess leaked into the chat column and put rails on every button in the app.
        const sidebarScope = () => {
          if (rootCache !== null && rootCache.isConnected) return rootCache
          const foot = document.querySelector('.dc-foot-button')
          if (foot === null) return null
          let node = foot
          for (let depth = 0; depth < 10; depth += 1) {
            node = node.parentElement
            if (node === null) break
            if (node.matches('aside, [data-slot="sidebar"], [data-sidebar], [role="navigation"]')) {
              rootCache = node
              return node
            }
          }
          // No landmark: take the column wrapper a few levels up as a best effort.
          let fallback = foot
          for (let depth = 0; depth < 5 && fallback.parentElement !== null; depth += 1) {
            fallback = fallback.parentElement
          }
          rootCache = fallback
          return fallback
        }

        const paint = () => {
          state.frame = 0
          if (stopped) return
          const width = innerWidth
          const height = innerHeight
          if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
            canvas.width = Math.round(width * dpr)
            canvas.height = Math.round(height * dpr)
          }
          const target = state.inside ? 1 : 0
          state.alpha = motion.matches ? target : state.alpha + (target - state.alpha) * 0.22
          context.setTransform(dpr, 0, 0, dpr, 0, 0)
          context.clearRect(0, 0, width, height)
          if (!state.inside && state.alpha < 0.02) {
            state.alpha = 0
            state.live = false
            return
          }
          if (state.row === null || !state.row.isConnected) {
            state.inside = false
            state.live = false
            return
          }
          const rect = state.row.getBoundingClientRect()
          if (rect.width < 8 || rect.height < 8 || rect.bottom < 0 || rect.top > height) {
            state.live = false
            return
          }
          const style = getComputedStyle(state.row)
          const radius = parseFloat(style.borderTopLeftRadius) || 8
          const accent = (style.getPropertyValue('--dc-accent') || '').trim() || '#7aa4ff'
          const hot = (style.getPropertyValue('--dc-shimmer') || '').trim() || '#ffe3a6'
          const reach = 74
          context.save()
          context.beginPath()
          if (typeof context.roundRect === 'function') {
            context.roundRect(rect.left, rect.top, rect.width, rect.height, radius)
          } else {
            context.rect(rect.left, rect.top, rect.width, rect.height)
          }
          context.clip()
          context.fillStyle = accent
          if (showDots) {
          const startX = Math.floor(rect.left / 4) * 4 + 2
          const startY = Math.floor(rect.top / 4) * 4 + 2
          for (let y = startY; y < rect.bottom; y += 4) {
            for (let x = startX; x < rect.right; x += 4) {
              const dx = x - state.x
              const dy = y - state.y
              const distance = Math.sqrt(dx * dx + dy * dy)
              if (distance > reach) continue
              const alpha = Math.pow(1 - distance / reach, 1.35) * state.alpha * 0.72
              if (alpha < 0.02) continue
              context.globalAlpha = Math.min(1, alpha)
              // Dots closest to the pointer flare warm gold like heated metal.
              context.fillStyle = distance < 24 ? hot : accent
              context.beginPath()
              context.arc(x, y, distance < 24 ? 0.98 : 0.85, 0, Math.PI * 2)
              context.fill()
            }
          }
          }
          // A short whale-blue rail marks the hovered control — buttons only.
          if (state.rail && showRail) {
            context.fillStyle = accent
            const railWidth = 3
            const railInset = 5
            const railHeight = Math.max(6, rect.height - railInset * 2)
            const railTop = rect.top + (rect.height - railHeight) / 2
            context.globalAlpha = Math.min(1, state.alpha * 0.9)
            context.beginPath()
            if (typeof context.roundRect === 'function') {
              context.roundRect(rect.left + 2, railTop, railWidth, railHeight, 1.5)
            } else {
              context.rect(rect.left + 2, railTop, railWidth, railHeight)
            }
            context.fill()
          }
          context.restore()
          context.globalAlpha = 1
          const moving = state.dirty
          state.dirty = false
          if (motion.matches) {
            if (!state.inside) {
              context.clearRect(0, 0, width, height)
              state.alpha = 0
            }
            state.live = false
            return
          }
          if (state.inside && state.alpha >= 0.98 && !moving) {
            state.live = false
            return
          }
          if (state.inside || state.alpha >= 0.02) {
            state.frame = requestAnimationFrame(paint)
          } else {
            state.live = false
          }
        }

        const wake = () => {
          if (stopped || state.live) return
          state.live = true
          if (state.frame === 0) state.frame = requestAnimationFrame(paint)
        }

        const onMove = event => {
          const target = event.target instanceof Element
            ? event.target.closest('button, a, [role="button"]')
            : null
          const scope = sidebarScope()
          const insideSidebar = target !== null
            && scope !== null
            && scope.contains(target)
            && !target.closest('.dc-foot')
          if (!insideSidebar) {
            if (state.inside) {
              state.inside = false
              state.row = null
              wake()
            }
            return
          }
          state.row = target
          state.rail = target.matches('button')
          state.x = event.clientX
          state.y = event.clientY
          state.inside = true
          state.dirty = true
          wake()
        }

        const onLeave = () => {
          if (!state.inside) return
          state.inside = false
          state.row = null
          wake()
        }

        document.addEventListener('pointermove', onMove, { passive: true })
        document.addEventListener('pointerleave', onLeave)
        window.addEventListener('blur', onLeave)
        window.addEventListener('resize', wake)
        return () => {
          stopped = true
          document.removeEventListener('pointermove', onMove)
          document.removeEventListener('pointerleave', onLeave)
          window.removeEventListener('blur', onLeave)
          window.removeEventListener('resize', wake)
          if (state.frame !== 0) cancelAnimationFrame(state.frame)
          state.frame = 0
          state.live = false
        }
      }, [showDots, showRail])
      return showDots || showRail
        ? h('canvas', { ref: canvasRef, className: 'dc-overlay', 'aria-hidden': 'true' })
        : null
    }

    /**
     * Dot trail behind the composer caret.
     *
     * The caret itself is host-owned, so we only read its position (collapsed selection
     * range inside the active composer) and print a fading line of dots behind it on our
     * overlay canvas, clipped to the composer card. Dots never move once printed; they only
     * fade.
     */
    function DcCaretTrail() {
      const canvasRef = React.useRef(null)
      React.useEffect(() => {
        const canvas = canvasRef.current
        if (canvas === null) return
        const context = canvas.getContext('2d')
        if (context === null) return
        const motion = matchMedia('(prefers-reduced-motion: reduce)')
        if (motion.matches) return undefined
        const trail = []
        const LIFE = 650
        const STEP = 3
        let stopped = false
        let frame = 0
        let last = null
        let trailCard = null
        let dpr = Math.min(2, devicePixelRatio || 1)

        // A caret (or an IME composition) has no reliable box of its own, so every
        // measurement falls back to the text or element next to the insertion point.
        const rectAt = (container, offset) => {
          if (container === null) return null
          const range = document.createRange()
          try {
            range.setStart(container, offset)
            range.collapse(true)
          } catch (error) {
            return null
          }
          const collapsed = range.getBoundingClientRect()
          if (collapsed.height > 0 && (collapsed.left > 0 || collapsed.top > 0)) {
            return { left: collapsed.left, top: collapsed.top, height: collapsed.height }
          }
          const measure = (node, side) => {
            if (node === null) return null
            const inner = document.createRange()
            inner.selectNodeContents(node)
            const box = inner.getBoundingClientRect()
            if (box.height === 0) return null
            return { left: side === 'end' ? box.right : box.left, top: box.top, height: box.height }
          }
          if (container.nodeType === 3) {
            const text = container.textContent || ''
            if (offset > 0) {
              const inner = document.createRange()
              inner.setStart(container, offset - 1)
              inner.setEnd(container, offset)
              const box = inner.getBoundingClientRect()
              if (box.height > 0) return { left: box.right, top: box.top, height: box.height }
            }
            if (text.length > 0) {
              const inner = document.createRange()
              inner.setStart(container, 0)
              inner.setEnd(container, 1)
              const box = inner.getBoundingClientRect()
              if (box.height > 0) return { left: box.left, top: box.top, height: box.height }
            }
            return null
          }
          if (container.nodeType === 1) {
            const children = container.childNodes
            return measure(offset > 0 ? children[offset - 1] : null, 'end')
              || measure(offset < children.length ? children[offset] : null, 'start')
          }
          return null
        }

        const caretOf = () => {
          const active = document.activeElement
          if (active === null || typeof active.closest !== 'function') return null
          const card = active.closest('[data-composer-card]')
          if (card === null) return null
          const editable = active.isContentEditable
            ? active
            : active.closest('[contenteditable], [role="textbox"], textarea')
          if (editable === null || !card.contains(editable)) return null
          const selection = window.getSelection()
          if (selection === null || selection.rangeCount === 0) return null
          // While an IME composes, the selection covers the composition text; the caret
          // sits at its focus end, so measure there instead of bailing out.
          const container = selection.isCollapsed ? selection.anchorNode : selection.focusNode
          const offset = selection.isCollapsed ? selection.anchorOffset : selection.focusOffset
          if (container === null) return null
          if (container !== active && !active.contains(container)) return null
          const rect = rectAt(container, offset)
          if (rect === null || rect.height === 0) return null
          return { x: rect.left, y: rect.top, height: rect.height, card }
        }

        const push = (from, to, now) => {
          const deviceX = to.x - from.x
          const deviceY = to.y - from.y
          const distance = Math.sqrt(deviceX * deviceX + deviceY * deviceY)
          if (distance < 1.5) return
          // A line wrap or a jump to another spot is not a trail; only same-line motion is.
          if (distance > 90 || Math.abs(deviceY) > 6) return
          const topFrom = from.y
          const topTo = to.y
          const steps = Math.max(1, Math.min(40, Math.round(distance / STEP)))
          for (let index = 1; index <= steps; index += 1) {
            const t = index / steps
            trail.push({
              x: from.x + deviceX * t,
              y: topFrom + (topTo - topFrom) * t,
              height: to.height || 18,
              born: now - (steps - index) * 6,
            })
          }
          while (trail.length > 220) trail.shift()
        }

        const sample = () => {
          const caret = caretOf()
          if (caret === null) {
            last = null
            trailCard = null
            return
          }
          trailCard = caret.card
          const now = performance.now()
          if (last !== null) {
            const sameCard = last.card === caret.card
            if (sameCard) push({ x: last.x, y: last.y, height: last.height }, caret, now)
          }
          last = { x: caret.x, y: caret.y, height: caret.height, card: caret.card }
          wake()
        }

        const paint = () => {
          frame = 0
          if (stopped) return
          const width = innerWidth
          const height = innerHeight
          if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
            canvas.width = Math.round(width * dpr)
            canvas.height = Math.round(height * dpr)
          }
          context.setTransform(dpr, 0, 0, dpr, 0, 0)
          context.clearRect(0, 0, width, height)
          const now = performance.now()
          while (trail.length > 0 && now - trail[0].born > LIFE) trail.shift()
          if (trail.length === 0) {
            trailCard = null
            return
          }
          const card = trailCard
          let clip = null
          let radius = 12
          if (card !== null && card.isConnected) {
            clip = card.getBoundingClientRect()
            const style = getComputedStyle(card)
            radius = parseFloat(style.borderTopLeftRadius) || 12
          }
          const bodyStyle = getComputedStyle(document.body)
          const accent = (bodyStyle.getPropertyValue('--dc-accent') || '').trim() || '#7aa4ff'
          const hot = (bodyStyle.getPropertyValue('--dc-shimmer-hot') || '').trim() || '#fff7e1'
          context.save()
          if (clip !== null) {
            context.beginPath()
            if (typeof context.roundRect === 'function') {
              context.roundRect(clip.left, clip.top, clip.width, clip.height, radius)
            } else {
              context.rect(clip.left, clip.top, clip.width, clip.height)
            }
            context.clip()
          }
          // Collect every dot once, then paint a soft halo pass and a crisp pass in
          // batches: per-dot fills with shadows would crawl.
          const dots = []
          for (const point of trail) {
            const age = (now - point.born) / LIFE
            if (age >= 1) continue
            const alpha = Math.pow(1 - age, 1.4) * 0.85
            if (alpha < 0.02) continue
            for (let offset = 1; offset < point.height - 0.5; offset += 3) {
              dots.push(point.x, point.y + offset, alpha)
            }
          }
          const passes = [
            { radius: 2.4, scale: 0.3 },
            { radius: 1.05, scale: 1 },
          ]
          for (const pass of passes) {
            // Whale-blue halo, pale gold core: the afterglow cools as it fades.
            context.fillStyle = pass.radius > 2 ? accent : hot
            const buckets = new Map()
            for (let index = 0; index < dots.length; index += 3) {
              const alpha = dots[index + 2] * pass.scale
              if (alpha < 0.02) continue
              const level = Math.min(10, Math.max(1, Math.round(alpha * 10)))
              let bucket = buckets.get(level)
              if (bucket === undefined) {
                bucket = new Path2D()
                buckets.set(level, bucket)
              }
              bucket.moveTo(dots[index] + pass.radius, dots[index + 1])
              bucket.arc(dots[index], dots[index + 1], pass.radius, 0, Math.PI * 2)
            }
            for (const [level, path] of buckets) {
              context.globalAlpha = level / 10
              context.fill(path)
            }
          }
          context.restore()
          context.globalAlpha = 1
          frame = requestAnimationFrame(paint)
        }

        const wake = () => {
          if (stopped || frame !== 0) return
          frame = requestAnimationFrame(paint)
        }

        window.__dcCaretProbe = () => {
          const caret = caretOf()
          return caret === null
            ? { ok: false, active: document.activeElement ? document.activeElement.tagName : null }
            : { ok: true, x: Math.round(caret.x), y: Math.round(caret.y), height: Math.round(caret.height) }
        }
        const onActivity = () => sample()
        document.addEventListener('selectionchange', onActivity)
        document.addEventListener('input', onActivity, true)
        document.addEventListener('beforeinput', onActivity, true)
        document.addEventListener('compositionupdate', onActivity, true)
        document.addEventListener('keyup', onActivity, true)
        document.addEventListener('click', onActivity, true)
        document.addEventListener('pointerup', onActivity, true)
        window.addEventListener('resize', wake)
        return () => {
          stopped = true
          document.removeEventListener('selectionchange', onActivity)
          document.removeEventListener('input', onActivity, true)
          document.removeEventListener('beforeinput', onActivity, true)
          document.removeEventListener('compositionupdate', onActivity, true)
          document.removeEventListener('keyup', onActivity, true)
          document.removeEventListener('click', onActivity, true)
          document.removeEventListener('pointerup', onActivity, true)
          window.removeEventListener('resize', wake)
          if (frame !== 0) cancelAnimationFrame(frame)
          frame = 0
          trail.length = 0
        }
      }, [])
      return h('canvas', {
        ref: canvasRef,
        className: 'dc-overlay dc-caret-layer',
        'aria-hidden': 'true',
        style: { zIndex: 2147483000 },
      })
    }

    /**
     * Reasoning effort badge, done entirely in CSS.
     *
     * We only read the effort label and stamp two attributes on the composer card; the
     * unfolding dot field and the dot-printed level name are pseudo-elements, so there is no
     * canvas geometry to measure and nothing to drift when the layout changes.
     */
    const DC_EFFORT_OFF = /^(off|none|disabled?|无|关闭)$/i

    function dcEffortLabel() {
      const card = document.querySelector('[data-composer-card]')
      if (card === null) return null
      const node = card.querySelector('[class*="_triggerEffort"]')
      if (node === null) return null
      const text = (node.textContent || '').trim()
      return text === '' ? null : text
    }

    function dcPaintEffort(label) {
      const card = document.querySelector('[data-composer-card]')
      if (card === null) return
      if (label === null) {
        card.removeAttribute('data-dc-effort')
        card.classList.remove('dc-effort-on', 'dc-effort-max')
        return
      }
      const word = label.toUpperCase()
      const changed = card.getAttribute('data-dc-effort') !== word
      card.setAttribute('data-dc-effort', word)
      card.classList.toggle('dc-effort-max', word === 'MAX')
      if (changed) {
        // Toggle the class off and on so the CSS animation replays for the new word.
        card.classList.remove('dc-effort-on')
        void card.offsetWidth
        card.classList.add('dc-effort-on')
      } else if (!card.classList.contains('dc-effort-on')) {
        card.classList.add('dc-effort-on')
      }
    }

    /**
     * Startup splash: the dot wordmark over the boot screen.
     *
     * The whole animation is CSS transform/opacity so the compositor drives it: no canvas,
     * no per-frame JavaScript while the app is still booting.
     */
    function dcPlaySplash() {
      if (window.__dcSplashPlayed === true) return
      window.__dcSplashPlayed = true
      try {
        if (typeof document === 'undefined' || document.body === null) return
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
        const layer = document.createElement('div')
        layer.className = 'dc-splash'
        layer.setAttribute('aria-hidden', 'true')
        const grid = document.createElement('div')
        grid.className = 'dc-splash-grid'
        const ring = document.createElement('div')
        ring.className = 'dc-splash-ring'
        const mark = document.createElement('div')
        mark.className = 'dc-splash-mark'
        const deepseek = document.createElement('span')
        deepseek.className = 'dc-splash-line dc-splash-deepseek'
        deepseek.textContent = 'deepseek'
        const harness = document.createElement('span')
        harness.className = 'dc-splash-line dc-splash-harness'
        harness.textContent = 'harness'
        const sheen = document.createElement('div')
        sheen.className = 'dc-splash-sheen'
        mark.append(deepseek, harness, sheen)
        const veil = document.createElement('div')
        veil.className = 'dc-splash-veil'
        layer.append(grid, ring, mark, veil)
        document.body.appendChild(layer)
        const remove = () => {
          if (layer.isConnected) layer.remove()
        }
        layer.addEventListener('animationend', event => {
          if (event.animationName === 'dc-splash-out') remove()
        })
        setTimeout(remove, 3200)
      } catch (error) {
        console.warn('[champion-shimmer-ui] splash failed', error)
      }
    }

    /* champion-shimmer runtime:start */
    // Profile settings and token layers; embedded into client.js by build-runtime.mjs.
    const DC_SETTINGS_KEY = 'champion-shimmer-ui:settings'
    const DC_DEFAULT_SETTINGS = Object.freeze(Object.fromEntries([
      'ambient', 'wordmark', 'field', 'wave', 'ripple', 'thinkingSphere', 'thinkingLabel',
      'glass', 'effortBadge', 'sidebarDots', 'sidebarRail', 'bold', 'focusRing', 'diff',
      'reading', 'code',
    ].map(key => [key, true])))
    const DC_OFF_CLASS = Object.freeze(Object.fromEntries(Object.keys(DC_DEFAULT_SETTINGS)
      .map(key => [key, 'dc-off-' + key.toLowerCase()])))
    const dcSettingsListeners = new Set()
    let dcSettings = DC_DEFAULT_SETTINGS
    let dcSnapshot = { values: dcSettings, status: 'loading', writable: false, pending: false, error: '' }
    let dcWrite = null
    let dcSettingsOwner = null
    let dcTheme = null
    let dcThemeLayers = new Map()
    let dcMounted = false

    const dcReadLegacy = () => {
      try {
        const parsed = JSON.parse(window.localStorage.getItem(DC_SETTINGS_KEY))
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null
        const values = Object.fromEntries(Object.keys(DC_DEFAULT_SETTINGS)
          .filter(key => typeof parsed[key] === 'boolean').map(key => [key, parsed[key]]))
        return Object.keys(values).length ? values : null
      } catch { return null }
    }
    // A fresh fork must never inherit the upstream plugin's old browser-side
    // switches. Its profile config is the only source of truth.
    const dcLegacy = null
    dcSettings = Object.freeze({ ...DC_DEFAULT_SETTINGS, ...dcLegacy })
    dcSnapshot = { ...dcSnapshot, values: dcSettings }
    const dcSubscribeSettings = listener => {
      dcSettingsListeners.add(listener)
      return () => dcSettingsListeners.delete(listener)
    }
    const dcGetSnapshot = () => dcSnapshot
    const useDcSettings = () => React.useSyncExternalStore(dcSubscribeSettings, dcGetSnapshot, dcGetSnapshot)
    const dcModes = (light, dark) => ({ light, dark })
    const DC_CODE = {
      '--shiki-token-constant': dcModes('#2562A5', '#92BEF4'),
      '--shiki-token-string': dcModes('#326B55', '#A5CCB8'),
      '--shiki-token-comment': dcModes('#657287', '#8E9BAF'),
      '--shiki-token-keyword': dcModes('#765795', '#C0ACD8'),
      '--shiki-token-parameter': dcModes('#956032', '#D8B18A'),
      '--shiki-token-function': dcModes('#406A9D', '#A7C8F2'),
      '--shiki-token-string-expression': dcModes('#326B55', '#A5CCB8'),
      '--shiki-token-punctuation': dcModes('#546377', '#A6B2C4'),
      '--shiki-token-link': dcModes('#3269B7', '#8AB6FA'),
    }
    const DC_DIFF = {
      '--dsw-alias-file-diff-added-bg': dcModes('rgb(58 117 196 / 9%)', 'rgb(122 170 255 / 12%)'),
      '--dsw-alias-file-diff-added-gutter': dcModes('rgb(58 117 196 / 6%)', 'rgb(122 170 255 / 7%)'),
      '--dsw-alias-file-diff-added-marker': dcModes('#3269B7', '#8AB6FA'),
      '--dsw-alias-file-diff-deleted-bg': dcModes('rgb(164 97 83 / 9%)', 'rgb(213 156 139 / 10%)'),
      '--dsw-alias-file-diff-deleted-gutter': dcModes('rgb(164 97 83 / 6%)', 'rgb(213 156 139 / 6%)'),
      '--dsw-alias-file-diff-deleted-marker': dcModes('#995C50', '#D4A18F'),
      '--dsw-alias-code-diff-added': dcModes('rgb(58 117 196 / 10%)', 'rgb(122 170 255 / 13%)'),
      '--dsw-alias-code-diff-deleted': dcModes('rgb(164 97 83 / 10%)', 'rgb(213 156 139 / 11%)'),
    }
    const DC_IDENTITY = {
      '--dc-accent': dcModes('#2F6FBE', '#7AAAFF'),
      '--dc-focus': dcModes('rgb(50 105 183 / 18%)', 'rgb(122 170 255 / 18%)'),
      '--dc-shimmer': dcModes('#9A5B0B', '#FFE3A6'),
      '--dc-shimmer-hot': dcModes('#6E4108', '#FFF7E1'),
    }
    function dcSyncTheme() {
      if (dcTheme === null) return
      for (const [name, enabled, tokens] of [
        ['identity', true, DC_IDENTITY],
        ['code', dcSettings.code, DC_CODE], ['diff', dcSettings.diff, DC_DIFF],
      ]) {
        if (enabled && !dcThemeLayers.has(name)) {
          dcThemeLayers.set(name, dcTheme.overrideTokens('champion-shimmer-ui:' + name, tokens))
        } else if (!enabled && dcThemeLayers.has(name)) {
          dcThemeLayers.get(name)()
          dcThemeLayers.delete(name)
        }
      }
    }
    function dcApplySettings() {
      if (!dcMounted) return
      for (const [key, className] of Object.entries(DC_OFF_CLASS)) {
        document.documentElement.classList.toggle(className, dcSettings[key] === false)
      }
      dcSyncTheme()
    }
    function dcPublish(patch) {
      dcSnapshot = Object.freeze({ ...dcSnapshot, ...patch })
      dcSettings = dcSnapshot.values
      dcApplySettings()
      dcSettingsListeners.forEach(listener => listener())
    }
    function dcConnectSettings(scope) {
      // This is the Host patch entry id; the bundle-config key below is the package name.
      const form = scope.configForms.get('champion-shimmer-ui')
      let active = true
      let migrating = false
      let migrationTried = false
      const adopt = () => {
        if (!active) return
        const snapshot = form.getSnapshot()
        if (snapshot.status !== 'ready' || snapshot.value === undefined) {
          dcPublish({ status: snapshot.status, writable: false })
          return
        }
        const ownsValues = Object.keys(DC_DEFAULT_SETTINGS).some(key =>
          snapshot.user !== null && typeof snapshot.user === 'object' && Object.hasOwn(snapshot.user, key))
        const legacyKeys = dcLegacy === null ? []
          : Object.keys(dcLegacy).filter(key => Object.hasOwn(DC_DEFAULT_SETTINGS, key))
        if (!migrationTried && legacyKeys.length > 0 && !ownsValues && !snapshot.value.settingsMigrated && snapshot.writable) {
          migrationTried = true
          migrating = true
          dcPublish({ status: 'ready', writable: true, pending: true, error: '' })
          // Only carry keys the current schema still owns: a legacy blob may mention
          // preferences that were removed, and one unknown path rejects the whole write.
          const ops = Object.entries(dcLegacy)
            .filter(([key]) => Object.hasOwn(DC_DEFAULT_SETTINGS, key))
            .map(([key, value]) => ({ op: 'set', path: [key], value }))
          ops.push({ op: 'set', path: ['settingsMigrated'], value: true })
          // Fence the exact snapshot that established the namespace was empty.
          const migrate = async () => form.mutate(ops, snapshot.revision)
          migrate().then(ok => {
            if (!active) return
            migrating = false
            dcPublish({ pending: false, error: ok ? '' : 'conflict' })
            adopt()
          }, () => {
            if (!active) return
            migrating = false
            dcPublish({ pending: false, error: 'save' })
            adopt()
          })
          // Keep the legacy key read-only: other profiles may share this origin.
          return
        }
        if (migrating) return
        const values = Object.freeze(Object.fromEntries(Object.entries(DC_DEFAULT_SETTINGS)
          .map(([key, fallback]) => [key, typeof snapshot.value[key] === 'boolean' ? snapshot.value[key] : fallback])))
        dcPublish({ values, status: 'ready', writable: snapshot.writable })
      }
      const write = async values => {
        if (!active || dcSnapshot.pending || dcSnapshot.status !== 'ready' || !dcSnapshot.writable) return
        dcPublish({ pending: true, error: '' })
        try {
          const ops = Object.entries(values).filter(([key, value]) => Object.hasOwn(DC_DEFAULT_SETTINGS, key) && typeof value === 'boolean')
            .map(([key, value]) => ({ op: 'set', path: [key], value }))
          ops.push({ op: 'set', path: ['settingsMigrated'], value: true })
          const ok = await form.mutate(ops, form.getSnapshot().revision)
          if (active) dcPublish({ error: ok ? '' : 'conflict' })
        } catch {
          if (active) dcPublish({ error: 'save' })
        } finally {
          if (active) { dcPublish({ pending: false }); adopt() }
        }
      }
      scope.effect(() => {
        dcWrite = write
        dcSettingsOwner = write
        const unsubscribe = form.subscribe(adopt)
        adopt()
        return () => {
          active = false
          unsubscribe()
          if (dcWrite === write) dcWrite = null
          if (dcSettingsOwner === write) {
            dcSettingsOwner = null
            dcPublish({ status: 'unavailable', writable: false, pending: false })
          }
        }
      }, 'champion-shimmer-ui: Host preferences')
    }
    const dcSetSetting = (key, value) => dcWrite?.({ [key]: value })

    class DcBoundary extends React.Component {
      state = { failed: false }
      static getDerivedStateFromError() { return { failed: true } }
      componentDidCatch(error) { console.error('[champion-shimmer-ui] enhancement failed', error) }
      render() { return this.state.failed ? (this.props.fallback ?? null) : this.props.children }
    }
    const dcSafe = Component => function ChampionShimmerSafeSlot(props) {
      return h(DcBoundary, { fallback: props.children }, h(Component, props))
    }

/* champion-shimmer runtime:end */

    /** Settings copy follows the app language (Chinese unless the UI is English). */
    const dcUsesChinese = () => {
      const lang = (document.documentElement.lang || navigator.language || '').toLowerCase()
      return lang.startsWith('zh')
    }
    const DC_COPY = {
      zh: {
        lead: '\u8fd9\u91cc\u7684\u5f00\u5173\u7acb\u5373\u751f\u6548\uff0c\u5e76\u6309\u914d\u7f6e\u6587\u4ef6\u8bb0\u4f4f\u3002',
        groups: {
          backdrop: '全屏背景',
          hero: '\u6b22\u8fce\u9875',
          thinking: '\u601d\u8003\u4e2d',
          composer: '\u8f93\u5165\u6846',
          accents: '\u5f3a\u8c03\u8272',
          sidebar: '侧边栏',
        },
        items: {
          field: ['\u6b22\u8fce\u9875\u70b9\u9635', '\u4ec5\u94fa\u5728\u7a7a\u767d\u6b22\u8fce\u9875\u753b\u5e03\u5185\u7684\u6de1\u70b9\u9635\uff0c\u4e0e\u5168\u5c4f\u5149\u5e26\u76f8\u4e92\u72ec\u7acb'],
          wave: ['流光波纹', '字标点阵本身的呼吸与暖金/冷白零星闪光'],
          ripple: ['\u6307\u9488\u6d9f\u6f2a', '\u9f20\u6807\u5212\u8fc7\u70b9\u9635\u65f6\u8361\u5f00\u7684\u5149\u73af'],
          thinkingSphere: ['\u70b9\u9635\u7403', '\u601d\u8003\u65f6\u65cb\u8f6c\u7684\u5c0f\u7403'],
          thinkingLabel: ['Radiant 状态文案', '把状态行换成 “Radiant focus for 12s. . .”'],
          glass: ['\u78e8\u7802\u73bb\u7483', '\u4f1a\u8bdd\u9875\u8f93\u5165\u6846\u7684\u534a\u900f\u660e\u6548\u679c'],
          stats: ['\u7528\u91cf\u8bfb\u6570', '\u5728\u53d1\u9001\u6309\u94ae\u6392\u663e\u793a\u4e0a\u4e0b\u6587\u4e0e Token \u7528\u91cf'],
          bold: ['\u9cb8\u9c7c\u84dd\u52a0\u7c97', '\u804a\u5929\u91cc\u7684\u52a0\u7c97\u6587\u5b57\u53d8\u6210\u9cb8\u9c7c\u84dd'],
          focusRing: ['\u805a\u7126\u63cf\u8fb9', '\u8f93\u5165\u6846\u805a\u7126\u65f6\u7684\u67d4\u5149\u63cf\u8fb9'],
          diff: ['diff \u6362\u84dd', '\u65b0\u589e / \u5220\u9664\u884c\u6539\u6210\u84dd\u8272\u65cf'],
        },
        reset: '\u6062\u590d\u9ed8\u8ba4',
        close: '\u5173\u95ed',
        dialog: 'Champion Shimmer UI \u8bbe\u7f6e',
        button: 'Champion Shimmer UI \u8bbe\u7f6e',
      },
      en: {
        lead: 'Everything here applies immediately and is remembered per profile.',
        groups: { backdrop: 'Backdrop', hero: 'Welcome page', thinking: 'Thinking', composer: 'Composer', accents: 'Accents', sidebar: 'Sidebar' },
        items: {
          field: ['Welcome lattice', 'The faint lattice inside the blank welcome canvas; independent of the full-screen band'],
          wave: ['Shimmer wave', 'The wordmark’s slow breathing and warm-gold / cool-white sparkle glints'],
          ripple: ['Pointer ripples', 'Light rings where the pointer crosses the field'],
          thinkingSphere: ['Dot sphere', 'The rotating point-sphere beside the live status'],
          thinkingLabel: ['Radiant status label', 'Replace the status row with “Radiant focus for 12s. . .”'],
          glass: ['Frosted glass', 'Translucent input card on session pages'],
          bold: ['Whale-blue bold', 'Bold runs in chat prose take the accent colour'],
          focusRing: ['Focus ring', 'The soft ring while the composer has focus'],
          diff: ['Re-inked diffs', 'Added and removed lines in the blue family'],
        },
        reset: 'Reset to defaults',
        close: 'Close',
        dialog: 'Champion Shimmer UI settings',
        button: 'Champion Shimmer UI settings',
      },
    }

    Object.assign(DC_COPY.zh.items, {
      ambient: ['全屏点阵光带', '包括空白欢迎页在内，整个背景都由 DEEPSEEK / HARNESS 巨型点阵字与鲸鱼图标构成约30°上扬的平行斜列，字母随列倾斜、相邻列交替循环滚动；空白欢迎页的 deepseek / harness 点阵字标只保留自身的呼吸与零星暖金/冷白闪光；点击发送消息时，光圈从发送按钮向四周极速扩散，消失后停顿约0.15秒，再以稍慢速度快速收缩回发送按钮，并平滑变回普通直光带后恢复平时扫光；背景字母铺满前全暗，高频闪烁仅限光带中心小圈，圈外余辉明显更暗并缓慢熄灭'],
      wordmark: ['点阵字标', '空白欢迎页上的 deepseek / harness 点阵字标，可单独关闭'],
      reading: ['阅读排版', '舒展段落、标题与引用，保留你的字号'],
      code: ['代码配色', '低饱和语法颜色，保持代码层次'],
      effortBadge: ['推理等级动画', '输入框里用点阵显示当前推理等级'],
      sidebarDots: ['悬停点阵', '鼠标悬停在侧边栏按钮上时亮起点阵'],
      sidebarRail: ['蓝色竖线', '在悬停按钮左侧显示鲸鱼蓝竖线'],
      thinkingLabel: ['Radiant 状态文案', '把状态行换成 “Radiant focus for 12s. . .”'],
      diff: ['差异配色', '新增用蓝色，删除用暖色，保留语法高亮'],
    })
    Object.assign(DC_COPY.en.items, {
      ambient: ['Full-screen dot shimmer', 'Every background—including the blank welcome page—gets giant DEEPSEEK / HARNESS dot-matrix letters and whale icons in parallel lanes rising about 30 degrees to the right; letters tilt with each lane and neighbouring lanes loop in opposite directions. The blank page’s deepseek / harness dot wordmark keeps only its own breathing and sparse warm-gold / cool-white sparkles. Clicking Send bursts a ring outward from the button extremely fast; once invisible it pauses about 0.15 s, rushes slightly slower back to the button, then morphs smoothly into the normal straight light band and regular sweep. Background letters stay dark until swept, flicker only near the ribbon centre, and keep a dim steady afterglow afterwards'],
      wordmark: ['Dot wordmark', 'The deepseek / harness dot-matrix wordmark; turn it off independently'],
      reading: ['Reading layout', 'Clear paragraphs, headings and quotes at your chosen font size'],
      code: ['Code palette', 'Muted, distinct syntax colours'],
      effortBadge: ['Effort badge', 'Print the reasoning level in dots inside the composer'],
      sidebarDots: ['Hover dot field', 'Light the dot field around the pointer on sidebar buttons'],
      sidebarRail: ['Blue rail', 'Show a whale-blue rail on the left of the hovered button'],
      thinkingLabel: ['Radiant status label', 'Replace the status row with “Radiant focus for 12s. . .”'],
      diff: ['Diff palette', 'Blue additions and warm deletions, with syntax highlighting intact'],
    })

    /** Switch drawn as SVG so the capsule ends and the knob are exact shapes. */
    function DcSwitchSvg({ value }) {
      const on = value === true
      return h('svg', {
        width: 42,
        height: 24,
        viewBox: '0 0 42 24',
        'aria-hidden': 'true',
        style: { display: 'block', overflow: 'visible' },
      }, [
        h('rect', {
          key: 'track',
          x: 0.5,
          y: 0.5,
          width: 41,
          height: 23,
          rx: 11.5,
          ry: 11.5,
          style: {
            fill: on
              ? 'color-mix(in srgb, var(--dsw-alias-label-primary) 94%, transparent)'
              : 'color-mix(in srgb, var(--dsw-alias-label-tertiary) 44%, transparent)',
            // Only the enabled state carries an outline; keep the SVG geometry fixed.
            stroke: on
              ? 'color-mix(in srgb, var(--dsw-alias-label-primary) 94%, transparent)'
              : 'none',
            strokeWidth: 1,
            transition: 'fill 200ms cubic-bezier(0.22, 1, 0.36, 1), stroke 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          },
        }),
        h('g', {
          key: 'knob',
          style: {
            transform: on ? 'translateX(18px)' : 'translateX(0px)',
            transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          },
        }, h('circle', {
          cx: 12,
          cy: 12,
          r: 9,
          style: {
            fill: on ? 'var(--dsw-alias-bg-base, #17171a)' : 'color-mix(in srgb, var(--dsw-alias-label-primary) 82%, transparent)',
            transition: 'fill 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          },
        })),
      ])
    }

    /** One settings row: a label on the left and a switch on the right. */
    function DcSwitch({ label, description, value, disabled, onChange }) {
      return h('div', { className: 'dc-set-row' }, [
        h('div', { key: 'text', className: 'dc-set-text' }, [
          h('span', { key: 'label', className: 'dc-set-label' }, label),
          description === undefined
            ? null
            : h('span', { key: 'desc', className: 'dc-set-desc' }, description),
        ]),
        h('button', {
          key: 'switch',
          type: 'button',
          role: 'switch',
          disabled,
          'aria-checked': value ? 'true' : 'false',
          'aria-label': label,
          className: 'dc-switch',
          'data-on': value ? 'true' : undefined,
          onClick: () => onChange(!value),
        }, h(DcSwitchSvg, { key: 'glyph', value: value === true })),
      ])
    }

    /** The switch list shown inside the sidebar sheet. */
    function DcSettingsPage() {
      const copy = dcUsesChinese() ? DC_COPY.zh : DC_COPY.en
      const settings = useDcSettings()
      const state = settings.values
      const disabled = settings.status !== 'ready' || !settings.writable || settings.pending
      const update = key => value => dcSetSetting(key, value)
      const reset = () => dcWrite?.(DC_DEFAULT_SETTINGS)
      const group = (title, children) => h('section', { key: title, className: 'dc-set-group' }, [
        h('h3', { key: 'title', className: 'dc-set-group-title' }, title),
        ...children,
      ])
      const item = (key) => {
        const row = copy.items[key]
        return h(DcSwitch, {
          key: key,
          label: row[0],
          description: row[1],
          value: state[key],
          disabled,
          onChange: update(key),
        })
      }
      const zh = dcUsesChinese()
      const status = settings.error
        ? (zh ? '保存未完成。如果刚更新过插件，请完整退出 DSH 重启后再试。' : 'Could not save. If you just updated the plugin, quit and reopen DSH, then try again.')
        : settings.status === 'loading' ? (zh ? '正在读取主题设置…' : 'Loading theme preferences…')
        : settings.status !== 'ready' ? (zh ? '此宿主暂未提供主题设置。' : 'Theme preferences are unavailable on this host.')
        : !settings.writable ? (zh ? '此配置只读。' : 'These preferences are read-only.')
        : settings.pending ? (zh ? '正在保存…' : 'Saving…') : ''
      return h('div', { className: 'dc-set' }, [
        h('p', { key: 'autosave', className: 'dc-settings-status' }, zh ? '更改立即生效并自动保存。' : 'Changes apply immediately and save automatically.'),
        status ? h('p', { key: 'status', className: 'dc-settings-status', role: settings.error ? 'alert' : 'status' }, status) : null,
        group(zh ? '界面与阅读' : 'Interface & reading', [item('reading'), item('code')]),
        group(copy.groups.backdrop, [item('ambient')]),
        group(copy.groups.hero, [
          item('wordmark'), item('field'), item('wave'), item('ripple'),
        ]),
        group(copy.groups.thinking, [
          item('thinkingSphere'), item('thinkingLabel'),
        ]),
        group(copy.groups.composer, [
          item('glass'), item('effortBadge'),
        ]),
        group(copy.groups.sidebar, [
          item('sidebarDots'), item('sidebarRail'),
        ]),
        group(copy.groups.accents, [
          item('bold'), item('focusRing'), item('diff'),
        ]),
        h('div', { key: 'footer', className: 'dc-set-footer' }, [
          h('button', { key: 'reset', type: 'button', className: 'dc-set-reset', disabled, onClick: reset }, copy.reset),
          h('span', { key: 'note', className: 'dc-set-note' }, 'Champion Shimmer UI · 0.2.1 · DeepClear fork'),
        ]),
      ])
    }

    // ----------------------------------------------------------- sidebar entry
    /** Sheet state shared by the sidebar button and the panel itself. */
    let dcSheetOpen = false
    const dcSheetListeners = new Set()
    function dcSetSheetOpen(next) {
      dcSheetOpen = next
      dcSheetListeners.forEach((listener) => listener())
    }
    function useDcSheet() {
      const [open, setOpen] = React.useState(dcSheetOpen)
      React.useEffect(() => {
        const listener = () => setOpen(dcSheetOpen)
        dcSheetListeners.add(listener)
        return () => { dcSheetListeners.delete(listener) }
      }, [])
      return open
    }
    let dcReactDOM = null
    try {
      dcReactDOM = require('react-dom')
    } catch (error) {
      dcReactDOM = null
    }

    /** The floating settings sheet, portalled to the body when react-dom is around. */
    function DcSheet() {
      const open = useDcSheet()
      const panelRef = React.useRef(null)
      React.useEffect(() => {
        if (!open) return undefined
        const previousFocus = document.activeElement
        const panel = panelRef.current
        const focusable = () => panel === null ? [] : [...panel.querySelectorAll('button:not(:disabled), [href], [tabindex="0"]')]
        ;(focusable()[0] || panel)?.focus()
        const onKeyDown = event => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dcSetSheetOpen(false) }
          if (event.key !== 'Tab') return
          const items = focusable()
          const first = items[0] || panel
          const last = items[items.length - 1] || panel
          if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
            event.preventDefault(); last?.focus()
          } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel)) {
            event.preventDefault(); first?.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('keydown', onKeyDown, true)
          if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
        }
      }, [open])
      if (!open) return null
      const panel = h('div', { key: 'panel', className: 'dc-sheet-panel', ref: panelRef, role: 'dialog', 'aria-modal': 'true', tabIndex: -1, 'aria-label': dcUsesChinese() ? DC_COPY.zh.dialog : DC_COPY.en.dialog }, [
        h('div', { key: 'head', className: 'dc-sheet-head' }, [
          h('span', { key: 'title', className: 'dc-sheet-title' }, 'Champion Shimmer UI'),
          h('button', {
            key: 'close',
            type: 'button',
            className: 'dc-sheet-close',
            'aria-label': dcUsesChinese() ? DC_COPY.zh.close : DC_COPY.en.close,
            onClick: () => dcSetSheetOpen(false),
          }, '\u00d7'),
        ]),
        h('div', { key: 'body', className: 'dc-sheet-body' }, h(DcSettingsPage)),
      ])
      const scrim = h('div', {
        key: 'scrim',
        className: 'dc-sheet-scrim',
        onClick: () => dcSetSheetOpen(false),
      })
      const both = h('div', { className: 'dc-sheet-root' }, [scrim, panel])
      if (dcReactDOM !== null && typeof dcReactDOM.createPortal === 'function') {
        return dcReactDOM.createPortal(both, document.body)
      }
      return both
    }

    /** Nine-dot glyph used by the sidebar button and its active state. */
    function DcSettingsIcon({ size = 16, active }) {
      const unit = size / 16
      const points = [
        [3, 3], [8, 3], [13, 3],
        [3, 8], [8, 8], [13, 8],
        [3, 13], [8, 13], [13, 13],
      ]
      return h('svg', {
        viewBox: '0 0 16 16',
        width: size,
        height: size,
        'aria-hidden': 'true',
        style: { display: 'block' },
      }, points.map((point, index) => h('circle', {
        key: index,
        cx: point[0],
        cy: point[1],
        r: 1.35 * unit,
        fill: active ? 'var(--dc-accent)' : 'currentColor',
      })))
    }

    /**
     * Sidebar footer button that opens the sheet.
     *
     * The button carries its own dot field: completely unlit at rest, it surfaces only in a
     * soft pool around the pointer, clipped to the button, and fades away when the pointer
     * leaves. Dots never move; only their brightness changes.
     */
    function DcSidebarAction({ wide }) {
      const open = useDcSheet()
      const { values } = useDcSettings()
      const showDots = values.sidebarDots !== false
      const showRail = values.sidebarRail !== false
      const canvasRef = React.useRef(null)
      React.useEffect(() => {
        if (!showDots && !showRail) return
        const canvas = canvasRef.current
        if (canvas === null) return
        const context = canvas.getContext('2d')
        if (context === null) return
        const button = canvas.parentElement
        if (button === null) return
        const motion = matchMedia('(prefers-reduced-motion: reduce)')
        const state = { x: -999, y: -999, inside: false, alpha: 0, frame: 0, live: false, dirty: false }
        let stopped = false
        let dpr = Math.min(2, devicePixelRatio || 1)

        const measure = () => {
          const rect = canvas.getBoundingClientRect()
          dpr = Math.min(2, devicePixelRatio || 1)
          const width = Math.max(1, Math.round(rect.width * dpr))
          const height = Math.max(1, Math.round(rect.height * dpr))
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width
            canvas.height = height
          }
        }

        const paint = () => {
          state.frame = 0
          if (stopped) return
          const rect = canvas.getBoundingClientRect()
          const width = rect.width
          const height = rect.height
          const target = state.inside ? 1 : 0
          state.alpha = motion.matches ? target : state.alpha + (target - state.alpha) * 0.22
          context.setTransform(dpr, 0, 0, dpr, 0, 0)
          context.clearRect(0, 0, width, height)
          if (!state.inside && state.alpha < 0.02) {
            state.alpha = 0
            state.live = false
            return
          }
          const radius = 64
          const accent = (getComputedStyle(button).getPropertyValue('--dc-accent') || '').trim() || '#7aa4ff'
          const hot = (getComputedStyle(button).getPropertyValue('--dc-shimmer') || '').trim() || '#ffe3a6'
          context.fillStyle = accent
          if (showDots) for (let y = 3; y < height; y += 4) {
            for (let x = 3; x < width; x += 4) {
              const dx = x - state.x
              const dy = y - state.y
              const distance = Math.sqrt(dx * dx + dy * dy)
              if (distance > radius) continue
              const alpha = Math.pow(1 - distance / radius, 1.35) * state.alpha
              if (alpha < 0.02) continue
              context.globalAlpha = Math.min(1, alpha)
              context.fillStyle = distance < 24 ? hot : accent
              context.beginPath()
              context.arc(x, y, distance < 24 ? 0.98 : 0.85, 0, Math.PI * 2)
              context.fill()
            }
          }
          if (showRail) {
            context.fillStyle = accent
            const railHeight = Math.max(6, height - 10)
            const railTop = (height - railHeight) / 2
            context.globalAlpha = Math.min(1, state.alpha * 0.9)
            context.beginPath()
            if (typeof context.roundRect === 'function') {
              context.roundRect(2, railTop, 3, railHeight, 1.5)
            } else {
              context.rect(2, railTop, 3, railHeight)
            }
            context.fill()
            context.globalAlpha = 1
          }
          const moving = state.dirty
          state.dirty = false
          if (motion.matches) {
            if (!state.inside) {
              context.clearRect(0, 0, width, height)
              state.alpha = 0
            }
            state.live = false
            return
          }
          // Idle inside the button: stop the loop until the pointer moves again.
          if (state.inside && state.alpha >= 0.98 && !moving) {
            state.live = false
            return
          }
          if (state.inside || state.alpha >= 0.02) {
            state.frame = requestAnimationFrame(paint)
          } else {
            state.live = false
          }
        }

        const wake = () => {
          if (stopped || state.live) return
          state.live = true
          if (state.frame === 0) state.frame = requestAnimationFrame(paint)
        }

        const track = event => {
          const rect = canvas.getBoundingClientRect()
          state.x = event.clientX - rect.left
          state.y = event.clientY - rect.top
          state.inside = true
          state.dirty = true
          wake()
        }
        const leave = () => {
          state.inside = false
          wake()
        }

        const resizeObserver = new ResizeObserver(() => {
          measure()
          if (state.inside || state.alpha > 0.02) wake()
        })
        resizeObserver.observe(canvas)
        button.addEventListener('pointerenter', track)
        button.addEventListener('pointermove', track)
        button.addEventListener('pointerleave', leave)
        measure()
        return () => {
          stopped = true
          resizeObserver.disconnect()
          button.removeEventListener('pointerenter', track)
          button.removeEventListener('pointermove', track)
          button.removeEventListener('pointerleave', leave)
          if (state.frame !== 0) cancelAnimationFrame(state.frame)
          state.frame = 0
          state.live = false
        }
      }, [showDots, showRail])
      return h('div', { className: 'dc-foot' }, [
        h('button', {
          key: 'button',
          type: 'button',
          className: 'dc-foot-button',
          title: 'Champion Shimmer UI',
          'aria-label': dcUsesChinese() ? DC_COPY.zh.button : DC_COPY.en.button,
          onClick: () => dcSetSheetOpen(!dcSheetOpen),
        }, [
          showDots || showRail
            ? h('canvas', { key: 'dots', ref: canvasRef, className: 'dc-foot-dots', 'aria-hidden': 'true' })
            : null,
          h(DcSettingsIcon, { key: 'icon', size: 16, active: open }),
          wide ? h('span', { key: 'label', className: 'dc-foot-label' }, 'Champion Shimmer UI') : null,
        ]),
        h(DcSheet, { key: 'sheet' }),
      ])
    }

    /**
     * Full-viewport dot lattice and slow light band.
     *
     * The layer is a transparent body child at z-index -1, so it sits above
     * the active wallpaper and below the app root without becoming a hit target.
     * Every frame is only tiny lit dot pixels on a transparent canvas. A short
     * leading ramp lights a dense diagonal pixel row; behind it, individual
     * pixels keep twinkling while their envelope fades smoothly back to the
     * unlit stipple.
     */
    /**
     * Full-viewport dot-matrix light band rendered by WebGL2.
     *
     * The whole background is still individual dots, but the per-dot work now
     * happens on the GPU in a single fullscreen fragment shader. The tilted
     * DEEPSEEK / HARNESS + whale lane tiles are pre-rasterised once per resize
     * and uploaded as R8 textures; JS only updates a handful of uniforms per
     * frame (time, scroll, band/ring state, palette). This removes the old
     * Canvas2D loop over ~50k grid cells, thousands of Path2D arcs and dozens of
     * full-screen fills.
     */
    function dcStartAtmosphere() {
      if (typeof document === 'undefined' || !document.body) return () => {}
      const root = document.documentElement
      for (const stale of document.querySelectorAll('.dc-atmosphere')) stale.remove()
      const layer = document.createElement('div')
      layer.className = 'dc-atmosphere'
      layer.setAttribute('aria-hidden', 'true')
      const canvas = document.createElement('canvas')
      canvas.className = 'dc-atmosphere-canvas'
      layer.append(canvas)
      document.body.append(layer)
      const gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      })
      if (gl === null) {
        layer.remove()
        console.warn('[champion-shimmer-ui] WebGL2 is unavailable; ambient light band disabled')
        return () => {}
      }

      const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
      const PITCH = 7.3
      const START = 3.65
      const PERIOD = 12667
      const FRAME_INTERVAL = 1000 / 24
      const LEAD = 110
      const TAIL = 150
      const TAIL_LETTER = 380
      const SWEEP_TRAVEL_TAIL = 650
      const CORE_HALF = 0
      const BEND_MAX = 72
      const FADE_POWER = 1.2
      const LETTER_POWER = 1.15
      const FLICKER_RADIUS = 68
      const FLASH_HZ = 7.6
      const AFTERGLOW_LEVEL = 0.32
      const LEVELS = 24
      const DIAG_X = 0.84
      const DIAG_Y = 0.54
      const DIAG_LENGTH = Math.hypot(DIAG_X, DIAG_Y)
      const UX = DIAG_X / DIAG_LENGTH
      const UY = DIAG_Y / DIAG_LENGTH
      const TAU = Math.PI * 2
      const palettes = {
        light: {
          blue: [40, 92, 175],
          warm: [166, 98, 12],
          bluePeak: 0.46,
          warmPeak: 0.52,
        },
        dark: {
          blue: [168, 207, 255],
          warm: [255, 218, 146],
          bluePeak: 0.70,
          warmPeak: 0.72,
        },
      }

      // Slanted lanes rise to the right by about 30 degrees; glyphs rotate with
      // the lane and adjacent lanes scroll alternately opposite directions.
      const LANE_SLOPE = 0.58
      const LANE_MAG = Math.hypot(1, LANE_SLOPE)
      const LANE_X = 1 / LANE_MAG
      const LANE_Y = -LANE_SLOPE / LANE_MAG
      const LANE_NX = -LANE_Y
      const LANE_NY = LANE_X
      // Whale icon silhouette, quantised to 30×22 alpha cells from the supplied
      // white-on-dark reference mark.
      const WHALE_COLUMNS = 30
      const WHALE_ROWS = 22
      const WHALE_GRID = [
        '000000000000000000003000000000',
        '0000003666579bd30002f910000011',
        '00008dfffffffff00004ffd40002f4',
        '0009fffffffffff20002fffa28bff3',
        '006ffffffffffffd8001fffefffff1',
        '01effffffffffffffb407effffff50',
        '09fffffffffffffffff402dffff600',
        '0ffffffffffffffffffc209ff82000',
        '3f9002afffffffffffffd8ff900000',
        '3f80000149fffffa648fffff700000',
        '4f900000007ffff9d20affff000000',
        '2fb000000018fffff407fffc000000',
        '1df2000000017efffe9bfff9000000',
        '06fb0000000006fffffffff4000000',
        '02ff80000000008fffffffd0000000',
        '00dfd4000010002fffffff40000000',
        '004ffe6000bb710affffe400000000',
        '0006fff8009ffd806ffffd80000000',
        '00008ffffdfffff624dffff7000000',
        '000002efffffffffff88bb93000000',
        '000000389abbbba872000000000000',
        '000000000000000000000000000000',
      ]

      // Send-click flourish timings (ms).
      const BURST_EXPAND_MS = 760
      const BURST_HOLD_MS = 150
      const BURST_CONTRACT_MS = 860
      const BURST_MORPH_MS = 420
      const BURST_CIRCLE_MS = BURST_EXPAND_MS + BURST_HOLD_MS + BURST_CONTRACT_MS
      const BURST_TOTAL_MS = BURST_CIRCLE_MS + BURST_MORPH_MS
      const BURST_UI_QUIET_MS = 320

      let frame = 0
      let stopped = false
      let dpr = 1
      let width = 0
      let height = 0
      let lastPaint = -Infinity
      const clockStart = performance.now()
      let sendBurstState = null
      let sweepClockOffset = 0
      let lanePausedMs = 0
      let lanePauseLast = 0
      let pendingBurst = null
      let burstQuietUntil = 0

      let tileKey = ''
      let laneCount = 0
      let laneStep = 0
      let laneFont = 0
      let laneTileHeight = 0
      let laneTiles = []
      let gridColumns = 0
      let gridRows = 0
      const tileTextures = [gl.createTexture(), gl.createTexture()]

      const currentPalette = () => document.body.hasAttribute('data-ds-dark-theme') ? palettes.dark : palettes.light
      const clearSurface = () => {
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
      }
      const measure = () => {
        width = Math.max(1, window.innerWidth)
        height = Math.max(1, window.innerHeight)
        dpr = Math.min(2, window.devicePixelRatio || 1)
        const pixelWidth = Math.round(width * dpr)
        const pixelHeight = Math.round(height * dpr)
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth
          canvas.height = pixelHeight
        }
      }

      /* --------------------------------------------------------- GL program */
      const vertexSource = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`
      const fragmentSource = `#version 300 es
precision highp float;
precision highp int;
#define PITCH ${PITCH.toFixed(3)}
#define START ${START.toFixed(3)}
#define UX ${UX.toFixed(6)}
#define UY ${UY.toFixed(6)}
#define LEAD ${LEAD.toFixed(1)}
#define TAIL ${TAIL.toFixed(1)}
#define TAIL_LETTER ${TAIL_LETTER.toFixed(1)}
#define CORE_HALF ${CORE_HALF.toFixed(1)}
#define FADE_POWER ${FADE_POWER.toFixed(2)}
#define LETTER_POWER ${LETTER_POWER.toFixed(2)}
#define FLICKER_RADIUS ${FLICKER_RADIUS.toFixed(1)}
#define AFTERGLOW_LEVEL ${AFTERGLOW_LEVEL.toFixed(3)}
#define LEVELS ${LEVELS.toFixed(1)}
#define GLYPH_MIN 0.2196078431

uniform vec2 uCanvasPx;
uniform float uDpr;
uniform float uSeconds;
uniform float uScroll;
uniform float uShutter;
uniform vec3 uBlue;
uniform vec3 uWarm;
uniform float uBluePeak;
uniform float uWarmPeak;
uniform float uMode;
uniform float uHead;
uniform vec2 uRingCenter;
uniform float uRadius;
uniform float uHalfWidth;
uniform float uStrength;
uniform float uMorph;
uniform float uMorphHead;
uniform float uLaneCount;
uniform float uLaneStep;
uniform float uTileW0;
uniform float uTileW1;
uniform float uTileH;
uniform float uLaneNX;
uniform float uLaneNY;
uniform float uLaneX;
uniform float uLaneY;
uniform vec2 uGridMax;
uniform sampler2D uTile0;
uniform sampler2D uTile1;
out vec4 outColor;

uint hashU(int c, int r) {
  uint a = uint(c + 1) * 374761393u + uint(r + 1) * 668265263u;
  a = (a ^ (a >> 13u)) * 1274126177u;
  return a ^ (a >> 16u);
}
float randCell(int c, int r) {
  return float(hashU(c, r)) / 4294967296.0;
}

vec2 tileAt(float wx, float wy) {
  // wx/wy are always a lattice centre ±PITCH; recover its integer grid cell.
  float gx = floor((wx - START) / PITCH + 0.5);
  float gy = floor((wy - START) / PITCH + 0.5);
  if (gx < -0.01 || gy < -0.01 || gx > uGridMax.x + 0.01 || gy > uGridMax.y + 0.01) return vec2(0.0);
  float normal = uLaneNX * wx + uLaneNY * wy;
  float lane = floor(normal / uLaneStep);
  if (lane < 0.0 || lane >= uLaneCount) return vec2(0.0);
  float v = floor(normal - (lane + 0.5) * uLaneStep + uTileH * 0.5);
  if (v < 0.0 || v >= uTileH) return vec2(0.0);
  float along = uLaneX * wx + uLaneY * wy;
  bool even = mod(lane, 2.0) < 0.5;
  float shift = even ? uScroll : -uScroll;
  float tw = even ? uTileW0 : uTileW1;
  float u = mod(along - shift, tw);
  int ui = clamp(int(floor(u)), 0, int(tw) - 1);
  int vi = clamp(int(v), 0, int(uTileH) - 1);
  return even ? texelFetch(uTile0, ivec2(ui, vi), 0).rg
              : texelFetch(uTile1, ivec2(ui, vi), 0).rg;
}

float normalEnv(float a, bool glyph) {
  if (a >= -CORE_HALF && a <= CORE_HALF) return 1.0;
  if (a > CORE_HALF) {
    float ramp = 1.0 - (a - CORE_HALF) / LEAD;
    return ramp > 0.0 ? ramp * ramp * (3.0 - 2.0 * ramp) : 0.0;
  }
  float behind = -a - CORE_HALF;
  float remain = 1.0 - behind / (glyph ? TAIL_LETTER : TAIL);
  if (remain <= 0.0) return 0.0;
  return pow(remain, glyph ? LETTER_POWER : FADE_POWER);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x / uDpr, (uCanvasPx.y - gl_FragCoord.y) / uDpr);
  vec2 rel = (p - START) / PITCH;
  ivec2 cell = ivec2(floor(rel + 0.5));
  if (cell.x < 0 || cell.y < 0 || float(cell.x) > uGridMax.x || float(cell.y) > uGridMax.y) {
    outColor = vec4(0.0);
    return;
  }
  vec2 center = vec2(START) + vec2(cell) * PITCH;
  float dist = length(p - center);
  if (dist > 2.8) {
    outColor = vec4(0.0);
    return;
  }
  float diag = center.x * UX + center.y * UY;
  float ahead = 0.0;
  float envelope = 0.0;
  vec2 tex = vec2(0.0);
  bool glyph = false;
  if (uMode < 0.5) {
    ahead = diag - uHead;
    // Reject cells outside the widest possible band before paying for the
    // lane/tile lookup. The glyph tail (380) is the longest possible range.
    if (ahead > LEAD || ahead < -TAIL_LETTER) {
      outColor = vec4(0.0);
      return;
    }
    tex = tileAt(center.x, center.y);
    glyph = tex.r * 255.0 >= 56.0;
    envelope = pow(normalEnv(ahead, glyph), 1.8);
  } else {
    vec2 d = center - uRingCenter;
    float ds = dot(d, d);
    float outer = uRadius + uHalfWidth;
    float inner = max(0.0, uRadius - uHalfWidth);
    float ringAhead = 0.0;
    float ringEnv = 0.0;
    if (ds <= outer * outer && ds >= inner * inner) {
      ringAhead = sqrt(ds) - uRadius;
      float rr = abs(ringAhead) / uHalfWidth;
      if (rr < 1.0) {
        float ring = 1.0 - rr * rr * (3.0 - 2.0 * rr);
        ringEnv = pow(ring, 1.6);
      }
    }
    if (uMode < 1.5) {
      envelope = ringEnv * uStrength;
      ahead = ringAhead;
      if (envelope < 0.012) {
        outColor = vec4(0.0);
        return;
      }
      tex = tileAt(center.x, center.y);
      glyph = tex.r * 255.0 >= 56.0;
    } else {
      float bandAhead = diag - uMorphHead;
      bool bandInRange = bandAhead <= LEAD && bandAhead >= -TAIL_LETTER;
      if (ringEnv < 0.012 && !bandInRange) {
        outColor = vec4(0.0);
        return;
      }
      tex = tileAt(center.x, center.y);
      glyph = tex.r * 255.0 >= 56.0;
      float bandEnv = bandInRange ? pow(normalEnv(bandAhead, glyph), 1.8) : 0.0;
      envelope = (1.0 - uMorph) * ringEnv + uMorph * bandEnv;
      ahead = (ringEnv > 0.0 && bandEnv >= 0.012)
        ? ((1.0 - uMorph) * ringAhead + uMorph * bandAhead)
        : (bandEnv >= 0.012 ? bandAhead : ringAhead);
    }
  }
  if (envelope < 0.012) {
    outColor = vec4(0.0);
    return;
  }
  float contour = 1.0;
  if (glyph) {
    // The green channel is an edge flag baked into the tile once per resize,
    // so the fragment shader needs exactly one texelFetch per visible dot.
    contour = tex.g > 0.5 ? 1.08 : (0.44 + 0.56 * exp(min(0.0, ahead) / 75.0));
  }
  int col = cell.x;
  int row = cell.y;
  float cover = tex.r;
  float across = center.y * UX - center.x * UY;
  float variation = 0.78 + 0.22 * randCell(col + 7, row + 53);
  float pocket = 0.84 + 0.08 * (1.0 + sin(across * 0.024 - uSeconds * 1.25 + 0.9));
  float textLift = 0.45 + 0.68 * cover;
  float flickerT = min(1.0, abs(ahead) / FLICKER_RADIUS);
  float flickerMask = 1.0 - flickerT * flickerT * (3.0 - 2.0 * flickerT);
  float gate = AFTERGLOW_LEVEL + flickerMask * (uShutter - AFTERGLOW_LEVEL);
  float warmMix = flickerMask * pow(envelope, 0.8);
  bool warmCell = randCell(col + 101, row + 37) < 0.08 + 0.64 * warmMix;
  float intensity = envelope * variation * pocket * gate * textLift * contour;
  if (intensity <= 0.018) {
    outColor = vec4(0.0);
    return;
  }
  float level = clamp(floor(intensity * LEVELS + 0.5), 1.0, LEVELS);
  float dotRadius = 2.42 + 0.31 * envelope;
  float aa = 0.7 / uDpr;
  float coverage = 1.0 - smoothstep(dotRadius - aa, dotRadius + aa, dist);
  if (coverage <= 0.0) {
    outColor = vec4(0.0);
    return;
  }
  float alpha = (warmCell ? uWarmPeak : uBluePeak) * (level / LEVELS) * coverage;
  vec3 color = warmCell ? uWarm : uBlue;
  outColor = vec4(color * alpha, alpha);
}`

      let program = null
      let vao = null
      const uniformNames = [
        'uCanvasPx', 'uDpr', 'uSeconds', 'uScroll', 'uShutter', 'uBlue', 'uWarm', 'uBluePeak', 'uWarmPeak',
        'uMode', 'uHead', 'uRingCenter', 'uRadius', 'uHalfWidth', 'uStrength', 'uMorph', 'uMorphHead',
        'uLaneCount', 'uLaneStep', 'uTileW0', 'uTileW1', 'uTileH', 'uLaneNX', 'uLaneNY', 'uLaneX', 'uLaneY',
        'uGridMax', 'uTile0', 'uTile1',
      ]
      const uniforms = {}
      try {
        const compile = (type, source) => {
          const shader = gl.createShader(type)
          if (shader === null) throw new Error('createShader failed')
          gl.shaderSource(shader, source)
          gl.compileShader(shader)
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const log = gl.getShaderInfoLog(shader) || 'unknown shader error'
            gl.deleteShader(shader)
            throw new Error(log)
          }
          return shader
        }
        const vertexShader = compile(gl.VERTEX_SHADER, vertexSource)
        const fragmentShader = compile(gl.FRAGMENT_SHADER, fragmentSource)
        program = gl.createProgram()
        if (program === null) throw new Error('createProgram failed')
        gl.attachShader(program, vertexShader)
        gl.attachShader(program, fragmentShader)
        gl.linkProgram(program)
        gl.deleteShader(vertexShader)
        gl.deleteShader(fragmentShader)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(program) || 'program link failed')
        }
        gl.useProgram(program)
        for (const name of uniformNames) uniforms[name] = gl.getUniformLocation(program, name)
        vao = gl.createVertexArray()
        gl.bindVertexArray(vao)
        gl.disable(gl.DEPTH_TEST)
        gl.disable(gl.BLEND)
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
        gl.uniform1i(uniforms.uTile0, 0)
        gl.uniform1i(uniforms.uTile1, 1)
      } catch (error) {
        console.error('[champion-shimmer-ui] ambient shader failed:', error)
        if (program !== null) gl.deleteProgram(program)
        layer.remove()
        return () => {}
      }

      /* ----------------------------------------------- pre-rasterised masks */
      const ensureTiles = () => {
        const key = width + '|' + height
        if (key === tileKey) return
        tileKey = key
        laneFont = height * 0.125
        const slot = laneFont * 0.90
        laneTileHeight = Math.ceil(laneFont * 1.45)
        const whaleMask = document.createElement('canvas')
        whaleMask.width = WHALE_COLUMNS
        whaleMask.height = WHALE_ROWS
        const whaleContext = whaleMask.getContext('2d')
        if (whaleContext !== null) {
          const pixels = whaleContext.createImageData(WHALE_COLUMNS, WHALE_ROWS)
          for (let row = 0; row < WHALE_ROWS; row += 1) {
            const line = WHALE_GRID[row]
            for (let column = 0; column < WHALE_COLUMNS; column += 1) {
              const index = (row * WHALE_COLUMNS + column) * 4
              pixels.data[index] = 255
              pixels.data[index + 1] = 255
              pixels.data[index + 2] = 255
              pixels.data[index + 3] = Number.parseInt(line[column], 16) * 17
            }
          }
          whaleContext.putImageData(pixels, 0, 0)
        }
        const words = ['DEEPSEEK', 'HARNESS']
        laneTiles = words.map(word => {
          const wordRepeats = 2
          const tileSlots = word.length * wordRepeats + 1
          const tileWidth = Math.round(slot * tileSlots)
          const tile = document.createElement('canvas')
          tile.width = tileWidth
          tile.height = laneTileHeight
          const g = tile.getContext('2d')
          if (g === null) return { width: tileWidth, height: laneTileHeight, mask: new Uint8Array(tileWidth * laneTileHeight) }
          g.font = '800 ' + laneFont.toFixed(1) + 'px "Segoe UI", system-ui, sans-serif'
          g.fillStyle = '#ffffff'
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          for (let index = 0; index < word.length * wordRepeats; index += 1) {
            g.fillText(word[index % word.length], (index + 0.5) * slot, laneTileHeight / 2)
          }
          if (whaleContext !== null) {
            const whaleWidth = slot * 1.06
            const whaleHeight = whaleWidth * (WHALE_ROWS / WHALE_COLUMNS)
            const whaleCenterX = (word.length * wordRepeats + 0.5) * slot
            g.imageSmoothingEnabled = true
            g.drawImage(whaleMask, whaleCenterX - whaleWidth / 2, laneTileHeight / 2 - whaleHeight / 2, whaleWidth, whaleHeight)
          }
          const rgbaData = g.getImageData(0, 0, tileWidth, laneTileHeight).data
          const mask = new Uint8Array(tileWidth * laneTileHeight)
          for (let index = 0; index < mask.length; index += 1) mask[index] = rgbaData[index * 4 + 3]
          tile.width = 1
          tile.height = 1
          return { width: tileWidth, height: laneTileHeight, mask }
        })
        whaleMask.width = 1
        whaleMask.height = 1
        // Bake the glyph outline flag into the tile's green channel. A world
        // lattice step (±PITCH in x/y) maps to a fixed offset in lane space, so
        // the 8-neighbour outline test is translation-invariant and can be
        // evaluated once here instead of 9 texture fetches per dot fragment.
        const outlineU = []
        const outlineV = []
        for (const [dx, dy] of [[-PITCH, -PITCH], [0, -PITCH], [PITCH, -PITCH], [-PITCH, 0], [PITCH, 0], [-PITCH, PITCH], [0, PITCH], [PITCH, PITCH]]) {
          outlineU.push(Math.round(LANE_X * dx + LANE_Y * dy))
          outlineV.push(Math.round(LANE_NX * dx + LANE_NY * dy))
        }
        for (let index = 0; index < laneTiles.length; index += 1) {
          const tile = laneTiles[index]
          const alphaMask = tile.mask
          const data = new Uint8Array(alphaMask.length * 2)
          for (let row = 0; row < tile.height; row += 1) {
            for (let col = 0; col < tile.width; col += 1) {
              const pixel = row * tile.width + col
              const alpha = alphaMask[pixel]
              data[pixel * 2] = alpha
              if (alpha < 56) continue
              let edge = false
              for (let k = 0; k < outlineU.length; k += 1) {
                const neighborRow = row + outlineV[k]
                if (neighborRow < 0 || neighborRow >= tile.height) {
                  edge = true
                  break
                }
                const neighborCol = ((col + outlineU[k]) % tile.width + tile.width) % tile.width
                if (alphaMask[neighborRow * tile.width + neighborCol] < 56) {
                  edge = true
                  break
                }
              }
              if (edge) data[pixel * 2 + 1] = 255
            }
          }
          tile.mask = null
          gl.bindTexture(gl.TEXTURE_2D, tileTextures[index])
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, tile.width, tile.height, 0, gl.RG, gl.UNSIGNED_BYTE, data)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        }
        const normalSpan = LANE_NX * width + LANE_NY * height
        laneCount = Math.max(4, Math.min(12, Math.round(normalSpan / (laneFont * 1.08))))
        laneStep = normalSpan / laneCount
        gridColumns = Math.floor((width - START) / PITCH) + 1
        gridRows = Math.floor((height - START) / PITCH) + 1
      }

      const paint = now => {
        frame = 0
        if (stopped) return
        if (root.classList.contains('dc-off-ambient') || document.hidden) {
          sendBurstState = null
          pendingBurst = null
          burstQuietUntil = 0
          root.classList.remove('dc-burst-quiet')
          clearSurface()
          return
        }
        const reduced = motion.matches
        const burstRunning = (sendBurstState !== null && now >= sendBurstState.start) || pendingBurst !== null
        const frameGap = burstRunning ? 1000 / 60 : FRAME_INTERVAL
        if (!reduced && now - lastPaint < frameGap - 1) {
          frame = requestAnimationFrame(paint)
          return
        }
        lastPaint = now
        measure()
        ensureTiles()
        if (pendingBurst !== null) {
          // Adaptive send start: let the click's own React commit and message
          // render occupy this frame, then start the ring on the following frame.
          if (pendingBurst.waitFrames > 0) {
            pendingBurst.waitFrames -= 1
          } else {
            sendBurstState = { start: now, x: pendingBurst.x, y: pendingBurst.y }
            pendingBurst = null
            burstQuietUntil = now + BURST_UI_QUIET_MS
          }
        }
        if (burstQuietUntil !== 0 && now >= burstQuietUntil) {
          burstQuietUntil = 0
          root.classList.remove('dc-burst-quiet')
        }
        const palette = currentPalette()
        const elapsed = reduced ? 0 : Math.max(0, now - clockStart)
        const seconds = elapsed / 1000
        // Background lanes stay still for the whole send flourish; subtract the
        // accumulated pause from the scroll clock so normal motion resumes from
        // the same position with no jump.
        if (!reduced && sendBurstState !== null) {
          if (lanePauseLast !== 0) lanePausedMs += Math.max(0, now - lanePauseLast)
          lanePauseLast = now
        } else {
          lanePauseLast = 0
        }
        const minHead = Math.min(0, width * UX) + Math.min(0, height * UY)
        const maxHead = Math.max(0, width * UX) + Math.max(0, height * UY)
        const travel = maxHead - minHead + 2 * BEND_MAX + 2 * CORE_HALF + LEAD + SWEEP_TRAVEL_TAIL + 40
        const headBase = minHead - BEND_MAX - CORE_HALF - LEAD - 20
        let sendBurst = null
        if (sendBurstState !== null) {
          const age = now - sendBurstState.start
          if (age >= BURST_TOTAL_MS) {
            const burstDiag = sendBurstState.x * UX + sendBurstState.y * UY
            const headTarget = burstDiag + BURST_MORPH_MS * travel / PERIOD
            const targetPhase = (((headTarget - headBase) / travel) % 1 + 1) % 1
            sweepClockOffset = elapsed + (0.10 - targetPhase) * PERIOD
            sendBurstState = null
          } else if (age >= 0) {
            const farX = Math.max(sendBurstState.x, width - sendBurstState.x)
            const farY = Math.max(sendBurstState.y, height - sendBurstState.y)
            const maxRadius = Math.hypot(farX, farY) + 24
            const targetRadius = Math.max(58, Math.min(110, Math.min(width, height) * 0.07))
            if (age < BURST_EXPAND_MS) {
              const progress = Math.min(1, age / BURST_EXPAND_MS)
              const fade = Math.min(1, Math.max(0, (1 - progress) / 0.18))
              const smoothFade = fade * fade * (3 - 2 * fade)
              sendBurst = {
                mode: 'ring',
                x: sendBurstState.x,
                y: sendBurstState.y,
                radius: targetRadius + (maxRadius - targetRadius) * progress,
                halfWidth: 74 + 22 * Math.sin(Math.PI * progress),
                strength: smoothFade,
              }
            } else if (age < BURST_EXPAND_MS + BURST_HOLD_MS) {
              sendBurst = { mode: 'hold' }
            } else if (age < BURST_CIRCLE_MS) {
              const progress = Math.min(1, (age - BURST_EXPAND_MS - BURST_HOLD_MS) / BURST_CONTRACT_MS)
              sendBurst = {
                mode: 'ring',
                x: sendBurstState.x,
                y: sendBurstState.y,
                radius: targetRadius + (maxRadius - targetRadius) * (1 - progress),
                halfWidth: 74 + 20 * Math.sin(Math.PI * progress),
                strength: 1,
              }
            } else {
              const progress = Math.min(1, (age - BURST_CIRCLE_MS) / BURST_MORPH_MS)
              const morph = progress * progress * (3 - 2 * progress)
              const burstDiag = sendBurstState.x * UX + sendBurstState.y * UY
              sendBurst = {
                mode: 'morph',
                x: sendBurstState.x,
                y: sendBurstState.y,
                radius: targetRadius,
                halfWidth: 74,
                strength: 1,
                morph,
                morphHead: burstDiag + (age - BURST_CIRCLE_MS) * travel / PERIOD,
              }
            }
          }
        }
        const phase = reduced ? 0.36 : ((((elapsed - sweepClockOffset) / PERIOD + 0.10) % 1) + 1) % 1
        const head = headBase + phase * travel
        const outerMin = head - BEND_MAX - CORE_HALF - TAIL_LETTER
        const outerMax = head + BEND_MAX + CORE_HALF + LEAD
        const skipFrame = (sendBurst !== null && sendBurst.mode === 'hold')
          || (sendBurst === null && (outerMax < minHead || outerMin > maxHead))
        const wave = 0.5 + 0.5 * Math.sin(seconds * TAU * FLASH_HZ)
        const pulse = wave * wave * (3 - 2 * wave)
        const shutter = reduced ? 0.84 : 0.52 + 0.48 * pulse
        const scroll = laneFont * 0.36 * (Math.max(0, elapsed - lanePausedMs) / 1000)

        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        if (!skipFrame) {
          gl.useProgram(program)
          gl.bindVertexArray(vao)
          gl.activeTexture(gl.TEXTURE0)
          gl.bindTexture(gl.TEXTURE_2D, tileTextures[0])
          gl.activeTexture(gl.TEXTURE1)
          gl.bindTexture(gl.TEXTURE_2D, tileTextures[1])
          gl.uniform2f(uniforms.uCanvasPx, canvas.width, canvas.height)
          gl.uniform1f(uniforms.uDpr, dpr)
          gl.uniform1f(uniforms.uSeconds, seconds)
          gl.uniform1f(uniforms.uScroll, scroll)
          gl.uniform1f(uniforms.uShutter, shutter)
          gl.uniform3f(uniforms.uBlue, palette.blue[0] / 255, palette.blue[1] / 255, palette.blue[2] / 255)
          gl.uniform3f(uniforms.uWarm, palette.warm[0] / 255, palette.warm[1] / 255, palette.warm[2] / 255)
          gl.uniform1f(uniforms.uBluePeak, palette.bluePeak)
          gl.uniform1f(uniforms.uWarmPeak, palette.warmPeak)
          const ring = sendBurst !== null && (sendBurst.mode === 'ring' || sendBurst.mode === 'morph') ? sendBurst : null
          gl.uniform1f(uniforms.uMode, sendBurst === null ? 0 : (sendBurst.mode === 'ring' ? 1 : 2))
          gl.uniform1f(uniforms.uHead, head)
          gl.uniform2f(uniforms.uRingCenter, ring === null ? 0 : ring.x, ring === null ? 0 : ring.y)
          gl.uniform1f(uniforms.uRadius, ring === null ? 0 : ring.radius)
          gl.uniform1f(uniforms.uHalfWidth, ring === null ? 1 : ring.halfWidth)
          gl.uniform1f(uniforms.uStrength, ring === null ? 0 : ring.strength)
          gl.uniform1f(uniforms.uMorph, sendBurst !== null && sendBurst.mode === 'morph' ? sendBurst.morph : 0)
          gl.uniform1f(uniforms.uMorphHead, sendBurst !== null && sendBurst.mode === 'morph' ? sendBurst.morphHead : 0)
          gl.uniform1f(uniforms.uLaneCount, laneCount)
          gl.uniform1f(uniforms.uLaneStep, laneStep)
          gl.uniform1f(uniforms.uTileW0, laneTiles[0] ? laneTiles[0].width : 1)
          gl.uniform1f(uniforms.uTileW1, laneTiles[1] ? laneTiles[1].width : 1)
          gl.uniform1f(uniforms.uTileH, laneTileHeight)
          gl.uniform1f(uniforms.uLaneNX, LANE_NX)
          gl.uniform1f(uniforms.uLaneNY, LANE_NY)
          gl.uniform1f(uniforms.uLaneX, LANE_X)
          gl.uniform1f(uniforms.uLaneY, LANE_Y)
          gl.uniform2f(uniforms.uGridMax, gridColumns - 1, gridRows - 1)
          gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
        if (!reduced) frame = requestAnimationFrame(paint)
      }

      const restart = () => {
        if (frame) cancelAnimationFrame(frame)
        frame = 0
        if (stopped) return
        if (root.classList.contains('dc-off-ambient') || document.hidden) {
          sendBurstState = null
          pendingBurst = null
          burstQuietUntil = 0
          root.classList.remove('dc-burst-quiet')
          clearSurface()
          return
        }
        lastPaint = -Infinity
        if (motion.matches) paint(performance.now())
        else frame = requestAnimationFrame(paint)
      }

      const onDocumentClick = event => {
        if (stopped || motion.matches || root.classList.contains('dc-off-ambient') || document.hidden) return
        const target = event.target instanceof Element ? event.target : null
        if (target === null) return
        const button = target.closest('[data-composer-card] button[class*="primary"], [data-composer-card] button[aria-busy]')
        if (button === null || button.disabled) return
        if (button.querySelector('svg rect') !== null) return
        if (button.getAttribute('aria-busy') === 'true' || button.hasAttribute('data-sending')) return
        const rect = button.getBoundingClientRect()
        const x = Number.isFinite(event.clientX) && event.clientX > 0 ? event.clientX : rect.left + rect.width / 2
        const y = Number.isFinite(event.clientY) && event.clientY > 0 ? event.clientY : rect.top + rect.height / 2
        pendingBurst = { x, y, waitFrames: 1 }
        root.classList.add('dc-burst-quiet')
        lastPaint = -Infinity
        if (frame === 0) frame = requestAnimationFrame(paint)
      }

      // Stay later than the wallpaper negative-z body child so the light sits
      // above an active photograph, not behind it.
      const keepAboveWallpaper = () => {
        const wallpaper = document.querySelector('body > .cyre-bg')
        if (wallpaper !== null
          && (layer.compareDocumentPosition(wallpaper) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) {
          document.body.append(layer)
        }
      }
      keepAboveWallpaper()

      let wasActive = !root.classList.contains('dc-off-ambient') && !document.hidden
      let wasDark = document.body.hasAttribute('data-ds-dark-theme')
      const syncState = () => {
        keepAboveWallpaper()
        const nextActive = !stopped && !root.classList.contains('dc-off-ambient') && !document.hidden
        const nextDark = document.body.hasAttribute('data-ds-dark-theme')
        if (nextActive === wasActive && nextDark === wasDark) return
        wasActive = nextActive
        wasDark = nextDark
        restart()
      }
      const observer = new MutationObserver(syncState)
      observer.observe(root, { attributes: true, attributeFilter: ['class'] })
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ['data-ds-dark-theme'],
        childList: true,
      })
      const onVisibility = () => syncState()
      const onMotion = () => restart()
      const onResize = () => {
        if (motion.matches) restart()
      }
      document.addEventListener('visibilitychange', onVisibility)
      document.addEventListener('click', onDocumentClick, true)
      window.addEventListener('resize', onResize)
      motion.addEventListener('change', onMotion)
      restart()

      return () => {
        stopped = true
        if (frame) cancelAnimationFrame(frame)
        observer.disconnect()
        document.removeEventListener('visibilitychange', onVisibility)
        document.removeEventListener('click', onDocumentClick, true)
        window.removeEventListener('resize', onResize)
        motion.removeEventListener('change', onMotion)
        root.classList.remove('dc-burst-quiet')
        for (const texture of tileTextures) if (texture !== null) gl.deleteTexture(texture)
        if (vao !== null) gl.deleteVertexArray(vao)
        if (program !== null) gl.deleteProgram(program)
        layer.remove()
      }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        dcPlaySplash()
        ctx.effect(() => {
          dcMounted = true
          dcApplySettings()
          return () => {
            dcMounted = false
            dcWrite = null
            dcSetSheetOpen(false)
            for (const className of Object.values(DC_OFF_CLASS)) document.documentElement.classList.remove(className)
            for (const dispose of dcThemeLayers.values()) dispose()
            dcThemeLayers.clear()
            dcTheme = null
          }
        }, 'champion-shimmer-ui: lifecycle')
        ctx.effect(() => {
          const style = document.createElement('style')
          style.dataset.dshPlugin = 'champion-shimmer-ui'
          style.textContent = CSS
          document.head.append(style)
          return () => style.remove()
        }, 'champion-shimmer-ui: styles')
        ctx.effect(() => {
          const syncIdle = () => {
            document.documentElement.classList.toggle('dc-runtime-idle', document.hidden)
          }
          document.addEventListener('visibilitychange', syncIdle)
          syncIdle()
          return () => {
            document.removeEventListener('visibilitychange', syncIdle)
            document.documentElement.classList.remove('dc-runtime-idle')
          }
        }, 'champion-shimmer-ui: hidden animation pause')
        ctx.effect(() => dcStartAtmosphere(), 'champion-shimmer-ui: full-screen atmosphere')
        ctx.inject(['theme'], scope => {
          scope.effect(() => {
            dcTheme = scope.theme
            dcSyncTheme()
            return () => {
              for (const dispose of dcThemeLayers.values()) dispose()
              dcThemeLayers.clear()
              dcTheme = null
            }
          }, 'champion-shimmer-ui: token layers')
        })
        ctx.effect(() => {
          const sync = () => {
            const enabled = dcGetSnapshot().values.effortBadge !== false
            const label = enabled ? dcEffortLabel() : null
            dcPaintEffort(label !== null && !DC_EFFORT_OFF.test(label) ? label : null)
          }
          sync()
          const timer = setInterval(sync, 500)
          return () => {
            clearInterval(timer)
            const card = document.querySelector('[data-composer-card]')
            if (card !== null) {
              card.removeAttribute('data-dc-effort')
              card.classList.remove('dc-effort-on', 'dc-effort-max')
            }
          }
        }, 'champion-shimmer-ui: effort badge')
        // Fresh conversation on every launch. The service may not be reachable the first
        // moment the shell is up, so retry for a few seconds and leave a manual trigger.
        ctx.inject(['uiWorkspace'], scope => {
          const open = tries => {
            try {
              if (typeof scope.uiWorkspace.startSession === 'function') {
                scope.uiWorkspace.startSession()
                console.info('[champion-shimmer-ui] opened a new session on launch')
                return
              }
            } catch (error) {
              console.warn('[champion-shimmer-ui] new session failed', error)
              return
            }
            if (tries < 30) window.setTimeout(() => open(tries + 1), 400)
          }
          window.__dcNewSession = () => open(0)
          scope.effect(() => {
            const timer = window.setTimeout(() => open(0), 2500)
            return () => window.clearTimeout(timer)
          }, 'champion-shimmer-ui: new session on launch')
        })
        ctx.inject(['configForms'], dcConnectSettings)
        const add = (name, options, Component) => ctx.slots.inject(name,
          () => ctx.slots.register({ name, ...options }, dcSafe(Component)))
        add('conversation.hero.frame', { id: 'dot-wordmark', order: 20 }, HeroFrame)
        add('sidebar.footer.action', { id: 'champion-shimmer-ui', order: 5, label: () => 'Champion Shimmer UI' }, DcSidebarAction)
        add('shell.overlay', { id: 'dc-ambient', order: 5 }, DcOverlay)
        add('shell.overlay', { id: 'dc-sidebar-dots', order: 6 }, DcSidebarDots)
        add('shell.overlay', { id: 'dc-caret-trail', order: 4 }, DcCaretTrail)
        // Package name, distinct from the Host entry id even though both currently match.
        add('plugins.bundle.config', { key: 'champion-shimmer-ui' }, DcSettingsPage)
      },
    }
  },
})
