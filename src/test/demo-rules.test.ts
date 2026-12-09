import { describe, expect, it } from "vitest";
import {
  demoAnswer,
  filterRecords,
  initialCollections,
  record,
  validateInquiry,
} from "@/lib/demo-data";
describe("Demonstration content rules", () => {
  it("searches content without case sensitivity", () => {
    expect(
      filterRecords(
        [record("1", "Database Performance"), record("2", "Cloud Readiness")],
        "DATABASE",
      ).map((r) => r.id),
    ).toEqual(["1"]);
  });
  it("filters publication status", () => {
    expect(
      filterRecords(
        [record("1", "Published"), record("2", "Draft", { status: "Draft" })],
        "",
        "Published",
      ).map((r) => r.id),
    ).toEqual(["1"]);
  });
  it("filters case studies by industry", () => {
    expect(
      filterRecords(initialCollections()["case-studies"], "", "All", "Healthcare").map((r) => r.id),
    ).toEqual(["healthcare-modernization"]);
  });
  it("requires a name for an inquiry", () => {
    expect(validateInquiry("", "a@example.com", "Help with our database")).toBe(
      "Please enter your name.",
    );
  });
  it("requires a valid email for an inquiry", () => {
    expect(validateInquiry("Alex", "invalid", "Help with our database")).toBe(
      "Please enter a valid email address.",
    );
  });
  it("requires an inquiry message", () => {
    expect(validateInquiry("Alex", "a@example.com", " ")).toBe(
      "Please tell us a little about your project.",
    );
  });
  it("accepts a complete inquiry", () => {
    expect(validateInquiry("Alex", "a@example.com", "Help with our database")).toBe("");
  });
  it("uses published predefined chatbot responses", () => {
    const entries = initialCollections().knowledge;
    expect(demoAnswer("Which platforms do you support?", entries)).toContain(
      "Microsoft SQL Server",
    );
  });
  it("does not use an unpublished knowledge answer", () => {
    expect(
      demoAnswer(
        "Which platforms do you support?",
        initialCollections().knowledge.map((r) => ({ ...r, status: "Draft" })),
      ),
    ).toContain("demonstration assistant");
  });
});
