"use client"

import { useState, useEffect } from "react"

const backgrounds = ["/backgound1.jpg", "/backgound2.jpg", "/backgound3.jpg", "/backgound4.jpg"]

export function BackgroundCarousel() {
  const [bgIndex, setBgIndex] = useState(0)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    // Start carousel after initial render to prevent hydration flash
    const id = setInterval(() => {
      setBgIndex((i) => (i + 1) % backgrounds.length)
    }, 4500)
    return () => clearInterval(id)
  }, [])

  // Show first background immediately to prevent white flash
  return (
    <div className="absolute inset-0 z-0">
      {backgrounds.map((bg, i) => (
        <div
          key={bg}
          className="absolute inset-0 bg-cover bg-center bg-no-repeat transition-opacity duration-1000 ease-in-out"
          style={{
            backgroundImage: `url(${bg})`,
            opacity: mounted && i === bgIndex ? 1 : i === 0 ? 1 : 0,
          }}
        />
      ))}
      <div className="absolute inset-0 bg-black/40" />
    </div>
  )
}

