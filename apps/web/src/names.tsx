/** Long class names are cut in the middle, never at the end: the last words stay, so two names that differ only at the end stay different. */

const MAX_TAIL = 20;
const WHOLE = 22;

/** Splits a name in the part that may be cut (front) and the part that always shows (tail). Names of 22 characters or fewer are not split. */
export function splitName(name: string): { front: string; tail: string } {
  if (name.length <= WHOLE) return { front: "", tail: name };
  // A word starts at a capital letter, or after a digit run, an underscore or a dollar sign.
  const words = name.match(/[A-Z]+(?![a-z])\d*|[A-Z]?[a-z]+\d*|\d+|[^A-Za-z\d]+/g) ?? [name];
  let tail = "";
  let count = 0;
  for (let i = words.length - 1; i >= 0 && count < 2; i--) {
    if (/^[^A-Za-z\d]+$/.test(words[i])) { if (tail) break; continue; }
    if ((words[i] + tail).length > MAX_TAIL) break;
    tail = words[i] + tail;
    count++;
  }
  if (!tail) tail = words[words.length - 1].slice(-MAX_TAIL);
  const front = name.slice(0, name.length - tail.length);
  return { front, tail };
}

/** The class name without the package, the part after the last dot (inner classes keep their $). */
export const simpleName = (full: string): string => full.slice(full.lastIndexOf(".") + 1);
/** The package, without the class. */
export const packageOf = (full: string): string => (full.includes(".") ? full.slice(0, full.lastIndexOf(".")) : "");

/** A name as one line: the front part gets an ellipsis when it does not fit, the tail always shows. Give the full name to the reader through `label`. */
export function MidName({ name, className = "" }: { name: string; className?: string }) {
  const { front, tail } = splitName(name);
  return (
    <span className={"midname " + className} data-full={name}>
      {front && <span className="midfront">{front}</span>}
      <span className="midtail">{tail}</span>
    </span>
  );
}

/** Breaks allowed before each capital letter (for names that wrap): wraps `name` in text nodes with <wbr>. */
export function Wrapped({ name }: { name: string }) {
  const parts = name.split(/(?=[A-Z])/);
  return <>{parts.map((p, i) => (i === 0 ? p : <span key={i}><wbr />{p}</span>))}</>;
}

/** A package cut in the middle: the last segments stay (up to 24 characters), the front gets the ellipsis. Packages of 26 characters or fewer are not split. */
export function splitPackage(pkg: string): { front: string; tail: string } {
  if (pkg.length <= 26) return { front: "", tail: pkg };
  const parts = pkg.split(".");
  let tail = parts[parts.length - 1];
  for (let i = parts.length - 2; i >= 0 && (parts[i] + "." + tail).length <= 24; i--) tail = parts[i] + "." + tail;
  if (tail.length > 24) tail = tail.slice(-24);
  return { front: pkg.slice(0, pkg.length - tail.length), tail };
}

/** A package as one line, cut in the middle like a class name. */
export function PkgName({ pkg, className = "" }: { pkg: string; className?: string }) {
  const { front, tail } = splitPackage(pkg);
  return (
    <span className={"midname mono " + className} data-full={pkg}>
      {front && <span className="midfront">{front}</span>}
      <span className="midtail">{tail}</span>
    </span>
  );
}
