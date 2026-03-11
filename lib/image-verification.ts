/**
 * Image verification utilities for checking image quality and content
 */

/**
 * Check if an image is blurred using Laplacian variance
 * @param imageData - Base64 image data or Image element
 * @returns Promise<boolean> - true if image is blurred
 */
export async function isImageBlurred(imageData: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas")
        const ctx = canvas.getContext("2d")
        if (!ctx) {
          resolve(true) // Assume blurred if canvas context unavailable
          return
        }

        // Resize large images for performance (max 400px)
        const maxSize = 400
        let processWidth = img.width
        let processHeight = img.height
        if (img.width > maxSize || img.height > maxSize) {
          const scale = Math.min(maxSize / img.width, maxSize / img.height)
          processWidth = Math.floor(img.width * scale)
          processHeight = Math.floor(img.height * scale)
        }

        canvas.width = processWidth
        canvas.height = processHeight
        ctx.drawImage(img, 0, 0, processWidth, processHeight)

        const imageData = ctx.getImageData(0, 0, processWidth, processHeight)
        const data = imageData.data

        // Convert to grayscale and calculate Laplacian variance
        let variance = 0
        let mean = 0
        const laplacian: number[] = []

        // Calculate Laplacian kernel for blur detection (sample every 2nd pixel for performance)
        const sampleRate = 2
        for (let y = 1; y < processHeight - 1; y += sampleRate) {
          for (let x = 1; x < processWidth - 1; x += sampleRate) {
            const idx = (y * processWidth + x) * 4
            const gray = (data[idx] + data[idx + 1] + data[idx + 2]) / 3

            // Laplacian operator (second derivative)
            const up = (data[((y - 1) * processWidth + x) * 4] +
              data[((y - 1) * processWidth + x) * 4 + 1] +
              data[((y - 1) * processWidth + x) * 4 + 2]) / 3
            const down = (data[((y + 1) * processWidth + x) * 4] +
              data[((y + 1) * processWidth + x) * 4 + 1] +
              data[((y + 1) * processWidth + x) * 4 + 2]) / 3
            const left = (data[(y * processWidth + (x - 1)) * 4] +
              data[(y * processWidth + (x - 1)) * 4 + 1] +
              data[(y * processWidth + (x - 1)) * 4 + 2]) / 3
            const right = (data[(y * processWidth + (x + 1)) * 4] +
              data[(y * processWidth + (x + 1)) * 4 + 1] +
              data[(y * processWidth + (x + 1)) * 4 + 2]) / 3

            const laplacianValue = Math.abs(4 * gray - up - down - left - right)
            laplacian.push(laplacianValue)
            mean += laplacianValue
          }
        }

        mean /= laplacian.length

        // Calculate variance
        for (let i = 0; i < laplacian.length; i++) {
          variance += Math.pow(laplacian[i] - mean, 2)
        }
        variance /= laplacian.length

        // Threshold: if variance is low, image is likely blurred
        // Typical threshold is around 100-200 for sharp images
        // Lower values indicate blur
        const blurThreshold = 100
        resolve(variance < blurThreshold)
      } catch (error) {
        console.error("Error checking blur:", error)
        resolve(false) // Assume not blurred on error
      }
    }

    img.onerror = () => {
      resolve(true) // Assume blurred if image fails to load
    }

    img.src = imageData
  })
}

/**
 * Check if an image looks like an ID document
 * Detects common ID characteristics: high text density, rectangular layout, specific aspect ratios
 * @param imageData - Base64 image data
 * @returns Promise<boolean> - true if image looks like an ID
 */
