"use client"

import { SidebarTrigger } from "@/components/ui/sidebar"
import { useEffect, useState } from "react"
import { useSidebar } from "@/components/ui/sidebar"

export function AdminTopbar() {
  const { open } = useSidebar()
  const [isMounted, setIsMounted] = useState(false)

  useEffect(() => {
    setIsMounted(true)
  }, [])

  return (
    <div className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background px-4">
      <SidebarTrigger className="size-7" />
      {isMounted && !open && <h1 className="text-lg font-semibold">MENTOR</h1>}
    </div>
  )
}

