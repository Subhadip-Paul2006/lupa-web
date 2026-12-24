import { describe, expect, it } from "vitest";
import type { Run } from "@lupa/core";
import { lambdaRan, lambdaTimes } from "./describe";
import { errorSite, rootCause } from "./failure";

const wrapped = [
  "jakarta.servlet.ServletException: Request processing failed: java.lang.IllegalArgumentException: unknown coupon",
  "\tat org.springframework.web.servlet.FrameworkServlet.processRequest(FrameworkServlet.java:1022)",
  "\tat java.base/java.lang.Thread.run(Thread.java:1583)",
  "Caused by: java.lang.IllegalArgumentException: unknown coupon",
  "\tat java.base/java.util.Optional.orElseThrow(Optional.java:403)",
  "\tat app//shop.CouponService.find(CouponService.java:21)",
  "\tat shop.OrderController.create(OrderController.java:40)",
  "\t... 38 more"
].join("\n");

describe("where a request failed", () => {
  const request = { error: "jakarta.servlet.ServletException", errorMessage: "Request processing failed", stack: wrapped };
  it("names the cause, not the framework's own exception", () => {
    expect(rootCause(request)).toEqual({ name: "java.lang.IllegalArgumentException", message: "unknown coupon" });
  });
  it("points at the application's line, not at the framework or the JDK", () => {
    expect(errorSite(request)).toEqual({ where: "CouponService.find", line: 21, className: "shop.CouponService" });
  });
  it("offers no class to watch when nothing of the application is in the stack", () => {
    const stack = "java.lang.IllegalStateException: closed\n\tat org.apache.catalina.connector.Request.x(Request.java:10)";
    expect(errorSite({ error: "java.lang.IllegalStateException", stack })?.className).toBeNull();
  });
  it("works without a stack", () => {
    expect(rootCause({ error: "shop.Bad", errorMessage: "no" })).toEqual({ name: "shop.Bad", message: "no" });
    expect(errorSite({ error: "shop.Bad" })).toBeNull();
    expect(rootCause({})).toBeNull();
  });
});

describe("whether a lambda ran", () => {
  const code: Record<number, string> = {
    1: "return orders.stream()", 2: "    .filter(o -> o.total() > 100)", 3: "    .map(o -> {",
    4: "        String id = o.id();", 5: "        return id;", 6: "    })", 7: "    .filter(id -> id.isEmpty())", 8: "    .toList();"
  };
  const run = (...frames: { line: number; lambda?: boolean }[]) => ({ frames }) as unknown as Run;
  const ran = (n: number, r: Run) => lambdaRan(r, n, (line) => code[line]);
  it("on its own line, also when it ran later than the line itself", () => {
    const r = run({ line: 2 }, { line: 3 }, { line: 8 }, { line: 2, lambda: true });
    expect(ran(2, r)).toBe(true);
    expect(ran(3, r)).toBe(false);
  });
  it("says nothing about the lambdas of a run that the limit cut off", () => {
    const r = { ...run({ line: 2 }, { line: 3 }), path: [2, 3], cut: true } as Run;
    expect(lambdaTimes(r, undefined, (n) => code[n], 1, 8).never).toEqual([]);
    expect(lambdaTimes({ ...r, cut: false }, undefined, (n) => code[n], 1, 8).never).toEqual([2, 3]);
  });
  it("in a body below its line", () => {
    const r = run({ line: 2 }, { line: 3 }, { line: 7 }, { line: 4, lambda: true }, { line: 5, lambda: true });
    expect(ran(3, r)).toBe(true);
    expect(ran(2, r)).toBe(false);
    expect(ran(7, r)).toBe(false);
  });
});
