"use client"

import type * as React from "react"
import { createContext, useContext, useEffect, useState } from "react"

type Theme = "light" | "dark" | "system"

interface ThemeContextType {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined)

export function ThemeProvider({
  children,
  defaultTheme = "light",
  enableSystem = true,
  disableTransitionOnChange = false,
}: {
  children: React.ReactNode
  defaultTheme?: Theme
  enableSystem?: boolean
  disableTransitionOnChange?: boolean
  attribute?: string
}) {
  const [theme, setThemeState] = useState<Theme>(defaultTheme)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    // Get theme from localStorage or system preference
    const stored = localStorage.getItem("theme") as Theme | null
    if (stored) {
      setThemeState(stored)
      // Theme already applied by script in layout, so skip applyTheme here
    } else if (enableSystem) {
      const isDark = window.matchMedia("(prefers-color-scheme: dark)").matches
      const systemTheme = isDark ? "dark" : "light"
      setThemeState(systemTheme)
      // Only apply if script didn't already set it
      if (!stored) {
        applyTheme(systemTheme)
      }
    } else {
      // Apply default theme if no stored preference and system is disabled
      if (!stored) {
        applyTheme(defaultTheme)
      }
    }
    // Set mounted after theme is determined to prevent flash
    setMounted(true)
  }, [enableSystem, defaultTheme])

  const applyTheme = (newTheme: Theme) => {
    if (typeof document === "undefined") return
    const root = document.documentElement
    const isDark =
      newTheme === "dark" || (newTheme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)

    if (isDark) {
      root.classList.add("dark")
    } else {
      root.classList.remove("dark")
    }
  }

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme)
    localStorage.setItem("theme", newTheme)
    applyTheme(newTheme)
  }

  // Always render children, but theme context only provides value after mount
  return (
    <ThemeContext.Provider value={{ theme: mounted ? theme : defaultTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider")
  }
  return context
}
