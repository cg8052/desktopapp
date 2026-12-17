import { useEffect, useState } from "react";

const LINES = [
  "COM1  9600  8N1",
  "LINK  THRONE",
  "MYRA  //  HUB",
  "GATE  READY",
];

export function Boot({ onDone }: { onDone: () => void }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (count >= LINES.length) {
      const id = window.setTimeout(onDone, 420);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(() => setCount((n) => n + 1), 280);
    return () => window.clearTimeout(id);
  }, [count, onDone]);

  return (
    <section className="boot" aria-label="Opening">
      {LINES.slice(0, count).map((line) => (
        <p key={line} className="boot-line">
          {line}
        </p>
      ))}
      <p className="boot-line">
        <span className="cursor" />
      </p>
    </section>
  );
}
