import { describe, expect, it } from "vitest";
import { clock, frameAt, frameCount, frameTime, videoHeight } from "../../src/core/time.js";
import { speedLabel, wordsFor } from "../../src/ui/words.js";

describe("time", () => {
  it("writes a clock", () => {
    expect([clock(0), clock(5.9), clock(65), clock(3725), clock(NaN)]).toEqual(["0:00", "0:05", "1:05", "1:02:05", "0:00"]);
  });

  it("counts a Wan clip's frames: 81 at 16 fps", () => {
    expect(frameCount(81 / 16, 16)).toBe(81);
    expect(frameCount(NaN, 16)).toBe(0);
  });

  it("reads back the frame it seeks to, at both ends", () => {
    const count = 81;
    for (const index of [0, 1, 30, 79, 80]) expect(frameAt(frameTime(index, 16, count), 16, count)).toBe(index);
    expect(frameTime(-3, 16, count)).toBe(frameTime(0, 16, count));
    expect(frameTime(200, 16, count)).toBe(frameTime(80, 16, count));
    expect(frameAt(99, 16, count)).toBe(80);
  });

  it("keeps a portrait video on screen", () => {
    expect(videoHeight(832, 832 / 480, 560)).toBe(480);
    expect(videoHeight(700, 480 / 832, 560)).toBe(560);
    expect(videoHeight(100, 16 / 9, 560)).toBe(120);
    expect(videoHeight(700, 16 / 9, 90)).toBe(90); // a host with little room is obeyed
  });
});

describe("words", () => {
  it("picks Portuguese for pt, English otherwise", () => {
    expect(wordsFor("pt-BR").play).toBe("Tocar");
    expect(wordsFor("de").play).toBe("Play");
    expect(wordsFor(undefined).play).toBe("Play");
    expect(speedLabel(0.25, "pt-BR")).toBe("0,25×");
    expect(speedLabel(0.25, "en")).toBe("0.25×");
  });
});
