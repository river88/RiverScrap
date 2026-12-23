import { describe, expect, it } from 'vitest';
import { computeSafeSyncCheckpoint } from '../sync-checkpoint';

describe('computeSafeSyncCheckpoint', () => {
  it('returns the newest Drive modifiedTime when all files succeed', () => {
    const next = computeSafeSyncCheckpoint('2026-12-20T00:00:00.000Z', [
      { modifiedTime: '2026-12-22T03:00:00.000Z', ok: true },
      { modifiedTime: '2026-12-21T01:00:00.000Z', ok: true },
      { modifiedTime: '2026-12-22T05:00:00.000Z', ok: true },
    ]);
    expect(next).toBe('2026-12-22T05:00:00.000Z');
  });

  it('keeps previous checkpoint unchanged when there are no changed files', () => {
    const prev = '2026-12-20T00:00:00.000Z';
    expect(computeSafeSyncCheckpoint(prev, [])).toBe(prev);
    expect(computeSafeSyncCheckpoint(null, [])).toBeNull();
  });

  it('stops advancing before the first failed file so it is retried next sync', () => {
    const next = computeSafeSyncCheckpoint('2026-12-20T00:00:00.000Z', [
      { modifiedTime: '2026-12-21T01:00:00.000Z', ok: true },
      { modifiedTime: '2026-12-21T02:00:00.000Z', ok: false },
      { modifiedTime: '2026-12-21T03:00:00.000Z', ok: true },
    ]);
    expect(next).toBe('2026-12-21T01:00:00.000Z');
  });

  it('does not advance at all if the oldest changed file fails', () => {
    const prev = '2026-12-20T00:00:00.000Z';
    const next = computeSafeSyncCheckpoint(prev, [
      { modifiedTime: '2026-12-21T01:00:00.000Z', ok: false },
      { modifiedTime: '2026-12-21T02:00:00.000Z', ok: true },
    ]);
    expect(next).toBe(prev);
  });

  it('does not advance to a timestamp shared by both a succeeded and a failed file', () => {
    const prev = '2026-12-20T00:00:00.000Z';
    const next = computeSafeSyncCheckpoint(prev, [
      { modifiedTime: '2026-12-21T01:00:00.000Z', ok: true },
      { modifiedTime: '2026-12-21T02:00:00.000Z', ok: true },
      { modifiedTime: '2026-12-21T02:00:00.000Z', ok: false },
    ]);
    expect(next).toBe('2026-12-21T01:00:00.000Z');
  });

  it('never regresses backwards before prevCheckpoint', () => {
    const prev = '2026-12-22T00:00:00.000Z';
    const next = computeSafeSyncCheckpoint(prev, [
      { modifiedTime: '2026-12-21T00:00:00.000Z', ok: true },
    ]);
    expect(next).toBe(prev);
  });
});
