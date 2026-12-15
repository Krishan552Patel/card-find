import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/require-role";
import {
  getSchedulerHeartbeats,
  getScraperIssues,
  type SchedulerHeartbeatRow,
  type ScraperIssueRow,
} from "@/lib/auth-queries";

export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);
const TASK_PATH = "\\PriceCompare\\";
const LOG_TAIL_LINES = 80;
const LOG_TAIL_BYTES = 240_000;
const TASK_RUNNING = 267009;
const TASK_NEVER_RUN = 267011;
// A job that runs N times a day must have finished within its gap plus slack
// (6-hourly -> 8 h, daily -> 26 h); "running" longer than this is hung.
const STUCK_AFTER_MS = 2 * 60 * 60 * 1000;

const JOBS = [
  {
    job: "fab",
    taskName: "PriceCompare-fab",
    label: "FAB",
    expectedRuns: ["00:05", "06:05", "12:05", "18:05"],
  },
  {
    job: "riftbound",
    taskName: "PriceCompare-riftbound",
    label: "Riftbound",
    expectedRuns: ["00:35", "06:35", "12:35", "18:35"],
  },
  {
    job: "magic",
    taskName: "PriceCompare-magic",
    label: "Magic",
    expectedRuns: ["00:50", "06:50", "12:50", "18:50"],
  },
  {
    job: "pokemon",
    taskName: "PriceCompare-pokemon",
    label: "Pokemon",
    expectedRuns: ["01:20", "07:20", "13:20", "19:20"],
  },
  {
    job: "sync-fab",
    taskName: "PriceCompare-sync-fab",
    label: "FAB catalog sync",
    expectedRuns: ["02:30"],
  },
  {
    job: "alerts",
    taskName: "PriceCompare-alerts",
    label: "Alert digest",
    expectedRuns: ["03:00"],
  },
] as const;

type JobName = (typeof JOBS)[number]["job"];
type Health = "ok" | "warning" | "running" | "pending" | "error" | "unknown";
type FinalStatus = "ok" | "failed" | "running" | "unknown";

interface RawTask {
  taskName?: string;
  state?: string;
  lastRunTime?: string | null;
  lastTaskResult?: number | null;
  nextRunTime?: string | null;
  missedRuns?: number | null;
  executionTimeLimit?: string | null;
  startWhenAvailable?: boolean | null;
  multipleInstances?: string | null;
  triggers?: string[];
}

interface ParsedLog {
  exists: boolean;
  updatedAt: string | null;
  sizeBytes: number | null;
  latestStartAt: string | null;
  latestFinishAt: string | null;
  finalStatus: FinalStatus;
  lastMessage: string | null;
  warningCount: number;
  errorCount: number;
  warnings: string[];
  errors: string[];
  tail: string[];
}

function schedulerRoot(): string {
  const cwd = process.cwd();
  const candidates = [
    path.resolve(cwd, "local-scheduler"),
    path.resolve(cwd, "..", "local-scheduler"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[1];
}

function resultLabel(result: number | null | undefined): string {
  if (result == null) return "unknown";
  if (result === 0) return "success";
  if (result === TASK_RUNNING) return "running";
  if (result === TASK_NEVER_RUN) return "not yet run";
  return `exit ${result}`;
}

function timestampFromLine(line: string | undefined): string | null {
  const match = line?.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})\s+/);
  if (!match) return null;
  return new Date(`${match[1]}T${match[2]}`).toISOString();
}

function findLastIndex(lines: string[], predicate: (line: string) => boolean): number {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (predicate(lines[i])) return i;
  }
  return -1;
}

function parseLogLines(job: JobName, lines: string[]): Omit<ParsedLog, "exists" | "updatedAt" | "sizeBytes" | "tail"> {
  const latestStartIndex = findLastIndex(lines, (line) => line.includes(`===== START ${job} =====`));
  const scoped = latestStartIndex >= 0 ? lines.slice(latestStartIndex) : lines;
  const latestStartAt = timestampFromLine(scoped[0]);
  const finalIndex = findLastIndex(scoped, (line) => /===== .+ (OK|FAILED) =====/.test(line));
  const finalLine = finalIndex >= 0 ? scoped[finalIndex] : null;
  let finalStatus: FinalStatus = "unknown";

  if (finalLine?.includes(" OK =====")) finalStatus = "ok";
  if (finalLine?.includes(" FAILED =====")) finalStatus = "failed";
  if (latestStartIndex >= 0 && finalIndex < 0) finalStatus = "running";

  const warningPattern = /^\s*!!|Shopify page cap hit|skipping out-of-stock flip|\bwarning\b|\bcapped\b/i;
  const errorPattern = /===== .+ FAILED =====|Traceback \(most recent call last\)|\bFatal\b|Unhandled|FAILED:|Exception:/i;
  const warnings = scoped.filter((line) => warningPattern.test(line));
  const errors = scoped.filter((line) => errorPattern.test(line));
  const lastMessage = [...scoped].reverse().find((line) => line.trim().length > 0) ?? null;

  return {
    latestStartAt,
    latestFinishAt: finalLine ? timestampFromLine(finalLine) : null,
    finalStatus,
    lastMessage,
    warningCount: warnings.length,
    errorCount: errors.length,
    warnings: warnings.slice(-5),
    errors: errors.slice(-5),
  };
}

