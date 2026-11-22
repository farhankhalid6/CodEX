export interface RunnerFile {
  name: string;
  content: string;
}

export interface ExecuteRequest {
  language?: unknown;
  version?: unknown;
  files?: unknown;
  stdin?: unknown;
  args?: unknown;
  packages?: unknown;
  compile_timeout?: unknown;
  run_timeout?: unknown;
}

export interface RuntimeInfo {
  language: string;
  version: string;
  aliases: string[];
  runtime?: string;
}

export interface ExecSection {
  stdout: string;
  stderr: string;
  output: string;
  code: number | null;
  signal: string | null;
}

export interface ExecuteResponse {
  run: ExecSection;
  message?: string;
}

export interface ErrorResponse {
  message: string;
}

export type ExecutionOutcome =
  { status: number; body: ExecuteResponse } | { status: number; body: ErrorResponse };
