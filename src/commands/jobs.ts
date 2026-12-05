// A tiny store for running jobs (send + wait for confirmation, locate, measure). Jobs are keyed per watch and
// setting, keep running when the user leaves the screen (APP_BRIEF.md §5.6), and screens subscribe to their status.
import { useSyncExternalStore } from 'react';

import { clearStaged } from './staged';

export type JobStatus =
  | { state: 'running'; phase?: string }
  | { state: 'done'; result: string; at: number }
  | { state: 'error'; error: unknown; at: number };

const jobs = new Map<string, JobStatus>();
const cleanupTimers = new Map<string, ReturnType<typeof setTimeout>>();
let generation = 0;
export const getJobGeneration = () => generation;
/** Optimistic settings share the job/session lifetime and are cleared on sign-out. */
export const optimisticSettings = new Map<string, unknown>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

function set(key: string, s: JobStatus | null) {
  if (s) jobs.set(key, s);
  else jobs.delete(key);
  emit();
}

export const jobKey = (device: string, name: string) => `${device}:${name}`;

export function getJob(key: string): JobStatus | undefined {
  return jobs.get(key);
}

export function isRunning(key: string) {
  return jobs.get(key)?.state === 'running';
}

/**
 * Runs `fn` as job `key` unless one is already running. The result/error stays visible for `keepMs`, then clears.
 * Returns the job's promise (resolves to the result or rejects with the error).
 */
export function runJob<R extends string>(
  key: string,
  fn: (setPhase: (phase: string) => void) => Promise<R>,
  { keepMs = 6000, onDone, retainResults = [] }: { keepMs?: number; onDone?: () => void; retainResults?: string[] } = {},
): Promise<R> {
  if (isRunning(key)) return Promise.reject(new Error('busy'));
  const startedIn = generation;
  clearTimeout(cleanupTimers.get(key));
  cleanupTimers.delete(key);
  set(key, { state: 'running' });
  const clearLater = (s: JobStatus) => {
    if (s.state === 'done' && retainResults.includes(s.result)) return;
    const timer = setTimeout(() => {
      if (cleanupTimers.get(key) === timer) cleanupTimers.delete(key);
      if (jobs.get(key) === s) set(key, null);
    }, keepMs);
    cleanupTimers.set(key, timer);
  };
  return fn(phase => { if (startedIn === generation) set(key, { state: 'running', phase }); }).then(
    result => {
      if (startedIn !== generation) return result;
      const s: JobStatus = { state: 'done', result, at: Date.now() };
      set(key, s);
      clearLater(s);
      onDone?.();
      return result;
    },
    error => {
      if (startedIn !== generation) throw error;
      const s: JobStatus = { state: 'error', error, at: Date.now() };
      set(key, s);
      clearLater(s);
      onDone?.();
      throw error;
    },
  );
}

export function clearJobs() {
  generation++;
  for (const timer of cleanupTimers.values()) clearTimeout(timer);
  cleanupTimers.clear();
  jobs.clear();
  optimisticSettings.clear();
  clearStaged();
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useJob(key: string | null): JobStatus | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (key ? jobs.get(key) : undefined),
    () => undefined,
  );
}