// run-job.ps1 logs via Tee-Object, which on Windows PowerShell 5.1 writes
// UTF-16LE — detect by NUL density, since a mid-file slice has no BOM.
function decodeLog(buffer: Buffer, startOffset: number): string {
  let zeros = 0;
  for (const byte of buffer) if (byte === 0) zeros += 1;
  if (zeros <= buffer.length / 8) return buffer.toString("utf8").replace(/^﻿/, "");
  const aligned = startOffset % 2 === 1 ? buffer.subarray(1) : buffer;
  return aligned.toString("utf16le").replace(/^﻿/, "");
}

async function readLog(job: JobName, logDir: string): Promise<ParsedLog> {
  const logPath = path.join(logDir, `${job}.log`);
  try {
    const stat = await fs.stat(logPath);
    const start = Math.max(0, stat.size - LOG_TAIL_BYTES);
    const length = stat.size - start;
    const handle = await fs.open(logPath, "r");
    let text = "";
    try {
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, start);
      text = decodeLog(buffer, start);
    } finally {
      await handle.close();
    }

    const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
    const tail = lines.slice(-LOG_TAIL_LINES);
    return {
      exists: true,
      updatedAt: stat.mtime.toISOString(),
      sizeBytes: stat.size,
      tail,
      ...parseLogLines(job, lines),
    };
  } catch {
    return {
      exists: false,
      updatedAt: null,
      sizeBytes: null,
      latestStartAt: null,
      latestFinishAt: null,
      finalStatus: "unknown",
      lastMessage: null,
      warningCount: 0,
      errorCount: 0,
      warnings: [],
      errors: [],
      tail: [],
    };
  }
}

async function readWindowsTasks(): Promise<{ tasks: RawTask[]; error: string | null }> {
  if (process.platform !== "win32") {
    return { tasks: [], error: "Windows Task Scheduler is only available on Windows hosts." };
  }

  const script = `
$ErrorActionPreference = 'Stop'
function Format-DateValue($value) {
  if ($null -eq $value) { return $null }
  if ($value.Year -lt 2000) { return $null }
  return $value.ToString("o")
}
$tasks = @(Get-ScheduledTask -TaskPath '${TASK_PATH}' -ErrorAction Stop)
$items = foreach ($task in $tasks) {
  $info = $task | Get-ScheduledTaskInfo
  [pscustomobject]@{
    taskName = $task.TaskName
    state = [string]$task.State
    lastRunTime = Format-DateValue $info.LastRunTime
    lastTaskResult = $info.LastTaskResult
    nextRunTime = Format-DateValue $info.NextRunTime
    missedRuns = $info.NumberOfMissedRuns
    executionTimeLimit = [string]$task.Settings.ExecutionTimeLimit
    startWhenAvailable = [bool]$task.Settings.StartWhenAvailable
    multipleInstances = [string]$task.Settings.MultipleInstances
    triggers = @($task.Triggers | ForEach-Object { $_.StartBoundary })
  }
}
@($items) | ConvertTo-Json -Depth 6
`;

  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
      { timeout: 10_000, maxBuffer: 1024 * 1024 },
    );
    const parsed = JSON.parse(stdout || "[]") as RawTask[] | RawTask;
    return { tasks: Array.isArray(parsed) ? parsed : [parsed], error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to read Windows scheduled tasks.";
    return { tasks: [], error: message };
  }
}

// Heartbeats only say what the LAST run did; a job that stops running at all
// (scheduler stopped) would look fine forever without this.
function overdueReason(
  hb: SchedulerHeartbeatRow | undefined,
  runsPerDay: number,
  now: number,
): string | null {
  if (!hb) return "No heartbeat has ever been reported for this job.";
  if (hb.status === "running") {
    const started = hb.started_at ? Date.parse(hb.started_at) : NaN;
    if (!Number.isNaN(started) && now - started > STUCK_AFTER_MS) {
      return `Stuck: running since ${new Date(started).toISOString()} (over 2 h).`;
    }
    return null;
  }
  const maxAgeMs = (runsPerDay >= 4 ? 8 : 26) * 60 * 60 * 1000;
  const finished = hb.finished_at ? Date.parse(hb.finished_at) : NaN;
  if (Number.isNaN(finished)) return "Never finished a run.";
  if (now - finished > maxAgeMs) {
    const hours = Math.round((now - finished) / 3_600_000);
    return `Overdue: last finished ${hours} h ago (expected every ${runsPerDay >= 4 ? 6 : 24} h).`;
  }
  return null;
}

