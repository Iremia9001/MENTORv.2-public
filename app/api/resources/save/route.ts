import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"

export async function GET() {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
        }

        const db = getFirestoreClient()
        let snapshot;

        try {
            snapshot = await db.collection("userResources")
                .where("userId", "==", session.user.id)
                .orderBy("savedAt", "desc")
                .get()
        } catch (orderByErr) {
            console.warn("OrderBy failed, likely missing index. Falling back to simple fetch.", orderByErr)
            snapshot = await db.collection("userResources")
                .where("userId", "==", session.user.id)
                .get()
        }

        const resources = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }))

        // Mandatory manual sort if the Firestore orderBy failed (which it does without indexes)
        resources.sort((a: any, b: any) => {
            const dateA = new Date(a.savedAt || 0).getTime()
            const dateB = new Date(b.savedAt || 0).getTime()
            return dateB - dateA // Always desc
        })

        return NextResponse.json({ resources })
    } catch (error) {
        console.error("Fetch Resources Error:", error)
        return NextResponse.json({ error: "Failed to fetch resources" }, { status: 500 })
    }
}

export async function POST(request: NextRequest) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
        }

        const { resource } = await request.json()

        if (!resource || !resource.url || !resource.title) {
            return NextResponse.json({ error: "Invalid resource data" }, { status: 400 })
        }

        const db = getFirestoreClient()

        // Check if already saved
        const existing = await db.collection("userResources")
            .where("userId", "==", session.user.id)
            .where("url", "==", resource.url)
            .limit(1)
            .get()

        if (!existing.empty) {
            return NextResponse.json({ message: "Resource already in library" }, { status: 200 })
        }

        await db.collection("userResources").add({
            ...resource,
            userId: session.user.id,
            savedAt: new Date().toISOString(),
        })

        return NextResponse.json({ message: "Saved to library" })
    } catch (error) {
        console.error("Save Resource Error:", error)
        return NextResponse.json({ error: "Failed to save resource" }, { status: 500 })
    }
}

export async function DELETE(request: NextRequest) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
        }

        const { url } = await request.json()

        if (!url) {
            return NextResponse.json({ error: "URL is required" }, { status: 400 })
        }

        const db = getFirestoreClient()
        const snapshot = await db.collection("userResources")
            .where("userId", "==", session.user.id)
            .where("url", "==", url)
            .get()

        const deletePromises = snapshot.docs.map(doc => doc.ref.delete())
        await Promise.all(deletePromises)

        return NextResponse.json({ message: "Resource removed from library" })
    } catch (error) {
        console.error("Delete Resource Error:", error)
        return NextResponse.json({ error: "Failed to remove resource" }, { status: 500 })
    }
}
