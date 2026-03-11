/**
 * Utility functions for exporting data to Excel (XLSX) format with auto-fit rows
 */

import ExcelJS from "exceljs"

/**
 * Download Excel file with auto-fit rows
 */
async function downloadExcel(workbook: ExcelJS.Workbook, filename: string): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
  const link = document.createElement("a")
  const url = URL.createObjectURL(blob)

  link.setAttribute("href", url)
  link.setAttribute("download", filename)
  link.style.visibility = "hidden"
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Create Excel workbook with data and auto-fit all rows
 */
function createExcelWorkbook(data: any[], headers: string[]): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook()
  const worksheet = workbook.addWorksheet("Sheet1")

  // Add header row
  worksheet.addRow(headers)

  // Style header row
  const headerRow = worksheet.getRow(1)
  headerRow.font = { bold: true }
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFE0E0E0" },
  }

  // Add data rows
  data.forEach((row) => {
    const values = headers.map((header) => row[header] ?? "")
    worksheet.addRow(values)
  })

  // Set column widths to auto-fit
  headers.forEach((header, index) => {
    const column = worksheet.getColumn(index + 1)
    let maxLength = header.length
    
    // Find max content length in column
    worksheet.getColumn(index + 1).eachCell({ includeEmpty: false }, (cell) => {
      const cellValue = cell.value?.toString() || ""
      if (cellValue.length > maxLength) {
        maxLength = cellValue.length
      }
    })
    
    // Set column width (add some padding)
    column.width = Math.min(maxLength + 2, 50)
  })

  // Enable text wrapping for all cells and set rows to auto-fit
  worksheet.eachRow((row, rowNumber) => {
    // Set row height to undefined so Excel will auto-fit
    row.height = undefined
    
    // Enable text wrapping for all cells in the row
    row.eachCell((cell) => {
      cell.alignment = {
        ...cell.alignment,
        wrapText: true,
        vertical: "top",
      }
    })
  })

  return workbook
}

/**
 * Export activity logs to Excel
 */
export async function exportActivityLogs(logs: any[]): Promise<void> {
  const headers = ["Type", "Description", "User Email", "Performed By", "Performed By Name", "Created At"]
  
  const excelData = logs.map((log) => ({
    Type: log.type ? log.type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()) : "",
    Description: log.description || "",
    "User Email": log.userEmail || "",
    "Performed By": log.performedBy || "",
    "Performed By Name": log.performedByName || "",
    "Created At": log.createdAt || "",
  }))

  const workbook = createExcelWorkbook(excelData, headers)
  const timestamp = new Date().toISOString().split("T")[0]
  await downloadExcel(workbook, `activity-logs-${timestamp}.xlsx`)
}

/**
 * Export users to Excel
 */
export async function exportUsers(users: any[]): Promise<void> {
  const headers = ["Email", "Name", "Role", "Email Verified", "Verification Rejected", "Created At"]
  
  const excelData = users.map((user) => ({
    Email: user.email || "",
    Name: user.name || "",
    Role: user.role || "user",
    "Email Verified": user.emailVerified ? "Yes" : "No",
    "Verification Rejected": user.verificationRejected ? "Yes" : "No",
    "Created At": user.createdAt || "",
  }))

  const workbook = createExcelWorkbook(excelData, headers)
  const timestamp = new Date().toISOString().split("T")[0]
  await downloadExcel(workbook, `MENTOR_Users${timestamp}.xlsx`)
}

/**
 * Export admins to Excel
 */
export async function exportAdmins(admins: any[]): Promise<void> {
  const headers = ["Email", "Name", "Role", "Email Verified", "Created At"]
  
  const excelData = admins.map((admin) => ({
    Email: admin.email || "",
    Name: admin.name || "",
    Role: admin.role || "admin",
    "Email Verified": admin.emailVerified ? "Yes" : "No",
    "Created At": admin.createdAt || "",
  }))

  const workbook = createExcelWorkbook(excelData, headers)
  await downloadExcel(workbook, `MENTOR_Admins.xlsx`)
}
