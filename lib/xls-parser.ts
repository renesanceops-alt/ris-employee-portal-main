import * as XLSX from "@e965/xlsx";

export const TARGET_SHEET_NAME = "Attendance Logs";

export interface AttendanceRecord {
  employeeId: string;
  employeeName: string;
  department: string;
  date: string; // YYYY-MM-DD
  dayOfWeek: string;
  rawPunches: string[];
  timeIn: string | null;
  lunchOut: string | null;
  lunchIn: string | null;
  timeOut: string | null;
}

export interface ParseResult {
  sheetNames: string[];
  sheetName: string;
  dateRange: string;
  records: AttendanceRecord[];
}

/** Helper to convert "HH:MM" string to minutes from midnight */
function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Resolves raw punch strings into Time In, Lunch Out, Lunch In, and Time Out (with OT).
 */
function resolvePunches(
  rawPunches: string[],
  dept: string
): {
  timeIn: string | null;
  lunchOut: string | null;
  lunchIn: string | null;
  timeOut: string | null;
} {
  if (!rawPunches || rawPunches.length === 0) {
    return { timeIn: null, lunchOut: null, lunchIn: null, timeOut: null };
  }

  // Deduplicate and sort chronologically
  const sorted = Array.from(new Set(rawPunches)).sort(
    (a, b) => timeToMinutes(a) - timeToMinutes(b)
  );

  const isHK = dept.toLowerCase() === "hk";

  // Target anchors in minutes
  const shiftInTarget = isHK ? 8 * 60 : 9 * 60;
  const shiftOutThreshold = isHK ? 16 * 60 : 17 * 60;

  // 1. Time IN
  const morningPunches = sorted.filter((t) => timeToMinutes(t) < 11 * 60 + 30);
  let timeIn: string | null = null;
  if (morningPunches.length > 0) {
    timeIn = morningPunches.reduce((prev, curr) => {
      const prevDiff = Math.abs(timeToMinutes(prev) - shiftInTarget);
      const currDiff = Math.abs(timeToMinutes(curr) - shiftInTarget);
      return currDiff < prevDiff ? curr : prev;
    });
  } else {
    timeIn = sorted[0];
  }

  // 2. Time OUT
  let timeOut: string | null = null;
  const afternoonPunches = sorted.filter(
    (t) => timeToMinutes(t) >= shiftOutThreshold
  );

  if (afternoonPunches.length > 0) {
    timeOut = afternoonPunches[afternoonPunches.length - 1];
  } else {
    const postLunch = sorted.filter((t) => timeToMinutes(t) > 13 * 60 + 30);
    if (postLunch.length > 0 && postLunch[postLunch.length - 1] !== timeIn) {
      timeOut = postLunch[postLunch.length - 1];
    }
  }

  // 3. Lunch Out & Lunch In
  let lunchOut: string | null = null;
  let lunchIn: string | null = null;

  const midDayPunches = sorted.filter(
    (t) =>
      t !== timeIn &&
      t !== timeOut &&
      timeToMinutes(t) >= 11 * 60 + 30 &&
      timeToMinutes(t) <= 14 * 60
  );

  if (midDayPunches.length >= 2) {
    lunchOut = midDayPunches[0];
    lunchIn = midDayPunches[midDayPunches.length - 1];
  } else if (midDayPunches.length === 1) {
    const min = timeToMinutes(midDayPunches[0]);
    if (Math.abs(min - 12 * 60) <= Math.abs(min - 13 * 60)) {
      lunchOut = midDayPunches[0];
    } else {
      lunchIn = midDayPunches[0];
    }
  }

  return { timeIn, lunchOut, lunchIn, timeOut };
}

/**
 * Universal parser: accepts browser File/Blob, Node Buffer, or ArrayBuffer.
 */
