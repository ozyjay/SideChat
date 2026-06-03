const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

export function renderMarkdown(markdown = "") {
  const lines = String(markdown).replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const fence = line.match(/^```([A-Za-z0-9_-]+)?\s*$/);
    if (fence) {
      const codeLines = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const language = fence[1] ? ` class="language-${escapeAttribute(fence[1])}"` : "";
      blocks.push(`<pre><code${language}>${escapeHtml(`${codeLines.join("\n")}\n`)}</code></pre>`);
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      blocks.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      index += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines = [];
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push(`<blockquote>${renderMarkdown(quoteLines.join("\n"))}</blockquote>`);
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      blocks.push("<hr>");
      index += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index])) {
        items.push(`<li>${renderInline(lines[index].replace(/^[-*]\s+/, ""))}</li>`);
        index += 1;
      }
      blocks.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    if (/^\d+[.)]\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^\d+[.)]\s+/.test(lines[index])) {
        items.push(`<li>${renderInline(lines[index].replace(/^\d+[.)]\s+/, ""))}</li>`);
        index += 1;
      }
      blocks.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    const paragraphLines = [];
    while (
      index < lines.length
      && lines[index].trim()
      && !/^```/.test(lines[index])
      && !/^(#{1,6})\s+/.test(lines[index])
      && !/^>\s?/.test(lines[index])
      && !/^---+$/.test(lines[index].trim())
      && !/^[-*]\s+/.test(lines[index])
      && !/^\d+[.)]\s+/.test(lines[index])
    ) {
      paragraphLines.push(lines[index]);
      index += 1;
    }
    blocks.push(`<p>${renderInline(paragraphLines.join(" "))}</p>`);
  }

  return blocks.join("");
}

function renderInline(text) {
  const source = String(text);
  let html = "";
  let index = 0;

  while (index < source.length) {
    if (source[index] === "`") {
      const end = source.indexOf("`", index + 1);
      if (end !== -1) {
        html += `<code>${escapeHtml(source.slice(index + 1, end))}</code>`;
        index = end + 1;
        continue;
      }
    }

    if (source[index] === "[") {
      const link = parseLink(source, index);
      if (link && isSafeUrl(link.url)) {
        html += `<a href="${escapeAttribute(link.url)}" target="_blank" rel="noreferrer">${renderInline(link.label)}</a>`;
        index = link.end;
        continue;
      }
    }

    const strong = parseDelimited(source, index, "**") ?? parseDelimited(source, index, "__");
    if (strong) {
      html += `<strong>${renderInline(strong.content)}</strong>`;
      index = strong.end;
      continue;
    }

    const emphasis = parseDelimited(source, index, "*") ?? parseDelimited(source, index, "_");
    if (emphasis) {
      html += `<em>${renderInline(emphasis.content)}</em>`;
      index = emphasis.end;
      continue;
    }

    html += escapeHtml(source[index]);
    index += 1;
  }

  return html;
}

function parseDelimited(source, start, delimiter) {
  if (!source.startsWith(delimiter, start)) return null;
  if (delimiter.length === 1 && source.startsWith(delimiter.repeat(2), start)) return null;

  const contentStart = start + delimiter.length;
  const end = source.indexOf(delimiter, contentStart);
  if (end === -1 || end === contentStart) return null;

  const content = source.slice(contentStart, end);
  if (!content.trim()) return null;
  return { content, end: end + delimiter.length };
}

function parseLink(source, start) {
  const labelEnd = source.indexOf("]", start + 1);
  if (labelEnd === -1 || source[labelEnd + 1] !== "(") return null;
  const urlEnd = source.indexOf(")", labelEnd + 2);
  if (urlEnd === -1) return null;

  const label = source.slice(start + 1, labelEnd);
  const url = source.slice(labelEnd + 2, urlEnd).trim();
  if (!label || !url) return null;
  return { label, url, end: urlEnd + 1 };
}

function isSafeUrl(url) {
  try {
    return SAFE_LINK_PROTOCOLS.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("`", "&#96;");
}
