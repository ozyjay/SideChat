import test from "node:test";
import assert from "node:assert/strict";

import { renderMarkdown } from "../src/shared/markdownRenderer.mjs";

test("renders common assistant markdown blocks", () => {
  const html = renderMarkdown(`# Summary

- First point
- [OpenAI](https://openai.com)

\`\`\`js
const ok = true;
\`\`\``);

  assert.match(html, /<h1>Summary<\/h1>/);
  assert.match(html, /<ul><li>First point<\/li><li><a href="https:\/\/openai.com" target="_blank" rel="noreferrer">OpenAI<\/a><\/li><\/ul>/);
  assert.match(html, /<pre><code class="language-js">const ok = true;\n<\/code><\/pre>/);
});

test("escapes raw html and dangerous links", () => {
  const html = renderMarkdown(`Hello <script>alert("x")</script>

[bad](javascript:alert(1)) and \`<b>safe</b>\``);

  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /\[bad\]\(javascript:alert\(1\)\)/);
  assert.match(html, /<code>&lt;b&gt;safe&lt;\/b&gt;<\/code>/);
});

test("renders common assistant inline and quote markdown", () => {
  const html = renderMarkdown(`## Result

Use **bold**, *italic*, and [docs with **strong** text](https://example.com).

> quoted **note**
>
> second line

---`);

  assert.match(html, /<h2>Result<\/h2>/);
  assert.match(html, /Use <strong>bold<\/strong>, <em>italic<\/em>/);
  assert.match(html, /<a href="https:\/\/example.com" target="_blank" rel="noreferrer">docs with <strong>strong<\/strong> text<\/a>/);
  assert.match(html, /<blockquote><p>quoted <strong>note<\/strong><\/p><p>second line<\/p><\/blockquote>/);
  assert.match(html, /<hr>/);
});
