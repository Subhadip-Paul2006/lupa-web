import { shortClass } from "@lupa/core";

/** What a failed request holds about its failure. */
interface Failed { error?: string; errorMessage?: string; stack?: string; values?: { where: string; line?: number }[] }

interface Frame { cls: string; method: string; line: number }
interface Part { name: string; message: string; frames: Frame[] }

/** Classes of the language, the web server and common libraries: a failure passes through them, but nobody goes there to fix it. */
const LIBRARY = /^(java|javax|jakarta|jdk|sun|com\.sun|kotlin|kotlinx|scala|groovy|org\.(springframework|apache|eclipse|hibernate|jboss|glassfish|postgresql|h2|slf4j|aspectj|codehaus)|io\.(undertow|netty|micrometer|quarkus|vertx|smallrye)|reactor|ch\.qos|com\.(zaxxer|fasterxml|mysql|google\.(common|gson|inject)|github\.benmanes)|net\.(bytebuddy|sf)|dev\.lupa\.agent)\./;

/** The stack trace, one part for the exception and one for each "Caused by", in the order Java prints them: the real cause is last. */
function parts(stack: string): Part[] {
  const found: Part[] = [];
  for (const line of stack.split("\n")) {
    const frame = /^\s*at (?:[\w.@-]*\/{1,2})*([\w.$]+)\.([\w$<>]+)\([^():]*(?::(\d+))?\)/.exec(line);
    if (frame) {
      if (frame[3]) found[found.length - 1]?.frames.push({ cls: frame[1], method: frame[2], line: Number(frame[3]) });
      continue;
    }
    const head = /^(?:Caused by: )?([\w.$]+)(?:: (.*))?$/.exec(line);
    if (head && (found.length === 0 || line.startsWith("Caused by: "))) found.push({ name: head[1], message: head[2] ?? "", frames: [] });
  }
  return found;
}

/** The exception the failure began with. The web framework often wraps it in one of its own, which says nothing. */
export function rootCause(request: Failed): { name: string; message: string } | null {
  if (!request.error) return null;
  const last = parts(String(request.stack ?? "")).pop();
  return last ? { name: last.name, message: last.message } : { name: request.error, message: request.errorMessage ?? "" };
}

/** Where in the application the request failed: the method and line (from the values, else the stack) and the class to watch it in. */
export function errorSite(request: Failed): { where: string; line: number; className: string | null } | null {
  if (!request.error) return null;
  const all = parts(String(request.stack ?? "")).reverse();
  const frames = all.flatMap((part) => part.frames);
  const top = request.values && request.values[0];
  if (top) {
    const same = frames.filter((f) => shortClass(f.cls) + "." + f.method === top.where);
    const hit = same.find((f) => !top.line || f.line === top.line) ?? same[0];
    return { where: top.where, line: top.line || (hit ? hit.line : 0), className: hit ? hit.cls : null };
  }
  const own = frames.find((f) => !LIBRARY.test(f.cls) && !f.cls.includes("$$"));
  if (own) return { where: shortClass(own.cls) + "." + own.method, line: own.line, className: own.cls };
  // Nothing of the application is in the stack: say where it was thrown, without offering a watch there.
  return frames[0] ? { where: shortClass(frames[0].cls) + "." + frames[0].method, line: frames[0].line, className: null } : null;
}