export async function parseSpreadsheetFile(
  input: Blob | Uint8Array | ArrayBuffer
): Promise<ParseResult> {
  let arrayBuffer: ArrayBuffer;

  if (typeof Blob !== "undefined" && input instanceof Blob) {
    arrayBuffer = await input.arrayBuffer();
  } else if (input instanceof Uint8Array) {
    arrayBuffer = input.buffer.slice(
      input.byteOffset,
      input.byteOffset + input.byteLength
    ) as ArrayBuffer;
  } else if (input instanceof ArrayBuffer) {
    arrayBuffer = input;
  } else {
    throw new TypeError("Expected a Blob, Uint8Array, or ArrayBuffer.");
  }

  const workbook = XLSX.read(new Uint8Array(arrayBuffer), {
    type: "array",
    raw: true,
  });

  const sheetNames = workbook.SheetNames;
  if (!sheetNames.includes(TARGET_SHEET_NAME)) {
    throw new Error(`Sheet "${TARGET_SHEET_NAME}" was not found in the file.`);
  }

  const worksheet = workbook.Sheets[TARGET_SHEET_NAME];
  const rows: (string | number | null | undefined)[][] = XLSX.utils.sheet_to_json(
    worksheet,
    { header: 1, defval: null }
  );

  // Extract base Year and Month from Date row (e.g., "2026-10-28 ~ 2026-11-12")
  let dateRangeStr = "";
  let baseYear = 0;
  let baseMonth = 0; // 0-indexed for Date math

  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const row = rows[r];
    for (const cell of row) {
      if (typeof cell === "string" && cell.includes("~")) {
        dateRangeStr = cell.trim();
        // Match the first YYYY-MM in the range string
        const match = dateRangeStr.match(/(\d{4})-(\d{2})/);
        if (match) {
          baseYear = parseInt(match[1], 10);
          baseMonth = parseInt(match[2], 10) - 1; // JS months are 0-11
        }
        break;
      }
    }
    if (baseYear > 0) break;
  }

  const records: AttendanceRecord[] = [];

  // Each employee block starts with an "ID" row
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (row && row[0] === "ID") {
      let employeeId = "";
      let employeeName = "";
      let department = "";

      // Extract metadata
      for (let c = 0; c < row.length; c++) {
        const val = row[c];
        if (val === "ID" && row[c + 2] !== undefined) {
          employeeId = String(row[c + 2] ?? "").trim();
        }
        if (val === "Name" && row[c + 2] !== undefined) {
          employeeName = String(row[c + 2] ?? "").trim();
        }
        if (val === "Dept." && row[c + 2] !== undefined) {
          department = String(row[c + 2] ?? "").trim();
        }
      }

      const daysRow = rows[r + 1] ?? [];
      const dayNamesRow = rows[r + 2] ?? [];
      const logsRow = rows[r + 3] ?? [];

      let lastDay = -1;
      let currentYear = baseYear;
      let currentMonth = baseMonth; // 0-indexed

      for (let c = 0; c < daysRow.length; c++) {
        const dayNum = daysRow[c];
        if (typeof dayNum !== "number" && !/^\d+$/.test(String(dayNum))) {
          continue;
        }

        const parsedDay = parseInt(String(dayNum), 10);

        // Detect month rollover (e.g., day 1 comes after day 31)
        if (parsedDay < lastDay) {
          currentMonth++;
          if (currentMonth > 11) {
            currentMonth = 0;
            currentYear++;
          }
        }
        lastDay = parsedDay;

        // Format date correctly
        let dateStr = `Day-${String(parsedDay).padStart(2, "0")}`;
        if (baseYear > 0) {
          const yyyy = currentYear;
          const mm = String(currentMonth + 1).padStart(2, "0");
          const dd = String(parsedDay).padStart(2, "0");
          dateStr = `${yyyy}-${mm}-${dd}`;
        }

        const dayOfWeek = String(dayNamesRow[c] ?? "").trim();

        // Raw punch logs
        const cellRaw = logsRow[c];
        let rawPunches: string[] = [];

        if (cellRaw) {
          rawPunches = String(cellRaw)
            .split(/[\r\n]+/)
            .map((t) => t.trim())
            .filter((t) => /^\d{1,2}:\d{2}/.test(t));
        }

        const resolved = resolvePunches(rawPunches, department);

        records.push({
          employeeId,
          employeeName,
          department,
          date: dateStr,
          dayOfWeek,
          rawPunches,
          ...resolved,
        });
      }

      // Skip past the rows of this block
      r += 3;
    }
  }

  return {
    sheetNames,
    sheetName: TARGET_SHEET_NAME,
    dateRange: dateRangeStr,
    records,
  };
}