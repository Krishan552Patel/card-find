import { describe, it, expect } from "vitest";
import { formatPercent, formatPrice, normalizeCardId } from "./utils";

describe("formatPrice", () => {
  it("formats with a dollar sign and two decimals", () => {
    expect(formatPrice(0)).toBe("CA$0.00");
    expect(formatPrice(0.1)).toBe("CA$0.10");
    expect(formatPrice(5)).toBe("CA$5.00");
    expect(formatPrice(1234.5)).toBe("CA$1234.50");
  });

  it("rounds to two decimals", () => {
    expect(formatPrice(2.999)).toBe("CA$3.00");
  });
});

describe("normalizeCardId", () => {
  it("zero-pads 1-2 trailing digits to 3", () => {
    expect(normalizeCardId("WTR01")).toBe("WTR001");
    expect(normalizeCardId("ARC1")).toBe("ARC001");
    expect(normalizeCardId("1HP41")).toBe("1HP041");
  });

  it("leaves ids that already have 3 digits unchanged", () => {
    expect(normalizeCardId("WTR001")).toBe("WTR001");
    expect(normalizeCardId("1HP141")).toBe("1HP141");
  });

  it("strips spaces before matching", () => {
    expect(normalizeCardId("WTR 01")).toBe("WTR001");
  });

  it("leaves plain names unchanged", () => {
    expect(normalizeCardId("brothers in arms")).toBe("brothers in arms");
  });
});

describe("formatPercent", () => {
  it("always shows one decimal and a sign", () => {
    expect(formatPercent(-57)).toBe("-57.0%");
    expect(formatPercent(-57.34)).toBe("-57.3%");
    expect(formatPercent(12.26)).toBe("+12.3%");
    expect(formatPercent(0.04)).toBe("0.0%");
    expect(formatPercent(-0.04)).toBe("0.0%");
  });
});
