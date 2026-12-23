import * as fs from "node:fs";
import * as path from "node:path";
import { parseSpreadsheetFile } from "../lib/xls-parser";

async function main() {
  const filePath = path.resolve(process.cwd(), "test-data/sample.xls");

  if (!fs.existsSync(filePath)) {
    console.error(`File not found at: ${filePath}`);
    process.exit(1);
  }

  console.log(`Reading: ${filePath}`);
  const fileBuffer = fs.readFileSync(filePath);

  const result = await parseSpreadsheetFile(fileBuffer);

  console.log("\n==========================================");
  console.log(`Target Sheet: ${result.sheetName}`);
  console.log(`Date Range:   ${result.dateRange}`);
  console.log(`Total Records Extracted: ${result.records.length}`);
  console.log("==========================================\n");

  // Filter an employee with active punches to preview (e.g., ID 5 "job")
  const activeRecords = result.records.filter((r) => r.rawPunches.length > 0);
  console.log("Sample extracted rows with resolved times:\n");
  console.table(
    activeRecords.slice(0, 10).map((r) => ({
      biometric_id: r.employeeId,
      name: r.employeeName,
      dept: r.department,
      date: r.date,
      punches: r.rawPunches.join(", "),
      time_in: r.timeIn,
      lunch_out: r.lunchOut,
      lunch_in: r.lunchIn,
      time_out: r.timeOut,
    }))
  );

  console.log("\n Parser executed successfully.");
}

main().catch((err) => {
  console.error("Error running test parser:", err);
  process.exit(1);
});