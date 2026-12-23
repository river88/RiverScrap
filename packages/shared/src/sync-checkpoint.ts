export interface SyncFileOutcome {
  modifiedTime: string;
  ok: boolean;
}

/**
 * 증분 동기화의 다음 체크포인트(lastSyncTime)를 안전하게 계산합니다.
 *
 * 규칙:
 * 1) 변경된 파일이 없으면 기존 체크포인트를 그대로 유지합니다 (클라이언트 시계로 덮어쓰지 않음).
 * 2) 파일 중 일부 다운로드/파싱이 실패하면, 가장 이른 실패 파일의 modifiedTime 직전까지의
 *    연속 성공 지점까지만 체크포인트를 전진시켜 실패 파일이 다음 동기화에서 반드시 재시도되도록 보장합니다.
 * 3) 같은 modifiedTime을 공유하는 파일 중 하나라도 실패하면 해당 시각으로 전진하지 않습니다.
 * 4) 기존 체크포인트보다 과거 시각으로 후퇴하지 않습니다.
 */
export function computeSafeSyncCheckpoint(
  prevCheckpoint: string | null,
  outcomes: SyncFileOutcome[],
): string | null {
  if (outcomes.length === 0) {
    return prevCheckpoint;
  }

  // modifiedTime 오름차순(오래된 파일 -> 최신 파일)으로 정렬하고 동일 시각끼리 묶어 판정
  const byTime = new Map<string, { allOk: boolean }>();
  for (const item of outcomes) {
    const ts = item.modifiedTime?.trim();
    if (!ts) continue;
    const prev = byTime.get(ts);
    if (prev) {
      prev.allOk = prev.allOk && item.ok;
    } else {
      byTime.set(ts, { allOk: item.ok });
    }
  }

  const sortedTimes = Array.from(byTime.keys()).sort((a, b) => a.localeCompare(b));
  let safeTime: string | null = null;

  for (const ts of sortedTimes) {
    if (!byTime.get(ts)!.allOk) {
      // 첫 실패 시각에 도달하면 여기서 중단 (이 시각 이상은 다음 동기화에서 다시 조회해야 함)
      break;
    }
    safeTime = ts;
  }

  if (!safeTime) {
    return prevCheckpoint;
  }

  if (prevCheckpoint && safeTime.localeCompare(prevCheckpoint) < 0) {
    return prevCheckpoint;
  }

  return safeTime;
}
