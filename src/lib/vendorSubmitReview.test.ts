import { describe, expect, it } from "vitest";
import { reviewVendorAnswers } from "./vendorSubmitReview";

describe("vendor pre-submit review", () => {
  it("lists unanswered requirements and Met answers without a comment", () => {
    const review = reviewVendorAnswers([
      { requirementId: "REQ-1", score: 1, comment: "Built in." },
      { requirementId: "REQ-2", score: null, comment: "" },
      { requirementId: "REQ-3", score: 1, comment: "   " },
      { requirementId: "REQ-4", score: 0, comment: "" },
    ]);
    expect(review).toEqual({
      total: 4,
      answered: 3,
      unanswered: ["REQ-2"],
      metWithoutComment: ["REQ-3"],
      partlyWithoutComment: [],
      allClear: false,
    });
  });

  it("is clear when everything is answered and every Met is explained", () => {
    const review = reviewVendorAnswers([
      { requirementId: "REQ-1", score: 1, comment: "Yes, standard feature." },
      { requirementId: "REQ-2", score: 0, comment: "" },
    ]);
    expect(review.allClear).toBe(true);
    expect(review.answered).toBe(2);
  });

  it("holds back Partly met answers that have no comment yet", () => {
    const review = reviewVendorAnswers([
      { requirementId: "REQ-1", score: 0.5, comment: "" },
      { requirementId: "REQ-2", score: 0.5, comment: "Only in the premium plan." },
    ]);
    expect(review.partlyWithoutComment).toEqual(["REQ-1"]);
    expect(review.answered).toBe(1);
    expect(review.allClear).toBe(false);
  });
});
