import React from "react";

/** The words of a line, with **these** in bold. A bold that's still being typed is bold already. */
const Words: React.FC<{ text: string }> = ({ text }) => (
  <>{text.split("**").map((words, i) => (i % 2 ? <strong key={i}>{words}</strong> : words.replace(/\*$/, "")))}</>
);

type Block = { list: boolean; lines: string[] };
/** Paragraphs, and runs of lines starting with "- ", which is all the formatting the assistant is asked to use. */
export function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let open = false;
  text.split("\n").forEach((line) => {
    const item = /^\s*(?:[-•]|\d+[.)])\s+(.*)/.exec(line);
    const last = blocks[blocks.length - 1];
    if (!line.trim()) open = false;
    // A list carries on over blank lines.
    else if (item) last?.list ? last.lines.push(item[1]) : blocks.push({ list: true, lines: [item[1]] });
    else if (open && last) last.lines[last.lines.length - 1] += ` ${line.trim()}`;
    else blocks.push({ list: false, lines: [line.trim()] });
    if (line.trim()) open = true;
  });
  return blocks;
}

/** `item`: what else to put on a list item, given its words. */
export const Prose: React.FC<{ text: string; item?: (line: string) => React.LiHTMLAttributes<HTMLLIElement> }> = ({ text, item }) => (
  <>
    {blocksOf(text).map(({ list, lines }, i) =>
      list ? <ul key={i}>{lines.map((line, j) => <li key={j} {...item?.(line)}><Words text={line} /></li>)}</ul> : <p key={i}><Words text={lines[0]} /></p>
    )}
  </>
);
