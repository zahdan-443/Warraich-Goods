import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface SafeMarkdownProps {
  content: string;
  isRtl?: boolean;
  streaming?: boolean;
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}_${idx++}`;
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#0f2942] dark:text-slate-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded-md bg-[#f1eee2] dark:bg-[#232732] text-[#0f2942] dark:text-emerald-300 font-mono text-[0.88em]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

const CodeBlock: React.FC<{ code: string; langLabel: string }> = ({ code, langLabel }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="my-2.5 rounded-xl border border-[#e4e1cf] dark:border-[#2d313b] bg-[#f7f4ea] dark:bg-[#13161d] overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#e4e1cf] dark:border-[#2d313b] text-[11px] text-[#6f705c] dark:text-slate-400">
        <span>{langLabel || 'draft'}</span>
        <button
          type="button"
          onClick={() => {
            if (navigator.clipboard?.writeText) {
              void navigator.clipboard.writeText(code).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              });
            }
          }}
          className="inline-flex items-center gap-1 font-semibold hover:text-[#0f2942] dark:hover:text-emerald-300 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-xs font-mono leading-relaxed text-[#26271d] dark:text-slate-100 whitespace-pre-wrap">
        {code}
      </pre>
    </div>
  );
};

export const SafeMarkdown: React.FC<SafeMarkdownProps> = ({ content, isRtl = false, streaming = false }) => {
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const langLabel = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // consume closing fence
      blocks.push(<CodeBlock key={`b_${blockKey++}`} code={codeLines.join('\n')} langLabel={langLabel} />);
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls =
        level === 1
          ? 'text-base font-bold text-[#0f2942] dark:text-slate-100 mt-3 mb-1.5'
          : level === 2
            ? 'text-sm font-bold text-[#0f2942] dark:text-slate-100 mt-2.5 mb-1'
            : 'text-[13px] font-semibold text-[#0f2942] dark:text-slate-100 mt-2 mb-1';
      blocks.push(
        <div key={`b_${blockKey++}`} className={cls}>
          {renderInline(text, `h_${blockKey}`)}
        </div>
      );
      i++;
      continue;
    }

    // Markdown table
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseCells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseCells(line);
      i += 2; // skip header & separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(parseCells(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`b_${blockKey++}`} className="my-2.5 overflow-x-auto rounded-xl border border-[#e4e1cf] dark:border-[#2d313b]">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead className="bg-[#f7f4ea] dark:bg-[#151820] text-[#0f2942] dark:text-slate-200">
              <tr>
                {headers.map((h, ci) => (
                  <th key={ci} className="text-start px-3 py-2 font-semibold border-b border-[#e4e1cf] dark:border-[#2d313b]">
                    {renderInline(h, `th_${blockKey}_${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className="border-t border-[#efede2] dark:border-[#232732]">
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-3 py-2 text-[#2f3023] dark:text-slate-200 align-top">
                      {renderInline(row[ci] ?? '', `td_${blockKey}_${ri}_${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Bullet list
    if (/^\s*([•\-*])\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*([•\-*])\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([•\-*])\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`b_${blockKey++}`} className="my-1.5 space-y-1 ps-5 list-disc marker:text-[#5e714c] dark:marker:text-emerald-400">
          {items.map((item, li) => (
            <li key={li} className={isRtl ? 'leading-loose' : 'leading-relaxed'}>
              {renderInline(item, `ul_${blockKey}_${li}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`b_${blockKey++}`} className="my-1.5 space-y-1 ps-5 list-decimal marker:text-[#5e714c] dark:marker:text-emerald-400 tabular-nums">
          {items.map((item, li) => (
            <li key={li} className={isRtl ? 'leading-loose' : 'leading-relaxed'}>
              {renderInline(item, `ol_${blockKey}_${li}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`b_${blockKey++}`}
          className="my-2 px-3 py-1.5 rounded-lg bg-[#f7f4ea] dark:bg-[#171a22] text-[#4a4b38] dark:text-slate-300 italic text-xs leading-relaxed"
        >
          {renderInline(quoteLines.join(' '), `q_${blockKey}`)}
        </blockquote>
      );
      continue;
    }

    // Normal paragraph (group consecutive non-empty plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].match(/^(#{1,3})\s+/) &&
      !/^\s*([•\-*])\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith('>') &&
      !(lines[i].includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={`b_${blockKey++}`} className={`my-1.5 whitespace-pre-wrap ${isRtl ? 'leading-loose' : 'leading-relaxed'}`}>
        {renderInline(paraLines.join('\n'), `p_${blockKey}`)}
      </p>
    );
  }

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="text-[14px] text-[#26271d] dark:text-slate-100 break-words">
      {blocks}
      {streaming && (
        <span
          aria-hidden="true"
          className="inline-block w-2 h-4 ms-1 align-middle rounded-sm bg-[#5e714c] dark:bg-emerald-400 animate-pulse"
        />
      )}
    </div>
  );
};