export async function isLikelyIDDocument(imageData: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas")
        const ctx = canvas.getContext("2d", { willReadFrequently: true })
        if (!ctx) {
          resolve(false)
          return
        }

        // Resize large images for performance (max 400px)
        const maxSize = 400
        let processWidth = img.width
        let processHeight = img.height
        if (img.width > maxSize || img.height > maxSize) {
          const scale = Math.min(maxSize / img.width, maxSize / img.height)
          processWidth = Math.floor(img.width * scale)
          processHeight = Math.floor(img.height * scale)
        }

        canvas.width = processWidth
        canvas.height = processHeight
        ctx.drawImage(img, 0, 0, processWidth, processHeight)

        // Check aspect ratio (IDs are typically rectangular, not square)
        const aspectRatio = processWidth / processHeight
        const isRectangular = aspectRatio > 1.3 || aspectRatio < 0.7 // ID cards are typically 1.5:1 or similar

        const imageData = ctx.getImageData(0, 0, processWidth, processHeight)
        const data = imageData.data

        // Calculate edge density (IDs have lots of text/edges)
        let edgeCount = 0
        const sampleRate = 3 // Sample every 3rd pixel for performance
        const edgeThreshold = 35 // Threshold for edge detection

        for (let y = 1; y < processHeight - 1; y += sampleRate) {
          for (let x = 1; x < processWidth - 1; x += sampleRate) {
            const idx = (y * processWidth + x) * 4
            const gray = (data[idx] + data[idx + 1] + data[idx + 2]) / 3

            // Check horizontal edge
            const rightIdx = (y * processWidth + (x + 1)) * 4
            const rightGray = (data[rightIdx] + data[rightIdx + 1] + data[rightIdx + 2]) / 3
            const horizontalEdge = Math.abs(gray - rightGray)

            // Check vertical edge
            const downIdx = ((y + 1) * processWidth + x) * 4
            const downGray = (data[downIdx] + data[downIdx + 1] + data[downIdx + 2]) / 3
            const verticalEdge = Math.abs(gray - downGray)

            if (horizontalEdge > edgeThreshold || verticalEdge > edgeThreshold) {
              edgeCount++
            }
          }
        }

        const totalSamples = Math.floor(processHeight / sampleRate) * Math.floor(processWidth / sampleRate)
        const edgeDensity = edgeCount / totalSamples

        // IDs typically have high edge density (lots of text/borders)
        // and are rectangular with specific aspect ratios
        // Also check if aspect ratio matches common ID card ratios (typically 1.5:1 to 1.8:1)
        const isIDCardRatio = aspectRatio >= 1.4 && aspectRatio <= 1.9
        const highEdgeDensity = edgeDensity > 0.12 // 12% of pixels are edges
        const isLikelyID = isRectangular && highEdgeDensity && isIDCardRatio

        resolve(isLikelyID)
      } catch (error) {
        console.error("Error checking ID document:", error)
        resolve(false) // Assume not an ID on error
      }
    }

    img.onerror = () => {
      resolve(false)
    }

    img.src = imageData
  })
}

/**
 * Verify image quality and content (for profile photos - should NOT be ID documents)
 * @param imageData - Base64 image data
 * @returns Promise<{ isBlurred: boolean; isID: boolean; isValid: boolean }>
 */
export async function verifyImage(imageData: string): Promise<{
  isBlurred: boolean
  isID: boolean
  isValid: boolean
  errors: string[]
}> {
  const errors: string[] = []
  
  const [isBlurred, isID] = await Promise.all([
    isImageBlurred(imageData),
    isLikelyIDDocument(imageData),
  ])

  if (isBlurred) {
    errors.push("The image appears to be blurred. Please upload a clear, sharp image.")
  }

  if (isID) {
    errors.push("ID documents are not allowed. Please upload a personal profile photo instead.")
  }

  return {
    isBlurred,
    isID,
    isValid: errors.length === 0,
    errors,
  }
}

/**
 * Verify student ID image quality and content (should be ID documents, NOT blurred)
 * @param imageData - Base64 image data
 * @returns Promise<{ isBlurred: boolean; isID: boolean; isValid: boolean; errors: string[] }>
 */
export async function verifyStudentIDImage(imageData: string): Promise<{
  isBlurred: boolean
  isID: boolean
  isValid: boolean
  errors: string[]
}> {
  const errors: string[] = []
  
  // Only check for blur - ID detection is lenient since admin will manually verify
  const isBlurred = await isImageBlurred(imageData)

  if (isBlurred) {
    errors.push("The image appears to be blurred. Please upload a clear, sharp image of your student ID.")
  }

  // Note: We don't strictly require ID detection to pass since:
  // 1. ID detection can be too strict and reject valid IDs
  // 2. Admins will manually verify the ID anyway
  // 3. The main concern is image quality (blur), not perfect ID detection

  return {
    isBlurred,
    isID: true, // Assume valid for processing (admin will verify)
    isValid: errors.length === 0,
    errors,
  }
}