function classify(task: RawTask | undefined, log: ParsedLog, overdue: string | null = null): Health {
  if (overdue) return "error";
  const result = task?.lastTaskResult ?? null;
  if (task?.state === "Running" || result === TASK_RUNNING || log.finalStatus === "running") {
    return "running";
  }
  if (log.finalStatus === "failed" || log.errorCount > 0) return "error";
  if (result != null && result !== 0 && result !== TASK_NEVER_RUN) return "error";
  if (!task && !log.exists) return "unknown";
  if (result === TASK_NEVER_RUN) return "pending";
  if (log.warningCount > 0) return "warning";
  return "ok";
}

// Off the scheduler host there is no schtasks and no log file, but the host pushes a
// heartbeat row to Oracle at each job start/end (the pipeline's heartbeat reporter).
// Synthesize the same ParsedLog shape from it so classify() and the UI need no changes.
function logFromHeartbeat(hb: SchedulerHeartbeatRow): ParsedLog {
  return {
    exists: true,
    updatedAt: hb.updated_at,
    sizeBytes: null,
    latestStartAt: hb.started_at,
    latestFinishAt: hb.finished_at,
    finalStatus: hb.status === "ok" ? "ok" : hb.status === "failed" ? "failed" : "running",
    lastMessage: hb.message,
    warningCount: hb.warning_count,
    errorCount: hb.error_count,
    warnings: [],
    errors: [],
    tail: hb.log_tail ? hb.log_tail.split("\n") : [],
  };
}

export async function GET() {
  const guard = await requireRole("admin");
  if (guard) return guard;

  const root = schedulerRoot();
  const logDir = path.join(root, "logs");
  const [{ tasks: rawTasks, error: taskQueryError }, heartbeats, issues] = await Promise.all([
    readWindowsTasks(),
    getSchedulerHeartbeats().catch(() => [] as SchedulerHeartbeatRow[]),
    getScraperIssues().catch(() => [] as ScraperIssueRow[]),
  ]);
  const now = Date.now();
  const taskByName = new Map(rawTasks.map((task) => [task.taskName, task]));
  const heartbeatByJob = new Map(heartbeats.map((hb) => [hb.job, hb]));

  const tasks = await Promise.all(
    JOBS.map(async (job) => {
      const rawTask = taskByName.get(job.taskName);
      let log = await readLog(job.job, logDir);
      const hb = heartbeatByJob.get(job.job);
      const usingHeartbeat = !log.exists && !rawTask && !!hb;
      if (usingHeartbeat && hb) log = logFromHeartbeat(hb);
      // Off the Windows PC the heartbeat is the only signal, so check it's fresh.
      const overdue = rawTask ? null : overdueReason(hb, job.expectedRuns.length, now);
      const health = classify(rawTask, log, overdue);
      return {
        ...job,
        health,
        overdueReason: overdue,
        state: rawTask?.state ?? (usingHeartbeat ? "Heartbeat" : "Unavailable"),
        lastRunTime: rawTask?.lastRunTime ?? (usingHeartbeat ? hb?.finished_at ?? hb?.started_at ?? null : null),
        lastTaskResult: rawTask?.lastTaskResult ?? null,
        lastTaskResultLabel: rawTask
          ? resultLabel(rawTask.lastTaskResult)
          : usingHeartbeat && hb
            ? hb.status === "ok" ? "success" : hb.status
            : "unknown",
        nextRunTime: rawTask?.nextRunTime ?? null,
        missedRuns: rawTask?.missedRuns ?? null,
        executionTimeLimit: rawTask?.executionTimeLimit ?? null,
        startWhenAvailable: rawTask?.startWhenAvailable ?? null,
        multipleInstances: rawTask?.multipleInstances ?? null,
        triggers: rawTask?.triggers ?? [],
        log,
      };
    }),
  );

  const summary = tasks.reduce(
    (acc, task) => {
      acc.total += 1;
      acc[task.health] += 1;
      return acc;
    },
    {
      total: 0,
      ok: 0,
      warning: 0,
      running: 0,
      pending: 0,
      error: 0,
      unknown: 0,
    } as Record<Health | "total", number>,
  );

  const windowsOk = process.platform === "win32" && !taskQueryError;
  return NextResponse.json(
    {
      available: windowsOk || heartbeats.length > 0,
      generatedAt: new Date().toISOString(),
      host: windowsOk ? os.hostname() : heartbeats[0]?.host ?? os.hostname(),
      taskPath: TASK_PATH,
      schedulerRoot: root,
      taskQueryError,
      summary,
      tasks,
      issues,
      openIssueCount: issues.filter((issue) => !issue.resolved_at).length,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
