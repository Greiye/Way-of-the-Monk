import { speak } from '../../src/game/feedback';

describe('speak', () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const saved = { window: g.window, Utt: g.SpeechSynthesisUtterance };
  afterEach(() => {
    g.window = saved.window;
    g.SpeechSynthesisUtterance = saved.Utt;
  });

  function fakeVoice() {
    const spoken: { text: string; rate: number }[] = [];
    let cancels = 0;
    g.SpeechSynthesisUtterance = class { rate = 1; constructor(public text: string) {} };
    g.window = { speechSynthesis: { cancel: () => { cancels++; }, speak: (u: { text: string; rate: number }) => spoken.push({ text: u.text, rate: u.rate }) } };
    return { spoken, cancels: () => cancels };
  }

  it('does nothing without a browser window', () => {
    g.window = undefined;
    expect(() => speak('Hands up')).not.toThrow();
  });

  it('does nothing when the browser has no speech synthesis', () => {
    g.window = {};
    expect(() => speak('Hands up')).not.toThrow();
  });

  it('does nothing when voice is off', () => {
    const v = fakeVoice();
    speak('Hands up', false);
    expect(v.spoken).toEqual([]);
    expect(v.cancels()).toBe(0);
  });

  it('cancels the previous cue and speaks the new one slightly fast', () => {
    const v = fakeVoice();
    speak('Hands up');
    speak('Chin down');
    expect(v.cancels()).toBe(2);
    expect(v.spoken).toEqual([{ text: 'Hands up', rate: 1.05 }, { text: 'Chin down', rate: 1.05 }]);
  });
});
