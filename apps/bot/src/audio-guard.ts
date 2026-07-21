let audioBusy = false;

export function isAudioBusy(): boolean {
  return audioBusy;
}

export function tryAcquireAudioLock(): boolean {
  if (audioBusy) return false;
  audioBusy = true;
  return true;
}

export function releaseAudioLock(): void {
  audioBusy = false;
}
