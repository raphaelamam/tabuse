"use client"

import type React from "react"

import { useEffect, useRef, useState, useCallback } from "react"
import Matter from "matter-js"

const COLORS = [
  "#2563eb", // blue
  "#0d9488", // teal
  "#ea580c", // orange
  "#dc2626", // red
  "#1e293b", // slate
]

const WALL = 14 // visible thickness of the jar walls
const JAR_COLOR = "#cbd5e1" // jar wall color (slate-300)

type SpawnFn = (word: string) => void

type Jar = {
  left: number
  right: number
  top: number
  bottom: number
}

// Compute the jar geometry from the scene size (responsive / mobile-friendly)
function computeJar(width: number, height: number): Jar {
  // Keep the jar centered with comfortable margins on every screen size
  const maxJarW = 460
  const sideMargin = Math.max(16, (width - maxJarW) / 2)
  const left = sideMargin
  const right = width - sideMargin
  const top = Math.min(Math.max(height * 0.28, 150), 300) // leaves room for the header
  const bottom = Math.max(height - 110, top + 160) // leaves room for the input bar
  return { left, right, top, bottom }
}

export function FallingWords() {
  const sceneRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<Matter.Engine | null>(null)
  const spawnRef = useRef<SpawnFn | null>(null)
  const jarRef = useRef<Jar>({ left: 0, right: 0, top: 0, bottom: 0 })

  const [value, setValue] = useState("")
  const [count, setCount] = useState(0)

  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return

    let width = scene.clientWidth
    let height = scene.clientHeight

    const engine = Matter.Engine.create()
    engine.gravity.y = 1
    engineRef.current = engine

    const render = Matter.Render.create({
      element: scene,
      engine,
      options: {
        width,
        height,
        background: "transparent",
        wireframes: false,
        pixelRatio: window.devicePixelRatio || 1,
      },
    })

    const jarStyle = { isStatic: true, render: { fillStyle: JAR_COLOR } }

    // --- Build the visible jar out of physics bodies so walls == collisions ---
    // We create them once, then reposition/resize on resize.
    let jar = computeJar(width, height)
    jarRef.current = jar

    const innerW = () => jarRef.current.right - jarRef.current.left
    const jarHeight = () => jarRef.current.bottom - jarRef.current.top

    // Floor (the visible bottom of the jar)
    const floor = Matter.Bodies.rectangle(
      (jar.left + jar.right) / 2,
      jar.bottom + WALL / 2,
      jar.right - jar.left + WALL * 2,
      WALL,
      jarStyle,
    )
    // Left wall
    const leftWall = Matter.Bodies.rectangle(
      jar.left - WALL / 2,
      (jar.top + jar.bottom) / 2,
      WALL,
      jar.bottom - jar.top + WALL,
      jarStyle,
    )
    // Right wall
    const rightWall = Matter.Bodies.rectangle(
      jar.right + WALL / 2,
      (jar.top + jar.bottom) / 2,
      WALL,
      jar.bottom - jar.top + WALL,
      jarStyle,
    )
    Matter.Composite.add(engine.world, [floor, leftWall, rightWall])

    // Mouse drag interaction
    const mouse = Matter.Mouse.create(render.canvas)
    const mouseConstraint = Matter.MouseConstraint.create(engine, {
      mouse,
      constraint: { stiffness: 0.2, render: { visible: false } },
    })
    Matter.Composite.add(engine.world, mouseConstraint)
    render.mouse = mouse

    const runner = Matter.Runner.create()
    Matter.Runner.run(runner, engine)
    Matter.Render.run(render)

    const ctx = render.context

    // Background image drawn inside the jar (behind the words)
    const bgImage = new Image()
    bgImage.crossOrigin = "anonymous"
    bgImage.src = "/jar-background.jpg"
    let bgLoaded = false
    bgImage.onload = () => {
      bgLoaded = true
    }

    Matter.Events.on(render, "afterRender", () => {
      // Draw the background image inside the jar first (behind the words)
      if (bgLoaded) {
        const j = jarRef.current
        const jw = j.right - j.left
        const jh = j.bottom - j.top
        if (jw > 0 && jh > 0) {
          ctx.save()
          ctx.beginPath()
          ctx.rect(j.left, j.top, jw, jh)
          ctx.clip()
          const ir = bgImage.width / bgImage.height
          const jr = jw / jh
          let dw = jw
          let dh = jh
          if (ir > jr) {
            dh = jh
            dw = jh * ir
          } else {
            dw = jw
            dh = jw / ir
          }
          const dx = j.left + (jw - dw) / 2
          const dy = j.top + (jh - dh) / 2
          ctx.drawImage(bgImage, dx, dy, dw, dh)
          ctx.restore()
        }
      }

      ctx.save()
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      const bodies = Matter.Composite.allBodies(engine.world)
      for (const body of bodies) {
        const label = (body as Matter.Body & { wordLabel?: string }).wordLabel
        if (!label) continue
        ctx.save()
        ctx.translate(body.position.x, body.position.y)
        ctx.rotate(body.angle)
        const fontSize = (body as Matter.Body & { fontSize?: number }).fontSize || 16
        const color = (body as Matter.Body & { wordColor?: string }).wordColor || "#1e293b"
        ctx.font = `800 ${fontSize}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`
        ctx.lineJoin = "round"
        ctx.lineWidth = Math.max(3, fontSize * 0.12)
        ctx.strokeStyle = "rgba(255,255,255,0.95)"
        ctx.strokeText(label, 0, 1)
        ctx.fillStyle = color
        ctx.fillText(label, 0, 1)
        ctx.restore()
      }
      ctx.restore()
    })

    const spawnWord: SpawnFn = (word) => {
      const text = word.trim()
      if (!text) return
      const cur = jarRef.current
      const inner = cur.right - cur.left
      let fontSize = 31

      // Measure and shrink font so the word fits inside the jar
      const padX = 14
      const measure = (fs: number) => {
        ctx.save()
        ctx.font = `800 ${fs}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`
        const m = ctx.measureText(text)
        ctx.restore()
        return m
      }
      let metrics = measure(fontSize)
      let textWidth = metrics.width
      const maxW = inner - 16
      while (textWidth + padX * 2 > maxW && fontSize > 17) {
        fontSize -= 1
        metrics = measure(fontSize)
        textWidth = metrics.width
      }

      // Actual glyph height so stacked words touch with no gap
      const glyphH =
        (metrics.actualBoundingBoxAscent || fontSize * 0.7) +
        (metrics.actualBoundingBoxDescent || fontSize * 0.2)

      const w = Math.min(textWidth + padX * 2, maxW)
      const h = glyphH
      const color = COLORS[Math.floor(Math.random() * COLORS.length)]
      // Spawn safely inside the jar walls
      const minX = cur.left + w / 2 + 4
      const maxX = cur.right - w / 2 - 4
      const x = minX >= maxX ? (cur.left + cur.right) / 2 : Math.random() * (maxX - minX) + minX

      const body = Matter.Bodies.rectangle(x, cur.top + 24, w, h, {
        restitution: 0.2,
        friction: 0.8,
        chamfer: { radius: h / 2 },
        render: { fillStyle: "transparent", strokeStyle: "transparent", lineWidth: 0 },
      })
      ;(body as Matter.Body & { wordLabel?: string }).wordLabel = text
      ;(body as Matter.Body & { fontSize?: number }).fontSize = fontSize
      ;(body as Matter.Body & { wordColor?: string }).wordColor = color
      Matter.Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.15)
      Matter.Composite.add(engine.world, body)
      setCount((c) => c + 1)
    }
    spawnRef.current = spawnWord

    // Handle resize / orientation change
    const repositionJar = () => {
      const j = jarRef.current
      const cx = (j.left + j.right) / 2
      const cy = (j.top + j.bottom) / 2
      const fullW = j.right - j.left + WALL * 2
      const fullH = j.bottom - j.top + WALL

      // Scale bodies to new dimensions, then reposition
      Matter.Body.setPosition(floor, { x: cx, y: j.bottom + WALL / 2 })
      Matter.Body.setPosition(leftWall, { x: j.left - WALL / 2, y: cy })
      Matter.Body.setPosition(rightWall, { x: j.right + WALL / 2, y: cy })

      // Resize the wall/floor bodies to match new jar size
      const setRectSize = (body: Matter.Body, newW: number, newH: number) => {
        const curW = body.bounds.max.x - body.bounds.min.x
        const curH = body.bounds.max.y - body.bounds.min.y
        Matter.Body.scale(body, newW / curW, newH / curH)
      }
      setRectSize(floor, fullW, WALL)
      setRectSize(leftWall, WALL, fullH)
      setRectSize(rightWall, WALL, fullH)
    }

    const handleResize = () => {
      width = scene.clientWidth
      height = scene.clientHeight
      render.canvas.width = width * (window.devicePixelRatio || 1)
      render.canvas.height = height * (window.devicePixelRatio || 1)
      render.canvas.style.width = `${width}px`
      render.canvas.style.height = `${height}px`
      render.options.width = width
      render.options.height = height

      jar = computeJar(width, height)
      jarRef.current = jar
      repositionJar()
    }
    window.addEventListener("resize", handleResize)
    window.addEventListener("orientationchange", handleResize)

    // ignore unused warnings for helpers kept for clarity
    void innerW
    void jarHeight

    return () => {
      window.removeEventListener("resize", handleResize)
      window.removeEventListener("orientationchange", handleResize)
      Matter.Render.stop(render)
      Matter.Runner.stop(runner)
      Matter.Composite.clear(engine.world, false)
      Matter.Engine.clear(engine)
      render.canvas.remove()
      render.textures = {}
    }
  }, [])

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      const text = value.trim()
      if (!text || !spawnRef.current) return
      text.split(/\s+/).forEach((word, i) => {
        setTimeout(() => spawnRef.current?.(word), i * 120)
      })
      setValue("")
    },
    [value],
  )

  const handleClear = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    const bodies = Matter.Composite.allBodies(engine.world).filter(
      (b) => (b as Matter.Body & { wordLabel?: string }).wordLabel,
    )
    Matter.Composite.remove(engine.world, bodies)
    setCount(0)
  }, [])

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-background">
      {/* Header */}
      <header className="pointer-events-none absolute left-0 right-0 top-0 z-20 px-5 pt-5 sm:px-6 sm:pt-6">
        <h1 className="text-balance text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          Pluie de mots
        </h1>
        <p className="mt-1 max-w-[16rem] text-pretty text-xs text-muted-foreground sm:max-w-none sm:text-sm">
          Écris un mot, regarde-le tomber et s&apos;empiler dans le récipient.
        </p>
      </header>

      {/* Physics canvas: the jar walls AND the words are all drawn here, so they always line up */}
      <div ref={sceneRef} className="absolute inset-0 z-10" aria-hidden="true" />

      {/* Word count + clear */}
      <div className="absolute right-5 top-5 z-20 flex items-center gap-2 sm:right-6 sm:top-6 sm:gap-3">
        <span className="rounded-full bg-card px-3 py-1 text-xs font-medium text-card-foreground shadow-sm ring-1 ring-border sm:text-sm">
          {count} mot{count > 1 ? "s" : ""}
        </span>
        <button
          type="button"
          onClick={handleClear}
          className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground shadow-sm ring-1 ring-border transition-colors hover:bg-accent sm:text-sm"
        >
          Vider
        </button>
      </div>

      {/* Input form */}
      <form
        onSubmit={handleSubmit}
        className="absolute bottom-5 left-1/2 z-20 flex w-[min(94%,32rem)] -translate-x-1/2 items-center gap-2 rounded-full bg-card p-1.5 shadow-lg ring-1 ring-border sm:bottom-6 sm:p-2"
      >
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Écris un mot..."
          aria-label="Écris un mot"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground sm:px-4 sm:text-base"
        />
        <button
          type="submit"
          className="shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 sm:px-5"
        >
          Lâcher
        </button>
      </form>
    </main>
  )
}
