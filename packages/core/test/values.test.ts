import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { asContainer, asObject, compactValue, splitTop } from "../src";

const source = fs.readFileSync(path.resolve(__dirname, "../../../src/app.js"), "utf8");
function grab(name: string): string {
  const start = source.indexOf("function " + name + "(");
  if (start < 0) throw new Error("not found " + name);
  const end = source.indexOf("\n}\n", start);
  return source.slice(start, end + 3);
}
const box: any = { String, Number, Math };
vm.createContext(box);
vm.runInContext(["splitTop", "asObject", "asContainer", "shortType", "compactValue"].map(grab).join("\n") + "\nthis.legacy = { splitTop, asObject, asContainer, compactValue };", box);
const legacy = box.legacy;
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

const samples = [
  'Order{id=7, customer=User{name="Ada, L", vip=true}, items=ArrayList(size=2)[a, b]}',
  "Order{id=7, customer=User{name=Ada}, items=3...",
  "Point{x=1, y=2, ... +3}",
  "ArrayList(size=3)[a, b, c]",
  "HashMap(size=2){k1=v1, k2=v2}",
  "int[4]{1, 2, 3, 4}",
  "HashSet(size=40)[a, b, ...",
  "plain text", "***", "null", "42",
  "Weird{no equals here}",
  "x".repeat(100)
];

describe("value parsing equals the shipped code", () => {
  for (const s of samples) {
    it(s.slice(0, 40), () => {
      expect(plain(asObject(s))).toEqual(plain(legacy.asObject(s)));
      expect(plain(asContainer(s))).toEqual(plain(legacy.asContainer(s)));
      expect(compactValue(s)).toBe(legacy.compactValue(s));
      expect(splitTop(s)).toEqual(plain(legacy.splitTop(s)));
    });
  }
});
