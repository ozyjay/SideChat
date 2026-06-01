import test from "node:test";
import assert from "node:assert/strict";

import { readPageContextFromTab } from "../src/background/pageContextReader.mjs";

test("injects the content script and retries when an updated tab has no receiver", async () => {
  const calls = [];
  let sendAttempts = 0;
  const chromeApi = {
    tabs: {
      async sendMessage(tabId, message) {
        calls.push(["sendMessage", tabId, message.type]);
        sendAttempts += 1;
        if (sendAttempts === 1) {
          throw new Error("Could not establish connection. Receiving end does not exist.");
        }
        return {
          ok: true,
          context: {
            title: "Recovered",
            text: "Page text after injection"
          }
        };
      }
    },
    scripting: {
      async executeScript(options) {
        calls.push(["executeScript", options.target.tabId, options.files[0]]);
      }
    }
  };

  const context = await readPageContextFromTab({
    chromeApi,
    tab: { id: 42, url: "https://example.test/page", title: "Example" },
    settings: { usePageContext: true, contextMaxChars: 4000 },
    isExcluded: () => false
  });

  assert.equal(context.title, "Recovered");
  assert.deepEqual(calls, [
    ["sendMessage", 42, "SIDECHAT_GET_PAGE_CONTEXT"],
    ["executeScript", 42, "src/content/content-script.js"],
    ["sendMessage", 42, "SIDECHAT_GET_PAGE_CONTEXT"]
  ]);
});
