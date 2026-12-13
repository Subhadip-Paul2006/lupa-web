import { Fragment, type ReactNode } from "react";

/** One row of the drawer lists and the people list (legacy dline): every cell is a column. */
export function Dline({ columns, cells, head }: { columns: string; cells: ReactNode[]; head?: boolean }) {
  return (
    <div className={"dline " + columns + (head ? " head" : "")}>
      {cells.map((cell, index) => (typeof cell === "string" || typeof cell === "number" ? <span key={index}>{cell}</span> : <Fragment key={index}>{cell}</Fragment>))}
    </div>
  );
}
