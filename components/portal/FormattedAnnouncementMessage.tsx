"use client";

import React from "react";

interface FormattedAnnouncementMessageProps {
  text: string;
  className?: string;
}

function isSafeHref(raw: string): boolean {
  const trimmed = raw.trim().toLowerCase();
  return (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("mailto:")
  );
}

/**
 * Safely parses inline **bold**, *italic*, [label](url), and bare https:// URLs
 * into React nodes without dangerouslySetInnerHTML.
 */
function renderInline(line: string, keyPrefix: string): React.ReactNode[] {
  const tokenRegex =
    /(\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\))|(https?:\/\/[^\s<>"')]+)|(\*\*([^*]+)\*\*)|(\*([^*]+)\*)/g;

  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(line.slice(lastIdx, match.index));
    }

    if (match[1] && match[2] && match[3]) {
      const label = match[2];
      const href = match[3];
      if (isSafeHref(href)) {
        nodes.push(
          <a
            key={`${keyPrefix}-l-${tokenIdx++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-blue-600 underline decoration-blue-600/40 underline-offset-2 hover:text-blue-700 dark:text-blue-400 dark:decoration-blue-400/50 dark:hover:text-blue-300 break-words"
          >
            {label}
          </a>
        );
      } else {
        nodes.push(label);
      }
    } else if (match[4]) {
      // Trim trailing punctuation like period/comma from bare URLs
      const rawUrl = match[4];
      const trimmedUrl = rawUrl.replace(/[.,!?;:]+$/, "");
      const trailing = rawUrl.slice(trimmedUrl.length);
      if (isSafeHref(trimmedUrl)) {
        nodes.push(
          <a
            key={`${keyPrefix}-u-${tokenIdx++}`}
            href={trimmedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-blue-600 underline decoration-blue-600/40 underline-offset-2 hover:text-blue-700 dark:text-blue-400 dark:decoration-blue-400/50 dark:hover:text-blue-300 break-all"
          >
            {trimmedUrl}
          </a>
        );
        if (trailing) nodes.push(trailing);
      } else {
        nodes.push(rawUrl);
      }
    } else if (match[5] && match[6]) {
      nodes.push(
        <strong
          key={`${keyPrefix}-b-${tokenIdx++}`}
          className="font-bold text-slate-900 dark:text-white"
        >
          {match[6]}
        </strong>
      );
    } else if (match[7] && match[8]) {
      nodes.push(
        <em key={`${keyPrefix}-i-${tokenIdx++}`} className="italic">
          {match[8]}
        </em>
      );
    }

    lastIdx = tokenRegex.lastIndex;
  }

  if (lastIdx < line.length) {
    nodes.push(line.slice(lastIdx));
  }
  return nodes;
}

export default function FormattedAnnouncementMessage({
  text,
  className = "",
}: FormattedAnnouncementMessageProps) {
  const lines = String(text || "").split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let bulletBuffer: string[] = [];

  const flushBullets = (idx: number) => {
    if (bulletBuffer.length === 0) return;
    blocks.push(
      <ul
        key={`ul-${idx}`}
        className="list-disc pl-5 space-y-1 my-1"
      >
        {bulletBuffer.map((item, bi) => (
          <li key={`li-${idx}-${bi}`}>
            {renderInline(item, `li-${idx}-${bi}`)}
          </li>
        ))}
      </ul>
    );
    bulletBuffer = [];
  };

  lines.forEach((rawLine, idx) => {
    const bulletMatch = rawLine.match(/^\s*[-•*]\s+(.+)$/);
    if (bulletMatch) {
      bulletBuffer.push(bulletMatch[1]);
      return;
    }

    flushBullets(idx);
    if (!rawLine.trim()) {
      blocks.push(<div key={`sp-${idx}`} className="h-2" />);
    } else {
      blocks.push(
        <p key={`p-${idx}`} className="leading-relaxed">
          {renderInline(rawLine, `p-${idx}`)}
        </p>
      );
    }
  });

  flushBullets(lines.length);

  return <div className={`space-y-1 ${className}`}>{blocks}</div>;
}
