import { test, assert, equal } from "@elements/app";
import { imagesAsLinks } from "./models";
import { Body } from "./templates/body";

test("the text of a post loads no image: an image a person wrote is a link, and code is shown as written", () => {
  const written = [
    "![a chart](https://tracker.test/pixel.png)",
    "![sign out](/signout)",
    "![](https://tracker.test/empty.png)",
    "![by reference][ref]",
    "<img src=\"https://tracker.test/tag.png\">",
    "Inline `![code](https://tracker.test/code.png)` stays.",
    "```",
    "![fenced](https://tracker.test/fenced.png)",
    "```",
    "",
    "[ref]: https://tracker.test/ref.png",
  ].join("\n");

  const body = new Body({ markdown: written }).toHtml();

  assert(!/<img\b/i.test(body), "the body has no image tag");
  assert(!/\ssrc\s*=/i.test(body.replace(/&lt;img[^&]*&gt;/g, "")), "nothing in the body has a source to load");
  assert(/<a\b[^>]*href=['"]https:\/\/tracker\.test\/pixel\.png['"]/.test(body), "the image is a link to its address");
  assert(body.includes("a chart"), "the link has the image's words");
  assert(body.includes("![code](https://tracker.test/code.png)"), "a code span is shown as written");
  assert(body.includes("![fenced](https://tracker.test/fenced.png)"), "a code block is shown as written");

  equal(imagesAsLinks("![a](b) and `![c](d)`"), "[a](b) and `![c](d)`");
  equal(imagesAsLinks(`${"![".repeat(100000)}`).length, 200000);
});
