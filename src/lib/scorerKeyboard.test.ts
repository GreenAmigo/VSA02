import { describe, expect, it } from "vitest";
import { moveForKey, nextUnscoredIndex, scoreForKey, scoreWord } from "./scorerKeyboard";

describe("scorer keyboard", () => {
  it("M and 1 mean Met, N and 0 mean Not met, other keys do nothing", () => {
    expect(scoreForKey("m")).toBe(1);
    expect(scoreForKey("M")).toBe(1);
    expect(scoreForKey("1")).toBe(1);
    expect(scoreForKey("n")).toBe(0);
    expect(scoreForKey("0")).toBe(0);
    expect(scoreForKey("x")).toBeNull();
    expect(scoreForKey("Enter")).toBeNull();
  });

  it("arrow keys move one requirement and stop at the ends", () => {
    expect(moveForKey("ArrowDown", 0, 3)).toBe(1);
    expect(moveForKey("ArrowDown", 2, 3)).toBe(2);
    expect(moveForKey("ArrowUp", 0, 3)).toBe(0);
    expect(moveForKey("ArrowUp", 2, 3)).toBe(1);
    expect(moveForKey("Tab", 1, 3)).toBeNull();
    expect(moveForKey("ArrowDown", 0, 0)).toBeNull();
  });

  it("finds the next unscored requirement, wrapping round, or none", () => {
    expect(nextUnscoredIndex([1, null, 0, null], 0)).toBe(1);
    expect(nextUnscoredIndex([1, null, 0, null], 1)).toBe(3);
    expect(nextUnscoredIndex([null, 1, 0, 1], 2)).toBe(0);
    expect(nextUnscoredIndex([1, 0, 1], 0)).toBeNull();
    expect(nextUnscoredIndex([], 0)).toBeNull();
  });

  it("describes a score in words", () => {
    expect(scoreWord(1)).toBe("Met");
    expect(scoreWord(0)).toBe("Not met");
    expect(scoreWord(null)).toBe("Not scored");
  });
});

describe("Partly met key", () => {
  it("P gives Partly met only when the project allows it", () => {
    expect(scoreForKey("p")).toBeNull();
    expect(scoreForKey("P", true)).toBe(0.5);
    expect(scoreForKey("m", true)).toBe(1);
    expect(scoreWord(0.5)).toBe("Partly met");
  });
});
