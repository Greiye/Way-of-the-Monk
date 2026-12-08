/** Passes only frames whose video time advanced (rAF runs faster than most webcams). */
export class FrameGate {
  private last = -1;
  isNew(currentTime: number): boolean {
    if (currentTime === this.last) return false;
    this.last = currentTime;
    return true;
  }
}
